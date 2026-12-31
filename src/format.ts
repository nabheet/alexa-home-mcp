import type { ListV2 } from "alexa-remote2";

export const MAX_OUTPUT_CHARS = 4000;

export function capText(text: string, max = MAX_OUTPUT_CHARS): string {
  const trimmed = text.trimEnd();
  if (trimmed.length <= max) {
    return trimmed;
  }
  const marker = "\n... (truncated)";
  const room = Math.max(0, max - marker.length);
  return `${trimmed.slice(0, room)}${marker}`;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function textValue(value: unknown): string | undefined {
  const direct = asString(value);
  if (direct !== undefined) {
    return direct;
  }
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = asRecord(value);
  const text = asString(record.text);
  if (text !== undefined) {
    return text;
  }
  const nested = record.value;
  return nested === undefined || nested === value ? undefined : textValue(nested);
}

export function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "unknown";
  }
  if (typeof value === "string") {
    return value.trim() || "(empty)";
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    const shown = value.slice(0, 5).map((entry) => formatValue(entry));
    return `${shown.join(", ")}${value.length > 5 ? ", ..." : ""}`;
  }
  const record = asRecord(value);
  const entries = Object.entries(record)
    .filter(([, entry]) => entry !== null && entry !== undefined && typeof entry !== "object")
    .slice(0, 6);
  if (entries.length === 0) {
    return "(object)";
  }
  return entries.map(([key, entry]) => `${key}=${String(entry)}`).join(", ");
}

export function builtinListName(listType: string | undefined): string {
  switch (listType) {
    case "SHOP":
      return "Shopping";
    case "TODO":
      return "To Do";
    default:
      return listType ?? "";
  }
}

export function listDisplayName(list: ListV2): string {
  const name = asString(list.listName) ?? asString(builtinListName(list.listType));
  return name ?? list.listId;
}

export function listActiveCount(list: ListV2): number | undefined {
  const raw = asString(list.aggregatedAttributes?.totalActiveItemsCount);
  if (!raw) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const count = asRecord(parsed).count;
    return typeof count === "number" ? count : undefined;
  } catch {
    return undefined;
  }
}

export interface SmartHomeDeviceSummary {
  name: string;
  applianceId: string;
  endpointId: string;
  category: string;
  manufacturer: string;
  enabled: boolean | undefined;
}

export function summarizeSmartHomeDevice(item: unknown): SmartHomeDeviceSummary {
  const record = asRecord(item);
  const legacy = asRecord(record.legacyAppliance);
  const display = asRecord(record.displayCategories);
  const primary = asRecord(display.primary);
  const applianceTypes = Array.isArray(legacy.applianceTypes) ? legacy.applianceTypes : [];
  const category =
    asString(primary.value) ??
    asString(applianceTypes[0]) ??
    asString(legacy.endpointTypeId) ??
    "unknown";
  const name =
    asString(record.friendlyName) ??
    asString(legacy.friendlyName) ??
    asString(record.endpointId) ??
    asString(record.id) ??
    "(unnamed)";
  const applianceId =
    asString(legacy.applianceId) ??
    asString(record.entityId) ??
    asString(record.id) ??
    asString(record.endpointId) ??
    "";
  const endpointId =
    asString(record.endpointId) ?? asString(legacy.endpointId) ?? asString(record.id) ?? "";
  const manufacturer =
    textValue(record.manufacturer) ?? asString(legacy.manufacturerName) ?? "unknown";
  return {
    name,
    applianceId,
    endpointId,
    category,
    manufacturer,
    enabled: readEnabled(record, legacy),
  };
}

function readEnabled(
  record: Record<string, unknown>,
  legacy: Record<string, unknown>,
): boolean | undefined {
  if (typeof legacy.isEnabled === "boolean") {
    return legacy.isEnabled;
  }
  const enablement = record.enablement;
  if (typeof enablement === "string") {
    return enablement.toUpperCase() === "ENABLED";
  }
  const nested = textValue(enablement);
  if (nested !== undefined) {
    return nested.toUpperCase() === "ENABLED";
  }
  return undefined;
}

