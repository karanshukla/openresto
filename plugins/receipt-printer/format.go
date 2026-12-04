package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

type pluginConfig struct {
	PrinterAlias           string
	ReceiptLocale          string
	IncludeSpecialRequests bool
}

type pluginEnvelope struct {
	Version      string          `json:"version"`
	Type         string          `json:"type"`
	OccurredAt   string          `json:"occurredAt"`
	RestaurantID *int            `json:"restaurantId"`
	IsReplay     bool            `json:"isReplay"`
	Data         json.RawMessage `json:"data"`
}

type bookingEventData struct {
	BookingID          int     `json:"bookingId"`
	BookingRef         string  `json:"bookingRef"`
	RestaurantName     string  `json:"restaurantName"`
	RestaurantTimezone string  `json:"restaurantTimezone"`
	Date               string  `json:"date"`
	Seats              int     `json:"seats"`
	Status             string  `json:"status"`
	SectionName        *string `json:"sectionName"`
	TableName          *string `json:"tableName"`
	TableGroupName     *string `json:"tableGroupName"`
	CustomerName       *string `json:"customerName"`
	SpecialRequests    *string `json:"specialRequests"`
}

type testEventData struct {
	PluginName     string  `json:"pluginName"`
	RestaurantName *string `json:"restaurantName"`
	Message        string  `json:"message"`
}

type receiptStrings struct {
	Reprint      string
	NewBooking   string
	Updated      string
	Cancelled    string
	TestReceipt  string
	Guests       string
	Name         string
	Reference    string
	Table        string
	Section      string
	Notes        string
	Weekdays     [7]string
}

var locales = map[string]receiptStrings{
	"en": {
		Reprint:     "REPRINT",
		NewBooking:  "NEW RESERVATION",
		Updated:     "RESERVATION UPDATED",
		Cancelled:   "RESERVATION CANCELLED",
		TestReceipt: "PRINTER TEST",
		Guests:      "Guests",
		Name:        "Name",
		Reference:   "Reference",
		Table:       "Table",
		Section:     "Section",
		Notes:       "Notes",
		Weekdays:    [7]string{"SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"},
	},
	"nl": {
		Reprint:     "HERDRUK",
		NewBooking:  "NIEUWE RESERVERING",
		Updated:     "RESERVERING GEWIJZIGD",
		Cancelled:   "RESERVERING GEANNULEERD",
		TestReceipt: "PRINTERTEST",
		Guests:      "Gasten",
		Name:        "Naam",
		Reference:   "Referentie",
		Table:       "Tafel",
		Section:     "Ruimte",
		Notes:       "Opmerking",
		Weekdays:    [7]string{"ZONDAG", "MAANDAG", "DINSDAG", "WOENSDAG", "DONDERDAG", "VRIJDAG", "ZATERDAG"},
	},
	"de": {
		Reprint:     "NACHDRUCK",
		NewBooking:  "NEUE RESERVIERUNG",
		Updated:     "RESERVIERUNG GEAENDERT",
		Cancelled:   "RESERVIERUNG STORNIERT",
		TestReceipt: "DRUCKERTEST",
		Guests:      "Gaeste",
		Name:        "Name",
		Reference:   "Referenz",
		Table:       "Tisch",
		Section:     "Bereich",
		Notes:       "Hinweis",
		Weekdays:    [7]string{"SONNTAG", "MONTAG", "DIENSTAG", "MITTWOCH", "DONNERSTAG", "FREITAG", "SAMSTAG"},
	},
	"fr": {
		Reprint:     "REIMPRESSION",
		NewBooking:  "NOUVELLE RESERVATION",
		Updated:     "RESERVATION MODIFIEE",
		Cancelled:   "RESERVATION ANNULEE",
		TestReceipt: "TEST IMPRIMANTE",
		Guests:      "Convives",
		Name:        "Nom",
		Reference:   "Reference",
		Table:       "Table",
		Section:     "Salle",
		Notes:       "Note",
		Weekdays:    [7]string{"DIMANCHE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI"},
	},
	"es": {
		Reprint:     "REIMPRESION",
		NewBooking:  "NUEVA RESERVA",
		Updated:     "RESERVA MODIFICADA",
		Cancelled:   "RESERVA CANCELADA",
		TestReceipt: "PRUEBA DE IMPRESORA",
		Guests:      "Personas",
		Name:        "Nombre",
		Reference:   "Referencia",
		Table:       "Mesa",
		Section:     "Zona",
		Notes:       "Nota",
		Weekdays:    [7]string{"DOMINGO", "LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES", "SABADO"},
	},
}

func stringsForLocale(locale string) receiptStrings {
	if s, ok := locales[strings.ToLower(strings.TrimSpace(locale))]; ok {
		return s
	}
	return locales["en"]
}

