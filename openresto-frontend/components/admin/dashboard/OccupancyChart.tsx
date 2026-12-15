import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { theme, type ThemeColors } from "@/theme/theme";
import { fmtMonthDay, fmtWeekday } from "@/utils/formatters";
import { styles } from "@/styles/admin/dashboard.styles";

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
  const [labelMode, setLabelMode] = useState<"relative" | "calendar">("relative");

  const relativeLabels = [
    t("admin.dashboard.chart.dayLabel.tMinus6"),
    t("admin.dashboard.chart.dayLabel.tMinus5"),
    t("admin.dashboard.chart.dayLabel.tMinus4"),
    t("admin.dashboard.chart.dayLabel.tMinus3"),
    t("admin.dashboard.chart.dayLabel.tMinus2"),
    t("admin.dashboard.chart.dayLabel.tMinus1"),
    t("admin.dashboard.chart.dayLabel.today"),
  ];
  const formatCalendar = (iso: string) => fmtMonthDay(new Date(iso));

  const labelFor = (i: number) => {
    if (labelMode === "calendar" && dates && dates[i]) {
      return i === 6 ? t("admin.dashboard.chart.dayLabel.today") : formatCalendar(dates[i]);
    }
    return relativeLabels[i];
  };

  const hasCounts = !!counts && counts.length > 0;
  const peakCount = hasCounts ? Math.max(...(counts as number[])) : 0;
  const peakIndex = hasCounts ? (counts as number[]).indexOf(peakCount) : -1;
  const totalBookings = hasCounts ? (counts as number[]).reduce((a, b) => a + b, 0) : 0;
  const peakWeekday =
    peakIndex >= 0 && dates && dates[peakIndex]
      ? fmtWeekday(new Date(dates[peakIndex]))
      : peakIndex >= 0
        ? relativeLabels[peakIndex]
        : "";

  const summary =
    totalBookings > 0
      ? t("admin.dashboard.chart.summary", {
          count: totalBookings,
          perDay: (totalBookings / 7).toFixed(1),
          weekday: peakWeekday,
        })
      : t("admin.dashboard.chart.summaryEmpty");

  return (
    <View style={styles.chartArea}>
      <View style={styles.chartHeaderRow}>
        <ThemedText
          testID="occupancy-summary"
          style={[styles.summaryText, { color: colors.muted }]}
        >
          {summary}
        </ThemedText>
        <View style={styles.toggleRow}>
          <Pressable
            testID="occupancy-toggle-relative"
            onPress={() => setLabelMode("relative")}
            accessibilityRole="radio"
            accessibilityLabel={t("admin.dashboard.chart.toggle.relativeLabel")}
            accessibilityState={{ checked: labelMode === "relative" }}
            style={[
              styles.toggleSegment,
              labelMode === "relative"
                ? { backgroundColor: primaryColor }
                : { backgroundColor: `${colors.muted}14` },
            ]}
          >
            <ThemedText
              style={[
                styles.toggleText,
                { color: labelMode === "relative" ? theme.colors.white : colors.muted },
              ]}
            >
              {t("admin.dashboard.chart.toggle.relativeText")}
            </ThemedText>
          </Pressable>
          <Pressable
            testID="occupancy-toggle-calendar"
            onPress={() => setLabelMode("calendar")}
            accessibilityRole="radio"
            accessibilityLabel={t("admin.dashboard.chart.toggle.calendarLabel")}
            accessibilityState={{ checked: labelMode === "calendar" }}
            style={[
              styles.toggleSegment,
              labelMode === "calendar"
                ? { backgroundColor: primaryColor }
                : { backgroundColor: `${colors.muted}14` },
            ]}
          >
            <ThemedText
              style={[
                styles.toggleText,
                { color: labelMode === "calendar" ? theme.colors.white : colors.muted },
              ]}
            >
              {t("admin.dashboard.chart.toggle.datesText")}
            </ThemedText>
          </Pressable>
        </View>
      </View>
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
