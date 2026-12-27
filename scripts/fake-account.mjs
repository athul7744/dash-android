// A stand-in for the Supabase account, for trying the cloud switch without a real one.
// Any password signs in. Rows clash on purpose with a device that has the starter set
// and a rating or journal entry on 2026-12-27. GET /_state shows what was written; POST
// it {"mode": "empty" | "down" | "no-sync" | "full"} to change how the account answers.
// In the app, set the Supabase URL to http://127.0.0.1:4174, any key, and the PowerSync
// URL to http://127.0.0.1:4174/ps. On a phone, install the switchTest build and run: adb reverse tcp:4174 tcp:4174
import { createServer } from "node:http";
// `node fake-account.mjs 4175 33333333-3333-4333-8333-333333333333` is a second project, for moving between two.
const PORT = Number(process.argv[2] ?? 4174);
const USER = process.argv[3] ?? "22222222-2222-4222-8222-222222222222";
const page = "cc780b59-0016-54ce-96b3-57e41ab7d00a"; // its journal page for 2026-12-27
const u = { user_id: USER };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 86400;
const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER, exp, role: "authenticated", aud: "authenticated" })}.c2ln`;
const user = { id: USER, aud: "authenticated", role: "authenticated", email: "test@example.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
let state = { mode: "full", writes: [], files: [], reads: 0, tables: { activity_types:[{id:"c1",name:"Coding",color:"rose",category:"productive",...u},{id:"c2",name:"Sleep",...u}], moods:[1,2,3,4,5].map(v=>({id:`m${v}`,value:v,color:["pink","amber","sky","violet","cyan"][v-1],label:["Awful","Low","Okay","Good","Great"][v-1],...u})), daily_ratings:[{id:"r1",rating_date:"2026-12-27",score:2,...u}], pages:[{id:page,title:"Journal",properties:{kind:"journal",key:"2026-12-27"},...u},{id:"p2",title:"Ideas"}], blocks:[{id:"b1",page_id:page,sort_rank:"0|hzzzzz:"}], tasks:[{id:"t1"}] } };

// PowerSync's side: every change becomes an op in one bucket, sent to each open stream.
let ops = [];
let writeCheckpoint = 1;
const streams = new Set();
const checksum = (op) => { let sum = 0; for (const c of JSON.stringify(op)) sum = (sum * 31 + c.charCodeAt(0)) >>> 0; return sum; };
function record(op, table, row) {
  const text = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v !== null && typeof v === "object" ? JSON.stringify(v) : v]));
  const entry = { op_id: String(ops.length + 1), op, object_type: table, object_id: row.id, subkey: null, data: op === "PUT" ? JSON.stringify(text) : null };
  ops.push({ ...entry, checksum: checksum(entry) });
}
const recordAll = () => { ops = []; for (const [table, rows] of Object.entries(state.tables)) for (const row of rows) record("PUT", table, row); };
recordAll();
function sendTo(stream) {
  const last = String(ops.length);
  const line = (value) => stream.res.write(JSON.stringify(value) + "\n");
  const sum = ops.reduce((total, op) => (total + op.checksum) % 4294967296, 0);
  line({ checkpoint: { last_op_id: last, write_checkpoint: String(writeCheckpoint), buckets: [{ bucket: "all[]", checksum: sum, count: ops.length, priority: 3, subscriptions: [] }], streams: [] } });
  const fresh = ops.filter((op) => Number(op.op_id) > stream.after);
  if (fresh.length) line({ data: { bucket: "all[]", after: String(stream.after), next_after: last, has_more: false, data: fresh } });
  line({ checkpoint_complete: { last_op_id: last } });
  stream.after = ops.length;
}
const sendAll = () => { for (const stream of streams) sendTo(stream); };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const cors = { "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range", "access-control-allow-credentials": "true" };
  const send = (code, body, extra = {}) => { res.writeHead(code, { "content-type": "application/json", ...cors, ...extra }); res.end(req.method === "HEAD" ? undefined : JSON.stringify(body)); };
  if (req.method === "OPTIONS") return send(200, {});
  if (url.pathname.startsWith("/storage/v1/object/")) {
    const name = decodeURIComponent(url.pathname.split("/attachments/")[1] ?? "");
    let size = 0; for await (const c of req) size += c.length;
    // The bucket's rule: only inside the user's own folder.
    if (req.method !== "GET" && name && !name.startsWith(`${USER}/`)) return send(403, { message: "row-level security" });
    state.files.push({ method: req.method, name, size });
    return send(200, { Key: `attachments/${name}`, Id: "1" });
  }
  let body = ""; for await (const c of req) body += c;
  if (url.pathname === "/_state") { if (req.method === "POST") { const next = JSON.parse(body); state = { ...state, ...next }; if (next.mode === "down") for (const s of streams) s.res.end(); if (next.tables) { recordAll(); for (const s of streams) s.res.end(); } } return send(200, { ...state, ops: ops.length, streams: streams.size }); }
  if (state.mode === "down") return send(503, { message: "unreachable" });
  if (url.pathname === "/auth/v1/token") return send(200, { access_token: token, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: "r", user });
  if (url.pathname.startsWith("/auth/")) return send(200, user);
  const table = url.pathname.split("/").pop();
  if (url.pathname === "/ps/sync/stream") {
    if (state.mode === "no-sync") return send(401, {});
    res.writeHead(200, { "content-type": "application/x-ndjson", ...cors });
    const known = JSON.parse(body || "{}").buckets?.find((bucket) => bucket.name === "all[]");
    const stream = { res, after: Number(known?.after ?? 0) };
    streams.add(stream);
    res.on("close", () => streams.delete(stream));
    sendTo(stream);
    return;
  }
  // Asked for once the uploads are done: the next checkpoint holds them.
  if (url.pathname.startsWith("/ps/write-checkpoint")) { writeCheckpoint++; send(200, { data: { write_checkpoint: String(writeCheckpoint) } }); return setTimeout(sendAll, 50); }
  if (url.pathname.startsWith("/ps")) return send(200, { data: { write_checkpoint: "1" } });
  if (!["GET", "HEAD"].includes(req.method)) {
    const rows = (state.tables[table] ??= []);
    const unique = { activity_types: ["name"], moods: ["value"], daily_ratings: ["rating_date"], time_logs: ["start_timestamp"] }[table];
    const list = body ? [JSON.parse(body)].flat() : [];
    state.writes.push({ method: req.method, table, rows: list.map((r) => ({ id: r.id, user_id: r.user_id, page_id: r.page_id, name: r.name, score: r.score, title: r.title })) });
    if (req.method === "POST") {
      for (const r of list) {
        if (r.user_id !== USER) return send(403, { code: "42501", message: "row-level security" });
        if (unique && rows.some((x) => x.id !== r.id && unique.every((k) => String(x[k]) === String(r[k])))) return send(409, { code: "23505", message: `duplicate key in ${table}` });
      }
      for (const r of list) { const i = rows.findIndex((x) => x.id === r.id); if (i < 0) rows.push(r); else rows[i] = { ...rows[i], ...r }; record("PUT", table, rows.find((x) => x.id === r.id)); }
    }
    const ids = (url.searchParams.get("id") ?? "").replace(/^(eq\.|in\.\()/, "").replace(/\)$/, "").split(",").map((id) => id.replace(/^"|"$/g, ""));
    if (req.method === "PATCH") for (const row of rows) if (ids.includes(row.id)) { Object.assign(row, list[0]); record("PUT", table, row); }
    if (req.method === "DELETE") { state.writes.at(-1).rows = ids; for (const id of ids) record("REMOVE", table, { id }); state.tables[table] = rows.filter((row) => !ids.includes(row.id)); }
    return send(201, null);
  }
  state.reads++;
  if (state.mode === "down") return send(500, { message: "The server had a problem." });
  let rows = state.mode === "empty" ? [] : state.tables[table] ?? [];
  for (const [k, v] of url.searchParams) if (v.startsWith("in.(")) { const set = v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, "")); rows = rows.filter((r) => set.some((x) => x === r[k] || (k === "start_timestamp" && Date.parse(x) === Date.parse(r[k])))); }
  const off = +(url.searchParams.get("offset") ?? 0), lim = +(url.searchParams.get("limit") ?? 1000);
  send(200, rows.slice(off, off + lim), { "content-range": `0-0/${rows.length}` });
}).listen(PORT, "127.0.0.1", () => console.log("ready"));
