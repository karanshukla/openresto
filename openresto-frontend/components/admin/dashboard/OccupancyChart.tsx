import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import type { ThemeColors } from "@/theme/theme";
import { fmtWeekday } from "@/utils/formatters";
import { styles } from "@/styles/admin/dashboard.styles";

/** Read at midday: a bare date parses as UTC midnight, the day before west of Greenwich. */
const weekdayOf = (isoDate: string) => fmtWeekday(new Date(`${isoDate}T12:00:00`));

/**
 * @see [OccupancyChart.test.tsx](../../../tests/components/admin/dashboard/OccupancyChart.test.tsx):
 * pins the weekday under each bar.
 */
export function OccupancyChart({
  primaryColor,
  colors,
  isDark,
  data,
  dates,
  counts,
}: {
  primaryColor: string;
  colors: ThemeColors;
  isDark: boolean;
  data: number[];
  dates?: string[];
  counts?: number[];
}) {
  const { t } = useTranslation();
  const chartData = data?.length > 0 ? data : [0, 0, 0, 0, 0, 0, 0];
  const labelFor = (i: number) => {
    if (i === chartData.length - 1) return t("admin.dashboard.chart.today");
    return dates?.[i] ? weekdayOf(dates[i]) : "";
  };

  const hasCounts = !!counts && counts.length > 0;
  const peakCount = hasCounts ? Math.max(...(counts as number[])) : 0;
  const peakIndex = hasCounts ? (counts as number[]).indexOf(peakCount) : -1;
  const totalBookings = hasCounts ? (counts as number[]).reduce((a, b) => a + b, 0) : 0;
  const peakWeekday = peakIndex >= 0 ? labelFor(peakIndex) : "";

  const summary =
    totalBookings > 0
      ? t("admin.dashboard.chart.summary", {
          count: totalBookings,
          perDay: (totalBookings / 7).toFixed(1),
          weekday: peakWeekday,
        })
      : t("admin.dashboard.chart.summaryEmpty");

  return (
    <View>
      <ThemedText testID="occupancy-summary" style={[styles.summaryText, { color: colors.muted }]}>
        {summary}
      </ThemedText>
      <View style={styles.chartBars}>
        {chartData.map((val, i) => {
          const isPeak = i === peakIndex;
          const count = hasCounts ? (counts as number[])[i] : null;
          return (
            <View key={i} style={styles.barContainer}>
              <ThemedText
                testID={`occupancy-count-${i}`}
                style={[
                  styles.countLabel,
                  { color: isPeak ? primaryColor : colors.muted },
                  isPeak && styles.countLabelPeak,
                ]}
              >
                {count === null ? "–" : count}
              </ThemedText>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      backgroundColor: isPeak
                        ? primaryColor
                        : isDark
                          ? `${primaryColor}99`
                          : `${primaryColor}55`,
                      height: `${Math.max(2, val)}%` as `${number}%`,
                    },
                  ]}
                />
              </View>
              <ThemedText style={[styles.barLabel, { color: colors.muted }]}>
                {labelFor(i)}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </View>
  );
}
