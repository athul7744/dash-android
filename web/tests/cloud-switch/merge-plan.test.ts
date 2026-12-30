/// <reference types="vitest/globals" />

/**
 * Moving a device's rows into an account. A mistake here loses or doubles real
 * data, so each rule is checked against rows shaped like the app writes them.
 */
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: vi.fn() }));

import { LexoRank } from "lexorank";

import { hourKey, planMerge, SYNCED_TABLES, type AccountRows, type DeviceRows, type Row, type Winner } from "@/lib/cloud-switch/merge-plan";
import { systemPageId } from "@/lib/notes/system-pages";

const DEVICE = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "22222222-2222-4222-8222-222222222222";
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cloudId = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rank = LexoRank.middle().format();

function device(rows: Partial<Record<keyof DeviceRows, Record<string, unknown>[]>> = {}): DeviceRows {
  return Object.fromEntries(SYNCED_TABLES.map((t) => [t, (rows[t] ?? []).map((r) => ({ user_id: DEVICE, ...r }) as unknown as Row)])) as DeviceRows;
}
function account(rows: Partial<Record<keyof DeviceRows, Record<string, unknown>[]>> = {}): AccountRows {
  const tables = Object.fromEntries(SYNCED_TABLES.map((t) => [t, (rows[t] ?? []).map((r) => ({ user_id: ACCOUNT, ...r }))])) as unknown as DeviceRows;
  return { ...tables, total: 1 };
}
const plan = (d: DeviceRows, a: AccountRows, winner: Winner = "account") => planMerge(d, a, { from: DEVICE, to: ACCOUNT }, winner);
const journal = (userId: string, day: string, extra = {}) => ({ id: systemPageId(userId, "journal", day), title: `Journal · ${day}`, properties: JSON.stringify({ kind: "journal", key: day }), ...extra });

