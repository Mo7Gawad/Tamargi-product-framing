/* Shared logic for the prototype feedback API (api/feedback.js, api/feedback-export.js, api/feedback-status.js, api/feedback-delete.js).
   Files under api/_lib are not deployed as functions. Blob calls are injected so tests can mock them. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/* 16 KB, not 8 KB: 4000 Arabic characters are ~8000 bytes in UTF-8 on their own. */
export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_COMMENT = 4000;
export const PREFIX = "feedback/";
export const ROLES = ["doctor", "reception_nurse", "owner_manager", "partner", "other"];
export const TYPES = ["screen", "general"];
/* Logo-vote comments: which logo, and which aspects the tester is commenting on. */
export const ASPECTS = ["colour", "shape", "arabic_font", "latin_font", "small_size", "other"];
const LOGO_ID = /^[a-z0-9-]{1,40}$/;

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export function json(status, data, extra) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, NO_STORE, extra || {})
  });
}

/* ---------- Sanitizing ---------- */
// C0 controls except \t \n \r, DEL, C1 controls, and bidi embedding/override/isolate marks.
const CTRL_MULTI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;
const CTRL_LINE = /[\u0000-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;

export function cleanText(v, max, multiline) {
  if (typeof v !== "string") return null;
  let s = v.replace(multiline ? CTRL_MULTI : CTRL_LINE, multiline ? "" : " ");
  if (multiline) s = s.replace(/\r\n?/g, "\n");
  s = s.trim();
  return s.length > max ? null : s;
}

/* ---------- Validation ---------- */
// field -> [maxLength, required, multiline]
const STRING_FIELDS = {
  name: [80, false], comment: [MAX_COMMENT, true, true], screenFile: [120, false], screenTitle: [200, false],
  screenState: [40, false], screen_id: [80, false], screen_label_ar: [200, false], screen_label_en: [200, false],
  page_path: [200, false], logo_id: [40, false], org: [40, false], branch: [40, false], viewAs: [20, false],
  clientTs: [40, false], viewport: [20, false], clientId: [64, false], website: [200, false]
};
const ENUM_FIELDS = { type: TYPES, role: ROLES, lang: ["ar", "en"] };
const ALLOWED = new Set(Object.keys(STRING_FIELDS).concat(Object.keys(ENUM_FIELDS), ["aspects"]));

/* Returns { ok: true, value } or { ok: false, error }. value.website is the honeypot.
   opts.logoIds: when given, logo_id must be one of them (the shortlist in assets/logos/logos.json). */
export function validateFeedback(input, opts = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "body must be a JSON object" };
  for (const k of Object.keys(input)) if (!ALLOWED.has(k)) return { ok: false, error: "unknown field: " + k.slice(0, 40) };
  const out = {};
  for (const [k, allowed] of Object.entries(ENUM_FIELDS)) {
    const v = input[k];
    if (v === undefined && k === "lang") { out.lang = "ar"; continue; }
    if (typeof v !== "string" || !allowed.includes(v)) return { ok: false, error: "invalid " + k };
    out[k] = v;
  }
  for (const [k, [max, required, multi]] of Object.entries(STRING_FIELDS)) {
    const v = input[k];
    if (v === undefined || v === null) { if (required) return { ok: false, error: k + " is required" }; out[k] = ""; continue; }
    const s = cleanText(v, max, multi);
    if (s === null) return { ok: false, error: "invalid " + k };
    if (required && !s) return { ok: false, error: k + " is required" };
    out[k] = s;
  }
  if (out.clientTs && Number.isNaN(Date.parse(out.clientTs))) return { ok: false, error: "invalid clientTs" };
  if (out.viewport && !/^\d{1,5}x\d{1,5}$/.test(out.viewport)) return { ok: false, error: "invalid viewport" };
  if (out.clientId && !/^[A-Za-z0-9_-]+$/.test(out.clientId)) return { ok: false, error: "invalid clientId" };
  if (out.screen_id && !/^[a-z0-9-]+$/.test(out.screen_id)) return { ok: false, error: "invalid screen_id" };
  if (out.page_path && !/^\/\S*$/.test(out.page_path)) return { ok: false, error: "invalid page_path" };
  if (out.logo_id && (!LOGO_ID.test(out.logo_id) || (opts.logoIds && !opts.logoIds.includes(out.logo_id)))) return { ok: false, error: "invalid logo_id" };
  const a = input.aspects;
  if (a === undefined || a === null) out.aspects = [];
  else {
    if (!Array.isArray(a) || a.length > ASPECTS.length || a.some((x) => typeof x !== "string" || !ASPECTS.includes(x)) || new Set(a).size !== a.length) return { ok: false, error: "invalid aspects" };
    if (a.length && !out.logo_id) return { ok: false, error: "aspects need logo_id" };
    out.aspects = ASPECTS.filter((x) => a.includes(x));   // canonical order
  }
  return { ok: true, value: out };
}

