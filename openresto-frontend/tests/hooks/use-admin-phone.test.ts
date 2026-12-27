import { renderHook } from "@testing-library/react-native";
import { useWindowDimensions } from "react-native";
import { useAdminPhone } from "@/hooks/use-admin-phone";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: jest.fn(),
}));

it.each([
  [599, true],
  [600, false],
])("at %i wide, phone is %s", (width, expected) => {
  (useWindowDimensions as jest.Mock).mockReturnValue({ width, height: 800 });
  expect(renderHook(() => useAdminPhone()).result.current).toBe(expected);
});