export function describeStateEntry(entry: unknown): string {
  const record = asRecord(entry);
  const entity = asRecord(record.entity);
  const entityId =
    asString(entity.entityId) ??
    asString(record.entityId) ??
    asString(entity.id) ??
    asString(record.id) ??
    "(unknown id)";
  const entityType = asString(entity.entityType) ?? asString(record.entityType);
  const label =
    [asString(record.namespace), asString(record.name)].filter(Boolean).join(" ") || "state";
  const value = formatValue(record.value ?? record.state ?? record.valueText);
  const id = entityType ? `${entityId} [${entityType}]` : entityId;
  return `${id}: ${label} = ${value}`;
}

export function describeStateError(entry: unknown): string {
  const record = asRecord(entry);
  const entity = asRecord(record.entity);
  const entityId =
    asString(entity.entityId) ?? asString(record.entityId) ?? asString(record.id) ?? "(unknown id)";
  const code = asString(record.code) ?? "ERROR";
  const message = asString(record.message);
  return `${entityId}: ${code}${message ? ` (${message})` : ""}`;
}

export interface StateResponse {
  states: unknown[];
  errors: unknown[];
}

export function readStateResponse(response: unknown): StateResponse {
  if (Array.isArray(response)) {
    return { states: response, errors: [] };
  }
  const record = asRecord(response);
  const hasStates = Array.isArray(record.deviceStates);
  const hasErrors = Array.isArray(record.errors);
  const message = asString(record.message);
  if (!hasStates && !hasErrors) {
    if (message !== undefined) {
      throw new Error(message);
    }
    throw new Error("Unexpected state response from Alexa.");
  }
  const states = hasStates ? (record.deviceStates as unknown[]) : [];
  const errors = hasErrors ? (record.errors as unknown[]) : [];
  if (message !== undefined && states.length === 0 && errors.length === 0) {
    throw new Error(message);
  }
  return { states, errors };
}

export function describeTrigger(trigger: unknown): string {
  const record = asRecord(trigger);
  const payload = asRecord(record.payload);
  const type = asString(record.type)?.replace(/^Alexa\.Trigger\./, "") ?? "trigger";
  const detail =
    asString(payload.utterance) ??
    asString(payload.value) ??
    asString(payload.scheduledTime) ??
    asString(payload.time) ??
    "";
  return detail ? `${type}: ${detail}` : type;
}

export function describeRoutineActions(sequence: unknown): string {
  const found: string[] = [];
  collectActions(asRecord(sequence).startNode ?? sequence, found, 0);
  if (found.length === 0) {
    return "no actions";
  }
  const shown = found.slice(0, 8);
  return `${shown.join(" -> ")}${found.length > shown.length ? " -> ..." : ""}`;
}

function collectActions(node: unknown, out: string[], depth: number): void {
  if (typeof node !== "object" || node === null || depth > 6 || out.length >= 12) {
    return;
  }
  const record = asRecord(node);
  const type = asString(record.type);
  if (type) {
    const payload = asRecord(record.operationPayload);
    const content = Array.isArray(payload.content) ? asRecord(payload.content[0]) : {};
    const detail =
      asString(payload.text) ??
      textValue(asRecord(content.speak).value) ??
      asString(payload.soundStringId) ??
      asString(payload.action) ??
      "";
    out.push(detail ? `${type} (${detail.slice(0, 50)})` : type);
  }
  const children = [record.nodesToExecute, record.nodes, record.subNodes, record.childNodes].find(
    (entry): entry is unknown[] => Array.isArray(entry),
  );
  if (children) {
    for (const child of children) {
      collectActions(child, out, depth + 1);
    }
  }
}

export function extractGroupList(result: unknown): unknown[] {
  if (Array.isArray(result)) {
    return result;
  }
  const record = asRecord(result);
  for (const key of ["applianceGroups", "groups", "groupList", "smarthomeGroups", "items"]) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}

export function extractGroupMembers(group: unknown): unknown[] {
  const record = asRecord(group);
  for (const key of ["members", "appliances", "deviceIds", "applianceIds", "entities"]) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}
