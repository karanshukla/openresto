package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"
)

// squareSource reads orders with SearchOrders, using a personal access token on the seller's
// own Square account. The Orders API has no table field, so the order's ticket_name (what an
// open ticket is called on the register, e.g. "Table 7") is what maps to an OpenResto table.
type squareSource struct {
	baseURL    string
	locationID string
	token      string
	version    string
	client     *http.Client
}

type squareOrder struct {
	ID         string `json:"id"`
	TicketName string `json:"ticket_name"`
	State      string `json:"state"`
	CreatedAt  string `json:"created_at"`
}

const squareMaxPages = 20

func (s *squareSource) Fetch(ctx context.Context, since, until time.Time) ([]posCheck, error) {
	var out []posCheck
	cursor := ""
	for page := 0; page < squareMaxPages; page++ {
		body := map[string]any{
			"location_ids": []string{s.locationID},
			"query": map[string]any{
				"filter": map[string]any{
					"state_filter": map[string]any{"states": []string{"OPEN", "COMPLETED", "CANCELED"}},
					"date_time_filter": map[string]any{
						"updated_at": map[string]string{
							"start_at": since.UTC().Format(time.RFC3339),
							"end_at":   until.UTC().Format(time.RFC3339),
						},
					},
				},
				"sort": map[string]string{"sort_field": "UPDATED_AT", "sort_order": "ASC"},
			},
		}
		if cursor != "" {
			body["cursor"] = cursor
		}
		var resp struct {
			Orders []squareOrder `json:"orders"`
			Cursor string        `json:"cursor"`
		}
		if err := s.post(ctx, "/v2/orders/search", body, &resp); err != nil {
			return nil, err
		}
		for _, o := range resp.Orders {
			if c, ok := squareCheck(o); ok {
				out = append(out, c)
			}
		}
		if resp.Cursor == "" {
			return out, nil
		}
		cursor = resp.Cursor
	}
	return out, nil
}

func squareCheck(o squareOrder) (posCheck, bool) {
	if o.ID == "" || o.TicketName == "" {
		return posCheck{}, false
	}
	opened, err := time.Parse(time.RFC3339, o.CreatedAt)
	if err != nil {
		return posCheck{}, false
	}
	return posCheck{
		ID:       "sq_" + o.ID,
		TableKey: o.TicketName,
		OpenedAt: opened,
		Paid:     o.State == "COMPLETED",
		Voided:   o.State == "CANCELED",
	}, true
}

func (s *squareSource) post(ctx context.Context, path string, body, out any) error {
	b, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.baseURL+path, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.token)
	// Without the header Square uses the version pinned to the seller's own application.
	if s.version != "" {
		req.Header.Set("Square-Version", s.version)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		return errors.New("Square connection failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("Square returned HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil || len(data) > maxResponseBytes {
		return errors.New("invalid Square response size")
	}
	if err := json.Unmarshal(data, out); err != nil {
		return errors.New("invalid Square response")
	}
	return nil
}
