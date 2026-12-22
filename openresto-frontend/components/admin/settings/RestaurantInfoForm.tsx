import { useState, type ReactNode } from "react";
import { useBrand } from "@/context/BrandContext";
import { PaymentPolicySection } from "./PaymentPolicySection";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useAutosave } from "@/hooks/use-autosave";
import {
  BookingRefFormat,
  DateExceptionDto,
  RestaurantDto,
  TurnTimeDto,
  updateRestaurant,
} from "@/api/restaurants";
import { hasCustomHours, parseOpenDays } from "@/utils/openingHours";
import { parseWalkInDays } from "@/utils/walkIn";
import { removeDateException, upsertDateException } from "@/utils/dateExceptions";
import { getRestaurantDate } from "@/utils/restaurantTime";
import { isOvernight } from "./sectionHelpers";
import { SaveStatus } from "./SaveStatus";
import { BasicInfoSection } from "./BasicInfoSection";
import { MenuSection } from "./MenuSection";
import { ContactSection } from "./ContactSection";
import { BookingSettingsSection } from "./BookingSettingsSection";
import { OnlineLimitsSection } from "./OnlineLimitsSection";
import { TableAssignmentSection } from "./TableAssignmentSection";
import { TimezoneSection } from "./TimezoneSection";
import { LOCATION_TABS, LOCATION_TAB_ICONS, type LocationTab } from "./locationTabs";
import { SettingsTabBar, SettingsTabPanel } from "./SettingsTabs";
import { OpeningHoursSection } from "./OpeningHoursSection";
import {
  lastBookingsWithinHours,
  periodsProblem,
  type DayHoursState,
} from "./servicePeriodHelpers";
import { WalkInPolicySection } from "./WalkInPolicySection";
import { DateExceptionsSection } from "./DateExceptionsSection";
import { LocationTagsSection } from "./LocationTagsSection";
import {
  type WeekHours,
  buildOpenHoursPayload,
  getRestaurantSaveBlocker,
  dayHoursOf,
  initialWeekHours,
  isServedMenuFile,
  limitText,
  optionalInt,
  restaurantResultToPatch,
  weekHoursFromPayload,
} from "./restaurantInfoHelpers";
import { styles } from "./RestaurantInfoForm.styles";

/**
 * A location's settings as four tabs over one autosaved form. Every panel stays mounted and the
 * inactive ones are hidden, so switching tabs drops neither a half-typed value nor a pending save.
 *
 * @see [LocationTabs.test.tsx](../../../tests/components/admin/settings/LocationTabs.test.tsx)
 * — pins that a draft survives a tab switch and that a paused save names the tab at fault.
 */
