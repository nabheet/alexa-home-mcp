import { chmod, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  loadSession,
  SESSION_BACKUP_FILE,
  SESSION_FILE,
  SessionError,
  saveSession,
} from "../src/session.ts";

function fakeRegistration(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    localCookie: "session-id=fake-cookie; csrf=fake-csrf",
    csrf: "fake-csrf",
    refreshToken: "fake-refresh-token",
    deviceSerial: "fake-device-serial",
    amazonPage: "amazon.com",
    macDms: {
      device_private_key: "fake-private-key",
      adp_token: "fake-adp-token",
    },
    dataVersion: 2,
    ...overrides,
  };
}

let dir = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "alexa-home-mcp-session-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("session storage", () => {
  it("returns null when no session file exists", async () => {
    expect(await loadSession(dir)).toBeNull();
  });

  it("saves a complete registration with mode 0600 and no temp files left", async () => {
    await saveSession(dir, fakeRegistration());
    const path = join(dir, SESSION_FILE);
    const mode = (await stat(path)).mode & 0o777;
    expect(mode).toBe(0o600);
    expect(await readdir(dir)).toEqual([SESSION_FILE]);
    const parsed = JSON.parse(await readFile(path, "utf8")) as {
      version: number;
      savedAt: string;
      registration: Record<string, unknown>;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(parsed.registration.csrf).toBe("fake-csrf");
  });

  it("keeps the previous session as a 0600 backup on replace", async () => {
    await saveSession(dir, fakeRegistration({ refreshToken: "first-refresh-token" }));
    await saveSession(dir, fakeRegistration({ refreshToken: "second-refresh-token" }));
    const backupPath = join(dir, SESSION_BACKUP_FILE);
    const backupMode = (await stat(backupPath)).mode & 0o777;
    expect(backupMode).toBe(0o600);
    const backup = JSON.parse(await readFile(backupPath, "utf8")) as {
      registration: Record<string, unknown>;
    };
    expect(backup.registration.refreshToken).toBe("first-refresh-token");
    const current = await loadSession(dir);
    expect(current?.registration.refreshToken).toBe("second-refresh-token");
  });

  it("loads a previously saved session", async () => {
    await saveSession(dir, fakeRegistration());
    const session = await loadSession(dir);
    expect(session?.version).toBe(1);
    expect(session?.registration.refreshToken).toBe("fake-refresh-token");
  });

  it.each([
    ["missing cookie", fakeRegistration({ localCookie: "" })],
    ["missing csrf", fakeRegistration({ csrf: "" })],
    ["missing refresh token", fakeRegistration({ refreshToken: undefined })],
    ["missing macDms", fakeRegistration({ macDms: undefined })],
    ["missing private key", fakeRegistration({ macDms: { adp_token: "fake-adp-token" } })],
    ["missing adp token", fakeRegistration({ macDms: { device_private_key: "fake-private-key" } })],
  ])("rejects saving an incomplete registration: %s", async (_label, registration) => {
    await expect(saveSession(dir, registration)).rejects.toBeInstanceOf(SessionError);
    expect(await readdir(dir)).toEqual([]);
  });

  it("does not overwrite a complete session with an incomplete registration", async () => {
    await saveSession(dir, fakeRegistration());
    const before = await readFile(join(dir, SESSION_FILE), "utf8");
    await expect(saveSession(dir, fakeRegistration({ macDms: undefined }))).rejects.toBeInstanceOf(
      SessionError,
    );
    expect(await readFile(join(dir, SESSION_FILE), "utf8")).toBe(before);
    expect(await readdir(dir)).toEqual([SESSION_FILE]);
  });

  it("keeps the existing session when a write fails", async () => {
    await saveSession(dir, fakeRegistration());
    const before = await readFile(join(dir, SESSION_FILE), "utf8");
    await chmod(dir, 0o500);
    try {
      await expect(
        saveSession(dir, fakeRegistration({ refreshToken: "new-refresh-token" })),
      ).rejects.toBeInstanceOf(SessionError);
    } finally {
      await chmod(dir, 0o700);
    }
    expect(await readFile(join(dir, SESSION_FILE), "utf8")).toBe(before);
  });

  it("rejects an incomplete session file on load", async () => {
    const payload = { version: 1, savedAt: "2026-01-01T00:00:00.000Z", registration: { csrf: "" } };
    await writeFile(join(dir, SESSION_FILE), JSON.stringify(payload));
    await chmod(join(dir, SESSION_FILE), 0o600);
    await expect(loadSession(dir)).rejects.toBeInstanceOf(SessionError);
  });

  it("rejects a corrupt session file on load", async () => {
    await writeFile(join(dir, SESSION_FILE), "{not json");
    await expect(loadSession(dir)).rejects.toBeInstanceOf(SessionError);
  });
});
