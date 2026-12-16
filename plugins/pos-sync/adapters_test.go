package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"
)

func TestSquare_SearchesByUpdatedAtAndPagesThroughCursors(t *testing.T) {
	var bodies []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v2/orders/search" || r.Header.Get("Authorization") != "Bearer sq-token" ||
			r.Header.Get("Square-Version") != "2025-01-23" {
			t.Errorf("unexpected request %s %v", r.URL.Path, r.Header)
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		bodies = append(bodies, body)
		if body["cursor"] == nil {
			_, _ = w.Write([]byte(`{"orders":[
				{"id":"A","ticket_name":"Table 7","state":"OPEN","created_at":"2026-12-12T18:05:00Z"},
				{"id":"NOTICKET","state":"OPEN","created_at":"2026-12-12T18:05:00Z"}],"cursor":"next"}`))
			return
		}
		_, _ = w.Write([]byte(`{"orders":[
			{"id":"B","ticket_name":"Bar 1","state":"COMPLETED","created_at":"2026-12-12T17:00:00Z"},
			{"id":"C","ticket_name":"Table 8","state":"CANCELED","created_at":"2026-12-12T17:00:00Z"}]}`))
	}))
	defer srv.Close()
	s := &squareSource{baseURL: srv.URL, locationID: "LOC", token: "sq-token", version: "2025-01-23", client: srv.Client()}
	got, err := s.Fetch(context.Background(), t0, t0.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	want := []posCheck{
		{ID: "sq_A", TableKey: "Table 7", OpenedAt: t0.Add(5 * time.Minute)},
		{ID: "sq_B", TableKey: "Bar 1", OpenedAt: t0.Add(-time.Hour), Paid: true},
		{ID: "sq_C", TableKey: "Table 8", OpenedAt: t0.Add(-time.Hour), Voided: true},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i].ID != want[i].ID || got[i].TableKey != want[i].TableKey || !got[i].OpenedAt.Equal(want[i].OpenedAt) ||
			got[i].Paid != want[i].Paid || got[i].Voided != want[i].Voided {
			t.Errorf("check %d = %+v, want %+v", i, got[i], want[i])
		}
	}
	filter := bodies[0]["query"].(map[string]any)["filter"].(map[string]any)
	updated := filter["date_time_filter"].(map[string]any)["updated_at"].(map[string]any)
	if updated["start_at"] != "2026-12-12T18:00:00Z" || bodies[0]["location_ids"].([]any)[0] != "LOC" {
		t.Errorf("first request = %v", bodies[0])
	}
	if bodies[1]["cursor"] != "next" {
		t.Errorf("second request did not send the cursor: %v", bodies[1])
	}
}

func TestSquare_ErrorStatusFailsTheFetch(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer srv.Close()
	s := &squareSource{baseURL: srv.URL, locationID: "L", token: "x", version: "v", client: srv.Client()}
	if _, err := s.Fetch(context.Background(), t0, t0); err == nil {
		t.Fatal("want an error")
	}
}

type toastFake struct {
	logins  int
	expire  bool
	orders  [][]toastOrderJSON
	queries []string
}

type toastOrderJSON = map[string]any

func (f *toastFake) handler(t *testing.T) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /authentication/v1/authentication/login", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["clientId"] != "cid" || body["clientSecret"] != "secret" || body["userAccessType"] != "TOAST_MACHINE_CLIENT" {
			t.Errorf("login body = %v", body)
		}
		f.logins++
		_, _ = w.Write([]byte(`{"token":{"accessToken":"tok` + strconv.Itoa(f.logins) + `","expiresIn":86400}}`))
	})
	authed := func(w http.ResponseWriter, r *http.Request) bool {
		if f.expire {
			f.expire = false
			w.WriteHeader(http.StatusUnauthorized)
			return false
		}
		if r.Header.Get("Authorization") != "Bearer tok"+strconv.Itoa(f.logins) || r.Header.Get("Toast-Restaurant-External-ID") != "rguid" {
			t.Errorf("headers = %v", r.Header)
		}
		return true
	}
	mux.HandleFunc("GET /config/v2/tables", func(w http.ResponseWriter, r *http.Request) {
		if !authed(w, r) {
			return
		}
		if r.URL.Query().Get("pageToken") == "" {
			w.Header().Set("Toast-Next-Page-Token", "p2")
			_, _ = w.Write([]byte(`[{"guid":"t7","name":"Table 7"}]`))
			return
		}
		_, _ = w.Write([]byte(`[{"guid":"t8","name":"Table 8"}]`))
	})
	mux.HandleFunc("GET /orders/v2/ordersBulk", func(w http.ResponseWriter, r *http.Request) {
		if !authed(w, r) {
			return
		}
		f.queries = append(f.queries, r.URL.RawQuery)
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		var out []toastOrderJSON
		if page >= 1 && page <= len(f.orders) {
			out = f.orders[page-1]
		}
		if out == nil {
			out = []toastOrderJSON{}
		}
		_ = json.NewEncoder(w).Encode(out)
	})
	return mux
}

