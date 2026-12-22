import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import {
  ServiceControls,
  type ServiceLocation,
  type ServiceNotice,
} from "@/components/admin/service/ServiceControls";
import { useAppTheme } from "@/hooks/use-app-theme";
import { styles } from "./ServiceCard.styles";

/** Every location with its pause and extend buttons, so neither needs a location picked first. */
export function ServiceCard({
  locations,
  onPausedUntilChange,
  onExtended,
  onNotice,
}: {
  locations: ServiceLocation[];
  onPausedUntilChange: (id: number, pausedUntil: string | undefined) => void;
  onExtended: () => void;
  onNotice: (notice: ServiceNotice) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  if (locations.length === 0) return null;

  return (
    <View
      testID="service-card"
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <ThemedText style={styles.title}>{t("admin.service.cardTitle")}</ThemedText>
      {locations.map((location) => (
        <View key={location.id} style={[styles.location, { borderTopColor: colors.border }]}>
          <ServiceControls
            layout="row"
            location={location}
            onPausedUntilChange={(until) => onPausedUntilChange(location.id, until)}
            onExtended={onExtended}
            onNotice={onNotice}
          />
        </View>
      ))}
    </View>
  );
}
