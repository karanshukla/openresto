import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import ConfirmModal from "@/components/common/ConfirmModal";
import type { SelectOption } from "@/components/common/Select";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import { fetchRestaurants, type RestaurantDto } from "@/api/restaurants";
import {
  adminExportPluginManifest,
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
} from "@/api/plugins";
import { PluginCredentialsModal } from "./PluginCredentialsModal";
import { PluginImportModal } from "./PluginImportModal";
import { PluginConfigModal } from "./PluginConfigModal";
import { PluginCatalogSection } from "./PluginCatalogSection";
import { PluginItemRow } from "./PluginItemRow";
import { ALL_PLUGIN_LOCATIONS, PluginInstallForm } from "./PluginInstallForm";
import { PluginExportManifestModal } from "./PluginExportManifestModal";
import { PluginDeliveriesModal } from "./PluginDeliveriesModal";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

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
    setExportedManifest({
      name: plugin.name,
      json: JSON.stringify(res.data, null, 2),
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
    { label: t("admin.settings.plugins.allLocations"), value: ALL_PLUGIN_LOCATIONS },
    ...restaurants.map((r) => ({ label: r.name, value: String(r.id) })),
  ];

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

              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.plugins.installedTitle")}
              </ThemedText>

              {plugins.length === 0 ? (
                <ThemedText style={{ color: mutedColor, fontSize: 13 }}>
                  {t("admin.settings.plugins.empty")}
                </ThemedText>
              ) : (
                <View style={styles.list}>
                  {plugins.map((plugin) => (
                    <PluginItemRow
                      key={plugin.id}
                      plugin={plugin}
                      busy={busy}
                      borderColor={borderColor}
                      mutedColor={mutedColor}
                      primaryColor={primaryColor}
                      surface2={surface2}
                      onToggleEnabled={(p, next) => void handleToggleEnabled(p, next)}
                      onConfigure={setConfigTarget}
                      onTest={(p) => void handleTest(p)}
                      onOpenDeliveries={openDeliveries}
                      onExportManifest={(p) => void handleExportManifest(p)}
                      onRotate={setRotateTarget}
                      onUninstall={setUninstallTarget}
                    />
                  ))}
                </View>
              )}

              {!showAddForm ? (
                <ButtonRow align="start">
                  <Button
                    variant="secondary"
                    tone="neutral"
                    size="md"
                    onPress={() => setShowAddForm(true)}
                  >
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
                <PluginInstallForm
                  locationOptions={locationOptions}
                  busy={busy}
                  onSetBusy={setBusy}
                  onError={(text) => setMsg({ text, ok: false })}
                  onInstalled={(installedCreds) => {
                    setPlugins((prev) => [installedCreds.plugin, ...prev]);
                    setCredentials(installedCreds);
                    setShowAddForm(false);
                    setMsg({
                      text: t("admin.settings.plugins.installedMessage", {
                        name: installedCreds.plugin.name,
                      }),
                      ok: true,
                    });
                  }}
                  onCancel={() => setShowAddForm(false)}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  primaryColor={primaryColor}
                  surface2={surface2}
                />
              )}

              <PluginCatalogSection
                catalog={catalog}
                borderColor={borderColor}
                mutedColor={mutedColor}
                primaryColor={primaryColor}
                surface2={surface2}
                onSelectInstall={(item) => {
                  setImportCatalogItem(item);
                  setImportModalOpen(true);
                }}
              />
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

      <PluginExportManifestModal
        exportedManifest={exportedManifest}
        borderColor={borderColor}
        mutedColor={mutedColor}
        surface2={surface2}
        onDismiss={() => setExportedManifest(null)}
      />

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

      <PluginDeliveriesModal
        plugin={deliveriesPlugin}
        deliveries={deliveries}
        loading={deliveriesLoading}
        problemsOnly={problemsOnly}
        busy={busy}
        borderColor={borderColor}
        mutedColor={mutedColor}
        primaryColor={primaryColor}
        onToggleProblemsOnly={(next) => {
          setProblemsOnly(next);
          if (deliveriesPlugin) void loadDeliveries(deliveriesPlugin, next);
        }}
        onSelectReplay={(plugin, deliveryRef) => setReplayTarget({ plugin, deliveryRef })}
        onDismiss={() => setDeliveriesPlugin(null)}
      />
    </View>
  );
}
