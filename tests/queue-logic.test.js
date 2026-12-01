// Reception logic (assets/queue-logic.js): queue order, no-show / late arrival, transfer, waits,
// booking limits, slot finder, session numbers, national ID, phones, duplicates, the v1 overlay import and the
// TamargiQueue.store adapter over TamargiStore.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
await import("../assets/queue-logic.js");
const D = globalThis.TamargiData;
const Q = globalThis.TamargiQueue;

const A = (id, at, priority = "normal", status = "waiting", extra = {}) => ({ id, status, priority, queueNo: Math.round(at * 10), t: { arrived: at }, from: at, ...extra });

test("order: called first, then urgent, then one priority patient after every 2 normal", () => {
  const items = [A("n1", 17.0), A("n2", 17.1), A("p1", 17.15, "elderly"), A("n3", 17.2), A("n4", 17.3), A("p2", 17.35, "pregnant"),
    A("u1", 17.4, "urgent"), A("c1", 17.5, "normal", "called"), A("d1", 16, "normal", "done"), A("r1", 16.5, "normal", "inroom")];
  const ids = Q.ids(Q.order(items));
  assert.deepEqual(ids, ["c1", "u1", "p1", "n1", "n2", "p2", "n3", "n4"]);
  assert.ok(!ids.includes("d1") && !ids.includes("r1"), "done / in-room patients are not in the line");
  // every = 1 alternates; every = 0 puts all priority patients first
  assert.deepEqual(Q.ids(Q.order(items, { every: 1 })), ["c1", "u1", "p1", "n1", "p2", "n2", "n3", "n4"]);
  assert.deepEqual(Q.ids(Q.order(items, { every: 0 })), ["c1", "u1", "p1", "p2", "n1", "n2", "n3", "n4"]);
});

test("manual move with a reason keeps the hand-made order, newcomers follow the rule", () => {
  const items = [A("a", 17), A("b", 17.1), A("c", 17.2)];
  let ids = Q.ids(Q.order(items));
  assert.deepEqual(ids, ["a", "b", "c"]);
  ids = Q.move(ids, "c", -1);
  assert.deepEqual(ids, ["a", "c", "b"]);
  assert.deepEqual(Q.move(ids, "a", -1), ["a", "c", "b"], "cannot move above the top");
  items.push(A("d", 17.3));
  assert.deepEqual(Q.ids(Q.order(items, { manual: ids })), ["a", "c", "b", "d"]);
  assert.equal(Q.why(items[2], ids), "manual");
  // skip ("not ready yet") moves back two places
  assert.deepEqual(Q.skip(["a", "b", "c", "d"], "a"), ["b", "c", "a", "d"]);
});

test("no-show leaves the line; arriving later re-queues at the end with a late mark", () => {
  const items = [A("a", 17, "normal", "called", { from: 17 }), A("b", 17.1), A("c", 17.2)];
  Q.noShow(items[0]);
  assert.equal(items[0].status, "noshow");
  assert.equal(items[0].skipped, 1);
  assert.deepEqual(Q.ids(Q.order(items)), ["b", "c"]);
  Q.arrive(items[0], items, 17.6);
  assert.equal(items[0].status, "waiting");
  assert.equal(items[0].requeued, true);
  assert.equal(items[0].late, 36);
  assert.deepEqual(Q.ids(Q.order(items)), ["b", "c", "a"], "back at the end of the line");
  assert.equal(Q.why(items[0]), "late");
  // even when "now" is earlier than the last arrival key, the re-queued patient is still last
  const more = [A("x", 18), A("y", 18.2, "normal", "noshow", { from: 17 })];
  Q.arrive(more[1], more, 17.5);
  assert.deepEqual(Q.ids(Q.order(more)), ["x", "y"]);
});