/* ---------- Body reading with a hard size cap ---------- */
export async function readJsonBody(request, max = MAX_BODY_BYTES) {
  const ct = (request.headers.get("content-type") || "").toLowerCase();
  if (!ct.startsWith("application/json")) return { ok: false, status: 415, error: "content-type must be application/json" };
  const len = Number(request.headers.get("content-length") || "0");
  if (len > max) return { ok: false, status: 413, error: "body too large" };
  if (!request.body) return { ok: false, status: 400, error: "empty body" };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { try { await reader.cancel(); } catch { /* ignore */ } return { ok: false, status: 413, error: "body too large" }; }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return { ok: false, status: 400, error: "body must be UTF-8" }; }
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, status: 400, error: "invalid JSON" }; }
}

/* ---------- Best-effort per-IP rate limit (per function instance, in memory) ---------- */
export function createRateLimiter({ limit, windowMs, maxKeys = 5000 }) {
  const hits = new Map();
  return function hit(key, now = Date.now()) {
    let e = hits.get(key);
    if (!e || now - e.start >= windowMs) {
      if (hits.size >= maxKeys) { for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k); if (hits.size >= maxKeys) hits.clear(); }
      e = { start: now, count: 0 };
      hits.set(key, e);
    }
    e.count += 1;
    return { allowed: e.count <= limit, retryAfter: Math.ceil((e.start + windowMs - now) / 1000) };
  };
}

export function clientIp(request) {
  const h = request.headers;
  return (h.get("x-real-ip") || (h.get("x-forwarded-for") || "").split(",")[0] || "unknown").trim().slice(0, 64);
}

/* Reject cross-site browser posts (best effort: only when the browser tells us). */
export function isCrossSite(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  try { return new URL(origin).host !== host; } catch { return true; }
}

