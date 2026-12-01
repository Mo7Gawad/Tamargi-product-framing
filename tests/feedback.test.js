import { createHash } from "node:crypto";
/* node --test — feedback API validation, storage and export auth. @vercel/blob is injected as mocks. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createFeedbackHandler, createExportHandler, createRateLimiter, validateFeedback, cleanText,
  csvCell, toCsv, keyMatches, screenIdFromPath, withScreenId, MAX_BODY_BYTES,
  createStatusHandler, validateStatusBody, parseStatusFilter, statusPath, MAX_STATUS_BATCH,
  createDeleteHandler, validateDeleteBody, MAX_DELETE_BATCH
} from "../api/_lib/feedback-core.js";

const BASE = "https://proto.example.com";
const good = () => ({
  type: "screen", role: "doctor", name: "د. أحمد", comment: "الزرار ده مش واضح\nسطر تاني",
  screenFile: "screens/reception-queue.html", screenTitle: "الدور المباشر", org: "nile", branch: "tor",
  lang: "ar", clientTs: "2026-11-16T10:00:00.000Z", viewport: "390x844", clientId: "c_abc123", website: ""
});
const post = (body, headers = {}) => new Request(BASE + "/api/feedback", {
  method: "POST",
  headers: Object.assign({ "content-type": "application/json", host: "proto.example.com", "x-real-ip": "1.2.3.4" }, headers),
  body: typeof body === "string" ? body : JSON.stringify(body)
});
const openLimiter = () => ({ allowed: true, retryAfter: 0 });
function mkPost(opts = {}) {
  const calls = [];
  const put = opts.put || (async (pathname, body, o) => { calls.push({ pathname, body, o }); return { pathname }; });
  return { calls, handle: createFeedbackHandler({ put, env: opts.env || {}, limiter: opts.limiter || openLimiter }) };
}

test("valid feedback is stored privately under feedback/ with server id and timestamp", async () => {
  const { calls, handle } = mkPost();
  const res = await handle(post(good()));
  assert.equal(res.status, 201);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const out = await res.json();
  assert.equal(calls.length, 1);
  const { pathname, body, o } = calls[0];
  assert.match(pathname, /^feedback\/\d{4}-\d{2}-\d{2}T[\d-]+Z-[0-9a-f]{32}\.json$/);
  assert.equal(o.access, "private");
  assert.equal(o.allowOverwrite, false);
  const rec = JSON.parse(body);
  assert.equal(rec.id, out.id);
  assert.ok(!Number.isNaN(Date.parse(rec.receivedAt)));
  assert.equal(rec.comment, "الزرار ده مش واضح\nسطر تاني");
  assert.equal(rec.website, undefined);
  assert.ok(!JSON.stringify(out).includes("blob.vercel-storage.com"));
});

test("general feedback without screen fields is accepted", async () => {
  const { handle } = mkPost();
  const res = await handle(post({ type: "general", role: "partner", comment: "Overall logic is fine", lang: "en" }));
  assert.equal(res.status, 201);
});

test("schema violations are rejected with 400", async () => {
  const { calls, handle } = mkPost();
  const cases = [
    Object.assign(good(), { role: "admin" }),
    Object.assign(good(), { type: "page" }),
    Object.assign(good(), { comment: "   " }),
    Object.assign(good(), { comment: "x".repeat(4001) }),
    Object.assign(good(), { name: "n".repeat(81) }),
    Object.assign(good(), { extra: 1 }),
    Object.assign(good(), { comment: 42 }),
    Object.assign(good(), { viewport: "<script>" }),
    Object.assign(good(), { clientTs: "yesterday" }),
    Object.assign(good(), { clientId: "a b" }),
    (() => { const g = good(); delete g.role; return g; })(),
    [1, 2]
  ];
  for (const c of cases) {
    const res = await handle(post(c));
    assert.equal(res.status, 400, JSON.stringify(c).slice(0, 80));
  }
  assert.equal(calls.length, 0);
});

test("malformed JSON, wrong content type and oversized bodies are rejected", async () => {
  const { calls, handle } = mkPost();
  assert.equal((await handle(post("{not json"))).status, 400);
  assert.equal((await handle(post(good(), { "content-type": "text/plain" }))).status, 415);
  const raw = JSON.stringify(good()) + " ".repeat(MAX_BODY_BYTES);
  assert.equal((await handle(post(raw))).status, 413);
  assert.equal(calls.length, 0);
});

test("a full 4000-character Arabic comment fits in the body limit", async () => {
  const { handle } = mkPost();
  const res = await handle(post(Object.assign(good(), { comment: "ض".repeat(4000), name: "ن".repeat(80), screenTitle: "ع".repeat(200) })));
  assert.equal(res.status, 201);
});

test("control and bidi characters are stripped", () => {
  assert.equal(cleanText("a\u0000b‮c\u0007", 10, false), "a b c");
  assert.equal(cleanText("line1\r\nline2\u0001", 50, true), "line1\nline2");
  assert.equal(validateFeedback(Object.assign(good(), { name: "x\u0000y" })).value.name, "x y");
});

test("honeypot: filled hidden field returns 200 and stores nothing", async () => {
  const { calls, handle } = mkPost();
  const res = await handle(post(Object.assign(good(), { website: "http://spam" })));
  assert.equal(res.status, 200);
  assert.equal(calls.length, 0);
});

test("method, cross-site and rate limit guards", async () => {
  const { handle } = mkPost();
  assert.equal((await handle(new Request(BASE + "/api/feedback"))).status, 405);
  assert.equal((await handle(post(good(), { origin: "https://evil.example" }))).status, 403);
  assert.equal((await handle(post(good(), { "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal((await handle(post(good(), { origin: "https://proto.example.com", "sec-fetch-site": "same-origin" }))).status, 201);

  const limiter = createRateLimiter({ limit: 2, windowMs: 60000 });
  const h2 = mkPost({ limiter }).handle;
  assert.equal((await h2(post(good()))).status, 201);
  assert.equal((await h2(post(good()))).status, 201);
  const r = await h2(post(good()));
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers.get("retry-after")) > 0);
  assert.equal((await h2(post(good(), { "x-real-ip": "5.6.7.8" }))).status, 201);
});

test("storage failure returns 503 without leaking details", async () => {
  const { handle } = mkPost({ put: async () => { throw new Error("token secret-xyz invalid"); } });
  const res = await handle(post(good()));
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes("secret-xyz"));
});

/* ---------- Export ---------- */
const KEY = "correct-horse-battery-staple";
function mkExport(records, opts = {}) {
  const store = new Map(records.map((r, i) => ["feedback/2026-11-16T10-00-0" + i + "-000Z-" + String(i).padStart(32, "0") + ".json", r]));
  store.set("other/ignore.json", { id: "nope" });
  const getCalls = [];
  const list = async ({ prefix, cursor }) => {
    const all = [...store.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname, url: "https://x.private.blob.vercel-storage.com/" + pathname }));
    const start = cursor ? Number(cursor) : 0;
    const page = all.slice(start, start + 2);
    return { blobs: page, hasMore: start + 2 < all.length, cursor: String(start + 2) };
  };
  const get = async (pathname, o) => { getCalls.push(o); const r = store.get(pathname); return r ? { statusCode: 200, stream: new Response(JSON.stringify(r)).body } : null; };
  return { getCalls, handle: createExportHandler({ list, get, env: { FEEDBACK_ADMIN_KEY: KEY, ...(opts.env || {}) }, limiter: opts.limiter || openLimiter }) };
}
const exp = (q = "", headers = {}) => new Request(BASE + "/api/feedback-export" + q, { headers: Object.assign({ "x-real-ip": "9.9.9.9" }, headers) });
const recs = [
  { id: "b", receivedAt: "2026-11-16T10:00:02.000Z", type: "screen", role: "doctor", comment: "=HYPERLINK(\"http://x\")", clientId: "c1" },
  { id: "a", receivedAt: "2026-11-16T10:00:01.000Z", type: "general", role: "partner", name: "سارة", comment: "منطق النظام \"كويس\"", clientId: "c0" },
  { id: "dup", receivedAt: "2026-11-16T10:00:03.000Z", type: "screen", role: "doctor", comment: "retry dup", clientId: "c1" }
];

