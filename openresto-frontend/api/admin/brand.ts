import { patch } from "../client";
import { deleteMediaFile, uploadMediaFile } from "../media";
import { runAdminMutation, type AdminMutationResult } from "./helpers";

export interface BrandSettingsDto {
  appName?: string;
  primaryColor?: string;
  accentColor?: string;
  faviconIcon?: string;
  websiteUrl?: string;
  phoneNumber?: string;
  emailAddress?: string;
  copyrightText?: string;
  subtitle?: string;
  highlightsHeading?: string;
  highlightsSubheading?: string;
  headerImageFit?: string;
  /** `""` clears; `undefined` leaves the stored value alone (the same contract as every field above). */
  privacyPolicyUrl?: string;
  /** `major.minor.patch`, or `""` to lift the floor. */
  minimumAppVersion?: string;
  /** Whether public table bookings require a solved Cap proof-of-work challenge. */
  bookingCaptchaEnabled?: boolean;
}

/**
 * Result-typed rather than a bare `{ message }`: success and failure both come back as a
 * message, and callers used to tell them apart by looking for "fail" in the text — which
 * quietly reported every validation error ("Subtitle cannot exceed 160 characters.") as a
 * successful save. Null still means the request never landed.
 */
export function saveBrandSettings(
  data: BrandSettingsDto
): Promise<AdminMutationResult<{ message: string }> | null> {
  return runAdminMutation(() => patch("/brand", data), "Failed to save.");
}

export function uploadHeroImage(file: File): Promise<string | null> {
  return uploadMediaFile("/media/hero", file);
}

export function deleteHeroImage(): Promise<boolean> {
  return deleteMediaFile("/media/hero");
}