/* ---------- Admin key ---------- */
export function keyMatches(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || !given || !expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/* Built-in admin passphrase (same as the prototype access secret). The repo holds only
   ADMIN_PASS_HASH = sha256hex("admin:" + passphrase); override with env FEEDBACK_ADMIN_PASS_HASH.
   The env FEEDBACK_ADMIN_KEY, when set (>= 12 chars), keeps working alongside it. */
export const ADMIN_PASS_HASH = "f2d78fff7ac1ca3be1b4ef1b16c999411099b87c6a94b17ccbb7ea5d52456cc8";
export function adminPassMatches(given, env = {}) {
  if (typeof given !== "string" || !given) return false;
  const o = typeof env.FEEDBACK_ADMIN_PASS_HASH === "string" ? env.FEEDBACK_ADMIN_PASS_HASH.trim().toLowerCase() : "";
  const want = Buffer.from(/^[0-9a-f]{64}$/.test(o) ? o : ADMIN_PASS_HASH, "hex");
  return timingSafeEqual(createHash("sha256").update("admin:" + given).digest(), want);
}

/* ---------- Screen id ----------
   "screens/clinic-web-page.html", "/screens/clinic-web-page", "/" -> "clinic-web-page" / "index".
   Fills screen_id for records saved before it existed (they carry screenFile, sometimes page_path). */
export function screenIdFromPath(p) {
  if (typeof p !== "string" || !p) return "";
  const last = p.split(/[?#]/)[0].split("/").filter(Boolean).pop() || "index";
  const id = last.replace(/\.html?$/i, "").toLowerCase();
  return /^[a-z0-9-]+$/.test(id) ? id : "";
}
export function withScreenId(it) {
  if (it.screen_id || it.type === "general") return it;
  const id = screenIdFromPath(it.page_path) || screenIdFromPath(it.screenFile);
  return id ? Object.assign({}, it, { screen_id: id }) : it;
}

/* ---------- Storage naming ---------- */
export function newPathname(now = new Date()) {
  const id = randomBytes(16).toString("hex");
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  return { id, pathname: PREFIX + stamp + "-" + id + ".json" };
}

/* ---------- CSV ---------- */
export const CSV_COLUMNS = ["receivedAt", "status", "statusAt", "statusNote", "type", "role", "name", "comment", "logo_id", "aspects", "screen_id", "screen_label_ar", "screen_label_en", "page_path",
  "screenFile", "screenTitle", "screenState",
  "org", "branch", "viewAs", "lang", "viewport", "clientTs", "id"];

export function csvCell(v) {
  let s = v === undefined || v === null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // block spreadsheet formula injection
  return '"' + s.replace(/"/g, '""') + '"';
}

export function toCsv(items) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const it of items) lines.push(CSV_COLUMNS.map((c) => csvCell(Array.isArray(it[c]) ? it[c].join(" | ") : it[c])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/* ---------- Admin auth (export + status + delete) ----------
   x-admin-key must match env FEEDBACK_ADMIN_KEY (>= 12 chars) or the built-in passphrase.
   Returns null when allowed, else the 401/429 Response. Only failures count against the limiter. */
export function adminDenied(request, env, limiter) {
  const envKey = env.FEEDBACK_ADMIN_KEY || "";
  const given = request.headers.get("x-admin-key") || "";
  if ((envKey.length >= 12 && keyMatches(given, envKey)) || adminPassMatches(given, env)) return null;
  const rl = limiter(clientIp(request));
  if (!rl.allowed) return json(429, { ok: false, error: "too many attempts" }, { "Retry-After": String(rl.retryAfter) });
  return json(401, { ok: false, error: "unauthorized" });
}

/* ---------- Per-comment status ----------
   One small private blob per comment: feedback-status/<id>.json = { id, status, note, updatedAt }.
   Each write touches only its own comment, so two admins updating different comments can never
   clobber each other (one shared manifest would need read-modify-write and lose concurrent updates).
   The same comment written twice: last write wins, which is the intended meaning. Reads bypass the
   CDN cache (useCache: false) so an overwritten status is never served stale. No record = "open". */
export const STATUS_PREFIX = "feedback-status/";
export const STATUSES = ["open", "in_progress", "done", "parked"];
export const ACTIVE_STATUSES = ["open", "in_progress"];
export const MAX_STATUS_NOTE = 280;
export const MAX_STATUS_BATCH = 200;
/* 200 items x (32-char id + 280 Arabic chars ~ 560 bytes + keys) stays well under 160 KB. */
export const MAX_STATUS_BODY = 160 * 1024;
export const RECORD_ID = /^[0-9a-f]{32}$/;   // ids from newPathname(): randomBytes(16) as hex
const STATUS_FILE = /^feedback-status\/([0-9a-f]{32})\.json$/;

export function statusPath(id) { return STATUS_PREFIX + id + ".json"; }

function validateStatusItem(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "item must be a JSON object" };
  for (const k of Object.keys(input)) if (!["id", "status", "note"].includes(k)) return { ok: false, error: "unknown field: " + k.slice(0, 40) };
  if (typeof input.id !== "string" || !RECORD_ID.test(input.id)) return { ok: false, error: "invalid id" };
  if (typeof input.status !== "string" || !STATUSES.includes(input.status)) return { ok: false, error: "invalid status" };
  let note = "";
  if (input.note !== undefined && input.note !== null) {
    note = cleanText(input.note, MAX_STATUS_NOTE, false);
    if (note === null) return { ok: false, error: "invalid note" };
  }
  return { ok: true, value: { id: input.id, status: input.status, note } };
}

/* Body: { id, status, note? } or { items: [ { id, status, note? }, ... ] } (1..200, ids unique).
   Returns { ok: true, value: [items] } or { ok: false, error }. */
export function validateStatusBody(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "body must be a JSON object" };
  if (!Object.prototype.hasOwnProperty.call(input, "items")) {
    const v = validateStatusItem(input);
    return v.ok ? { ok: true, value: [v.value] } : v;
  }
  if (Object.keys(input).length !== 1) return { ok: false, error: "items must be the only field" };
  const list = input.items;
  if (!Array.isArray(list) || !list.length) return { ok: false, error: "items must be a non-empty array" };
  if (list.length > MAX_STATUS_BATCH) return { ok: false, error: "too many items (max " + MAX_STATUS_BATCH + ")" };
  const out = [];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const v = validateStatusItem(list[i]);
    if (!v.ok) return { ok: false, error: "items[" + i + "]: " + v.error };
    if (seen.has(v.value.id)) return { ok: false, error: "items[" + i + "]: duplicate id" };
    seen.add(v.value.id);
    out.push(v.value);
  }
  return { ok: true, value: out };
}

/* ?status= on the export: missing/empty/"active" = open + in_progress, "all", or a comma list of statuses.
   Returns the statuses in canonical order, or null when invalid. */
export function parseStatusFilter(param) {
  if (param === null || param === undefined || param === "" || param === "active") return ACTIVE_STATUSES.slice();
  if (param === "all") return STATUSES.slice();
  const parts = String(param).split(",").map((s) => s.trim());
  if (parts.length > STATUSES.length || parts.some((s) => !STATUSES.includes(s))) return null;
  return STATUSES.filter((s) => parts.includes(s));
}

export function withStatus(it, rec) {
  return Object.assign({}, it, {
    status: rec ? rec.status : "open", statusNote: rec ? rec.note : "", statusAt: rec ? rec.updatedAt : ""
  });
}

/* id -> { status, note, updatedAt }. A listing error throws (the caller answers 503); a single
   unreadable or malformed record is skipped, so that comment counts as open. */
async function readStatuses(deps, access) {
  let blobs = [];
  let cursor;
  do {
    const page = await deps.list({ prefix: STATUS_PREFIX, cursor, limit: 1000 });
    blobs = blobs.concat(page.blobs || []);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const files = blobs.filter((b) => STATUS_FILE.test(b.pathname));
  const map = new Map();
  await mapLimit(files, 8, async (b) => {
    const id = STATUS_FILE.exec(b.pathname)[1];
    try {
      const r = await deps.get(b.pathname, { access, useCache: false });
      if (!r || r.statusCode !== 200 || !r.stream) return;
      const o = JSON.parse(await new Response(r.stream).text());
      if (!o || o.id !== id || !STATUSES.includes(o.status)) return;
      map.set(id, {
        status: o.status, note: typeof o.note === "string" ? o.note : "", updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : ""
      });
    } catch { /* skip: counts as open */ }
  });
  return map;
}

/* ---------- Handlers ---------- */
const postLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
const authFailLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

export function blobAccess(env) {
  return env.FEEDBACK_BLOB_ACCESS === "public" ? "public" : "private";
}

/* deps: { put, env, limiter, now, logoIds } */
export function createFeedbackHandler(deps) {
  const env = deps.env || process.env;
  const limiter = deps.limiter || postLimiter;
  return async function handle(request) {
    if (request.method !== "POST") return json(405, { ok: false, error: "method not allowed" }, { Allow: "POST" });
    if (isCrossSite(request)) return json(403, { ok: false, error: "cross-site request" });
    const rl = limiter(clientIp(request));
    if (!rl.allowed) return json(429, { ok: false, error: "too many requests" }, { "Retry-After": String(rl.retryAfter) });
    const body = await readJsonBody(request);
    if (!body.ok) return json(body.status, { ok: false, error: body.error });
    const v = validateFeedback(body.value, { logoIds: deps.logoIds });
    if (!v.ok) return json(400, { ok: false, error: v.error });
    const { website, ...item } = v.value;
    if (website) return json(200, { ok: true, id: "ok" });   // honeypot: look successful, store nothing
    const now = deps.now ? deps.now() : new Date();
    const { id, pathname } = newPathname(now);
    const ua = (request.headers.get("user-agent") || "").replace(CTRL_LINE, " ").slice(0, 300);
    const record = Object.assign({ id, receivedAt: now.toISOString() }, item, { userAgent: ua });
    try {
      await deps.put(pathname, JSON.stringify(record), {
        access: blobAccess(env), contentType: "application/json", addRandomSuffix: false, allowOverwrite: false
      });
    } catch (err) {
      console.error("feedback: storage failed:", err && err.name);
      return json(503, { ok: false, error: "storage unavailable" });
    }
    return json(201, { ok: true, id, receivedAt: record.receivedAt });
  };
}

async function mapLimit(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  });
  await Promise.all(workers);
  return out;
}

/* deps: { list, get, env, limiter } */
export function createExportHandler(deps) {
  const env = deps.env || process.env;
  const limiter = deps.limiter || authFailLimiter;
  return async function handle(request) {
    if (request.method !== "GET") return json(405, { ok: false, error: "method not allowed" }, { Allow: "GET" });
    const denied = adminDenied(request, env, limiter);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const format = params.get("format") === "csv" ? "csv" : "json";
    const wanted = parseStatusFilter(params.get("status"));
    if (!wanted) return json(400, { ok: false, error: "invalid status" });
    const access = blobAccess(env);
    let blobs = [];
    try {
      let cursor;
      do {
        const page = await deps.list({ prefix: PREFIX, cursor, limit: 1000 });
        blobs = blobs.concat(page.blobs || []);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    } catch (err) {
      console.error("feedback-export: list failed:", err && err.name);
      return json(503, { ok: false, error: "storage unavailable" });
    }
    const files = blobs.filter((b) => /^feedback\/[\w-]+\.json$/.test(b.pathname));
    const read = await mapLimit(files, 8, async (b) => {
      try {
        const r = await deps.get(b.pathname, { access });
        if (!r || r.statusCode !== 200 || !r.stream) return null;
        const text = await new Response(r.stream).text();
        const o = JSON.parse(text);
        return o && typeof o === "object" ? o : null;
      } catch { return null; }
    });
    const seen = new Set();
    const items = read.filter(Boolean)
      .sort((a, b) => String(a.receivedAt).localeCompare(String(b.receivedAt)))
      .filter((it) => { if (!it.clientId) return true; if (seen.has(it.clientId)) return false; seen.add(it.clientId); return true; })
      .map(withScreenId);
    let statuses;
    try { statuses = await readStatuses(deps, access); } catch (err) {
      console.error("feedback-export: status list failed:", err && err.name);
      return json(503, { ok: false, error: "storage unavailable" });
    }
    const all = items.map((it) => withStatus(it, statuses.get(it.id)));
    const shown = all.filter((it) => wanted.includes(it.status));
    const day = new Date().toISOString().slice(0, 10);
    const headers = Object.assign({}, NO_STORE, { "Content-Disposition": 'attachment; filename="tamargi-feedback-' + day + "." + format + '"' });
    if (format === "csv") {
      return new Response(toCsv(shown), { status: 200, headers: Object.assign({ "Content-Type": "text/csv; charset=utf-8" }, headers) });
    }
    return new Response(JSON.stringify({ count: shown.length, total: all.length, statuses: wanted, exportedAt: new Date().toISOString(), items: shown }, null, 2),
      { status: 200, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, headers) });
  };
}

/* POST /api/feedback-status — admin sets the status of one comment or a batch.
   deps: { put, env, limiter, now }. Writes are idempotent, so a failed batch can simply be sent again. */
export function createStatusHandler(deps) {
  const env = deps.env || process.env;
  const limiter = deps.limiter || authFailLimiter;
  return async function handle(request) {
    if (request.method !== "POST") return json(405, { ok: false, error: "method not allowed" }, { Allow: "POST" });
    if (isCrossSite(request)) return json(403, { ok: false, error: "cross-site request" });
    const denied = adminDenied(request, env, limiter);
    if (denied) return denied;
    const body = await readJsonBody(request, MAX_STATUS_BODY);
    if (!body.ok) return json(body.status, { ok: false, error: body.error });
    const v = validateStatusBody(body.value);
    if (!v.ok) return json(400, { ok: false, error: v.error });
    const updatedAt = (deps.now ? deps.now() : new Date()).toISOString();
    const access = blobAccess(env);
    const results = await mapLimit(v.value, 8, async (it) => {
      try {
        await deps.put(statusPath(it.id), JSON.stringify({ id: it.id, status: it.status, note: it.note, updatedAt }), {
          access, contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60
        });
        return null;
      } catch (err) {
        console.error("feedback-status: storage failed:", err && err.name);
        return it.id;
      }
    });
    const failed = results.filter(Boolean);
    const updated = v.value.length - failed.length;
    if (failed.length) return json(503, { ok: false, error: "storage unavailable", updated, failed });
    return json(200, { ok: true, updated, updatedAt, items: v.value.map((it) => ({ id: it.id, status: it.status, note: it.note })) });
  };
}

/* ---------- Delete (admin removes duplicate comments) ---------- */
export const MAX_DELETE_BATCH = 50;
export const MAX_DELETE_BODY = 4 * 1024;   // 50 x (32-char id + quotes/comma) ~ 1.8 KB

/* Body: { ids: [ "<32 hex>", ... ] } (1..50, unique). Returns { ok: true, value: [ids] } or { ok: false, error }. */
export function validateDeleteBody(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "body must be a JSON object" };
  if (Object.keys(input).length !== 1 || !Object.prototype.hasOwnProperty.call(input, "ids")) return { ok: false, error: "ids must be the only field" };
  const ids = input.ids;
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: "ids must be a non-empty array" };
  if (ids.length > MAX_DELETE_BATCH) return { ok: false, error: "too many ids (max " + MAX_DELETE_BATCH + ")" };
  const seen = new Set();
  for (let i = 0; i < ids.length; i++) {
    if (typeof ids[i] !== "string" || !RECORD_ID.test(ids[i])) return { ok: false, error: "ids[" + i + "]: invalid id" };
    if (seen.has(ids[i])) return { ok: false, error: "ids[" + i + "]: duplicate id" };
    seen.add(ids[i]);
  }
  return { ok: true, value: ids.slice() };
}

