import { renderHook } from "@testing-library/react-native";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useBrand } from "@/context/BrandContext";

// Override the global jest.setup.ts mock (which returns a plain "light") with a
// controllable jest.fn() so each test can drive light/dark mode.
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(),
}));
jest.mock("@/context/BrandContext");

describe("useAppTheme", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useBrand as jest.Mock).mockReturnValue({ primaryColor: "#007AFF" });
  });

  it("returns the brand primary and the light palette in light mode", () => {
    (useColorScheme as jest.Mock).mockReturnValue("light");
    const { result } = renderHook(() => useAppTheme());

    expect(result.current.isDark).toBe(false);
    expect(result.current.primaryColor).toBe("#007AFF");
    expect(result.current.colors.page).toBe("#f2f3f5");
  });

  it("returns the dark palette in dark mode", () => {
    (useColorScheme as jest.Mock).mockReturnValue("dark");
    const { result } = renderHook(() => useAppTheme());

    expect(result.current.isDark).toBe(true);
    expect(result.current.colors.page).toBe("#111214");
  });

  it("uses default primary color if brand has none", () => {
    (useBrand as jest.Mock).mockReturnValue({ primaryColor: null });
    (useColorScheme as jest.Mock).mockReturnValue("light");
    const { result } = renderHook(() => useAppTheme());

    expect(result.current.primaryColor).toBe("#c2562b");
  });

  it.each([
    ["the default primary", "#c2562b", "#f4f1ec", "#fcfbf9"],
    ["a custom primary", "#059669", "#f2f3f5", "#ffffff"],
  ])("gives %s its neutrals", (_label, primaryColor, page, card) => {
    (useBrand as jest.Mock).mockReturnValue({ primaryColor });
    (useColorScheme as jest.Mock).mockReturnValue("light");
    const { result } = renderHook(() => useAppTheme());

    expect(result.current.colors.page).toBe(page);
    expect(result.current.colors.card).toBe(card);
  });
});
