package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeResto mimics the slice of OpenResto the agent uses, including the status rules that
// matter here: forward-only nextStatuses, and that posting the previous status inside the
// undo window undoes the last change.
type fakeResto struct {
	mu        sync.Mutex
	enabled   bool
	config    map[string]any
	bookings  map[int]*fakeBooking
	posts     []string
	queued    []string
	acked     []string
	failPosts int
}

type fakeBooking struct {
	booking
	prev string
}

func intp(v int) *int { return &v }

func (f *fakeResto) next(b *fakeBooking) []string {
	if b.IsCancelled {
		return nil
	}
	switch b.Status {
	case "Booked":
		return []string{"Arrived", "Seated", "NoShow"}
	case "Arrived":
		return []string{"Seated"}
	case "Seated":
		return []string{"Finished"}
	}
	return nil
}

func (f *fakeResto) dto(b *fakeBooking) booking {
	out := b.booking
	out.NextStatuses = f.next(b)
	return out
}

func (f *fakeResto) handler(t *testing.T) http.Handler {
	mux := http.NewServeMux()
	write := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	mux.HandleFunc("GET /api/plugins/v1/self", func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		write(w, map[string]any{"restaurantId": 1, "enabled": f.enabled, "config": f.config})
	})
	mux.HandleFunc("POST /api/plugins/v1/claim", func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		if len(f.queued) == 0 {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		ref := f.queued[0]
		f.queued = f.queued[1:]
		write(w, map[string]any{"deliveryRef": ref, "lease": "lease-" + ref})
	})
	mux.HandleFunc("POST /api/plugins/v1/result", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		f.mu.Lock()
		defer f.mu.Unlock()
		if body["lease"] != "lease-"+body["deliveryRef"] || body["status"] != "sent" {
			t.Errorf("bad result ack: %v", body)
		}
		f.acked = append(f.acked, body["deliveryRef"])
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /api/Restaurants/1", func(w http.ResponseWriter, r *http.Request) {
		write(w, map[string]any{
			"timezone": "Europe/Amsterdam",
			"sections": []any{map[string]any{"tables": []any{
				map[string]any{"id": 7, "name": "Table 7"},
				map[string]any{"id": 8, "name": "Table 8"},
				map[string]any{"id": 9, "name": "Bar 1"},
			}}},
			"groups": []any{map[string]any{"id": 50, "members": []any{
				map[string]any{"id": 7}, map[string]any{"id": 8},
			}}},
		})
	})
	mux.HandleFunc("GET /api/Admin/bookings", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("restaurantId") != "1" || r.URL.Query().Get("status") != "active" {
			t.Errorf("unexpected booking query %s", r.URL.RawQuery)
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		out := []booking{}
		for _, b := range f.bookings {
			if !b.IsCancelled {
				out = append(out, f.dto(b))
			}
		}
		write(w, out)
	})
	mux.HandleFunc("GET /api/Admin/bookings/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.Atoi(r.PathValue("id"))
		f.mu.Lock()
		defer f.mu.Unlock()
		b, ok := f.bookings[id]
		if !ok {
			http.NotFound(w, r)
			return
		}
		write(w, f.dto(b))
	})
	mux.HandleFunc("POST /api/Admin/bookings/{id}/status", func(w http.ResponseWriter, r *http.Request) {
		id, _ := strconv.Atoi(r.PathValue("id"))
		var body struct{ Status string }
		_ = json.NewDecoder(r.Body).Decode(&body)
		f.mu.Lock()
		defer f.mu.Unlock()
		if f.failPosts > 0 {
			f.failPosts--
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		b := f.bookings[id]
		f.posts = append(f.posts, r.PathValue("id")+":"+body.Status)
		switch {
		case b.prev != "" && body.Status == b.prev:
			b.Status, b.prev = b.prev, ""
		case slices.Contains(f.next(b), body.Status):
			b.prev, b.Status = b.Status, body.Status
		default:
			w.WriteHeader(http.StatusConflict)
			return
		}
		write(w, f.dto(b))
	})
	return mux
}

type fakePOS struct {
	checks []posCheck
	since  []time.Time
}

func (p *fakePOS) Fetch(_ context.Context, since, _ time.Time) ([]posCheck, error) {
	p.since = append(p.since, since)
	return p.checks, nil
}

var t0 = time.Date(2026, 12, 12, 18, 0, 0, 0, time.UTC)