test("export requires the admin key", async () => {
  const { handle } = mkExport(recs);
  assert.equal((await handle(exp())).status, 401);
  assert.equal((await handle(exp("", { "x-admin-key": "wrong" }))).status, 401);
  assert.equal((await handle(exp("?key=" + KEY))).status, 401);
  const res = await handle(exp("", { "x-admin-key": KEY }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("export: a missing or short env key is ignored; the built-in passphrase still applies", async () => {
  const h = createExportHandler({ list: async () => ({ blobs: [] }), get: async () => null, env: {}, limiter: openLimiter });
  assert.equal((await h(exp("", { "x-admin-key": "" }))).status, 401);
  const h2 = createExportHandler({ list: async () => ({ blobs: [] }), get: async () => null, env: { FEEDBACK_ADMIN_KEY: "short" }, limiter: openLimiter });
  assert.equal((await h2(exp("", { "x-admin-key": "short" }))).status, 401);
  const PASS = "test-pass-123";
  const env = { FEEDBACK_ADMIN_PASS_HASH: createHash("sha256").update("admin:" + PASS).digest("hex") };
  const h3 = createExportHandler({ list: async () => ({ blobs: [] }), get: async () => null, env, limiter: openLimiter });
  assert.equal((await h3(exp("", { "x-admin-key": PASS }))).status, 200);
  assert.equal((await h3(exp("", { "x-admin-key": PASS + "x" }))).status, 401);
});

test("repeated wrong keys are rate limited", async () => {
  const limiter = createRateLimiter({ limit: 3, windowMs: 60000 });
  const { handle } = mkExport(recs, { limiter });
  for (let i = 0; i < 3; i++) assert.equal((await handle(exp("", { "x-admin-key": "bad" + i }))).status, 401);
  assert.equal((await handle(exp("", { "x-admin-key": "bad" }))).status, 429);
});

test("export JSON: all pages, sorted, deduplicated by clientId, private reads, attachment", async () => {
  const { handle, getCalls } = mkExport(recs);
  const res = await handle(exp("?format=json", { "x-admin-key": KEY }));
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="tamargi-feedback-\d{4}-\d{2}-\d{2}\.json"$/);
  const data = await res.json();
  assert.equal(data.count, 2);
  assert.deepEqual(data.items.map((i) => i.id), ["a", "b"]);
  assert.ok(getCalls.every((o) => o.access === "private"));
});

test("export CSV: BOM, escaping and formula-injection guard", async () => {
  const { handle } = mkExport(recs);
  const res = await handle(exp("?format=csv", { "x-admin-key": KEY }));
  assert.match(res.headers.get("content-type"), /^text\/csv; charset=utf-8/);
  assert.match(res.headers.get("content-disposition"), /\.csv"$/);
  const buf = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual([...buf.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const text = new TextDecoder().decode(buf);
  assert.ok(text.includes('"\'=HYPERLINK(""http://x"")"'));
  assert.ok(text.includes('"منطق النظام ""كويس"""'));
  assert.ok(text.includes('"سارة"'));
});

test("csvCell guards every formula prefix", () => {
  for (const p of ["=", "+", "-", "@", "\t", "\r"]) assert.equal(csvCell(p + "1"), '"\'' + p + '1"');
  assert.equal(csvCell("ok"), '"ok"');
  assert.equal(csvCell(null), '""');
  assert.ok(toCsv([]).startsWith("﻿receivedAt,"));
});

test("keyMatches is exact", () => {
  assert.equal(keyMatches(KEY, KEY), true);
  assert.equal(keyMatches(KEY + "x", KEY), false);
  assert.equal(keyMatches("", ""), false);
  assert.equal(keyMatches(undefined, KEY), false);
});

test("screen id fields: accepted, validated, and stored", async () => {
  const ok = validateFeedback(Object.assign(good(), { screen_id: "clinic-web-page", screen_label_ar: "صفحة العيادة للمرضى",
    screen_label_en: "Clinic public page", page_path: "/screens/clinic-web-page.html" }));
  assert.equal(ok.ok, true);
  assert.equal(ok.value.screen_id, "clinic-web-page");
  assert.equal(validateFeedback(Object.assign(good(), { screen_id: "../x" })).ok, false);
  assert.equal(validateFeedback(Object.assign(good(), { page_path: "https://evil.example/x" })).ok, false);
  assert.equal(validateFeedback(Object.assign(good(), { page_path: "/a b" })).ok, false);
  assert.equal(validateFeedback(good()).value.screen_id, "");   // old clients still accepted
});

test("screenIdFromPath / withScreenId derive the id for records saved before screen_id", () => {
  assert.equal(screenIdFromPath("screens/clinic-web-page.html"), "clinic-web-page");
  assert.equal(screenIdFromPath("/screens/clinic-web-page?x=1#y"), "clinic-web-page");
  assert.equal(screenIdFromPath("/"), "index");
  assert.equal(screenIdFromPath("index.html"), "index");
  assert.equal(screenIdFromPath(""), "");
  assert.equal(withScreenId({ type: "screen", screenFile: "screens/rooms.html" }).screen_id, "rooms");
  assert.equal(withScreenId({ type: "screen", page_path: "/screens/stock.html", screenFile: "screens/rooms.html" }).screen_id, "stock");
  assert.equal(withScreenId({ type: "screen", screen_id: "keep", screenFile: "screens/rooms.html" }).screen_id, "keep");
  assert.equal(withScreenId({ type: "general", screenFile: "index.html" }).screen_id, undefined);
});

test("export fills screen_id for old records and CSV has the new columns", async () => {
  const old = [{ id: "o", receivedAt: "2026-11-16T09:00:00.000Z", type: "screen", role: "doctor", comment: "x",
    screenFile: "screens/clinic-web-page.html", screenTitle: "عيادة د. أحمد سليم — المنصورة" }];
  const { handle } = mkExport(old);
  const data = await (await handle(exp("?format=json", { "x-admin-key": KEY }))).json();
  assert.equal(data.items[0].screen_id, "clinic-web-page");
  const csv = await (await handle(exp("?format=csv", { "x-admin-key": KEY }))).text();
  assert.ok(csv.split("\r\n")[0].includes("screen_id,screen_label_ar,screen_label_en,page_path"));
  assert.ok(csv.includes('"clinic-web-page"'));
});

test("logo comments: logo_id + aspects are validated against the shortlist and stored", async () => {
  const logoIds = ["care-cradle", "r8-queue-beat"];
  const withLogo = (o) => Object.assign(good(), { screen_id: "logo-vote", page_path: "/screens/logo-vote.html" }, o);
  const ok = validateFeedback(withLogo({ logo_id: "r8-queue-beat", aspects: ["shape", "colour"] }), { logoIds });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.logo_id, "r8-queue-beat");
  assert.deepEqual(ok.value.aspects, ["colour", "shape"]);   // canonical order
  assert.deepEqual(validateFeedback(good()).value.aspects, []);   // old clients still accepted
  assert.equal(validateFeedback(good()).value.logo_id, "");
  for (const bad of [
    { logo_id: "unknown-logo" }, { logo_id: "../x" }, { logo_id: "A" }, { logo_id: "x".repeat(41) }, { logo_id: 5 },
    { logo_id: "care-cradle", aspects: ["font"] }, { logo_id: "care-cradle", aspects: "colour" },
    { logo_id: "care-cradle", aspects: ["colour", "colour"] }, { logo_id: "care-cradle", aspects: [1] },
    { logo_id: "care-cradle", aspects: ["colour", "shape", "arabic_font", "latin_font", "small_size", "other", "other"] },
    { aspects: ["colour"] }   // aspects need a logo
  ]) assert.equal(validateFeedback(withLogo(bad), { logoIds }).ok, false, JSON.stringify(bad));
  const calls = [];
  const handle = createFeedbackHandler({ put: async (pathname, body) => { calls.push(body); return { pathname }; }, env: {}, limiter: openLimiter, logoIds });
  assert.equal((await handle(post(withLogo({ logo_id: "care-cradle", aspects: ["small_size"] })))).status, 201);
  const rec = JSON.parse(calls[0]);
  assert.equal(rec.logo_id, "care-cradle");
  assert.deepEqual(rec.aspects, ["small_size"]);
  assert.equal((await handle(post(withLogo({ logo_id: "word-seal" })))).status, 400);
  const csv = toCsv([Object.assign({}, rec)]);
  assert.ok(csv.split("\r\n")[0].includes("comment,logo_id,aspects"));
  assert.ok(csv.includes('"care-cradle","small_size"'));
});

/* ---------- Per-comment status ---------- */
const hid = (n) => n.toString(16).padStart(32, "0");
const ID1 = hid(1), ID2 = hid(2), ID3 = hid(3), ID4 = hid(4);
/* One in-memory Blob store shared by the status handler (put) and the export handler (list/get). */
function mkStore(records) {
  const store = new Map();
  records.forEach((r, i) => store.set("feedback/2026-11-23T10-00-0" + i + "-000Z-" + r.id + ".json", JSON.stringify(r)));
  const puts = [], gets = [];
  const put = async (pathname, body, o) => {
    puts.push({ pathname, body, o });
    if (store.has(pathname) && !o.allowOverwrite) throw new Error("exists");
    store.set(pathname, body);
    return { pathname };
  };
  const list = async ({ prefix, cursor }) => {
    const all = [...store.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname }));
    const start = cursor ? Number(cursor) : 0;
    return { blobs: all.slice(start, start + 2), hasMore: start + 2 < all.length, cursor: String(start + 2) };
  };
  const get = async (pathname, o) => { gets.push({ pathname, o }); const b = store.get(pathname); return b ? { statusCode: 200, stream: new Response(b).body } : null; };
  const env = { FEEDBACK_ADMIN_KEY: KEY };
  return {
    store, puts, gets,
    status: createStatusHandler({ put, env, limiter: openLimiter, now: () => new Date("2026-11-30T08:00:00.000Z") }),
    exportH: createExportHandler({ list, get, env, limiter: openLimiter })
  };
}
const statusReq = (body, headers = {}) => new Request(BASE + "/api/feedback-status", {
  method: "POST",
  headers: Object.assign({ "content-type": "application/json", host: "proto.example.com", "x-real-ip": "5.5.5.5", "x-admin-key": KEY }, headers),
  body: typeof body === "string" ? body : JSON.stringify(body)
});
const statusRecs = [
  { id: ID1, receivedAt: "2026-11-23T10:00:01.000Z", type: "screen", role: "doctor", comment: "one" },
  { id: ID2, receivedAt: "2026-11-23T10:00:02.000Z", type: "screen", role: "doctor", comment: "two" },
  { id: ID3, receivedAt: "2026-11-23T10:00:03.000Z", type: "general", role: "doctor", comment: "three" },
  { id: ID4, receivedAt: "2026-11-23T10:00:04.000Z", type: "general", role: "doctor", comment: "four" }
];

test("status: validation of single and batch bodies", () => {
  const one = validateStatusBody({ id: ID1, status: "done", note: "  built in v3 " });
  assert.deepEqual(one, { ok: true, value: [{ id: ID1, status: "done", note: "built in v3" }] });
  assert.deepEqual(validateStatusBody({ id: ID1, status: "open" }).value, [{ id: ID1, status: "open", note: "" }]);
  assert.equal(validateStatusBody({ items: [{ id: ID1, status: "parked" }, { id: ID2, status: "in_progress" }] }).value.length, 2);
  assert.equal(validateStatusBody({ id: ID1, status: "done", note: "a‮b\nc" }).value[0].note, "a b c");
  const tooMany = Array.from({ length: MAX_STATUS_BATCH + 1 }, (_, i) => ({ id: hid(i + 1), status: "done" }));
  assert.equal(validateStatusBody({ items: tooMany.slice(0, MAX_STATUS_BATCH) }).ok, true);
  for (const bad of [
    null, [], "x", {}, { id: ID1 }, { status: "done" },
    { id: "a", status: "done" }, { id: hid(0xabc).toUpperCase(), status: "done" }, { id: ID1 + "0", status: "done" }, { id: "../" + ID1, status: "done" }, { id: 5, status: "done" },
    { id: ID1, status: "closed" }, { id: ID1, status: "DONE" }, { id: ID1, status: ["done"] },
    { id: ID1, status: "done", note: "x".repeat(281) }, { id: ID1, status: "done", note: 7 },
    { id: ID1, status: "done", extra: 1 },
    { items: [] }, { items: "x" }, { items: [{ id: ID1, status: "done" }], id: ID1 },
    { items: [{ id: ID1, status: "done" }, { id: ID1, status: "open" }] },
    { items: [{ id: ID1, status: "done" }, null] }, { items: tooMany }
  ]) assert.equal(validateStatusBody(bad).ok, false, JSON.stringify(bad));
});

test("status: parseStatusFilter defaults to open + in_progress", () => {
  assert.deepEqual(parseStatusFilter(null), ["open", "in_progress"]);
  assert.deepEqual(parseStatusFilter(""), ["open", "in_progress"]);
  assert.deepEqual(parseStatusFilter("active"), ["open", "in_progress"]);
  assert.deepEqual(parseStatusFilter("all"), ["open", "in_progress", "done", "parked"]);
  assert.deepEqual(parseStatusFilter("parked,done"), ["done", "parked"]);
  for (const bad of ["closed", "done,", "done,x", "ALL", "open,open,open,open,open"]) assert.equal(parseStatusFilter(bad), null, bad);
});

test("status endpoint: admin key, rate limit, method, cross-site and body guards", async () => {
  const { status, puts } = mkStore(statusRecs);
  assert.equal((await status(statusReq({ id: ID1, status: "done" }, { "x-admin-key": "" }))).status, 401);
  assert.equal((await status(statusReq({ id: ID1, status: "done" }, { "x-admin-key": "wrong" }))).status, 401);
  assert.equal((await status(new Request(BASE + "/api/feedback-status", { headers: { "x-admin-key": KEY } }))).status, 405);
  assert.equal((await status(statusReq({ id: ID1, status: "done" }, { "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal((await status(statusReq({ id: ID1, status: "done" }, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await status(statusReq("{bad"))).status, 400);
  assert.equal((await status(statusReq({ id: "nope", status: "done" }))).status, 400);
  assert.equal(puts.length, 0);
  const limiter = createRateLimiter({ limit: 2, windowMs: 60000 });
  const h = createStatusHandler({ put: async () => ({}), env: { FEEDBACK_ADMIN_KEY: KEY }, limiter });
  for (let i = 0; i < 2; i++) assert.equal((await h(statusReq({ id: ID1, status: "done" }, { "x-admin-key": "bad" + i }))).status, 401);
  assert.equal((await h(statusReq({ id: ID1, status: "done" }, { "x-admin-key": "bad" }))).status, 429);
  const PASS = "test-pass-123";
  const h2 = createStatusHandler({ put: async () => ({}), env: { FEEDBACK_ADMIN_PASS_HASH: createHash("sha256").update("admin:" + PASS).digest("hex") }, limiter: openLimiter });
  assert.equal((await h2(statusReq({ id: ID1, status: "done" }, { "x-admin-key": PASS }))).status, 200);
});

test("status endpoint: stores one private blob per id, overwrite allowed, batch reports count", async () => {
  const { status, puts, store } = mkStore(statusRecs);
  const res = await status(statusReq({ items: [{ id: ID1, status: "done", note: "v3" }, { id: ID2, status: "parked" }] }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const out = await res.json();
  assert.equal(out.updated, 2);
  assert.equal(puts.length, 2);
  assert.ok(puts.every((p) => p.o.access === "private" && p.o.allowOverwrite === true && p.o.addRandomSuffix === false));
  assert.equal(statusPath(ID1), "feedback-status/" + ID1 + ".json");
  assert.deepEqual(JSON.parse(store.get(statusPath(ID1))), { id: ID1, status: "done", note: "v3", updatedAt: "2026-11-30T08:00:00.000Z" });
  assert.equal((await status(statusReq({ id: ID1, status: "open" }))).status, 200);   // unlock = overwrite
  assert.equal(JSON.parse(store.get(statusPath(ID1))).status, "open");
  const failing = createStatusHandler({ put: async () => { throw new Error("secret-boom"); }, env: { FEEDBACK_ADMIN_KEY: KEY }, limiter: openLimiter });
  const fr = await failing(statusReq({ id: ID3, status: "done" }));
  assert.equal(fr.status, 503);
  const ft = await fr.text();
  assert.ok(!ft.includes("secret-boom"));
  assert.deepEqual(JSON.parse(ft).failed, [ID3]);
});

test("export merges status; default hides done/parked; ?status=all and lists; CSV has status columns", async () => {
  const { status, exportH, gets } = mkStore(statusRecs);
  await status(statusReq({ items: [{ id: ID1, status: "done", note: "built" }, { id: ID2, status: "parked", note: "waiting on founder decision" }, { id: ID3, status: "in_progress" }] }));
  const def = await (await exportH(exp("?format=json", { "x-admin-key": KEY }))).json();
  assert.deepEqual(def.items.map((i) => i.id), [ID3, ID4]);
  assert.equal(def.count, 2);
  assert.equal(def.total, 4);
  assert.deepEqual(def.statuses, ["open", "in_progress"]);
  assert.equal(def.items[0].status, "in_progress");
  assert.equal(def.items[1].status, "open");   // no record = open
  assert.equal(def.items[1].statusNote, "");
  const all = await (await exportH(exp("?format=json&status=all", { "x-admin-key": KEY }))).json();
  assert.deepEqual(all.items.map((i) => [i.id, i.status]), [[ID1, "done"], [ID2, "parked"], [ID3, "in_progress"], [ID4, "open"]]);
  assert.equal(all.items[1].statusNote, "waiting on founder decision");
  assert.equal(all.items[0].statusAt, "2026-11-30T08:00:00.000Z");
  const done = await (await exportH(exp("?status=done", { "x-admin-key": KEY }))).json();
  assert.deepEqual(done.items.map((i) => i.id), [ID1]);
  assert.equal((await exportH(exp("?status=closed", { "x-admin-key": KEY }))).status, 400);
  assert.ok(gets.filter((g) => g.pathname.startsWith("feedback-status/")).every((g) => g.o.useCache === false && g.o.access === "private"));
  const csv = await (await exportH(exp("?format=csv", { "x-admin-key": KEY }))).text();
  const rows = csv.split("\r\n");
  assert.ok(rows[0].includes("receivedAt,status,statusAt,statusNote,type"));
  assert.equal(rows.filter(Boolean).length, 3);   // header + 2 active
  assert.ok(!csv.includes('"one"') && csv.includes('"three"'));
  const csvAll = await (await exportH(exp("?format=csv&status=all", { "x-admin-key": KEY }))).text();
  assert.ok(csvAll.includes('"done"') && csvAll.includes('"waiting on founder decision"'));
});

test("export: malformed or mismatched status records count as open; status list failure is 503", async () => {
  const { exportH, store } = mkStore(statusRecs);
  store.set(statusPath(ID1), "{not json");
  store.set(statusPath(ID2), JSON.stringify({ id: ID3, status: "done" }));   // id does not match its file
  store.set(statusPath(ID4), JSON.stringify({ id: ID4, status: "closed" }));
  store.set("feedback-status/junk.json", JSON.stringify({ id: "junk", status: "done" }));
  const d = await (await exportH(exp("?format=json", { "x-admin-key": KEY }))).json();
  assert.equal(d.count, 4);
  assert.ok(d.items.every((i) => i.status === "open"));
  const list = async ({ prefix }) => { if (prefix === "feedback-status/") throw new Error("boom"); return { blobs: [] }; };
  const h = createExportHandler({ list, get: async () => null, env: { FEEDBACK_ADMIN_KEY: KEY }, limiter: openLimiter });
  assert.equal((await h(exp("", { "x-admin-key": KEY }))).status, 503);
});

/* ---------- Delete ---------- */
function mkDelete(records, opts = {}) {
  const store = new Map();
  records.forEach((r, i) => store.set("feedback/2026-11-23T10-00-0" + i + "-000Z-" + r.id + ".json", JSON.stringify(r)));
  store.set(statusPath(ID1), JSON.stringify({ id: ID1, status: "done" }));
  const dels = [];
  const list = async ({ prefix, cursor }) => {
    const all = [...store.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname }));
    const start = cursor ? Number(cursor) : 0;
    return { blobs: all.slice(start, start + 2), hasMore: start + 2 < all.length, cursor: String(start + 2) };
  };
  const del = opts.del || (async (paths) => { dels.push(paths); [].concat(paths).forEach((p) => store.delete(p)); });
  const handle = createDeleteHandler({ list, del, env: { FEEDBACK_ADMIN_KEY: KEY }, limiter: opts.limiter || openLimiter });
  return { store, dels, handle };
}
const delReq = (body, headers = {}) => new Request(BASE + "/api/feedback-delete", {
  method: "POST",
  headers: Object.assign({ "content-type": "application/json", host: "proto.example.com", "x-real-ip": "6.6.6.6", "x-admin-key": KEY }, headers),
  body: typeof body === "string" ? body : JSON.stringify(body)
});

test("delete: body validation", () => {
  assert.deepEqual(validateDeleteBody({ ids: [ID1, ID2] }), { ok: true, value: [ID1, ID2] });
  for (const bad of [null, [], {}, { ids: [] }, { ids: "x" }, { ids: ["nope"] }, { ids: [ID1, ID1] }, { ids: [ID1], extra: 1 },
    { ids: Array.from({ length: MAX_DELETE_BATCH + 1 }, (_, i) => hid(i + 1)) }]) assert.equal(validateDeleteBody(bad).ok, false, JSON.stringify(bad));
});

test("delete endpoint: admin key required, method and cross-site rejected, nothing deleted", async () => {
  const { handle, dels } = mkDelete(statusRecs);
  assert.equal((await handle(delReq({ ids: [ID1] }, { "x-admin-key": "" }))).status, 401);
  assert.equal((await handle(delReq({ ids: [ID1] }, { "x-admin-key": "wrong" }))).status, 401);
  assert.equal((await handle(delReq({ ids: [ID1] }, { "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal((await handle(delReq({ ids: [ID1] }, { origin: "https://evil.example.com" }))).status, 403);
  assert.equal((await handle(new Request(BASE + "/api/feedback-delete", { headers: { "x-admin-key": KEY } }))).status, 405);
  assert.equal((await handle(delReq({ ids: ["nope"] }))).status, 400);
  assert.equal(dels.length, 0);
  const limiter = createRateLimiter({ limit: 1, windowMs: 60000 });
  const h = mkDelete(statusRecs, { limiter }).handle;
  assert.equal((await h(delReq({ ids: [ID1] }, { "x-admin-key": "bad" }))).status, 401);
  assert.equal((await h(delReq({ ids: [ID1] }, { "x-admin-key": "bad" }))).status, 429);
});

test("delete endpoint: deletes matching comment + status blobs across pages, reports notFound", async () => {
  const { handle, store, dels } = mkDelete(statusRecs);
  const missing = hid(99);
  const res = await handle(delReq({ ids: [ID1, ID4, missing] }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { ok: true, deleted: [ID1, ID4], notFound: [missing] });
  assert.equal(dels.length, 1);
  assert.ok(dels[0].includes(statusPath(ID1)));
  assert.ok(![...store.keys()].some((k) => k.endsWith(ID1 + ".json") || k.endsWith(ID4 + ".json")));
  assert.ok([...store.keys()].some((k) => k.endsWith("-" + ID2 + ".json")) && [...store.keys()].some((k) => k.endsWith("-" + ID3 + ".json")));
  const again = await (await handle(delReq({ ids: [ID1] }))).json();
  assert.deepEqual(again, { ok: true, deleted: [], notFound: [ID1] });
});

test("delete endpoint: storage failure is 503 without leaking details", async () => {
  const { handle } = mkDelete(statusRecs, { del: async () => { throw new Error("secret-boom"); } });
  const res = await handle(delReq({ ids: [ID2] }));
  assert.equal(res.status, 503);
  assert.ok(!(await res.text()).includes("secret-boom"));
});
