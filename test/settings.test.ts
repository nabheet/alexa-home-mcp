import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSettings, SettingsError } from "../src/settings.ts";

describe("parseSettings", () => {
  it("uses defaults when the environment is empty", () => {
    const settings = parseSettings({});
    expect(settings.dataDir.endsWith(join(".config", "alexa-home-mcp"))).toBe(true);
    expect(settings.storefront).toBe("amazon.com");
    expect(settings.locale).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
    expect(settings.loginPort).toBe(3457);
    expect(settings.readOnly).toBe(false);
  });

  it("derives the default locale from the system locale", () => {
    const system = Intl.DateTimeFormat().resolvedOptions().locale.replace("_", "-");
    const expected = /^[a-z]{2}-[A-Z]{2}$/.test(system) ? system : "en-US";
    expect(parseSettings({}).locale).toBe(expected);
  });

  it("reads all overrides", () => {
    const settings = parseSettings({
      ALEXA_MCP_DATA_DIR: "/tmp/alexa-home-mcp-settings-test",
      ALEXA_MCP_STOREFRONT: "amazon.de",
      ALEXA_MCP_LOCALE: "de-DE",
      ALEXA_MCP_LOGIN_PORT: "4000",
      ALEXA_MCP_READ_ONLY: "1",
    });
    expect(settings).toEqual({
      dataDir: "/tmp/alexa-home-mcp-settings-test",
      storefront: "amazon.de",
      locale: "de-DE",
      loginPort: 4000,
      readOnly: true,
    });
  });

  it("accepts the port boundaries", () => {
    expect(parseSettings({ ALEXA_MCP_LOGIN_PORT: "1" }).loginPort).toBe(1);
    expect(parseSettings({ ALEXA_MCP_LOGIN_PORT: "65535" }).loginPort).toBe(65535);
  });

  it("treats READ_ONLY=0 as disabled", () => {
    expect(parseSettings({ ALEXA_MCP_READ_ONLY: "0" }).readOnly).toBe(false);
  });

  it.each([
    ["relative path", { ALEXA_MCP_DATA_DIR: "relative/dir" }],
    ["empty path", { ALEXA_MCP_DATA_DIR: "" }],
    ["unknown storefront", { ALEXA_MCP_STOREFRONT: "example.com" }],
    ["malformed locale", { ALEXA_MCP_LOCALE: "english" }],
    ["non-numeric port", { ALEXA_MCP_LOGIN_PORT: "abc" }],
    ["trailing junk port", { ALEXA_MCP_LOGIN_PORT: "3457x" }],
    ["zero port", { ALEXA_MCP_LOGIN_PORT: "0" }],
    ["port above range", { ALEXA_MCP_LOGIN_PORT: "65536" }],
    ["invalid read-only value", { ALEXA_MCP_READ_ONLY: "true" }],
  ])("rejects %s", (_label, env) => {
    expect(() => parseSettings(env)).toThrow(SettingsError);
  });
});