func setup(t *testing.T, cfg config, bookings ...booking) (*agent, *fakeResto, *fakePOS) {
	t.Helper()
	f := &fakeResto{enabled: true, config: map[string]any{}, bookings: map[int]*fakeBooking{}}
	for _, b := range bookings {
		if b.Status == "" {
			b.Status = "Booked"
		}
		if b.EndTime.IsZero() {
			b.EndTime = b.Date.Add(2 * time.Hour)
		}
		f.bookings[b.ID] = &fakeBooking{booking: b}
	}
	srv := httptest.NewServer(f.handler(t))
	t.Cleanup(srv.Close)
	j, err := loadJournal(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Tables == nil && !cfg.MatchTablesByName {
		cfg.MatchTablesByName = true
	}
	pos := &fakePOS{}
	now := t0
	a := &agent{
		cfg:     cfg,
		resto:   &openresto{base: srv.URL, token: "k", client: srv.Client()},
		pos:     pos,
		journal: j,
		now:     func() time.Time { return now },
	}
	return a, f, pos
}

func mustTick(t *testing.T, a *agent) {
	t.Helper()
	if err := a.tick(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestCheckOpened_SeatsTheBookingOnThatTable_AndPaidFinishesIt(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "table 7", OpenedAt: t0.Add(5 * time.Minute)}}
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Seated" {
		t.Fatalf("status after open = %s, want Seated", got)
	}
	pos.checks[0].Paid = true
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Finished" {
		t.Fatalf("status after paid = %s, want Finished", got)
	}
	mustTick(t, a)
	if want := []string{"1:Seated", "1:Finished"}; !slices.Equal(f.posts, want) {
		t.Fatalf("posts = %v, want %v", f.posts, want)
	}
}

func TestStaffFinishedFirst_AgentPostsNothing(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0, Status: "Seated"})
	f.bookings[1].Status = "Finished"
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0, Paid: true}}
	mustTick(t, a)
	if len(f.posts) != 0 {
		t.Fatalf("posts = %v, want none", f.posts)
	}
}

// Posting the previous status inside OpenResto's undo window would undo a staff change, so the
// agent must only ever post a status that is in nextStatuses.
func TestStaffUndidTheSeat_AgentDoesNotSeatAgainOrUndoIt(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	f.bookings[1].Status, f.bookings[1].prev = "Booked", "" // staff undo
	mustTick(t, a)
	if want := []string{"1:Seated"}; !slices.Equal(f.posts, want) {
		t.Fatalf("posts = %v, want %v", f.posts, want)
	}
}

func TestCheckOnAGroupMember_MatchesTheGroupBooking(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 2, TableGroupID: intp(50), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 8", OpenedAt: t0}}
	mustTick(t, a)
	if got := f.bookings[2].Status; got != "Seated" {
		t.Fatalf("group booking status = %s, want Seated", got)
	}
}

func TestUnmappedTable_IsNeverAutomated(t *testing.T) {
	a, f, pos := setup(t, config{Tables: map[string]string{"T7": "Table 7"}}, booking{ID: 1, TableID: intp(8), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 8", OpenedAt: t0}}
	mustTick(t, a)
	if len(f.posts) != 0 {
		t.Fatalf("posts = %v, want none for a table outside the mapping", f.posts)
	}
}

func TestExplicitMapping_TranslatesPOSNames(t *testing.T) {
	a, f, pos := setup(t, config{Tables: map[string]string{"T7": "Table 7"}}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "t7", OpenedAt: t0}}
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Seated" {
		t.Fatalf("status = %s, want Seated", got)
	}
}

func TestMatchWindow_InsideAndOutside(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	f.config["matchWindowMinutes"] = 30
	pos.checks = []posCheck{
		{ID: "early", TableKey: "Table 7", OpenedAt: t0.Add(-31 * time.Minute)},
		{ID: "late", TableKey: "Table 7", OpenedAt: t0.Add(2*time.Hour + time.Minute)},
	}
	mustTick(t, a)
	if len(f.posts) != 0 {
		t.Fatalf("posts = %v, want none outside the window", f.posts)
	}
	pos.checks = []posCheck{{ID: "ontime", TableKey: "Table 7", OpenedAt: t0.Add(-29 * time.Minute)}}
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Seated" {
		t.Fatalf("status = %s, want Seated inside the window", got)
	}
}

func TestTwoSittingsOnOneTable_NearestStartWins(t *testing.T) {
	a, f, pos := setup(t, config{},
		booking{ID: 1, TableID: intp(7), Date: t0, EndTime: t0.Add(2 * time.Hour)},
		booking{ID: 2, TableID: intp(7), Date: t0.Add(2 * time.Hour)})
	f.bookings[1].Status = "Finished"
	pos.checks = []posCheck{{ID: "c2", TableKey: "Table 7", OpenedAt: t0.Add(110 * time.Minute)}}
	mustTick(t, a)
	if f.bookings[2].Status != "Seated" || f.bookings[1].Status != "Finished" {
		t.Fatalf("statuses = %s/%s, want Finished/Seated", f.bookings[1].Status, f.bookings[2].Status)
	}
}

