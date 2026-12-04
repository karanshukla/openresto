import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Switch, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { RowTextButton } from "@/components/common/RowTextButton";
import ConfirmModal from "@/components/common/ConfirmModal";
import { ModalCard } from "@/components/common/ModalCard";
import Select, { type SelectOption } from "@/components/common/Select";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import { fmtDate } from "@/utils/formatters";
import { fetchRestaurants, type RestaurantDto } from "@/api/restaurants";
import type { ApiKeyScope } from "@/api/apiKeys";
import {
  PLUGIN_EVENTS,
  PLUGIN_TRANSPORTS,
  adminExportPluginManifest,
  adminInstallPlugin,
  adminListPluginCatalog,
  adminListPluginDeliveries,
  adminListPlugins,
  adminReplayPluginDelivery,
  adminRotatePluginCredentials,
  adminSendPluginTest,
  adminSetPluginEnabled,
  adminUninstallPlugin,
  type PluginCatalogItemDto,
  type PluginCredentialsDto,
  type PluginDeliveryDto,
  type PluginDto,
  type PluginTransport,
} from "@/api/plugins";
import { PluginCredentialsModal } from "./PluginCredentialsModal";
import { PluginImportModal } from "./PluginImportModal";
import { PluginConfigModal } from "./PluginConfigModal";
import { copyToClipboard } from "./clipboard";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

const ALL_LOCATIONS = "__all__";
const ONLINE_THRESHOLD_MS = 90_000;

interface InstallDraft {
  name: string;
  description: string;
  transport: PluginTransport;
  restaurantId: string;
  webhookUrl: string;
  events: string[];
  includeGuestPii: boolean;
}

const emptyDraft = (): InstallDraft => ({
  name: "",
  description: "",
  transport: "pull",
  restaurantId: ALL_LOCATIONS,
  webhookUrl: "",
  events: ["booking.created", "booking.updated", "booking.cancelled"],
  includeGuestPii: false,
});

