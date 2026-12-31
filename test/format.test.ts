import type { ListV2 } from "alexa-remote2";
import { describe, expect, it } from "vitest";
import {
  extractGroupList,
  extractGroupMembers,
  listDisplayName,
  readStateResponse,
  summarizeSmartHomeDevice,
  textValue,
} from "../src/format.ts";

describe("textValue", () => {
  it("reads plain strings and nested text values", () => {
    expect(textValue("Acme")).toBe("Acme");
    expect(textValue({ text: "Nested" })).toBe("Nested");
    expect(textValue({ value: { text: "Deep" } })).toBe("Deep");
  });

  it("returns undefined for missing or empty values", () => {
    expect(textValue(undefined)).toBeUndefined();
    expect(textValue(null)).toBeUndefined();
    expect(textValue({})).toBeUndefined();
    expect(textValue({ value: {} })).toBeUndefined();
  });
});

describe("summarizeSmartHomeDevice", () => {
  it("reads the GraphQL endpoint shape", () => {
    const summary = summarizeSmartHomeDevice({
      endpointId: "amzn1.alexa.endpoint.example",
      friendlyName: "Living Room Lamp",
      displayCategories: { primary: { value: "LIGHT" } },
      legacyAppliance: {
        applianceId: "appliance-example",
        manufacturerName: "Example Maker",
        isEnabled: true,
      },
      manufacturer: { value: { text: "Example Maker" } },
      enablement: "ENABLED",
    });
    expect(summary).toEqual({
      name: "Living Room Lamp",
      applianceId: "appliance-example",
      endpointId: "amzn1.alexa.endpoint.example",
      category: "LIGHT",
      manufacturer: "Example Maker",
      enabled: true,
    });
  });

  it("handles missing manufacturer and enablement without throwing", () => {
    const summary = summarizeSmartHomeDevice({ endpointId: "endpoint-only" });
    expect(summary.name).toBe("endpoint-only");
    expect(summary.manufacturer).toBe("unknown");
    expect(summary.enabled).toBeUndefined();
  });
});

describe("listDisplayName", () => {
  it("falls back to the listId when name and type are missing", () => {
    expect(listDisplayName({ listId: "list-1" } as unknown as ListV2)).toBe("list-1");
  });

  it("prefers listName and maps built-in list types", () => {
    expect(listDisplayName({ listId: "list-2", listName: "Groceries" } as unknown as ListV2)).toBe(
      "Groceries",
    );
    expect(listDisplayName({ listId: "list-3", listType: "SHOP" } as unknown as ListV2)).toBe(
      "Shopping",
    );
  });
});

describe("readStateResponse", () => {
  it("throws on an error body with no states or errors", () => {
    expect(() =>
      readStateResponse({ message: "Too many requests. Try again in some time." }),
    ).toThrow("Too many requests");
  });

  it("reads deviceStates and errors arrays", () => {
    const states = [{ name: "power", value: "ON" }];
    const errors = [{ code: "ENDPOINT_UNREACHABLE" }];
    expect(readStateResponse({ deviceStates: states, errors })).toEqual({ states, errors });
  });
});

describe("group extraction", () => {
  it("reads the applianceGroups response shape", () => {
    const group = { name: "Downstairs", groupId: "group-1", applianceIds: ["a", "b"] };
    expect(extractGroupList({ applianceGroups: [group] })).toEqual([group]);
    expect(extractGroupMembers(group)).toEqual(["a", "b"]);
  });
});
