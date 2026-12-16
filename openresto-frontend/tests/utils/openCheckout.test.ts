import { Platform } from "react-native";
import { openCheckout } from "@/utils/openCheckout";
import { openExternal } from "@/utils/openExternal";

jest.mock("@/utils/openExternal", () => ({ openExternal: jest.fn() }));

const setPlatform = (os: string) =>
  Object.defineProperty(Platform, "OS", { get: () => os, configurable: true });

describe("openCheckout", () => {
  afterEach(() => {
    Object.defineProperty(window, "location", { value: undefined, configurable: true });
    setPlatform("ios");
    jest.clearAllMocks();
  });

  it("replaces the page on web", () => {
    setPlatform("web");
    const assign = jest.fn();
    Object.defineProperty(window, "location", { value: { assign }, configurable: true });

    openCheckout("https://checkout.stripe.com/c/x");

    expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/x");
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens the browser on native", () => {
    setPlatform("ios");

    openCheckout("https://checkout.stripe.com/c/x");

    expect(openExternal).toHaveBeenCalledWith("https://checkout.stripe.com/c/x");
  });
});
