// Pure logic behind the end-to-end fixes: one visit is never billed twice, compound first names, package cover,
// the follow-up fee around today's visit, advice and templates by diagnosis and age, desk lab results reaching the file,
// the evening number after real bookings, a provisional file confirmed at the desk, handovers and drawer closes.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
await import("../assets/demo-clinical.js");
await import("../assets/clinical-sync.js");
const D = globalThis.TamargiData, TS = globalThis.TamargiStore, K = globalThis.TamargiClinical, CS = globalThis.TamargiClinicalSync;

function mem() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
function store() { const s = TS.create({ storage: mem(), session: mem(), now: () => Date.UTC(2026, 10, 14, 15, 30) }); s.attach(D); return s; }

test("billedFor: a paid consult is known, so only later additions are billed", () => {
  const a = D.appointments.find((x) => x.status === "done" && x.date === D.today && D.invoices.some((i) => i.appointment === x.id && i.paid > 0));
  const b = D.billedFor(a.id, a.service);
  assert.equal(b.consult, true);
  assert.ok(b.services[a.service]);
  assert.equal(D.billedFor("no-such-appt").consult, false);
});

test("firstName keeps compound names whole", () => {
  assert.equal(D.firstName("عبد الله محمد عبد الله العشري"), "عبد الله");
  assert.equal(D.firstName("أبو بكر سامي"), "أبو بكر");
  assert.equal(D.firstName("محمد عبد الله"), "محمد");
  assert.deepEqual(D.nameParts("عبد الرحمن مازن الشرقاوي"), ["عبد الرحمن", "مازن", "الشرقاوي"]);
  assert.equal(K.firstName({ ar: "عبد الرحمن مازن", en: "Abdel Rahman Mazen" }, "en"), "Abdel Rahman");
});

test("a child's father keeps a compound first name out of his name", () => {
  const c = D.patients.find((p) => p.ar.indexOf("عبد الرحمن مازن") === 0);
  const pr = D.patient(D.householdOf(c.id).primary);
  assert.equal(pr.ar.indexOf("الرحمن"), -1, "father: " + pr.ar);
});

test("packageCover: the queue and the cashier agree a package session costs nothing", () => {
  const pp = D.packagesOf("n-p27")[0], def = D.packageDefs.find((d) => d.id === pp.def);
  const hit = D.packageCover("n-p27", def.service);
  assert.ok(hit && hit.left > 0);
  assert.equal(D.packageCover("n-p27", "no-service"), null);
});

test("followupFee: the visit priced does not use up its own free follow-up; the next one does", () => {
  assert.equal(D.followupFee("n-p4", "n-ahmed", D.today, "tor").kind, "free", "today's follow-up visit is free");
  const next = D.followupFee("n-p4", "n-ahmed", D.addDays(D.today, 11), "tor", "n-a10");
  assert.notEqual(next.kind, "free", "after today's free follow-up the next one is not free");
  assert.equal(D.followupFee("n-p14", "n-marwa", D.addDays(D.today, 7)).kind, "free", "a consult done today opens its free window");
});

test("advice and templates follow the diagnosis and the age", () => {
  assert.match(K.adviceFor("im", ["K29.7"], "en"), /./);
  assert.doesNotMatch(K.adviceFor("im", ["K29.7"], "ar"), /الملح/);
  assert.equal(K.adviceFor("im", [], "ar"), "");
  const newborn = { dob: D.addDays(D.today, -21) }, big = { dob: "2018-01-01" };
  assert.equal(K.ageOk("brufenSyr", newborn, D.today), false);
  assert.equal(K.ageOk("brufenSyr", big, D.today), true);
  const ids = K.templatesForAge("peds", newborn, D.today).map((t) => t.id);
  assert.ok(ids.includes("nb") && !ids.includes("ton"));
  assert.ok(!K.templatesForAge("peds", big, D.today).some((t) => t.id === "nb"));
});

test("desk lab results reach TamargiData.labs and move the periodic reminder", () => {
  const kv = new Map();
  const fake = { get: (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), set: (k, v) => kv.set(k, JSON.stringify(v)) };
  const o = D.labOrders.find((x) => x.patient === "n-p23") || null;
  const order = o || { id: "lo-test", org: "nile", patient: "n-p23", tests: [{ test: "hba1c" }] };
  if (!o) fake.set("tamargi.labOrders", [order]);
  fake.set("tamargi.labPatch", { [order.id]: { hba1c: { status: "ready", readyAt: D.today, values: { hba1c: "8.3" } } } });
  const before = D.labRemindersOf("n-p23", D.today).find((r) => r.test === "hba1c");
  assert.ok(CS.applyLabResults(D, fake) >= 1);
  assert.ok(D.labs.some((l) => l.patient === "n-p23" && l.test === "hba1c" && l.value === 8.3 && l.date === D.today));
  const after = D.labRemindersOf("n-p23", D.today).find((r) => r.test === "hba1c");
  assert.equal(after.last, D.today); assert.notEqual(after.status, "overdue"); assert.equal(before.status, "overdue");
  fake.set("tamargi.labPatch", {}); CS.applyLabResults(D, fake);
  assert.ok(!D.labs.some((l) => l.desk), "cleared when the result is gone");
});

