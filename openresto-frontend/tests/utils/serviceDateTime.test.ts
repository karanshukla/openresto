import { ServiceDateTime } from "@/utils/serviceDateTime";

const overnight = { openTime: "15:00", closeTime: "02:00" };
const daytime = { openTime: "09:00", closeTime: "22:00" };
const allDay = { openTime: "00:00", closeTime: "00:00" };

describe("ServiceDateTime", () => {
  describe("fromService", () => {
    it("keeps pre-midnight times on the service opening date", () => {
      const sdt = ServiceDateTime.fromService("2026-11-27", "23:30", overnight);
      expect(sdt.serviceDate).toBe("2026-11-27");
      expect(sdt.calendarDate).toBe("2026-11-27");
      expect(sdt.time).toBe("23:30");
      expect(sdt.isNextDay).toBe(false);
      expect(sdt.toNaiveIso()).toBe("2026-11-27T23:30:00");
    });

    it("rolls after-midnight times of an overnight service onto the next calendar day", () => {
      const sdt = ServiceDateTime.fromService("2026-12-31", "01:30", overnight);
      expect(sdt.serviceDate).toBe("2026-12-31");
      expect(sdt.calendarDate).toBe("2027-01-01");
      expect(sdt.time).toBe("01:30");
      expect(sdt.isNextDay).toBe(true);
      expect(sdt.toNaiveIso()).toBe("2027-01-01T01:30:00");
    });

    it("rolls times up to closing onto the next day but keeps out-of-window daytime times on serviceDate", () => {
      const atClose = ServiceDateTime.fromService("2026-11-27", "02:00", overnight);
      expect(atClose.calendarDate).toBe("2026-11-28");
      expect(atClose.isNextDay).toBe(true);

      const pastClose = ServiceDateTime.fromService("2026-11-27", "02:15", overnight);
      expect(pastClose.calendarDate).toBe("2026-11-27");
      expect(pastClose.isNextDay).toBe(false);

      const outOfWindowDaytime = ServiceDateTime.fromService("2026-11-27", "10:00", overnight);
      expect(outOfWindowDaytime.calendarDate).toBe("2026-11-27");
      expect(outOfWindowDaytime.isNextDay).toBe(false);
    });

    it("leaves same-day and 24-hour services on the chosen date", () => {
      expect(ServiceDateTime.fromService("2026-11-27", "12:00", daytime).isNextDay).toBe(false);
      expect(ServiceDateTime.fromService("2026-11-27", "00:30", allDay).isNextDay).toBe(false);
    });
  });

  describe("fromCalendar", () => {
    it("maps an after-midnight sitting back to the opening day and round-trips", () => {
      const loaded = ServiceDateTime.fromCalendar("2026-11-28", "00:30", overnight);
      expect(loaded.serviceDate).toBe("2026-11-27");
      expect(loaded.calendarDate).toBe("2026-11-28");
      expect(loaded.isNextDay).toBe(true);

      const roundTripped = ServiceDateTime.fromService(loaded.serviceDate, loaded.time, overnight);
      expect(roundTripped.calendarDate).toBe("2026-11-28");
      expect(roundTripped.toNaiveIso()).toBe("2026-11-28T00:30:00");
    });

    it("maps Saturday 00:30 back to Friday even when Saturday runs daytime hours", () => {
      const mixed = {
        openTime: "11:00",
        closeTime: "22:00",
        openHours: [
          { day: 5, open: "15:00", close: "02:00" },
          { day: 6, open: "11:00", close: "22:00" },
        ],
      };
      const loaded = ServiceDateTime.fromCalendar("2026-11-28", "00:30", mixed);
      expect(loaded.serviceDate).toBe("2026-11-27");
      expect(loaded.isNextDay).toBe(true);
    });

    it("does not attribute an early-morning sitting to a closed previous day", () => {
      // 2026-11-29 is Sunday (ISO day 7, closed); 2026-11-30 is Monday.
      const closedSunday = { ...overnight, openDays: "1,2,3,4,5,6" };
      const mondayEarly = ServiceDateTime.fromCalendar("2026-11-30", "00:30", closedSunday);
      expect(mondayEarly.serviceDate).toBe("2026-11-30");
      expect(mondayEarly.isNextDay).toBe(false);

      // Saturday 2026-11-28 WAS open overnight, so Sunday 00:30 still belongs to Saturday.
      const sundayEarly = ServiceDateTime.fromCalendar("2026-11-29", "00:30", closedSunday);
      expect(sundayEarly.serviceDate).toBe("2026-11-28");
      expect(sundayEarly.isNextDay).toBe(true);

      // Closed date exception on an otherwise open weekday blocks attribution too.
      const closedException = {
        ...overnight,
        dateExceptions: [{ date: "2026-11-27", type: "closed" as const }],
      };
      const saturdayEarly = ServiceDateTime.fromCalendar("2026-11-28", "00:30", closedException);
      expect(saturdayEarly.serviceDate).toBe("2026-11-28");
      expect(saturdayEarly.isNextDay).toBe(false);
    });

    it("keeps same-day, 24-hour, and out-of-window sittings on their own calendar date", () => {
      expect(ServiceDateTime.fromCalendar("2026-11-28", "19:00", overnight).serviceDate).toBe(
        "2026-11-28"
      );
      expect(ServiceDateTime.fromCalendar("2026-11-28", "00:30", allDay).serviceDate).toBe(
        "2026-11-28"
      );
      expect(ServiceDateTime.fromCalendar("2026-11-28", "09:00", overnight).serviceDate).toBe(
        "2026-11-28"
      );
    });
  });

  describe("fromDate, toDate, and toUtcIso", () => {
    it("round-trips a local Date for an after-midnight sitting and returns a defensive copy", () => {
      const localInstant = new Date(2026, 10, 28, 0, 30, 0);
      const sdt = ServiceDateTime.fromDate(localInstant, overnight);
      expect(sdt.serviceDate).toBe("2026-11-27");
      expect(sdt.calendarDate).toBe("2026-11-28");
      expect(sdt.time).toBe("00:30");
      expect(sdt.isNextDay).toBe(true);
      expect(sdt.toUtcIso()).toBe(localInstant.toISOString());

      const copy = sdt.toDate();
      copy.setFullYear(2030);
      expect(sdt.toUtcIso()).toBe(localInstant.toISOString());
    });

    it("resolves and serializes in an explicit IANA timezone", () => {
      // 2026-11-28T05:30:00Z is Saturday 00:30 in America/New_York -> Friday 2026-11-27's service.
      const sdt = ServiceDateTime.fromDate(
        "2026-11-28T05:30:00.000Z",
        overnight,
        "America/New_York"
      );
      expect(sdt.serviceDate).toBe("2026-11-27");
      expect(sdt.calendarDate).toBe("2026-11-28");
      expect(sdt.time).toBe("00:30");
      expect(sdt.isNextDay).toBe(true);
      expect(sdt.toUtcIso()).toBe("2026-11-28T05:30:00.000Z");

      const fromPicker = ServiceDateTime.fromService(
        "2026-11-27",
        "00:30",
        overnight,
        "America/New_York"
      );
      expect(fromPicker.toUtcIso()).toBe("2026-11-28T05:30:00.000Z");
    });

    it("preserves exact wall-clock time across DST spring-forward and fall-back transitions", () => {
      // America/New_York springs forward on 2026-03-08 (02:00 EST -> 03:00 EDT).
      const springAfter = ServiceDateTime.fromService(
        "2026-03-07",
        "03:30",
        { openTime: "15:00", closeTime: "04:00" },
        "America/New_York"
      );
      expect(springAfter.calendarDate).toBe("2026-03-08");
      expect(springAfter.time).toBe("03:30");
      expect(springAfter.toUtcIso()).toBe("2026-03-08T07:30:00.000Z");

      // America/New_York falls back on 2026-11-01 (02:00 EDT -> 01:00 EST).
      const fallAfter = ServiceDateTime.fromService(
        "2026-10-31",
        "02:30",
        { openTime: "15:00", closeTime: "04:00" },
        "America/New_York"
      );
      expect(fallAfter.calendarDate).toBe("2026-11-01");
      expect(fallAfter.time).toBe("02:30");
      expect(fallAfter.toUtcIso()).toBe("2026-11-01T07:30:00.000Z");

      // Non-DST zone (Asia/Tokyo) on European DST spring-forward date (2026-03-29).
      const tokyo = ServiceDateTime.fromService(
        "2026-03-28",
        "02:30",
        { openTime: "15:00", closeTime: "04:00" },
        "Asia/Tokyo"
      );
      expect(tokyo.calendarDate).toBe("2026-03-29");
      expect(tokyo.time).toBe("02:30");
      expect(tokyo.toUtcIso()).toBe("2026-03-28T17:30:00.000Z");
    });
  });

  describe("immutable updaters", () => {
    it("recomputes calendarDate and isNextDay without re-passing hours", () => {
      const evening = ServiceDateTime.fromService("2026-11-27", "23:30", overnight);
      const afterMidnight = evening.withTime("00:30");
      expect(afterMidnight.calendarDate).toBe("2026-11-28");
      expect(afterMidnight.isNextDay).toBe(true);

      const movedNight = afterMidnight.withServiceDate("2026-11-28");
      expect(movedNight.calendarDate).toBe("2026-11-29");
      expect(movedNight.isNextDay).toBe(true);

      const underDaytime = afterMidnight.withHours(daytime);
      expect(underDaytime.toUtcIso()).toBe(afterMidnight.toUtcIso());
      expect(underDaytime.serviceDate).toBe("2026-11-28");
      expect(underDaytime.isNextDay).toBe(false);
    });
  });
});
