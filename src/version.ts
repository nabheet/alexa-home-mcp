import { readFileSync } from "node:fs";

function readVersion(): string {
  try {
    const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version !== "") {
      return parsed.version;
    }
  } catch {
    // Fall through to the placeholder version.
  }
  return "0.0.0";
}

export const VERSION = readVersion();
