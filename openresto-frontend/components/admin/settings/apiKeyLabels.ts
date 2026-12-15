import type { TFunction } from "i18next";
import {
  SCOPE_RESOURCES,
  type ApiKeyScope,
  type ScopeAccess,
  type ScopeResource,
} from "@/api/apiKeys";

/**
 * What one resource is granted. Not two independent booleans: a write grant already satisfies a
 * read requirement server-side, so "read and write" is not a fourth state, it is `write` spelled
 * twice — a scope pair that does nothing. Modelling the choice as one level per resource is what
 * stops the form from offering it.
 * @see [ApiKeysCard.test.tsx](../../../tests/components/admin/settings/ApiKeysCard.test.tsx) —
 * pins that picking Write sends the write pair alone, and that moving Read to Write replaces the
 * grant rather than accumulating both.
 */
export type ScopeLevel = "none" | "read" | "write";
export type ScopeState = Record<ScopeResource, ScopeLevel>;

export const SCOPE_LEVELS: readonly ScopeLevel[] = ["none", "read", "write"];
export const READ_ONLY_SCOPE_LEVELS: readonly ScopeLevel[] = ["none", "read"];

export const EXPIRY_PRESETS = ["none", "30d", "90d", "1y"] as const;
export type ExpiryPreset = (typeof EXPIRY_PRESETS)[number];

const EXPIRY_DAYS: Record<Exclude<ExpiryPreset, "none">, number> = {
  "30d": 30,
  "90d": 90,
  "1y": 365,
};

export function emptyScopeState(): ScopeState {
  return Object.fromEntries(SCOPE_RESOURCES.map((resource) => [resource, "none"])) as ScopeState;
}

export function scopesFromState(state: ScopeState): ApiKeyScope[] {
  return SCOPE_RESOURCES.flatMap((resource) => {
    const level = state[resource];
    return level === "none" ? [] : [{ resource, access: level }];
  });
}

export function expiryIsoFor(preset: ExpiryPreset): string | undefined {
  if (preset === "none") return undefined;
  return new Date(Date.now() + EXPIRY_DAYS[preset] * 24 * 60 * 60 * 1000).toISOString();
}

export function scopeLabel(t: TFunction, access: ScopeAccess): string {
  return t(
    access === "read"
      ? "admin.settings.apiKeys.scopeReadLabel"
      : "admin.settings.apiKeys.scopeWriteLabel"
  );
}

// A switch rather than a template-literal key: `t()`'s typed overload only accepts a key
// literal it can resolve against en.json, so a dynamic `scopeResource.${resource}` path
// would need the untyped (key, defaultValue) escape hatch `errors.ts` uses for a truly
// unbounded set of keys. This set is small and fixed, so a literal per case keeps the
// typo-catching intact instead.
export function resourceLabel(t: TFunction, resource: ScopeResource): string {
  switch (resource) {
    case "bookings":
      return t("admin.settings.apiKeys.scopeResource.bookings");
    case "locations":
      return t("admin.settings.apiKeys.scopeResource.locations");
    case "tables":
      return t("admin.settings.apiKeys.scopeResource.tables");
    case "brand":
      return t("admin.settings.apiKeys.scopeResource.brand");
    case "users":
      return t("admin.settings.apiKeys.scopeResource.users");
    case "audit":
      return t("admin.settings.apiKeys.scopeResource.audit");
    case "guests":
      return t("admin.settings.apiKeys.scopeResource.guests");
    case "email":
      return t("admin.settings.apiKeys.scopeResource.email");
  }
}

export function scopeLevelLabel(t: TFunction, level: ScopeLevel): string {
  switch (level) {
    case "none":
      return t("admin.settings.apiKeys.scopeLevel.none");
    case "read":
      return t("admin.settings.apiKeys.scopeReadLabel");
    case "write":
      return t("admin.settings.apiKeys.scopeWriteLabel");
  }
}

// Same literal-per-case reason as resourceLabel above. What each grant actually reaches is
// not guessable from the noun — "Guests" in particular decides whether customer names and
// emails come back at all, rather than naming a resource of its own.
export function resourceDescription(t: TFunction, resource: ScopeResource): string {
  switch (resource) {
    case "bookings":
      return t("admin.settings.apiKeys.scopeDescription.bookings");
    case "locations":
      return t("admin.settings.apiKeys.scopeDescription.locations");
    case "tables":
      return t("admin.settings.apiKeys.scopeDescription.tables");
    case "brand":
      return t("admin.settings.apiKeys.scopeDescription.brand");
    case "users":
      return t("admin.settings.apiKeys.scopeDescription.users");
    case "audit":
      return t("admin.settings.apiKeys.scopeDescription.audit");
    case "guests":
      return t("admin.settings.apiKeys.scopeDescription.guests");
    case "email":
      return t("admin.settings.apiKeys.scopeDescription.email");
  }
}

export function expiryPresetLabel(t: TFunction, preset: ExpiryPreset): string {
  switch (preset) {
    case "none":
      return t("admin.settings.apiKeys.expiryPreset.none");
    case "30d":
      return t("admin.settings.apiKeys.expiryPreset.thirtyDays");
    case "90d":
      return t("admin.settings.apiKeys.expiryPreset.ninetyDays");
    case "1y":
      return t("admin.settings.apiKeys.expiryPreset.oneYear");
  }
}
