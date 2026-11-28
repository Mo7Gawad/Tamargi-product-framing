/* POST /api/unlock (form: secret, next) — the access gate's login. On the right secret it sets the
   tmg_gate cookie (sha256hex("cookie:" + secret)) and redirects to the same-origin `next` path.
   The repo holds only LOGIN_HASH = sha256hex("login:" + secret); override with env PROTOTYPE_LOGIN_HASH. */
import { createHash, timingSafeEqual } from "node:crypto";
import { createRateLimiter, clientIp, isCrossSite } from "./_lib/feedback-core.js";

export const LOGIN_HASH = "256f29323a2f075943a6994b0f77ca87e67337b516ebd488ddd50bf8fd3cef82";
export const COOKIE_NAME = "tmg_gate";
export const MAX_AGE = 30 * 24 * 60 * 60;
const MAX_BODY = 2048;
const HEX64 = /^[0-9a-f]{64}$/;

const sha256hex = (s) => createHash("sha256").update(s, "utf8").digest("hex");

export function expectedLoginHash(env) {
  const v = env && typeof env.PROTOTYPE_LOGIN_HASH === "string" ? env.PROTOTYPE_LOGIN_HASH.trim().toLowerCase() : "";
  return HEX64.test(v) ? v : LOGIN_HASH;
}

export function secretMatches(input, hash = LOGIN_HASH) {
  if (typeof input !== "string" || !input || input.length > 200) return false;
  return timingSafeEqual(Buffer.from(sha256hex("login:" + input), "hex"), Buffer.from(hash, "hex"));
}

export const cookieValueFor = (secret) => sha256hex("cookie:" + secret);

/* Only a same-origin path: starts with one "/", no "//", no backslash, no control characters. */
export function safeNext(v) {
  if (typeof v !== "string" || !v.startsWith("/") || v.length > 512) return "/";
  if (v.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(v)) return "/";
  let u;
  try { u = new URL(v, "https://gate.invalid"); } catch { return "/"; }
  if (u.origin !== "https://gate.invalid") return "/";
  if (u.pathname === "/gate.html" || u.pathname.startsWith("/api/")) return "/";
  return u.pathname + u.search + u.hash;
}

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const redirect = (location, extra) => new Response(null, { status: 303, headers: Object.assign({ Location: location }, BASE_HEADERS, extra || {}) });
const backToGate = (error, nextPath) => redirect("/gate.html?error=" + error + (nextPath === "/" ? "" : "&next=" + encodeURIComponent(nextPath)));

export function createUnlockHandler({ env = {}, limiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 }) } = {}) {
  return async function handle(request) {
    if (request.method !== "POST") return redirect("/gate.html", { Allow: "POST" });
    if (isCrossSite(request)) return backToGate("site", "/");
    const ct = (request.headers.get("content-type") || "").toLowerCase();
    if (!ct.startsWith("application/x-www-form-urlencoded")) return backToGate("form", "/");
    if (Number(request.headers.get("content-length") || "0") > MAX_BODY) return backToGate("form", "/");
    const text = await request.text();
    if (text.length > MAX_BODY) return backToGate("form", "/");
    const form = new URLSearchParams(text);
    const nextPath = safeNext(form.get("next"));
    if (!limiter(clientIp(request)).allowed) return backToGate("rate", nextPath);
    const secret = (form.get("secret") || "").trim();
    if (!secretMatches(secret, expectedLoginHash(env))) return backToGate("wrong", nextPath);
    const cookie = COOKIE_NAME + "=" + cookieValueFor(secret) + "; Path=/; Max-Age=" + MAX_AGE + "; HttpOnly; Secure; SameSite=Lax";
    return redirect(nextPath, { "Set-Cookie": cookie });
  };
}

const handle = createUnlockHandler({ env: process.env });

export default { fetch: handle };
