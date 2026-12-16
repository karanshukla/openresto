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
	"time"
)

// toastSource polls the orders API with Standard API Access credentials the restaurant creates
// itself (read-only; partner webhooks are not available to it). One Toast order on a table is
// one check here; it counts as paid once every live check on it is PAID or CLOSED. closedDate
// is not used: for an untipped check Toast only sets it at the nightly closeout.
type toastSource struct {
	baseURL        string
	restaurantGUID string
	clientID       string
	clientSecret   string
	client         *http.Client

	accessToken   string
	tokenExpires  time.Time
	tableNames    map[string]string
	tablesFetched time.Time
	now           func() time.Time
}

type toastRef struct {
	GUID string `json:"guid"`
}

type toastOrder struct {
	GUID       string    `json:"guid"`
	Table      *toastRef `json:"table"`
	OpenedDate string    `json:"openedDate"`
	Voided     bool      `json:"voided"`
	Deleted    bool      `json:"deleted"`
	Checks     []struct {
		PaymentStatus string `json:"paymentStatus"`
		Voided        bool   `json:"voided"`
		Deleted       bool   `json:"deleted"`
	} `json:"checks"`
}

const (
	toastPageSize      = 100
	toastMaxPages      = 50
	toastTablesRefresh = time.Hour
	toastTimeLayout    = "2006-01-02T15:04:05.000-0700"
	// Toast's ordersBulk examples send UTC with a literal Z; the agent always queries in UTC.
	toastQueryLayout = "2006-01-02T15:04:05.000Z"
)

func (t *toastSource) clock() time.Time {
	if t.now != nil {
		return t.now()
	}
	return time.Now()
}

func parseToastTime(s string) (time.Time, error) {
	if v, err := time.Parse(toastTimeLayout, s); err == nil {
		return v, nil
	}
	return time.Parse(time.RFC3339, s)
}

func (t *toastSource) Fetch(ctx context.Context, since, until time.Time) ([]posCheck, error) {
	if err := t.refreshTables(ctx); err != nil {
		return nil, err
	}
	var out []posCheck
	for page := 1; page <= toastMaxPages; page++ {
		q := url.Values{}
		q.Set("startDate", since.UTC().Format(toastQueryLayout))
		q.Set("endDate", until.UTC().Format(toastQueryLayout))
		q.Set("pageSize", strconv.Itoa(toastPageSize))
		q.Set("page", strconv.Itoa(page))
		var orders []toastOrder
		if _, err := t.get(ctx, "/orders/v2/ordersBulk?"+q.Encode(), &orders); err != nil {
			return nil, err
		}
		for _, o := range orders {
			if c, ok := t.check(o); ok {
				out = append(out, c)
			}
		}
		if len(orders) < toastPageSize {
			break
		}
	}
	return out, nil
}

func (t *toastSource) check(o toastOrder) (posCheck, bool) {
	if o.GUID == "" || o.Table == nil || o.Table.GUID == "" {
		return posCheck{}, false
	}
	opened, err := parseToastTime(o.OpenedDate)
	if err != nil {
		return posCheck{}, false
	}
	key := t.tableNames[o.Table.GUID]
	if key == "" {
		key = o.Table.GUID
	}
	live, paid := 0, 0
	for _, c := range o.Checks {
		if c.Voided || c.Deleted {
			continue
		}
		live++
		if c.PaymentStatus == "PAID" || c.PaymentStatus == "CLOSED" {
			paid++
		}
	}
	return posCheck{
		ID:       "toast_" + o.GUID,
		TableKey: key,
		OpenedAt: opened,
		Paid:     live > 0 && paid == live,
		Voided:   o.Voided || o.Deleted || (len(o.Checks) > 0 && live == 0),
	}, true
}

func (t *toastSource) refreshTables(ctx context.Context) error {
	if t.tableNames != nil && t.clock().Sub(t.tablesFetched) < toastTablesRefresh {
		return nil
	}
	names := map[string]string{}
	pageToken := ""
	for i := 0; i < toastMaxPages; i++ {
		path := "/config/v2/tables"
		if pageToken != "" {
			path += "?pageToken=" + url.QueryEscape(pageToken)
		}
		var tables []struct {
			GUID string `json:"guid"`
			Name string `json:"name"`
		}
		h, err := t.get(ctx, path, &tables)
		if err != nil {
			return err
		}
		for _, tb := range tables {
			names[tb.GUID] = tb.Name
		}
		pageToken = h.Get("Toast-Next-Page-Token")
		if pageToken == "" {
			break
		}
	}
	t.tableNames, t.tablesFetched = names, t.clock()
	return nil
}

func (t *toastSource) login(ctx context.Context) error {
	if t.accessToken != "" && t.clock().Before(t.tokenExpires) {
		return nil
	}
	b, _ := json.Marshal(map[string]string{
		"clientId": t.clientID, "clientSecret": t.clientSecret, "userAccessType": "TOAST_MACHINE_CLIENT",
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, t.baseURL+"/authentication/v1/authentication/login", bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	var resp struct {
		Token struct {
			AccessToken string `json:"accessToken"`
			ExpiresIn   int    `json:"expiresIn"`
		} `json:"token"`
	}
	if _, err := t.send(req, &resp); err != nil {
		return fmt.Errorf("Toast login: %w", err)
	}
	if resp.Token.AccessToken == "" {
		return errors.New("Toast login returned no token")
	}
	lifetime := time.Duration(resp.Token.ExpiresIn) * time.Second
	if lifetime <= 10*time.Minute {
		lifetime = 10 * time.Minute
	}
	t.accessToken, t.tokenExpires = resp.Token.AccessToken, t.clock().Add(lifetime-5*time.Minute)
	return nil
}

func (t *toastSource) get(ctx context.Context, path string, out any) (http.Header, error) {
	if err := t.login(ctx); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, t.baseURL+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+t.accessToken)
	req.Header.Set("Toast-Restaurant-External-ID", t.restaurantGUID)
	h, err := t.send(req, out)
	var he httpStatusError
	if errors.As(err, &he) && he.code == http.StatusUnauthorized {
		t.accessToken = "" // token revoked or expired early: log in again next tick
	}
	return h, err
}

func (t *toastSource) send(req *http.Request, out any) (http.Header, error) {
	resp, err := t.client.Do(req)
	if err != nil {
		return nil, errors.New("Toast connection failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, httpStatusError{resp.StatusCode}
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil || len(data) > maxResponseBytes {
		return nil, errors.New("invalid Toast response size")
	}
	if err := json.Unmarshal(data, out); err != nil {
		return nil, errors.New("invalid Toast response")
	}
	return resp.Header, nil
}
