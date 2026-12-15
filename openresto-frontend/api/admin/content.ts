import { get, post, put, del } from "../client";
import { runAdminMutation, type AdminMutationResult } from "./helpers";

export interface AdminHighlightDto {
  id: number;
  title: string;
  body: string;
  iconKey: string;
  sortOrder: number;
  link?: string | null;
}

export interface CreateHighlightRequest {
  title: string;
  body: string;
  iconKey: string;
  sortOrder: number;
  link?: string | null;
}

export interface UpdateHighlightRequest {
  title: string;
  body: string;
  iconKey: string;
  sortOrder: number;
  link?: string | null;
}

export async function adminGetHighlights(): Promise<AdminHighlightDto[]> {
  try {
    const res = await get("/highlights");
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error("adminGetHighlights error:", err);
    return [];
  }
}

export function adminCreateHighlight(
  req: CreateHighlightRequest
): Promise<AdminMutationResult<AdminHighlightDto> | null> {
  return runAdminMutation(
    () => post("/highlights", req),
    "Failed to create highlight.",
    "adminCreateHighlight"
  );
}

export function adminUpdateHighlight(
  id: number,
  req: UpdateHighlightRequest
): Promise<AdminMutationResult<AdminHighlightDto> | null> {
  return runAdminMutation(
    () => put(`/highlights/${id}`, req),
    "Failed to update highlight.",
    "adminUpdateHighlight"
  );
}

export async function adminDeleteHighlight(id: number): Promise<boolean> {
  try {
    const res = await del(`/highlights/${id}`);
    return res.ok;
  } catch (err) {
    console.error("adminDeleteHighlight error:", err);
    return false;
  }
}

export interface AdminSocialLinkDto {
  id: number;
  label: string;
  url: string;
  iconKey: string;
  sortOrder: number;
}

export interface CreateSocialLinkRequest {
  label: string;
  url: string;
  iconKey: string;
  sortOrder: number;
}

export interface UpdateSocialLinkRequest {
  label: string;
  url: string;
  iconKey: string;
  sortOrder: number;
}

export async function adminGetSocialLinks(): Promise<AdminSocialLinkDto[]> {
  try {
    const res = await get("/social-links");
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error("adminGetSocialLinks error:", err);
    return [];
  }
}

export function adminCreateSocialLink(
  req: CreateSocialLinkRequest
): Promise<AdminMutationResult<AdminSocialLinkDto> | null> {
  return runAdminMutation(
    () => post("/social-links", req),
    "Failed to create social link.",
    "adminCreateSocialLink"
  );
}

export function adminUpdateSocialLink(
  id: number,
  req: UpdateSocialLinkRequest
): Promise<AdminMutationResult<AdminSocialLinkDto> | null> {
  return runAdminMutation(
    () => put(`/social-links/${id}`, req),
    "Failed to update social link.",
    "adminUpdateSocialLink"
  );
}

export async function adminDeleteSocialLink(id: number): Promise<boolean> {
  try {
    const res = await del(`/social-links/${id}`);
    return res.ok;
  } catch (err) {
    console.error("adminDeleteSocialLink error:", err);
    return false;
  }
}
