import { describe, expect, it } from "vitest";
import {
  extractGroupList,
  extractGroupMembers,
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

describe("group extraction", () => {
  it("reads the applianceGroups response shape", () => {
    const group = { name: "Downstairs", groupId: "group-1", applianceIds: ["a", "b"] };
    expect(extractGroupList({ applianceGroups: [group] })).toEqual([group]);
    expect(extractGroupMembers(group)).toEqual(["a", "b"]);
  });
});
