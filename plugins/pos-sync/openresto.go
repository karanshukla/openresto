package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// openresto is the agent's client for its own OpenResto instance. Everything goes through the
// plugin's X-API-Key, so the scopes in openresto-plugin.json bound what the agent can do.
type openresto struct {
	base   string
	token  string
	client *http.Client
}

type pluginSelf struct {
	RestaurantID *int                       `json:"restaurantId"`
	Enabled      bool                       `json:"enabled"`
	Config       map[string]json.RawMessage `json:"config"`
}

type restaurantTable struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type restaurantInfo struct {
	Timezone string `json:"timezone"`
	Sections []struct {
		Tables []restaurantTable `json:"tables"`
	} `json:"sections"`
	Groups []struct {
		ID      int               `json:"id"`
		Members []restaurantTable `json:"members"`
	} `json:"groups"`
}

type booking struct {
	ID           int       `json:"id"`
	TableID      *int      `json:"tableId"`
	TableGroupID *int      `json:"tableGroupId"`
	Date         time.Time `json:"date"`
	EndTime      time.Time `json:"endTime"`
	IsCancelled  bool      `json:"isCancelled"`
	Status       string    `json:"status"`
	NextStatuses []string  `json:"nextStatuses"`
}

func (b booking) canMoveTo(status string) bool {
	if b.IsCancelled {
		return false
	}
	for _, s := range b.NextStatuses {
		if strings.EqualFold(s, status) {
			return true
		}
	}
	return false
}

type httpStatusError struct{ code int }

func (e httpStatusError) Error() string { return fmt.Sprintf("HTTP %d", e.code) }

const maxResponseBytes = 4 << 20

func (o *openresto) do(ctx context.Context, method, path string, body, out any) error {
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, o.base+path, r)
	if err != nil {
		return err
	}
	req.Header.Set("X-API-Key", o.token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := o.client.Do(req)
	if err != nil {
		return errors.New("OpenResto connection failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNoContent {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return httpStatusError{resp.StatusCode}
	}
	if out == nil {
		return nil
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil || len(b) > maxResponseBytes {
		return errors.New("invalid OpenResto response size")
	}
	if err := json.Unmarshal(b, out); err != nil {
		return errors.New("invalid OpenResto response")
	}
	return nil
}

func (o *openresto) self(ctx context.Context) (pluginSelf, error) {
	var s pluginSelf
	err := o.do(ctx, http.MethodGet, "/api/plugins/v1/self", nil, &s)
	return s, err
}

type claimed struct {
	DeliveryRef string `json:"deliveryRef"`
	Lease       string `json:"lease"`
}

// drainDeliveries acknowledges every queued delivery. The manifest has to subscribe to at least
// one event, and an unacknowledged delivery would sit in the outbox until it expires as
// "uncertain", so the agent takes them and reports them sent without acting on them.
func (o *openresto) drainDeliveries(ctx context.Context, max int) error {
	for i := 0; i < max; i++ {
		var d claimed
		if err := o.do(ctx, http.MethodPost, "/api/plugins/v1/claim", struct{}{}, &d); err != nil {
			return err
		}
		if d.DeliveryRef == "" {
			return nil
		}
		if err := o.do(ctx, http.MethodPost, "/api/plugins/v1/result", map[string]string{
			"deliveryRef": d.DeliveryRef, "lease": d.Lease, "status": "sent",
		}, nil); err != nil {
			return err
		}
	}
	return nil
}

func (o *openresto) restaurant(ctx context.Context, id int) (restaurantInfo, error) {
	var r restaurantInfo
	err := o.do(ctx, http.MethodGet, "/api/Restaurants/"+strconv.Itoa(id), nil, &r)
	return r, err
}

// bookingsOn returns the location's non-cancelled bookings for one service day (the date is
// read in the location's timezone, and a service running past midnight stays with its day).
func (o *openresto) bookingsOn(ctx context.Context, restaurantID int, day string) ([]booking, error) {
	q := url.Values{}
	q.Set("restaurantId", strconv.Itoa(restaurantID))
	q.Set("date", day)
	q.Set("status", "active")
	var out []booking
	err := o.do(ctx, http.MethodGet, "/api/Admin/bookings?"+q.Encode(), nil, &out)
	return out, err
}

func (o *openresto) booking(ctx context.Context, id int) (booking, error) {
	var b booking
	err := o.do(ctx, http.MethodGet, "/api/Admin/bookings/"+strconv.Itoa(id), nil, &b)
	return b, err
}

func (o *openresto) setStatus(ctx context.Context, id int, status string) (booking, error) {
	var b booking
	err := o.do(ctx, http.MethodPost, "/api/Admin/bookings/"+strconv.Itoa(id)+"/status",
		map[string]string{"status": status}, &b)
	return b, err
}
