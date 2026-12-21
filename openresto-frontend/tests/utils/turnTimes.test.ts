import { defaultDurationFor, hasDuplicateTurnTimes, turnTimeRanges } from "@/utils/turnTimes";

describe("turnTimeRanges", () => {
  it("stops each rule one seat below the next", () => {
    expect(
      turnTimeRanges([
        { minSeats: 3, minutes: 90 },
        { minSeats: 1, minutes: 60 },
        { minSeats: 5, minutes: 120 },
      ])
    ).toEqual([
      { minSeats: 1, maxSeats: 2, minutes: 60 },
      { minSeats: 3, maxSeats: 4, minutes: 90 },
      { minSeats: 5, maxSeats: null, minutes: 120 },
    ]);
  });

  it("leaves the largest rule open-ended", () => {
    expect(turnTimeRanges([{ minSeats: 6, minutes: 150 }])).toEqual([
      { minSeats: 6, maxSeats: null, minutes: 150 },
    ]);
  });
});

describe("hasDuplicateTurnTimes", () => {
  it("is true when two rules start at the same party size", () => {
    expect(
      hasDuplicateTurnTimes([
        { minSeats: 3, minutes: 90 },
        { minSeats: 3, minutes: 120 },
      ])
    ).toBe(true);
  });

  it("is false when every rule starts at its own party size", () => {
    expect(
      hasDuplicateTurnTimes([
        { minSeats: 3, minutes: 90 },
        { minSeats: 4, minutes: 120 },
      ])
    ).toBe(false);
  });
});

describe("defaultDurationFor", () => {
  const restaurant = {
    defaultBookingDurationMinutes: 90,
    turnTimes: [
      { minSeats: 2, minutes: 60 },
      { minSeats: 5, minutes: 120 },
    ],
  };

  it("uses the rule with the largest minSeats at or below the party size", () => {
    expect(defaultDurationFor(restaurant, 2)).toBe(60);
    expect(defaultDurationFor(restaurant, 4)).toBe(60);
    expect(defaultDurationFor(restaurant, 5)).toBe(120);
    expect(defaultDurationFor(restaurant, 8)).toBe(120);
  });

  it("falls back to the restaurant default below every rule", () => {
    expect(defaultDurationFor(restaurant, 1)).toBe(90);
  });

  it("falls back to 60 when no restaurant or default duration is provided", () => {
    expect(defaultDurationFor(undefined, 2)).toBe(60);
  });
});
