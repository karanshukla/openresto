package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

type printer struct {
	Address      string `json:"address"`
	Cut          bool   `json:"cut"`
	PaperWidthMM int    `json:"paperWidthMm,omitempty"`
}

type config struct {
	Server    string             `json:"server"`
	Printers  map[string]printer `json:"printers"`
	StateDir  string             `json:"stateDir"`
	TokenFile string             `json:"tokenFile"`
}

type pluginSelf struct {
	PluginID     int                        `json:"pluginId"`
	Name         string                     `json:"name"`
	Slug         string                     `json:"slug"`
	Transport    string                     `json:"transport"`
	RestaurantID *int                       `json:"restaurantId"`
	Events       []string                   `json:"events"`
	Enabled      bool                       `json:"enabled"`
	Config       map[string]json.RawMessage `json:"config"`
}

type claimedDelivery struct {
	DeliveryRef    string          `json:"deliveryRef"`
	Lease          string          `json:"lease"`
	LeaseExpiresAt string          `json:"leaseExpiresAt"`
	EventType      string          `json:"eventType"`
	Version        string          `json:"version"`
	OccurredAt     string          `json:"occurredAt"`
	RestaurantID   *int            `json:"restaurantId"`
	TargetType     *string         `json:"targetType"`
	TargetID       *string         `json:"targetId"`
	TargetRef      *string         `json:"targetRef"`
	IsReplay       bool            `json:"isReplay"`
	Payload        json.RawMessage `json:"payload"`
}

type result struct {
	Status string `json:"status"`
	Reason string `json:"reason,omitempty"`
}

type agent struct {
	cfg           config
	token         string
	client        *http.Client
	dial          func(context.Context, string, string) (net.Conn, error)
	remoteCfg     pluginConfig
	lastSelfFetch time.Time
}

var deliveryRefPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,100}$`)

func validateConfig(c config) error {
	u, err := url.Parse(c.Server)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" ||
		u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return errors.New("server must be an HTTPS origin")
	}
	if c.StateDir == "" || c.TokenFile == "" || len(c.Printers) == 0 {
		return errors.New("stateDir, tokenFile and printers are required")
	}
	for id, p := range c.Printers {
		if p.PaperWidthMM != 0 && p.PaperWidthMM != 58 && p.PaperWidthMM != 80 {
			return errors.New("paperWidthMm must be 58 or 80")
		}
		if !deliveryRefPattern.MatchString(id) {
			return errors.New("invalid printer identifier")
		}
		host, port, err := net.SplitHostPort(p.Address)
		if err != nil || host == "" || port == "" {
			return errors.New("printer address must be host:port")
		}
	}
	return nil
}

func (a *agent) defaultPrinterAlias() string {
	keys := make([]string, 0, len(a.cfg.Printers))
	for k := range a.cfg.Printers {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	if len(keys) == 0 {
		return ""
	}
	return keys[0]
}

func (a *agent) request(ctx context.Context, method, path string, body any, output any) (int, error) {
	var bodyReader io.Reader
	if body != nil {
		payload, err := json.Marshal(body)
		if err != nil {
			return 0, err
		}
		bodyReader = bytes.NewReader(payload)
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(a.cfg.Server, "/")+path, bodyReader)
	if err != nil {
		return 0, err
	}
	req.Header.Set("X-API-Key", a.token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := a.client.Do(req)
	if err != nil {
		return 0, errors.New("server connection failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNoContent {
		return resp.StatusCode, nil
	}
	if resp.StatusCode != http.StatusOK {
		return resp.StatusCode, fmt.Errorf("server returned HTTP %d", resp.StatusCode)
	}
	if output != nil {
		// Reject oversized responses, including a valid JSON prefix followed by junk.
		b, err := io.ReadAll(io.LimitReader(resp.Body, 65537))
		if err != nil || len(b) > 65536 {
			return 0, errors.New("invalid response size")
		}
		if err := json.Unmarshal(b, output); err != nil {
			return 0, errors.New("invalid server response")
		}
	}
	return resp.StatusCode, nil
}

func (a *agent) refreshSelf(ctx context.Context) error {
	var self pluginSelf
	if _, err := a.request(ctx, http.MethodGet, "/api/plugins/v1/self", nil, &self); err != nil {
		return err
	}
	a.remoteCfg = parsePluginConfig(self.Config, a.defaultPrinterAlias())
	a.lastSelfFetch = time.Now()
	return nil
}

func (a *agent) statePath(deliveryRef string) string {
	return filepath.Join(a.cfg.StateDir, deliveryRef+".json")
}

func (a *agent) readResult(deliveryRef string) (result, error) {
	b, err := os.ReadFile(a.statePath(deliveryRef))
	if err != nil {
		return result{}, err
	}
	var r result
	if err := json.Unmarshal(b, &r); err != nil {
		return result{}, err
	}
	switch r.Status {
	case "sending":
		return result{Status: "uncertain", Reason: "interrupted_previous_attempt"}, nil
	case "sent", "uncertain":
		return r, nil
	default:
		return result{}, errors.New("invalid journal state")
	}
}

// Write the intent before sending any printer bytes. A crash after that point is
// deliberately ambiguous: do not silently print a second copy. OpenResto keeps
// uncertain deliveries for explicit operator replay with a new deliveryRef.
func (a *agent) saveResult(deliveryRef string, r result) error {
	b, err := json.Marshal(r)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(a.cfg.StateDir, ".journal-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err := os.Rename(f.Name(), a.statePath(deliveryRef)); err != nil {
		return err
	}
	return syncDirectory(a.cfg.StateDir)
}

func (a *agent) process(ctx context.Context, d claimedDelivery) result {
	if r, err := a.readResult(d.DeliveryRef); err == nil {
		return r
	} else if !os.IsNotExist(err) {
		return result{Status: "uncertain", Reason: "journal_unreadable"}
	}

	alias := a.remoteCfg.PrinterAlias
	if alias == "" {
		alias = a.defaultPrinterAlias()
	}
	p, ok := a.cfg.Printers[alias]
	if !ok {
		return result{Status: "retry", Reason: "unknown_printer"}
	}

	text, err := formatClaimReceipt(d, a.remoteCfg)
	if err != nil || text == "" || len(text) > 16384 {
		return result{Status: "uncertain", Reason: "invalid_receipt"}
	}

	dialCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	conn, err := a.dial(dialCtx, "tcp", p.Address)
	if err != nil {
		return result{Status: "retry", Reason: "printer_unreachable"}
	}
	defer conn.Close()
	if err := conn.SetWriteDeadline(time.Now().Add(10 * time.Second)); err != nil {
		return result{Status: "retry", Reason: "printer_deadline_failed"}
	}
	if err := a.saveResult(d.DeliveryRef, result{Status: "sending"}); err != nil {
		return result{Status: "retry", Reason: "journal_write_failed"}
	}

	data := receipt(text, p)
	n, err := conn.Write(data)
	r := result{Status: "sent"}
	if err != nil || n != len(data) {
		r = result{Status: "uncertain", Reason: "printer_write_interrupted"}
	}
	// TCP success means accepted by the network stack, not physical printing.
	if err := a.saveResult(d.DeliveryRef, r); err != nil {
		return result{Status: "uncertain", Reason: "journal_commit_failed"}
	}
	return r
}

func (a *agent) tick(ctx context.Context) error {
	if a.lastSelfFetch.IsZero() || time.Since(a.lastSelfFetch) >= 60*time.Second {
		if err := a.refreshSelf(ctx); err != nil {
			return err
		}
	}

	var d claimedDelivery
	status, err := a.request(ctx, http.MethodPost, "/api/plugins/v1/claim", struct{}{}, &d)
	if err != nil {
		return err
	}
	if status == http.StatusNoContent {
		return nil
	}
	if !deliveryRefPattern.MatchString(d.DeliveryRef) || d.Lease == "" || len(d.Lease) > 256 {
		return errors.New("invalid delivery identity")
	}

	r := a.process(ctx, d)
	_, err = a.request(ctx, http.MethodPost, "/api/plugins/v1/result", struct {
		DeliveryRef string `json:"deliveryRef"`
		Lease       string `json:"lease"`
		result
	}{d.DeliveryRef, d.Lease, r}, nil)
	if err == nil {
		log.Printf("delivery %s (%s): %s", d.DeliveryRef, d.EventType, r.Status)
	}
	return err
}

func run(ctx context.Context, a *agent) {
	delay := 5 * time.Second
	for ctx.Err() == nil {
		if err := a.tick(ctx); err != nil {
			if ctx.Err() != nil {
				return
			}
			log.Printf("poll: %v", err)
			delay *= 2
			if delay > 60*time.Second {
				delay = 60 * time.Second
			}
		} else {
			delay = 5 * time.Second
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func main() {
	if len(os.Args) == 3 && os.Args[1] == "--preview" {
		if err := previewCommand(os.Stdout, os.Args[2]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) != 2 {
		log.Fatal("usage: openresto-print-agent CONFIG.json | --preview 58|80")
	}
	b, err := os.ReadFile(os.Args[1])
	if err != nil {
		log.Fatal("could not read configuration")
	}
	var c config
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&c); err != nil {
		log.Fatal("invalid configuration JSON")
	}
	if err := validateConfig(c); err != nil {
		log.Fatal(err)
	}
	b, err = os.ReadFile(c.TokenFile)
	if err != nil {
		log.Fatal("could not read agent token")
	}
	token := strings.TrimSpace(string(b))
	if token == "" || strings.ContainsAny(token, "\r\n") {
		log.Fatal("invalid agent token")
	}
	if err := os.MkdirAll(c.StateDir, 0700); err != nil {
		log.Fatal("cannot create state directory")
	}
	unlock, err := lockState(c.StateDir)
	if err != nil {
		log.Fatal("state directory is already in use or unavailable")
	}
	defer unlock()
	dialer := &net.Dialer{}
	a := &agent{
		cfg:   c,
		token: token,
		dial:  dialer.DialContext,
		client: &http.Client{
			Timeout: 15 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
	a.remoteCfg = parsePluginConfig(nil, a.defaultPrinterAlias())
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, terminationSignal())
	defer stop()
	run(ctx, a)
}
