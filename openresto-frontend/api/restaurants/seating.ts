import { get, post, put, del } from "../client";
import type { DeleteImpactDto, SectionDto, TableDto, TableGroupDto } from "./types";

export async function addSection(restaurantId: number, name: string): Promise<SectionDto | null> {
  try {
    const res = await post(`/restaurants/${restaurantId}/sections`, { name });
    if (!res.ok) throw new Error("Failed to add section");
    return await res.json();
  } catch (err) {
    console.error("addSection error:", err);
    return null;
  }
}

export async function updateSection(
  restaurantId: number,
  sectionId: number,
  name: string
): Promise<SectionDto | null> {
  try {
    const res = await put(`/restaurants/${restaurantId}/sections/${sectionId}`, { name });
    if (!res.ok) throw new Error("Failed to update section");
    return await res.json();
  } catch (err) {
    console.error("updateSection error:", err);
    return null;
  }
}

export async function deleteSection(restaurantId: number, sectionId: number): Promise<boolean> {
  try {
    const res = await del(`/restaurants/${restaurantId}/sections/${sectionId}`);
    return res.ok;
  } catch (err) {
    console.error("deleteSection error:", err);
    return false;
  }
}

export async function addTable(
  restaurantId: number,
  sectionId: number,
  data: { name?: string; seats: number; walkInOnly?: boolean }
): Promise<TableDto | null> {
  try {
    const res = await post(`/restaurants/${restaurantId}/sections/${sectionId}/tables`, data);
    if (!res.ok) throw new Error("Failed to add table");
    return await res.json();
  } catch (err) {
    console.error("addTable error:", err);
    return null;
  }
}

export async function updateTable(
  restaurantId: number,
  sectionId: number,
  tableId: number,
  data: { name?: string; seats: number; walkInOnly?: boolean }
): Promise<TableDto | null> {
  try {
    const res = await put(
      `/restaurants/${restaurantId}/sections/${sectionId}/tables/${tableId}`,
      data
    );
    if (!res.ok) throw new Error("Failed to update table");
    return await res.json();
  } catch (err) {
    console.error("updateTable error:", err);
    return null;
  }
}

export async function deleteTable(
  restaurantId: number,
  sectionId: number,
  tableId: number
): Promise<boolean> {
  try {
    const res = await del(`/restaurants/${restaurantId}/sections/${sectionId}/tables/${tableId}`);
    return res.ok;
  } catch (err) {
    console.error("deleteTable error:", err);
    return false;
  }
}

export async function createTableGroup(
  restaurantId: number,
  data: { name?: string | null; members: number[]; combinedSeats: number }
): Promise<TableGroupDto | null> {
  try {
    const res = await post(`/restaurants/${restaurantId}/groups`, data);
    if (!res.ok) throw new Error("Failed to create table group");
    return await res.json();
  } catch (err) {
    console.error("createTableGroup error:", err);
    return null;
  }
}

export async function updateTableGroup(
  restaurantId: number,
  groupId: number,
  data: { name?: string | null; members: number[]; combinedSeats: number }
): Promise<TableGroupDto | null> {
  try {
    const res = await put(`/restaurants/${restaurantId}/groups/${groupId}`, data);
    if (!res.ok) throw new Error("Failed to update table group");
    return await res.json();
  } catch (err) {
    console.error("updateTableGroup error:", err);
    return null;
  }
}

export async function deleteTableGroup(restaurantId: number, groupId: number): Promise<boolean> {
  try {
    const res = await del(`/restaurants/${restaurantId}/groups/${groupId}`);
    return res.ok;
  } catch (err) {
    console.error("deleteTableGroup error:", err);
    return false;
  }
}

/**
 * Non-cancelled future bookings that would lose their table reference if this table were deleted.
 * Returns null on any failure (network, 404, non-OK) so the two-step delete UI can degrade to
 * generic copy instead of blocking the destructive action — the count is best-effort friction, not
 * a gate (#270).
 */
export async function fetchTableDeleteImpact(
  restaurantId: number,
  sectionId: number,
  tableId: number
): Promise<DeleteImpactDto | null> {
  try {
    const res = await get(
      `/restaurants/${restaurantId}/sections/${sectionId}/tables/${tableId}/impact`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("fetchTableDeleteImpact error:", err);
    return null;
  }
}

/**
 * Non-cancelled future bookings that would lose their section reference if this section (and all its
 * tables) were deleted. Same best-effort/null-on-failure contract as {@link fetchTableDeleteImpact}.
 */
export async function fetchSectionDeleteImpact(
  restaurantId: number,
  sectionId: number
): Promise<DeleteImpactDto | null> {
  try {
    const res = await get(`/restaurants/${restaurantId}/sections/${sectionId}/impact`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("fetchSectionDeleteImpact error:", err);
    return null;
  }
}
