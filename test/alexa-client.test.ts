import { describe, expect, it, vi } from "vitest";
import { AlexaClient, collectListPages } from "../src/alexa-client.ts";
import type { Settings } from "../src/settings.ts";

function settingsFor(): Settings {
  return {
    dataDir: "",
    storefront: "amazon.com",
    locale: "en-US",
    loginPort: 3457,
    readOnly: false,
  };
}

describe("collectListPages", () => {
  it("follows nextToken across pages in order", async () => {
    const requests: Array<string | undefined> = [];
    const items = await collectListPages(async (token) => {
      requests.push(token);
      if (token === undefined) {
        return { items: ["a", "b"], nextToken: "page-2" };
      }
      return { items: ["c"], nextToken: undefined };
    });
    expect(items).toEqual(["a", "b", "c"]);
    expect(requests).toEqual([undefined, "page-2"]);
  });

  it("stops after a page without nextToken", async () => {
    const items = await collectListPages(async () => ({ items: ["only"] }));
    expect(items).toEqual(["only"]);
  });

  it("throws when the server repeats a nextToken", async () => {
    await expect(
      collectListPages(async (token) => ({
        items: [`from-${token ?? "first"}`],
        nextToken: "same",
      })),
    ).rejects.toThrow("Alexa list paging returned a repeated nextToken; stopped.");
  });

  it("throws when pages exceed the page guard", async () => {
    let calls = 0;
    const fetchPage = async () => {
      calls += 1;
      return { items: [`item-${calls}`], nextToken: `token-${calls}` };
    };
    await expect(collectListPages(fetchPage)).rejects.toThrow(
      "List has more than 10000 items; paging stopped.",
    );
    expect(calls).toBe(100);
  });
});

describe("AlexaClient.getListItems paging requests", () => {
  it("posts limit 100 with the encoded list id and follows nextToken", async () => {
    const calls: Array<{ path: string; flags: Record<string, unknown> }> = [];
    const httpsGet = (
      path: string,
      callback: (error?: Error | null, body?: unknown) => void,
      flags: Record<string, unknown>,
    ) => {
      calls.push({ path, flags });
      if (calls.length === 1) {
        callback(null, {
          itemInfoList: [{ itemId: "i-1", itemName: "milk" }],
          nextToken: "tok-2",
        });
      } else {
        callback(null, {
          itemInfoList: [{ itemId: "i-2", itemName: "eggs" }],
        });
      }
    };
    const client = new AlexaClient(settingsFor());
    vi.spyOn(client, "getRemote").mockResolvedValue({ httpsGet } as never);

    const items = await client.getListItems("list/one");

    expect(items.map((item) => item.itemId)).toEqual(["i-1", "i-2"]);
    expect(calls.map((call) => call.path)).toEqual([
      "https://www.amazon.com/alexashoppinglists/api/v2/lists/list%2Fone/items/fetch?limit=100",
      "https://www.amazon.com/alexashoppinglists/api/v2/lists/list%2Fone/items/fetch?limit=100",
    ]);
    expect(calls[0].flags.method).toBe("POST");
    expect(JSON.parse(String(calls[0].flags.data))).toEqual({
      itemAttributesToProject: ["quantity", "note"],
    });
    expect(JSON.parse(String(calls[1].flags.data))).toEqual({
      itemAttributesToProject: ["quantity", "note"],
      nextToken: "tok-2",
    });
  });

  it("throws when a page has no itemInfoList", async () => {
    const httpsGet = (_path: string, callback: (error?: Error | null, body?: unknown) => void) => {
      callback(null, { message: "error" });
    };
    const client = new AlexaClient(settingsFor());
    vi.spyOn(client, "getRemote").mockResolvedValue({ httpsGet } as never);

    await expect(client.getListItems("list-1")).rejects.toThrow(
      "Alexa list fetch returned no item list.",
    );
  });
});
