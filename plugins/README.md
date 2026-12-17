# OpenResto Plugins

OpenResto supports out-of-process plugins over two delivery transports:

1. **Pull-with-lease agents** (`transport: "pull"`): Outbound HTTPS workers that authenticate with a dedicated `X-API-Key` and poll `/api/plugins/v1/self`, `/api/plugins/v1/claim`, and `/api/plugins/v1/result`. Ideal for LAN hardware behind NAT/firewalls (such as thermal receipt printers) without opening inbound ports.
2. **Signed outbound webhooks** (`transport: "webhook"`): HTTPS endpoints that receive HMAC-SHA256 signed event envelopes (`X-OpenResto-Signature: t=<unix>,v1=<hex>`).

## Built-in plugins

- **[Receipt Printer](./receipt-printer/README.md)** (`receipt-printer`): Official Go pull agent for printing localized 58 mm / 80 mm reservation tickets to local ESC/POS thermal printers over TCP. Ships in OpenResto's built-in plugin catalog (`Admin → Settings → API & Plugins`). Runs in production at [Eilanderij Kolhorn](https://www.eilanderij.nl).
- **[POS Sync](./pos-sync/README.md)** (`pos-sync`): Go pull agent that marks bookings Seated when a check opens on their table in Square or Toast, and Finished when it is paid. Read-only on the POS. Ships in the built-in catalog.
- **Outbound Webhook** (`outbound-webhook`): Signed HTTPS webhook push for booking and waitlist events to any external endpoint (n8n, Zapier, Make, POS middleware, or a custom service). Ships in the built-in catalog.

## Building & sharing a third-party plugin (`openresto-plugin.json`)

Any plugin author can publish an `openresto-plugin.json` manifest (`schemaVersion: 1`). Restaurant owners can import it directly in **Admin → Settings → API & Plugins → Import manifest** (paste JSON or upload `.json`), review the requested scopes and PII access, fill in the plugin's declarative configuration form, and install it with one click.

```json
{
  "schemaVersion": 1,
  "id": "my-integration",
  "name": "My Integration",
  "version": "1.0.0",
  "description": "Short summary shown in the admin UI.",
  "author": "Your Name or Organization",
  "homepageUrl": "https://example.com/my-integration",
  "transport": "pull",
  "events": ["booking.created", "booking.updated", "booking.cancelled"],
  "scopes": [{ "resource": "bookings", "access": "read" }],
  "configSchema": [
    {
      "key": "station",
      "label": "Station name",
      "type": "string",
      "required": true,
      "defaultValue": "bar",
      "pattern": "^[A-Za-z0-9_-]{1,64}$",
      "helpText": "Exposed to your plugin via GET /api/plugins/v1/self under config.station."
    }
  ],
  "setupSteps": [
    "Save the generated API key securely on the host running your agent.",
    "Start the agent and send a test event before enabling live deliveries."
  ]
}
```

### Supported `configSchema` field types

- `string` (optional regex `pattern` and `placeholder`)
- `select` (explicit `options` allow-list)
- `boolean`
- `number`

See [`plugins/receipt-printer/openresto-plugin.json`](./receipt-printer/openresto-plugin.json) for the full production example.
