import { del, get, patch, post } from "./client";
import { apiErrorMessage } from "@/api/errors";
import type { ApiKeyScope } from "@/api/apiKeys";

export const PLUGIN_TRANSPORTS = ["pull", "webhook"] as const;
export type PluginTransport = (typeof PLUGIN_TRANSPORTS)[number];

export const PLUGIN_EVENTS = [
  "booking.created",
  "booking.updated",
  "booking.cancelled",
  "booking.restored",
  "booking.status_changed",
  "waitlist.joined",
  "waitlist.notified",
  "waitlist.seated",
  "waitlist.left",
] as const;

export type PluginEventType = (typeof PLUGIN_EVENTS)[number];

export interface PluginDeliveryCountsDto {
  pending: number;
  problems: number;
}

export interface PluginConfigFieldDto {
  key: string;
  label: string;
  type: "string" | "boolean" | "select" | "number";
  required: boolean;
  defaultValue?: unknown;
  placeholder?: string | null;
  helpText?: string | null;
  pattern?: string | null;
  options?: string[] | null;
}

export interface PluginManifestDto {
  schemaVersion: number;
  id: string;
  name: string;
  version: string;
  description?: string | null;
  author?: string | null;
  homepageUrl?: string | null;
  transport: PluginTransport;
  events: string[];
  scopes: ApiKeyScope[];
  configSchema: PluginConfigFieldDto[];
  setupSteps: string[];
}

export interface PluginCatalogItemDto {
  manifest: PluginManifestDto;
  builtIn: boolean;
  category: string;
  installedCount: number;
}

export interface ValidatePluginManifestResponse {
  valid: boolean;
  manifest: PluginManifestDto | null;
  errors: string[];
  warnings: string[];
  includesGuestPii: boolean;
}

export interface ImportPluginManifestInput {
  catalogId?: string;
  manifestJson?: string;
  name?: string;
  slug?: string;
  restaurantId?: number | null;
  events?: string[];
  includeGuestPii?: boolean;
  webhookUrl?: string;
  config?: Record<string, unknown>;
}

export interface PluginDto {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  transport: PluginTransport;
  restaurantId: number | null;
  restaurantName: string | null;
  events: string[];
  scopes: ApiKeyScope[];
  apiKeyPrefix: string | null;
  webhookUrl: string | null;
  hasWebhookSecret: boolean;
  config: Record<string, unknown> | null;
  manifestId?: string | null;
  manifestVersion?: string | null;
  manifest?: PluginManifestDto | null;
  enabled: boolean;
  consecutiveFailures: number;
  autoPausedAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  counts: PluginDeliveryCountsDto;
}

export interface PluginCredentialsDto {
  plugin: PluginDto;
  apiKey: string;
  webhookSecret: string | null;
}

export interface InstallPluginInput {
  name: string;
  slug?: string;
  description?: string;
  transport: PluginTransport;
  restaurantId?: number | null;
  events: string[];
  scopes?: ApiKeyScope[];
  webhookUrl?: string;
  config?: Record<string, unknown>;
}

export interface UpdatePluginInput {
  name?: string;
  description?: string;
  restaurantId?: number | null;
  clearRestaurantScope?: boolean;
  events?: string[];
  webhookUrl?: string;
  config?: Record<string, unknown>;
  clearConfig?: boolean;
}

export interface PluginDeliveryDto {
  deliveryRef: string;
  eventType: string;
  targetType: string | null;
  targetId: string | null;
  targetRef: string | null;
  restaurantId: number | null;
  status: "queued" | "leased" | "sent" | "uncertain" | "failed";
  attempts: number;
  reason: string | null;
  replayOfDeliveryRef: string | null;
  createdAt: string;
  completedAt: string | null;
  canReplay: boolean;
}

export interface PluginDeliveryPageDto {
  items: PluginDeliveryDto[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export type PluginResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function errorMessage(res: Response): Promise<string> {
  const body = await res.json().catch(() => ({}));
  return apiErrorMessage(body, "Request failed.");
}

export async function adminListPlugins(restaurantId?: number): Promise<PluginDto[] | null> {
  try {
    const query = restaurantId != null ? `?restaurantId=${restaurantId}` : "";
    const res = await get(`/admin/plugins${query}`);
    if (!res.ok) return null;
    return (await res.json()) as PluginDto[];
  } catch {
    return null;
  }
}

export async function adminListPluginCatalog(): Promise<PluginCatalogItemDto[] | null> {
  try {
    const res = await get("/admin/plugins/catalog");
    if (!res.ok) return null;
    return (await res.json()) as PluginCatalogItemDto[];
  } catch {
    return null;
  }
}

export async function adminValidatePluginManifest(
  manifestJson: string
): Promise<PluginResult<ValidatePluginManifestResponse>> {
  try {
    const res = await post("/admin/plugins/manifest/validate", { manifestJson });
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as ValidatePluginManifestResponse };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminImportPluginManifest(
  input: ImportPluginManifestInput
): Promise<PluginResult<PluginCredentialsDto>> {
  try {
    const res = await post("/admin/plugins/import", input);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginCredentialsDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminExportPluginManifest(
  id: number
): Promise<PluginResult<PluginManifestDto>> {
  try {
    const res = await get(`/admin/plugins/${id}/manifest`);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginManifestDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminInstallPlugin(
  input: InstallPluginInput
): Promise<PluginResult<PluginCredentialsDto>> {
  try {
    const res = await post("/admin/plugins", input);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginCredentialsDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminUpdatePlugin(
  id: number,
  input: UpdatePluginInput
): Promise<PluginResult<PluginDto>> {
  try {
    const res = await patch(`/admin/plugins/${id}`, input);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminSetPluginEnabled(
  id: number,
  enabled: boolean
): Promise<PluginResult<PluginDto>> {
  try {
    const res = await post(`/admin/plugins/${id}/enabled`, { enabled });
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminRotatePluginCredentials(
  id: number
): Promise<PluginResult<PluginCredentialsDto>> {
  try {
    const res = await post(`/admin/plugins/${id}/rotate-credentials`);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginCredentialsDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminSendPluginTest(id: number): Promise<PluginResult<PluginDeliveryDto>> {
  try {
    const res = await post(`/admin/plugins/${id}/test`);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginDeliveryDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminListPluginDeliveries(
  id: number,
  opts: { problemsOnly?: boolean; page?: number; pageSize?: number } = {}
): Promise<PluginDeliveryPageDto | null> {
  try {
    const params = new URLSearchParams();
    if (opts.problemsOnly) params.set("problemsOnly", "true");
    if (opts.page != null) params.set("page", String(opts.page));
    if (opts.pageSize != null) params.set("pageSize", String(opts.pageSize));
    const qs = params.toString();
    const res = await get(`/admin/plugins/${id}/deliveries${qs ? `?${qs}` : ""}`);
    if (!res.ok) return null;
    return (await res.json()) as PluginDeliveryPageDto;
  } catch {
    return null;
  }
}

export async function adminReplayPluginDelivery(
  id: number,
  deliveryRef: string
): Promise<PluginResult<PluginDeliveryDto>> {
  try {
    const res = await post(
      `/admin/plugins/${id}/deliveries/${encodeURIComponent(deliveryRef)}/replay`
    );
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: (await res.json()) as PluginDeliveryDto };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminUninstallPlugin(id: number): Promise<PluginResult<null>> {
  try {
    const res = await del(`/admin/plugins/${id}`);
    if (!res.ok) return { ok: false, message: await errorMessage(res) };
    return { ok: true, data: null };
  } catch {
    return { ok: false, message: "Network error." };
  }
}
