import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { Icon } from "@/components/common/Icon";

export function BookingDetailHeader({
  editing,
  canEdit,
  editLoading,
  loadingRestaurants,
  borderColor,
  mutedColor,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onClose,
}: {
  editing: boolean;
  canEdit: boolean;
  editLoading: boolean;
  loadingRestaurants: boolean;
  borderColor: string;
  mutedColor: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        padding: 16,
        paddingHorizontal: 20,
        borderBottomWidth: 1,
        borderBottomColor: borderColor,
        gap: 12,
      }}
    >
      <ThemedText style={{ fontSize: 18, fontWeight: "700", letterSpacing: -0.3 }}>
        {t("admin.bookings.detail.heading")}
      </ThemedText>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {editing ? (
          <>
            <Button
              variant="secondary"
              tone="neutral"
              size="md"
              onPress={onCancelEdit}
              disabled={editLoading}
              accessibilityLabel={t("admin.bookings.detail.discardChangesLabel")}
            >
              {t("common.actions.cancel")}
            </Button>
            <Button
              size="md"
              onPress={onSaveEdit}
              disabled={editLoading || loadingRestaurants}
              loading={editLoading}
              accessibilityLabel={t("admin.bookings.detail.saveChangesLabel")}
            >
              {editLoading ? t("common.status.saving") : t("admin.bookings.detail.saveChanges")}
            </Button>
          </>
        ) : (
          canEdit && (
            <Button
              variant="secondary"
              size="md"
              icon="create-outline"
              onPress={onStartEdit}
              accessibilityLabel={t("admin.bookings.detail.editLabel")}
            >
              {t("admin.bookings.detail.edit")}
            </Button>
          )
        )}
        <Pressable
          onPress={onClose}
          style={{ padding: 6 }}
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.close")}
          hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
        >
          <Icon name="close" size={22} color={mutedColor} />
        </Pressable>
      </View>
    </View>
  );
}
