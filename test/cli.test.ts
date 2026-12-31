import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/cli-main.ts";

describe("parseCommand", () => {
  it("defaults to serve", () => {
    expect(parseCommand([])).toEqual({ kind: "serve" });
  });

  it.each([
    [["serve"], { kind: "serve" }],
    [["auth"], { kind: "auth" }],
    [["--version"], { kind: "version" }],
    [["-v"], { kind: "version" }],
    [["--help"], { kind: "help" }],
    [["-h"], { kind: "help" }],
    [["help"], { kind: "help" }],
  ])("parses %j", (argv, expected) => {
    expect(parseCommand(argv)).toEqual(expected);
  });

  it("rejects an unknown command", () => {
    expect(parseCommand(["bogus"])).toEqual({ kind: "error", message: "Unknown command: bogus" });
  });

  it("rejects extra arguments", () => {
    expect(parseCommand(["serve", "extra"])).toEqual({
      kind: "error",
      message: "Unexpected argument: extra",
    });
    expect(parseCommand(["auth", "extra"])).toEqual({
      kind: "error",
      message: "Unexpected argument: extra",
    });
  });
});
