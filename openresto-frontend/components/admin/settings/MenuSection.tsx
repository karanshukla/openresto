import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { Icon } from "@/components/common/Icon";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { deleteMenuFile, uploadMenuFile, type RestaurantDto } from "@/api/restaurants";
import { theme } from "@/theme/theme";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { MAX_MENU_BYTES } from "./restaurantInfoHelpers";
import { styles as sharedStyles } from "./settings.styles";
import { styles } from "./RestaurantInfoForm.styles";

export function MenuSection({
  restaurantId,
  menuUrl,
  menuUrlIsServedFile,
  onChangeMenuUrl,
  onSaved,
  cardBg,
  surface2,
  borderColor,
  primaryColor,
  mutedColor,
}: {
  restaurantId: number;
  menuUrl: string;
  menuUrlIsServedFile: boolean;
  onChangeMenuUrl: (value: string) => void;
  onSaved: (patch: Partial<RestaurantDto>) => void;
  cardBg: string;
  surface2: string;
  borderColor: string;
  primaryColor: string;
  mutedColor: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = usePersistedState("locations:menu:expanded", true);
  const [menuUploading, setMenuUploading] = useState(false);
  const [menuMsg, setMenuMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const subtitle = menuUrlIsServedFile
    ? t("admin.settings.restaurantInfo.menuPdfUploaded")
    : menuUrl.trim()
      ? t("admin.settings.restaurantInfo.menuLinkSet")
      : t("admin.settings.restaurantInfo.menuNotSet");

  const handlePickMenu = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > MAX_MENU_BYTES) {
        setMenuMsg({ text: t("admin.settings.restaurantInfo.menuTooLarge"), ok: false });
        return;
      }
      setMenuUploading(true);
      setMenuMsg(null);
      const url = await uploadMenuFile(restaurantId, file);
      setMenuUploading(false);
      if (url) {
        // A served file supersedes any typed link; clear it locally so the link input
        // doesn't read as stale text next to the newly-uploaded file indicator.
        onChangeMenuUrl("");
        onSaved({ menuUrl: url });
        setMenuMsg({ text: t("admin.settings.restaurantInfo.menuUploaded"), ok: true });
      } else {
        setMenuMsg({ text: t("admin.settings.restaurantInfo.menuUploadFailed"), ok: false });
      }
    };
    input.click();
  };

  const handleDeleteMenu = async () => {
    setMenuUploading(true);
    const ok = await deleteMenuFile(restaurantId);
    setMenuUploading(false);
    if (ok) {
      onSaved({ menuUrl: null });
      setMenuMsg({ text: t("admin.settings.restaurantInfo.menuRemoved"), ok: true });
    } else {
      setMenuMsg({ text: t("admin.settings.restaurantInfo.menuRemoveFailed"), ok: false });
    }
  };

  return (
    <View style={[sharedStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="document-text-outline"
        title={t("admin.settings.restaurantInfo.menuTitle")}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[sharedStyles.secForm, { borderTopColor: borderColor }]}>
          {menuUrlIsServedFile ? (
            <View style={[styles.menuFileRow, { borderColor, backgroundColor: surface2 }]}>
              <Icon name="document-text-outline" size="lg" color={primaryColor} />
              <ThemedText style={styles.menuFileName} numberOfLines={1}>
                {t("admin.settings.restaurantInfo.uploadedMenuPdf")}
              </ThemedText>
              <Button
                variant="secondary"
                tone="danger"
                size="md"
                icon="trash-outline"
                onPress={handleDeleteMenu}
                disabled={menuUploading}
                loading={menuUploading}
                accessibilityLabel={t("admin.settings.restaurantInfo.removeMenuPdfLabel")}
              >
                {menuUploading
                  ? t("admin.settings.restaurantInfo.removing")
                  : t("admin.settings.restaurantInfo.removeFile")}
              </Button>
            </View>
          ) : (
            <Input
              value={menuUrl}
              onChangeText={(v) => {
                onChangeMenuUrl(v);
                if (menuMsg && !menuMsg.ok) setMenuMsg(null);
              }}
              placeholder="https://your-menu-url.com/menu.pdf"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          )}
          <View style={styles.menuActions}>
            {!menuUrlIsServedFile && (
              <Button
                variant="secondary"
                size="md"
                icon="cloud-upload-outline"
                onPress={handlePickMenu}
                disabled={menuUploading}
                loading={menuUploading}
                accessibilityLabel={t("admin.settings.restaurantInfo.uploadMenuPdfLabel")}
              >
                {menuUploading
                  ? t("admin.settings.restaurantInfo.uploading")
                  : t("admin.settings.restaurantInfo.uploadPdf")}
              </Button>
            )}
            {menuMsg && (
              <ThemedText
                style={[
                  styles.menuMsg,
                  { color: menuMsg.ok ? theme.colors.success : theme.colors.error },
                ]}
              >
                {menuMsg.text}
              </ThemedText>
            )}
          </View>
          <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
            {t("admin.settings.restaurantInfo.menuHint")}
          </ThemedText>
        </View>
      </AnimatedAccordion>
    </View>
  );
}
