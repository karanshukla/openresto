package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func testBookingDelivery(ref string, isReplay bool) claimedDelivery {
	payload := `{
		"version":"1",
		"type":"booking.created",
		"occurredAt":"2026-11-25T18:00:00Z",
		"restaurantId":1,
		"isReplay":` + map[bool]string{true: "true", false: "false"}[isReplay] + `,
		"data":{
			"bookingId":42,
			"bookingRef":"ABCD1234",
			"restaurantName":"Bistro Noord",
			"restaurantTimezone":"UTC",
			"date":"2026-11-25T19:00:00Z",
			"seats":4,
			"status":"Booked",
			"customerName":"Alice",
			"specialRequests":"Window seat"
		}
	}`
	return claimedDelivery{
		DeliveryRef: ref,
		Lease:       "lease-token-1",
		EventType:   "booking.created",
		Version:     "1",
		OccurredAt:  "2026-11-25T18:00:00Z",
		IsReplay:    isReplay,
		Payload:     json.RawMessage(payload),
	}
}

func TestValidateConfigRejectsInsecureOrMalformed(t *testing.T) {
	base := config{
		Server:    "https://reservations.example.org",
		Printers:  map[string]printer{"bar": {Address: "127.0.0.1:9100", Cut: true, PaperWidthMM: 80}},
		StateDir:  t.TempDir(),
		TokenFile: "/tmp/token",
	}
	if err := validateConfig(base); err != nil {
		t.Fatalf("expected valid config, got %v", err)
	}
	bad := base
	bad.Server = "http://reservations.example.org"
	if err := validateConfig(bad); err == nil {
		t.Fatal("expected http server URL to be rejected")
	}
	badWidth := base
	badWidth.Printers = map[string]printer{"bar": {Address: "127.0.0.1:9100", PaperWidthMM: 72}}
	if err := validateConfig(badWidth); err == nil {
		t.Fatal("expected unsupported paper width to be rejected")
	}
}

func TestTickAuthenticatesWithApiKeyAndPrintsBooking(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()

	var printed bytes.Buffer
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		c, err := ln.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		_, _ = printed.ReadFrom(c)
	}()

	var gotResult struct {
		DeliveryRef string `json:"deliveryRef"`
		Lease       string `json:"lease"`
		Status      string `json:"status"`
		Reason      string `json:"reason"`
	}
	claimedOnce := false

	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-API-Key") != "or_live_testkey" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/plugins/v1/self":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"pluginId":1,"name":"Receipt Printer","slug":"receipt-printer","transport":"pull","events":["booking.created"],"enabled":true,"config":{"printerAlias":"bar","receiptLocale":"nl","includeSpecialRequests":true}}`))
		case "/api/plugins/v1/claim":
			if claimedOnce {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			claimedOnce = true
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(testBookingDelivery("deliv-001", false))
		case "/api/plugins/v1/result":
			_ = json.NewDecoder(r.Body).Decode(&gotResult)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	dialer := &net.Dialer{}
	a := &agent{
		cfg: config{
			Server:    srv.URL,
			Printers:  map[string]printer{"bar": {Address: ln.Addr().String(), Cut: true, PaperWidthMM: 80}},
			StateDir:  t.TempDir(),
			TokenFile: "unused",
		},
		token:  "or_live_testkey",
		client: srv.Client(),
		dial:   dialer.DialContext,
	}

	if err := a.tick(context.Background()); err != nil {
		t.Fatalf("tick failed: %v", err)
	}
	wg.Wait()

	if gotResult.DeliveryRef != "deliv-001" || gotResult.Status != "sent" {
		t.Fatalf("unexpected result: %+v", gotResult)
	}
	if !bytes.Contains(printed.Bytes(), []byte("NIEUWE RESERVERING")) {
		t.Fatalf("expected localized Dutch heading in ESC/POS bytes, got %q", printed.String())
	}
	if !bytes.Contains(printed.Bytes(), []byte("ABCD1234")) {
		t.Fatalf("expected booking reference in ESC/POS bytes")
	}
}

func TestInterruptedSendingJournalReportsUncertainWithoutReprint(t *testing.T) {
	dir := t.TempDir()
	dialCalls := 0
	a := &agent{
		cfg: config{
			Server:   "https://reservations.example.org",
			Printers: map[string]printer{"bar": {Address: "127.0.0.1:9100", Cut: true, PaperWidthMM: 80}},
			StateDir: dir,
		},
		remoteCfg: pluginConfig{PrinterAlias: "bar", ReceiptLocale: "en", IncludeSpecialRequests: true},
		dial: func(context.Context, string, string) (net.Conn, error) {
			dialCalls++
			return nil, errors.New("should not dial")
		},
	}

	if err := a.saveResult("deliv-crash", result{Status: "sending"}); err != nil {
		t.Fatal(err)
	}

	res := a.process(context.Background(), testBookingDelivery("deliv-crash", false))
	if res.Status != "uncertain" || res.Reason != "interrupted_previous_attempt" {
		t.Fatalf("expected uncertain/interrupted_previous_attempt, got %+v", res)
	}
	if dialCalls != 0 {
		t.Fatalf("expected zero printer dial attempts for interrupted journal entry, got %d", dialCalls)
	}
}

func TestOfflinePrinterReturnsRetry(t *testing.T) {
	a := &agent{
		cfg: config{
			Server:   "https://reservations.example.org",
			Printers: map[string]printer{"bar": {Address: "127.0.0.1:9100", Cut: true, PaperWidthMM: 80}},
			StateDir: t.TempDir(),
		},
		remoteCfg: pluginConfig{PrinterAlias: "bar", ReceiptLocale: "en", IncludeSpecialRequests: true},
		dial: func(context.Context, string, string) (net.Conn, error) {
			return nil, errors.New("connection refused")
		},
	}

	res := a.process(context.Background(), testBookingDelivery("deliv-offline", false))
	if res.Status != "retry" || res.Reason != "printer_unreachable" {
		t.Fatalf("expected retry/printer_unreachable, got %+v", res)
	}
}

func TestFormatClaimReceiptReplayAndLocales(t *testing.T) {
	d := testBookingDelivery("deliv-replay", true)
	text, err := formatClaimReceipt(d, pluginConfig{PrinterAlias: "bar", ReceiptLocale: "en", IncludeSpecialRequests: false})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(text, "REPRINT\nNEW RESERVATION\n") {
		t.Fatalf("expected REPRINT prefix, got:\n%s", text)
	}
	if strings.Contains(text, "Window seat") {
		t.Fatalf("expected special requests omitted when disabled, got:\n%s", text)
	}
}
