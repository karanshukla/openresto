import { Platform, Pressable, StyleSheet, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { hexToRgba } from "@/utils/colors";
import { theme } from "@/theme/theme";
import type { AdminNotificationDto } from "@/api/notifications";
import { TYPE_ICONS, getTypeLabels, formatBookingDate, relativeTime } from "@/utils/notifications";
import { styles } from "@/components/admin/notifications/notifications.styles";
import { Icon } from "@/components/common/Icon";
import { RowTextButton } from "@/components/common/RowTextButton";

export interface NotificationRowProps {
  notification: AdminNotificationDto;
  isPinned: boolean;
  isLast: boolean;
  webTouchActive: boolean;
  borderColor: string;
  cardBg: string;
  mutedColor: string;
  isDark: boolean;
  primaryColor: string;
  onRowTap: (n: AdminNotificationDto) => void;
  onTogglePin: (id: number) => void;
  onMarkRead: (id: number) => void;
  onMarkUnread: (id: number) => void;
  onRequestDelete: (id: number) => void;
  onSwipeDelete: (id: number) => void;
}

/**
 * A single notification row — rendered inside both the pinned and unpinned
 * lists. Wraps a swipeable (delete via swipe on touch devices) around a row
 * showing the type icon, title, customer/meta, and pin/read/delete actions.
 */
export function NotificationRow({
  notification: n,
  isPinned,
  isLast,
  webTouchActive,
  borderColor,
  cardBg,
  mutedColor,
  isDark,
  primaryColor,
  onRowTap,
  onTogglePin,
  onMarkRead,
  onMarkUnread,
  onRequestDelete,
  onSwipeDelete,
}: NotificationRowProps) {
  const { t } = useTranslation();
  const isPhone = useAdminPhone();
  const typeLabels = getTypeLabels(t);
  const typeIcon = TYPE_ICONS[n.type];
  const meta = [
    n.restaurantName,
    n.seats > 0 ? t("admin.notifications.row.guestCount", { count: n.seats }) : null,
    n.bookingDate ? formatBookingDate(n.bookingDate) : null,
    relativeTime(n.createdAt),
  ]
    .filter(Boolean)
    .join(" · ");

  // The swipe-to-delete panels sit behind the row, so the row has to paint its own surface
  // or they bleed through as red edges. Rendering them only where swiping is possible keeps
  // them out of the pointer-driven layout entirely.
  const swipeEnabled = (Platform.OS !== "web" || webTouchActive) && !isPinned;
  const renderSwipeDelete = () => (
    <View style={styles.swipeDeleteBg}>
      <Icon name="trash-outline" size="xl" color="#fff" />
    </View>
  );

  return (
    <ReanimatedSwipeable
      friction={2}
      leftThreshold={64}
      rightThreshold={64}
      enabled={swipeEnabled}
      renderLeftActions={swipeEnabled ? renderSwipeDelete : undefined}
      renderRightActions={swipeEnabled ? renderSwipeDelete : undefined}
      onSwipeableOpen={() => onSwipeDelete(n.id)}
    >
      <View
        style={[
          styles.notifRow,
          { backgroundColor: cardBg },
          !isLast && { borderBottomWidth: 1, borderBottomColor: borderColor },
        ]}
      >
        <Pressable
          onPress={() => onRowTap(n)}
          accessibilityRole="button"
          accessibilityLabel={[
            n.isRead ? t("admin.notifications.row.read") : t("admin.notifications.row.unread"),
            typeLabels[n.type],
            n.customerName,
            n.bookingRef
              ? t("admin.notifications.row.bookingRefLabel", { ref: n.bookingRef })
              : null,
            meta,
          ]
            .filter(Boolean)
            .join(", ")}
          style={(state) => [
            StyleSheet.absoluteFill,
            // Draw the focus outline inside the row as it would otherwise not be visible.
            // The parent card clips anything drawn outside it (overflow: hidden).
            { outlineOffset: -2 },
            (state as { hovered?: boolean }).hovered && {
              backgroundColor: isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.018)",
            },
          ]}
        />

        <View style={styles.notifMain} pointerEvents="none">
          <View
            style={[
              styles.accentBar,
              { backgroundColor: !n.isRead ? primaryColor : "transparent" },
            ]}
          />

          <View style={[styles.notifIcon, { backgroundColor: hexToRgba(typeIcon.color, 0.1) }]}>
            <Icon name={typeIcon.name} size="lg" color={typeIcon.color} />
          </View>

          <View style={styles.notifBody}>
            <View style={styles.notifTitleRow}>
              <ThemedText style={styles.notifType}>{typeLabels[n.type]}</ThemedText>
              {n.bookingRef ? (
                <ThemedText style={[styles.notifRef, { color: mutedColor }]}>
                  #{n.bookingRef}
                </ThemedText>
              ) : null}
              {!n.isRead && <View style={[styles.unreadPip, { backgroundColor: primaryColor }]} />}
            </View>

            {n.type !== "RestaurantNearlyFull" && n.customerName ? (
              <ThemedText style={styles.notifName}>{n.customerName}</ThemedText>
            ) : null}

            <ThemedText style={[styles.notifMeta, { color: mutedColor }]}>{meta}</ThemedText>
          </View>
        </View>

        {/* Row actions sit beside the row Pressable rather than inside it so web doesn't nest
            <button> inside <button>. A phone has no width for them: a tap opens and reads the
            row, a swipe deletes it. */}
        {!isPhone && (
          <View style={styles.rowActions}>
            <RowTextButton
              label={
                isPinned ? t("admin.notifications.row.unpin") : t("admin.notifications.row.pin")
              }
              icon={isPinned ? "bookmark" : "bookmark-outline"}
              color={primaryColor}
              selected={isPinned}
              onPress={() => onTogglePin(n.id)}
              accessibilityLabel={
                isPinned
                  ? t("admin.notifications.row.unpinLabel")
                  : t("admin.notifications.row.pinLabel")
              }
            />
            {n.isRead ? (
              <RowTextButton
                label={t("admin.notifications.row.markUnread")}
                icon="mail-unread-outline"
                color={mutedColor}
                onPress={() => onMarkUnread(n.id)}
                accessibilityLabel={t("admin.notifications.row.markUnreadLabel")}
              />
            ) : (
              <RowTextButton
                label={t("admin.notifications.row.markRead")}
                icon="mail-open-outline"
                color={mutedColor}
                onPress={() => onMarkRead(n.id)}
                accessibilityLabel={t("admin.notifications.row.markReadLabel")}
              />
            )}
            <RowTextButton
              testID={`delete-notif-${n.id}`}
              label={t("admin.notifications.row.delete")}
              icon="trash-outline"
              color={theme.colors.error}
              onPress={() => onRequestDelete(n.id)}
              accessibilityLabel={t("admin.notifications.row.deleteLabel")}
            />
          </View>
        )}
        {(n.bookingId != null || n.type === "RestaurantNearlyFull") && (
          <View pointerEvents="none">
            <Icon name="chevron-forward" size={15} color={mutedColor} />
          </View>
        )}
      </View>
    </ReanimatedSwipeable>
  );
}
