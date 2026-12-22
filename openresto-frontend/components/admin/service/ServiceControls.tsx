import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import RowTextButton from "@/components/common/RowTextButton";
import type { IconName } from "@/components/common/Icon";
import IconButton from "@/components/common/IconButton";
import { useAppTheme } from "@/hooks/use-app-theme";
import {
  extendRestaurantBookings,
  pauseRestaurantBookings,
  undoExtendRestaurantBookings,
  unpauseRestaurantBookings,
  PAUSE_REST_OF_TODAY,
  type AdminRestaurantSummary,
  type ExtendResult,
  type PauseDuration,
} from "@/api/admin";
import {
  fmtPauseEnd,
  minutesUntil,
  msUntilPauseEnds,
  runningPause,
  PAUSE_STEP_MINUTES,
} from "@/utils/service";
import { fmtTimeInZone } from "@/utils/formatters";
import { theme } from "@/theme/theme";
import { styles } from "./ServiceControls.styles";

/** What just happened, for the screen's `UndoBar`. */
export interface ServiceNotice {
  message: string;
  undo?: () => void;
}

export type ServiceLocation = Pick<
  AdminRestaurantSummary,
  "id" | "name" | "timezone" | "bookingsPausedUntil" | "activeBookingsCount"
>;

interface ServiceAction {
  key: string;
  text: string;
  label: string;
  icon?: IconName;
  tone?: "neutral" | "success";
  disabled?: boolean;
  onPress: () => void;
}

const EXTEND_STEPS = [
  {
    minutes: 30,
    text: "admin.service.extend.halfHour",
    label: "admin.service.extend.halfHourLabel",
  },
  { minutes: 60, text: "admin.service.extend.hour", label: "admin.service.extend.hourLabel" },
] as const;

/**
 * What staff do to a location mid-service: stop taking bookings for a while, and push back the
 * ones under way. Overview, Tonight and Locations all mount this, so the same press does the same
 * thing wherever staff are. Each action is one press with an undo, never a confirm. Mount it
 * keyed by location, so one location's result never shows on another.
 *
 * @see [ServiceControls.test.tsx](../../../tests/components/admin/service/ServiceControls.test.tsx)
 * — pins one press per action, what each undo restores, and that a failure is said on the row.
 */
