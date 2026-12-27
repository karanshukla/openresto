import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import {
  ServiceControls,
  type ServiceLocation,
  type ServiceNotice,
} from "@/components/admin/service/ServiceControls";
import { Icon } from "@/components/common/Icon";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAppTheme } from "@/hooks/use-app-theme";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { fmtPauseEnd, runningPause } from "@/utils/service";
import { styles } from "./ServiceCard.styles";

/**
 * Every location with its pause and extend buttons, so neither needs a location picked first.
 * Collapsed, the header still names any location that is paused.
 */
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
  const isPhone = useAdminPhone();
  const [expanded, setExpanded] = usePersistedState("dashboard:service:expanded", !isPhone);
  if (locations.length === 0) return null;

  const paused = locations.flatMap(({ name, timezone, bookingsPausedUntil }) => {
    const until = runningPause(bookingsPausedUntil);
    if (!until) return [];
    return `${name}: ${t("admin.service.pause.until", { time: fmtPauseEnd(until, timezone) })}`;
  });

  return (
    <View
      testID="service-card"
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <Pressable
        testID="service-card-toggle"
        style={styles.header}
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        aria-expanded={expanded}
      >
        <View style={styles.headerCopy}>
          <ThemedText style={styles.title}>{t("admin.service.cardTitle")}</ThemedText>
          {!expanded && paused.length > 0 && (
            <ThemedText style={[styles.paused, { color: colors.error }]}>
              {paused.join(" · ")}
            </ThemedText>
          )}
        </View>
        <Icon name={expanded ? "chevron-up" : "chevron-down"} size="lg" color={colors.muted} />
      </Pressable>
      {/* Hidden, not unmounted: a row holds the result of an extension or a failed undo. */}
      <View testID="service-card-rows" style={!expanded && styles.hidden}>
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
    </View>
  );
}