/* POST /api/feedback-delete — admin permanently deletes comments by id.
   deps: { list, del, env, limiter }. Finds feedback/<stamp>-<id>.json and deletes it plus feedback-status/<id>.json.
   The status blob is deleted for every requested id (del of a missing blob is a no-op), so a retry after a
   partial failure also clears an orphaned status. Response: { ok, deleted: [ids], notFound: [ids] }. */
export function createDeleteHandler(deps) {
  const env = deps.env || process.env;
  const limiter = deps.limiter || authFailLimiter;
  return async function handle(request) {
    if (request.method !== "POST") return json(405, { ok: false, error: "method not allowed" }, { Allow: "POST" });
    if (isCrossSite(request)) return json(403, { ok: false, error: "cross-site request" });
    const denied = adminDenied(request, env, limiter);
    if (denied) return denied;
    const body = await readJsonBody(request, MAX_DELETE_BODY);
    if (!body.ok) return json(body.status, { ok: false, error: body.error });
    const v = validateDeleteBody(body.value);
    if (!v.ok) return json(400, { ok: false, error: v.error });
    const wanted = new Set(v.value);
    const matches = new Map();   // id -> [pathnames]
    try {
      let cursor;
      do {
        const page = await deps.list({ prefix: PREFIX, cursor, limit: 1000 });
        for (const b of page.blobs || []) {
          const m = /^feedback\/[\w-]+-([0-9a-f]{32})\.json$/.exec(b && b.pathname);
          if (m && wanted.has(m[1])) matches.set(m[1], (matches.get(m[1]) || []).concat(b.pathname));
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    } catch (err) {
      console.error("feedback-delete: list failed:", err && err.name);
      return json(503, { ok: false, error: "storage unavailable" });
    }
    const deleted = v.value.filter((id) => matches.has(id));
    const notFound = v.value.filter((id) => !matches.has(id));
    const paths = [].concat(...deleted.map((id) => matches.get(id)), v.value.map(statusPath));
    try {
      await deps.del(paths);
    } catch (err) {
      console.error("feedback-delete: storage failed:", err && err.name);
      return json(503, { ok: false, error: "storage unavailable" });
    }
    return json(200, { ok: true, deleted, notFound });
  };
}
