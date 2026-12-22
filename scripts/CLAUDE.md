# Seed and demo data

- `scripts/demo_data.py` is the single source of truth; the shell scripts wrap it. Add a new column or
  feature to the dataset, or the demo silently stops showing it. A feature driven by data state needs the
  state seeded: two upcoming bookings deliberately break the schedule so the conflict panel has
  something to show. All other bookings obey the server's rules.
- `accounts` isn't part of `all`. It takes the admin password from env or `--settings-file`, never argv.
  It wipes `AdminApiKeys` explicitly because the generator runs with `foreign_keys=OFF`, so cascades don't
  fire and an orphaned key would land on the reseeded Owner.
- Demo images come from files on disk (`--media-dir`), never hardcoded paths. On the VPS,
  `data/media-snapshot/` is the source; everything else is wiped because the demo's admin password is
  public.
