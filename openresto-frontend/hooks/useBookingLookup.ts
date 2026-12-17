import { useCallback, useEffect, useState } from "react";
import { getBookingByRef, getBookingById, cancelBookingByRef, BookingDto } from "@/api/bookings";
import { fetchRestaurantById, RestaurantDto } from "@/api/restaurants";
import { useErrorHandler } from "@/hooks/useErrorHandler";

export type BookingLookupStatus = "idle" | "loading" | "found" | "notFound" | "error";

export type LookupOutcome =
  { status: "found"; booking: BookingDto } | { status: "notFound" | "error" };

/** How often, and for how long, a booking waiting on its payment is re-read for Stripe's webhook. */
export const PAYMENT_POLL_INTERVAL_MS = 3000;
export const PAYMENT_POLL_ATTEMPTS = 20;

interface LookupOptions {
  /**
   * Legacy /booking-confirmation/<id> links predate booking references entirely. When the
   * ref+email lookup 404s (or there's no email to gate it with at all — those old links never
   * carried one), this numeric id is tried as a fallback. Admin-only server-side, so it only
   * ever resolves for links minted before references existed.
   */
  legacyId?: number;
}

/**
 * Booking + restaurant state, and the cancel flow, shared by every door into the lookup
 * screen — the plain form, a `?ref=&email=` deep link, a recent-booking tap, and
 * /booking-confirmation/[bookingRef] — since they all resolve to the same result panel.
 */
export function useBookingLookup() {
  const [booking, setBooking] = useState<BookingDto | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantDto | null>(null);
  const [status, setStatus] = useState<BookingLookupStatus>("idle");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { errorMessage, showError, clearError } = useErrorHandler();

  const lookup = useCallback(async (ref: string, email: string, opts?: LookupOptions) => {
    setStatus("loading");
    setRestaurant(null);
    try {
      let result: BookingDto | null = null;
      if (email) {
        result = await getBookingByRef(ref, email);
      }
      if (!result && opts?.legacyId !== undefined) {
        result = await getBookingById(opts.legacyId);
      }
      if (!result) {
        setBooking(null);
        setStatus("notFound");
        return { status: "notFound" } satisfies LookupOutcome;
      }
      setBooking(result);
      setStatus("found");
      // The booking is already in hand, so the location lookup gets its own catch: it only
      // supplies the address, map and calendar detail, and letting it throw here would drop a
      // booking we successfully fetched onto the "couldn't reach the booking system" screen.
      if (result.restaurantId) {
        try {
          setRestaurant(await fetchRestaurantById(result.restaurantId));
        } catch {
          setRestaurant(null);
        }
      }
      return { status: "found", booking: result } satisfies LookupOutcome;
    } catch {
      setBooking(null);
      setStatus("error");
      return { status: "error" } satisfies LookupOutcome;
    }
  }, []);

  /**
   * A guest back from Stripe Checkout usually arrives before the webhook that confirms the
   * booking, so a booking still waiting on its payment is re-read quietly until it isn't.
   *
   * @see [useBookingLookup.test.ts](../tests/hooks/useBookingLookup.test.ts) — pins that a pending
   * booking is re-read until confirmed, and that a confirmed one is not.
   */
  const awaitingPayment =
    !!booking?.bookingRef && !booking.isCancelled && booking.payment?.state === "Pending";
  useEffect(() => {
    if (!awaitingPayment || !booking?.bookingRef) return;
    const ref = booking.bookingRef;
    const email = booking.customerEmail ?? "";
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (attempts > PAYMENT_POLL_ATTEMPTS) {
        clearInterval(timer);
        return;
      }
      getBookingByRef(ref, email)
        .then((fresh) => {
          if (fresh && fresh.payment?.state !== "Pending") setBooking(fresh);
        })
        .catch(() => {});
    }, PAYMENT_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [awaitingPayment, booking?.bookingRef, booking?.customerEmail]);

  const reset = useCallback(() => {
    setStatus("idle");
    setBooking(null);
    setRestaurant(null);
  }, []);

  const cancelBooking = useCallback(async () => {
    if (!booking?.bookingRef) return;
    setCancelling(true);
    try {
      await cancelBookingByRef(booking.bookingRef, booking.customerEmail ?? "");
      setBooking((prev) => (prev ? { ...prev, isCancelled: true } : prev));
      // Cancelling may have released or refunded a card hold or deposit; show what it did.
      if (booking.payment) {
        getBookingByRef(booking.bookingRef, booking.customerEmail ?? "")
          .then((fresh) => fresh && setBooking(fresh))
          .catch(() => {});
      }
      setShowCancelConfirm(false);
    } catch (err) {
      showError(err);
    } finally {
      setCancelling(false);
    }
  }, [booking, showError]);

  return {
    booking,
    restaurant,
    status,
    lookup,
    reset,
    showCancelConfirm,
    setShowCancelConfirm,
    cancelling,
    cancelBooking,
    errorMessage,
    clearError,
  };
}
