import { screen } from "@testing-library/react-native";

/**
 * Asserts that no rendered `button` role element is nested inside another `button` role
 * element (which renders invalid `<button>`-inside-`<button>` HTML on web).
 */
export function expectNoNestedButtons(): void {
  const buttons = screen.queryAllByRole("button");
  const buttonSet = new Set(buttons);

  for (const button of buttons) {
    let parent = button.parent;
    while (parent) {
      expect(buttonSet.has(parent)).toBe(false);
      parent = parent.parent;
    }
  }
}
