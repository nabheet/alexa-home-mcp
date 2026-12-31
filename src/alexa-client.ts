import type {
  AlexaRemoteOptions,
  AutomationRoutine,
  CustomerHistoryEntry,
  DeviceInfo,
  DevicesResponse,
  DeviceVolume,
  DeviceVolumesResponse,
  EntityType,
  GetCustomerHistoryRecordsOptions,
  ListItemV2,
  ListV2,
} from "alexa-remote2";
import AlexaRemote from "alexa-remote2";
import { asRecord, asString, listDisplayName } from "./format.ts";
import { isCompleteRegistration, loadSession, saveSession } from "./session.ts";
import type { Settings } from "./settings.ts";

const REQUEST_TIMEOUT_MS = 90_000;
const LIST_PAGE_LIMIT = 100;
const LIST_PAGE_MAX = 100;

export type ListPage<Item> = { items: Item[]; nextToken?: string };

export async function collectListPages<Item>(
  fetchPage: (nextToken: string | undefined) => Promise<ListPage<Item>>,
): Promise<Item[]> {
  const items: Item[] = [];
  const seenTokens = new Set<string>();
  let token: string | undefined;
  for (let page = 0; page < LIST_PAGE_MAX; page += 1) {
    const result = await fetchPage(token);
    items.push(...result.items);
    const next = result.nextToken;
    if (!next) {
      return items;
    }
    if (seenTokens.has(next)) {
      throw new Error("Alexa list paging returned a repeated nextToken; stopped.");
    }
    seenTokens.add(next);
    token = next;
  }
  throw new Error(`List has more than ${LIST_PAGE_MAX * LIST_PAGE_LIMIT} items; paging stopped.`);
}

type Callback<T> = (error?: Error | null, result?: T | null) => void;

