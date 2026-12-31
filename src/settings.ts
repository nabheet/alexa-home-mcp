import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

export const ALLOWED_STOREFRONTS = [
  "amazon.com",
  "amazon.ca",
  "amazon.com.mx",
  "amazon.com.br",
  "amazon.co.uk",
  "amazon.de",
  "amazon.fr",
  "amazon.it",
  "amazon.es",
  "amazon.nl",
  "amazon.se",
  "amazon.pl",
  "amazon.com.be",
  "amazon.com.tr",
  "amazon.ae",
  "amazon.sa",
  "amazon.in",
  "amazon.co.jp",
  "amazon.com.au",
  "amazon.sg",
] as const;

export interface Settings {
  dataDir: string;
  storefront: string;
  locale: string;
  loginPort: number;
  readOnly: boolean;
}

export class SettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsError";
  }
}

export function systemLocale(): string {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale.replace("_", "-");
  return /^[a-z]{2}-[A-Z]{2}$/.test(locale) ? locale : "en-US";
}

export function parseSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  const dataDirRaw = env.ALEXA_MCP_DATA_DIR;
  let dataDir: string;
  if (dataDirRaw === undefined) {
    dataDir = join(homedir(), ".config", "alexa-home-mcp");
  } else {
    if (dataDirRaw.trim() === "" || dataDirRaw.includes("\0")) {
      throw new SettingsError("ALEXA_MCP_DATA_DIR must be a non-empty absolute path.");
    }
    if (!isAbsolute(dataDirRaw)) {
      throw new SettingsError("ALEXA_MCP_DATA_DIR must be an absolute path.");
    }
    dataDir = dataDirRaw;
  }

  const storefront = env.ALEXA_MCP_STOREFRONT ?? "amazon.com";
  if (!(ALLOWED_STOREFRONTS as readonly string[]).includes(storefront)) {
    throw new SettingsError(
      `ALEXA_MCP_STOREFRONT must be one of: ${ALLOWED_STOREFRONTS.join(", ")}.`,
    );
  }

  const locale = env.ALEXA_MCP_LOCALE ?? systemLocale();
  if (!/^[a-z]{2}-[A-Z]{2}$/.test(locale)) {
    throw new SettingsError("ALEXA_MCP_LOCALE must be a locale such as en-US.");
  }

  const portRaw = env.ALEXA_MCP_LOGIN_PORT;
  let loginPort = 3457;
  if (portRaw !== undefined) {
    if (!/^\d+$/.test(portRaw)) {
      throw new SettingsError("ALEXA_MCP_LOGIN_PORT must be an integer between 1 and 65535.");
    }
    const port = Number(portRaw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new SettingsError("ALEXA_MCP_LOGIN_PORT must be an integer between 1 and 65535.");
    }
    loginPort = port;
  }

  const readOnlyRaw = env.ALEXA_MCP_READ_ONLY;
  let readOnly = false;
  if (readOnlyRaw !== undefined) {
    if (readOnlyRaw === "1") {
      readOnly = true;
    } else if (readOnlyRaw === "0") {
      readOnly = false;
    } else {
      throw new SettingsError('ALEXA_MCP_READ_ONLY must be "1" or "0".');
    }
  }

  return { dataDir, storefront, locale, loginPort, readOnly };
}
