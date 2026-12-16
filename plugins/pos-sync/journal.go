package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"
)

// link records what the agent has already done for one POS check, so a check seen again on the
// next poll (or after a restart) never moves its booking twice. Each step is attempted once:
// if staff have since moved the booking back, the agent does not fight them.
type link struct {
	BookingID int       `json:"bookingId"`
	Paid      bool      `json:"paid"`
	Seated    bool      `json:"seated"`
	Finished  bool      `json:"finished"`
	SeenAt    time.Time `json:"seenAt"`
}

// journal holds only POS check ids, booking ids and flags: no guest data, no amounts.
type journal struct {
	dir    string
	Cursor time.Time        `json:"cursor"`
	Links  map[string]*link `json:"links"`
}

const (
	journalFile      = "journal.json"
	journalRetention = 36 * time.Hour
)

func loadJournal(dir string) (*journal, error) {
	j := &journal{dir: dir, Links: map[string]*link{}}
	b, err := os.ReadFile(filepath.Join(dir, journalFile))
	if errors.Is(err, os.ErrNotExist) {
		return j, nil
	}
	if err != nil {
		return nil, errors.New("journal unreadable")
	}
	if err := json.Unmarshal(b, j); err != nil {
		return nil, errors.New("journal corrupt; move it aside to start fresh")
	}
	if j.Links == nil {
		j.Links = map[string]*link{}
	}
	return j, nil
}

func (j *journal) prune(now time.Time) {
	for id, l := range j.Links {
		if now.Sub(l.SeenAt) > journalRetention {
			delete(j.Links, id)
		}
	}
}

// otherUnpaid reports whether a booking still has another check open, so a split bill finishes
// the booking only when the last check is paid.
func (j *journal) otherUnpaid(bookingID int, exceptCheck string) bool {
	for id, l := range j.Links {
		if id != exceptCheck && l.BookingID == bookingID && !l.Paid {
			return true
		}
	}
	return false
}

func (j *journal) save() error {
	b, err := json.Marshal(j)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(j.dir, ".journal-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err := os.Rename(f.Name(), filepath.Join(j.dir, journalFile)); err != nil {
		return err
	}
	return syncDirectory(j.dir)
}