test("transfer keeps the arrival time and records the fee difference", () => {
  const a = A("a", 17.05, "normal", "called", { doctor: "n-tarek", room: "T2" });
  Q.transfer(a, { doctor: "n-ahmed", room: "T1", queueNo: 5, feeFrom: 350, feeTo: 300 });
  assert.equal(a.doctor, "n-ahmed");
  assert.equal(a.transferredFrom, "n-tarek");
  assert.equal(a.queueNo, 5);
  assert.equal(a.qk, 17.05);
  assert.equal(a.feeDiff, -50);
  assert.equal(a.status, "waiting");
  const lane = [A("b", 17.0), A("c", 17.2), a];
  assert.deepEqual(Q.ids(Q.order(lane)), ["b", "a", "c"], "slots in by arrival time");
});

test("expected waits add what is left in the room and everyone ahead", () => {
  const ordered = [A("a", 17, "normal", "waiting", { dur: 10 }), A("b", 17.1, "normal", "waiting", { dur: 20 }), A("c", 17.2)];
  const w = Q.waits(ordered, { minsOf: (x) => x.dur || 15, inroom: [{ min: 20, elapsed: 15 }] });
  assert.deepEqual(w, { a: 5, b: 15, c: 35 });
  assert.equal(Q.waits(ordered, { inroom: [{ min: 10, elapsed: 30 }] }).a, 2, "an overrunning visit still counts 2 minutes");
});

test("waits match the dataset's expectedWait for a real queue", () => {
  const lane = D.queueOf("n-tarek", "tor", D.today);
  const VMIN = Object.fromEntries(D.visitTypesFor("n-tarek").map((v) => [v.id, v.min]));
  const inroom = lane.filter((a) => a.status === "inroom").map((a) => ({ min: VMIN[a.visitType] || 15, elapsed: (D.now - a.t.inroom) * 60 }));
  const ord = lane.filter((a) => Q.isLive(a)).sort((x, y) => (x.status === "called" ? -1 : 0) - (y.status === "called" ? -1 : 0) || x.queueNo - y.queueNo);
  const w = Q.waits(ord, { minsOf: (a) => VMIN[a.visitType] || 15, inroom });
  ord.forEach((a) => assert.equal(w[a.id], D.expectedWait(a), a.id));
});

test("booking over the session limit needs a reason and a permitted role", () => {
  assert.deepEqual(Q.canOverbook({ limit: 15, booked: 9 }, {}), { ok: true, code: "free", over: 0 });
  assert.equal(Q.canOverbook({ limit: 15, booked: 15 }, { role: "owner" }).code, "needs-reason");
  assert.equal(Q.canOverbook({ limit: 15, booked: 15 }, { reason: "  ", role: "owner" }).code, "needs-reason");
  assert.equal(Q.canOverbook({ limit: 15, booked: 15 }, { reason: "ألم صدر", role: "reception" }).code, "needs-permission");
  const ok = Q.canOverbook({ limit: 15, booked: 16 }, { reason: "ألم صدر", role: "doctor" });
  assert.equal(ok.ok, true); assert.equal(ok.code, "over"); assert.equal(ok.over, 2);
  for (const r of ["owner", "manager", "doctor", "all"]) assert.ok(Q.canOverbook({ limit: 1, booked: 1 }, { reason: "x", role: r }).ok, r);
  for (const r of ["reception", "nurse", "cashier", "secretary"]) assert.ok(!Q.canOverbook({ limit: 1, booked: 1 }, { reason: "x", role: r }).ok, r);
});

test("slot finder: slot length follows the visit type and skips overlaps and the past", () => {
  const win = [{ from: 16, to: 17 }];
  const booked = [{ id: "b1", from: 16.25, min: 20 }];
  const fu = Q.slots(win, booked, 10);
  assert.equal(fu.length, 6, "10-minute follow-up slots");
  assert.deepEqual(fu.filter((s) => s.free).map((s) => s.h.toFixed(3)), ["16.000", "16.667", "16.833"]);
  const nw = Q.slots(win, booked, 20);
  assert.equal(nw.length, 3, "20-minute new-visit slots");
  assert.equal(nw[1].conflict, "b1");
  const past = Q.slots(win, [], 20, { now: 16.5 });
  assert.deepEqual(past.map((s) => s.past), [true, true, false]);
  assert.equal(Q.conflict(booked, 16.5, 10), "b1");
  assert.equal(Q.conflict(booked, 16.6, 10), null);
  assert.equal(Q.conflict(booked, 16.25, 20, "b1"), null, "the moved appointment ignores itself");
});

