// Booking rules next to the slot length (assets/schedule-rules.js): clean / defaults / per-org save,
// the deposit after repeat no-shows, the booking window, the weekly table -> TamargiStore.setHours week,
// part-day leave cut, slot counting and the setup wizard's default slot per specialty.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
await import("../assets/schedule-rules.js");
const R = globalThis.TamargiSchedule;
const D = globalThis.TamargiData;

test("clean: unknown shapes and values are dropped, never thrown", () => {
  assert.deepEqual(R.clean(null), { v: 1, orgs: {} });
  assert.deepEqual(R.clean({ v: 2, orgs: { selim: {} } }), { v: 1, orgs: {} });
  const c = R.clean({ v: 1, orgs: { selim: { windowDays: 14, noShowDeposit: 9, depositAmount: -5, evening: { "s-ahmed": "time", "s-noha": "nope", "<x>": "queue" } }, "bad id!": {} } });
  assert.deepEqual(Object.keys(c.orgs), ["selim"]);
  assert.equal(c.orgs.selim.windowDays, 14);
  assert.equal(c.orgs.selim.noShowDeposit, undefined, "9 is not a choice");
  assert.equal(c.orgs.selim.depositAmount, undefined, "negative amount dropped");
  assert.deepEqual(c.orgs.selim.evening, { "s-ahmed": "time" });
});

test("rulesFor: defaults, the org's deposit amount, and the evening mode per doctor", () => {
  const r0 = R.rulesFor(null, "nile", D);
  assert.equal(r0.windowDays, 14);
  assert.equal(r0.noShowDeposit, 2);
  assert.equal(r0.depositAmount, D.settings.nile.depositAmount);
  const all = R.setOrg(null, "nile", { windowDays: 30, noShowDeposit: 0, depositAmount: 150, evening: { "n-ahmed": "time" } });
  const r = R.rulesFor(all, "nile", D);
  assert.equal(r.windowDays, 30);
  assert.equal(r.noShowDeposit, 0, "0 = never ask a deposit");
  assert.equal(r.depositAmount, 150);
  assert.equal(R.eveningMode(all, "nile", "n-ahmed"), "time");
  assert.equal(R.eveningMode(all, "nile", "n-marwa"), "queue", "queue number is the default");
  assert.equal(R.rulesFor(all, "selim", D).windowDays, 14, "other orgs keep their own rules");
});

test("depositNeeded and lastDay", () => {
  assert.equal(R.depositNeeded({ noShowDeposit: 2 }, 1), false);
  assert.equal(R.depositNeeded({ noShowDeposit: 2 }, 2), true);
  assert.equal(R.depositNeeded({ noShowDeposit: 0 }, 5), false);
  assert.equal(R.lastDay({ windowDays: 7 }, "2026-11-14", D.addDays), "2026-11-20");
  assert.equal(R.lastDay({ windowDays: 14 }, "2026-11-14", D.addDays), "2026-11-27");
});

test("weekFromRows: 00:00 means midnight, past-midnight is kept up to midnight, overlaps are reported", () => {
  const rows = [[{ from: "10:00", to: "15:00", branch: "main" }], null, [{ from: "17:00", to: "00:00" }], [{ from: "20:00", to: "01:00" }],
    [{ from: "10:00", to: "14:00" }, { from: "13:00", to: "18:00" }], null, null];
  const w = R.weekFromRows(rows);
  assert.deepEqual(w.week[0], [{ from: "10:00", to: "15:00", branch: "main" }]);
  assert.equal(w.week[1], null);
  assert.equal(w.week[2][0].to, "24:00");
  assert.deepEqual(w.clamped, [3]);
  assert.deepEqual(w.bad, [4]);
});

test("weekFromRows output is accepted by TamargiStore.setHours and changes the doctor's hours", () => {
  const mem = new Map(); const st = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
  const s = globalThis.TamargiStore.create({ storage: st, session: st }); s.attach(D);
  const w = R.weekFromRows([[{ from: "09:00", to: "12:00", branch: "main" }], null, null, null, null, null, [{ from: "18:00", to: "00:00", branch: "main" }]]);
  assert.equal(s.setHours("s-ahmed", w.week), true);
  const h = s.hoursOf("s-ahmed");
  assert.equal(h.saved, true);
  assert.equal(h.week[0][0].from, 9);
  assert.equal(h.week[6][0].to, 24);
  assert.equal(h.week[1].length, 0);
});

test("minusHours cuts a part-day leave out of the windows", () => {
  const w = [{ from: 10, to: 15, branch: "main" }, { from: 17, to: 21, branch: "main" }];
  assert.deepEqual(R.minusHours(w, { from: 11, to: 12 }).map((x) => [x.from, x.to]), [[10, 11], [12, 15], [17, 21]]);
  assert.deepEqual(R.minusHours(w, { from: 9, to: 16 }).map((x) => [x.from, x.to]), [[17, 21]]);
  assert.deepEqual(R.minusHours(w, { from: 16, to: 17 }).map((x) => [x.from, x.to]), [[10, 15], [17, 21]]);
  assert.equal(R.minusHours(w, { from: 11, to: 12 })[1].branch, "main", "branch kept");
});

test("countSlots and slotDefault", () => {
  assert.equal(R.countSlots([{ from: 10, to: 15 }], 20), 15);
  assert.equal(R.countSlots([{ from: 10, to: 15 }], 30), 10);
  assert.equal(R.countSlots([{ from: "17:00", to: "21:00" }, { from: 10, to: 11 }], 45), 5 + 1);
  assert.equal(R.slotDefault("peds"), 15);
  assert.equal(R.slotDefault("psych"), 45);
  assert.equal(R.slotDefault("unknown"), 20);
  Object.keys(D.specialties).forEach((sp) => assert.ok(R.SLOT_CHOICES.includes(R.slotDefault(sp)), sp));
});