function invoke<T>(
  start: (callback: Callback<T>) => void,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Alexa request timed out."));
      }
    }, timeoutMs);
    timer.unref();
    const done: Callback<T> = (error, result) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(new Error(error.message || "Alexa request failed."));
      } else {
        resolve(result as T);
      }
    };
    try {
      start(done);
    } catch (error) {
      done(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export class AlexaClient {
  private readonly settings: Settings;
  private initPromise: Promise<AlexaRemote> | null = null;
  private remote: AlexaRemote | null = null;
  private closed = false;
  private lastSavedRegistration = "";
  private savePromise: Promise<void> = Promise.resolve();

  constructor(settings: Settings) {
    this.settings = settings;
  }

  private async createRemote(): Promise<AlexaRemote> {
    const session = await loadSession(this.settings.dataDir);
    if (!session) {
      throw new Error("No Alexa session found. Run `alexa-home-mcp auth` to sign in.");
    }
    this.lastSavedRegistration = JSON.stringify(session.registration);
    const remote = new AlexaRemote();
    this.remote = remote;
    remote.on("cookie", () => {
      const registration: unknown = remote.cookieData;
      if (!isCompleteRegistration(registration)) {
        return;
      }
      let serialized: string;
      try {
        serialized = JSON.stringify(registration);
      } catch {
        return;
      }
      this.savePromise = this.savePromise.then(async () => {
        if (serialized === this.lastSavedRegistration) {
          return;
        }
        try {
          await saveSession(this.settings.dataDir, registration);
          this.lastSavedRegistration = serialized;
        } catch {
          process.stderr.write("alexa-home-mcp: could not update the session file\n");
        }
      });
    });
    const options: AlexaRemoteOptions = {
      cookie: session.registration,
      amazonPage: this.settings.storefront,
      acceptLanguage: this.settings.locale,
      // Refresh the cookie on the library's 4-day timer while the server runs.
      cookieRefreshInterval: 4 * 24 * 60 * 60 * 1000,
      usePushConnection: false,
      bluetooth: false,
      notifications: false,
    };
    try {
      await invoke<undefined>((callback) => {
        remote.init(options, callback);
      });
    } catch (error) {
      remote.stop();
      this.remote = null;
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not initialize the Alexa session: ${message}`);
    }
    if (this.closed) {
      remote.stop();
      this.remote = null;
      throw new Error("Alexa client is closed.");
    }
    return remote;
  }

  close(): void {
    this.closed = true;
    this.remote?.stop();
    this.remote = null;
  }

  async getRemote(): Promise<AlexaRemote> {
    if (this.closed) {
      throw new Error("Alexa client is closed.");
    }
    if (!this.initPromise) {
      this.initPromise = this.createRemote().catch((error: unknown) => {
        this.initPromise = null;
        throw error;
      });
    }
    return this.initPromise;
  }

  async getDevices(): Promise<DeviceInfo[]> {
    const remote = await this.getRemote();
    const response = await invoke<DevicesResponse>((callback) => remote.getDevices(callback));
    return response?.devices ?? [];
  }

  async resolveEcho(ref: string): Promise<DeviceInfo> {
    const devices = await this.getDevices();
    const key = ref.trim().toLowerCase();
    const matches = devices.filter(
      (device) =>
        device.accountName?.trim().toLowerCase() === key ||
        device.serialNumber?.trim().toLowerCase() === key,
    );
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length > 1) {
      throw new Error(
        `Echo name "${ref}" is ambiguous (${matches.map((device) => device.serialNumber).join(", ")}). Use the serial number instead.`,
      );
    }
    const known = devices
      .map((device) => asString(device.accountName) ?? asString(device.serialNumber))
      .filter((name): name is string => Boolean(name))
      .sort((a, b) => a.localeCompare(b));
    throw new Error(
      `Unknown Echo device "${ref}". Known Echo devices: ${known.length ? known.join(", ") : "(none)"}.`,
    );
  }

  async getVolumes(): Promise<DeviceVolume[]> {
    const remote = await this.getRemote();
    const response = await invoke<DeviceVolumesResponse>((callback) =>
      remote.getAllDeviceVolumes(callback),
    );
    return response?.volumes ?? [];
  }

  async getSmartHomeDevices(): Promise<unknown[]> {
    const remote = await this.getRemote();
    const items = await invoke<unknown[]>((callback) => remote.getSmarthomeDevicesV2(callback));
    return Array.isArray(items) ? items : [];
  }

  async queryState(ids: string[], entityType: EntityType): Promise<unknown> {
    const remote = await this.getRemote();
    return invoke<unknown>((callback) => {
      remote.querySmarthomeDevices(ids, entityType, callback);
    });
  }

  async getSmartHomeGroups(): Promise<unknown> {
    const remote = await this.getRemote();
    return invoke<unknown>((callback) => remote.getSmarthomeGroups(callback));
  }

  async getRoutines(): Promise<AutomationRoutine[]> {
    const remote = await this.getRemote();
    const response = await invoke<unknown>((callback) => remote.getAutomationRoutines(callback));
    if (Array.isArray(response)) {
      return response as AutomationRoutine[];
    }
    const record = asRecord(response);
    for (const key of ["routines", "automations", "automationRoutines"]) {
      const value = record[key];
      if (Array.isArray(value)) {
        return value as AutomationRoutine[];
      }
    }
    return [];
  }

  async resolveRoutine(ref: string): Promise<AutomationRoutine> {
    const routines = await this.getRoutines();
    const key = ref.trim().toLowerCase();
    const matches = routines.filter(
      (routine) =>
        asString(routine.name)?.toLowerCase() === key ||
        asString(routine.automationId)?.toLowerCase() === key,
    );
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length > 1) {
      throw new Error(
        `Routine name "${ref}" is ambiguous. Use the automationId: ${matches.map((routine) => routine.automationId).join(", ")}.`,
      );
    }
    const known = routines
      .map((routine) => asString(routine.name) ?? asString(routine.automationId))
      .filter((name): name is string => Boolean(name))
      .sort((a, b) => a.localeCompare(b));
    throw new Error(
      `Unknown routine "${ref}". Known routines: ${known.length ? known.join(", ") : "(none)"}.`,
    );
  }

  async getLists(): Promise<ListV2[]> {
    const remote = await this.getRemote();
    const lists = await invoke<ListV2[]>((callback) => remote.getListsV2(callback));
    return Array.isArray(lists) ? lists : [];
  }

  async resolveList(ref: string): Promise<ListV2> {
    const lists = await this.getLists();
    const key = ref.trim().toLowerCase();
    const matches = lists.filter(
      (list) =>
        list.listId?.trim().toLowerCase() === key || listDisplayName(list).toLowerCase() === key,
    );
    if (matches.length === 1) {
      return matches[0];
    }
    if (matches.length > 1) {
      throw new Error(
        `List name "${ref}" is ambiguous: ${matches.map((list) => list.listId).join(", ")}.`,
      );
    }
    const known = lists.map(listDisplayName).filter((name) => name !== "");
    throw new Error(
      `Unknown list "${ref}". Known lists: ${known.length ? known.join(", ") : "(none)"}.`,
    );
  }

  async getListItems(listId: string): Promise<ListItemV2[]> {
    const remote = await this.getRemote();
    return collectListPages(async (nextToken) => {
      const payload: { itemAttributesToProject: string[]; nextToken?: string } = {
        itemAttributesToProject: ["quantity", "note"],
      };
      if (nextToken) {
        payload.nextToken = nextToken;
      }
      const response = await invoke<Record<string, unknown>>((callback) =>
        remote.httpsGet(
          `https://www.${this.settings.storefront}/alexashoppinglists/api/v2/lists/${encodeURIComponent(listId)}/items/fetch?limit=${LIST_PAGE_LIMIT}`,
          callback,
          { method: "POST", data: JSON.stringify(payload) },
        ),
      );
      const record = asRecord(response);
      if (!Array.isArray(record.itemInfoList)) {
        throw new Error("Alexa list fetch returned no item list.");
      }
      return {
        items: record.itemInfoList as ListItemV2[],
        nextToken: asString(record.nextToken),
      };
    });
  }

  async addListItem(listId: string, value: string): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => remote.addListItem(listId, { value }, callback));
  }

  async updateListItem(
    listId: string,
    itemId: string,
    options: { value: string; version: number; completed?: boolean },
  ): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => remote.updateListItem(listId, itemId, options, callback));
  }

  async deleteListItem(listId: string, itemId: string, version: number): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) =>
      remote.deleteListItem(listId, itemId, { version }, callback),
    );
  }

  async getHistory(options: GetCustomerHistoryRecordsOptions): Promise<CustomerHistoryEntry[]> {
    const remote = await this.getRemote();
    const entries = await invoke<CustomerHistoryEntry[]>((callback) =>
      remote.getCustomerHistoryRecords(options, callback),
    );
    return Array.isArray(entries) ? entries : [];
  }

  async sendSequence(
    device: DeviceInfo,
    command: "announcement" | "ssml" | "textCommand",
    value: string,
  ): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => {
      remote.sendSequenceCommand(device, command, value, callback);
    });
  }

  async setVolume(device: DeviceInfo, volume: number): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => remote.sendMessage(device, "volume", volume, callback));
  }

  async setDoNotDisturb(device: DeviceInfo, enabled: boolean): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => remote.setDoNotDisturb(device, enabled, callback));
  }

  async runRoutine(routine: AutomationRoutine, device: DeviceInfo): Promise<void> {
    const remote = await this.getRemote();
    await invoke<unknown>((callback) => remote.executeAutomationRoutine(device, routine, callback));
  }
}