test("session ticket: next number and its expected time", () => {
  const t = Q.sessionTicket({ from: 16, to: 21, limit: 15, booked: 4 }, 20);
  assert.equal(t.n, 5);
  assert.equal(t.eta, 17.25);
  assert.equal(t.over, false);
  assert.equal(Q.sessionTicket({ from: 16, to: 21, limit: 4, booked: 4 }, 20).over, true);
  const s = D.sessionsOf("n-tarek", "tor", D.today)[0];
  assert.equal(Q.sessionTicket(s, 20).n, s.booked + 1);
});

test("Egyptian national ID: century, birth date, governorate and sex", () => {
  const n = Q.nid("24803051201573", D.today);
  assert.deepEqual([n.ok, n.dob, n.sex, n.gov, n.govName[1]], [true, "1948-03-05", "M", "12", "Dakahlia"]);
  assert.equal(Q.nid("٢٩٦٠٦٠٦١٢٠٢٨٤٨", D.today).dob, "1996-06-06", "Arabic-Indic digits work");
  assert.equal(Q.nid("29606061202848").sex, "F");
  assert.equal(Q.nid("", D.today).code, "empty");
  assert.equal(Q.nid("", D.today).ok, true, "empty is allowed (optional)");
  assert.equal(Q.nid("2960606", D.today).code, "short");
  assert.equal(Q.nid("19606061202848").code, "century");
  assert.equal(Q.nid("29602301202848").code, "date", "30 Feb");
  assert.equal(Q.nid("32712011201234", D.today).code, "future");
  assert.equal(Q.nid("29606069902848").code, "gov");
  assert.ok(Q.nidMatches(n, "1948-03-05", "M"));
  assert.ok(!Q.nidMatches(n, "1950-01-01", "M"));
  // every NID in the dataset is valid and agrees with the patient's sex and birth year
  D.patients.filter((p) => p.nationalId).forEach((p) => {
    const r = Q.nid(p.nationalId, D.today);
    assert.ok(r.ok, p.id);
    assert.equal(r.sex, p.sex, p.id + " sex");
    if (p.dob) assert.equal(r.dob.slice(0, 4), p.dob.slice(0, 4), p.id + " year");
  });
});

test("phones, names and duplicate checks", () => {
  assert.equal(Q.mobile("0100 234 5678"), "01002345678");
  assert.equal(Q.mobile("+20 100 234 5678"), "01002345678");
  assert.equal(Q.mobile("٠١٠٠٢٣٤٥٦٧٨"), "01002345678");
  assert.equal(Q.mobile("0130 234 5678"), null);
  assert.equal(Q.mobile("0100234"), null);
  assert.equal(Q.norm("عبد الله"), Q.norm("عبدالله"));
  assert.equal(Q.norm("هبة"), Q.norm("هبه"));
  assert.equal(Q.norm("إسراء"), Q.norm("اسراء"));
  const mona = D.patients.filter((p) => p.org === "mona");
  const twin = D.patient("m-p13");
  assert.ok(twin.noMobile);
  const sameNum = Q.byMobile(mona, D.patient("m-p12").phone);
  assert.deepEqual(sameNum.map((p) => p.id), [], "the number belongs to the twins' parent, a customer account without a patient file (D108)");
  assert.equal(D.account(D.patient("m-p12").contactVia).mobile, D.patient("m-p12").mobile || D.mobileOf(D.patient("m-p12").phone));
  assert.ok(!sameNum.some((p) => p.id === "m-p12" || p.id === "m-p13"), "children without a mobile are not matched by the parent's number");
  const hit = Q.dupByName(mona, twin.ar, +twin.dob.slice(0, 4), D.today);
  assert.ok(hit.some((p) => p.id === "m-p13"));
  assert.equal(Q.dupByName(mona, twin.ar, 1970, D.today).length, 0, "a different birth year is not a duplicate");
  assert.equal(Q.initials("رحاب صلاح عيد"), "ر. ع.");
  assert.equal(Q.waLink("0100 234 5678", "دورك رقم ٧"), "https://wa.me/201002345678?text=" + encodeURIComponent("دورك رقم ٧"));
});

