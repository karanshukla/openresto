import { apiErrorMessage } from "@/api/errors";

/**
 * Result of a create/update admin mutation. Success carries the saved DTO; failure carries the
 * server's message (or a generic fallback). Network failures (no response) return `null`, which
 * callers treat as "couldn't reach the server" — the same convention as `saveBrandSettings`.
 * The error body shape mirrors the backend `MessageResponse { message }` (never RFC 7807).
 */
export type AdminMutationResult<T> = { ok: true; data: T } | { ok: false; message: string };

export async function runAdminMutation<T>(
  request: () => Promise<Response>,
  fallbackError: string,
  logLabel?: string
): Promise<AdminMutationResult<T> | null> {
  try {
    const res = await request();
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, message: apiErrorMessage(err, fallbackError) };
    }
    return { ok: true, data: await res.json() };
  } catch (err) {
    if (logLabel) console.error(`${logLabel} error:`, err);
    return null;
  }
}
