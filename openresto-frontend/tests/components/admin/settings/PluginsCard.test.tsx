/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { PluginsCard } from "@/components/admin/settings/PluginsCard";
import { renderWithProviders } from "@/tests/helpers/renderWithProviders";
import * as pluginsApi from "@/api/plugins";
import * as restaurantsApi from "@/api/restaurants";

jest.mock("@/api/plugins", () => ({
  ...jest.requireActual("@/api/plugins"),
  adminListPlugins: jest.fn(),
  adminListPluginCatalog: jest.fn(),
  adminValidatePluginManifest: jest.fn(),
  adminImportPluginManifest: jest.fn(),
  adminExportPluginManifest: jest.fn(),
  adminInstallPlugin: jest.fn(),
  adminUpdatePlugin: jest.fn(),
  adminSetPluginEnabled: jest.fn(),
  adminSendPluginTest: jest.fn(),
  adminRotatePluginCredentials: jest.fn(),
  adminListPluginDeliveries: jest.fn(),
  adminReplayPluginDelivery: jest.fn(),
  adminUninstallPlugin: jest.fn(),
}));

jest.mock("@/api/restaurants", () => ({
  fetchRestaurants: jest.fn(),
}));

const mockedPlugins = pluginsApi as jest.Mocked<typeof pluginsApi>;
const mockedRestaurants = restaurantsApi as jest.Mocked<typeof restaurantsApi>;

const printerManifest: pluginsApi.PluginManifestDto = {
  schemaVersion: 1,
  id: "receipt-printer",
  name: "Receipt Printer",
  version: "1.0.0",
  description: "Prints reservation tickets to local ESC/POS thermal printers.",
  author: "OpenResto",
  transport: "pull",
  events: ["booking.created", "booking.updated", "booking.cancelled"],
  scopes: [
    { resource: "bookings", access: "read" },
    { resource: "guests", access: "read" },
  ],
  configSchema: [
    {
      key: "printerAlias",
      label: "Printer alias",
      type: "string",
      required: true,
      defaultValue: "bar",
      placeholder: "bar",
    },
    {
      key: "receiptLocale",
      label: "Receipt language",
      type: "select",
      required: true,
      defaultValue: "en",
      options: ["en", "nl", "de", "fr", "es"],
    },
  ],
  setupSteps: ["Save the API key and run openresto-print-agent."],
};

const samplePlugin: pluginsApi.PluginDto = {
  id: 1,
  name: "Kitchen Bridge",
  slug: "kitchen-bridge",
  description: "Local event consumer",
  transport: "pull",
  restaurantId: 1,
  restaurantName: "Downtown",
  events: ["booking.created"],
  scopes: [{ resource: "bookings", access: "read" }],
  apiKeyPrefix: "orst_1_abcd",
  webhookUrl: null,
  hasWebhookSecret: false,
  config: null,
  manifestId: null,
  manifestVersion: null,
  manifest: null,
  enabled: false,
  consecutiveFailures: 0,
  autoPausedAt: null,
  lastSeenAt: null,
  createdAt: "2026-12-03T12:00:00Z",
  updatedAt: "2026-12-03T12:00:00Z",
  counts: { pending: 0, problems: 0 },
};