test("session overlay: validated on read, applied to the dataset", () => {
  const bad = Q.parse(JSON.stringify({ v: 1, patients: [{ id: "<script>", org: "nile" }], appts: [{ id: "n-a1", org: "nile" }],
    patch: { "n-a33": { status: "hacked", note: { ar: "ملاحظة", en: "Note" }, late: "x", priority: "elderly" } } }));
  assert.equal(bad.patients.length, 0);
  assert.equal(bad.appts.length, 0, "only new x- ids can be added");
  assert.deepEqual(bad.patch["n-a33"], { note: { ar: "ملاحظة", en: "Note" }, priority: "elderly" });
  assert.deepEqual(Q.parse("not json").appts, []);
  const s = Q.parse(JSON.stringify({ v: 1,
    patients: [{ id: "x-p-1", org: "nile", fileNo: "9001", ar: "سعاد محمود علي حسن", en: "Soad Mahmoud Ali Hassan", sex: "F", age: 70, phone: "", regBranch: "tor", noMobile: true, contactVia: "n-p23" }],
    links: [{ a: "x-p-1", b: "n-p23", relAB: "spouse", relBA: "spouse" }],
    appts: [{ id: "x-a-1", org: "nile", branch: "tor", doctor: "n-tarek", patient: "x-p-1", date: D.today, from: 19, status: "booked", note: { ar: "هتيجي بالكرسي", en: "Wheelchair" }, deposit: { amount: 100, method: "cash" } }],
    patch: { "n-a34": { status: "noshow" } }, waitDel: ["wl1"] }));
  const before = D.appointments.length;
  Q.apply(D, s);
  assert.equal(D.appointments.length, before + 1);
  const x = D.appointments.find((a) => a.id === "x-a-1");
  assert.equal(x.note.ar, "هتيجي بالكرسي");
  assert.equal(x.deposit.amount, 100);
  assert.ok(D.patients.find((p) => p.id === "x-p-1").family.some((f) => f.patient === "n-p23"));
  assert.ok(D.patients.find((p) => p.id === "n-p23").family.some((f) => f.patient === "x-p-1"));
  assert.equal(D.appointments.find((a) => a.id === "n-a34").status, "noshow");
  assert.ok(!D.waitlist.some((w) => w.id === "wl1"));
  Q.apply(D, s);
  assert.equal(D.appointments.length, before + 1, "applying twice does not duplicate");
});

function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; }

