import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { useAppTheme } from "@/hooks/use-app-theme";
import {
  extendRestaurantBookings,
  pauseRestaurantBookings,
  unpauseRestaurantBookings,
  PAUSE_REST_OF_TODAY,
  type AdminRestaurantSummary,
  type PauseDuration,
} from "@/api/admin";
import { fmtTime } from "@/utils/formatters";
import { styles } from "./LocationServiceBar.styles";

const PAUSE_MINUTES = 60;
const EXTEND_MINUTES = 60;

/**
 * What staff do to a location mid-service, kept apart from its settings: pausing new bookings and
 * extending the sittings under way. Mount it keyed by location, so one location's extend result
 * never shows on another.
 */
export function LocationServiceBar({
  location,
  onPausedUntilChange,
}: {
  location: AdminRestaurantSummary;
  onPausedUntilChange: (pausedUntil: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [pausing, setPausing] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [extending, setExtending] = useState(false);
  const [extendedCount, setExtendedCount] = useState<number | null>(null);

  const { id, name } = location;
  const activeCount = location.activeBookingsCount ?? 0;
  const pausedUntil =
    location.bookingsPausedUntil && new Date(location.bookingsPausedUntil) > new Date()
      ? new Date(location.bookingsPausedUntil)
      : null;

  /**
   * The lift time shown afterwards is the server's answer, since only it knows when today's
   * service closes; a refusal (nothing left of today to pause) is said under the title rather
   * than swallowed.
   */
  async function pause(duration: PauseDuration) {
    setPausing(true);
    setPauseError(null);
    const result = await pauseRestaurantBookings(id, duration);
    if (result.ok) {
      onPausedUntilChange(
        result.bookingsPausedUntil ?? new Date(Date.now() + PAUSE_MINUTES * 60 * 1000).toISOString()
      );
    } else {
      setPauseError(
        t(
          result.code === "restaurant.no_service_left_today"
            ? "admin.locations.pauseButton.noServiceLeft"
            : "admin.locations.pauseButton.pauseFailed"
        )
      );
    }
    setPausing(false);
  }

  async function resume() {
    setPausing(true);
    setPauseError(null);
    await unpauseRestaurantBookings(id);
    onPausedUntilChange(undefined);
    setPausing(false);
  }

  async function extend() {
    setExtending(true);
    const result = await extendRestaurantBookings(id, EXTEND_MINUTES);
    setExtending(false);
    if (result.ok) setExtendedCount(result.extendedBookings.length);
  }

  function extendLabel(): string {
    if (extending) return t("admin.locations.extendButton.extending");
    if (extendedCount === 0) return t("admin.locations.extendButton.noActiveToExtend");
    if (extendedCount !== null)
      return t("admin.locations.extendButton.extended", { count: extendedCount });
    if (activeCount === 0) return t("admin.locations.extendButton.noActive");
    return t("admin.locations.extendButton.extend", { count: activeCount });
  }

  return (
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>{t("admin.locations.serviceBar.title")}</ThemedText>
        <ThemedText
          testID="service-status"
          style={[styles.sub, { color: pausedUntil ? colors.warning : colors.muted }]}
        >
          {pausedUntil
            ? t("admin.locations.serviceBar.pausedUntil", { time: fmtTime(pausedUntil) })
            : t("admin.locations.serviceBar.notPaused")}
        </ThemedText>
        {pauseError && (
          <ThemedText
            style={[styles.sub, { color: colors.error }]}
            role="alert"
            testID="pause-error"
          >
            {pauseError}
          </ThemedText>
        )}
      </View>

      <View style={styles.actions}>
        {pausedUntil ? (
          <Button
            variant="secondary"
            tone="success"
            size="md"
            icon="play-circle-outline"
            disabled={pausing}
            loading={pausing}
            accessibilityLabel={t("admin.locations.pauseButton.resumeLabel", { name })}
            onPress={resume}
          >
            {pausing ? t("common.status.saving") : t("admin.locations.pauseButton.resume")}
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              tone="warning"
              size="md"
              icon="pause-circle-outline"
              disabled={pausing}
              loading={pausing}
              accessibilityLabel={t("admin.locations.pauseButton.pauseLabel", { name })}
              onPress={() => pause(PAUSE_MINUTES)}
            >
              {pausing ? t("common.status.saving") : t("admin.locations.pauseButton.pauseFor60")}
            </Button>
            <Button
              variant="secondary"
              tone="warning"
              size="md"
              icon="moon-outline"
              disabled={pausing}
              accessibilityLabel={t("admin.locations.pauseButton.pauseRestOfTodayLabel", { name })}
              onPress={() => pause(PAUSE_REST_OF_TODAY)}
            >
              {t("admin.locations.pauseButton.pauseRestOfToday")}
            </Button>
          </>
        )}
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          icon="timer-outline"
          disabled={extending || extendedCount !== null || activeCount === 0}
          loading={extending}
          accessibilityLabel={t("admin.locations.extendButton.a11yLabel", { name })}
          onPress={extend}
        >
          {extendLabel()}
        </Button>
      </View>
    </View>
  );
}
