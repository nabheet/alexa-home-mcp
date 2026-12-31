import { randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import type { FormerRegistrationData } from "alexa-remote2";

export const SESSION_FILE = "session.json";
export const SESSION_BACKUP_FILE = "session.json.bak";

export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionError";
  }
}

export interface SessionFile {
  version: 1;
  savedAt: string;
  registration: FormerRegistrationData;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function isCompleteRegistration(value: unknown): value is FormerRegistrationData {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const registration = value as Record<string, unknown>;
  const macDms = registration.macDms;
  if (typeof macDms !== "object" || macDms === null) {
    return false;
  }
  const keys = macDms as Record<string, unknown>;
  return (
    nonEmptyString(registration.localCookie) &&
    nonEmptyString(registration.csrf) &&
    nonEmptyString(registration.refreshToken) &&
    nonEmptyString(keys.device_private_key) &&
    nonEmptyString(keys.adp_token)
  );
}

function isErrno(error: unknown, code: string): boolean {
  return (
    typeof error === "object" && error !== null && (error as NodeJS.ErrnoException).code === code
  );
}

async function readExisting(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    return isErrno(error, "ENOENT") ? null : Promise.reject(error);
  }
}

async function writeAtomic(dir: string, target: string, content: string): Promise<void> {
  const temp = join(dir, `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(temp, "wx", 0o600);
    await handle.writeFile(content, "utf8");
    await handle.sync();
    await handle.close();
    handle = null;
    await chmod(temp, 0o600);
    await rename(temp, target);
  } catch {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
    await unlink(temp).catch(() => undefined);
    throw new SessionError("Could not write the session file.");
  }
}

export async function loadSession(dataDir: string): Promise<SessionFile | null> {
  let raw: string;
  try {
    raw = await readFile(join(dataDir, SESSION_FILE), "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT")) {
      return null;
    }
    throw new SessionError("Could not read the session file.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SessionError("Session file is not valid JSON. Run `alexa-home-mcp auth` again.");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new SessionError("Session file is incomplete. Run `alexa-home-mcp auth` again.");
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1 || !isCompleteRegistration(record.registration)) {
    throw new SessionError("Session file is incomplete. Run `alexa-home-mcp auth` again.");
  }
  return {
    version: 1,
    savedAt: typeof record.savedAt === "string" ? record.savedAt : "",
    registration: record.registration,
  };
}

export async function saveSession(dataDir: string, registration: unknown): Promise<void> {
  if (!isCompleteRegistration(registration)) {
    throw new SessionError("Refusing to save an incomplete Alexa registration.");
  }
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const sessionPath = join(dataDir, SESSION_FILE);
  const backupPath = join(dataDir, SESSION_BACKUP_FILE);
  try {
    const existing = await readExisting(sessionPath);
    if (existing !== null) {
      await writeAtomic(dataDir, backupPath, existing);
    }
  } catch (error) {
    if (error instanceof SessionError) {
      throw error;
    }
    throw new SessionError("Could not back up the previous session file.");
  }
  const payload: SessionFile = {
    version: 1,
    savedAt: new Date().toISOString(),
    registration,
  };
  await writeAtomic(dataDir, sessionPath, `${JSON.stringify(payload, null, 2)}\n`);
}
