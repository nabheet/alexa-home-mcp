# alexa-home-mcp

Model Context Protocol (MCP) server that lets MCP clients read and control
Amazon Echo devices and the smart home devices Alexa controls, for Alexa owners
using an MCP-capable artificial intelligence (AI) client. Run it with
`npx --prefer-offline -y alexa-home-mcp@latest serve`. It wraps the public typed
API of `alexa-remote2` for Amazon login, device registration, and signed API
calls, and adds the MCP tool surface, session storage, settings, output
formatting, and safety limits.

This project is not affiliated with or endorsed by Amazon. Alexa is a trademark
of Amazon Technologies, Inc.

## Requirements

- Node.js 22 or newer (GitHub Actions uses Node 24).

## Install

No global install is needed; run the published package with npx. Example MCP
client configuration:

```json
{
  "mcpServers": {
    "alexa": {
      "command": "npx",
      "args": ["--prefer-offline", "-y", "alexa-home-mcp@latest", "serve"]
    }
  }
}
```

`npm install -g alexa-home-mcp` also provides the `alexa-home-mcp` CLI.

## Sign in

```bash
npx --prefer-offline -y alexa-home-mcp@latest auth
```

The login proxy uses port 3457 by default. Set `ALEXA_MCP_LOGIN_PORT` to use
another port. The command prints the URL to open; open it in a browser, sign in
to Amazon, and wait for the command to report that the session was saved. Use a
device without the Alexa app installed if the proxy page redirects into the app.

The session is stored in `session.json` in the data directory with mode 0600.
The previous copy is kept as `session.json.bak`, and writes replace the file
atomically. The session file contains Amazon cookies and the device registration;
treat it as a credential and never share it. Refreshed registrations are written
back automatically: `alexa-remote2` refreshes a saved registration on startup
and, in `serve` mode, on a 4-day timer while the server runs. An incomplete
registration never replaces a complete one.

## CLI

```text
alexa-home-mcp [serve]    Start the MCP server over stdio (default)
alexa-home-mcp auth       Sign in to Amazon through the local login proxy
alexa-home-mcp --version  Print the version
alexa-home-mcp --help     Show help
```

`serve` uses stdout for the MCP stdio transport and writes logs to stderr. Tool
failures return MCP tool errors (`isError`) with a short message instead of
crashing the server. When no session exists, tools return an error asking for
`alexa-home-mcp auth`.

## Settings

Settings come from environment variables. An invalid value is an error at
startup, never a silent fallback.

| Variable               | Default                     | Notes                                   |
| ---------------------- | --------------------------- | --------------------------------------- |
| `ALEXA_MCP_DATA_DIR`   | `~/.config/alexa-home-mcp`  | Absolute path for `session.json`        |
| `ALEXA_MCP_STOREFRONT` | `amazon.com`                | Allow-listed Amazon storefront          |
| `ALEXA_MCP_LOCALE`     | system locale, else `en-US` | Locale such as `en-US` or `de-DE`       |
| `ALEXA_MCP_LOGIN_PORT` | `3457`                      | Login proxy port, 1 to 65535            |
| `ALEXA_MCP_READ_ONLY`  | unset                       | `1` read-only tools only; `0` all tools |

## Tools

Echo lookups accept an exact name or serial number, list lookups an exact name or
list ID, case-insensitive. When nothing matches, the error lists the known names.
Output is compact plain text, capped at 4,000 characters per response; raw JSON
is never returned.

Read-only tools carry `readOnlyHint: true`. Write tools carry
`readOnlyHint: false` and `destructiveHint: false`. No typed tool deletes devices,
groups, routines, or lists. `alexa_voice_text_command` sends free text to Alexa
and `alexa_routines_run` runs a named routine resolved on the server; either can
cause side effects, so they are not covered by that statement.

### Read-only

