import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getEmailSettings,
  saveEmailSettings,
  clearEmailSettings,
  testEmailConnection,
  getEmailFailures,
  type EmailFailureDto,
  type EmailSettingsDto,
} from "@/api/admin";

export type EmailTestState = "idle" | "testing" | "ok" | "fail";

const DEFAULT_FORM = {
  host: "",
  port: "587",
  username: "",
  password: "",
  enableSsl: true,
  fromName: "",
  fromEmail: "",
  sendConfirmations: false,
  sendRestaurantAlerts: false,
};

type EmailFormState = typeof DEFAULT_FORM;

function toFormState(s: EmailSettingsDto): EmailFormState {
  return {
    host: s.host,
    port: String(s.port),
    username: s.username,
    password: s.password,
    enableSsl: s.enableSsl,
    fromName: s.fromName ?? "",
    fromEmail: s.fromEmail ?? "",
    sendConfirmations: s.sendBookingConfirmations ?? false,
    sendRestaurantAlerts: s.sendRestaurantBookingAlerts ?? false,
  };
}

/**
 * The SMTP settings form's state, lifted out of the card so the delivery-status panel beside it
 * can share it. Both halves read the same values and the same test result: `handleTest` saves the
 * form before testing, so the panel is always reporting on what is in the fields, not on whatever
 * was last persisted.
 *
 * One payload, one save — `sendBookingConfirmations` and `sendRestaurantBookingAlerts` travel
 * with the SMTP credentials because the API stores them as a single record, so both toggles stay
 * in the card that owns that save.
 */
export function useEmailSettings() {
  const { t } = useTranslation();
  const [form, setForm] = useState<EmailFormState>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [testState, setTestState] = useState<EmailTestState>("idle");
  const [testMsg, setTestMsg] = useState("");
  const [saveMsg, setSaveMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [isConfigured, setIsConfigured] = useState(false);
  const [activeProviderId, setActiveProviderId] = useState<string | null>(null);
  const [failures, setFailures] = useState<EmailFailureDto[]>([]);

  const updateForm = (patch: Partial<EmailFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    getEmailSettings().then((s) => {
      setForm(toFormState(s));
      setIsConfigured(s.isConfigured);
      if (!s.isConfigured) {
        setActiveProviderId("disabled");
      } else {
        setActiveProviderId(matchProviderId(s.host, s.port));
      }
    });
    getEmailFailures().then(setFailures);
  }, []);

  const updateHost = (next: string) => {
    updateForm({ host: next });
    setActiveProviderId(matchProviderId(next, form.port));
  };

  const updatePort = (next: string) => {
    updateForm({ port: next });
    setActiveProviderId(matchProviderId(form.host, next));
  };

  const selectProvider = (p: EmailProvider) => {
    setActiveProviderId(p.id);
    setSaveMsg(null);
    if (p.id === "disabled") return;
    updateForm({
      host: resolveHostForProvider(p, form.host),
      port: String(p.port),
      enableSsl: true,
    });
  };

  const buildPayload = () => ({
    host: form.host,
    port: parseInt(form.port, 10) || 587,
    username: form.username,
    password: form.password,
    enableSsl: form.enableSsl,
    fromName: form.fromName || undefined,
    fromEmail: form.fromEmail || undefined,
    sendBookingConfirmations: form.sendConfirmations,
    sendRestaurantBookingAlerts: form.sendRestaurantAlerts,
  });

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    if (activeProviderId === "disabled") {
      const result = await clearEmailSettings();
      setSaving(false);
      if (result?.ok) {
        setForm(DEFAULT_FORM);
        setIsConfigured(false);
        setTestState("idle");
        setTestMsg("");
        setSaveMsg({ text: result.data.message, ok: true });
      } else {
        setSaveMsg({
          text: result?.message ?? t("admin.settings.emailSettings.saveFailed"),
          ok: false,
        });
      }
      return;
    }
    const result = await saveEmailSettings(buildPayload());
    setSaving(false);
    if (result?.ok) {
      setSaveMsg({ text: result.data.message, ok: true });
      setIsConfigured(true);
    } else {
      setSaveMsg({
        text: result?.message ?? t("admin.settings.emailSettings.saveFailed"),
        ok: false,
      });
    }
  };

  const handleTest = async () => {
    setTestState("testing");
    setTestMsg("");
    const saved = await saveEmailSettings(buildPayload());
    if (saved && !saved.ok) {
      setTestState("fail");
      setTestMsg(saved.message);
      return;
    }
    setIsConfigured(true);
    const result = await testEmailConnection();
    setTestState(result.ok ? "ok" : "fail");
    setTestMsg(result.message);
  };

  // The hint shares the slot the save outcome uses, so toggling back off has to clear it:
  // otherwise "Save to apply" sits there after the change it referred to has been undone.
  const noteSaveToApply = (next: boolean) =>
    setSaveMsg(next ? { text: t("admin.settings.emailSettings.saveToApply"), ok: false } : null);

  const toggleConfirmations = (next: boolean) => {
    updateForm({ sendConfirmations: next });
    noteSaveToApply(next);
  };

  const toggleRestaurantAlerts = (next: boolean) => {
    updateForm({ sendRestaurantAlerts: next });
    noteSaveToApply(next);
  };

  return {
    ...form,
    setHost: updateHost,
    setPort: updatePort,
    setUsername: (username: string) => updateForm({ username }),
    setPassword: (password: string) => updateForm({ password }),
    setEnableSsl: (enableSsl: boolean) => updateForm({ enableSsl }),
    setFromName: (fromName: string) => updateForm({ fromName }),
    setFromEmail: (fromEmail: string) => updateForm({ fromEmail }),
    saving,
    testState,
    testMsg,
    saveMsg,
    isConfigured,
    activeProviderId,
    isDisabled: activeProviderId === "disabled",
    failures,
    selectProvider,
    handleSave,
    handleTest,
    toggleConfirmations,
    toggleRestaurantAlerts,
    /** Confirmations can only be enabled once the connection has actually been proven. */
    confirmDisabled: !isConfigured && testState !== "ok",
  };
}