test("evening number: after everyone booked, and the provisional file is confirmed at the desk", () => {
  const s = store();
  const pf = s.periodFor({ doctor: "n-ahmed", branch: "tor", date: "2026-11-18", session: "pm" });
  const last = D.appointments.filter((a) => a.doctor === "n-ahmed" && a.date === "2026-11-18" && a.status !== "cancelled").reduce((m, a) => Math.max(m, a.from), 0);
  assert.ok(pf.eta >= last, "eta " + pf.eta + " after the last booking " + last);
  const r = s.createHousehold("selim", "01009990001", { ar: "منى سعيد إبراهيم الطوخي", sex: "F", dob: "1990-02-03" }, { source: "web", branch: "main" });
  assert.equal(r.patient.provisional, true);
  const c = s.confirmPatient(r.patient.id, { dob: "1990-02-04" });
  assert.equal(c.provisional, false); assert.equal(c.dob, "1990-02-04");
});

test("handovers and drawer closes are kept for every tab", () => {
  const rec = { id: "ho-new-1", org: "nile", branch: "tor", doctor: "n-noha", date: D.today, amount: 720, method: "cash", by: "m-n-mahmoud", no: "HO-TOR-2026-000999", period: { from: D.today, to: D.today } };
  assert.ok(D.addPayout(rec));
  assert.ok(D.allPayouts().some((x) => x.id === "ho-new-1"));
  const before = D.commissionFor("n-noha", "2026-11-01", "2026-11-30");
  assert.ok(before.paidOut >= 720);
  assert.equal(D.addPayout({ id: "bad" }), null);
  D.saveCashClose("tor", D.today, { by: "m-n-mahmoud", at: D.now, counted: 990, expected: 1000, diff: -10, note: "فكة" });
  const c = D.cashCloseOf("tor", D.today);
  assert.equal(c.by, "m-n-mahmoud"); assert.equal(c.diff, -10); assert.equal(c.note, "فكة");
  D.saveCashClose("tor", D.today, null); assert.equal(D.cashCloseOf("tor", D.today), null);
});

// ---- second pass: leave hint on the chat day chip, slot length seed ----
test("leaveSpans: leave from opening reads 'until', mid and end spans, whole window", async () => {
  globalThis.window = globalThis;
  await import("../assets/webchat.js");
  const W = globalThis.TamargiWebChat;
  const win = { from: 10, to: 15 };
  const mk = (hs, r) => hs.map((h) => ({ h, free: false, reason: r }));
  const free = (hs) => hs.map((h) => ({ h, free: true }));
  const startLeave = mk([10, 10 + 1 / 3, 10 + 2 / 3, 11, 11 + 1 / 3, 11 + 2 / 3], "leave").concat(free([12, 12 + 1 / 3]));
  const s1 = W.leaveSpans(startLeave, win, 20);
  assert.equal(s1.length, 1); assert.equal(s1[0].kind, "start"); assert.ok(Math.abs(s1[0].to - 12) < 1e-6);
  const s2 = W.leaveSpans(free([10, 11]).concat(mk([12, 13], "booked"), mk([14, 14.5], "leave")), win, 30);
  assert.equal(s2.length, 1); assert.equal(s2[0].kind, "end"); assert.equal(s2[0].from, 14);
  const s3 = W.leaveSpans(free([10]).concat(mk([11, 11.5], "leave"), free([12])), win, 30);
  assert.equal(s3[0].kind, "mid"); assert.equal(s3[0].to, 12);
  assert.equal(W.leaveSpans(mk([10, 11, 12, 13, 14], "leave"), win, 60)[0].kind, "all");
  assert.deepEqual(W.leaveSpans(free([10, 11]), win, 60), []);
  assert.deepEqual(W.leaveSpans(null, null, 20), []);
});

test("slot length seed: a doctor follows the clinic length unless his own differs", async () => {
  globalThis.window = globalThis;
  await import("../assets/demo-data.js");
  const D = globalThis.TamargiData;
  const s = D.slotSettings.selim;
  D.doctors.filter((d) => d.org === "selim").forEach((d) => {
    if (s.doctors[d.id]) assert.notEqual(s.doctors[d.id], s.defaultMin);
    assert.equal(D.slotMinOf(d.id), s.doctors[d.id] || s.defaultMin);
  });
  assert.ok(D.doctors.some((d) => d.org === "selim" && !s.doctors[d.id]), "at least one selim doctor follows the clinic length");
});
