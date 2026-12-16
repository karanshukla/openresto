import { useState, type ComponentType, type ReactNode } from "react";
import {
  Animated,
  GestureResponderHandlers,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import { RestaurantDto } from "@/api/restaurants";
import { fmtDateString } from "@/utils/formatters";
import BookingForm, { BookingFormData } from "@/components/booking/BookingForm";
import { pendingCheckoutUrl, submitBooking } from "@/components/booking/submitBooking";
import { openCheckout } from "@/utils/openCheckout";
import WaitlistPanel from "@/components/waitlist/WaitlistPanel";
import Select from "@/components/common/Select";
import { shouldDismissSheet } from "@/utils/panelMotion";
import { styles } from "./BookingDrawer.styles";
import { Icon } from "@/components/common/Icon";
import { NativeBookingSheet, SheetScrollView } from "@/components/booking/NativeBookingSheet";
import KeyboardAwareScroll from "@/components/common/KeyboardAwareScroll";
import { BookingDockProvider } from "@/components/booking/BookingDockContext";
import DockedBookingSubmit from "@/components/booking/DockedBookingSubmit";
import { useDrawerMotion } from "./useDrawerMotion";

// Re-exported so existing imports of these from BookingDrawer (this module used to define
// them) keep working; utils/panelMotion is the source of truth, shared with SlidePanel.
export { shouldDismissSheet };

/**
 * The subset of ScrollView both the plain one and the sheet's own implement. Typing the slot
 * structurally rather than as `typeof ScrollView` is what lets the two be swapped: the sheet's
 * scroller is a different component with a compatible surface, not a subclass.
 */
type ScrollShell = ComponentType<{
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  keyboardShouldPersistTaps?: "always" | "handled" | "never";
  children?: ReactNode;
}>;

function summaryLine(
  t: TFunction,
  seats: number,
  date: string,
  time: string,
  today: string
): string {
  const when = date === today ? t("booking.drawer.today") : fmtDateString(date);
  return t("booking.drawer.summaryLine", { count: seats, when, time });
}

/** What the panel shows in place of the booking form when the guest is joining the waitlist. */
export interface DrawerWaitlist {
  /** The guest's ticket at this location, once they have joined. */
  entryRef?: string;
  onJoined: (entryRef: string) => void;
  onReset: () => void;
}

/**
 * Booking surface for the Locations list: a side panel on desktop, a bottom sheet on phones.
 * The walk-in waitlist opens in the same panel, so joining the queue works like booking a table.
 */
export default function BookingDrawer({
  restaurant,
  restaurants,
  onRestaurantChange,
  seats,
  onSeatsChange,
  date,
  onDateChange,
  time,
  today,
  variant,
  onClose,
  waitlist,
  onJoinWaitlist,
}: {
  restaurant: RestaurantDto;
  /**
   * Every location the page is showing. More than one turns the panel's title into a picker,
   * so a diner who opened the wrong branch — or wants to compare two — switches in place
   * instead of closing the panel and hunting down the other card.
   */
  restaurants?: RestaurantDto[];
  onRestaurantChange?: (restaurant: RestaurantDto) => void;
  seats: number;
  /** Party size and date are the page's, so changing either in here re-filters the list. */
  onSeatsChange: (seats: number) => void;
  date: string;
  onDateChange: (date: string) => void;
  time: string;
  /** Today's date in the brand's timezone, for the "Today · 19:30" summary. */
  today: string;
  variant: "side" | "sheet";
  onClose: () => void;
  /** Shows the walk-in waitlist instead of the booking form. */
  waitlist?: DrawerWaitlist;
  /** Switches the panel to the waitlist, from the walk-in notice inside the booking form. */
  onJoinWaitlist?: () => void;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors, isDark } = useAppTheme();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { dragY, backdropOpacity, panResponder, sideRef, sheetRef, closeWithHaptic } =
    useDrawerMotion({
      variant,
      showingWaitlist: Boolean(waitlist),
      onClose,
    });

  /**
   * `dismissSheet` is the platform sheet's own dismissal, passed in by the native branch below.
   * It has to run before the confirmation route is pushed: the sheet provider is mounted above
   * the navigator (`app/_layout.tsx`), so its portal draws over whatever screen is on top, and
   * the tab bar keeps this screen mounted behind it. Navigating without dismissing therefore
   * left the booking sheet stacked over the confirmation's own result sheet rather than
   * replacing it. Web passes nothing: navigation there swaps the page out from under
   * the drawer, which is why this only ever showed up on a phone.
   */
  const handleSubmit = async (data: BookingFormData, dismissSheet?: () => void) => {
    setSubmitError(null);
    try {
      const newBooking = await submitBooking(restaurant, data);
      const checkoutUrl = pendingCheckoutUrl(newBooking);
      // The booking waits for its card hold or deposit. Stripe brings a web guest back to the
      // confirmation page; native opens the browser and shows that page under it.
      if (checkoutUrl) {
        openCheckout(checkoutUrl);
        if (Platform.OS === "web") return;
      }
      const email = encodeURIComponent(data.customerEmail);
      // Only once the booking is real: an error has to stay readable in the sheet it was
      // made in.
      if (newBooking) dismissSheet?.();
      if (newBooking?.bookingRef) {
        router.push(`/booking-confirmation/${newBooking.bookingRef}?email=${email}`);
      } else if (newBooking) {
        router.push(`/booking-confirmation/${newBooking.id}?email=${email}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("booking.drawer.genericSubmitError");
      setSubmitError(message);
    }
  };

  // The waitlist is one location's queue, so it offers no switching.
  const switchableLocations =
    !waitlist && onRestaurantChange && restaurants && restaurants.length > 1;
  const panelLabel = waitlist
    ? t("booking.drawer.waitlistLocationLabel", { name: restaurant.name })
    : t("booking.drawer.bookLocationLabel", { name: restaurant.name });

  const heading = switchableLocations ? (
    <Select
      accessibilityLabel={t("booking.drawer.locationSelectLabel")}
      selectedValue={restaurant.id}
      options={restaurants.map((r) => ({ label: r.name, value: r.id }))}
      onSelect={(value) => {
        const next = restaurants.find((r) => r.id === value);
        if (next) onRestaurantChange(next);
      }}
    />
  ) : (
    <ThemedText style={styles.title} numberOfLines={1}>
      {restaurant.name}
    </ThemedText>
  );

  /**
   * `Scroll` is the sheet's own scroller off web, so dragging the list and dragging the sheet
   * do not fight; `onCloseRequest` lets the native sheet animate itself away rather than being
   * unmounted from under its own exit.
   */
  const body = ({
    headerHandlers = {},
    Scroll = ScrollView,
    onCloseRequest,
  }: {
    headerHandlers?: Partial<GestureResponderHandlers>;
    Scroll?: ScrollShell;
    onCloseRequest?: () => void;
  } = {}) => (
    <>
      <View {...headerHandlers} style={[styles.header, { borderBottomColor: colors.border }]}>
        {/* The close button sits on the heading's own row rather than beside the whole
            two-line column, so it centres against the title or the location picker instead
            of riding high against the top of the block. */}
        <View style={styles.headerTop}>
          <View style={styles.headerHeading}>{heading}</View>
          <Pressable
            testID="booking-drawer-close"
            onPress={onCloseRequest ?? closeWithHaptic}
            accessibilityRole="button"
            accessibilityLabel={t("booking.drawer.closePanelLabel")}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <Icon name="close" size="lg" color={colors.muted} />
          </Pressable>
        </View>
        <ThemedText style={[styles.summary, { color: colors.muted }]}>
          {waitlist
            ? t("booking.drawer.waitlistSummary", { count: seats })
            : summaryLine(t, seats, date, time, today)}
        </ThemedText>
      </View>

      <KeyboardAwareScroll
        as={Scroll}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {submitError && (
          <ThemedView style={styles.errorBanner} role="alert" accessibilityLiveRegion="assertive">
            <ThemedText style={styles.errorText}>{submitError}</ThemedText>
          </ThemedView>
        )}
        {waitlist ? (
          <WaitlistPanel
            key={restaurant.id}
            restaurantId={restaurant.id}
            seats={seats}
            onSeatsChange={onSeatsChange}
            {...waitlist}
          />
        ) : (
          <BookingForm
            // Remounting on a new (location, time) resets the hold and the suggested table
            // rather than carrying the old ones over. Party size and date are deliberately not
            // part of the key — both are changed from inside the form, which already releases
            // the hold and re-asks for availability, and remounting on them would throw away a
            // name and email the diner has just typed.
            key={`${restaurant.id}-${time}`}
            layout="drawer"
            restaurant={restaurant}
            seats={seats}
            onSeatsChange={onSeatsChange}
            date={date}
            onDateChange={onDateChange}
            initialTime={time}
            onSubmit={(data) => handleSubmit(data, onCloseRequest)}
            onJoinWaitlist={onJoinWaitlist}
          />
        )}
      </KeyboardAwareScroll>
    </>
  );

  /**
   * Only the platform sheet docks the confirm. The sheet opens at a detent that puts the end of
   * the form below the fold, so the one action the guest came for was never on screen; the side
   * panel and the website's own sheet both show it in place and need no footer.
   */
  if (variant === "sheet" && Platform.OS !== "web") {
    return (
      <NativeBookingSheet accessibilityLabel={panelLabel} onClose={onClose}>
        {({ dismiss }) => (
          /* Inside the sheet's own children, not around it. The sheet renders its content
             through `@gorhom/portal`, which re-renders the node at the portal host's position
             in the tree — so a provider mounted around the sheet would be invisible to the form
             inside it. Both the publisher and the dock have to sit on this side of that
             boundary. The dock is a sibling of the scroller rather than the sheet's own
             `footerComponent` for the same reason. */
          <BookingDockProvider>
            {body({ Scroll: SheetScrollView, onCloseRequest: dismiss })}
            <DockedBookingSubmit />
          </BookingDockProvider>
        )}
      </NativeBookingSheet>
    );
  }

  // Web's own sheet. Narrow browsers still get this one: there is no platform sheet to defer
  // to, and the keyboard and the home indicator are the browser's problem there, which is why
  // neither a KeyboardAvoider nor a bottom inset survives here.
  if (variant === "sheet") {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.sheetRoot}>
          <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
            <Pressable
              testID="booking-drawer-backdrop"
              accessibilityRole="button"
              accessibilityLabel={t("booking.drawer.closePanelLabel")}
              style={[styles.backdropFill, { backgroundColor: colors.overlay }]}
              onPress={closeWithHaptic}
            />
          </Animated.View>
          <Animated.View
            ref={sheetRef}
            testID="booking-drawer"
            role="dialog"
            aria-modal
            accessibilityViewIsModal
            accessibilityLabel={panelLabel}
            style={[
              styles.sheet,
              {
                backgroundColor: colors.card,
                borderTopColor: isDark ? colors.borderStrong : colors.border,
              },
              { transform: [{ translateY: dragY }] },
            ]}
          >
            {/* The handle and the header drag the sheet; the body below them keeps its own
                scrolling, which a whole-sheet responder would fight with. */}
            <View
              {...panResponder.panHandlers}
              testID="booking-drawer-grabber"
              // Drag-to-dismiss duplicates the labeled close button, so the handle stays out
              // of the a11y tree instead of surfacing as an unnamed node.
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.grabberArea}
            >
              <View
                style={[
                  styles.grabber,
                  { backgroundColor: isDark ? "rgba(255,255,255,0.24)" : "rgba(0,0,0,0.18)" },
                ]}
              />
            </View>
            {body({ headerHandlers: panResponder.panHandlers })}
          </Animated.View>
        </View>
      </Modal>
    );
  }

  return (
    <View
      ref={sideRef}
      testID="booking-drawer"
      role="dialog"
      accessibilityLabel={panelLabel}
      tabIndex={-1}
      style={[
        styles.side,
        { backgroundColor: colors.card, borderColor: colors.border },
        theme.shadows.popup,
      ]}
    >
      {body()}
    </View>
  );
}