describe("planMerge", () => {
  it("gives every row to the account and keeps all of them when it is empty", () => {
    const { rows, summary } = plan(
      device({
        tasks: [{ id: id(1), title: "T" }],
        tags: [{ id: id(2), name: "Travel" }],
        attachments: [{ id: id(3), file_path: `${DEVICE}/${id(1)}/x.png`, sync_state: "synced" }],
      }),
      account(),
    );
    expect(rows.tasks[0]).toMatchObject({ id: id(1), user_id: ACCOUNT });
    expect(rows.tags).toHaveLength(1);
    expect(rows.attachments[0]).toMatchObject({ file_path: `${ACCOUNT}/${id(1)}/x.png`, sync_state: "pending" });
    expect(summary.conflicts).toEqual({ ratings: 0, hours: 0, items: 0 });
  });

  it("joins a tag of the same name and repoints everything that used it", () => {
    const { rows, standIns, summary } = plan(
      device({
        tags: [{ id: id(1), name: "travel " }],
        blocks: [{ id: id(5), page_id: id(6), type: "query", content: `{"tag":"${id(1)}"}`, sort_rank: rank }],
        entity_tags: [{ id: id(3), entity_id: id(4), entity_kind: "task", tag_id: id(1) }],
      }),
      account({ tags: [{ id: cloudId(1), name: "Travel" }] }),
    );
    expect(rows.tags).toEqual([]);
    expect(standIns.tags.map((t) => t.id)).toEqual([cloudId(1)]);
    expect(rows.entity_tags[0].tag_id).toBe(cloudId(1));
    expect(rows.entity_tags[0].id).not.toBe(id(3));
    expect(rows.blocks[0].content).toBe(`{"tag":"${cloudId(1)}"}`);
    expect(summary.joined.tags).toEqual(["travel "]);
  });

  it("joins a folder of the same name in the same place, parents first, and refiles its notes", () => {
    const { rows, standIns } = plan(
      device({
        folders: [
          { id: id(3), name: "Trips", parent_id: id(2) },
          { id: id(2), name: "Plans", parent_id: id(1) },
          { id: id(1), name: "work " },
          { id: id(4), name: "Plans" },
        ],
        pages: [{ id: id(5), title: "A", folder_id: id(2) }, { id: id(6), title: "B", folder_id: id(3) }],
      }),
      account({ folders: [{ id: cloudId(1), name: "Work" }, { id: cloudId(2), name: "Plans", parent_id: cloudId(1) }] }),
    );
    // The other "Plans" is at the top level, so it is another folder.
    expect(rows.folders.map((r) => [r.id, r.parent_id ?? null])).toEqual([[id(4), null], [id(3), cloudId(2)]]);
    expect(standIns.folders.map((r) => r.id).sort()).toEqual([cloudId(1), cloudId(2)]);
    expect(rows.pages.map((r) => r.folder_id)).toEqual([cloudId(2), id(3)]);
  });

  it("collapses two links to what became one tag", () => {
    const { rows } = plan(
      device({
        tags: [{ id: id(1), name: "Travel" }, { id: id(2), name: "travel" }],
        entity_tags: [{ id: id(3), entity_id: id(9), tag_id: id(1) }, { id: id(4), entity_id: id(9), tag_id: id(2) }],
      }),
      account({ tags: [{ id: cloudId(1), name: "Travel" }] }),
    );
    expect(rows.entity_tags).toHaveLength(1);
  });

  it("leaves out activities and moods the server would refuse, and names moods that differ", () => {
    const { rows, summary } = plan(
      device({
        activity_types: [{ id: id(1), name: "Coding" }, { id: id(2), name: "Reading" }],
        moods: [{ id: id(3), value: 1, label: "Rough" }, { id: id(4), value: 6, label: "Best" }],
      }),
      account({ activity_types: [{ id: cloudId(1), name: "Coding" }], moods: [{ id: cloudId(3), value: 1, label: "Awful" }] }),
    );
    expect(rows.activity_types.map((r) => r.name)).toEqual(["Reading"]);
    expect(rows.moods.map((r) => r.value)).toEqual([6]);
    expect(summary.renamedMoods).toEqual([{ from: "Rough", to: "Awful" }]);
  });

  it("moves a journal day to the account's page id, with its links", () => {
    const from = systemPageId(DEVICE, "journal", "2026-12-27");
    const to = systemPageId(ACCOUNT, "journal", "2026-12-27");
    const { rows } = plan(
      device({
        pages: [journal(DEVICE, "2026-12-27")],
        blocks: [{ id: id(1), page_id: from, type: "paragraph", content: "{}", sort_rank: rank }],
        tasks: [{ id: id(2), title: `See [[${from}]]` }],
        edges: [{ id: id(3), source_block_id: id(2), target_id: from, type: "ref" }],
      }),
      account(),
    );
    expect(rows.pages[0].id).toBe(to);
    expect(rows.blocks[0].page_id).toBe(to);
    expect(rows.tasks[0].title).toBe(`See [[${to}]]`);
    expect(rows.edges[0].target_id).toBe(to);
  });

  it("puts this device's entry under the account's when both wrote on a day", () => {
    const from = systemPageId(DEVICE, "journal", "2026-12-27");
    const to = systemPageId(ACCOUNT, "journal", "2026-12-27");
    const { rows, summary } = plan(
      device({
        pages: [journal(DEVICE, "2026-12-27")],
        blocks: [
          { id: id(2), page_id: from, type: "paragraph", content: "{}", sort_rank: LexoRank.middle().genNext().format() },
          { id: id(1), page_id: from, type: "paragraph", content: "{}", sort_rank: rank },
        ],
      }),
      account({ pages: [{ id: to, title: "Journal" }], blocks: [{ id: cloudId(9), page_id: to, type: "paragraph", content: "{}", sort_rank: rank }] }),
    );
    expect(rows.pages).toEqual([]);
    expect(rows.blocks.map((b) => b.id)).toEqual([id(1), id(2)]);
    expect(String(rows.blocks[0].sort_rank) > rank).toBe(true);
    expect(String(rows.blocks[1].sort_rank) > String(rows.blocks[0].sort_rank)).toBe(true);
    expect(summary.sharedJournalDays).toBe(1);
  });

  it("settles a day and an hour both have by the user's choice", () => {
    const d = device({
      daily_ratings: [{ id: id(1), rating_date: "2026-12-26", score: 2 }, { id: id(2), rating_date: "2026-12-25", score: 4 }],
      time_logs: [{ id: id(3), start_timestamp: "2026-12-26T09:00:00.000Z", activity_name: "Coding" }],
    });
    const a = account({
      daily_ratings: [{ id: cloudId(1), rating_date: "2026-12-26", score: 5 }, { id: cloudId(2), rating_date: "2026-12-25", score: 4 }],
      time_logs: [{ id: cloudId(3), start_timestamp: "2026-12-26T09:00:00+00:00", activity_name: "Admin" }],
    });
    const cloudWins = plan(d, a);
    expect(cloudWins.summary.conflicts).toEqual({ ratings: 1, hours: 1, items: 0 });
    expect(cloudWins.rows.daily_ratings).toEqual([]);
    expect(cloudWins.rows.time_logs).toEqual([]);
    // The account's stay readable here before the first download.
    expect(cloudWins.standIns.daily_ratings.map((r) => r.score)).toEqual([5, 4]);
    expect(cloudWins.standIns.time_logs.map((r) => r.activity_name)).toEqual(["Admin"]);

    const deviceWins = plan(d, a, "device");
    expect(deviceWins.rows.daily_ratings).toEqual([expect.objectContaining({ id: cloudId(1), score: 2 })]);
    expect(deviceWins.standIns.daily_ratings.map((r) => r.score)).toEqual([4]);
    expect(deviceWins.rows.time_logs).toEqual([expect.objectContaining({ id: cloudId(3), activity_name: "Coding" })]);
  });

  it("keeps both notes that share a title, under different ones", () => {
    const { rows, summary } = plan(
      device({ pages: [{ id: id(1), title: "Ideas", properties: "{}" }, { id: id(2), title: "Other", properties: "{}" }] }),
      account({ pages: [{ id: cloudId(1), title: "ideas" }, { id: cloudId(2), title: "Ideas (this device)" }] }),
    );
    expect(rows.pages.map((p) => p.title)).toEqual(["Ideas (this device 2)", "Other"]);
    expect(summary.renamedNotes).toEqual(["Ideas"]);
  });

  it("joins a property only when the account's has every option", () => {
    const d = device({
      property_definitions: [
        { id: id(1), name: "Status", type: "select", config: '{"options":["Open"]}' },
        { id: id(2), name: "Stage", type: "select", config: '{"options":["New"]}' },
      ],
      pages: [{ id: id(3), title: "N", properties: `{"custom":{"${id(1)}":"Open"}}` }],
    });
    const { rows } = plan(d, account({
      property_definitions: [
        { id: cloudId(1), name: "status", type: "select", config: '{"options":["Open","Done"]}'  },
        { id: cloudId(2), name: "Stage", type: "select", config: '{"options":["Old"]}'  },
      ],
    }));
    expect(rows.property_definitions.map((r) => r.id)).toEqual([id(2)]);
    expect(rows.pages[0].properties).toBe(`{"custom":{"${cloudId(1)}":"Open"}}`);
  });

  describe("rows both sides have under one id, after a restore or a move to a copy", () => {
    const page = systemPageId(ACCOUNT, "journal", "2026-12-27");
    const rows = {
      pages: [journal(ACCOUNT, "2026-12-27"), { id: id(1), title: "Ideas", properties: '{"a":1,"b":[{"x":1,"y":2}]}', updated_at: "2026-12-01T00:00:00Z" }],
      blocks: [{ id: id(2), page_id: page, type: "paragraph", content: '{"t":"hi"}', sort_rank: rank }],
      tasks: [{ id: id(3), title: "T", due_date: "2026-12-27T00:00:00Z", link: null }],
      tags: [{ id: id(4), name: "Travel" }],
      attachments: [{ id: id(5), file_path: "p", sync_state: "pending" }],
      activity_types: [{ id: id(6), name: "Coding" }],
      moods: [{ id: id(7), value: 1, label: "Low" }],
      time_logs: [{ id: id(8), start_timestamp: "2026-12-26 09:00:00Z", activity_name: "Coding" }],
    };
    // As the server spells the same values.
    const spelled = {
      ...rows,
      pages: [rows.pages[0], { ...rows.pages[1], properties: '{"b": [{"y": 2, "x": 1}], "a": 1}', updated_at: "2026-12-02T00:00:00+00:00" }],
      tasks: [{ ...rows.tasks[0], due_date: "2026-12-27T00:00:00+00:00" }],
      attachments: [{ ...rows.attachments[0], sync_state: "synced" }],
    };
    const own = (winner: Winner, a: AccountRows) => planMerge(device(rows), a, { from: ACCOUNT, to: ACCOUNT }, winner);

    it("uploads nothing and asks nothing when they are equal, whoever wins", () => {
      for (const winner of ["account", "device"] as const) {
        const { rows: up, standIns, summary } = own(winner, account(spelled));
        expect(Object.values(up).flat()).toEqual([]);
        expect(Object.values(standIns).flat()).toHaveLength(9);
        expect(standIns.attachments[0].sync_state).toBe("synced");
        expect(summary).toMatchObject({ conflicts: { items: 0, hours: 0, ratings: 0 }, renamedNotes: [], sharedJournalDays: 0 });
      }
    });

    it("lets the user choose between two versions of an item", () => {
      const edited = account({ ...spelled, tasks: [{ ...spelled.tasks[0], title: "Newer" }], blocks: [{ ...rows.blocks[0], content: '{"t":"new"}' }] });
      const accountWins = own("account", edited);
      expect(accountWins.summary.conflicts.items).toBe(2);
      expect(accountWins.rows.tasks).toEqual([]);
      expect(accountWins.standIns.tasks[0].title).toBe("Newer");
      const deviceWins = own("device", edited);
      expect(deviceWins.rows.tasks.map((t) => [t.id, t.title])).toEqual([[id(3), "T"]]);
      expect(deviceWins.rows.blocks.map((b) => [b.id, b.sort_rank])).toEqual([[id(2), rank]]);
      expect(deviceWins.standIns.tasks).toEqual([]);
    });

    it("keeps an activity under both names when one side renamed it", () => {
      const { rows: up } = own("account", account({ ...spelled, activity_types: [{ id: id(6), name: "Programming" }] }));
      expect(up.activity_types.map((a) => a.name)).toEqual(["Coding"]);
      expect(up.activity_types[0].id).not.toBe(id(6));
    });
  });

  describe("encrypted text", () => {
    const bytes = (n: number) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i * 7) % 256)).toString("base64");
    const aKey = (n: string, extra = {}) => ({ id: n, purpose: "notes", wrapped_key: "b2xk", kdf: '{"salt":"c2FsdA=="}', version: 1, ...extra });
    const item = (n: string, pageId: string, keyId: string, extra = {}) => ({ id: n, item_type: "note", item_id: pageId, key_id: keyId, version: 1, data: bytes(48), ...extra });
    const locked = '{"encrypted":true}';

    it("moves keys and text to the account without changing a byte, while other ids change", () => {
      const data = bytes(3 * 256 * 40); // every base64 character, but never a dash, so nothing in it looks like an id
      const day = journal(DEVICE, "2026-12-27");
      const { rows } = plan(
        device({
          pages: [day, { id: id(1), title: "Secret", properties: locked }],
          encryption_keys: [aKey(id(2))],
          encrypted_items: [item(id(3), id(1), id(2), { data })],
        }),
        account(),
      );
      expect(new Set(data.replaceAll("=", "")).size).toBe(64);
      expect(rows.pages[0].id).not.toBe(day.id);
      expect(rows.encryption_keys).toEqual([{ ...aKey(id(2)), user_id: ACCOUNT }]);
      expect(rows.encrypted_items).toEqual([{ ...item(id(3), id(1), id(2), { data }), user_id: ACCOUNT }]);
    });

    it("keeps keys made apart as two, and has the account's here at once", () => {
      const { rows, standIns, summary } = plan(device({ encryption_keys: [aKey(id(1))] }), account({ encryption_keys: [aKey(cloudId(1))] }));
      expect(rows.encryption_keys.map((r) => r.id)).toEqual([id(1)]);
      expect(standIns.encryption_keys.map((r) => r.id)).toEqual([cloudId(1)]);
      expect(summary.conflicts.items).toBe(0);
    });

    it("lets the user choose when one key has two passwords", () => {
      const d = device({ encryption_keys: [aKey(id(1), { wrapped_key: "bmV3" })] });
      const a = account({ encryption_keys: [aKey(id(1))] });
      const accountWins = plan(d, a);
      expect(accountWins.summary.conflicts.items).toBe(1);
      expect(accountWins.rows.encryption_keys).toEqual([]);
      expect(accountWins.standIns.encryption_keys.map((r) => r.wrapped_key)).toEqual(["b2xk"]);
      const deviceWins = plan(d, a, "device");
      expect(deviceWins.rows.encryption_keys).toEqual([{ ...aKey(id(1), { wrapped_key: "bmV3" }), user_id: ACCOUNT }]);
      expect(deviceWins.standIns.encryption_keys).toEqual([]);
    });

    it.each(["account", "device"] as const)("uploads new text only, and leaves a row in both to the account (%s wins)", (winner) => {
      const { rows, standIns } = plan(
        device({ pages: [{ id: id(1), title: "S", properties: locked }], encrypted_items: [item(id(2), id(1), id(9)), item(id(3), id(1), id(9))] }),
        account({ pages: [{ id: id(1), title: "S", properties: locked }], encrypted_items: [item(id(2), id(1), id(9)), item(cloudId(4), id(1), id(9)), item(cloudId(5), cloudId(6), id(9))] }),
        winner,
      );
      expect(rows.encrypted_items.map((r) => r.id)).toEqual([id(3)]);
      expect(standIns.encrypted_items.map((r) => r.id)).toEqual([id(2), cloudId(4)]);
      expect(rows.pages).toEqual([]);
    });

    describe.each(["account", "device"] as const)("a note locked on one side only, when the %s wins", (winner) => {
      const plainPage = { id: id(1), title: "Plain", properties: '{"summary":"Short","favorite":true}' };
      const lockedPage = { id: id(1), title: "Locked", properties: '{"encrypted":true,"favorite":false}' };
      const block = { id: id(2), page_id: id(1), type: "text", content: '{"content":["hi"]}', sort_rank: rank };
      const text = item(id(3), id(1), id(4));

      it("keeps the device's text and marks the account's note locked", () => {
        const { rows, standIns } = plan(device({ pages: [lockedPage], encryption_keys: [aKey(id(4))], encrypted_items: [text] }), account({ pages: [plainPage], blocks: [block] }), winner);
        expect(rows.encrypted_items.map((r) => r.id)).toEqual([id(3)]);
        expect(rows.pages.map((p) => p.title)).toEqual([winner === "account" ? "Plain" : "Locked"]);
        expect(JSON.parse(String(rows.pages[0].properties))).toEqual({ encrypted: true, summary: "Short", favorite: winner === "account" });
        expect(rows.pages[0].user_id).toBe(ACCOUNT);
        expect(standIns.pages).toEqual([]);
      });

      it("keeps the device's plain text, and the account's note stays locked", () => {
        const { rows, standIns } = plan(device({ pages: [plainPage], blocks: [block] }), account({ pages: [lockedPage], encryption_keys: [aKey(id(4))], encrypted_items: [text] }), winner);
        expect(rows.blocks.map((r) => r.id)).toEqual([id(2)]);
        expect(rows.pages.map((p) => p.title)).toEqual([winner === "account" ? "Locked" : "Plain"]);
        expect(JSON.parse(String(rows.pages[0].properties))).toEqual({ encrypted: true, summary: "Short", favorite: winner === "device" });
        // Openable before the first download.
        expect([standIns.encrypted_items[0].id, standIns.encryption_keys[0].id]).toEqual([id(3), id(4)]);
        expect(rows.encrypted_items).toEqual([]);
      });
    });
  });

  it("reads an hour the same with a zone, without one, and with a space", () => {
    expect(hourKey("2026-12-26 09:00:00")).toBe(hourKey("2026-12-26T09:00:00+00:00"));
    expect(hourKey("2026-12-26T09:00:00")).toBe(hourKey("2026-12-26T09:00:00.000Z"));
  });
});