export function ServiceControls({
  location,
  heading = location.name,
  layout = "card",
  onPausedUntilChange,
  onExtended,
  onNotice,
}: {
  location: ServiceLocation;
  /** The row's title, for a screen that already names the location. */
  heading?: string;
  /** `row` sits in a list of locations; `bar` drops the title and count, for a header. */
  layout?: "card" | "row" | "bar";
  onPausedUntilChange: (pausedUntil: string | undefined) => void;
  /** Called when bookings were extended, or an extension was taken back. */
  onExtended?: () => void;
  onNotice: (notice: ServiceNotice) => void;
}) {
  const { t } = useTranslation();
  const { colors, isDark } = useAppTheme();
  const successColor = isDark ? theme.colors.success : theme.status.arrived.text;
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ExtendResult | null>(null);
  const [redraws, redrawAtPauseEnd] = useState(0);

  const { id, name, timezone } = location;
  const activeCount = location.activeBookingsCount ?? 0;
  const pausedUntil = runningPause(location.bookingsPausedUntil);
  const busy = pending !== null;
  const dense = layout !== "card";
  const inHeader = layout === "bar";

  useEffect(() => {
    if (!pausedUntil) return;
    const timer = setTimeout(() => redrawAtPauseEnd((n) => n + 1), msUntilPauseEnds(pausedUntil));
    return () => clearTimeout(timer);
  }, [pausedUntil, redraws]);

  async function run(action: string, work: () => Promise<void>) {
    setPending(action);
    setError(null);
    await work();
    setPending(null);
  }

  /** Puts the pause back to how it was, which is the undo of every pause action. */
  const restorePause = (previous: string | undefined) => () =>
    void run("undo", async () => {
      const until = runningPause(previous);
      const result = until
        ? await pauseRestaurantBookings(id, minutesUntil(until))
        : { ok: await unpauseRestaurantBookings(id), bookingsPausedUntil: undefined };
      if (!result.ok) return setError(t("admin.service.error.undo"));
      onPausedUntilChange(result.bookingsPausedUntil);
      onNotice({ message: t("admin.tonight.done.undone") });
    });

  const pause = (action: string, duration: PauseDuration) =>
    run(action, async () => {
      const result = await pauseRestaurantBookings(id, duration);
      if (!result.ok || !result.bookingsPausedUntil) {
        const noServiceLeft = result.code === "restaurant.no_service_left_today";
        return setError(
          t(noServiceLeft ? "admin.service.error.noServiceLeft" : "admin.service.error.pause")
        );
      }
      onPausedUntilChange(result.bookingsPausedUntil);
      onNotice({
        message: t("admin.service.done.paused", {
          name,
          time: fmtPauseEnd(result.bookingsPausedUntil, timezone),
        }),
        undo: restorePause(pausedUntil),
      });
    });

  const resume = () =>
    run("resume", async () => {
      if (!(await unpauseRestaurantBookings(id))) return setError(t("admin.service.error.resume"));
      onPausedUntilChange(undefined);
      onNotice({
        message: t("admin.service.done.resumed", { name }),
        undo: restorePause(pausedUntil),
      });
    });

  const undoExtend = (extended: ExtendResult, minutes: number) => () =>
    void run("undo", async () => {
      const total = extended.extendedBookings.length;
      const restored = await undoExtendRestaurantBookings(id, minutes, extended.extendedBookings);
      if (restored === null) return setError(t("admin.service.error.undo"));
      setOutcome(null);
      onExtended?.();
      onNotice({
        message:
          restored === total
            ? t("admin.tonight.done.undone")
            : t("admin.service.done.partlyUndone", { restored, total }),
      });
    });

  const extend = (minutes: number) =>
    run(`extend-${minutes}`, async () => {
      const result = await extendRestaurantBookings(id, minutes);
      if (!result.ok) return setError(t("admin.service.error.extend"));
      setOutcome(result);
      onExtended?.();
      const count = result.extendedBookings.length;
      onNotice(
        count === 0
          ? { message: t("admin.service.done.nothingToExtend", { name }) }
          : {
              message: t("admin.service.done.extended", { name, count, minutes }),
              undo: undoExtend(result, minutes),
            }
      );
    });

  const warnings = outcome
    ? [
        outcome.overruns.length > 0 &&
          t("admin.service.outcome.overruns", {
            tables: outcome.overruns
              .map((o) =>
                t("admin.service.outcome.table", {
                  table: o.tableName ?? t("admin.service.outcome.unnamedTable"),
                  time: fmtTimeInZone(o.nextBookingAt, timezone ?? "UTC"),
                })
              )
              .join(", "),
          }),
        outcome.skippedCount > 0 &&
          t("admin.service.outcome.skipped", { count: outcome.skippedCount }),
      ].filter((line): line is string => !!line)
    : [];

  const action = ({
    key,
    text,
    label,
    icon,
    tone = "neutral",
    disabled,
    onPress,
  }: ServiceAction) =>
    dense ? (
      <RowTextButton
        key={key}
        label={text}
        accessibilityLabel={label}
        icon={icon}
        color={tone === "success" ? successColor : colors.muted}
        disabled={busy || disabled}
        onPress={onPress}
        style={styles.denseButton}
      />
    ) : (
      <Button
        key={key}
        variant="secondary"
        tone={tone}
        size="md"
        icon={icon}
        accessibilityLabel={label}
        disabled={busy || disabled}
        loading={pending === key}
        onPress={onPress}
      >
        {text}
      </Button>
    );

  return (
    <View style={[styles.root, dense && styles.rootDense]} testID={`service-controls-${id}`}>
      <View style={styles.row}>
        {!inHeader && (
          <View style={styles.copy}>
            <ThemedText style={styles.name}>{heading}</ThemedText>
            <ThemedText style={[styles.sub, { color: colors.muted }]}>
              {activeCount === 0
                ? t("admin.service.noneInProgress")
                : t("admin.service.inProgress", { count: activeCount })}
            </ThemedText>
          </View>
        )}

        <View style={[styles.group, dense && styles.groupDense]}>
          <ThemedText
            testID="service-pause-status"
            style={[styles.caption, { color: pausedUntil ? colors.error : colors.muted }]}
          >
            {pausedUntil
              ? t("admin.service.pause.until", { time: fmtPauseEnd(pausedUntil, timezone) })
              : t(inHeader ? "admin.service.pause.short" : "admin.service.pause.title")}
          </ThemedText>
          <View style={styles.buttons}>
            {pausedUntil ? (
              <>
                {action({
                  key: "add-hour",
                  text: t("admin.service.pause.addHour"),
                  label: t("admin.service.pause.addHourLabel", { name }),
                  onPress: () => pause("add-hour", minutesUntil(pausedUntil) + PAUSE_STEP_MINUTES),
                })}
                {action({
                  key: "resume",
                  text: t("admin.service.pause.resume"),
                  label: t("admin.service.pause.resumeLabel", { name }),
                  icon: "play-circle-outline",
                  tone: "success",
                  onPress: resume,
                })}
              </>
            ) : (
              <>
                {action({
                  key: "hour",
                  text: t("admin.service.pause.hour"),
                  label: t("admin.service.pause.hourLabel", { name }),
                  icon: "pause-circle-outline",
                  onPress: () => pause("hour", PAUSE_STEP_MINUTES),
                })}
                {action({
                  key: "rest",
                  text: t("admin.service.pause.restOfToday"),
                  label: t("admin.service.pause.restOfTodayLabel", { name }),
                  icon: "moon-outline",
                  onPress: () => pause("rest", PAUSE_REST_OF_TODAY),
                })}
              </>
            )}
          </View>
        </View>

        <View style={[styles.group, dense && styles.groupDense]}>
          <ThemedText style={[styles.caption, { color: colors.muted }]}>
            {t(inHeader ? "admin.service.extend.short" : "admin.service.extend.title")}
          </ThemedText>
          <View style={styles.buttons}>
            {EXTEND_STEPS.map((step) =>
              action({
                key: `extend-${step.minutes}`,
                text: t(step.text),
                label: t(step.label, { name }),
                disabled: activeCount === 0,
                onPress: () => extend(step.minutes),
              })
            )}
          </View>
        </View>
      </View>

      {error && (
        <ThemedText
          role="alert"
          testID="service-error"
          style={[styles.sub, { color: colors.error }]}
        >
          {error}
        </ThemedText>
      )}
      {warnings.length > 0 && (
        <View
          role="status"
          testID="service-outcome"
          style={[styles.outcome, { borderColor: colors.warning }]}
        >
          <View style={styles.outcomeCopy}>
            {warnings.map((line) => (
              <ThemedText key={line} style={styles.sub}>
                {line}
              </ThemedText>
            ))}
          </View>
          <IconButton
            name="close"
            color={colors.muted}
            accessibilityLabel={t("admin.tonight.done.dismiss")}
            onPress={() => setOutcome(null)}
            testID="service-outcome-dismiss"
          />
        </View>
      )}
    </View>
  );
}
