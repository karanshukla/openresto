import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { BookingDetailDto } from "@/api/admin";
import { theme } from "@/theme/theme";
import { fmtMonthDay, fmtTime, initials } from "@/utils/formatters";
import { isPast, StatusBadge } from "@/components/admin/bookings/StatusBadge";
import { styles } from "@/components/admin/bookings/bookings.styles";
import {
  describeBookingRow,
  focusedRowHighlight,
  rowA11yProps,
} from "@/components/admin/bookings/bookingRowProps";
import type { SortKey, SortState } from "@/components/admin/bookings/sorting";
import { Icon } from "@/components/common/Icon";
import { RowTextButton } from "@/components/common/RowTextButton";

export interface BookingsWideTableProps {
  bookings: BookingDetailDto[];
  focusedRowId: number | null;
  onOpenBooking: (id: number) => void;
  onCancelBooking: (booking: BookingDetailDto) => void;
  /** Active sort (drives header indicator). */
  sort: SortState;
  onSortChange: (key: SortKey) => void;
  borderColor: string;
  cardBg: string;
  mutedColor: string;
  isDark: boolean;
  primaryColor: string;
}

/**
 * Wide (desktop/tablet) bookings list — a bordered table with one row per
 * booking.
 *
 * TIME / GUEST / PARTY / TABLE headers are pressable and drive sort state;
 * STATUS reflects booking state and isn't a sort axis.
 */
