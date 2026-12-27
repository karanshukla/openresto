import { View } from "react-native";
import { ThemedText } from "@/components/themed-text";
import { Icon, type IconName } from "@/components/common/Icon";
import type { ThemeColors } from "@/theme/theme";
import { styles } from "@/styles/admin/dashboard.styles";

export interface DashboardMetricStat {
  label: string;
  value: string | number;
  sub: string;
  icon: IconName;
  accent: string;
}

export function MetricCard({
  stat,
  colors,
  compact = false,
}: {
  stat: DashboardMetricStat;
  colors: ThemeColors;
  /** Drops the icon and the minimum width, so two fit side by side on a phone. */
  compact?: boolean;
}) {
  return (
    <View
      style={[
        styles.metricCard,
        compact && styles.metricCardCompact,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {!compact && (
        <View style={[styles.metricIconWrap, { backgroundColor: `${stat.accent}14` }]}>
          <Icon name={stat.icon} size="xl" color={stat.accent} />
        </View>
      )}
      <ThemedText style={styles.metricValue}>{stat.value}</ThemedText>
      <ThemedText style={[styles.metricLabel, { color: colors.muted }]}>{stat.label}</ThemedText>
      <ThemedText style={[styles.metricSub, { color: colors.muted }]}>{stat.sub}</ThemedText>
    </View>
  );
}
