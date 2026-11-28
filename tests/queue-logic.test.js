// Reception logic (assets/queue-logic.js): queue order, no-show / late arrival, transfer, waits,
// booking limits, slot finder, session numbers, national ID, phones, duplicates, the session overlay.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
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
  assert.ok(sameNum.some((p) => p.id === "m-p12"));
  assert.ok(!sameNum.some((p) => p.id === "m-p13"), "a patient without a mobile is not matched by the relative's number");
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