func newToast(t *testing.T, f *toastFake) *toastSource {
	srv := httptest.NewServer(f.handler(t))
	t.Cleanup(srv.Close)
	return &toastSource{baseURL: srv.URL, restaurantGUID: "rguid", clientID: "cid", clientSecret: "secret",
		client: srv.Client(), now: func() time.Time { return t0 }}
}

func TestToast_PaidByPaymentStatus_NotClosedDate(t *testing.T) {
	f := &toastFake{orders: [][]toastOrderJSON{{
		{"guid": "o1", "table": map[string]any{"guid": "t7"}, "openedDate": "2026-12-12T18:05:00.000+0000",
			"checks": []any{map[string]any{"paymentStatus": "PAID", "closedDate": nil}}},
		{"guid": "o2", "table": map[string]any{"guid": "t8"}, "openedDate": "2026-12-12T18:05:00.000+0000",
			"checks": []any{map[string]any{"paymentStatus": "CLOSED"}, map[string]any{"paymentStatus": "OPEN"}}},
		{"guid": "o3", "table": map[string]any{"guid": "t8"}, "openedDate": "2026-12-12T18:05:00.000+0000",
			"checks": []any{map[string]any{"paymentStatus": "OPEN", "voided": true}}},
		{"guid": "o4", "table": map[string]any{"guid": "unknown"}, "openedDate": "2026-12-12T18:05:00.000+0000", "voided": true},
		{"guid": "takeout", "openedDate": "2026-12-12T18:05:00.000+0000"},
	}}}
	got, err := newToast(t, f).Fetch(context.Background(), t0, t0.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	type row struct {
		id, key      string
		paid, voided bool
	}
	want := []row{
		{"toast_o1", "Table 7", true, false},
		{"toast_o2", "Table 8", false, false},
		{"toast_o3", "Table 8", false, true},
		{"toast_o4", "unknown", false, true},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i, w := range want {
		g := got[i]
		if g.ID != w.id || g.TableKey != w.key || g.Paid != w.paid || g.Voided != w.voided || !g.OpenedAt.Equal(t0.Add(5*time.Minute)) {
			t.Errorf("check %d = %+v, want %+v", i, g, w)
		}
	}
	if q := f.queries[0]; q != "endDate=2026-12-12T18%3A01%3A00.000Z&page=1&pageSize=100&startDate=2026-12-12T18%3A00%3A00.000Z" {
		t.Errorf("ordersBulk query = %s", q)
	}
}

func TestToast_PagesUntilAShortPage(t *testing.T) {
	full := make([]toastOrderJSON, toastPageSize)
	for i := range full {
		full[i] = toastOrderJSON{"guid": "o" + strconv.Itoa(i), "table": map[string]any{"guid": "t7"},
			"openedDate": "2026-12-12T18:05:00.000+0000", "checks": []any{}}
	}
	f := &toastFake{orders: [][]toastOrderJSON{full, {}}}
	got, err := newToast(t, f).Fetch(context.Background(), t0, t0)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != toastPageSize || len(f.queries) != 2 {
		t.Fatalf("got %d checks over %d pages", len(got), len(f.queries))
	}
}

func TestToast_ReusesTheTokenAndLogsInAgainAfter401(t *testing.T) {
	f := &toastFake{}
	src := newToast(t, f)
	for i := 0; i < 2; i++ {
		if _, err := src.Fetch(context.Background(), t0, t0); err != nil {
			t.Fatal(err)
		}
	}
	if f.logins != 1 {
		t.Fatalf("logins = %d, want 1", f.logins)
	}
	f.expire = true
	if _, err := src.Fetch(context.Background(), t0, t0); err == nil {
		t.Fatal("want the 401 to fail this fetch")
	}
	if _, err := src.Fetch(context.Background(), t0, t0); err != nil {
		t.Fatal(err)
	}
	if f.logins != 2 {
		t.Fatalf("logins = %d, want 2", f.logins)
	}
}

func TestSquare_OmitsTheVersionHeaderUnlessPinned(t *testing.T) {
	var got []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Header.Get("Square-Version"))
		_, _ = w.Write([]byte(`{}`))
	}))
	defer srv.Close()
	s := &squareSource{baseURL: srv.URL, locationID: "L", token: "x", client: srv.Client()}
	if _, err := s.Fetch(context.Background(), t0, t0); err != nil {
		t.Fatal(err)
	}
	if got[0] != "" {
		t.Fatalf("Square-Version = %q, want none", got[0])
	}
}
