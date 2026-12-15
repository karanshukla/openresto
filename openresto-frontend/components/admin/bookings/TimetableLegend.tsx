import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { styles } from "./bookings.styles";

export function TimetableLegend({
  borderColor,
  mutedColor,
  primaryColor,
  errorColor,
}: {
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  errorColor: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={[styles.gridLegend, { borderBottomColor: borderColor }]}>
      <View
        style={[
          styles.legendItem,
          {
            backgroundColor: `${primaryColor}22`,
            borderRadius: 6,
            paddingHorizontal: 8,
            paddingVertical: 4,
          },
        ]}
      >
        <View style={[styles.legendDot, { backgroundColor: primaryColor }]} />
        <ThemedText style={[styles.legendText, { color: mutedColor }]}>
          {t("admin.bookings.timetable.legend.seatedNow")}
        </ThemedText>
      </View>
      <View
        style={[styles.legendItem, { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }]}
      >
        <View style={[styles.legendDot, { backgroundColor: `${primaryColor}44` }]} />
        <ThemedText style={[styles.legendText, { color: mutedColor }]}>
          {t("admin.bookings.timetable.legend.booked")}
        </ThemedText>
      </View>
      <View
        style={[styles.legendItem, { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }]}
      >
        <View
          style={[styles.legendDot, { width: 3, backgroundColor: errorColor, borderRadius: 0 }]}
        />
        <ThemedText style={[styles.legendText, { color: mutedColor }]}>
          {t("admin.bookings.timetable.legend.now")}
        </ThemedText>
      </View>
      <ThemedText style={[styles.legendText, { color: mutedColor, marginLeft: 4 }]}>
        {t("admin.bookings.timetable.legend.tapHint")}
      </ThemedText>
    </View>
  );
}
