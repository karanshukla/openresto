import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { haptics } from "@/utils/haptics";
import { ThemedText } from "../themed-text";
import { Icon } from "@/components/common/Icon";
import WalkInDaysBanner from "./WalkInDaysBanner";
import { SectionHeading } from "./BookingFormFields";
import type { RestaurantDto } from "@/api/restaurants";
import { styles } from "./BookingForm.styles";

/**
 * The pieces BookingForm builds, handed to whichever layout is rendering them. The two
 * layouts differ only in arrangement — every part is wired up identically by the form.
 */
export interface BookingFormParts {
  guestsField: (label?: string) => ReactNode;
  dateField: ReactNode;
  sectionField: ReactNode;
  tableField: ReactNode;
  nameField: ReactNode;
  emailField: ReactNode;
  requestsField: (label: string) => ReactNode;
  /** The times picker, or the closed-day / walk-in-day notice standing in for it. */
  timesContent: ReactNode;
  timesBlock: (label: string) => ReactNode;
  timezoneHint: ReactNode;
  largePartyBanner: ReactNode;
  largePartyModal: ReactNode;
  oversizeModal: ReactNode;
  holdBanner: ReactNode;
  holdRequiredHint: ReactNode;
  /** The card hold or deposit this party owes, said before the guest confirms. */
  paymentNotice: ReactNode;
  /** Optional Cap human verification widget when enabled by an admin. */
  captchaField?: ReactNode;
  confirmButton: ReactNode;
  gdprText: string;
}

interface LayoutProps {
  restaurant: RestaurantDto;
  parts: BookingFormParts;
  /**
   * The selected day takes no online bookings (closed, or walk-in only). Everything past the
   * party/date row is left out rather than shown inert: a form the diner can fill in and a
   * button they can press reads as bookable however clearly the notice above says otherwise.
   */
  bookingBlocked: boolean;
  mutedColor: string;
  primaryColor: string;
  borderColor: string;
}

/**
 * Drawer layout: one column, grouped into headed sections, with the seating controls behind
 * a disclosure — most diners take the auto-assigned table and never open it.
 */
