// Discount rules (assets/money.js): the owner defines them, reception picks only a rule valid now for this patient.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/money.js");
const D = globalThis.TamargiData;
const M = globalThis.TamargiMoney;
const rule = (org, id) => D.discountRules[org].find((r) => r.id === id);
const ctx = (o) => ({ today: "2026-11-14", time: 17.5, services: ["n-im-c"], categories: [], ...o });

test("age is whole years from the date of birth", () => {
  assert.equal(M.ageYears("1964-03-28", "2026-11-14"), 62);
  assert.equal(M.ageYears("1966-11-15", "2026-11-14"), 59, "birthday tomorrow");
  assert.equal(M.ageYears("1966-11-14", "2026-11-14"), 60, "birthday today");
  assert.equal(M.ageYears("", "2026-11-14"), null);
  assert.equal(M.ageYears("2027-01-01", "2026-11-14"), null);
});

test("seniors rule: 60+ from the DOB, with the age in the reason", () => {
  const r = rule("nile", "dr-elderly");
  assert.deepEqual(M.ruleStatus(r, ctx({ dob: "1964-03-28" })), { ok: true });
  assert.deepEqual(M.ruleStatus(r, ctx({ dob: "1984-03-28" })), { ok: false, code: "age-min", age: 42, need: 60 });
  assert.equal(M.ruleStatus(r, ctx({ dob: null })).code, "age-unknown");
});

test("date window: Eid offer is not valid before it starts or after it ends", () => {
  const r = rule("nile", "dr-eid");
  assert.equal(M.ruleStatus(r, ctx()).code, "before");
  assert.equal(M.ruleStatus(r, ctx({ today: "2027-03-10" })).ok, true);
  assert.equal(M.ruleStatus(r, ctx({ today: "2027-03-14" })).ok, true, "last day inclusive");
  assert.equal(M.ruleStatus(r, ctx({ today: "2027-03-15" })).code, "after");
});

test("time-of-day window, also across midnight", () => {
  const r = rule("nile", "dr-morning");
  assert.equal(M.ruleStatus(r, ctx({ time: 10 })).ok, true);
  assert.equal(M.ruleStatus(r, ctx()).code, "time");
  const night = { ...r, timeFrom: 22, timeTo: 2 };
  assert.equal(M.ruleStatus(night, ctx({ time: 23 })).ok, true);
  assert.equal(M.ruleStatus(night, ctx({ time: 1 })).ok, true);
  assert.equal(M.ruleStatus(night, ctx({ time: 12 })).code, "time");
});

test("services: a consult-only rule needs a consult on the bill", () => {
  const r = rule("nile", "dr-morning");
  assert.equal(M.ruleStatus(r, ctx({ time: 10, services: ["n-im-f"] })).code, "service");
  assert.equal(M.ruleBase(r, [{ service: "n-im-c", qty: 1, price: 400 }, { service: "n-lz-s", qty: 1, price: 600 }], 1), 400);
  assert.equal(M.ruleBase(rule("nile", "dr-elderly"), [{ service: "n-im-c", qty: 1, price: 400 }, { service: "n-lz-s", qty: 1, price: 600 }], 0.8), 800);
});

test("category rule needs the patient's category", () => {
  const r = rule("nile", "dr-colleague");
  assert.equal(M.ruleStatus(r, ctx()).code, "category");
  assert.equal(M.ruleStatus(r, ctx({ categories: D.patientCats["n-p4"] })).ok, true);
});

test("voucher and referral need a valid code", () => {
  const v = rule("nile", "dr-voucher");
  assert.equal(M.ruleStatus(v, ctx()).code, "code-needed");
  assert.equal(M.ruleStatus(v, ctx({ code: "nope" })).code, "code-bad");
  assert.equal(M.ruleStatus(v, ctx({ code: " nile50 " })).ok, true, "case and spaces do not matter");
  assert.equal(M.ruleStatus(v, ctx({ today: "2027-01-02", code: "NILE50" })).code, "after");
  const ref = rule("nile", "dr-referral");
  const referralOk = (c) => c === "0012";
  assert.equal(M.ruleStatus(ref, ctx({ code: "0099", referralOk })).code, "code-bad");
  assert.equal(M.ruleStatus(ref, ctx({ code: "0012", referralOk })).ok, true);
});

test("inactive rules are never valid", () => {
  assert.equal(M.ruleStatus(rule("nile", "dr-ramadan"), ctx({ today: "2027-02-10" })).code, "inactive");
});

test("amount: percent rounds, fixed never goes above the base", () => {
  assert.equal(M.ruleAmount({ kind: "pct", value: 5 }, 450), 23);
  assert.equal(M.ruleAmount({ kind: "fixed", value: 50 }, 450), 50);
  assert.equal(M.ruleAmount({ kind: "fixed", value: 50 }, 30), 30);
});

test("settings validation and stored rules are checked before use", () => {
  D.discountRules.nile.forEach((r) => assert.deepEqual(M.validRule(r), [], r.id));
  assert.ok(M.validRule({ ar: "", en: "x", kind: "pct", value: 5 }).includes("name"));
  assert.ok(M.validRule({ ar: "a", en: "b", kind: "pct", value: 120 }).includes("value"));
  assert.ok(M.validRule({ ar: "a", en: "b", kind: "pct", value: 5, from: "2027-02-01", to: "2027-01-01" }).includes("dates"));
  assert.ok(M.validRule({ ar: "a", en: "b", kind: "pct", value: 5, timeFrom: 9 }).includes("time"));
  assert.ok(M.validRule({ ar: "a", en: "b", kind: "pct", value: 5, minAge: 70, maxAge: 60 }).includes("age"));
  assert.ok(M.validRule({ ar: "a", en: "b", kind: "fixed", value: 5, code: "voucher", codes: [] }).includes("codes"));
  assert.equal(M.cleanRule({ id: "x", ar: "a", en: "b", kind: "pct", value: 5 }), null, "bad id");
  assert.equal(M.cleanRule({ id: "dr-a", ar: "<b>", en: "b", kind: "pct", value: 500 }), null, "bad value");
  const c = M.cleanRule({ id: "dr-a", ar: "a", en: "b", kind: "pct", value: 5, active: 1, evil: "x", category: "Bad Cat" });
  assert.equal(c.evil, undefined);
  assert.equal(c.category, null);
  assert.equal(c.active, true);
  assert.equal(M.rulesFrom(null, "nile", D.discountRules.nile).length, D.discountRules.nile.length);
  assert.deepEqual(M.rulesFrom({ nile: [{ id: "bad" }] }, "nile", D.discountRules.nile), [], "a saved empty / bad list means no rules");
});

test("receipt proof: only a base64 image is drawn", () => {
  assert.equal(M.proofSrc({ data: "data:image/jpeg;base64,AAAA" }), "data:image/jpeg;base64,AAAA");
  assert.equal(M.proofSrc({ data: "data:image/svg+xml;base64,AAAA" }), null);
  assert.equal(M.proofSrc({ data: "javascript:alert(1)" }), null);
  assert.equal(M.proofSrc({ name: "x.pdf" }), null);
  assert.equal(M.proofNeeded("instapay"), true);
  assert.equal(M.proofNeeded("cash"), false);
});
