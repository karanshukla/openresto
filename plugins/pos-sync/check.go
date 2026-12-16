package main

import (
	"context"
	"fmt"
	"io"
	"sort"
	"strconv"
	"time"
)

const checkLookback = 12 * time.Hour

// runCheck is the first thing to run against a real POS: it reads the last few hours of checks
// and shows how each one would resolve to an OpenResto table. It changes no booking and writes
// no journal, so it is safe to run while the plugin is disabled or another agent is running.
func runCheck(ctx context.Context, w io.Writer, a *agent, lookback time.Duration) error {
	self, err := a.resto.self(ctx)
	if err != nil {
		return fmt.Errorf("OpenResto /self: %w", err)
	}
	if self.RestaurantID == nil {
		return errNoLocation
	}
	r, err := a.resto.restaurant(ctx, *self.RestaurantID)
	if err != nil {
		return fmt.Errorf("OpenResto location: %w", err)
	}
	now := a.now()
	a.floor = newFloor(*self.RestaurantID, r, now)
	checks, err := a.pos.Fetch(ctx, now.Add(-lookback), now)
	if err != nil {
		return fmt.Errorf("%s: %w", a.cfg.Vendor, err)
	}

	fmt.Fprintf(w, "OpenResto: location %d (%s), %d tables, plugin enabled: %v\n",
		*self.RestaurantID, a.floor.loc, len(a.floor.tableNames), self.Enabled)
	fmt.Fprintf(w, "%s: %d checks with a table in the last %s\n\n", a.cfg.Vendor, len(checks), lookback)

	unmapped := map[string]int{}
	mapped := 0
	for _, c := range checks {
		state := "open"
		switch {
		case c.Voided:
			state = "voided"
		case c.Paid:
			state = "paid"
		}
		target := "not mapped"
		if id, ok := a.tableFor(c.TableKey); ok {
			target = a.floor.tableNames[id] + " (#" + strconv.Itoa(id) + ")"
			mapped++
		} else {
			unmapped[c.TableKey]++
		}
		fmt.Fprintf(w, "  %s  %-7s %-24q -> %s\n", c.OpenedAt.In(a.floor.loc).Format("Mon 15:04"), state, c.TableKey, target)
	}
	fmt.Fprintf(w, "\n%d of %d checks map to an OpenResto table.\n", mapped, len(checks))
	if len(unmapped) > 0 {
		keys := make([]string, 0, len(unmapped))
		for k := range unmapped {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		fmt.Fprintln(w, "POS tables with no mapping (add them under \"tables\" in config.json to automate them):")
		for _, k := range keys {
			fmt.Fprintf(w, "  %q (%d checks)\n", k, unmapped[k])
		}
	}
	if len(checks) == 0 {
		fmt.Fprintln(w, "No checks found. Open a check on a table in the POS, or check the location id / restaurant GUID.")
	}
	return nil
}
