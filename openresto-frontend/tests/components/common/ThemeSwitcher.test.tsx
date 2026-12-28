/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import ThemeSwitcher from "@/components/common/ThemeSwitcher";

const mockSetPreference = jest.fn();

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ appName: "Test App", primaryColor: "#000" }),
}));
jest.mock("@/context/ThemeContext", () => ({
  useTheme: () => ({ preference: "dark", setPreference: mockSetPreference }),
}));

it("shows the current pick and can go back to the system", () => {
  render(<ThemeSwitcher />);
  fireEvent.press(screen.getByLabelText("Appearance, Dark"));
  expect(screen.getByLabelText("Light")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("System"));
  expect(mockSetPreference).toHaveBeenCalledWith("system");
});
