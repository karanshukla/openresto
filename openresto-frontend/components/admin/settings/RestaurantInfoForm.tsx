import { useState } from "react";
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
import {
  getLastBookingForDay,
  hasCustomHours,
  isWithinServiceWindow,
  parseOpenDays,
} from "@/utils/openingHours";
import { parseWalkInDays } from "@/utils/walkIn";
import { removeDateException, upsertDateException } from "@/utils/dateExceptions";
import { getRestaurantDate } from "@/utils/restaurantTime";
import { isOvernight } from "./sectionHelpers";
import { SaveStatus } from "./SaveStatus";
import { BasicInfoSection } from "./BasicInfoSection";
import { MenuSection } from "./MenuSection";
import { ContactSection } from "./ContactSection";
import { BookingSettingsSection } from "./BookingSettingsSection";
import { OpeningHoursSection, type DayHoursState } from "./OpeningHoursSection";
import { WalkInPolicySection } from "./WalkInPolicySection";
import { DateExceptionsSection } from "./DateExceptionsSection";
import { LocationTagsSection } from "./LocationTagsSection";
import {
  type WeekHours,
  buildOpenHoursPayload,
  getRestaurantBlockedReason,
  initialWeekHours,
  isServedMenuFile,
  limitText,
  optionalInt,
  restaurantResultToPatch,
  weekHoursFromPayload,
} from "./restaurantInfoHelpers";
import { styles } from "./RestaurantInfoForm.styles";

export function RestaurantInfoForm({
  restaurant,
  onSaved,
  /**
   * Drives the timezone warning only. Zero means there is nothing a timezone change could
   * reinterpret, so the warning stays out of the way on a location with no bookings yet.
   */
  upcomingBookingsCount = 0,
}: {
  restaurant: RestaurantDto;
  onSaved: (patch: Partial<RestaurantDto>) => void;
  upcomingBookingsCount?: number;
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
  const [openTime, setOpenTime] = useState(restaurant.openTime ?? "09:00");
  const [closeTime, setCloseTime] = useState(restaurant.closeTime ?? "22:00");
  const [lastBookingTime, setLastBookingTime] = useState<string | null>(() =>
    getLastBookingForDay(restaurant, 1)
  );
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

  const openHoursPayload = buildOpenHoursPayload(customHours, weekHours, {
    open: openTime,
    close: closeTime,
    lastBooking: lastBookingTime,
  });
  const initialOpenHours = buildOpenHoursPayload(
    hasCustomHours(restaurant),
    initialWeekHours(restaurant),
    {
      open: restaurant.openTime ?? "09:00",
      close: restaurant.closeTime ?? "22:00",
      lastBooking: getLastBookingForDay(restaurant, 1),
    }
  );
  const menuUrlIsServedFile = isServedMenuFile(restaurant.menuUrl);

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
    openTime: customHours ? undefined : openTime,
    closeTime: customHours ? undefined : closeTime,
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
    openTime: customHours ? undefined : (restaurant.openTime ?? "09:00"),
    closeTime: customHours ? undefined : (restaurant.closeTime ?? "22:00"),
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
  const lastBookingWithinHours = customHours
    ? openDays.every(
        (d) =>
          !weekHours[d].lastBooking ||
          isWithinServiceWindow(weekHours[d].open, weekHours[d].close, weekHours[d].lastBooking)
      )
    : !lastBookingTime || isWithinServiceWindow(openTime, closeTime, lastBookingTime);

  const blockedReason = getRestaurantBlockedReason(
    {
      name,
      menuUrl,
      phoneNumber,
      emailAddress,
      turnTimes,
      lastBookingWithinHours,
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
    canSave: !blockedReason,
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
        setOpenTime(previous.openHours[0].open);
        setCloseTime(previous.openHours[0].close);
        setLastBookingTime(previous.openHours[0].lastBooking ?? null);
      }
    },
  });

  const anyOvernight = customHours
    ? openDays.some((d) => isOvernight(weekHours[d].open, weekHours[d].close))
    : isOvernight(openTime, closeTime);

  return (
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

      <BookingSettingsSection
        timezone={timezone}
        onChangeTimezone={setTimezone}
        upcomingBookingsCount={upcomingBookingsCount}
        defaultBookingDurationMinutes={defaultBookingDurationMinutes}
        onChangeDuration={setDefaultBookingDurationMinutes}
        bookingSlotIntervalMinutes={bookingSlotIntervalMinutes}
        onChangeSlotInterval={setBookingSlotIntervalMinutes}
        turnTimes={turnTimes}
        onChangeTurnTimes={setTurnTimes}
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
        maxTableOversizeSeats={maxTableOversizeSeats}
        onChangeMaxTableOversizeSeats={setMaxTableOversizeSeats}
        guestsChooseTable={guestsChooseTable}
        onChangeGuestsChooseTable={setGuestsChooseTable}
        bookingRefFormat={bookingRefFormat}
        onChangeBookingRefFormat={setBookingRefFormat}
        cardBg={colors.card}
        borderColor={borderColor}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
        warningColor={colors.warning}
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

      <OpeningHoursSection
        customHours={customHours}
        openTime={openTime}
        closeTime={closeTime}
        lastBookingTime={lastBookingTime}
        weekHours={weekHours}
        openDays={openDays}
        anyOvernight={anyOvernight}
        onSetCustomHours={setCustomHours}
        onSetOpenTime={setOpenTime}
        onSetCloseTime={setCloseTime}
        onSetLastBookingTime={setLastBookingTime}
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