| Tool                      | What it does                                                       |
| ------------------------- | ------------------------------------------------------------------ |
| `alexa_echo_list_devices` | List Echo devices with name, serial, model, and online state       |
| `alexa_echo_read_volumes` | Read speaker volume, mute state, and alert volume per Echo         |
| `alexa_home_list_devices` | Smart home devices with name, IDs, category, manufacturer, enabled |
| `alexa_home_read_state`   | Read device state by ID; entity type APPLIANCE, ENTITY, or GROUP   |
| `alexa_home_list_groups`  | List smart home groups with members                                |
| `alexa_routines_list`     | List routines with automationId, status, triggers, and actions     |
| `alexa_lists_list`        | List Alexa lists with IDs and active item counts                   |
| `alexa_list_read_items`   | Read items of a list matched by exact name or listId               |
| `alexa_voice_history`     | Read voice history for a time window, optionally by device         |

### Write

| Tool                       | What it does                                                  |
| -------------------------- | ------------------------------------------------------------- |
| `alexa_echo_set_volume`    | Set an Echo's volume from 0 to 100                            |
| `alexa_echo_set_dnd`       | Enable or disable Do Not Disturb on an Echo                   |
| `alexa_routines_run`       | Run a routine matched by exact name or automationId           |
| `alexa_list_add_item`      | Add an item to a list matched by exact name or listId         |
| `alexa_voice_announce`     | Play a spoken announcement on a named Echo                    |
| `alexa_voice_speak_ssml`   | Speak Speech Synthesis Markup Language (SSML) on an Echo      |
| `alexa_voice_text_command` | Send a spoken-style command to an Echo for smart home control |

## Development

```bash
npm ci
npm run check
npm run build
node dist/cli.js --version
```

`npm run check` runs typecheck, lint (Biome and markdownlint-cli2), and the
vitest suite. The tests need no Amazon account and cover settings parsing and
validation, session file behavior (mode 0600, atomic replace, backup, incomplete
registration rejection), server tool registration and annotations, the read-only
switch, the no-session error path, error redaction, and command argument parsing.

## Releases (maintainers)

Publishing runs from GitHub Actions with npm trusted publishing (OpenID Connect
or OIDC) and no `NPM_TOKEN` secret. A merge to `main` that changes any path
outside the non-shipping list (`package-lock.json`, `.github/**`, `test/**`)
publishes the next patch to `latest` with provenance, then pushes a `vX.Y.Z`
tag and a GitHub release. `package.json` is non-shipping only when its diffs
are `version` and/or inert dev dependencies, or an overrides block with no
runtime dependencies; any other `package.json` change ships. The next version
is the higher of the newest stable tag and the registry `latest`, plus a
patch; an intentional minor or major bump in `package.json` is published as-is.
The inert dev dependency list is `@biomejs/biome`, `@types/node`,
`markdownlint-cli2`, and `vitest`.

The `beta` dist-tag is advanced by three triggers:

- a push to a non-draft PR in this repository (including the ready-for-review
  transition), as `<version>-beta.<run_number>`
- a `vX.Y.Z-beta.N` tag push, which publishes that exact version with a
  prerelease GitHub release
- a manual run of **Actions → CI → Run workflow** on `main`, as the next
  `-beta.N`

`beta` therefore tracks whichever build ran last, not `main`. Use `latest` for
anything you rely on.

npm trusted publishing is configured for `nabheet/alexa-home-mcp` with <!-- pii-allow -->
workflow `ci.yml` and **Allow npm publish**. The package was bootstrapped with
an interactive `0.0.1` publish; CI publishes every later release. New packages
published interactively can land in npm's staged queue behind a `0.0.0-stage`
placeholder and need approval with two-factor authentication (2FA) before going
live
(npm Docs, "Staged publishing for npm packages", checked 2026-12-31:
<https://docs.npmjs.com/staged-publishing>). npm validates the calling
workflow's filename, and an existing trusted publisher connection cannot be
edited, only deleted and recreated; trusted publishing requires npm CLI 11.5.1
or newer and Node 22.14 or newer (npm Docs, "Trusted publishing for npm
packages", checked 2026-12-30:
<https://docs.npmjs.com/trusted-publishers/>). `package.json` carries the
matching `repository.url` required for publishing from GitHub.

## License

MIT license. See [LICENSE](LICENSE).