func TestSplitBill_FinishesOnlyWhenTheLastCheckIsPaid(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{
		{ID: "a", TableKey: "Table 7", OpenedAt: t0},
		{ID: "b", TableKey: "Table 7", OpenedAt: t0.Add(time.Minute)},
	}
	mustTick(t, a)
	pos.checks[0].Paid = true
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Seated" {
		t.Fatalf("status with one check open = %s, want Seated", got)
	}
	pos.checks[1].Paid = true
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Finished" {
		t.Fatalf("status after both paid = %s, want Finished", got)
	}
}

func TestPaidBeforeEverSeen_SeatsThenFinishes(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0, Status: "Arrived"})
	f.config["seatOnCheckOpen"] = false
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0, Paid: true}}
	mustTick(t, a)
	if want := []string{"1:Seated", "1:Finished"}; !slices.Equal(f.posts, want) {
		t.Fatalf("posts = %v, want %v", f.posts, want)
	}
}

func TestSeatOnOpenOff_LeavesSeatingToStaff(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	f.config["seatOnCheckOpen"] = false
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	if len(f.posts) != 0 {
		t.Fatalf("posts = %v, want none", f.posts)
	}
}

func TestDryRun_ChangesNothing(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	f.config["dryRun"] = true
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0, Paid: true}}
	mustTick(t, a)
	if len(f.posts) != 0 {
		t.Fatalf("posts = %v, want none in dry run", f.posts)
	}
}

func TestVoidedCheck_LinksNothing(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0, Voided: true}}
	mustTick(t, a)
	if len(f.posts) != 0 || len(a.journal.Links) != 0 {
		t.Fatalf("posts = %v links = %d, want none", f.posts, len(a.journal.Links))
	}
}

func TestServerError_IsRetriedNextTick(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	f.failPosts = 1
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	if f.bookings[1].Status != "Booked" {
		t.Fatal("first post should have failed")
	}
	mustTick(t, a)
	if got := f.bookings[1].Status; got != "Seated" {
		t.Fatalf("status after retry = %s, want Seated", got)
	}
}

func TestDisabledPlugin_DoesNothingAndSkipsTheBacklog(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	f.enabled = false
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	if len(f.posts) != 0 || len(pos.since) != 0 {
		t.Fatalf("disabled agent polled the POS or posted: %v", f.posts)
	}
	if !a.journal.Cursor.Equal(t0) {
		t.Fatalf("cursor = %v, want %v", a.journal.Cursor, t0)
	}
}

func TestQueuedDeliveries_AreAcknowledged(t *testing.T) {
	a, f, _ := setup(t, config{})
	f.queued = []string{"d1", "d2"}
	mustTick(t, a)
	if !slices.Equal(f.acked, []string{"d1", "d2"}) {
		t.Fatalf("acked = %v", f.acked)
	}
}

func TestJournal_SurvivesARestart(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	j, err := loadJournal(a.journal.dir)
	if err != nil {
		t.Fatal(err)
	}
	if l := j.Links["c1"]; l == nil || l.BookingID != 1 || !l.Seated {
		t.Fatalf("reloaded link = %+v", l)
	}
	f.bookings[1].Status = "Booked"
	a.journal = j
	mustTick(t, a)
	if len(f.posts) != 1 {
		t.Fatalf("posts after restart = %v, want the one from before", f.posts)
	}
}

func TestParseSettings_ClampsTheWindow(t *testing.T) {
	raw := func(s string) map[string]json.RawMessage {
		var m map[string]json.RawMessage
		_ = json.Unmarshal([]byte(s), &m)
		return m
	}
	if got := parseSettings(raw(`{"matchWindowMinutes": 180}`)).MatchWindow; got != 180*time.Minute {
		t.Fatalf("180 -> %v", got)
	}
	if got := parseSettings(raw(`{"matchWindowMinutes": 181}`)).MatchWindow; got != 30*time.Minute {
		t.Fatalf("181 -> %v, want the default", got)
	}
	s := parseSettings(nil)
	if !s.SeatOnOpen || !s.FinishOnPay || s.DryRun {
		t.Fatalf("defaults = %+v", s)
	}
}