export function PluginsCard({
  borderColor,
  mutedColor,
  cardBg,
}: {
  borderColor: string;
  mutedColor: string;
  cardBg: string;
}) {
  const { t } = useTranslation();
  const { isDark, primaryColor } = useAppTheme();
  const surface2 = isDark ? "#252729" : "#f9fafb";

  const [plugins, setPlugins] = useState<PluginDto[]>([]);
  const [catalog, setCatalog] = useState<PluginCatalogItemDto[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = usePersistedState("settings:plugins:expanded", true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importCatalogItem, setImportCatalogItem] = useState<PluginCatalogItemDto | null>(null);
  const [configTarget, setConfigTarget] = useState<PluginDto | null>(null);
  const [exportedManifest, setExportedManifest] = useState<{ name: string; json: string } | null>(
    null
  );
  const [copiedExport, setCopiedExport] = useState(false);
  const [draft, setDraft] = useState<InstallDraft>(emptyDraft());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [credentials, setCredentials] = useState<PluginCredentialsDto | null>(null);
  const [uninstallTarget, setUninstallTarget] = useState<PluginDto | null>(null);
  const [rotateTarget, setRotateTarget] = useState<PluginDto | null>(null);
  const [replayTarget, setReplayTarget] = useState<{
    plugin: PluginDto;
    deliveryRef: string;
  } | null>(null);
  const [deliveriesPlugin, setDeliveriesPlugin] = useState<PluginDto | null>(null);
  const [deliveries, setDeliveries] = useState<PluginDeliveryDto[]>([]);
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);

  const reload = async () => {
    const [list, cat] = await Promise.all([adminListPlugins(), adminListPluginCatalog()]);
    if (list) setPlugins(list);
    else setMsg({ text: t("admin.settings.plugins.loadFailed"), ok: false });
    if (cat) setCatalog(cat);
  };

  useEffect(() => {
    Promise.all([adminListPlugins(), adminListPluginCatalog(), fetchRestaurants()]).then(
      ([list, cat, locs]) => {
        if (list) setPlugins(list);
        else setMsg({ text: t("admin.settings.plugins.loadFailed"), ok: false });
        if (cat) setCatalog(cat);
        setRestaurants(locs);
        setLoading(false);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDeliveries = async (plugin: PluginDto, onlyProblems: boolean) => {
    setDeliveriesLoading(true);
    const page = await adminListPluginDeliveries(plugin.id, {
      problemsOnly: onlyProblems,
      page: 1,
      pageSize: 25,
    });
    setDeliveriesLoading(false);
    if (page) setDeliveries(page.items);
  };

  const openDeliveries = (plugin: PluginDto) => {
    setDeliveriesPlugin(plugin);
    setProblemsOnly(false);
    setDeliveries([]);
    void loadDeliveries(plugin, false);
  };

  const handleExportManifest = async (plugin: PluginDto) => {
    setBusy(true);
    const res = await adminExportPluginManifest(plugin.id);
    setBusy(false);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setCopiedExport(false);
    setExportedManifest({
      name: plugin.name,
      json: JSON.stringify(res.data, null, 2),
    });
  };

  const toggleEvent = (eventType: string) => {
    setDraft((prev) => {
      const exists = prev.events.includes(eventType);
      return {
        ...prev,
        events: exists ? prev.events.filter((e) => e !== eventType) : [...prev.events, eventType],
      };
    });
  };

  const handleInstall = async () => {
    const name = draft.name.trim();
    if (!name) {
      setMsg({ text: t("admin.settings.plugins.nameRequired"), ok: false });
      return;
    }
    if (draft.events.length === 0) {
      setMsg({ text: t("admin.settings.plugins.eventsRequired"), ok: false });
      return;
    }
    if (draft.transport === "webhook" && !draft.webhookUrl.trim()) {
      setMsg({ text: t("admin.settings.plugins.webhookUrlRequired"), ok: false });
      return;
    }

    const scopes: ApiKeyScope[] = [{ resource: "bookings", access: "read" }];
    if (draft.includeGuestPii) {
      scopes.push({ resource: "guests", access: "read" });
    }

    setBusy(true);
    const res = await adminInstallPlugin({
      name,
      description: draft.description.trim() || undefined,
      transport: draft.transport,
      restaurantId: draft.restaurantId === ALL_LOCATIONS ? null : Number(draft.restaurantId),
      events: draft.events,
      scopes,
      webhookUrl: draft.transport === "webhook" ? draft.webhookUrl.trim() : undefined,
    });
    setBusy(false);

    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }

    setPlugins((prev) => [res.data.plugin, ...prev]);
    setCredentials(res.data);
    setShowAddForm(false);
    setDraft(emptyDraft());
    setMsg({
      text: t("admin.settings.plugins.installedMessage", { name: res.data.plugin.name }),
      ok: true,
    });
  };

  const handleToggleEnabled = async (plugin: PluginDto, enabled: boolean) => {
    setBusy(true);
    const res = await adminSetPluginEnabled(plugin.id, enabled);
    setBusy(false);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setPlugins((prev) => prev.map((p) => (p.id === plugin.id ? res.data : p)));
  };

  const handleTest = async (plugin: PluginDto) => {
    setBusy(true);
    const res = await adminSendPluginTest(plugin.id);
    setBusy(false);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setMsg({ text: t("admin.settings.plugins.testQueued", { name: plugin.name }), ok: true });
    await reload();
  };

  const handleRotate = async () => {
    if (!rotateTarget) return;
    setBusy(true);
    const res = await adminRotatePluginCredentials(rotateTarget.id);
    setBusy(false);
    setRotateTarget(null);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setPlugins((prev) => prev.map((p) => (p.id === res.data.plugin.id ? res.data.plugin : p)));
    setCredentials(res.data);
  };

  const handleUninstall = async () => {
    if (!uninstallTarget) return;
    const target = uninstallTarget;
    setBusy(true);
    const res = await adminUninstallPlugin(target.id);
    setBusy(false);
    setUninstallTarget(null);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setPlugins((prev) => prev.filter((p) => p.id !== target.id));
    setMsg({
      text: t("admin.settings.plugins.uninstalledMessage", { name: target.name }),
      ok: true,
    });
  };

  const handleReplay = async (plugin: PluginDto, deliveryRef: string) => {
    setBusy(true);
    const res = await adminReplayPluginDelivery(plugin.id, deliveryRef);
    setBusy(false);
    if (!res.ok) {
      setMsg({ text: res.message, ok: false });
      return;
    }
    setMsg({ text: t("admin.settings.plugins.replayQueued"), ok: true });
    await loadDeliveries(plugin, problemsOnly);
    await reload();
  };

  const locationOptions: SelectOption[] = [
    { label: t("admin.settings.plugins.allLocations"), value: ALL_LOCATIONS },
    ...restaurants.map((r) => ({ label: r.name, value: String(r.id) })),
  ];

  const isOnline = (plugin: PluginDto) =>
    plugin.lastSeenAt != null &&
    Date.now() - new Date(plugin.lastSeenAt).getTime() < ONLINE_THRESHOLD_MS;

  return (
    <View
      style={[settingsStyles.secCard, { borderColor, backgroundColor: cardBg }]}
      testID="plugins-card"
    >
      <AccordionCardHeader
        icon="extension-puzzle-outline"
        title={t("admin.settings.plugins.title")}
        subtitle={t("admin.settings.plugins.subtitle")}
        expanded={expanded}
        onToggle={() => setExpanded((e) => !e)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor, gap: 12 }]}>
          {loading ? (
            <ActivityIndicator color={primaryColor} />
          ) : (
            <>
              {msg && (
                <ThemedText
                  style={{
                    fontSize: 13,
                    color: msg.ok ? theme.colors.success : theme.colors.error,
                  }}
                >
                  {msg.text}
                </ThemedText>
              )}

              {catalog.length > 0 && (
                <View style={{ gap: 8 }} testID="plugin-catalog-section">
                  <ThemedText style={settingsStyles.fieldLabel}>
                    {t("admin.settings.plugins.catalogTitle")}
                  </ThemedText>
                  <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                    {t("admin.settings.plugins.catalogSubtitle")}
                  </ThemedText>
                  <View style={styles.list}>
                    {catalog.map((item) => (
                      <View
                        key={item.manifest.id}
                        style={[
                          settingsStyles.tile,
                          styles.pluginTile,
                          { borderColor, backgroundColor: surface2 },
                        ]}
                        testID={`catalog-plugin-${item.manifest.id}`}
                      >
                        <View style={settingsStyles.tileCopy}>
                          <View style={styles.headerRow}>
                            <ThemedText style={settingsStyles.tileTitle}>
                              {item.manifest.name}
                            </ThemedText>
                            <View style={[styles.badge, { backgroundColor: `${primaryColor}1A` }]}>
                              <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                                {t("admin.settings.plugins.builtInBadge")}
                              </ThemedText>
                            </View>
                            <View style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
                              <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                                {item.manifest.transport === "pull"
                                  ? t("admin.settings.plugins.transportPull")
                                  : t("admin.settings.plugins.transportWebhook")}
                              </ThemedText>
                            </View>
                            {item.installedCount > 0 && (
                              <View
                                style={[
                                  styles.badge,
                                  { backgroundColor: `${theme.colors.success}1A` },
                                ]}
                              >
                                <ThemedText
                                  style={[styles.badgeText, { color: theme.colors.success }]}
                                >
                                  {t("admin.settings.plugins.installedCountBadge", {
                                    count: item.installedCount,
                                  })}
                                </ThemedText>
                              </View>
                            )}
                          </View>
                          {item.manifest.description && (
                            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                              {item.manifest.description}
                            </ThemedText>
                          )}
                          <View style={styles.actions}>
                            <Button
                              variant="primary"
                              size="sm"
                              onPress={() => {
                                setImportCatalogItem(item);
                                setImportModalOpen(true);
                              }}
                              testID={`catalog-install-${item.manifest.id}`}
                            >
                              {t("admin.settings.plugins.catalogInstallButton")}
                            </Button>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.plugins.installedTitle")}
              </ThemedText>

              {plugins.length === 0 ? (
                <ThemedText style={{ color: mutedColor, fontSize: 13 }}>
                  {t("admin.settings.plugins.empty")}
                </ThemedText>
              ) : (
                <View style={styles.list}>
                  {plugins.map((plugin) => {
                    const online = isOnline(plugin);
                    const configEntries = plugin.config ? Object.entries(plugin.config) : [];
                    return (
                      <View
                        key={plugin.id}
                        style={[
                          settingsStyles.tile,
                          styles.pluginTile,
                          { borderColor, backgroundColor: surface2 },
                          !plugin.enabled && styles.disabledRow,
                        ]}
                      >
                        <View style={settingsStyles.tileCopy}>
                          <View style={styles.headerRow}>
                            <ThemedText style={settingsStyles.tileTitle}>{plugin.name}</ThemedText>
                            <View style={[styles.badge, { backgroundColor: `${primaryColor}1A` }]}>
                              <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                                {plugin.transport === "pull"
                                  ? t("admin.settings.plugins.transportPull")
                                  : t("admin.settings.plugins.transportWebhook")}
                              </ThemedText>
                            </View>
                            {plugin.manifestId && (
                              <View style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
                                <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                                  {plugin.manifestId}
                                  {plugin.manifestVersion ? ` v${plugin.manifestVersion}` : ""}
                                </ThemedText>
                              </View>
                            )}
                            {plugin.autoPausedAt && (
                              <View
                                style={[
                                  styles.badge,
                                  { backgroundColor: `${theme.colors.error}1A` },
                                ]}
                              >
                                <ThemedText
                                  style={[styles.badgeText, { color: theme.colors.error }]}
                                >
                                  {t("admin.settings.plugins.autoPausedBadge")}
                                </ThemedText>
                              </View>
                            )}
                            {plugin.transport === "pull" && (
                              <View
                                style={[
                                  styles.badge,
                                  {
                                    backgroundColor: online
                                      ? `${theme.colors.success}1A`
                                      : `${mutedColor}22`,
                                  },
                                ]}
                              >
                                <ThemedText
                                  style={[
                                    styles.badgeText,
                                    { color: online ? theme.colors.success : mutedColor },
                                  ]}
                                >
                                  {online
                                    ? t("admin.settings.plugins.statusOnline")
                                    : t("admin.settings.plugins.statusOffline")}
                                </ThemedText>
                              </View>
                            )}
                          </View>

                          {plugin.description && (
                            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                              {plugin.description}
                            </ThemedText>
                          )}

                          <View style={styles.metaRow}>
                            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                              {plugin.restaurantName ?? t("admin.settings.plugins.allLocations")}
                            </ThemedText>
                            {plugin.apiKeyPrefix && (
                              <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                                {plugin.apiKeyPrefix}…
                              </ThemedText>
                            )}
                            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                              {t("admin.settings.plugins.deliveryCounts", {
                                pending: plugin.counts.pending,
                                problems: plugin.counts.problems,
                              })}
                            </ThemedText>
                            {plugin.lastSeenAt && (
                              <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                                {t("admin.settings.plugins.lastSeen", {
                                  date: fmtDate(new Date(plugin.lastSeenAt)),
                                })}
                              </ThemedText>
                            )}
                          </View>

                          {configEntries.length > 0 && (
                            <View style={styles.chipRow}>
                              {configEntries.map(([k, v]) => (
                                <View
                                  key={k}
                                  style={[styles.badge, { backgroundColor: `${primaryColor}12` }]}
                                >
                                  <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                                    {k}: {String(v)}
                                  </ThemedText>
                                </View>
                              ))}
                            </View>
                          )}

                          <View style={styles.chipRow}>
                            {plugin.events.map((ev) => (
                              <View
                                key={ev}
                                style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}
                              >
                                <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                                  {ev}
                                </ThemedText>
                              </View>
                            ))}
                          </View>

                          <View style={styles.actions}>
                            <Switch
                              value={plugin.enabled}
                              disabled={busy}
                              onValueChange={(next) => void handleToggleEnabled(plugin, next)}
                              accessibilityLabel={t("admin.settings.plugins.toggleEnabledLabel", {
                                name: plugin.name,
                              })}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.configureButton")}
                              color={primaryColor}
                              onPress={() => setConfigTarget(plugin)}
                              disabled={busy}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.testButton")}
                              color={primaryColor}
                              onPress={() => void handleTest(plugin)}
                              disabled={busy}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.deliveriesButton")}
                              color={primaryColor}
                              onPress={() => openDeliveries(plugin)}
                              disabled={busy}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.exportManifestButton")}
                              color={mutedColor}
                              onPress={() => void handleExportManifest(plugin)}
                              disabled={busy}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.rotateButton")}
                              color={mutedColor}
                              onPress={() => setRotateTarget(plugin)}
                              disabled={busy}
                            />
                            <RowTextButton
                              label={t("admin.settings.plugins.uninstallButton")}
                              color={theme.colors.error}
                              onPress={() => setUninstallTarget(plugin)}
                              disabled={busy}
                            />
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {!showAddForm ? (
                <ButtonRow align="start">
                  <Button variant="primary" size="md" onPress={() => setShowAddForm(true)}>
                    {t("admin.settings.plugins.addButton")}
                  </Button>
                  <Button
                    variant="secondary"
                    tone="neutral"
                    size="md"
                    onPress={() => {
                      setImportCatalogItem(null);
                      setImportModalOpen(true);
                    }}
                    testID="import-plugin-manifest-btn"
                  >
                    {t("admin.settings.plugins.importManifestButton")}
                  </Button>
                </ButtonRow>
              ) : (
                <View
                  style={[
                    settingsStyles.tile,
                    { borderColor, backgroundColor: surface2, flexDirection: "column", gap: 12 },
                  ]}
                >
                  <View style={settingsStyles.field}>
                    <ThemedText style={settingsStyles.fieldLabel}>
                      {t("admin.settings.plugins.nameLabel")}
                    </ThemedText>
                    <Input
                      value={draft.name}
                      onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
                      placeholder={t("admin.settings.plugins.namePlaceholder")}
                    />
                  </View>

                  <View style={settingsStyles.field}>
                    <ThemedText style={settingsStyles.fieldLabel}>
                      {t("admin.settings.plugins.descriptionLabel")}
                    </ThemedText>
                    <Input
                      value={draft.description}
                      onChangeText={(description) => setDraft((d) => ({ ...d, description }))}
                      placeholder={t("admin.settings.plugins.descriptionPlaceholder")}
                    />
                  </View>

                  <View>
                    <ThemedText style={settingsStyles.fieldLabel}>
                      {t("admin.settings.plugins.transportLabel")}
                    </ThemedText>
                    <View style={styles.chipRow}>
                      {PLUGIN_TRANSPORTS.map((mode) => {
                        const selected = draft.transport === mode;
                        return (
                          <Pressable
                            key={mode}
                            onPress={() => setDraft((d) => ({ ...d, transport: mode }))}
                            style={[
                              styles.toggleChip,
                              {
                                borderColor: selected ? primaryColor : borderColor,
                                backgroundColor: selected ? `${primaryColor}1A` : "transparent",
                              },
                            ]}
                          >
                            <ThemedText
                              style={[
                                styles.toggleChipText,
                                { color: selected ? primaryColor : mutedColor },
                              ]}
                            >
                              {mode === "pull"
                                ? t("admin.settings.plugins.transportPull")
                                : t("admin.settings.plugins.transportWebhook")}
                            </ThemedText>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  {draft.transport === "webhook" && (
                    <View style={settingsStyles.field}>
                      <ThemedText style={settingsStyles.fieldLabel}>
                        {t("admin.settings.plugins.webhookUrlLabel")}
                      </ThemedText>
                      <Input
                        value={draft.webhookUrl}
                        onChangeText={(webhookUrl) => setDraft((d) => ({ ...d, webhookUrl }))}
                        placeholder="https://example.com/webhooks/openresto"
                      />
                    </View>
                  )}

                  <View style={settingsStyles.field}>
                    <ThemedText style={settingsStyles.fieldLabel}>
                      {t("admin.settings.plugins.locationLabel")}
                    </ThemedText>
                    <Select
                      options={locationOptions}
                      selectedValue={draft.restaurantId}
                      onSelect={(v) => setDraft((d) => ({ ...d, restaurantId: String(v) }))}
                    />
                  </View>

                  <View>
                    <ThemedText style={settingsStyles.fieldLabel}>
                      {t("admin.settings.plugins.eventsLabel")}
                    </ThemedText>
                    <View style={styles.chipRow}>
                      {PLUGIN_EVENTS.map((ev) => {
                        const selected = draft.events.includes(ev);
                        return (
                          <Pressable
                            key={ev}
                            onPress={() => toggleEvent(ev)}
                            style={[
                              styles.toggleChip,
                              {
                                borderColor: selected ? primaryColor : borderColor,
                                backgroundColor: selected ? `${primaryColor}1A` : "transparent",
                              },
                            ]}
                          >
                            <ThemedText
                              style={[
                                styles.toggleChipText,
                                { color: selected ? primaryColor : mutedColor },
                              ]}
                            >
                              {ev}
                            </ThemedText>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.filterRow}>
                    <View style={{ flex: 1 }}>
                      <ThemedText style={settingsStyles.fieldLabel}>
                        {t("admin.settings.plugins.includeGuestPiiLabel")}
                      </ThemedText>
                      <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                        {t("admin.settings.plugins.includeGuestPiiHint")}
                      </ThemedText>
                    </View>
                    <Switch
                      value={draft.includeGuestPii}
                      onValueChange={(includeGuestPii) =>
                        setDraft((d) => ({ ...d, includeGuestPii }))
                      }
                    />
                  </View>

                  <ButtonRow align="start">
                    <Button
                      variant="secondary"
                      tone="neutral"
                      size="md"
                      onPress={() => {
                        setShowAddForm(false);
                        setDraft(emptyDraft());
                      }}
                    >
                      {t("common.actions.cancel")}
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      loading={busy}
                      onPress={() => void handleInstall()}
                    >
                      {t("admin.settings.plugins.installSubmit")}
                    </Button>
                  </ButtonRow>
                </View>
              )}
            </>
          )}
        </View>
      </AnimatedAccordion>

      <PluginImportModal
        visible={importModalOpen}
        catalogItem={importCatalogItem}
        locationOptions={locationOptions}
        borderColor={borderColor}
        mutedColor={mutedColor}
        onInstalled={(installedCreds) => {
          setImportModalOpen(false);
          setImportCatalogItem(null);
          setPlugins((prev) => [installedCreds.plugin, ...prev]);
          setCredentials(installedCreds);
          setMsg({
            text: t("admin.settings.plugins.installedMessage", {
              name: installedCreds.plugin.name,
            }),
            ok: true,
          });
          void reload();
        }}
        onDismiss={() => {
          setImportModalOpen(false);
          setImportCatalogItem(null);
        }}
      />

      <PluginConfigModal
        visible={configTarget !== null}
        plugin={configTarget}
        locationOptions={locationOptions}
        borderColor={borderColor}
        mutedColor={mutedColor}
        onSaved={(updated) => {
          setPlugins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setConfigTarget(null);
          setMsg({
            text: t("admin.settings.plugins.updatedMessage", { name: updated.name }),
            ok: true,
          });
        }}
        onDismiss={() => setConfigTarget(null)}
      />

      <PluginCredentialsModal
        visible={credentials !== null}
        credentials={credentials}
        onDismiss={() => setCredentials(null)}
      />

      <ModalCard
        visible={exportedManifest !== null}
        title={t("admin.settings.plugins.exportModalTitle", {
          name: exportedManifest?.name ?? "",
        })}
        onDismiss={() => setExportedManifest(null)}
        dismissLabel={t("common.actions.close")}
        testID="plugin-export-manifest-modal"
      >
        {exportedManifest && (
          <View style={{ gap: 10 }}>
            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
              {t("admin.settings.plugins.exportModalHint")}
            </ThemedText>
            <View
              style={{
                padding: 10,
                borderRadius: theme.borderRadius.md,
                borderWidth: 1,
                borderColor,
                backgroundColor: surface2,
              }}
            >
              <ThemedText
                style={{
                  fontSize: 11,
                  fontFamily: Platform.OS === "web" ? "monospace" : undefined,
                }}
                selectable
                testID="plugin-export-manifest-json"
              >
                {exportedManifest.json}
              </ThemedText>
            </View>
            {Platform.OS === "web" && (
              <ButtonRow align="start">
                <Button
                  variant="secondary"
                  size="sm"
                  tone="neutral"
                  icon={copiedExport ? "checkmark" : "copy-outline"}
                  onPress={async () => {
                    const ok = await copyToClipboard(exportedManifest.json);
                    if (ok) setCopiedExport(true);
                  }}
                >
                  {copiedExport
                    ? t("admin.settings.apiKeys.secretModal.copiedButton")
                    : t("admin.settings.apiKeys.secretModal.copyButton")}
                </Button>
              </ButtonRow>
            )}
          </View>
        )}
      </ModalCard>

      <ConfirmModal
        visible={rotateTarget !== null}
        title={t("admin.settings.plugins.rotateConfirmTitle")}
        message={t("admin.settings.plugins.rotateConfirmBody", {
          name: rotateTarget?.name ?? "",
        })}
        confirmLabel={t("admin.settings.plugins.rotateButton")}
        onConfirm={() => void handleRotate()}
        onCancel={() => setRotateTarget(null)}
      />

      <ConfirmModal
        visible={uninstallTarget !== null}
        title={t("admin.settings.plugins.uninstallConfirmTitle")}
        message={t("admin.settings.plugins.uninstallConfirmBody", {
          name: uninstallTarget?.name ?? "",
        })}
        confirmLabel={t("admin.settings.plugins.uninstallButton")}
        destructive
        onConfirm={() => void handleUninstall()}
        onCancel={() => setUninstallTarget(null)}
      />

      <ConfirmModal
        visible={replayTarget !== null}
        title={t("admin.settings.plugins.replayConfirmTitle")}
        message={t("admin.settings.plugins.replayConfirmBody")}
        confirmLabel={t("admin.settings.plugins.replayButton")}
        onConfirm={() => {
          if (!replayTarget) return;
          const target = replayTarget;
          setReplayTarget(null);
          void handleReplay(target.plugin, target.deliveryRef);
        }}
        onCancel={() => setReplayTarget(null)}
      />

      <ModalCard
        visible={deliveriesPlugin !== null}
        title={t("admin.settings.plugins.deliveriesModalTitle", {
          name: deliveriesPlugin?.name ?? "",
        })}
        onDismiss={() => setDeliveriesPlugin(null)}
        dismissLabel={t("common.actions.close")}
      >
        <View style={styles.filterRow}>
          <ThemedText style={{ fontSize: 13 }}>
            {t("admin.settings.plugins.problemsOnlyLabel")}
          </ThemedText>
          <Switch
            value={problemsOnly}
            onValueChange={(next) => {
              setProblemsOnly(next);
              if (deliveriesPlugin) void loadDeliveries(deliveriesPlugin, next);
            }}
          />
        </View>

        {deliveriesLoading ? (
          <ActivityIndicator color={primaryColor} />
        ) : deliveries.length === 0 ? (
          <ThemedText style={{ color: mutedColor, fontSize: 13 }}>
            {t("admin.settings.plugins.noDeliveries")}
          </ThemedText>
        ) : (
          <View style={styles.deliveryList}>
            {deliveries.map((item) => (
              <View key={item.deliveryRef} style={[styles.deliveryRow, { borderColor }]}>
                <View style={styles.deliveryInfo}>
                  <ThemedText style={styles.deliveryTitle}>
                    {item.eventType}
                    {item.targetRef ? ` · ${item.targetRef}` : ""}
                  </ThemedText>
                  <ThemedText style={[styles.deliverySub, { color: mutedColor }]}>
                    {item.status} · {t("admin.settings.plugins.attempts", { count: item.attempts })}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </ThemedText>
                </View>
                {item.canReplay && deliveriesPlugin && (
                  <RowTextButton
                    label={t("admin.settings.plugins.replayButton")}
                    color={primaryColor}
                    onPress={() =>
                      setReplayTarget({ plugin: deliveriesPlugin, deliveryRef: item.deliveryRef })
                    }
                    disabled={busy}
                  />
                )}
              </View>
            ))}
          </View>
        )}
      </ModalCard>
    </View>
  );
}
