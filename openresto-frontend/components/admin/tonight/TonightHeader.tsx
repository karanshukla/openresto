import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { LocationPills } from "@/components/admin/locations/LocationPills";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { theme } from "@/theme/theme";
import { fmtTime } from "@/utils/formatters";
import { styles } from "@/styles/admin/tonight.styles";

export function TonightHeader({
  restaurants,
  selectedId,
  onSelectRestaurant,
  fetchedAt,
  stale,
  hasData,
  counts,
  waitingCount,
  controls,
  error,
  isDark,
  primaryColor,
  colors,
}: {
  restaurants: { id: number; name: string }[] | null;
  selectedId: number | null;
  onSelectRestaurant: (id: number) => void;
  fetchedAt: number | null;
  stale: boolean;
  hasData: boolean;
  counts: { free: number; seated: number; overdue: number };
  waitingCount: number;
  /** Pause and extend for the location on screen. */
  controls?: React.ReactNode;
  error: string | null;
  isDark: boolean;
  primaryColor: string;
  colors: { muted: string; error: string; surfaceAlt: string };
}) {
  const { t } = useTranslation();
  const isPhone = useAdminPhone();

  const toneText = (state: "free" | "seated" | "overdue") =>
    isDark ? theme.floor[state].text.dark : theme.floor[state].text.light;

  const summaryChip = (
    key: "free" | "seated" | "overdue" | "waiting",
    count: number,
    dot: string
  ) => (
    <View key={key} style={[styles.summaryChip, { backgroundColor: colors.surfaceAlt }]}>
      <View style={[styles.summaryDot, { backgroundColor: dot }]} />
      <ThemedText style={styles.summaryText} testID={`summary-${key}`}>
        {t(`admin.tonight.summary.${key}`, { count })}
      </ThemedText>
    </View>
  );

  return (
    <View style={[styles.header, isPhone && styles.headerPhone]}>
      <View style={styles.titleRow}>
        <ThemedText type="h1">{t("admin.tonight.title")}</ThemedText>
        {fetchedAt !== null && (
          <ThemedText
            testID="tonight-updated"
            style={[styles.updated, { color: stale ? colors.error : colors.muted }]}
          >
            {stale ? t("admin.tonight.loadFailed") + " " : ""}
            {t("admin.tonight.updated", { time: fmtTime(new Date(fetchedAt)) })}
          </ThemedText>
        )}
      </View>
      {restaurants && restaurants.length > 1 && (
        <LocationPills
          restaurants={restaurants}
          selectedId={selectedId}
          onSelect={onSelectRestaurant}
        />
      )}
      {hasData && (
        <View style={styles.summaryRow}>
          <View style={styles.summary}>
            {summaryChip("free", counts.free, toneText("free"))}
            {summaryChip("seated", counts.seated, toneText("seated"))}
            {counts.overdue > 0 && summaryChip("overdue", counts.overdue, toneText("overdue"))}
            {summaryChip("waiting", waitingCount, primaryColor)}
          </View>
          {controls}
        </View>
      )}
      {error && (
        <ThemedText
          testID="tonight-error"
          style={[styles.error, { color: colors.error }]}
          role="alert"
          accessibilityLiveRegion="assertive"
        >
          {error}
        </ThemedText>
      )}
    </View>
  );
}
