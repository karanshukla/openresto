package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"time"
)

type squareConfig struct {
	BaseURL    string `json:"baseUrl,omitempty"`
	LocationID string `json:"locationId"`
	TokenFile  string `json:"tokenFile"`
	Version    string `json:"squareVersion,omitempty"`
}

type toastConfig struct {
	BaseURL          string `json:"baseUrl"`
	RestaurantGUID   string `json:"restaurantGuid"`
	ClientID         string `json:"clientId"`
	ClientSecretFile string `json:"clientSecretFile"`
}

type config struct {
	Server              string            `json:"server"`
	TokenFile           string            `json:"tokenFile"`
	StateDir            string            `json:"stateDir"`
	Vendor              string            `json:"vendor"`
	PollIntervalSeconds int               `json:"pollIntervalSeconds,omitempty"`
	MatchTablesByName   bool              `json:"matchTablesByName"`
	Tables              map[string]string `json:"tables,omitempty"`
	Square              *squareConfig     `json:"square,omitempty"`
	Toast               *toastConfig      `json:"toast,omitempty"`
}

const (
	defaultPollInterval = 30 * time.Second
	minPollInterval     = 15 * time.Second
	defaultSquareURL    = "https://connect.squareup.com"
)

func isHTTPSOrigin(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Hostname() != "" &&
		u.User == nil && u.RawQuery == "" && u.Fragment == "" && (u.Path == "" || u.Path == "/")
}

func validateConfig(c config) error {
	if !isHTTPSOrigin(c.Server) {
		return errors.New("server must be an HTTPS origin")
	}
	if c.StateDir == "" || c.TokenFile == "" {
		return errors.New("stateDir and tokenFile are required")
	}
	if c.PollIntervalSeconds != 0 && time.Duration(c.PollIntervalSeconds)*time.Second < minPollInterval {
		return fmt.Errorf("pollIntervalSeconds must be at least %d", int(minPollInterval/time.Second))
	}
	if !c.MatchTablesByName && len(c.Tables) == 0 {
		return errors.New("map at least one POS table in tables, or set matchTablesByName")
	}
	switch c.Vendor {
	case "square":
		if c.Square == nil || c.Square.LocationID == "" || c.Square.TokenFile == "" {
			return errors.New("square.locationId and square.tokenFile are required")
		}
		if c.Square.BaseURL != "" && !isHTTPSOrigin(c.Square.BaseURL) {
			return errors.New("square.baseUrl must be an HTTPS origin")
		}
	case "toast":
		if c.Toast == nil || c.Toast.RestaurantGUID == "" || c.Toast.ClientID == "" || c.Toast.ClientSecretFile == "" {
			return errors.New("toast.restaurantGuid, toast.clientId and toast.clientSecretFile are required")
		}
		if !isHTTPSOrigin(c.Toast.BaseURL) {
			return errors.New("toast.baseUrl must be an HTTPS origin (your Toast API hostname)")
		}
	default:
		return errors.New(`vendor must be "square" or "toast"`)
	}
	return nil
}

func readSecret(path, what string) (string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("could not read %s", what)
	}
	s := strings.TrimSpace(string(b))
	if s == "" || strings.ContainsAny(s, "\r\n") {
		return "", fmt.Errorf("invalid %s", what)
	}
	return s, nil
}

func newHTTPClient() *http.Client {
	return &http.Client{
		Timeout: 20 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

func buildSource(c config, client *http.Client) (posSource, error) {
	switch c.Vendor {
	case "square":
		token, err := readSecret(c.Square.TokenFile, "Square access token")
		if err != nil {
			return nil, err
		}
		base := c.Square.BaseURL
		if base == "" {
			base = defaultSquareURL
		}
		return &squareSource{baseURL: strings.TrimRight(base, "/"), locationID: c.Square.LocationID, token: token, version: c.Square.Version, client: client}, nil
	case "toast":
		secret, err := readSecret(c.Toast.ClientSecretFile, "Toast client secret")
		if err != nil {
			return nil, err
		}
		return &toastSource{baseURL: strings.TrimRight(c.Toast.BaseURL, "/"), restaurantGUID: c.Toast.RestaurantGUID, clientID: c.Toast.ClientID, clientSecret: secret, client: client}, nil
	}
	return nil, errors.New("unknown vendor")
}

func loadConfig(path string) (config, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return config{}, errors.New("could not read configuration")
	}
	var c config
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&c); err != nil {
		return config{}, fmt.Errorf("invalid configuration JSON: %v", err)
	}
	return c, validateConfig(c)
}

func main() {
	check := len(os.Args) == 3 && os.Args[1] == "--check"
	if len(os.Args) != 2 && !check {
		log.Fatal("usage: openresto-pos-agent [--check] CONFIG.json")
	}
	c, err := loadConfig(os.Args[len(os.Args)-1])
	if err != nil {
		log.Fatal(err)
	}
	token, err := readSecret(c.TokenFile, "OpenResto plugin API key")
	if err != nil {
		log.Fatal(err)
	}
	client := newHTTPClient()
	src, err := buildSource(c, client)
	if err != nil {
		log.Fatal(err)
	}
	resto := &openresto{base: strings.TrimRight(c.Server, "/"), token: token, client: client}
	if check {
		a := &agent{cfg: c, resto: resto, pos: src, now: time.Now}
		if err := runCheck(context.Background(), os.Stdout, a, checkLookback); err != nil {
			log.Fatal(err)
		}
		return
	}
	if err := os.MkdirAll(c.StateDir, 0700); err != nil {
		log.Fatal("cannot create state directory")
	}
	unlock, err := lockState(c.StateDir)
	if err != nil {
		log.Fatal("state directory is already in use or unavailable")
	}
	defer unlock()
	j, err := loadJournal(c.StateDir)
	if err != nil {
		log.Fatal(err)
	}

	interval := defaultPollInterval
	if c.PollIntervalSeconds > 0 {
		interval = time.Duration(c.PollIntervalSeconds) * time.Second
	}
	a := &agent{
		cfg:      c,
		resto:    resto,
		pos:      src,
		journal:  j,
		interval: interval,
		now:      time.Now,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, terminationSignal())
	defer stop()
	log.Printf("openresto-pos-agent: %s, polling every %s", c.Vendor, interval)
	a.run(ctx)
}
