import {
  adminInstallPlugin,
  adminListPluginDeliveries,
  adminListPlugins,
  adminReplayPluginDelivery,
  adminRotatePluginCredentials,
  adminSendPluginTest,
  adminSetPluginEnabled,
  adminUninstallPlugin,
  adminUpdatePlugin,
} from "@/api/plugins";
import * as client from "@/api/client";

jest.mock("@/api/client");

const mocked = client as jest.Mocked<typeof client>;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe("api/plugins", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lists plugins with optional restaurantId filter", async () => {
    mocked.get.mockResolvedValueOnce(jsonResponse([{ id: 1, name: "Bridge" }]));
    const rows = await adminListPlugins(4);
    expect(mocked.get).toHaveBeenCalledWith("/admin/plugins?restaurantId=4");
    expect(rows).toEqual([{ id: 1, name: "Bridge" }]);
  });

  it("returns null on list error", async () => {
    mocked.get.mockResolvedValueOnce(jsonResponse({}, 500));
    expect(await adminListPlugins()).toBeNull();
  });

  it("installs a plugin and returns credentials", async () => {
    mocked.post.mockResolvedValueOnce(
      jsonResponse(
        { plugin: { id: 2, name: "Hook" }, apiKey: "orst_1_abc", webhookSecret: null },
        201
      )
    );
    const res = await adminInstallPlugin({
      name: "Hook",
      transport: "pull",
      events: ["booking.created"],
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.apiKey).toBe("orst_1_abc");
  });

  it("updates, toggles, rotates, tests, replays, and uninstalls plugins", async () => {
    mocked.patch.mockResolvedValueOnce(jsonResponse({ id: 2, name: "Renamed" }));
    expect((await adminUpdatePlugin(2, { name: "Renamed" })).ok).toBe(true);

    mocked.post.mockResolvedValueOnce(jsonResponse({ id: 2, enabled: true }));
    expect((await adminSetPluginEnabled(2, true)).ok).toBe(true);

    mocked.post.mockResolvedValueOnce(
      jsonResponse({ plugin: { id: 2 }, apiKey: "orst_2_xyz", webhookSecret: null })
    );
    expect((await adminRotatePluginCredentials(2)).ok).toBe(true);

    mocked.post.mockResolvedValueOnce(jsonResponse({ deliveryRef: "abc" }));
    expect((await adminSendPluginTest(2)).ok).toBe(true);

    mocked.get.mockResolvedValueOnce(
      jsonResponse({ items: [], totalCount: 0, page: 1, pageSize: 25 })
    );
    const page = await adminListPluginDeliveries(2, { problemsOnly: true, page: 2, pageSize: 10 });
    expect(mocked.get).toHaveBeenCalledWith(
      "/admin/plugins/2/deliveries?problemsOnly=true&page=2&pageSize=10"
    );
    expect(page?.totalCount).toBe(0);

    mocked.post.mockResolvedValueOnce(jsonResponse({ deliveryRef: "def" }));
    expect((await adminReplayPluginDelivery(2, "abc")).ok).toBe(true);

    mocked.del.mockResolvedValueOnce(jsonResponse(null, 204));
    expect((await adminUninstallPlugin(2)).ok).toBe(true);
  });
});
