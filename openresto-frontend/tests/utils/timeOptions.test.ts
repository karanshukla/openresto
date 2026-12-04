import { generateTimeOptions } from "@/utils/timeOptions";

describe("generateTimeOptions", () => {
  it("defaults to a 09:00-22:00 range when called with no arguments", () => {
    const options = generateTimeOptions();
    expect(options[0]).toEqual({ label: "09:00", value: "09:00" });
    expect(options[options.length - 1]).toEqual({ label: "22:00", value: "22:00" });
  });

  it("generates 15-minute increments within a custom range", () => {
    const options = generateTimeOptions("08:00", "09:00");
    expect(options.map((o) => o.value)).toEqual(["08:00", "08:15", "08:30", "08:45", "09:00"]);
  });

  it("includes a partial final step when the range isn't a multiple of 15 minutes", () => {
    const options = generateTimeOptions("08:00", "08:20");
    expect(options.map((o) => o.value)).toEqual(["08:00", "08:15"]);
  });

  it("wraps past midnight when maxTime is earlier than minTime", () => {
    const options = generateTimeOptions("15:00", "02:00");
    expect(options[0]).toEqual({ label: "15:00", value: "15:00" });
    expect(options).toContainEqual({ label: "23:45", value: "23:45" });
    expect(options).toContainEqual({ label: "00:00", value: "00:00" });
    expect(options[options.length - 1]).toEqual({ label: "02:00", value: "02:00" });
    expect(options).toHaveLength(45);
  });

  it("handles a partial final step across midnight", () => {
    const options = generateTimeOptions("23:30", "00:20");
    expect(options.map((o) => o.value)).toEqual(["23:30", "23:45", "00:00", "00:15"]);
  });

  it("returns a single slot when minTime and maxTime are equal", () => {
    expect(generateTimeOptions("18:00", "18:00")).toEqual([{ label: "18:00", value: "18:00" }]);
  });

  it("returns an empty list when bounds cannot be parsed", () => {
    expect(generateTimeOptions("", "")).toEqual([]);
  });
});
