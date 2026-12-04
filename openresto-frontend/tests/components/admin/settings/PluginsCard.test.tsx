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
  adminInstallPlugin: jest.fn(),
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

  it("installs a new pull plugin and shows one-time credentials modal", async () => {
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
    fireEvent.press(screen.getByText("Install plugin"));
    fireEvent.changeText(
      screen.getByPlaceholderText("e.g. Kitchen Bridge or POS Webhook"),
      "Kitchen Bridge"
    );
    fireEvent.press(screen.getByText("Install"));

    await waitFor(() => expect(screen.getByTestId("plugin-api-key-value")).toBeTruthy());
    expect(screen.getByText("orst_1_secretvalue")).toBeTruthy();
  });
});
