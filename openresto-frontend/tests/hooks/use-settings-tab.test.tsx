/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import { act, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { useSettingsTab } from "@/hooks/use-settings-tab";

const TABS = ["look", "content", "contact"] as const;
const open = (requested?: string) =>
  renderHook(() => useSettingsTab("test:tab", TABS, requested)).result;
const remembered = () => JSON.parse(localStorage.getItem("test:tab") as string);

describe("useSettingsTab", () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
  });
  afterAll(() => {
    Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
  });

  it("opens on the first tab when nothing is asked for or remembered", () => {
    expect(open().current[0]).toBe("look");
  });

  it("remembers the tab the admin picks", () => {
    const result = open();
    act(() => result.current[1]("contact"));
    expect(result.current[0]).toBe("contact");
    expect(open().current[0]).toBe("contact");
  });

  it("puts a linked tab ahead of the remembered one without overwriting it", () => {
    localStorage.setItem("test:tab", JSON.stringify("contact"));
    expect(open("content").current[0]).toBe("content");
    expect(remembered()).toBe("contact");
  });

  it("ignores a tab name the screen does not have", () => {
    localStorage.setItem("test:tab", JSON.stringify("retired"));
    expect(open("nope").current[0]).toBe("look");
  });
});