export function RestaurantInfoForm({
  restaurant,
  onSaved,
  tab,
  onSelectTab,
  imageCard,
  archiveCard,
  scheduleNotice,
  sectionsCard,
  /**
   * Drives the timezone warning only. Zero means there is nothing a timezone change could
   * reinterpret, so the warning stays out of the way on a location with no bookings yet.
   */
  upcomingBookingsCount = 0,
}: {
  restaurant: RestaurantDto;
  onSaved: (patch: Partial<RestaurantDto>) => void;
  upcomingBookingsCount?: number;
  tab: LocationTab;
  onSelectTab: (tab: LocationTab) => void;
  /** Cards that save themselves, placed by the tab they belong on. */
  imageCard?: ReactNode;
  archiveCard?: ReactNode;
  scheduleNotice?: ReactNode;
  sectionsCard?: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors, isDark, primaryColor } = useAppTheme();

  const mutedColor = colors.muted;
  const borderColor = colors.border;
  const surface2 = isDark ? "#252729" : "#f9fafb";

  const { paymentsEnabled } = useBrand();
  const [name, setName] = useState(restaurant.name);
  const [address, setAddress] = useState(restaurant.address ?? "");
  const [description, setDescription] = useState(restaurant.description ?? "");
  const [menuUrl, setMenuUrl] = useState(restaurant.menuUrl ?? "");
  const [phoneNumber, setPhoneNumber] = useState(restaurant.phoneNumber ?? "");
  const [emailAddress, setEmailAddress] = useState(restaurant.emailAddress ?? "");
  const [uniformHours, setUniformHours] = useState<DayHoursState>(() => dayHoursOf(restaurant, 1));
  const { open: openTime, close: closeTime } = uniformHours;
  const [customHours, setCustomHours] = useState(() => hasCustomHours(restaurant));
  const [weekHours, setWeekHours] = useState<WeekHours>(() => initialWeekHours(restaurant));
  const [openDays, setOpenDays] = useState<number[]>(parseOpenDays(restaurant.openDays));
  const [walkInOnly, setWalkInOnly] = useState(!!restaurant.walkInOnly);
  const [walkInDays, setWalkInDays] = useState<number[]>(() =>
    parseWalkInDays(restaurant.walkInDays)
  );
  const [timezone, setTimezone] = useState(restaurant.timezone ?? "UTC");
  const [defaultBookingDurationMinutes, setDefaultBookingDurationMinutes] = useState(
    restaurant.defaultBookingDurationMinutes ?? 60
  );
  const [turnTimes, setTurnTimes] = useState<TurnTimeDto[]>(restaurant.turnTimes ?? []);
  const [bookingSlotIntervalMinutes, setBookingSlotIntervalMinutes] = useState(
    restaurant.bookingSlotIntervalMinutes ?? 30
  );
  // Held as typed so a half-cleared field doesn't snap back; blank is "no cap".
  const [maxCoversText, setMaxCoversText] = useState(
    restaurant.maxCoversPerSlot == null ? "" : String(restaurant.maxCoversPerSlot)
  );
  const maxCoversPerSlot = maxCoversText.trim() === "" ? null : Number(maxCoversText.trim());
  const [maxTableOversizeSeats, setMaxTableOversizeSeats] = useState<number | null>(
    restaurant.maxTableOversizeSeats ?? null
  );
  const [guestsChooseTable, setGuestsChooseTable] = useState(
    restaurant.guestsChooseTable !== false
  );
  const [bookingRefFormat, setBookingRefFormat] = useState<BookingRefFormat>(
    restaurant.bookingRefFormat ?? "AlphaNumeric"
  );
  const [dateExceptions, setDateExceptions] = useState<DateExceptionDto[]>(
    restaurant.dateExceptions ?? []
  );
  // The four online booking limits are held as typed, like the cover cap: blank is "off".
  const [maxDaysAheadText, setMaxDaysAheadText] = useState(
    limitText(restaurant.maxBookingDaysAhead)
  );
  const [minNoticeText, setMinNoticeText] = useState(limitText(restaurant.minBookingNoticeMinutes));
  const [minPartyText, setMinPartyText] = useState(limitText(restaurant.minOnlinePartySize));
  const [maxPartyText, setMaxPartyText] = useState(limitText(restaurant.maxOnlinePartySize));
  const maxBookingDaysAhead = optionalInt(maxDaysAheadText);
  const minBookingNoticeMinutes = optionalInt(minNoticeText);
  const minOnlinePartySize = optionalInt(minPartyText);
  const maxOnlinePartySize = optionalInt(maxPartyText);
  const [tags, setTags] = useState<string[]>(restaurant.tags ?? []);
  const [tagInput, setTagInput] = useState("");

  const addTag = (raw: string) => {
    const trimmed = raw.trim().replace(/,+$/, "");
    if (trimmed && !tags.includes(trimmed)) {
      setTags((prev) => [...prev, trimmed]);
    }
    setTagInput("");
  };

  const removeTag = (tag: string) => {
    setTags((prev) => prev.filter((item) => item !== tag));
  };

  const toggleDay = (day: number) => {
    setOpenDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const toggleWalkInDay = (day: number) => {
    setWalkInDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const setDayHours = (day: number, patch: Partial<DayHoursState>) => {
    setWeekHours((prev) => ({ ...prev, [day]: { ...prev[day], ...patch } }));
  };

  const copyHoursToAllDays = (day: number) => {
    const source = weekHours[day];
    setWeekHours(() => {
      const next: WeekHours = {};
      for (let d = 1; d <= 7; d++) {
        next[d] = { ...source };
      }
      return next;
    });
  };

  const openHoursPayload = buildOpenHoursPayload(customHours, weekHours, uniformHours);
  const initialOpenHours = buildOpenHoursPayload(
    hasCustomHours(restaurant),
    initialWeekHours(restaurant),
    dayHoursOf(restaurant, 1)
  );
  const menuUrlIsServedFile = isServedMenuFile(restaurant.menuUrl);

  // Only one window shared by the whole week lives in openTime and closeTime; per-day hours and
  // periods are in openHours, and the restaurant-wide pair is left as it was.
  const plainHours = !customHours && !uniformHours.periods;

  // The payload as it would be sent right now, and what the server already holds. The autosave
  // hook compares the two, so a change anywhere in this form is a change to `values`.
  const values = {
    name: name.trim(),
    address: address.trim() || null,
    // Blank must go over the wire as "" — the backend's PATCH convention reads null as
    // "leave untouched", so sending null here made clearing an existing blurb a no-op.
    description: description.trim(),
    // Same "" clears / null leaves untouched convention as description, with one carve-out:
    // while a served file is the stored menu the text input isn't rendered and the local
    // menuUrl is deliberately blank (the upload flow clears it), so null keeps this save from
    // wiping the file. Otherwise blank must reach the server as "" to clear a pasted link.
    menuUrl: menuUrlIsServedFile ? null : menuUrl.trim(),
    phoneNumber: phoneNumber.trim(),
    emailAddress: emailAddress.trim(),
    openTime: plainHours ? openTime : undefined,
    closeTime: plainHours ? closeTime : undefined,
    openHours: openHoursPayload,
    openDays: openDays.join(","),
    walkInOnly,
    walkInDays: walkInDays.join(","),
    timezone,
    defaultBookingDurationMinutes,
    turnTimes,
    bookingSlotIntervalMinutes,
    maxTableOversizeSeats,
    maxCoversPerSlot,
    guestsChooseTable,
    bookingRefFormat,
    dateExceptions,
    maxBookingDaysAhead,
    minBookingNoticeMinutes,
    minOnlinePartySize,
    maxOnlinePartySize,
    tags: tags.join(","),
  };

  const saved = {
    name: restaurant.name,
    address: restaurant.address ?? null,
    description: restaurant.description ?? "",
    menuUrl: menuUrlIsServedFile ? null : (restaurant.menuUrl ?? ""),
    phoneNumber: restaurant.phoneNumber ?? "",
    emailAddress: restaurant.emailAddress ?? "",
    openTime: plainHours ? (restaurant.openTime ?? "09:00") : undefined,
    closeTime: plainHours ? (restaurant.closeTime ?? "22:00") : undefined,
    openHours: initialOpenHours,
    openDays: parseOpenDays(restaurant.openDays).join(","),
    walkInOnly: !!restaurant.walkInOnly,
    walkInDays: parseWalkInDays(restaurant.walkInDays).join(","),
    timezone: restaurant.timezone ?? "UTC",
    defaultBookingDurationMinutes: restaurant.defaultBookingDurationMinutes ?? 60,
    turnTimes: restaurant.turnTimes ?? [],
    bookingSlotIntervalMinutes: restaurant.bookingSlotIntervalMinutes ?? 30,
    maxTableOversizeSeats: restaurant.maxTableOversizeSeats ?? null,
    maxCoversPerSlot: restaurant.maxCoversPerSlot ?? null,
    guestsChooseTable: restaurant.guestsChooseTable !== false,
    bookingRefFormat: restaurant.bookingRefFormat ?? "AlphaNumeric",
    dateExceptions: restaurant.dateExceptions ?? [],
    maxBookingDaysAhead: restaurant.maxBookingDaysAhead ?? null,
    minBookingNoticeMinutes: restaurant.minBookingNoticeMinutes ?? null,
    minOnlinePartySize: restaurant.minOnlinePartySize ?? null,
    maxOnlinePartySize: restaurant.maxOnlinePartySize ?? null,
    tags: (restaurant.tags ?? []).join(","),
  };

  /**
   * A last booking time has to sit inside its day's window, which it stops doing when the hours
   * are narrowed around it. The picker only offers times inside the window, so this is what
   * catches a cutoff the hours have since moved past.
   */
  const hoursInUse = customHours ? openDays.map((d) => weekHours[d]) : [uniformHours];
  const lastBookingWithinHours = hoursInUse.every(lastBookingsWithinHours);
  // Closed days are sent too, so a problem on one would still be refused.
  const problemWithPeriods =
    (customHours ? Object.values(weekHours) : [uniformHours])
      .map((hours) => hours.periods && periodsProblem(hours.periods, t))
      .find(Boolean) ?? null;

  const blocker = getRestaurantSaveBlocker(
    {
      name,
      menuUrl,
      phoneNumber,
      emailAddress,
      turnTimes,
      lastBookingWithinHours,
      periodsProblem: problemWithPeriods,
      maxCoversPerSlot,
      maxBookingDaysAhead,
      minBookingNoticeMinutes,
      minOnlinePartySize,
      maxOnlinePartySize,
    },
    t
  );

  const { status, error, retry, undo } = useAutosave({
    values,
    saved,
    canSave: !blocker,
    save: async (payload) => {
      const result = await updateRestaurant(restaurant.id, payload);
      if (!result) return t("admin.settings.restaurantInfo.saveUnreachable");
      onSaved(restaurantResultToPatch(result));
      // The server drops dates already past, so what it kept is what the form should hold.
      setDateExceptions(result.dateExceptions ?? []);
      return null;
    },
    // The payload is derived from this form's state rather than mirroring it (days and tags are
    // joined into strings, hours into a 7-entry list), so putting one back means running that
    // derivation backwards. Anything the payload doesn't carry is left alone.
    onRestore: (previous) => {
      setName(previous.name);
      setAddress(previous.address ?? "");
      setDescription(previous.description);
      if (!menuUrlIsServedFile) setMenuUrl(previous.menuUrl ?? "");
      setPhoneNumber(previous.phoneNumber);
      setEmailAddress(previous.emailAddress);
      setOpenDays(previous.openDays ? previous.openDays.split(",").map(Number) : []);
      setWalkInOnly(previous.walkInOnly);
      setWalkInDays(previous.walkInDays ? previous.walkInDays.split(",").map(Number) : []);
      setTimezone(previous.timezone);
      setDefaultBookingDurationMinutes(previous.defaultBookingDurationMinutes);
      setTurnTimes(previous.turnTimes);
      setBookingSlotIntervalMinutes(previous.bookingSlotIntervalMinutes);
      setMaxTableOversizeSeats(previous.maxTableOversizeSeats);
      setMaxCoversText(previous.maxCoversPerSlot == null ? "" : String(previous.maxCoversPerSlot));
      setGuestsChooseTable(previous.guestsChooseTable);
      setBookingRefFormat(previous.bookingRefFormat);
      setDateExceptions(previous.dateExceptions);
      setMaxDaysAheadText(limitText(previous.maxBookingDaysAhead));
      setMinNoticeText(limitText(previous.minBookingNoticeMinutes));
      setMinPartyText(limitText(previous.minOnlinePartySize));
      setMaxPartyText(limitText(previous.maxOnlinePartySize));
      setTags(previous.tags ? previous.tags.split(",") : []);
      setWeekHours(weekHoursFromPayload(previous.openHours));
      const uniform = !hasCustomHours({ openHours: previous.openHours });
      setCustomHours(!uniform);
      if (uniform && previous.openHours[0]) {
        setUniformHours(weekHoursFromPayload(previous.openHours)[previous.openHours[0].day]);
      }
    },
  });

  const anyOvernight = customHours
    ? openDays.some((d) => isOvernight(weekHours[d].open, weekHours[d].close))
    : isOvernight(openTime, closeTime);

  const blockedReason =
    blocker && blocker.tab !== tab
      ? t("admin.locations.tabs.blockedElsewhere", {
          tab: t(`admin.locations.tabs.${blocker.tab}`),
          reason: blocker.reason,
        })
      : blocker?.reason;

  const panel = (id: LocationTab, cards: ReactNode) => (
    <SettingsTabPanel
      label={t(`admin.locations.tabs.${id}`)}
      active={tab === id}
      testID={`location-panel-${id}`}
    >
      {cards}
    </SettingsTabPanel>
  );

  return (
    <>
      <SettingsTabBar
        label={t("admin.locations.tabs.label")}
        tabs={LOCATION_TABS.map((id) => ({
          id,
          label: t(`admin.locations.tabs.${id}`),
          icon: LOCATION_TAB_ICONS[id],
        }))}
        active={tab}
        onSelect={onSelectTab}
        problemTab={blocker?.tab ?? null}
        testIDPrefix="location"
      />

      {panel(
        "details",
        <>
          <BasicInfoSection
            name={name}
            address={address}
            description={description}
            onChangeName={setName}
            onChangeAddress={setAddress}
            onChangeDescription={setDescription}
            cardBg={colors.card}
            borderColor={borderColor}
            primaryColor={primaryColor}
            mutedColor={mutedColor}
          />
          {imageCard}
          <MenuSection
            restaurantId={restaurant.id}
            menuUrl={menuUrl}
            menuUrlIsServedFile={menuUrlIsServedFile}
            onChangeMenuUrl={setMenuUrl}
            onSaved={onSaved}
            cardBg={colors.card}
            surface2={surface2}
            borderColor={borderColor}
            primaryColor={primaryColor}
            mutedColor={mutedColor}
          />
          <ContactSection
            phoneNumber={phoneNumber}
            emailAddress={emailAddress}
            onChangePhoneNumber={setPhoneNumber}
            onChangeEmailAddress={setEmailAddress}
            cardBg={colors.card}
            borderColor={borderColor}
            primaryColor={primaryColor}
            mutedColor={mutedColor}
          />
          <LocationTagsSection
            tags={tags}
            tagInput={tagInput}
            onSetTagInput={setTagInput}
            onAddTag={addTag}
            onRemoveTag={removeTag}
            borderColor={borderColor}
            mutedColor={mutedColor}
            primaryColor={primaryColor}
            cardBg={colors.card}
            surface2={surface2}
          />
          {archiveCard}
        </>
      )}

      {panel(
        "hours",
        <>
          {scheduleNotice}
          <OpeningHoursSection
            customHours={customHours}
            uniformHours={uniformHours}
            weekHours={weekHours}
            openDays={openDays}
            anyOvernight={anyOvernight}
            onSetCustomHours={setCustomHours}
            onSetUniformHours={(patch) => setUniformHours((prev) => ({ ...prev, ...patch }))}
            onSetDayHours={setDayHours}
            onCopyHoursToAllDays={copyHoursToAllDays}
            onToggleDay={toggleDay}
            borderColor={borderColor}
            mutedColor={mutedColor}
            primaryColor={primaryColor}
            cardBg={colors.card}
            textColor={colors.text}
            isDark={isDark}
          />
          <DateExceptionsSection
            dateExceptions={dateExceptions}
            today={getRestaurantDate(timezone)}
            hoursForDay={(day) =>
              customHours
                ? { open: weekHours[day].open, close: weekHours[day].close }
                : { open: openTime, close: closeTime }
            }
            onAdd={(entry) => setDateExceptions((prev) => upsertDateException(prev, entry))}
            onRemove={(date) => setDateExceptions((prev) => removeDateException(prev, date))}
            borderColor={borderColor}
            mutedColor={mutedColor}
            primaryColor={primaryColor}
            cardBg={colors.card}
            textColor={colors.text}
            isDark={isDark}
          />
          <TimezoneSection
            timezone={timezone}
            onChangeTimezone={setTimezone}
            upcomingBookingsCount={upcomingBookingsCount}
          />
        </>
      )}

      {panel(
        "bookings",
        <>
          <WalkInPolicySection
            walkInOnly={walkInOnly}
            walkInDays={walkInDays}
            openDays={openDays}
            onSetWalkInOnly={setWalkInOnly}
            onToggleWalkInDay={toggleWalkInDay}
            borderColor={borderColor}
            mutedColor={mutedColor}
            primaryColor={primaryColor}
            cardBg={colors.card}
            textColor={colors.text}
            isDark={isDark}
          />
          <BookingSettingsSection
            defaultBookingDurationMinutes={defaultBookingDurationMinutes}
            onChangeDuration={setDefaultBookingDurationMinutes}
            bookingSlotIntervalMinutes={bookingSlotIntervalMinutes}
            onChangeSlotInterval={setBookingSlotIntervalMinutes}
            turnTimes={turnTimes}
            onChangeTurnTimes={setTurnTimes}
            bookingRefFormat={bookingRefFormat}
            onChangeBookingRefFormat={setBookingRefFormat}
          />
          <OnlineLimitsSection
            maxDaysAheadText={maxDaysAheadText}
            onChangeMaxDaysAhead={setMaxDaysAheadText}
            minNoticeText={minNoticeText}
            onChangeMinNotice={setMinNoticeText}
            minPartyText={minPartyText}
            onChangeMinParty={setMinPartyText}
            maxPartyText={maxPartyText}
            onChangeMaxParty={setMaxPartyText}
            maxCoversText={maxCoversText}
            onChangeMaxCovers={setMaxCoversText}
            bookingSlotIntervalMinutes={bookingSlotIntervalMinutes}
          />
          {paymentsEnabled && (
            <PaymentPolicySection
              restaurant={restaurant}
              cardBg={colors.card}
              borderColor={borderColor}
              primaryColor={primaryColor}
              mutedColor={mutedColor}
            />
          )}
        </>
      )}

      {panel(
        "tables",
        <>
          {sectionsCard}
          <TableAssignmentSection
            guestsChooseTable={guestsChooseTable}
            onChangeGuestsChooseTable={setGuestsChooseTable}
            maxTableOversizeSeats={maxTableOversizeSeats}
            onChangeMaxTableOversizeSeats={setMaxTableOversizeSeats}
          />
        </>
      )}

      <View style={[styles.statusBar, { backgroundColor: colors.page }]}>
        <SaveStatus
          status={status}
          error={error}
          onRetry={retry}
          onUndo={undo}
          mutedColor={mutedColor}
          blockedReason={blockedReason}
          testID="location-save-status"
        />
      </View>
    </>
  );
}
