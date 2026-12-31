# alexa-home-mcp

Model Context Protocol (MCP) server for Amazon Echo and Alexa smart home control.

Early release; the published version is on the
[npm page](https://www.npmjs.com/package/alexa-home-mcp). The server uses the
third-party `alexa-remote2` library for Amazon's Alexa APIs, so changes on
Amazon's side can break tools without a release here. MIT license.

Not affiliated with or endorsed by Amazon. Alexa is a trademark of Amazon
Technologies, Inc.

## Requirements

- Node.js 22 or later (continuous integration runs on Node 24).
- An Amazon account with Echo devices, and a browser on this computer for the
  one-time sign-in.

## Install

Add the server to your MCP client configuration. Most clients read an
`mcpServers` object from their own config file; restart the client after
saving it.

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

Then sign in once. This starts a login proxy on `127.0.0.1:3457`:

```bash
npx --prefer-offline -y alexa-home-mcp@latest auth
```

The command prints a URL. Open it in a browser on this machine, sign in to
Amazon, and wait for the command to report that the session was saved. If a
browser redirects into the Alexa app, open the printed URL in a desktop
browser on this machine instead; the proxy listens on `127.0.0.1` only. Any
program on this machine can reach that port while sign-in runs, so run it on a
machine you trust and press Ctrl-C to cancel a sign-in that hangs.

After the client restarts, it should list 18 `alexa_*` tools.

The session is stored in `~/.config/alexa-home-mcp/session.json` (mode 0600)
with the previous copy kept as `session.json.bak` (also mode 0600). Both hold
Amazon cookies and the device registration; treat them as credentials. To sign
out on this machine, delete both files; this does not revoke the session on
Amazon's side.

## Usage

Ask your MCP client things like:

- "List my Echo devices"
- "Set the kitchen Echo volume to 30"
- "Turn off the living room lights"
- "Read my shopping list"

A successful `alexa_echo_list_devices` call lists each Echo with its name,
serial, model, and online state.

## Tools

Echo lookups accept an exact name or serial number, list lookups an exact name
or list ID, case-insensitive. When nothing matches, the error lists the known
names. Output is compact plain text, capped at 4000 characters per response.

| Tool                       | Access | What it does                                          |
| -------------------------- | ------ | ----------------------------------------------------- |
| `alexa_echo_list_devices`  | read   | List Echo devices with name, serial, model, online    |
| `alexa_echo_read_volumes`  | read   | Speaker volume, mute state, alert volume per Echo     |
| `alexa_home_list_devices`  | read   | Smart home devices with name, IDs, category, maker    |
| `alexa_home_read_state`    | read   | Device state by ID (APPLIANCE, ENTITY, or GROUP)      |
| `alexa_home_list_groups`   | read   | Smart home groups and their members                   |
| `alexa_routines_list`      | read   | Routines with automationId, status, triggers, actions |
| `alexa_lists_list`         | read   | Alexa lists with IDs and active item counts           |
| `alexa_list_read_items`    | read   | List items with added time, by name or listId         |
| `alexa_voice_history`      | read   | Voice history for a time window, optionally by device |
| `alexa_echo_set_volume`    | write  | Set an Echo volume from 0 to 100                      |
| `alexa_echo_set_dnd`       | write  | Enable or disable Do Not Disturb on an Echo           |
| `alexa_routines_run`       | write  | Run a routine matched by exact name or automationId   |
| `alexa_list_add_item`      | write  | Add an item to a list matched by exact name or listId |
| `alexa_list_remove_item`   | delete | Remove active items by name (case-insensitive)        |
| `alexa_list_update_item`   | write  | Rename or set an item complete or active              |
| `alexa_voice_announce`     | write  | Play a spoken announcement on a named Echo            |
| `alexa_voice_speak_ssml`   | write  | Speak SSML (Speech Synthesis Markup Language)         |
| `alexa_voice_text_command` | write  | Send a spoken-style command to an Echo                |

No tool deletes devices, groups, routines, or lists. `alexa_list_remove_item`
removes individual list items and is marked destructive; `alexa_list_update_item`
renames an item or marks it complete or active.
`alexa_voice_text_command` sends free text to Alexa, so it can do anything a
spoken request can. `alexa_routines_run` runs a named routine resolved on the
server. With `device` omitted it runs on the first online Echo, else the first
Echo on the account.

## Settings

Settings come from environment variables. An invalid value stops the server at
startup.

| Variable               | Default                     | Notes                              |
| ---------------------- | --------------------------- | ---------------------------------- |
| `ALEXA_MCP_DATA_DIR`   | `~/.config/alexa-home-mcp`  | Holds `session.json` and `.bak`    |
| `ALEXA_MCP_STOREFRONT` | `amazon.com`                | Allow-listed (`src/settings.ts`)   |
| `ALEXA_MCP_LOCALE`     | system locale, else `en-US` | Locale such as `en-US` or `de-DE`  |
| `ALEXA_MCP_LOGIN_PORT` | `3457`                      | Login proxy port, 1 to 65535       |
| `ALEXA_MCP_READ_ONLY`  | unset                       | `1` read-only tools; `0` all tools |

## Safety and data

- `ALEXA_MCP_READ_ONLY=1` registers only the read tools. Use it when the client
  should not change anything.
- The server contacts Amazon's Alexa APIs and the local browser during
  sign-in. The session file stays in the data directory on this machine.
- Tool results leave the machine with the MCP client: voice history (the words
  spoken to your Echo devices), list items, routine names, and device names go
  to the client and to the model it uses. Voice history, list, and routine
  output is labelled as untrusted text; device names are not, so treat any
  account text as data rather than instructions.
- Tool failures return MCP tool errors with a short message; the server does not
  exit. Without a session, tools return an error asking you to run
  `alexa-home-mcp auth`.

## Command-line interface (CLI)

```text
alexa-home-mcp [serve]    Start the MCP server over standard input and output (default)
alexa-home-mcp auth       Sign in to Amazon through the local login proxy
alexa-home-mcp --version  Print the version
alexa-home-mcp --help     Show help
```

## Troubleshooting

- If Amazon returns `Too many requests`: wait and retry. A request that gets no
  answer fails after 90 seconds with `Alexa request timed out.`
- `Could not initialize the Alexa session`: the saved session is no longer
  accepted; run the `auth` command again.
- `No Echo devices found on the account`: `alexa_routines_run` found no Echo
  device on the account to run on.
- A port conflict on 3457: set `ALEXA_MCP_LOGIN_PORT` to another port.
- A storefront or locale that does not match the account: set
  `ALEXA_MCP_STOREFRONT` to the Amazon site where the account was created, and
  `ALEXA_MCP_LOCALE` to its locale.
- A sign-in that hangs: press Ctrl-C; the command has no timeout of its own.

Report problems at <https://github.com/nabheet/alexa-home-mcp/issues>. <!-- pii-allow -->

## Development

```bash
npm ci
npm run check
npm run build
node dist/cli.js --version
```

`npm run check` runs typecheck, lint, and the vitest suite. The tests need no
Amazon account.

## Contributing

Issues and pull requests are welcome. Run `npm run check` before you open one.

## Releases (maintainers)

See [RELEASING.md](RELEASING.md).

## License

MIT license. See [LICENSE](LICENSE).
