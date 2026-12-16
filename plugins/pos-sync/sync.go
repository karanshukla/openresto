package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"math"
	"strings"
	"time"
	_ "time/tzdata" // the agent may run on a host with no zoneinfo (Windows, scratch images)
)

// posCheck is one POS check (Toast) or order/ticket (Square), reduced to what drives a booking.
type posCheck struct {
	ID       string
	TableKey string // the POS table's name (Toast) or the ticket name (Square)
	OpenedAt time.Time
	Paid     bool
	Voided   bool
}

type posSource interface {
	// Fetch returns checks created or changed in [since, until].
	Fetch(ctx context.Context, since, until time.Time) ([]posCheck, error)
}

// settings are the owner-editable values from the plugin's configSchema, read on every tick.
type settings struct {
	SeatOnOpen  bool
	FinishOnPay bool
	MatchWindow time.Duration
	DryRun      bool
}

const (
	defaultMatchWindowMinutes = 30
	maxMatchWindowMinutes     = 180
	firstRunLookback          = 10 * time.Minute
	maxLookback               = 12 * time.Hour
	fetchOverlap              = 2 * time.Minute
	restaurantRefresh         = 5 * time.Minute
)

func parseSettings(raw map[string]json.RawMessage) settings {
	s := settings{SeatOnOpen: true, FinishOnPay: true, MatchWindow: defaultMatchWindowMinutes * time.Minute}
	readBool := func(key string, dst *bool) {
		var v bool
		if b, ok := raw[key]; ok && json.Unmarshal(b, &v) == nil {
			*dst = v
		}
	}
	readBool("seatOnCheckOpen", &s.SeatOnOpen)
	readBool("finishOnCheckPaid", &s.FinishOnPay)
	readBool("dryRun", &s.DryRun)
	var minutes float64
	if b, ok := raw["matchWindowMinutes"]; ok && json.Unmarshal(b, &minutes) == nil &&
		minutes >= 0 && minutes <= maxMatchWindowMinutes {
		s.MatchWindow = time.Duration(math.Round(minutes)) * time.Minute
	}
	return s
}

type floor struct {
	restaurantID int
	loc          *time.Location
	tablesByName map[string]int
	tableNames   map[int]string
	groupMembers map[int]map[int]bool
	fetchedAt    time.Time
}

func normalizeName(s string) string {
	return strings.ToLower(strings.Join(strings.Fields(s), " "))
}

func newFloor(id int, r restaurantInfo, now time.Time) *floor {
	loc, err := time.LoadLocation(r.Timezone)
	if err != nil {
		loc = time.UTC
	}
	f := &floor{restaurantID: id, loc: loc, tablesByName: map[string]int{}, tableNames: map[int]string{}, groupMembers: map[int]map[int]bool{}, fetchedAt: now}
	for _, s := range r.Sections {
		for _, t := range s.Tables {
			if n := normalizeName(t.Name); n != "" {
				f.tablesByName[n] = t.ID
				f.tableNames[t.ID] = t.Name
			}
		}
	}
	for _, g := range r.Groups {
		m := map[int]bool{}
		for _, t := range g.Members {
			m[t.ID] = true
		}
		f.groupMembers[g.ID] = m
	}
	return f
}

func (f *floor) holds(b booking, tableID int) bool {
	if b.TableID != nil && *b.TableID == tableID {
		return true
	}
	return b.TableGroupID != nil && f.groupMembers[*b.TableGroupID][tableID]
}

type agent struct {
	cfg      config
	resto    *openresto
	pos      posSource
	journal  *journal
	floor    *floor
	interval time.Duration
	now      func() time.Time
	unmapped map[string]bool
}

var errNoLocation = errors.New("plugin is not scoped to a location; reinstall it for one location in OpenResto")

// tableFor resolves a POS table to an OpenResto table id: an explicit mapping wins, then (if
// enabled) a table with the same name. An unmapped table is never automated.
func (a *agent) tableFor(key string) (int, bool) {
	name, mapped := a.cfg.Tables[key]
	if !mapped {
		for k, v := range a.cfg.Tables {
			if normalizeName(k) == normalizeName(key) {
				name, mapped = v, true
				break
			}
		}
	}
	if !mapped {
		if !a.cfg.MatchTablesByName {
			return 0, false
		}
		name = key
	}
	id, ok := a.floor.tablesByName[normalizeName(name)]
	return id, ok
}

// noteUnmapped logs each POS table that resolves to nothing once per run, so an owner building
// the mapping can see what the POS calls its tables.
func (a *agent) noteUnmapped(key string) {
	if a.unmapped == nil {
		a.unmapped = map[string]bool{}
	}
	if !a.unmapped[key] {
		a.unmapped[key] = true
		log.Printf("POS table %q maps to no OpenResto table; its checks are ignored", key)
	}
}

type dayCache map[string][]booking

// bookingsAround fetches the service day the check opened on plus the day before, since a
// service that runs past midnight files its late bookings under the earlier day.
func (a *agent) bookingsAround(ctx context.Context, t time.Time, cache dayCache) ([]booking, error) {
	local := t.In(a.floor.loc)
	var all []booking
	for _, d := range []time.Time{local.AddDate(0, 0, -1), local} {
		key := d.Format("2006-01-02")
		day, ok := cache[key]
		if !ok {
			var err error
			day, err = a.resto.bookingsOn(ctx, a.floor.restaurantID, key)
			if err != nil {
				return nil, err
			}
			cache[key] = day
		}
		all = append(all, day...)
	}
	return all, nil
}

