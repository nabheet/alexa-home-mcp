import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AlexaClient } from "../src/alexa-client.ts";
import { createServer } from "../src/server.ts";
import type { Settings } from "../src/settings.ts";

const READ_ONLY_TOOLS = [
  "alexa_echo_list_devices",
  "alexa_echo_read_volumes",
  "alexa_home_list_devices",
  "alexa_home_read_state",
  "alexa_home_list_groups",
  "alexa_routines_list",
  "alexa_lists_list",
  "alexa_list_read_items",
  "alexa_voice_history",
];

const WRITE_TOOLS = [
  "alexa_echo_set_volume",
  "alexa_echo_set_dnd",
  "alexa_routines_run",
  "alexa_list_add_item",
  "alexa_list_update_item",
  "alexa_voice_announce",
  "alexa_voice_speak_ssml",
  "alexa_voice_text_command",
];

const DESTRUCTIVE_TOOLS = ["alexa_list_remove_item"];

let dataDir = "";

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "alexa-home-mcp-server-"));
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

function settingsFor(overrides: Partial<Settings> = {}): Settings {
  return {
    dataDir,
    storefront: "amazon.com",
    locale: "en-US",
    loginPort: 3457,
    readOnly: false,
    ...overrides,
  };
}

async function withServer<T>(settings: Settings, run: (client: Client) => Promise<T>): Promise<T> {
  const server = createServer(settings, new AlexaClient(settings));
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "alexa-home-mcp-test", version: "0.0.0" });
  await client.connect(clientTransport);
  try {
    return await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

describe("server tool registration", () => {
  it("registers every read and write tool with correct annotations", async () => {
    await withServer(settingsFor(), async (client) => {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name).sort();
      expect(names).toEqual([...READ_ONLY_TOOLS, ...WRITE_TOOLS, ...DESTRUCTIVE_TOOLS].sort());
      for (const tool of tools) {
        expect(tool.description).toBeTruthy();
        const annotations = tool.annotations;
        expect(annotations).toBeDefined();
        if (READ_ONLY_TOOLS.includes(tool.name)) {
          expect(annotations?.readOnlyHint).toBe(true);
        } else {
          expect(annotations?.readOnlyHint).toBe(false);
          expect(annotations?.destructiveHint).toBe(DESTRUCTIVE_TOOLS.includes(tool.name));
        }
      }
    });
  });

  it("registers destructive delete tools only for list items", async () => {
    await withServer(settingsFor(), async (client) => {
      const { tools } = await client.listTools();
      for (const tool of tools) {
        if (DESTRUCTIVE_TOOLS.includes(tool.name)) {
          continue;
        }
        expect(tool.name).not.toMatch(/delete|remove|destroy/);
      }
    });
  });

  it("registers only read-only tools in read-only mode", async () => {
    await withServer(settingsFor({ readOnly: true }), async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([...READ_ONLY_TOOLS].sort());
      for (const tool of tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
      }
    });
  });

  it("returns a tool error when no session exists", async () => {
    await withServer(settingsFor(), async (client) => {
      const result = (await client.callTool({
        name: "alexa_echo_list_devices",
        arguments: {},
      })) as CallToolResult;
      expect(result.isError).toBe(true);
      const text = result.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("\n");
      expect(text).toContain("No Alexa session found");
      expect(text).toContain("alexa-home-mcp auth");
    });
  });

  it("returns a tool error for a write tool with no session", async () => {
    await withServer(settingsFor(), async (client) => {
      const result = (await client.callTool({
        name: "alexa_echo_set_volume",
        arguments: { device: "Kitchen", volume: 30 },
      })) as CallToolResult;
      expect(result.isError).toBe(true);
      const text = result.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("\n");
      expect(text).toContain("No Alexa session found");
    });
  });
});