func TestValidateConfig(t *testing.T) {
	ok := config{Server: "https://resto.example", TokenFile: "t", StateDir: "s", Vendor: "square",
		MatchTablesByName: true, Square: &squareConfig{LocationID: "L", TokenFile: "sq"}}
	if err := validateConfig(ok); err != nil {
		t.Fatal(err)
	}
	cases := map[string]func(*config){
		"http server":    func(c *config) { c.Server = "http://resto.example" },
		"no tables":      func(c *config) { c.MatchTablesByName = false },
		"unknown vendor": func(c *config) { c.Vendor = "clover" },
		"fast poll":      func(c *config) { c.PollIntervalSeconds = 5 },
		"toast no host": func(c *config) {
			c.Vendor = "toast"
			c.Toast = &toastConfig{RestaurantGUID: "g", ClientID: "i", ClientSecretFile: "f"}
		},
	}
	for name, mutate := range cases {
		c := ok
		mutate(&c)
		if err := validateConfig(c); err == nil || strings.TrimSpace(err.Error()) == "" {
			t.Errorf("%s: want an error", name)
		}
	}
}

// Staff finish the sitting themselves, then the check is paid. Posting "Seated" now would be
// the previous status inside OpenResto's undo window, which reopens the table.
func TestStaffFinishedBeforePayment_AgentDoesNotUndoIt(t *testing.T) {
	a, f, pos := setup(t, config{}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{{ID: "c1", TableKey: "Table 7", OpenedAt: t0}}
	mustTick(t, a)
	f.bookings[1].prev, f.bookings[1].Status = "Seated", "Finished" // staff tap
	pos.checks[0].Paid = true
	mustTick(t, a)
	if want := []string{"1:Seated"}; !slices.Equal(f.posts, want) {
		t.Fatalf("posts = %v, want %v", f.posts, want)
	}
	if got := f.bookings[1].Status; got != "Finished" {
		t.Fatalf("status = %s, want Finished", got)
	}
}

func TestExampleConfigs_Load(t *testing.T) {
	for _, path := range []string{"config.example.json", "config.toast.example.json"} {
		if _, err := loadConfig(path); err != nil {
			t.Errorf("%s: %v", path, err)
		}
	}
}

// The owner edits these in OpenResto; a renamed key in one place would silently fall back to
// the default in the other.
func TestManifest_DeclaresEverySettingTheAgentReads(t *testing.T) {
	b, err := os.ReadFile("openresto-plugin.json")
	if err != nil {
		t.Fatal(err)
	}
	var m struct {
		Transport    string `json:"transport"`
		ConfigSchema []struct {
			Key          string          `json:"key"`
			DefaultValue json.RawMessage `json:"defaultValue"`
		} `json:"configSchema"`
	}
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatal(err)
	}
	defaults := map[string]json.RawMessage{}
	for _, f := range m.ConfigSchema {
		defaults[f.Key] = f.DefaultValue
	}
	for _, key := range []string{"seatOnCheckOpen", "finishOnCheckPaid", "matchWindowMinutes", "dryRun"} {
		if _, ok := defaults[key]; !ok {
			t.Errorf("manifest lacks %s", key)
		}
	}
	if got, want := parseSettings(defaults), parseSettings(nil); got != want {
		t.Errorf("manifest defaults %+v differ from the agent's %+v", got, want)
	}
	if m.Transport != "pull" {
		t.Errorf("transport = %s", m.Transport)
	}
}

func TestCheckCommand_ShowsMappingAndChangesNothing(t *testing.T) {
	a, f, pos := setup(t, config{Tables: map[string]string{"T7": "Table 7"}}, booking{ID: 1, TableID: intp(7), Date: t0})
	pos.checks = []posCheck{
		{ID: "a", TableKey: "T7", OpenedAt: t0, Paid: true},
		{ID: "b", TableKey: "Patio 3", OpenedAt: t0},
		{ID: "c", TableKey: "Patio 3", OpenedAt: t0, Voided: true},
	}
	var out strings.Builder
	if err := runCheck(context.Background(), &out, a, checkLookback); err != nil {
		t.Fatal(err)
	}
	s := out.String()
	for _, want := range []string{`"T7"`, "-> Table 7 (#7)", "1 of 3 checks map", `"Patio 3" (2 checks)`, "19:00"} {
		if !strings.Contains(s, want) {
			t.Errorf("output lacks %q:\n%s", want, s)
		}
	}
	if len(f.posts) != 0 || !pos.since[0].Equal(t0.Add(-checkLookback)) {
		t.Fatalf("posts = %v since = %v", f.posts, pos.since)
	}
}