export type EmailSettingsState = ReturnType<typeof useEmailSettings>;

export interface EmailProvider {
  id: "disabled" | "gmail" | "outlook" | "custom";
  name: string;
  host: string;
  port: number;
  icon: "ban-outline" | "mail-outline" | "mail-open-outline" | "cog-outline";
}

/**
 * @see [EmailSettingsCard.test.tsx](../tests/components/admin/settings/EmailSettingsCard.test.tsx)
 * — pins that switching to Custom SMTP clears a preset host while keeping a custom one.
 */
function resolveHostForProvider(provider: EmailProvider, currentHost: string): string {
  if (provider.host) return provider.host;
  const isPresetHost = EMAIL_PROVIDERS.some((p) => p.host && p.host === currentHost);
  return isPresetHost ? "" : currentHost;
}

function matchProviderId(host: string, port: string | number): EmailProvider["id"] {
  const numericPort = typeof port === "number" ? port : parseInt(port, 10);
  const matched = EMAIL_PROVIDERS.find((p) => p.host && p.host === host && p.port === numericPort);
  return matched ? matched.id : "custom";
}

export const EMAIL_PROVIDERS: EmailProvider[] = [
  {
    id: "disabled",
    name: "Disabled",
    host: "",
    port: 587,
    icon: "ban-outline",
  },
  {
    id: "gmail",
    name: "Gmail",
    host: "smtp.gmail.com",
    port: 587,
    icon: "mail-outline",
  },
  {
    id: "outlook",
    name: "Outlook 365",
    host: "smtp.office365.com",
    port: 587,
    icon: "mail-open-outline",
  },
  {
    id: "custom",
    name: "Custom SMTP",
    host: "",
    port: 587,
    icon: "cog-outline",
  },
];
