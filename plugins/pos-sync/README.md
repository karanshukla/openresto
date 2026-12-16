# OpenResto POS Sync (Square / Toast)

A pull agent that moves bookings along from your POS: a check opened on a table marks that
table's booking **Seated**, and paying the check marks it **Finished**, which frees the table for
availability and the waitlist. Phase 2 of [#459](https://github.com/karanshukla/openresto/issues/459).

It only reads from the POS. It never opens checks, never cancels a booking and never marks a
no-show. Like the [receipt printer](../receipt-printer/README.md) it runs on your side and only
makes outbound HTTPS requests, so the restaurant needs no open ports and OpenResto never sees the
POS credentials.

| POS | Credentials | How it reads | Table |
|---|---|---|---|
| Square | [Personal access token](https://developer.squareup.com/docs/build-basics/access-tokens) on the seller's own account | `POST /v2/orders/search` by `updated_at` | The order's **ticket name** (Square's Orders API has no table field) |
| Toast | [Standard API Access](https://doc.toasttab.com/doc/devguide/devApiAccessUserGuide.html) (US, RMS Essentials or higher) | `GET /orders/v2/ordersBulk` by modified date | The order's table, named through `GET /config/v2/tables` |

Both are polled (every 30 s by default). Toast's Standard API has no webhooks, and many
self-hosted instances can't receive inbound webhooks anyway.

## What it does

On each poll the agent reads the checks that changed since the last poll and, for each one:

1. Resolves the POS table to an OpenResto table, through `tables` in `config.json` or, with
   `matchTablesByName`, a table of the same name. **A table that resolves to nothing is never
   automated.**
2. Links a new check to a booking on that table, or on a table group containing it, that is
   booked, arrived or seated and not cancelled. The check must have opened no earlier than
   *Early check window* minutes before the booking starts and no later than its end. If several
   bookings qualify, the one whose start is nearest the check's opening wins.
3. Marks the booking **Seated** (if *Seat when a check opens* is on).
4. Once the check is paid, and no other check linked to the same booking is still open, marks it
   **Finished** (if *Finish when the check is paid* is on). A party that paid without ever being
   marked seated is seated first.

Rules that keep staff in charge:

- The agent only posts a status that OpenResto currently lists in the booking's `nextStatuses`.
  It never moves a booking backwards, so it never triggers OpenResto's 5-minute undo of a staff
  change, and it leaves finished, no-show and cancelled bookings alone.
- Each step happens once per check. If staff undo a seat the agent made, it doesn't seat that
  booking again for the same check.
- A POS outage only means bookings go back to being moved by hand. Booking, seating and the
  waitlist never wait on the agent.

Square counts an order as paid when its state is `COMPLETED`; a `CANCELED` order is ignored.
Toast counts an order as paid when every live check on it is `PAID` or `CLOSED`. The agent doesn't
use Toast's `closedDate`, which Toast only sets at the nightly closeout for untipped checks.

## Setup

1. In **Admin → Settings → API & Plugins**, find **POS Sync (Square / Toast)** in the built-in
   catalog and install it **for one location**. It asks for `bookings:read` and `bookings:write`,
   and no guest data. Like every plugin it installs disabled. (The same manifest is in
   [`openresto-plugin.json`](./openresto-plugin.json) for **Import manifest**.)
2. Save the one-time API key to a root-only file, e.g. `/etc/openresto-pos-agent/token` (mode 0600).
3. Get your POS credentials and save the secret to its own root-only file:
   - **Square**: create an application in the [Developer Console](https://developer.squareup.com/apps),
     copy the production access token to `/etc/openresto-pos-agent/square`, and note the location ID.
   - **Toast**: in Toast Web, **Integrations → Toast API access → Manage credentials**, create
     credentials with the orders and configuration read scopes, save the client secret to
     `/etc/openresto-pos-agent/toast`, and note the client ID, your Toast API hostname and the
     restaurant GUID.
4. Copy [`config.example.json`](./config.example.json) (Square) or
   [`config.toast.example.json`](./config.toast.example.json) (Toast) to
   `/etc/openresto-pos-agent/config.json` and fill it in. Map every POS table you want automated
   under `tables` (POS name → OpenResto table name, both case-insensitive), or set
   `matchTablesByName` if they already share names.
5. Check the mapping before anything runs for real. This reads the last 12 hours from the POS,
   lists each check with the table the agent would use, and changes nothing:

   ```sh
   go build -trimpath -o openresto-pos-agent .
   ./openresto-pos-agent --check /etc/openresto-pos-agent/config.json
   ```

   Any POS table listed under "no mapping" is ignored until you add it to `tables`.
6. Start the agent:

   ```sh
   ./openresto-pos-agent /etc/openresto-pos-agent/config.json
   ```

   or install [`systemd/openresto-pos-agent.service`](./systemd/openresto-pos-agent.service)
   (switch its `square` credential line to `toast` for Toast) and
   `systemctl enable --now openresto-pos-agent`.
7. In OpenResto, turn on **Dry run** and **Enable** the plugin. Open and pay a check on a mapped
   table and look for `dry run: would mark booking …` in the agent log. Then turn Dry run off.

While the plugin is disabled the agent does nothing and skips what happened meanwhile, so
enabling it never replays a backlog.

## `config.json`

| Key | |
|---|---|
| `server` | Your OpenResto HTTPS origin |
| `tokenFile` | The plugin API key |
| `stateDir` | Where the journal lives (check ids, booking ids and flags only; no guest data) |
| `vendor` | `square` or `toast` |
| `pollIntervalSeconds` | Optional, default 30, minimum 15 |
| `matchTablesByName` | Automate POS tables whose name matches an OpenResto table |
| `tables` | POS table (Square ticket name, Toast table name) → OpenResto table name |
| `square.locationId`, `square.tokenFile` | Square location and access token file |
| `square.baseUrl`, `square.squareVersion` | Optional: `https://connect.squareupsandbox.com` for the sandbox; an API version to pin (by default Square uses the version set on your application) |
| `toast.baseUrl`, `toast.restaurantGuid`, `toast.clientId`, `toast.clientSecretFile` | Toast API hostname, location and credentials |

## Not verified yet

The tests run against fakes of both APIs built from their documentation. Neither has been run
against a real account:

- **Square, table names**: whether Square for Restaurants gives a table's open ticket a ticket
  name that matches the table (the open question in #459). If it doesn't, Square can't be
  automated per table with this agent. `--check` shows what the ticket names are.
- **Square, open tickets**: Square documents that the Orders API returns orders "originated and
  completed" on Square Point of Sale, but not whether a ticket that is still open shows up. If it
  doesn't, the agent first sees each check when it is paid. It then seats and finishes the
  booking together, so Finished still works, but nothing marks the party Seated when they sit
  down. `--check` during service shows whether open checks appear.
- **Toast**: Standard API Access needs a US restaurant on a paid plan.

If you run either, please report on #459, including a dry-run log.
