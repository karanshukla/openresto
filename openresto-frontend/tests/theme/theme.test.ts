import { getThemeColors, neutralToneFor } from "@/theme/theme";

describe("neutralToneFor", () => {
  it.each(["#c2562b", "#C2562B", undefined, ""])("keeps the default primary %p warm", (primary) => {
    expect(neutralToneFor(primary)).toBe("warm");
  });

  it.each(["#059669", "#0a7ea4", "#c2562c"])("gives a custom primary %s cool greys", (primary) => {
    expect(neutralToneFor(primary)).toBe("cool");
  });
});

describe("getThemeColors", () => {
  it.each([
    [false, "warm", { page: "#f4f1ec", text: "#1b1815", card: "#fcfbf9" }],
    [true, "warm", { page: "#16130f", text: "#f6f2ec", card: "#211d17" }],
    [false, "cool", { page: "#f2f3f5", text: "#000000", card: "#ffffff" }],
    [true, "cool", { page: "#111214", text: "#ffffff", card: "#1e2022" }],
  ] as const)("isDark=%s, %s neutrals", (isDark, tone, expected) => {
    expect(getThemeColors(isDark, tone)).toMatchObject(expected);
  });

  it("keeps non-neutral colours the same in both tones", () => {
    const warm = getThemeColors(false, "warm");
    const cool = getThemeColors(false, "cool");
    expect(cool.overlay).toBe(warm.overlay);
    expect(cool.error).toBe(warm.error);
  });
});
