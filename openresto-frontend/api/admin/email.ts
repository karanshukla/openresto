import { get, post, patch, del } from "../client";
import { apiErrorMessage } from "@/api/errors";
import i18n from "@/i18n";
import { runAdminMutation, type AdminMutationResult } from "./helpers";

export interface EmailFailureDto {
  id: number;
  bookingRef: string | null;
  recipientEmail: string;
  errorMessage: string;
  attemptedAt: string;
}

export async function getEmailFailures(): Promise<EmailFailureDto[]> {
  try {
    const res = await get("/admin/email-settings/failures");
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

/** The confirmation email as a guest would receive it, rendered server-side for the admin. */
export interface EmailPreviewDto {
  restaurantId: number | null;
  restaurantName: string;
  recipientEmail: string;
  subject: string;
  html: string;
}

/**
 * Renders the booking confirmation for a stand-in booking. The HTML comes from the same template
 * the send path uses, so the panel never has to keep a copy of the markup in step with it.
 */
export async function getEmailPreview(restaurantId?: number): Promise<EmailPreviewDto | null> {
  try {
    const query = restaurantId === undefined ? "" : `?restaurantId=${restaurantId}`;
    const res = await get(`/admin/email-settings/preview${query}`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("getEmailPreview error:", err);
    return null;
  }
}

export interface EmailSettingsDto {
  host: string;
  port: number;
  username: string;
  password: string;
  enableSsl: boolean;
  fromName?: string;
  fromEmail?: string;
  isConfigured: boolean;
  sendBookingConfirmations: boolean;
  /** Email each location's contact address when a booking is created or cancelled. */
  sendRestaurantBookingAlerts: boolean;
}

export async function getEmailSettings(): Promise<EmailSettingsDto> {
  try {
    const res = await get("/admin/email-settings");
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return {
      host: "",
      port: 587,
      username: "",
      password: "",
      enableSsl: true,
      isConfigured: false,
      sendBookingConfirmations: false,
      sendRestaurantBookingAlerts: false,
    };
  }
}

export interface EmailStatusDto {
  isConfigured: boolean;
  sendBookingConfirmations: boolean;
  sendRestaurantBookingAlerts: boolean;
  fromEmail: string | null;
}

export async function getEmailStatus(): Promise<EmailStatusDto> {
  try {
    const res = await get("/admin/email-settings/status");
    if (!res.ok) throw new Error();
    return await res.json();
  } catch {
    return {
      isConfigured: false,
      sendBookingConfirmations: false,
      sendRestaurantBookingAlerts: false,
      fromEmail: null,
    };
  }
}

export async function clearEmailSettings(): Promise<AdminMutationResult<{
  message: string;
}> | null> {
  try {
    const res = await del("/admin/email-settings");
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        message: apiErrorMessage(err, i18n.t("admin.settings.emailSettings.saveFailed")),
      };
    }
    return { ok: true, data: { message: i18n.t("admin.settings.emailSettings.clearedMessage") } };
  } catch {
    return null;
  }
}

export async function saveEmailSettings(
  data: Omit<EmailSettingsDto, "isConfigured">
): Promise<AdminMutationResult<{ message: string }> | null> {
  const result = await runAdminMutation<{ message: string }>(
    () => patch("/admin/email-settings", data),
    i18n.t("admin.settings.emailSettings.saveFailed")
  );
  if (!result?.ok) return result;
  return { ok: true, data: { message: i18n.t("admin.settings.emailSettings.savedMessage") } };
}

export async function testEmailConnection(): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await post("/admin/email-settings/test");
    if (!res.ok) {
      return {
        ok: false,
        message: apiErrorMessage(await res.json(), i18n.t("admin.settings.smtpTest.failFallback")),
      };
    }
    return { ok: true, message: i18n.t("admin.settings.smtpTest.connectionSuccessMessage") };
  } catch {
    return { ok: false, message: i18n.t("errors.network") };
  }
}