test("store adapter: same calls, records land in TamargiStore and in the dataset", () => {
  const S = globalThis.TamargiStore;
  assert.ok(S, "patient-store.js loaded");
  Q.store.load(D);
  const p = { id: "x-p-adapt1", org: "nile", fileNo: "9911", ar: "تامر اختبار جديد", en: "Tamer New Test", sex: "M", phone: "0109 999 9911", regBranch: "tor", dob: "1990-01-01" };
  assert.equal(Q.store.addPatient(p), p, "returns the same object");
  assert.equal(D.patient("x-p-adapt1"), p, "the screen's object is the dataset's object");
  assert.ok(p.household, "the new patient has a household");
  assert.equal(D.household(p.household).mobile, "01099999911");
  assert.ok(S.state().patients.some((x) => x.id === "x-p-adapt1"));
  const a = { id: "x-a-adapt1", org: "nile", branch: "tor", doctor: "n-ahmed", patient: "x-p-adapt1", date: D.today, from: 17.75, status: "waiting", service: "n-im-c", dur: 20, source: "walkin", queueNo: 40 };
  assert.equal(Q.store.addAppt(a), a);
  assert.equal(D.by("appointments", "x-a-adapt1"), a);
  Q.store.patch(a, { status: "called", late: "x" });
  assert.equal(a.status, "called");
  assert.equal(a.late, 0, "invalid fields are not assigned");
  assert.equal(S.state().appts.find((x) => x.id === "x-a-adapt1").status, "called");
  // a seeded appointment is patched in place and remembered
  const seeded = D.by("appointments", "n-a34");
  Q.store.patch(seeded, { status: "noshow" });
  assert.equal(S.state().apptPatch["n-a34"].status, "noshow");
  // waitlist
  const w = { id: "wl-x1", org: "nile", branch: "tor", doctor: "n-tarek", patient: "n-p21", date: D.addDays(D.today, 3), session: "pm" };
  assert.ok(Q.store.addWait(w));
  assert.ok(D.waitlist.some((x) => x.id === "wl-x1"));
  Q.store.removeWait("wl-x1");
  assert.ok(!D.waitlist.some((x) => x.id === "wl-x1"));
  Q.store.clear();
  assert.equal(D.patient("x-p-adapt1"), null, "clear removes this browser's records");
  assert.equal(D.by("appointments", "n-a34").status, seeded.status);
});

test("store adapter: link moves a patient into the other one's family", () => {
  const S = globalThis.TamargiStore;
  Q.store.load(D);
  const kid = { id: "x-p-kid1", org: "selim", fileNo: "9912", ar: "سليم محمد عبد الله العشري", en: "Selim Mohamed Abdallah El-Ashry", sex: "M", phone: "", regBranch: "main", dob: "2022-05-05", child: true, noMobile: true, contactVia: "s-p1" };
  assert.ok(Q.store.addPatient(kid));
  assert.equal(kid.household, D.patient("s-p1").household, "a child with no mobile joins the family of the person to call");
  const lone = { id: "x-p-lone1", org: "selim", fileNo: "9913", ar: "منى سعيد عبد الحميد", en: "Mona Saeed Abdelhamid", sex: "F", phone: "0109 999 9913", regBranch: "main", dob: "1980-02-02" };
  assert.ok(Q.store.addPatient(lone));
  assert.notEqual(lone.household, D.patient("s-p6").household);
  assert.equal(Q.store.link("s-p6", "x-p-lone1", "spouse", "spouse"), true);
  assert.equal(D.patient("x-p-lone1").household, D.patient("s-p6").household);
  assert.equal(D.patient("x-p-lone1").rel, "spouse");
  assert.ok(D.patient("s-p6").family.some((f) => f.patient === "x-p-lone1" && f.rel === "spouse"));
  S.reset();
  assert.equal(D.patient("x-p-kid1"), null);
});

test("v1 overlay in sessionStorage is imported once into the shared store", () => {
  const S = globalThis.TamargiStore.create({ storage: memStorage(), session: memStorage() });
  const ses = memStorage(), loc = memStorage();
  const T = globalThis.TamargiStore.create({ storage: loc, session: ses });
  ses.setItem("tamargi.reception", JSON.stringify({ v: 1,
    patients: [{ id: "x-p-v1", org: "nile", fileNo: "9001", ar: "سعاد محمود علي حسن", en: "Soad Mahmoud Ali Hassan", sex: "F", age: 70, phone: "", regBranch: "tor", noMobile: true, contactVia: "n-p23" }],
    appts: [{ id: "x-a-v1", org: "nile", branch: "tor", doctor: "n-tarek", patient: "x-p-v1", date: D.today, from: 19, status: "booked" }],
    patch: { "n-a35": { status: "arrived" } } }));
  T.attach(D);
  assert.equal(ses.getItem("tamargi.reception"), null, "the legacy key is removed after import");
  assert.ok(JSON.parse(loc.getItem("tamargi.demo")).appts.some((a) => a.id === "x-a-v1"));
  assert.equal(D.patient("x-p-v1").household, D.patient("n-p23").household, "attached to the family of the person to call");
  assert.equal(D.patient("x-p-v1").dobApprox, true, "an age without a birth date is stored as an approximate year");
  assert.equal(D.by("appointments", "n-a35").status, "arrived");
  T.reset();
  assert.equal(D.patient("x-p-v1"), null);
  void S;
});

