import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { Icon } from "@/components/common/Icon";
import { theme } from "@/theme/theme";
import { hexToRgba } from "@/utils/colors";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./SectionBlock.styles";

export function SectionDeleteBanner({
  sectionName,
  impact,
  impactLoading,
  deleting,
  isDark,
  borderColor,
  onCancel,
  onConfirm,
}: {
  sectionName: string;
  impact: number | null;
  impactLoading: boolean;
  deleting: boolean;
  isDark: boolean;
  borderColor: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      style={[
        styles.confirmBanner,
        {
          borderBottomColor: borderColor,
          backgroundColor: isDark
            ? hexToRgba(theme.colors.error, 0.08)
            : hexToRgba(theme.colors.error, 0.04),
        },
      ]}
    >
      <View style={settingsStyles.confirmCopy}>
        <Icon
          name="warning-outline"
          size={15}
          color={theme.colors.error}
          style={settingsStyles.confirmIcon}
        />
        <ThemedText style={settingsStyles.confirmText}>
          <ThemedText style={settingsStyles.confirmTextStrong}>
            {t("admin.settings.sectionBlock.deleteConfirmTitle", { name: sectionName })}
          </ThemedText>{" "}
          {impactLoading
            ? ""
            : impact && impact > 0
              ? t("admin.settings.sectionBlock.impactCount", { count: impact })
              : t("admin.settings.sectionBlock.impactUnknown")}{" "}
          {t("admin.settings.tableRow.cannotBeUndone")}
        </ThemedText>
      </View>
      <ButtonRow>
        <Button
          testID="section-delete-cancel-btn"
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={onCancel}
          disabled={deleting}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          testID="section-delete-confirm-btn"
          tone="danger"
          size="md"
          disabled={deleting}
          loading={deleting}
          onPress={onConfirm}
        >
          {deleting
            ? t("admin.settings.tableRow.deleting")
            : t("admin.settings.tableRow.yesDelete")}
        </Button>
      </ButtonRow>
    </View>
  );
}
