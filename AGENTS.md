# AGENTS.md

Model Context Protocol (MCP) server for Amazon Echo and Alexa smart home devices
built on `alexa-remote2`.

## Layout

- `src/cli.ts`: command line entry; `src/cli-main.ts`: argument parsing and command dispatch.
- `src/server.ts`: MCP tool registration and output formatting.
- `src/alexa-client.ts`: `alexa-remote2` session startup, callbacks, and exact-name lookups.
- `src/auth.ts`: interactive login through the `alexa-remote2` login proxy.
- `src/session.ts`, `src/settings.ts`: session file storage and environment settings.
- `src/format.ts`, `src/errors.ts`: compact text formatting and error redaction.
- `src/version.ts`: reads the package version from `package.json`.
- `test/*.test.ts`: vitest suite; no Amazon account or network access.

## Commands

Node 22 or newer (GitHub Actions uses 24). Continuous integration (CI) runs:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
node dist/cli.js --version
```

`npm run build` compiles `src/` to `dist/`. `dist/cli.js` is the package entry.
`npm run check` runs typecheck, lint, and tests.

## Traps

- `alexa-remote2` is the only source for the Amazon protocol. Confirm method
  signatures in `node_modules/alexa-remote2/build/esm/alexa-remote.d.ts` before
  using a method; response shapes are loosely typed and formatted defensively.
  Live shape check (2026-12-31): smart home devices are GraphQL endpoints
  (`legacyAppliance`, `displayCategories.primary.value`,
  `manufacturer.value.text`, `isEnabled`/`enablement`); the groups response key
  is `applianceGroups`; state responses carry `deviceStates` and `errors`.
  After sign-in, smoke every read tool over the MCP server before release.
- Session storage is `session.json` (mode 0600) plus `session.json.bak` in
  `ALEXA_MCP_DATA_DIR`. Never log, print, or include session fields in errors.
  Do not pass the library `logger` option; it logs cookies and registration data.
- List items page through the v2 `items/fetch` endpoint (100 per page plus
  `nextToken`, contract from `cli-anything-alexa` `lists.py` checked 2026-12-31);
  `alexa-remote2` `getListItemsV2` requests one page only.
- An incomplete registration must never overwrite a complete session.
- In `serve`, stdout is the MCP transport. Write logs and errors to stderr only.
- Read-only tools carry `readOnlyHint: true`. Write tools carry
  `readOnlyHint: false` and `destructiveHint: false`, except
  `alexa_list_remove_item`, which carries `destructiveHint: true` and removes
  active list items only. No typed tool deletes devices, groups, routines, or
  lists; `alexa_voice_text_command` sends free text to Alexa and
  `alexa_routines_run` runs a named routine, so either can cause side effects.
- `ALEXA_MCP_READ_ONLY=1` registers only read-only tools.
- Tests use the in-memory MCP transport and temporary data directories; they
  must not contact Amazon.
- CI is the npm-server template from `mcp-valet`; keep
  `.github/workflows/ci.yml` identical except the package name and
  `INERT_DEVDEPS`, and update `RELEASING.md` when the workflow changes.