export function BookingsWideTable({
  bookings,
  focusedRowId,
  onOpenBooking,
  onCancelBooking,
  sort,
  onSortChange,
  borderColor,
  cardBg,
  mutedColor,
  isDark,
  primaryColor,
}: BookingsWideTableProps) {
  const { t } = useTranslation();
  const headerBg = isDark ? "#28292b" : "#f8f8f9";
  // Subtle alternating row tint for scannability. Translucent so the focused-
  // row highlight (`primaryColor` tint) still reads on top of it.
  const zebraBg = isDark ? "rgba(255,255,255,0.022)" : "rgba(0,0,0,0.018)";

  const renderSortHeader = (key: SortKey, label: string, columnStyle: ViewStyle) => {
    const isActive = sort.key === key;
    const dirLabel = isActive
      ? sort.dir === "asc"
        ? t("admin.bookings.sort.ascending")
        : t("admin.bookings.sort.descending")
      : t("admin.bookings.sort.notSorted");
    const icon = !isActive
      ? "swap-vertical-outline"
      : sort.dir === "asc"
        ? "chevron-up-outline"
        : "chevron-down-outline";
    return (
      <Pressable
        testID={`sort-header-${key}`}
        accessibilityRole="button"
        accessibilityLabel={t("admin.bookings.sort.ariaLabel", {
          column: label,
          direction: dirLabel,
        })}
        style={[styles.thSortBtn, columnStyle, { alignItems: "center" }]}
        onPress={() => onSortChange(key)}
      >
        <ThemedText
          style={[
            styles.thCell,
            { color: isActive ? primaryColor : mutedColor },
            isActive && styles.thCellActive,
          ]}
        >
          {label}
        </ThemedText>
        <Icon name={icon} size={11} color={isActive ? primaryColor : mutedColor} />
      </Pressable>
    );
  };

  return (
    <View style={[styles.tableCard, { backgroundColor: cardBg, borderColor }]}>
      <View
        style={[
          styles.tableHeader,
          { backgroundColor: headerBg, borderBottomWidth: 1, borderBottomColor: borderColor },
        ]}
      >
        {renderSortHeader("date", t("admin.bookings.sort.time").toUpperCase(), styles.colTime)}
        {renderSortHeader("guest", t("admin.bookings.sort.guest").toUpperCase(), styles.colGuest)}
        {renderSortHeader("seats", t("admin.bookings.sort.party").toUpperCase(), styles.colParty)}
        {renderSortHeader("table", t("booking.form.tableLabel").toUpperCase(), styles.colTable)}
        {renderSortHeader(
          "status",
          t("admin.bookings.sort.status").toUpperCase(),
          styles.colStatus
        )}
        <View style={styles.colAction} />
      </View>

      {bookings.map((b, i) => (
        <View
          key={b.id}
          style={[
            styles.tableRow,
            i > 0 && { borderTopWidth: 1, borderTopColor: borderColor },
            i % 2 === 1 && !focusedRowHighlight(b.id, focusedRowId, primaryColor)
              ? { backgroundColor: zebraBg }
              : null,
            focusedRowHighlight(b.id, focusedRowId, primaryColor),
          ]}
        >
          <Pressable
            {...rowA11yProps(b.id, focusedRowId, describeBookingRow(b, t))}
            style={[
              StyleSheet.absoluteFill,
              // Draw the focus outline inside the row as it would otherwise be clipped by
              // the parent card's overflow: hidden.
              { outlineOffset: -2 },
            ]}
            onPress={() => onOpenBooking(b.id)}
          />

          <View
            pointerEvents="none"
            style={[styles.colTime, { flexDirection: "row", alignItems: "center", gap: 8 }]}
          >
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: `${primaryColor}18`,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ThemedText style={{ fontSize: 11, fontWeight: "700", color: primaryColor }}>
                {initials(
                  b.customerName ?? b.customerEmail ?? t("admin.bookings.timetable.guestFallback")
                )}
              </ThemedText>
            </View>
            <View>
              <ThemedText style={styles.tdTime}>{fmtTime(new Date(b.date))}</ThemedText>
              <ThemedText style={[styles.tdDate, { color: mutedColor }]}>
                {fmtMonthDay(new Date(b.date))}
              </ThemedText>
            </View>
          </View>

          <View pointerEvents="none" style={styles.colGuest}>
            <ThemedText style={styles.tdGuest} numberOfLines={1}>
              {b.customerName ?? b.customerEmail ?? t("admin.bookings.timetable.guestFallback")}
            </ThemedText>
            {b.customerName && b.customerEmail ? (
              <ThemedText style={[styles.tdNotes, { color: mutedColor }]} numberOfLines={1}>
                {b.customerEmail}
              </ThemedText>
            ) : null}
            {b.bookingRef && (
              <ThemedText style={[styles.tdNotes, { color: mutedColor }]} numberOfLines={1}>
                {b.bookingRef}
              </ThemedText>
            )}
            {!!b.previousNoShows && (
              <ThemedText
                style={[
                  styles.tdNotes,
                  { color: theme.status.noShow.text[isDark ? "dark" : "light"] },
                ]}
                numberOfLines={1}
              >
                {t("admin.bookings.previousNoShows", { count: b.previousNoShows })}
              </ThemedText>
            )}
          </View>

          <View pointerEvents="none" style={styles.colParty}>
            <View style={styles.partyPill}>
              <Icon name="people-outline" size="xs" color={mutedColor} />
              <ThemedText style={[styles.tdParty, { color: mutedColor }]}>{b.seats}</ThemedText>
            </View>
          </View>

          <View pointerEvents="none" style={styles.colTable}>
            <ThemedText style={[styles.tdTableNum, { color: mutedColor }]}>
              {b.tableName}
            </ThemedText>
          </View>

          <View pointerEvents="none" style={styles.colStatus}>
            {b.isCancelled ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: theme.status.cancelled.bg[isDark ? "dark" : "light"] },
                ]}
              >
                <ThemedText style={[styles.badgeText, { color: theme.status.cancelled.text }]}>
                  {t("admin.bookings.status.cancelled")}
                </ThemedText>
              </View>
            ) : (
              <StatusBadge booking={b} isDark={isDark} />
            )}
          </View>

          <View style={styles.colAction}>
            {!b.isCancelled && !isPast(b.date) && (
              <RowTextButton
                label={t("common.actions.cancel")}
                icon="close-outline"
                color={theme.status.cancelled.text}
                accessibilityLabel={t("admin.bookings.cancelBookingForLabel", {
                  name:
                    b.customerName ??
                    b.customerEmail ??
                    t("admin.bookings.timetable.guestFallback"),
                })}
                onPress={() => onCancelBooking(b)}
              />
            )}
          </View>
        </View>
      ))}
    </View>
  );
}