export function BookingFormDrawerLayout({
  restaurant,
  parts,
  bookingBlocked,
  mutedColor,
  primaryColor,
  borderColor,
  loadingAvailability,
  seatingOpen,
  onToggleSeating,
}: LayoutProps & {
  loadingAvailability: boolean;
  seatingOpen: boolean;
  onToggleSeating: () => void;
}) {
  const { t } = useTranslation();
  const divider = <View style={[styles.divider, { backgroundColor: borderColor }]} />;

  const partyAndDate = (
    <View style={styles.drawerSection}>
      <SectionHeading
        label={t("booking.drawer.partyDateHeading")}
        busy={loadingAvailability}
        mutedColor={mutedColor}
        primaryColor={primaryColor}
      />
      <View style={styles.drawerRow}>
        <View style={styles.drawerRowHalf}>{parts.guestsField()}</View>
        <View style={styles.drawerRowHalf}>{parts.dateField}</View>
      </View>
      {parts.timesContent}
      {!bookingBlocked && (
        <>
          {parts.timezoneHint}
          {parts.largePartyBanner}
        </>
      )}
    </View>
  );

  if (bookingBlocked) {
    return (
      <View style={styles.drawerForm}>
        <WalkInDaysBanner restaurant={restaurant} />
        {partyAndDate}
      </View>
    );
  }

  return (
    <View style={styles.drawerForm}>
      <WalkInDaysBanner restaurant={restaurant} />

      {partyAndDate}

      {divider}

      <View style={styles.drawerSection}>
        <SectionHeading
          label={t("booking.drawer.yourDetailsHeading")}
          mutedColor={mutedColor}
          primaryColor={primaryColor}
        />
        {parts.nameField}
        {parts.emailField}
        {parts.requestsField(t("booking.drawer.specialRequestsLabel"))}
      </View>

      {divider}

      <View style={styles.drawerSection}>
        <Pressable
          testID="seating-disclosure-toggle"
          onPress={() => {
            haptics.selection();
            onToggleSeating();
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: seatingOpen }}
          style={styles.disclosureToggle}
        >
          {({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => {
            const accent = hovered || pressed ? primaryColor : mutedColor;
            return (
              <>
                <Icon name="options-outline" size="md" color={accent} />
                <ThemedText style={[styles.disclosureText, { color: accent }]}>
                  {restaurant.guestsChooseTable === false
                    ? t("booking.drawer.sectionDisclosureLabel")
                    : t("booking.drawer.seatingDisclosureLabel")}
                </ThemedText>
                <Icon name={seatingOpen ? "chevron-up" : "chevron-down"} size="md" color={accent} />
              </>
            );
          }}
        </Pressable>
        {seatingOpen && (
          <>
            {parts.sectionField}
            {parts.tableField}
          </>
        )}
      </View>

      {divider}
      {parts.holdBanner}

      <View style={styles.drawerFooter}>
        {parts.paymentNotice}
        <ThemedText style={[styles.gdpr, { color: mutedColor }]}>{parts.gdprText}</ThemedText>
        {parts.captchaField}
        {parts.confirmButton}
        {parts.holdRequiredHint}
      </View>
      {parts.largePartyModal}
      {parts.oversizeModal}
    </View>
  );
}

/**
 * Inline page layout: the same fields paired into rows, which collapse to a single column
 * below the mobile breakpoint. The hold banner rides alongside the email field when there
 * are two columns to ride in.
 */
export function BookingFormInlineLayout({
  restaurant,
  parts,
  bookingBlocked,
  mutedColor,
  isTwoColumn,
}: Omit<LayoutProps, "primaryColor" | "borderColor"> & { isTwoColumn: boolean }) {
  const { t } = useTranslation();
  const half = isTwoColumn ? styles.fieldHalf : undefined;
  const rowStyle = isTwoColumn ? styles.fieldRow : styles.fieldRowStacked;

  const partyAndDate = (
    <View testID="booking-field-row" style={rowStyle}>
      <View style={half}>{parts.guestsField(t("booking.form.numberOfGuestsLabel"))}</View>
      <View style={half}>{parts.dateField}</View>
    </View>
  );

  if (bookingBlocked) {
    return (
      <View style={styles.form}>
        <WalkInDaysBanner restaurant={restaurant} />
        {parts.timesBlock(t("booking.form.popularTimesLabel"))}
        {partyAndDate}
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <WalkInDaysBanner restaurant={restaurant} />
      {parts.timesBlock(t("booking.form.popularTimesLabel"))}
      {parts.timezoneHint}

      {partyAndDate}

      {parts.largePartyBanner}

      <View testID="booking-field-row" style={rowStyle}>
        <View style={half}>{parts.sectionField}</View>
        <View style={half}>{parts.tableField}</View>
      </View>

      {parts.nameField}

      <View
        testID="booking-field-row"
        style={isTwoColumn ? [styles.fieldRow, styles.fieldRowStretch] : styles.fieldRowStacked}
      >
        <View style={[styles.field, half]}>
          {parts.emailField}
          {isTwoColumn && <View style={styles.holdPush}>{parts.holdBanner}</View>}
        </View>
        <View style={half}>{parts.requestsField(t("booking.form.specialRequestsLabel"))}</View>
      </View>

      {!isTwoColumn && parts.holdBanner}

      {parts.paymentNotice}
      <ThemedText style={[styles.gdpr, { color: mutedColor }]}>{parts.gdprText}</ThemedText>
      {parts.captchaField}

      {parts.confirmButton}
      {parts.holdRequiredHint}
      {parts.largePartyModal}
      {parts.oversizeModal}
    </View>
  );
}
