import { fireEvent, render, screen } from "@testing-library/react-native";
import { ServicePeriodsEditor } from "@/components/admin/settings/ServicePeriodsEditor";
import type { PeriodState } from "@/components/admin/settings/servicePeriodHelpers";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));
jest.mock("@/context/BrandContext", () => ({ useBrand: () => ({ primaryColor: "#000" }) }));

const lunch: PeriodState = { name: "Lunch", open: "12:00", close: "14:30", lastBooking: null };
const dinner: PeriodState = { name: "Dinner", open: "17:30", close: "22:30", lastBooking: null };

describe("ServicePeriodsEditor", () => {
  const onChange = jest.fn();
  const edit = (periods: PeriodState[]) =>
    render(
      <ServicePeriodsEditor
        periods={periods}
        onChange={onChange}
        mutedColor="#888"
        primaryColor="#000"
      />
    );

  beforeEach(() => jest.clearAllMocks());

  it("renames a period and leaves the others alone", () => {
    edit([lunch, dinner]);
    fireEvent.changeText(screen.getAllByLabelText("Period name")[0], "Brunch");
    expect(onChange).toHaveBeenCalledWith([{ ...lunch, name: "Brunch" }, dinner]);
  });

  it("adds a period after the latest one", () => {
    edit([lunch]);
    fireEvent.press(screen.getByText("Add period"));
    expect(onChange).toHaveBeenCalledWith([
      lunch,
      { name: "Period", open: "14:30", close: "15:30", lastBooking: null },
    ]);
  });

  it("stops offering more at the limit", () => {
    edit(Array.from({ length: 6 }, (_, i) => ({ ...lunch, name: `P${i}` })));
    expect(screen.queryByText("Add period")).toBeNull();
  });

  it("removes a period, but never the last one", () => {
    const { rerender } = edit([lunch, dinner]);
    fireEvent.press(screen.getByLabelText("Remove Lunch"));
    expect(onChange).toHaveBeenCalledWith([dinner]);

    rerender(
      <ServicePeriodsEditor
        periods={[dinner]}
        onChange={onChange}
        mutedColor="#888"
        primaryColor="#000"
      />
    );
    expect(screen.queryByLabelText("Remove Dinner")).toBeNull();
  });
});
