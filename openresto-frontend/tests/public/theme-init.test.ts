/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import { readFileSync } from "fs";
import { join } from "path";

const script = readFileSync(join(__dirname, "../../public/theme-init.js"), "utf8");

// theme-init.js paints before any bundle loads, so it can't import theme.ts: it reads the tone
// the last brand stored and has to agree with getThemeColors().page.
describe("theme-init.js", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    document.documentElement.removeAttribute("style");
  });

  it.each([
    ["light", null, "light", "rgb(244, 241, 236)"],
    ["dark", null, "dark", "rgb(22, 19, 15)"],
    ["light", "cool", "light neutral-cool", "rgb(242, 243, 245)"],
    ["dark", "cool", "dark neutral-cool", "rgb(17, 18, 20)"],
  ])("paints %s with stored tone %p", (scheme, tone, className, background) => {
    localStorage.setItem("openresto-theme", scheme);
    if (tone) localStorage.setItem("openresto-neutral-tone", tone);
    new Function(script)();
    expect(document.documentElement.className).toBe(className);
    expect(document.documentElement.style.backgroundColor).toBe(background);
  });
});
