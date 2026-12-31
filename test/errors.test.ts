import { describe, expect, it } from "vitest";
import { sanitizeErrorMessage } from "../src/errors.ts";

describe("sanitizeErrorMessage", () => {
  it("redacts quoted JSON registration fields", () => {
    const message =
      'Failed with {"refreshToken":"fake-refresh","csrf":"fake-csrf","macDms":{"adp_token":"fake-adp","device_private_key":"fake-key"}}';
    const result = sanitizeErrorMessage(new Error(message));
    expect(result).toContain("[redacted]");
    expect(result).not.toContain("fake-refresh");
    expect(result).not.toContain("fake-csrf");
    expect(result).not.toContain("fake-adp");
    expect(result).not.toContain("fake-key");
  });

  it("redacts single-quoted registration fields", () => {
    const result = sanitizeErrorMessage("refreshToken='fake-single-secret'");
    expect(result).not.toContain("fake-single-secret");
  });

  it("redacts unquoted key-value pairs", () => {
    const result = sanitizeErrorMessage("refreshToken: fake-unquoted-secret");
    expect(result).not.toContain("fake-unquoted-secret");
  });

  it("redacts cookie header names and values", () => {
    const result = sanitizeErrorMessage(
      "Cookie: session-id=fake-session; session-id-time=fake-session-time; at-main=fake-at-main; csrf=fake-csrf",
    );
    expect(result).not.toContain("fake-session");
    expect(result).not.toContain("fake-at-main");
    expect(result).not.toContain("fake-csrf");
  });

  it("redacts storefront-suffixed cookie names", () => {
    const result = sanitizeErrorMessage(
      "Cookie: at-acbde=fake-at; sess-at-acbde=fake-sess-at; ubid-acbde=fake-ubid; x-acbde=fake-x; lc-acbde=fake-lc; x-wl-uid=fake-wl",
    );
    expect(result).not.toContain("fake-at");
    expect(result).not.toContain("fake-sess-at");
    expect(result).not.toContain("fake-ubid");
    expect(result).not.toContain("fake-x");
    expect(result).not.toContain("fake-lc");
    expect(result).not.toContain("fake-wl");
  });

  it("redacts snake-case token keys", () => {
    const result = sanitizeErrorMessage("access_token=fake-access refresh_token=fake-refresh");
    expect(result).not.toContain("fake-access");
    expect(result).not.toContain("fake-refresh");
  });

  it("redacts unquoted values with spaces to the end of the line", () => {
    const result = sanitizeErrorMessage("device_private_key: aa bb cc\ntrailing text");
    expect(result).not.toContain("aa bb cc");
    expect(result).not.toContain("bb");
    expect(result).toContain("trailing text");
  });

  it("caps long messages at 600 characters plus an ellipsis", () => {
    const result = sanitizeErrorMessage("a".repeat(700));
    expect(result.length).toBe(603);
    expect(result.endsWith("...")).toBe(true);
  });

  it("handles non-Error values and empty messages", () => {
    expect(sanitizeErrorMessage(42)).toBe("42");
    expect(sanitizeErrorMessage(new Error("   "))).toBe("Unknown error.");
  });
});
