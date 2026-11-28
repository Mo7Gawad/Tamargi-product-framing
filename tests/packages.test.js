// Prepaid session packages (assets/packages.js): attendance-only deduction, expiry, freeze, transfer, refund, sale.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/packages.js");
await import("../assets/demo-data.js");
const P = globalThis.TamargiPackages;
const D = globalThis.TamargiData;

const laser = { id: "pk-x", sessions: 6, price: 4200, validityDays: 180, transferable: true, freezeMaxDays: 30, refund: { kind: "pro-rata", feePct: 10 } };
const fresh = (over) => Object.assign({ id: "p1", patient: "a", def: "pk-x", bought: "2026-11-01", paid: 4200, used: [], frozen: null, expires: "2027-04-30", status: "active" }, over || {});

test("attending deducts one session: 6 -> 5", () => {
  const r = P.attend(fresh(), laser, { date: "2026-11-14", appt: "x", attended: true });
  assert.equal(r.ok, true); assert.equal(r.deducted, true);
  assert.equal(r.before, 6); assert.equal(r.after, 5);
  assert.equal(P.left(r.pp, laser), 5);
});

test("a no-show is logged but deducts nothing: stays 6", () => {
  const pp = fresh();
  const r = P.attend(pp, laser, { date: "2026-11-14", attended: false });
  assert.equal(r.ok, true); assert.equal(r.deducted, false);
  assert.equal(r.after, 6); assert.equal(r.pp.used.length, 1);
  assert.equal(pp.used.length, 0, "input is not changed");
});

test("booking alone never deducts; frozen, expired and used-up packages refuse attendance", () => {
  assert.equal(P.left(fresh(), laser), 6);
  const frozen = fresh({ frozen: { from: "2026-11-10", to: "2026-11-20" } });
  assert.equal(P.attend(frozen, laser, { date: "2026-11-14", attended: true }).reason, "frozen");
  assert.equal(P.attend(fresh({ expires: "2026-11-01" }), laser, { date: "2026-11-14", attended: true }).reason, "expired");
  const done = fresh({ used: Array.from({ length: 6 }, (_, i) => ({ date: "2026-10-0" + (i + 1), attended: true })) });
  assert.equal(P.attend(done, laser, { date: "2026-11-14", attended: true }).reason, "used-up");
});

test("demo data: n-p27's physio package attends 7 -> 6, no-show keeps 7", () => {
  const pp = D.patientPackages.find((x) => x.id === "pp3"), def = D.packageDefs.find((d) => d.id === pp.def);
  assert.equal(P.left(pp, def), D.packageLeft(pp));
  assert.equal(P.attend(pp, def, { date: D.today, attended: true }).after, P.left(pp, def) - 1);
  assert.equal(P.attend(pp, def, { date: D.today, attended: false }).after, P.left(pp, def));
});

test("expiry notice: expiring within 7 days, expired after the date", () => {
  assert.equal(P.status(fresh({ expires: "2026-11-19" }), laser, "2026-11-14").kind, "expiring");
  assert.equal(P.status(fresh({ expires: "2026-11-19" }), laser, "2026-11-14").days, 5);
  assert.equal(P.status(fresh({ expires: "2026-11-10" }), laser, "2026-11-14").kind, "expired");
  assert.equal(P.status(fresh(), laser, "2026-11-14").kind, "active");
  const pp2 = D.patientPackages.find((x) => x.id === "pp2"), def2 = D.packageDefs.find((d) => d.id === pp2.def);
  assert.equal(P.status(pp2, def2, D.today).kind, "expiring");
});

test("freezing 14 days moves the expiry by 14 days, within the allowed maximum", () => {
  const r = P.freeze(fresh(), laser, { from: "2026-11-15", days: 14 });
  assert.equal(r.ok, true);
  assert.equal(r.newExpiry, "2027-05-14");
  assert.equal(P.daysBetween("2027-04-30", r.newExpiry), 14);
  assert.equal(r.pp.frozen.to, "2026-11-28");
  assert.equal(P.freeze(fresh(), laser, { from: "2026-11-15", days: 31 }).reason, "too-long");
  assert.equal(P.freeze(fresh(), Object.assign({}, laser, { freezeMaxDays: 0 }), { from: "2026-11-15", days: 5 }).reason, "not-allowed");
  assert.equal(P.freeze(fresh(), laser, { from: "2026-11-15", days: 0 }).reason, "days");
});

test("transfer moves the remaining sessions to a family member only", () => {
  const pp = fresh({ used: [{ date: "2026-11-02", attended: true }, { date: "2026-11-05", attended: false }] });
  const r = P.transfer(pp, laser, { to: "b", family: [{ patient: "b", rel: "sibling" }], date: "2026-11-14", id: "p9" });
  assert.equal(r.ok, true); assert.equal(r.sessions, 5);
  assert.equal(P.left(r.to, laser), 5); assert.equal(r.to.patient, "b"); assert.equal(r.to.transferredFrom, "p1");
  assert.equal(P.left(r.from, laser), 0); assert.equal(r.from.status, "transferred");
  assert.equal(P.transfer(pp, laser, { to: "c", family: [{ patient: "b" }], date: "2026-11-14" }).reason, "not-family");
  assert.equal(P.transfer(pp, Object.assign({}, laser, { transferable: false }), { to: "b", family: ["b"], date: "2026-11-14" }).reason, "not-transferable");
  const twin = D.patientPackages.find((x) => x.id === "pp7"), fam = D.patient(twin.patient).family;
  assert.ok(fam.some((f) => f.patient === "m-p13"), "demo twins are family");
});

test("refund: used sessions at the single price, the rest minus the fee", () => {
  const pp = fresh({ used: [{ date: "2026-11-02", attended: true }, { date: "2026-11-09", attended: true }, { date: "2026-11-10", attended: false }] });
  const r = P.refund(pp, laser, { singlePrice: 900 });
  assert.equal(r.used, 2); assert.equal(r.usedValue, 1800);
  assert.equal(r.refundable, 2400); assert.equal(r.fee, 240); assert.equal(r.net, 2160);
  const none = P.refund(fresh({ used: Array.from({ length: 5 }, () => ({ attended: true })) }), laser, { singlePrice: 900 });
  assert.equal(none.refundable, 0); assert.equal(none.net, 0);
});

test("sale: expiry from validity, instalments add up to the price", () => {
  const r = P.sell(laser, { patient: "a", date: "2026-11-14", instalments: 3 });
  assert.equal(r.pp.expires, "2027-05-13");
  assert.equal(P.left(r.pp, laser), 6);
  assert.equal(r.schedule.length, 3);
  assert.equal(r.schedule.reduce((s, x) => s + x.amount, 0), 4200);
  assert.equal(r.schedule[1].due, "2026-12-14");
  assert.deepEqual(P.instalments(1000, 3, "2026-11-14").map((x) => x.amount), [334, 333, 333]);
});
