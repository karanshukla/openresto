/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { screen, waitFor, fireEvent } from "@testing-library/react-native";
import {
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  type GestureResponderEvent,
  type PanResponderCallbacks,
  type PanResponderGestureState,
} from "react-native";
import SlidePanel from "@/components/common/SlidePanel";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { renderWithProviders } from "@/tests/helpers/renderWithProviders";
import { renderWithInsets } from "@/tests/helpers/renderWithInsets";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

// The sheet variant renders inside a Modal; render its children inline so tests can reach them.
jest.mock("react-native", () => {
  const rn = jest.requireActual("react-native");
  rn.Modal = ({ children, visible }: any) => (visible ? children : null);
  return rn;
});

jest.mock("@/utils/webAnimation", () => ({
  ...jest.requireActual("@/utils/webAnimation"),
  animateNode: jest.fn(() => null),
}));
const mockAnimateNode = jest.requireMock("@/utils/webAnimation").animateNode as jest.Mock;

/** The platform sheet's props, which is where the native branch's behaviour is observable. */
const sheetProps = () =>
  screen.UNSAFE_getByType(BottomSheetModal as unknown as React.ComponentType).props as Record<
    string,
    // eslint-disable-next-line typescript/no-explicit-any
    any
  >;

describe("SlidePanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("side variant", () => {
    it("renders its children with no backdrop or grabber", () => {
      renderWithProviders(
        <SlidePanel variant="side" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      expect(screen.getByText("Panel content")).toBeTruthy();
      expect(screen.queryByTestId("result-panel-backdrop")).toBeNull();
      expect(screen.queryByTestId("result-panel-grabber")).toBeNull();
    });

    it("plays the entrance animation once on mount", () => {
      renderWithProviders(
        <SlidePanel variant="side" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      expect(mockAnimateNode).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * The website's own sheet. Off web this whole shell is replaced by the platform's, so every
   * assertion about a grabber, a backdrop or a pan responder belongs here.
   */
  describe("sheet variant on web", () => {
    let originalOS: string;
    beforeEach(() => {
      originalOS = Platform.OS;
      (Platform as unknown as { OS: string }).OS = "web";
    });
    afterEach(() => {
      (Platform as unknown as { OS: string }).OS = originalOS;
    });

    it("renders inside the sheet shell with a grabber, shadow, and backdrop", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      const sheet = screen.getByTestId("result-panel");
      expect(sheet).toBeTruthy();
      const flat = StyleSheet.flatten(sheet.props.style);
      expect(flat.shadowOpacity).toBeGreaterThan(0);
      expect(flat.shadowOffset?.height).toBeLessThan(0);
      expect(flat.elevation).toBeGreaterThan(0);
      expect(screen.getByText("Panel content")).toBeTruthy();
      expect(
        screen.getByTestId("result-panel-grabber", { includeHiddenElements: true })
      ).toBeTruthy();
    });

    it("slides the sheet up vertically rather than playing the side entrance", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      expect(mockAnimateNode).toHaveBeenCalledTimes(1);
      const keyframes = mockAnimateNode.mock.calls[0][1] as { transform?: string }[];
      expect(keyframes[0].transform).toContain("translateY");
      expect(keyframes[0].transform).not.toContain("translateX");
    });

    it("dismisses when the backdrop is tapped, after the sheet has slid away", async () => {
      const onDismiss = jest.fn();
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={onDismiss} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      fireEvent.press(screen.getByTestId("result-panel-backdrop", { includeHiddenElements: true }));
      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    });

    /**
     * The card is the part under the thumb, so the whole sheet answers a drag and not just the
     * handle. Which drags it claims is `shouldClaimSheetDrag`, pinned in panelMotion's own test;
     * what this pins is the wiring, since a gate nothing consults changes nothing.
     */
    it("lets the sheet itself claim a drag, ahead of the body's scroller", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );

      expect(
        screen.getByTestId("result-panel").props.onMoveShouldSetResponderCapture
      ).toBeDefined();
    });

    /**
     * The browser scrolls the body natively and never hands it the responder, so the bubble
     * phase is asked too. Ungated, a mid-booking "scroll back up" moved the sheet and the list
     * under the same finger.
     */
    describe("who owns a downward drag on the body", () => {
      const drag = { dy: 40, dx: 0 } as PanResponderGestureState;
      const event = {} as GestureResponderEvent;
      let created: PanResponderCallbacks[];
      const scrollBodyTo = (y: number) =>
        fireEvent.scroll(screen.getByTestId("result-panel-body"), {
          nativeEvent: { contentOffset: { y } },
        });
      /** The body's responder is the one that asks in the capture phase; the handle's does not. */
      const claims = () => {
        const body = created.find((c) => c.onMoveShouldSetPanResponderCapture)!;
        return [
          body.onMoveShouldSetPanResponderCapture!(event, drag),
          body.onMoveShouldSetPanResponder!(event, drag),
        ];
      };

      beforeEach(() => {
        created = [];
        const create = PanResponder.create.bind(PanResponder);
        jest.spyOn(PanResponder, "create").mockImplementation((config) => {
          created.push(config);
          return create(config);
        });
      });
      afterEach(() => jest.restoreAllMocks());

      beforeEach(() => {
        renderWithProviders(
          <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
            <Text>Panel content</Text>
          </SlidePanel>
        );
      });

      it("is the sheet's while the body is at its top", () => {
        scrollBodyTo(0);
        expect(claims()).toEqual([true, true]);
      });

      it("is the list's once the body has scrolled, in both phases", () => {
        scrollBodyTo(1);
        expect(claims()).toEqual([false, false]);
      });
    });

    // The gate reads the scroll position, so the body has to report it.
    it("tracks how far the body has scrolled", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      const body = screen.getByTestId("result-panel-body");

      expect(typeof body.props.onScroll).toBe("function");
      expect(body.props.scrollEventThrottle).toBe(16);
    });

    it("wires the grabber to a pan responder, hidden from assistive tech", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      const grabber = screen.getByTestId("result-panel-grabber", { includeHiddenElements: true });
      expect(grabber.props.onStartShouldSetResponder).toBeDefined();
      expect(grabber.props.onMoveShouldSetResponder).toBeDefined();
      expect(grabber.props.accessibilityElementsHidden).toBe(true);
    });

    it("adds nothing under the body on web", () => {
      const original = Platform.OS;
      (Platform as unknown as { OS: string }).OS = "web";
      try {
        renderWithInsets(
          { bottom: 34 },
          <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
            <Text>Panel content</Text>
          </SlidePanel>
        );

        expect(screen.queryByTestId("result-panel-bottom-inset")).toBeNull();
      } finally {
        (Platform as unknown as { OS: string }).OS = original;
      }
    });

    /**
     * Scrim: dims the page behind the sheet so the sheet stands out clearly. The Modal uses
     * `animationType="fade"` while the sheet slides up independently, so the scrim fades in
     * place instead of sliding up with the sheet.
     */
    it("dims the page behind the sheet with the overlay scrim", () => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      const backdrop = StyleSheet.flatten(
        screen.getByTestId("result-panel-backdrop", { includeHiddenElements: true }).props.style
      );
      expect(backdrop.backgroundColor).toBe("rgba(0,0,0,0.45)");
    });

    it("adds no inset on web", () => {
      const original = Platform.OS;
      (Platform as unknown as { OS: string }).OS = "web";
      try {
        renderWithInsets(
          { bottom: 34 },
          <SlidePanel variant="sheet" onDismiss={jest.fn()} accessibilityLabel="Booking result">
            <Text>Panel content</Text>
          </SlidePanel>
        );
        const sheet = StyleSheet.flatten(screen.getByTestId("result-panel").props.style);
        expect(sheet.paddingBottom).toBeUndefined();
      } finally {
        (Platform as unknown as { OS: string }).OS = original;
      }
    });

    it("uses a custom testID prefix when given one", () => {
      renderWithProviders(
        <SlidePanel
          variant="sheet"
          onDismiss={jest.fn()}
          accessibilityLabel="Booking result"
          testID="custom-panel"
        >
          <Text>Panel content</Text>
        </SlidePanel>
      );
      expect(screen.getByTestId("custom-panel")).toBeTruthy();
      expect(
        screen.getByTestId("custom-panel-backdrop", { includeHiddenElements: true })
      ).toBeTruthy();
    });
  });

  /**
   * Off web the panel is the platform's own sheet. The hand-rolled Modal never dragged on a
   * device — not by its body, not by its handle — so the guest could only leave through the
   * backdrop. These pin the handover rather than the sheet's internals, which are
   * `NativeSheet`'s own tests.
   */
  describe("sheet variant off web", () => {
    let originalOS: string;
    beforeEach(() => {
      originalOS = Platform.OS;
      (Platform as unknown as { OS: string }).OS = "ios";
    });
    afterEach(() => {
      (Platform as unknown as { OS: string }).OS = originalOS;
    });

    const renderSheet = (onDismiss = jest.fn()) => {
      renderWithProviders(
        <SlidePanel variant="sheet" onDismiss={onDismiss} accessibilityLabel="Booking result">
          <Text>Panel content</Text>
        </SlidePanel>
      );
      return onDismiss;
    };

    it("hands the body to the platform sheet", () => {
      renderSheet();

      expect(screen.getByText("Panel content")).toBeTruthy();
    });

    // Two backdrops and two handles would stack; the platform sheet brings its own of each.
    it("drops the hand-rolled chrome", () => {
      renderSheet();

      expect(
        screen.queryByTestId("result-panel-backdrop", { includeHiddenElements: true })
      ).toBeNull();
      expect(
        screen.queryByTestId("result-panel-grabber", { includeHiddenElements: true })
      ).toBeNull();
    });

    it("reports a dismissal upward exactly once", () => {
      const onDismiss = renderSheet();

      sheetProps().onDismiss();

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    // The panel carries no close button, so a drag that does not dismiss traps the guest in it.
    it("can be dragged down to dismiss", () => {
      renderSheet();

      expect(sheetProps().enablePanDownToClose).toBe(true);
    });
  });
});
