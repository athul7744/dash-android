/// <reference types="vitest/globals" />

/** The server a user types in, and asking PowerSync before any data moves. */
import { checkSyncServer } from "@/lib/cloud-switch/check-sync-server";
import { readServerInput } from "@/lib/shared/server-config";

const good = { supabaseUrl: " https://abc.supabase.co/ ", publishableKey: " sb_publishable_x ", powersyncUrl: "xyz.powersync.journeyapps.com" };
const errorsOf = (input: Partial<typeof good>) => {
  const result = readServerInput({ ...good, ...input });
  return "errors" in result ? result.errors : {};
};

describe("readServerInput", () => {
  it("tidies what was pasted", () => {
    expect(readServerInput(good)).toEqual({ config: { supabaseUrl: "https://abc.supabase.co", publishableKey: "sb_publishable_x", powersyncUrl: "https://xyz.powersync.journeyapps.com" } });
  });
  it("refuses a secret key, new style or old, but takes the old public one", () => {
    const jwt = (role: string) => `h.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.s`;
    expect(errorsOf({ publishableKey: "sb_secret_abc" }).publishableKey).toMatch(/secret key/);
    expect(errorsOf({ publishableKey: jwt("service_role") }).publishableKey).toMatch(/secret key/);
    expect(errorsOf({ publishableKey: jwt("anon") })).toEqual({});
  });
  it("says what is wrong with each field", () => {
    expect(Object.keys(errorsOf({ supabaseUrl: "", publishableKey: "", powersyncUrl: "http://sync.example.com" }))).toEqual(["supabaseUrl", "powersyncUrl", "publishableKey"]);
    expect(errorsOf({ supabaseUrl: "https://supabase.com/dashboard/project/abc" }).supabaseUrl).toMatch(/dashboard/);
  });
});

describe("checkSyncServer", () => {
  const check = () => checkSyncServer("https://ps.example", "t");
  afterEach(() => vi.unstubAllGlobals());
  const answers = (status: number) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("passes when the stream opens, and hangs up", async () => {
    const fetch = answers(200);
    await check();
    expect(fetch.mock.calls[0][0]).toBe("https://ps.example/sync/stream");
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
  });
  it.each([[401, /connected to this Supabase/], [404, /Check its address/]])("explains a %i", async (status, message) => {
    answers(status);
    await expect(check()).rejects.toThrow(message);
  });
  it("explains an address that doesn't answer", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await expect(check()).rejects.toThrow(/Couldn't reach PowerSync/);
  });
});
