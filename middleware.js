/* Vercel Routing Middleware: the access gate. Runs before every request, static files included.
   Without a valid tmg_gate cookie, pages and assets redirect to /gate.html and /api/* returns 401.
   The repo holds only COOKIE_HASH = sha256(cookie value); the cookie value is sha256hex("cookie:" + secret),
   set by api/unlock.js. Override with the env var PROTOTYPE_COOKIE_HASH. See README "Access gate". */
import { next } from "@vercel/functions";

export const COOKIE_NAME = "tmg_gate";
export const COOKIE_HASH = "3d8a0fbe528444f6efea0f27cef36487430abf7bb0ee493a9778434cbc99fc1a";
const HEX64 = /^[0-9a-f]{64}$/;

/* Reachable without the cookie: the gate page, the unlock endpoint and the brand files the gate shows. */
export const PUBLIC_PATHS = new Set([
  "/gate.html",
  "/api/unlock",
  "/robots.txt",
  "/assets/brand/favicon.svg",
  "/assets/brand/lockup.svg",
  "/assets/brand/lockup-dark.svg"
]);

export const config = { matcher: ["/(.*)"] };

export function expectedCookieHash(env) {
  const v = env && typeof env.PROTOTYPE_COOKIE_HASH === "string" ? env.PROTOTYPE_COOKIE_HASH.trim().toLowerCase() : "";
  return HEX64.test(v) ? v : COOKIE_HASH;
}

export function readCookie(header, name) {
  if (typeof header !== "string") return "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function cookieValid(value, hash = COOKIE_HASH) {
  if (typeof value !== "string" || !HEX64.test(value)) return false;
  return sameHex(await sha256hex(value), hash);
}

/* Pure decision, so tests can cover it: "allow" | "redirect" | "deny". */
export async function decide(request, env) {
  const url = new URL(request.url);
  if (PUBLIC_PATHS.has(url.pathname)) return { action: "allow" };
  const value = readCookie(request.headers.get("cookie"), COOKIE_NAME);
  if (await cookieValid(value, expectedCookieHash(env))) return { action: "allow" };
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return { action: "deny" };
  const target = url.pathname + url.search;
  return { action: "redirect", location: "/gate.html" + (target === "/" ? "" : "?next=" + encodeURIComponent(target)) };
}

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export default async function middleware(request) {
  const env = typeof process !== "undefined" ? process.env : {};
  const d = await decide(request, env);
  if (d.action === "allow") return next();
  if (d.action === "deny") {
    return new Response(JSON.stringify({ error: "locked: enter the access secret at /gate.html" }), {
      status: 401, headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, NO_STORE)
    });
  }
  return new Response(null, { status: 302, headers: Object.assign({ Location: d.location }, NO_STORE) });
}
