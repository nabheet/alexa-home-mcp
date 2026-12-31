import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AlexaClient } from "./alexa-client.ts";
import { runAuth } from "./auth.ts";
import { createServer } from "./server.ts";
import { parseSettings } from "./settings.ts";
import { VERSION } from "./version.ts";

const HELP = `alexa-home-mcp ${VERSION}

Usage:
  alexa-home-mcp [serve]   Start the MCP server over stdio (default)
  alexa-home-mcp auth      Sign in to Amazon through the local login proxy and save the session
  alexa-home-mcp --version Print the version
  alexa-home-mcp --help    Show this help

Environment:
  ALEXA_MCP_DATA_DIR    Session directory (default ~/.config/alexa-home-mcp)
  ALEXA_MCP_STOREFRONT  Amazon storefront (default amazon.com)
  ALEXA_MCP_LOCALE      Locale (default: system locale, else en-US)
  ALEXA_MCP_LOGIN_PORT  Login proxy port (default 3457)
  ALEXA_MCP_READ_ONLY   Set to 1 to register read-only tools only
`;

export type CliCommand =
  | { kind: "version" }
  | { kind: "help" }
  | { kind: "serve" }
  | { kind: "auth" }
  | { kind: "error"; message: string };

export function parseCommand(argv: string[]): CliCommand {
  const command = argv[0] ?? "serve";
  if (command === "--version" || command === "-v") {
    return { kind: "version" };
  }
  if (command === "--help" || command === "-h" || command === "help") {
    return { kind: "help" };
  }
  if (command !== "serve" && command !== "auth") {
    return { kind: "error", message: `Unknown command: ${command}` };
  }
  if (argv.length > 1) {
    return { kind: "error", message: `Unexpected argument: ${argv[1]}` };
  }
  return { kind: command };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const parsed = parseCommand(argv);
  if (parsed.kind === "version") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (parsed.kind === "help") {
    process.stdout.write(HELP);
    return;
  }
  if (parsed.kind === "error") {
    process.stderr.write(`${parsed.message}\n`);
    process.exitCode = 1;
    return;
  }

  const settings = parseSettings(process.env);
  if (parsed.kind === "auth") {
    await runAuth(settings);
    return;
  }
  const client = new AlexaClient(settings);
  const server = createServer(settings, client);
  const transport = new StdioServerTransport();
  transport.onclose = () => {
    client.close();
  };
  process.stdin.once("end", () => {
    void server.close().catch(() => undefined);
  });
  await server.connect(transport);
}
