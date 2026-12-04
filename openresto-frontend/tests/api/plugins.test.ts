import {
  adminExportPluginManifest,
  adminImportPluginManifest,
  adminInstallPlugin,
  adminListPluginCatalog,
  adminListPluginDeliveries,
  adminListPlugins,
  adminReplayPluginDelivery,
  adminRotatePluginCredentials,
  adminSendPluginTest,
  adminSetPluginEnabled,
  adminUninstallPlugin,
  adminUpdatePlugin,
  adminValidatePluginManifest,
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

  it("lists built-in catalog, validates, imports, and exports manifests", async () => {
    mocked.get.mockResolvedValueOnce(
      jsonResponse([
        {
          builtIn: true,
          category: "hardware",
          installedCount: 0,
          manifest: { id: "receipt-printer" },
        },
      ])
    );
    const catalog = await adminListPluginCatalog();
    expect(mocked.get).toHaveBeenCalledWith("/admin/plugins/catalog");
    expect(catalog).toHaveLength(1);

    mocked.post.mockResolvedValueOnce(
      jsonResponse({
        valid: true,
        manifest: { id: "slack" },
        errors: [],
        warnings: [],
        includesGuestPii: false,
      })
    );
    const validated = await adminValidatePluginManifest('{"schemaVersion":1}');
    expect(mocked.post).toHaveBeenCalledWith("/admin/plugins/manifest/validate", {
      manifestJson: '{"schemaVersion":1}',
    });
    expect(validated.ok).toBe(true);

    mocked.post.mockResolvedValueOnce(
      jsonResponse(
        { plugin: { id: 3, name: "Receipt Printer" }, apiKey: "orst_3_key", webhookSecret: null },
        201
      )
    );
    const imported = await adminImportPluginManifest({ catalogId: "receipt-printer" });
    expect(mocked.post).toHaveBeenCalledWith("/admin/plugins/import", {
      catalogId: "receipt-printer",
    });
    expect(imported.ok).toBe(true);

    mocked.get.mockResolvedValueOnce(jsonResponse({ schemaVersion: 1, id: "receipt-printer" }));
    const exported = await adminExportPluginManifest(3);
    expect(mocked.get).toHaveBeenCalledWith("/admin/plugins/3/manifest");
    expect(exported.ok).toBe(true);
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
