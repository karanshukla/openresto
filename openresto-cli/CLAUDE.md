# openresto-cli

The CLI (Node 24, `commander`) is versioned with the release and ships to npm and GHCR.

- npm publishes by trusted publishing (OIDC): no `NPM_TOKEN`, don't pass `--provenance`. npm pins the
  publisher to the workflow filename, so renaming `release.yml` stops publishing.
- It builds with TypeScript 7 through `@typescript/native`; a bare `npx tsc` there runs the 5.9 that
  `openapi-typescript` needs.
- No secret is ever accepted as argv (visible in `ps`).
- `openapi/v1.json` and the generated types follow the controllers; the root `CLAUDE.md` has the regenerate
  steps. Both are in `.prettierignore` on purpose.
- Commands are hand-written; don't let generated operation names shape them.
