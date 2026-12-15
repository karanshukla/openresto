import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { fetchRestaurants, type RestaurantDto } from "@/api/restaurants";
import { suggestNextBooking } from "@/components/booking/bookingSuggestions";
import type { MealWindow } from "@/components/restaurant/LocationsFilterBar";
import { getRestaurantDate } from "@/utils/restaurantTime";
import { scrollIntoView } from "@/utils/scrollIntoView";
import {
  forgetWaitlistTicket,
  readWaitlistTickets,
  rememberWaitlistTicket,
} from "@/utils/waitlistTickets";

/**
 * What the panel is open on: a location plus the time tapped, or that location's walk-in
 * waitlist, which has no time.
 */
export interface DrawerTarget {
  restaurant: RestaurantDto;
  time: string;
  waitlist?: boolean;
}

export function useLocationsScreenState({
  highlightId,
  initialTime,
  initialSeats,
  initialWaitlist = false,
  scrollRef,
}: {
  highlightId?: number;
  initialTime?: string;
  initialSeats?: number;
  initialWaitlist?: boolean;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
}) {
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /**
   * Bumped by a pull-to-refresh and folded into every card's key, so the cards remount and ask
   * for availability again. The list alone reloading would leave each card on the slots it
   * fetched at mount, which is the half of the page a diner pulls down to update.
   *
   * @see [LocationsScreen.test.tsx](../../tests/components/restaurant/LocationsScreen.test.tsx)
   * — pins that a refresh remounts the cards and keeps the list on screen meanwhile.
   */
  const [generation, setGeneration] = useState(0);
  const [seats, setSeats] = useState(initialSeats ?? 2);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [meal, setMeal] = useState<MealWindow>("All");
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);
  const [waitlistTickets, setWaitlistTickets] = useState(readWaitlistTickets);
  const [availability, setAvailability] = useState<Record<number, number | null>>({});

  const itemRefs = useRef<Record<number, ViewInstance | null>>({});
  const didDeepLink = useRef(false);
  const didCheckAutoOpen = useRef(false);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadRestaurants = useCallback(() => {
    setLoading(true);
    setLoadFailed(false);
    fetchRestaurants()
      .then((data) => {
        setRestaurants(data);
        setLoading(false);
      })
      .catch(() => {
        setLoadFailed(true);
        setLoading(false);
      });
  }, []);

  useEffect(loadRestaurants, [loadRestaurants]);

  // A pull keeps the list on screen while it reloads: swapping in the spinner would drop the
  // diner back to a blank page for a gesture that means "same page, newer numbers".
  const refresh = useCallback(() => {
    setRefreshing(true);
    fetchRestaurants()
      .then((data) => {
        setRestaurants(data);
        setGeneration((g) => g + 1);
      })
      .catch(() => {})
      .finally(() => setRefreshing(false));
  }, []);

  // Every location under one brand shares a clock for the purposes of this page;
  // the first location's timezone is what "today" means in the filter bar.
  const today = useMemo(() => getRestaurantDate(restaurants[0]?.timezone ?? "UTC"), [restaurants]);
  // A single restaurant defaults to its next schedulable booking date, while
  // multiple restaurants retain the shared today filter. Respect guest changes.
  const nextSingleDate =
    restaurants.length === 1
      ? suggestNextBooking(restaurants[0], restaurants[0].timezone || "UTC")?.date
      : undefined;
  const date = dateOverride ?? nextSingleDate ?? today;

  // On the first successful load, a single-location brand can skip the location
  // selection step. Do not steal explicit deep links or open a drawer after a
  // refresh, and leave the list usable when there is no schedulable booking.
  useEffect(() => {
    if (loading || loadFailed || didCheckAutoOpen.current) return;
    didCheckAutoOpen.current = true;
    if (highlightId || initialWaitlist || restaurants.length !== 1) return;
    const restaurant = restaurants[0];
    const next = suggestNextBooking(restaurant, restaurant.timezone || "UTC");
    if (!next) return;
    setDateOverride(next.date);
    setDrawer({ restaurant, time: initialTime ?? next.time });
  }, [loading, loadFailed, restaurants, highlightId, initialWaitlist, initialTime]);

  const registerRef = useCallback((id: number, ref: ViewInstance | null) => {
    itemRefs.current[id] = ref;
  }, []);

  useEffect(
    () => () => {
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
    },
    []
  );

  const scrollToItem = useCallback(
    (id: number, delay: number) => {
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
      // let the accordion's expand tween settle before measuring
      scrollTimer.current = setTimeout(() => {
        scrollIntoView({ current: itemRefs.current[id] ?? null }, scrollRef, { block: "start" });
      }, delay);
    },
    [scrollRef]
  );

  const handleExpand = useCallback(
    (id: number) => {
      scrollToItem(id, 150);
    },
    [scrollToItem]
  );

  const handleAvailability = useCallback((id: number, count: number | null) => {
    setAvailability((prev) => (prev[id] === count ? prev : { ...prev, [id]: count }));
  }, []);

  const handleBook = useCallback((restaurant: RestaurantDto, time: string) => {
    setDrawer({ restaurant, time });
  }, []);

  // Switching location keeps the time the diner was looking at; the form re-asks for
  // availability and moves to the nearest bookable slot when the new location can't take it.
  const handleDrawerRestaurantChange = useCallback((restaurant: RestaurantDto) => {
    setDrawer((current) => (current ? { ...current, restaurant } : current));
  }, []);

  const closeDrawer = useCallback(() => setDrawer(null), []);

  const handleJoinWaitlist = useCallback((restaurant: RestaurantDto) => {
    setDrawer({ restaurant, time: "", waitlist: true });
  }, []);

  const recordWaitlistTicket = useCallback((restaurantId: number, entryRef: string) => {
    setWaitlistTickets(rememberWaitlistTicket(restaurantId, entryRef));
  }, []);

  const clearWaitlistTicket = useCallback((entryRef: string) => {
    setWaitlistTickets(forgetWaitlistTicket(entryRef));
  }, []);

  // Deep link: scroll the highlighted location into view, and when the link carried a
  // time, open its booking drawer straight away — that link's intent is to book.
  useEffect(() => {
    if (loading || didDeepLink.current || !highlightId) return;
    const target = restaurants.find((r) => r.id === highlightId);
    if (!target) return;
    didDeepLink.current = true;
    scrollToItem(highlightId, 220);
    if (initialWaitlist) setDrawer({ restaurant: target, time: "", waitlist: true });
    else if (initialTime) setDrawer({ restaurant: target, time: initialTime });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, restaurants, highlightId, initialTime, initialWaitlist]);

  return {
    restaurants,
    loading,
    loadFailed,
    refreshing,
    generation,
    seats,
    setSeats,
    date,
    setDateOverride,
    today,
    meal,
    setMeal,
    drawer,
    waitlistTickets,
    availability,
    loadRestaurants,
    refresh,
    registerRef,
    handleExpand,
    handleAvailability,
    handleBook,
    handleDrawerRestaurantChange,
    closeDrawer,
    handleJoinWaitlist,
    recordWaitlistTicket,
    clearWaitlistTicket,
  };
}
