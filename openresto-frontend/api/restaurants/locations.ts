import { get, post, put } from "../client";
import type {
  RestaurantDto,
  ScheduleConflictDto,
  SocialLinkDto,
  UpdateRestaurantRequest,
} from "./types";

export async function createRestaurant(name: string): Promise<RestaurantDto | null> {
  try {
    const res = await post("/restaurants", {
      name,
      openTime: "09:00",
      closeTime: "22:00",
      openDays: "1,2,3,4,5,6,7",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (!res.ok) throw new Error("Failed to create restaurant");
    return await res.json();
  } catch (err) {
    console.error("createRestaurant error:", err);
    return null;
  }
}

export async function fetchRestaurants(): Promise<RestaurantDto[]> {
  try {
    const res = await get("/restaurants");
    if (!res.ok) throw new Error("Failed to fetch restaurants");
    return await res.json();
  } catch (err) {
    console.error("fetchRestaurants error:", err);
    return [];
  }
}

export async function fetchRestaurantById(id: number): Promise<RestaurantDto | null> {
  try {
    const res = await get(`/restaurants/${id}`);
    if (!res.ok) throw new Error("Failed to fetch restaurant");
    return await res.json();
  } catch (err) {
    console.error("fetchRestaurantById error:", err);
    return null;
  }
}

export async function fetchSocialLinks(): Promise<SocialLinkDto[]> {
  try {
    const res = await get("/social-links");
    if (!res.ok) throw new Error("Failed to fetch social links");
    return await res.json();
  } catch (err) {
    console.error("fetchSocialLinks error:", err);
    return [];
  }
}

export async function updateRestaurant(
  id: number,
  data: UpdateRestaurantRequest
): Promise<RestaurantDto | null> {
  try {
    const res = await put(`/restaurants/${id}`, data);
    if (!res.ok) throw new Error("Failed to update restaurant");
    return await res.json();
  } catch (err) {
    console.error("updateRestaurant error:", err);
    return null;
  }
}

/**
 * Upcoming bookings the location's current opening hours, open days or walk-in policy would no
 * longer accept. Null (not an empty list) when the read failed, so the caller can tell "nothing
 * stranded" from "could not check" and stay silent for the latter rather than claiming all-clear.
 */
export async function fetchScheduleConflicts(
  restaurantId: number
): Promise<ScheduleConflictDto[] | null> {
  try {
    const res = await get(`/restaurants/${restaurantId}/schedule-conflicts`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("fetchScheduleConflicts error:", err);
    return null;
  }
}
