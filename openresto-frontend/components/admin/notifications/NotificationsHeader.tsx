import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { styles } from "./notifications.styles";

export function NotificationsHeader({
  loading,
  totalCount,
  unreadCount,
  hasItems,
  hasClearableRead,
  deletingAll,
  clearingRead,
  markingAll,
  primaryColor,
  mutedColor,
  onDeleteAll,
  onClearRead,
  onMarkAllRead,
}: {
  loading: boolean;
  totalCount: number;
  unreadCount: number;
  hasItems: boolean;
  hasClearableRead: boolean;
  deletingAll: boolean;
  clearingRead: boolean;
  markingAll: boolean;
  primaryColor: string;
  mutedColor: string;
  onDeleteAll: () => void;
  onClearRead: () => void;
  onMarkAllRead: () => void;
}) {
  const { t } = useTranslation();
  const isPhone = useAdminPhone();

  return (
    <View style={styles.pageHeader}>
      <View style={styles.headerRow}>
        <View style={styles.pageTitleRow}>
          <ThemedText type="h1">{t("admin.notifications.pageTitle")}</ThemedText>
          {unreadCount > 0 && (
            <View style={[styles.unreadBadge, { backgroundColor: primaryColor }]}>
              <ThemedText style={styles.unreadBadgeText}>
                {unreadCount > 99 ? "99+" : unreadCount}
              </ThemedText>
            </View>
          )}
        </View>

        {/* One filled button per cluster: marking read is the routine action, so the two
            destructive ones sit at outlined weight beside it rather than shouting equally. */}
        <ButtonRow style={styles.headerActions}>
          {!isPhone && (
            <>
              <Button
                variant="secondary"
                tone="danger"
                size="md"
                icon="trash-outline"
                onPress={onDeleteAll}
                disabled={deletingAll || !hasItems}
                loading={deletingAll}
                accessibilityLabel={t("admin.notifications.deleteAllLabel")}
                accessibilityHint={t("admin.notifications.deleteAllHint")}
              >
                {deletingAll
                  ? t("admin.notifications.deletingAll")
                  : t("admin.notifications.deleteAll")}
              </Button>

              <Button
                variant="secondary"
                tone="danger"
                size="md"
                icon="checkmark-circle-outline"
                onPress={onClearRead}
                disabled={clearingRead || !hasClearableRead}
                loading={clearingRead}
                accessibilityLabel={t("admin.notifications.clearReadLabel")}
              >
                {clearingRead
                  ? t("admin.notifications.clearingRead")
                  : t("admin.notifications.clearRead")}
              </Button>
            </>
          )}
          <Button
            size="md"
            icon="checkmark-done-outline"
            onPress={onMarkAllRead}
            disabled={markingAll || unreadCount === 0}
            loading={markingAll}
            accessibilityLabel={t("admin.notifications.markAllReadLabel")}
          >
            {markingAll
              ? t("admin.notifications.markingAllRead")
              : t("admin.notifications.markAllRead")}
          </Button>
        </ButtonRow>
      </View>

      <ThemedText style={[styles.pageSub, { color: mutedColor }]}>
        {loading
          ? t("common.status.loading")
          : t("admin.notifications.totalCount", { count: totalCount })}
      </ThemedText>
    </View>
  );
}
