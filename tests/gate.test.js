/* node --test — access gate: hashes, cookie check, next sanitising, unlock handler and middleware decisions.
   Uses a throwaway test secret via the env-var overrides; the real secret is never in the repo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import middleware, { decide, cookieValid, readCookie, expectedCookieHash, COOKIE_HASH, PUBLIC_PATHS } from "../middleware.js";
import { createUnlockHandler, secretMatches, safeNext, cookieValueFor, expectedLoginHash, LOGIN_HASH } from "../api/unlock.js";
import { createRateLimiter } from "../api/_lib/feedback-core.js";

const h = (s) => createHash("sha256").update(s).digest("hex");
const SECRET = "tmg-test-only-abc12-def34";
const ENV = { PROTOTYPE_LOGIN_HASH: h("login:" + SECRET), PROTOTYPE_COOKIE_HASH: h(h("cookie:" + SECRET)) };
const GOOD_COOKIE = h("cookie:" + SECRET);
const BASE = "https://proto.example.com";

const req = (path, cookie) => new Request(BASE + path, { headers: cookie ? { cookie } : {} });
const unlockReq = (fields, headers = {}) => new Request(BASE + "/api/unlock", {
  method: "POST",
  headers: Object.assign({ "content-type": "application/x-www-form-urlencoded", host: "proto.example.com", "x-real-ip": "9.9.9.9" }, headers),
  body: new URLSearchParams(fields).toString()
});
const openLimiter = () => ({ allowed: true, retryAfter: 0 });

test("built-in hashes are sha256 hex and the env overrides win only when valid", () => {
  assert.match(LOGIN_HASH, /^[0-9a-f]{64}$/);
  assert.match(COOKIE_HASH, /^[0-9a-f]{64}$/);
  assert.equal(expectedLoginHash({}), LOGIN_HASH);
  assert.equal(expectedLoginHash({ PROTOTYPE_LOGIN_HASH: "nope" }), LOGIN_HASH);
  assert.equal(expectedLoginHash(ENV), ENV.PROTOTYPE_LOGIN_HASH);
  assert.equal(expectedCookieHash({}), COOKIE_HASH);
  assert.equal(expectedCookieHash(ENV), ENV.PROTOTYPE_COOKIE_HASH);
});

test("secretMatches compares sha256('login:' + input) with the hash", () => {
  assert.equal(secretMatches(SECRET, ENV.PROTOTYPE_LOGIN_HASH), true);
  assert.equal(secretMatches(SECRET + "x", ENV.PROTOTYPE_LOGIN_HASH), false);
  assert.equal(secretMatches("", ENV.PROTOTYPE_LOGIN_HASH), false);
  assert.equal(secretMatches(undefined, ENV.PROTOTYPE_LOGIN_HASH), false);
  assert.equal(secretMatches(SECRET, LOGIN_HASH), false); // the test secret is not the real one
  assert.equal(cookieValueFor(SECRET), GOOD_COOKIE);
});

test("cookieValid accepts only a cookie whose sha256 is the cookie hash", async () => {
  assert.equal(await cookieValid(GOOD_COOKIE, ENV.PROTOTYPE_COOKIE_HASH), true);
  assert.equal(await cookieValid(h("cookie:wrong"), ENV.PROTOTYPE_COOKIE_HASH), false);
  assert.equal(await cookieValid(ENV.PROTOTYPE_COOKIE_HASH, ENV.PROTOTYPE_COOKIE_HASH), false); // the hash itself is not a key
  assert.equal(await cookieValid("", ENV.PROTOTYPE_COOKIE_HASH), false);
  assert.equal(await cookieValid(GOOD_COOKIE.toUpperCase(), ENV.PROTOTYPE_COOKIE_HASH), false);
  assert.equal(readCookie("a=1; tmg_gate=abc ; b=2", "tmg_gate"), "abc");
  assert.equal(readCookie("xtmg_gate=abc", "tmg_gate"), "");
});

test("safeNext keeps same-origin paths and rejects everything else", () => {
  assert.equal(safeNext("/screens/reception-queue.html?org=nile#x"), "/screens/reception-queue.html?org=nile#x");
  for (const bad of ["https://evil.com/", "//evil.com", "/\\evil.com", "\\\\evil.com", "evil.com", "javascript:alert(1)",
    "/\tx", "/gate.html", "/api/feedback", "", null, undefined, "/" + "a".repeat(600)]) {
    assert.equal(safeNext(bad), "/", String(bad));
  }
  assert.equal(safeNext("/a/../index.html"), "/index.html");
});

test("unlock: right secret sets the cookie and redirects to next", async () => {
  const handle = createUnlockHandler({ env: ENV, limiter: openLimiter });
  const res = await handle(unlockReq({ secret: SECRET, next: "/screens/reception-queue.html" }));
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/screens/reception-queue.html");
  const c = res.headers.get("set-cookie");
  assert.ok(c.startsWith("tmg_gate=" + GOOD_COOKIE + ";"));
  for (const flag of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=2592000"]) assert.ok(c.includes(flag), flag);
});

test("unlock: wrong secret, cross-site, bad body and GET never set a cookie", async () => {
  const handle = createUnlockHandler({ env: ENV, limiter: openLimiter });
  const wrong = await handle(unlockReq({ secret: "tmg-wrong", next: "/index.html" }));
  assert.equal(wrong.status, 303);
  assert.equal(wrong.headers.get("location"), "/gate.html?error=wrong&next=%2Findex.html");
  assert.equal(wrong.headers.get("set-cookie"), null);
  const evilNext = await handle(unlockReq({ secret: SECRET, next: "//evil.com" }));
  assert.equal(evilNext.headers.get("location"), "/");
  const cross = await handle(unlockReq({ secret: SECRET }, { origin: "https://evil.com" }));
  assert.equal(cross.headers.get("set-cookie"), null);
  const json = await handle(new Request(BASE + "/api/unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: SECRET }) }));
  assert.equal(json.headers.get("set-cookie"), null);
  const get = await handle(new Request(BASE + "/api/unlock"));
  assert.equal(get.status, 303);
  assert.equal(get.headers.get("location"), "/gate.html");
});

test("unlock: rate limit per IP blocks even the right secret", async () => {
  const handle = createUnlockHandler({ env: ENV, limiter: createRateLimiter({ limit: 3, windowMs: 60000 }) });
  for (let i = 0; i < 3; i++) await handle(unlockReq({ secret: "wrong" + i }));
  const blocked = await handle(unlockReq({ secret: SECRET }));
  assert.match(blocked.headers.get("location"), /error=rate/);
  assert.equal(blocked.headers.get("set-cookie"), null);
  const other = await handle(unlockReq({ secret: SECRET }, { "x-real-ip": "8.8.8.8" }));
  assert.ok(other.headers.get("set-cookie"));
});

test("middleware: public paths pass, pages redirect to the gate, api returns 401", async () => {
  for (const p of PUBLIC_PATHS) assert.equal((await decide(req(p), ENV)).action, "allow", p);
  assert.deepEqual(await decide(req("/"), ENV), { action: "redirect", location: "/gate.html" });
  assert.deepEqual(await decide(req("/screens/reception-queue.html?org=nile"), ENV),
    { action: "redirect", location: "/gate.html?next=%2Fscreens%2Freception-queue.html%3Forg%3Dnile" });
  for (const p of ["/assets/tamargi.css", "/feedback-admin.html", "/assets/brand/symbol.svg", "/gate.html.bak", "/prototype.zip"]) {
    assert.equal((await decide(req(p), ENV)).action, "redirect", p);
  }
  for (const p of ["/api/logo-votes", "/api/feedback", "/api/feedback-export", "/api"]) assert.equal((await decide(req(p), ENV)).action, "deny", p);
  assert.equal((await decide(req("/api/logo-votes", "tmg_gate=" + h("cookie:nope")), ENV)).action, "deny");
  assert.equal((await decide(req("/api/logo-votes", "tmg_gate=" + GOOD_COOKIE), ENV)).action, "allow");
  assert.equal((await decide(req("/screens/reception-queue.html", "x=1; tmg_gate=" + GOOD_COOKIE), ENV)).action, "allow");
});

test("middleware default export: 302 to the gate, 401 JSON for api, continue header when allowed", async () => {
  const r1 = await middleware(req("/index.html"));
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get("location"), "/gate.html?next=%2Findex.html");
  assert.equal(r1.headers.get("cache-control"), "no-store");
  const r2 = await middleware(req("/api/logo-votes"));
  assert.equal(r2.status, 401);
  assert.match(r2.headers.get("content-type"), /application\/json/);
  const r3 = await middleware(req("/gate.html"));
  assert.equal(r3.headers.get("x-middleware-next"), "1");
});
