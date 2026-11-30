// Reception flows on the shared store, as the front-desk screens use them:
// quick register into a family, a walk-in that never takes a calendar slot, a taken slot refused,
// check-in keeps the evening number, deposit on an assistant booking, and the role view at the desk.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
const D = globalThis.TamargiData;
const TS = globalThis.TamargiStore;

function mem() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
function store() { const s = TS.create({ storage: mem(), session: mem(), now: () => Date.UTC(2026, 10, 14, 15, 30) }); s.attach(D); return s; }

test("a known mobile can never start a second family; a new member joins it", () => {
  const s = store();
  const r = s.createHousehold("nile", "0100 000 0218", { ar: "يوسف عادل منير الشامي", sex: "M", dob: "2020-07-01", dobApprox: true }, { source: "reception" });
  assert.equal(r.ok, false); assert.equal(r.code, "exists");
  const hh = s.findHousehold("nile", "01000000218").household;
  const p = s.addMember(hh.id, { ar: "يوسف عادل منير الشامي", sex: "M", dob: "2020-07-01", dobApprox: true, rel: "son" }, { source: "reception", branch: "tor" });
  assert.ok(p && p.household === hh.id && p.rel === "son");
  assert.ok(s.findHousehold("nile", "01000000218").members.some((m) => m.patient.id === p.id));
});

test("a walk-in is a session booking: queued without taking a calendar slot", () => {
  const s = store();
  const f = s.findHousehold("nile", "01000000218");
  const before = s.slotsFor({ doctor: "n-ahmed", branch: "tor", date: D.today, visitType: "new" }).filter((x) => x.free).length;
  const r = s.book({ org: "nile", branch: "tor", doctor: "n-ahmed", patient: f.members[1].patient.id, date: D.today, mode: "period", session: "pm", visitType: "new", source: "walkin", over: true });
  assert.ok(r.ok, JSON.stringify(r));
  const a = s.patch(r.appt.id, { status: "waiting", queueNo: 9, from: D.now, t: { arrived: D.now } });
  assert.equal(a.status, "waiting"); assert.equal(a.source, "walkin");
  const after = s.slotsFor({ doctor: "n-ahmed", branch: "tor", date: D.today, visitType: "new" }).filter((x) => x.free).length;
  assert.equal(after, before);
});

test("a slot booked in one tab is refused ('taken') in another and shows as booked", () => {
  const local = mem(), sess = mem();
  const a = TS.create({ storage: local, session: sess }); a.attach(D);
  const date = D.addDays(D.today, 2);
  const free = a.slotsFor({ doctor: "n-tarek", branch: "tor", date, visitType: "new" }).filter((x) => x.free)[0];
  assert.ok(free);
  const r1 = a.book({ org: "nile", branch: "tor", doctor: "n-tarek", patient: "n-p19", date, from: free.h, visitType: "new", source: "phone" });
  assert.ok(r1.ok);
  const r2 = a.book({ org: "nile", branch: "tor", doctor: "n-tarek", patient: "n-p20", date, from: free.h, visitType: "new", source: "phone" });
  assert.equal(r2.code, "taken");
  const slot = a.slotsFor({ doctor: "n-tarek", branch: "tor", date, visitType: "new" }).filter((x) => Math.abs(x.h - free.h) < 1e-6)[0];
  assert.equal(slot.free, false); assert.equal(slot.reason, "booked");
});

test("an assistant evening booking keeps its number and takes a deposit on the same booking", () => {
  const s = store();
  const r = s.book({ org: "nile", branch: "tor", doctor: "n-karim", patient: "n-f2", date: D.today, mode: "period", session: "pm", source: "web" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.appt.status, "confirmed"); assert.equal(r.appt.source, "online"); assert.ok(r.appt.sessionNo > 0);
  const d = s.patch(r.appt.id, { deposit: { amount: 100, method: "instapay", ref: "IPN204233901" } });
  assert.equal(d.deposit.amount, 100);
  const c = s.patch(r.appt.id, { status: "arrived", queueNo: r.appt.sessionNo, t: { arrived: D.now } });
  assert.equal(c.queueNo, r.appt.sessionNo); assert.equal(c.ref, r.appt.ref);
});

test("the desk view of a patient: allergies yes, chronic conditions and meds no", () => {
  const s = store();
  const p = D.patients.filter((x) => x.chronic && x.chronic.length && x.allergies && x.allergies.length)[0];
  assert.ok(p);
  const v = s.project(p, "reception");
  assert.ok(Array.isArray(v.allergies) && v.allergies.length);
  assert.equal(v.chronic, undefined); assert.equal(v.activeMeds, undefined);
  assert.ok(!/^\d{14}$/.test(v.nationalId || ""));
});