func parsePluginConfig(raw map[string]json.RawMessage, fallbackAlias string) pluginConfig {
	cfg := pluginConfig{
		PrinterAlias:           fallbackAlias,
		ReceiptLocale:          "en",
		IncludeSpecialRequests: true,
	}
	if raw == nil {
		return cfg
	}
	if v, ok := raw["printerAlias"]; ok {
		var s string
		if json.Unmarshal(v, &s) == nil && strings.TrimSpace(s) != "" {
			cfg.PrinterAlias = strings.TrimSpace(s)
		}
	}
	if v, ok := raw["receiptLocale"]; ok {
		var s string
		if json.Unmarshal(v, &s) == nil && strings.TrimSpace(s) != "" {
			cfg.ReceiptLocale = strings.ToLower(strings.TrimSpace(s))
		}
	}
	if v, ok := raw["includeSpecialRequests"]; ok {
		var b bool
		if json.Unmarshal(v, &b) == nil {
			cfg.IncludeSpecialRequests = b
		}
	}
	return cfg
}

func formatClaimReceipt(c claimedDelivery, pcfg pluginConfig) (string, error) {
	loc := stringsForLocale(pcfg.ReceiptLocale)
	var env pluginEnvelope
	if len(c.Payload) > 0 {
		if err := json.Unmarshal(c.Payload, &env); err != nil {
			return "", fmt.Errorf("invalid payload envelope: %w", err)
		}
	}

	var lines []string
	if c.IsReplay || env.IsReplay {
		lines = append(lines, loc.Reprint)
	}

	switch c.EventType {
	case "plugin.test":
		var td testEventData
		_ = json.Unmarshal(env.Data, &td)
		lines = append(lines, loc.TestReceipt)
		if td.RestaurantName != nil && strings.TrimSpace(*td.RestaurantName) != "" {
			lines = append(lines, strings.TrimSpace(*td.RestaurantName))
		} else if td.PluginName != "" {
			lines = append(lines, td.PluginName)
		} else {
			lines = append(lines, "OpenResto")
		}
		lines = append(lines, "--------------------------------")
		ts := parseTime(c.OccurredAt, "UTC")
		lines = append(lines, loc.Weekdays[ts.Weekday()])
		lines = append(lines, ts.Format("02-01-2006 15:04"))
		msg := strings.TrimSpace(td.Message)
		if msg == "" {
			msg = "OpenResto plugin connectivity test"
		}
		lines = append(lines, msg)
		return strings.Join(lines, "\n"), nil

	case "booking.created", "booking.updated", "booking.cancelled":
		var bd bookingEventData
		if err := json.Unmarshal(env.Data, &bd); err != nil {
			return "", fmt.Errorf("invalid booking event payload: %w", err)
		}
		switch c.EventType {
		case "booking.created":
			lines = append(lines, loc.NewBooking)
		case "booking.updated":
			lines = append(lines, loc.Updated)
		case "booking.cancelled":
			lines = append(lines, loc.Cancelled)
		}
		if strings.TrimSpace(bd.RestaurantName) != "" {
			lines = append(lines, strings.TrimSpace(bd.RestaurantName))
		}
		lines = append(lines, "--------------------------------")

		when := parseTime(bd.Date, bd.RestaurantTimezone)
		lines = append(lines, loc.Weekdays[when.Weekday()])
		lines = append(lines, when.Format("02-01-2006 15:04"))
		lines = append(lines, fmt.Sprintf("%s: %d", loc.Guests, bd.Seats))

		if bd.CustomerName != nil && strings.TrimSpace(*bd.CustomerName) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Name, strings.TrimSpace(*bd.CustomerName)))
		}
		if strings.TrimSpace(bd.BookingRef) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Reference, strings.TrimSpace(bd.BookingRef)))
		}
		if bd.SectionName != nil && strings.TrimSpace(*bd.SectionName) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Section, strings.TrimSpace(*bd.SectionName)))
		}
		if bd.TableName != nil && strings.TrimSpace(*bd.TableName) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Table, strings.TrimSpace(*bd.TableName)))
		} else if bd.TableGroupName != nil && strings.TrimSpace(*bd.TableGroupName) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Table, strings.TrimSpace(*bd.TableGroupName)))
		}
		if pcfg.IncludeSpecialRequests && bd.SpecialRequests != nil && strings.TrimSpace(*bd.SpecialRequests) != "" {
			lines = append(lines, fmt.Sprintf("%s: %s", loc.Notes, strings.TrimSpace(*bd.SpecialRequests)))
		}
		return strings.Join(lines, "\n"), nil

	default:
		return "", fmt.Errorf("unsupported event type %q", c.EventType)
	}
}

func parseTime(raw string, tz string) time.Time {
	t, err := time.Parse(time.RFC3339Nano, raw)
	if err != nil {
		t, err = time.Parse(time.RFC3339, raw)
	}
	if err != nil {
		t = time.Now().UTC()
	}
	if strings.TrimSpace(tz) != "" {
		if loc, err := time.LoadLocation(tz); err == nil {
			return t.In(loc)
		}
	}
	return t.UTC()
}