test("priority rule off: urgent first, everyone else by arrival; categories can be narrowed", () => {
  const items = [A("n1", 17.0), A("p1", 17.15, "elderly"), A("n2", 17.2), A("c1", 17.25, "child"), A("u1", 17.4, "urgent"), A("k1", 17.5, "normal", "called")];
  assert.deepEqual(Q.ids(Q.order(items, { priority: false })), ["k1", "u1", "n1", "p1", "n2", "c1"]);
  assert.equal(Q.why(items[1], [], { priority: false }), "normal");
  // only children count: the elderly patient waits by arrival
  assert.deepEqual(Q.ids(Q.order(items, { cats: ["child"], every: 2 })), ["k1", "u1", "c1", "n1", "p1", "n2"]);
  assert.equal(Q.why(items[1], [], { cats: ["child"] }), "normal");
  assert.equal(Q.why(items[3], [], { cats: ["child"] }), "priority");
});

test("handover: one patient in a doctor's room; the one inside is finished, undo restores him", () => {
  const items = [A("r1", 16.5, "normal", "inroom", { doctor: "d1", date: "2026-05-17", t: { arrived: 16.5, inroom: 16.8 } }),
    A("r2", 16.6, "normal", "inroom", { doctor: "d2", date: "2026-05-17" }), A("w1", 17, "normal", "waiting", { doctor: "d1", date: "2026-05-17" })];
  const steps = Q.handover(items, items[2], 17.2);
  assert.equal(steps.length, 1, "another doctor's room is not touched");
  assert.equal(steps[0].a.id, "r1");
  assert.deepEqual(steps[0].after, { status: "done", t: { arrived: 16.5, inroom: 16.8, done: 17.2 } });
  assert.deepEqual(steps[0].before, { status: "inroom", t: { arrived: 16.5, inroom: 16.8 } });
  assert.equal(items[0].status, "inroom", "pure: the caller applies the change");
  assert.deepEqual(Q.handover(items, items[0], 17.2), [], "the one already inside is not finished by himself");
  assert.deepEqual(Q.handover(items, null, 17.2), []);
});

test("prefs: per user, off by default, validated, published for the branch", () => {
  const mem = {}; const kv = { get: (k) => (k in mem ? JSON.parse(mem[k]) : null), set: (k, v) => { mem[k] = JSON.stringify(v); return true; } };
  const P = Q.prefs;
  assert.deepEqual(P.load(kv, "st-1"), { on: false, every: 2, cats: ["elderly", "pregnant", "child"] });
  assert.equal(P.opts(P.load(kv, "st-1")).priority, false, "first visit: priority order disabled");
  P.save(kv, "st-1", { on: true, every: 3, cats: ["pregnant", "bogus"] }, "tor");
  assert.deepEqual(P.load(kv, "st-1"), { on: true, every: 3, cats: ["pregnant"] });
  assert.deepEqual(P.load(kv, "st-2"), P.DEFAULT, "another user keeps his own default");
  assert.deepEqual(P.rule(kv, "tor"), { on: true, every: 3, cats: ["pregnant"] });
  assert.equal(P.clean({ on: true, every: 99 }).every, 2, "out-of-range interval falls back");
  assert.equal(P.opts({ on: true, cats: [] }).priority, false, "on with no category = off");
  assert.match(P.key("st-1/../x"), /^tamargi\.queuePref\.[\w-]+$/);
  // a store that throws (private mode) still gives the default
  assert.deepEqual(P.load({ get: () => { throw new Error("x"); } }, "st-1"), P.DEFAULT);
});