describe("PluginsCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedPlugins.adminListPluginCatalog.mockResolvedValue([
      {
        manifest: printerManifest,
        builtIn: true,
        category: "hardware",
        installedCount: 0,
      },
    ]);
    mockedRestaurants.fetchRestaurants.mockResolvedValue([
      { id: 1, name: "Downtown" } as restaurantsApi.RestaurantDto,
    ]);
  });

  it("renders installed plugins and queues a test event", async () => {
    mockedPlugins.adminListPlugins.mockResolvedValue([samplePlugin]);
    mockedPlugins.adminSendPluginTest.mockResolvedValue({
      ok: true,
      data: {
        deliveryRef: "abc",
        eventType: "plugin.test",
        targetType: "Plugin",
        targetId: "1",
        targetRef: "kitchen-bridge",
        restaurantId: 1,
        status: "queued",
        attempts: 0,
        reason: null,
        replayOfDeliveryRef: null,
        createdAt: "2026-12-03T12:00:00Z",
        completedAt: null,
        canReplay: false,
      },
    });

    renderWithProviders(<PluginsCard borderColor="#ddd" mutedColor="#666" cardBg="#fff" />);

    await waitFor(() => expect(screen.getByText("Kitchen Bridge")).toBeTruthy());
    fireEvent.press(screen.getByText("Send test"));

    await waitFor(() => expect(mockedPlugins.adminSendPluginTest).toHaveBeenCalledWith(1));
  });

  it("installs a new custom pull plugin and shows one-time credentials modal", async () => {
    mockedPlugins.adminListPlugins.mockResolvedValue([]);
    mockedPlugins.adminInstallPlugin.mockResolvedValue({
      ok: true,
      data: {
        plugin: samplePlugin,
        apiKey: "orst_1_secretvalue",
        webhookSecret: null,
      },
    });

    renderWithProviders(<PluginsCard borderColor="#ddd" mutedColor="#666" cardBg="#fff" />);

    await waitFor(() => expect(screen.getByText("No plugins installed yet.")).toBeTruthy());
    fireEvent.press(screen.getByText("Add custom plugin"));
    fireEvent.changeText(
      screen.getByPlaceholderText("e.g. Kitchen Bridge or POS Webhook"),
      "Kitchen Bridge"
    );
    fireEvent.press(screen.getByLabelText("Install"));

    await waitFor(() => expect(screen.getByTestId("plugin-api-key-value")).toBeTruthy());
    expect(screen.getByText("orst_1_secretvalue")).toBeTruthy();
  });

  it("installs the built-in Receipt Printer plugin from the catalog with configSchema values", async () => {
    mockedPlugins.adminListPlugins.mockResolvedValue([]);
    mockedPlugins.adminImportPluginManifest.mockResolvedValue({
      ok: true,
      data: {
        plugin: {
          ...samplePlugin,
          id: 9,
          name: "Receipt Printer",
          slug: "receipt-printer",
          manifestId: "receipt-printer",
          manifestVersion: "1.0.0",
          manifest: printerManifest,
          config: { printerAlias: "kitchen", receiptLocale: "en" },
        },
        apiKey: "orst_9_printerkey",
        webhookSecret: null,
      },
    });

    renderWithProviders(<PluginsCard borderColor="#ddd" mutedColor="#666" cardBg="#fff" />);

    await waitFor(() => expect(screen.getByTestId("catalog-install-receipt-printer")).toBeTruthy());
    fireEvent.press(screen.getByTestId("catalog-install-receipt-printer"));

    await waitFor(() =>
      expect(screen.getByTestId("plugin-config-field-printerAlias")).toBeTruthy()
    );
    fireEvent.changeText(screen.getByTestId("plugin-config-field-printerAlias"), "kitchen");
    fireEvent.press(screen.getByTestId("plugin-import-submit-btn"));

    await waitFor(() =>
      expect(mockedPlugins.adminImportPluginManifest).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogId: "receipt-printer",
          config: expect.objectContaining({ printerAlias: "kitchen", receiptLocale: "en" }),
        })
      )
    );
    await waitFor(() => expect(screen.getByTestId("plugin-api-key-value")).toBeTruthy());
    expect(screen.getByText("orst_9_printerkey")).toBeTruthy();
  });

  it("validates and imports an external community plugin manifest", async () => {
    mockedPlugins.adminListPlugins.mockResolvedValue([]);
    mockedPlugins.adminValidatePluginManifest.mockResolvedValue({
      ok: true,
      data: {
        valid: true,
        manifest: {
          schemaVersion: 1,
          id: "slack-alerts",
          name: "Slack Alerts",
          version: "1.0.0",
          transport: "pull",
          events: ["booking.created"],
          scopes: [{ resource: "bookings", access: "read" }],
          configSchema: [],
          setupSteps: [],
        },
        errors: [],
        warnings: [],
        includesGuestPii: false,
      },
    });
    mockedPlugins.adminImportPluginManifest.mockResolvedValue({
      ok: true,
      data: {
        plugin: {
          ...samplePlugin,
          id: 10,
          name: "Slack Alerts",
          slug: "slack-alerts",
          manifestId: "slack-alerts",
          manifestVersion: "1.0.0",
        },
        apiKey: "orst_10_slackkey",
        webhookSecret: null,
      },
    });

    renderWithProviders(<PluginsCard borderColor="#ddd" mutedColor="#666" cardBg="#fff" />);

    await waitFor(() => expect(screen.getByTestId("import-plugin-manifest-btn")).toBeTruthy());
    fireEvent.press(screen.getByTestId("import-plugin-manifest-btn"));
    fireEvent.changeText(screen.getByTestId("plugin-manifest-input"), '{"schemaVersion":1}');
    fireEvent.press(screen.getByTestId("plugin-manifest-validate-btn"));

    await waitFor(() => expect(screen.getByText("Slack Alerts")).toBeTruthy());
    fireEvent.press(screen.getByTestId("plugin-import-submit-btn"));

    await waitFor(() => expect(screen.getByText("orst_10_slackkey")).toBeTruthy());
  });
});