// match picks the booking a newly seen check belongs to: same table (or a group containing it),
// not ended or cancelled, and the check opened between window-before-start and the sitting's end.
// The booking whose start is nearest the check's opening wins.
func (a *agent) match(c posCheck, tableID int, window time.Duration, candidates []booking) (booking, bool) {
	var best booking
	bestGap := time.Duration(math.MaxInt64)
	for _, b := range candidates {
		if b.IsCancelled || !a.floor.holds(b, tableID) {
			continue
		}
		switch b.Status {
		case "Booked", "Arrived", "Seated":
		default:
			continue
		}
		if c.OpenedAt.Before(b.Date.Add(-window)) || (!b.EndTime.IsZero() && c.OpenedAt.After(b.EndTime)) {
			continue
		}
		gap := c.OpenedAt.Sub(b.Date)
		if gap < 0 {
			gap = -gap
		}
		if gap < bestGap {
			best, bestGap = b, gap
		}
	}
	return best, bestGap != time.Duration(math.MaxInt64)
}

// advance moves a booking to status only when OpenResto currently offers that move, so the
// agent never goes backwards, never triggers the undo of a staff change, and never touches a
// finished, no-show or cancelled booking. done is false only for errors worth retrying.
func (a *agent) advance(ctx context.Context, bookingID int, status string, s settings) (done bool) {
	b, err := a.resto.booking(ctx, bookingID)
	if err != nil {
		var he httpStatusError
		if errors.As(err, &he) && he.code == 404 {
			return true
		}
		log.Printf("booking %d: read failed: %v", bookingID, err)
		return false
	}
	if !b.canMoveTo(status) {
		return true
	}
	if s.DryRun {
		log.Printf("dry run: would mark booking %d %s (now %s)", bookingID, status, b.Status)
		return true
	}
	if _, err := a.resto.setStatus(ctx, bookingID, status); err != nil {
		var he httpStatusError
		if errors.As(err, &he) && he.code >= 400 && he.code < 500 && he.code != 429 {
			log.Printf("booking %d: OpenResto refused %s (HTTP %d)", bookingID, status, he.code)
			return true
		}
		log.Printf("booking %d: %s failed: %v", bookingID, status, err)
		return false
	}
	log.Printf("booking %d: %s -> %s", bookingID, b.Status, status)
	return true
}

func (a *agent) reconcile(ctx context.Context, c posCheck, s settings, cache dayCache, now time.Time) {
	l := a.journal.Links[c.ID]
	if l != nil {
		l.SeenAt = now
	}
	if c.Voided {
		// A voided check no longer keeps its booking open for a split bill.
		if l != nil {
			l.Paid = true
		}
		return
	}
	if l == nil {
		tableID, ok := a.tableFor(c.TableKey)
		if !ok {
			a.noteUnmapped(c.TableKey)
			return
		}
		candidates, err := a.bookingsAround(ctx, c.OpenedAt, cache)
		if err != nil {
			log.Printf("bookings: %v", err)
			return
		}
		b, ok := a.match(c, tableID, s.MatchWindow, candidates)
		if !ok {
			return
		}
		l = &link{BookingID: b.ID, SeenAt: now}
		a.journal.Links[c.ID] = l
		log.Printf("check %s linked to booking %d", c.ID, b.ID)
	}
	if c.Paid {
		l.Paid = true
	}
	if s.SeatOnOpen && !l.Seated {
		l.Seated = a.advance(ctx, l.BookingID, "Seated", s)
	}
	if l.Paid && s.FinishOnPay && !l.Finished && !a.journal.otherUnpaid(l.BookingID, c.ID) {
		// A party paid without ever being marked seated: they were there, so seat then finish.
		if a.advance(ctx, l.BookingID, "Seated", s) {
			l.Finished = a.advance(ctx, l.BookingID, "Finished", s)
		}
	}
}

func (a *agent) tick(ctx context.Context) error {
	now := a.now()
	self, err := a.resto.self(ctx)
	if err != nil {
		return err
	}
	if err := a.resto.drainDeliveries(ctx, 20); err != nil {
		return err
	}
	if self.RestaurantID == nil {
		return errNoLocation
	}
	if !self.Enabled {
		// Disabled: do nothing, and don't replay what happened meanwhile once re-enabled.
		a.journal.Cursor = now
		return a.journal.save()
	}
	if a.floor == nil || a.floor.restaurantID != *self.RestaurantID || now.Sub(a.floor.fetchedAt) > restaurantRefresh {
		r, err := a.resto.restaurant(ctx, *self.RestaurantID)
		if err != nil {
			return err
		}
		a.floor = newFloor(*self.RestaurantID, r, now)
	}
	s := parseSettings(self.Config)

	since := a.journal.Cursor
	if since.IsZero() {
		since = now.Add(-firstRunLookback)
	}
	if now.Sub(since) > maxLookback {
		since = now.Add(-maxLookback)
	}
	checks, err := a.pos.Fetch(ctx, since.Add(-fetchOverlap), now)
	if err != nil {
		return err
	}
	cache := dayCache{}
	for _, c := range checks {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		a.reconcile(ctx, c, s, cache, now)
	}
	a.journal.Cursor = now
	a.journal.prune(now)
	return a.journal.save()
}

func (a *agent) run(ctx context.Context) {
	delay := a.interval
	for ctx.Err() == nil {
		if err := a.tick(ctx); err != nil {
			if ctx.Err() != nil {
				return
			}
			log.Printf("poll: %v", err)
			delay *= 2
			if delay > 5*time.Minute {
				delay = 5 * time.Minute
			}
		} else {
			delay = a.interval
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
