// Clinic website chat assistant (assets/webchat.js): mobiles, names, booking reference, slots, evening
// period numbers, the keyword router, the shared inbox store and the hand-off to the calendar overlay.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
await import("../assets/webchat.js");
const D = globalThis.TamargiData;
const TS = globalThis.TamargiStore;
const W = globalThis.TamargiWebChat;

function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; }
/* one TamargiStore on its own storage (one "browser"), attached to the shared dataset */
function newStore() { const local = mem(); const s = TS.create({ storage: local, session: mem(), now: () => Date.UTC(2026, 10, 14, 15, 30) }); s.attach(D); return { s, local }; }
/* the first day (from tomorrow) with at least n free morning starts for a doctor, and those starts */
function freeDay(S, doctor, branch, n = 3, vt = "new") {
  for (let k = 1; k < 21; k++) {
    const date = D.addDays(D.today, k), f = S.slotsFor({ doctor, branch, date, visitType: vt }).filter((x) => x.free);
    if (f.length >= n) return { date, hs: f.map((x) => x.h) };
  }
  throw new Error("no free day");
}
const conv = (o = {}) => Object.assign({ id: "bot-abc", org: "selim", branch: "main", doctor: "s-ahmed", kind: "handoff", st: "new", name: "منى عبد الله", mobile: "01012345678",
  unread: 1, created: 1, updated: 1, booking: null, msgs: [{ d: "in", ar: "سلام", en: "سلام", at: 17.5 }] }, o);
const booking = (o = {}) => Object.assign({ ref: "SLM-1611-4821", date: "2026-11-16", from: 11, mode: "slot", session: "am", queueNo: null, visitType: "new", service: "s-im-c", dur: 20, fee: 250, status: "confirmed" }, o);

test("mobile: Egyptian 010/011/012/015 with +20, 0020 and Arabic digits; others refused", () => {
  assert.equal(W.mobile("0101 234 5678"), "01012345678");
  assert.equal(W.mobile("+201112345678"), "01112345678");
  assert.equal(W.mobile("00201512345678"), "01512345678");
  assert.equal(W.mobile("٠١٣٤٥٦٧٨٩٠١"), null, "013 is not a mobile prefix");
  assert.equal(W.mobile("٠١٢١٢٣٤٥٦٧٨"), "01212345678");
  assert.equal(W.mobile("01312345678"), null);
  assert.equal(W.mobile("0101234567"), null);
  assert.equal(W.formatMobile("01012345678"), "0101 234 5678");
});

test("names and free text: letters required, no digits or markup, text capped and cleaned", () => {
  assert.ok(W.validName("منى عبد الله"));
  assert.ok(W.validName("Mona Abdallah"));
  assert.ok(!W.validName("م"));
  assert.ok(!W.validName("12345"));
  assert.ok(!W.validName("<b>Mona</b>"));
  assert.ok(!W.validName("x".repeat(61)));
  assert.equal(W.cleanText("  hello ‮  world  \n\n\n\nbye "), "hello world\n\nbye");
  assert.equal(W.cleanText("a".repeat(900)).length, W.LIMITS.text);
});

test("booking reference: branch code + day/month + 4 digits, stable for the same booking, unique against taken refs", () => {
  const r = W.bookingRef("SLM", "2026-11-16", "s-ahmed|01012345678|11");
  assert.match(r, /^SLM-1611-\d{4}$/);
  assert.ok(W.isRef(r));
  assert.equal(W.bookingRef("SLM", "2026-11-16", "s-ahmed|01012345678|11"), r, "same seed gives the same ref");
  const r2 = W.bookingRef("SLM", "2026-11-16", "s-ahmed|01012345678|11", [r]);
  assert.notEqual(r2, r, "a taken ref is never reused");
  assert.match(r2, /^SLM-1611-\d{4}$/);
  assert.match(W.bookingRef("tor", "2026-12-01", "x"), /^TOR-0112-\d{4}$/);
  assert.equal(W.normRef("slm 1611 ٤٨٢١"), "SLM-1611-4821");
  assert.equal(W.normRef("SLM-1611-4821"), "SLM-1611-4821");
});

test("daySlots: starts inside the windows, past times hidden, overlaps marked taken", () => {
  const s = W.daySlots({ windows: [{ from: 10, to: 12 }], booked: [{ id: "a", from: 10.5, min: 20 }], dur: 20 });
  assert.deepEqual(s.map((x) => x.h), [10, 10 + 1 / 3, 10 + 2 / 3, 11, 11 + 1 / 3, 11 + 2 / 3].map((h) => Math.round(h * 1e4) / 1e4));
  assert.deepEqual(s.map((x) => x.free), [true, false, false, true, true, true]);
  const now = W.daySlots({ windows: [{ from: 10, to: 12 }], booked: [], dur: 30, now: 11 });
  assert.deepEqual(now.map((x) => x.h), [11, 11.5]);
  assert.equal(W.firstFree({ windows: [{ from: 10, to: 11 }], booked: [{ from: 10, min: 60 }], dur: 15 }), null);
  assert.equal(W.daySlots({ windows: [{ from: 10, to: 10.2 }], dur: 15, step: 15 }).length, 0, "a visit that does not fit is not offered");
});

test("periodTicket: next number and its approximate time, capped at the last start, flags a full period", () => {
  assert.deepEqual(W.periodTicket({ from: 17, to: 23, limit: 18, booked: 0 }, 20), { n: 1, eta: 17, full: false });
  assert.deepEqual(W.periodTicket({ from: 17, to: 23, limit: 18, booked: 6 }, 20), { n: 7, eta: 19, full: false });
  assert.equal(W.periodTicket({ from: 17, to: 19, limit: 4, booked: 20 }, 20).eta, 18.75, "never after the last start (rounded to the quarter)");
  assert.equal(W.periodTicket({ from: 17, to: 19, limit: 4, booked: 4 }, 20).full, true);
});

test("intent: Egyptian Arabic and English keywords, emergencies first, cancel beats book", () => {
  assert.equal(W.intent("عايز أحجز كشف بكرة"), "book");
  assert.equal(W.intent("I want to book an appointment"), "book");
  assert.equal(W.intent("عايز ألغي حجزي"), "manage");
  assert.equal(W.intent("ممكن أأجل الميعاد؟"), "manage");
  assert.equal(W.intent("الكشف بكام؟"), "prices");
  assert.equal(W.intent("how much is the fee"), "prices");
  assert.equal(W.intent("i feel tired"), null, "'fee' is a whole word, not 'feel'");
  assert.equal(W.intent("العيادة فين؟"), "hours");
  assert.equal(W.intent("بتاخدوا تأمين شركة الدلتا؟"), "insurance");
  assert.equal(W.intent("أكلم حد من الاستقبال"), "agent");
  assert.equal(W.intent("أجيب إيه معايا؟"), "prepare");
  assert.equal(W.intent("عندي ألم في الصدر وعايز أحجز"), "emergency");
  assert.equal(W.intent("chest pain since morning"), "emergency");
  assert.equal(W.intent("آخد الدوا كام مرة؟"), "medical");
  assert.equal(W.intent("كشف عاجل"), "book", "'عاجل' does not read as 'postpone'");
  assert.equal(W.intent("السلام عليكم"), "menu");
  assert.equal(W.intent("qwerty"), null);
});

test("store: upsert validates, newest first, junk and wrong shapes dropped on read", () => {
  const s = mem();
  assert.equal(W.load(s).length, 0);
  assert.ok(W.upsert(s, conv()));
  assert.equal(W.upsert(s, conv({ id: "nope" })), null, "ids must start with bot-");
  assert.equal(W.upsert(s, conv({ id: "bot-x", mobile: "0123" })), null, "a valid mobile is required");
  assert.equal(W.upsert(s, conv({ id: "bot-y", kind: "booking", booking: null })), null, "a booking conversation needs its booking");
  W.upsert(s, conv({ id: "bot-new", updated: 5, kind: "booking", st: "booked", booking: booking() }));
  const list = W.load(s);
  assert.deepEqual(list.map((c) => c.id), ["bot-new", "bot-abc"]);
  s.setItem(W.KEY, JSON.stringify([conv(), { id: "bot-z" }, "x", conv({ id: "bot-q", msgs: [{ d: "hack", ar: "x", en: "x", at: 1 }, { d: "in", ar: "ok", en: "ok", at: 2 }] })]));
  const back = W.load(s);
  assert.deepEqual(back.map((c) => c.id), ["bot-abc", "bot-q"]);
  assert.deepEqual(back[1].msgs.map((m) => m.d), ["in"], "unknown message kinds are dropped");
  s.setItem(W.KEY, "{not json");
  assert.deepEqual(W.load(s), []);
});

test("store: visitor messages raise unread, reception replies clear it and mark the hand-off answered", () => {
  const s = mem();
  W.upsert(s, conv());
  let c = W.addMessage(s, "bot-abc", { d: "in", ar: "ممكن حد يرد؟", en: "ممكن حد يرد؟", at: 17.6 }, 10);
  assert.equal(c.unread, 2);
  c = W.addMessage(s, "bot-abc", { d: "out", ar: "أهلًا، معاكي سارة", en: "Hi, Sara here", at: 17.7, by: "سارة" }, 11);
  assert.equal(c.unread, 0);
  assert.equal(c.st, "answered");
  assert.equal(c.msgs[c.msgs.length - 1].by, "سارة");
  assert.equal(W.addMessage(s, "bot-missing", { d: "in", ar: "x", en: "x", at: 1 }), null);
  assert.equal(W.addMessage(s, "bot-abc", { d: "in", ar: 5, en: "x", at: 1 }), null, "message shape is checked");
  W.addMessage(s, "bot-abc", { d: "in", ar: "تاني", en: "تاني", at: 17.8 });
  assert.equal(W.get(s, "bot-abc").st, "new", "a new visitor message re-opens an answered hand-off");
  W.markRead(s, "bot-abc");
  assert.equal(W.get(s, "bot-abc").unread, 0);
});

test("findBooking: same org, mobile and reference (typed loosely)", () => {
  const s = mem();
  W.upsert(s, conv({ id: "bot-b1", kind: "booking", st: "booked", booking: booking() }));
  const list = W.load(s);
  assert.equal(W.findBooking(list, "selim", "0101 234 5678", "slm16114821").id, "bot-b1");
  assert.equal(W.findBooking(list, "selim", "01112345678", "SLM-1611-4821"), null, "another mobile");
  assert.equal(W.findBooking(list, "nile", "01012345678", "SLM-1611-4821"), null, "another org");
});

test("the conversation keeps its appointment, patient and family (validated)", () => {
  const c = W.clean(conv({ id: "bot-k1", kind: "booking", st: "booked", patient: "s-p1", household: "hh-selim-01000000101", review: true,
    booking: booking({ appt: "x-bw-k1" }) }));
  assert.equal(c.booking.appt, "x-bw-k1");
  assert.equal(c.patient, "s-p1");
  assert.equal(c.household, "ca-selim-01000000101", "an older household id is read as the customer account id");
  assert.equal(c.review, true);
  const bad = W.clean(conv({ id: "bot-k2", patient: "<b>", household: "x", booking: null }));
  assert.equal(bad.patient, null);
  assert.equal(bad.household, null);
  assert.equal(W.clean(conv({ id: "bot-k3", kind: "booking", st: "booked", booking: booking({ appt: "s-a1" }) })).booking.appt, null, "only demo appointment ids (x-...)");
});

test("familyChips: the person on the number first, first names + relation only (no file no., DOB or mobile)", () => {
  const { s } = newStore();
  const f = s.findHousehold("selim", "0100 000 0101");
  const chips = W.familyChips(f, D);
  assert.equal(chips.length, 5, "the customer, his wife, two children and his mother");
  assert.equal(chips[0].id, "s-p1");
  assert.equal(chips[0].you, true);
  assert.equal(chips[0].first.ar, "محمد");
  assert.deepEqual(Object.keys(chips[0]).sort(), ["first", "id", "rel", "sex", "you"]);
  assert.equal(chips.find((x) => x.id === "s-f1").rel.ar, "زوجة");
  // the wife writes from her own number: she comes first, her husband is "زوج", the children are hers
  const g = s.findHousehold("selim", "0100 000 0161");
  const c2 = W.familyChips(g, D);
  assert.equal(c2[0].id, "s-f1");
  assert.equal(c2.find((x) => x.id === "s-p1").rel.ar, "زوج");
  assert.equal(c2.find((x) => x.id === "s-f2").rel.ar, "ابن");
  assert.deepEqual(W.familyChips(null, D), []);
  s.reset();
});

test("slotChips: the whole day from opening time, taken and leave slots kept (dimmed), past dropped", () => {
  const sl = [];
  for (let i = 0; i < 20; i++) sl.push({ h: 10 + i / 4, free: i >= 9 && i % 3 !== 0, reason: i < 2 ? "leave" : i >= 9 && i % 3 !== 0 ? null : "booked" });
  const out = W.slotChips(sl);
  assert.equal(out.length, 20, "every start of the day");
  assert.equal(out[0].h, 10, "starts at opening time, even when the first starts are taken");
  assert.equal(out[0].reason, "leave", "a leave slot keeps its reason");
  assert.ok(out.some((x) => !x.free && x.reason === "booked"), "taken ones stay in the list");
  assert.deepEqual(W.slotChips([{ h: 9, free: false, reason: "past" }, { h: 9.5, free: true }]).map((x) => x.h), [9.5]);
  assert.equal(W.slotChips([{ h: 9, free: false }])[0].reason, "booked");
});

test("bookingPlan: the next question of the chat", () => {
  assert.equal(W.bookingPlan({}), "doctor");
  const d = { doctor: "s-ahmed", branch: "main", vt: "new", date: "2026-11-16", from: 10 };
  assert.equal(W.bookingPlan({ doctor: "s-ahmed" }), "branch");
  assert.equal(W.bookingPlan(d), "mobile");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101" }), "otp");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101", otpOk: true }), "lookup");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101", otpOk: true, household: null }), "owner");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101", otpOk: true, household: "hh-selim-01000000101" }), "dob");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101", otpOk: true, household: "hh", verified: true }), "who");
  assert.equal(W.bookingPlan({ ...d, mobile: "01000000101", otpOk: true, household: "hh", verified: true, patient: "s-f2" }), "summary");
  assert.equal(W.bookingPlan({ ...d, queueNo: 3, from: null, mobile: "x", otpOk: true, household: "hh", verified: true, patient: "p", confirmed: true }), "done");
});

test("toQueue: a family booking under one mobile goes to the chosen member, not the first file on the phone", () => {
  const { s, local } = newStore();
  const day = freeDay(s, "s-ahmed", "main", 3);
  const c = conv({ id: "bot-fam1", kind: "booking", st: "booked", name: "عمر محمد عبد الله العشري", mobile: "01000000101", sex: "M",
    booking: booking({ date: day.date, from: day.hs[0] }) });
  const q = W.toQueue(c, s, { patient: "s-f2" });
  assert.ok(q.ok, JSON.stringify(q));
  assert.equal(q.appt.id, "x-bw-fam1");
  assert.equal(q.appt.patient, "s-f2", "the son, not the father who owns the number");
  assert.equal(q.household, "ca-selim-01000000101");
  assert.match(q.appt.ref, /^SLM-\d{4}-\d{4}$/);
  assert.equal(q.appt.status, "confirmed");
  // by name only (no patient id): the same name in the family is that member
  const c2 = conv({ id: "bot-fam2", kind: "booking", st: "booked", name: "سلمى محمد عبد الله العشري", mobile: "01000000101", sex: "F",
    booking: booking({ date: day.date, from: day.hs[1] }) });
  const q2 = W.toQueue(c2, s, {});
  assert.ok(q2.ok);
  assert.equal(q2.appt.patient, "s-f3");
  // the conversation keeps its appointment
  const saved = W.upsert(local, W.withAppt(c2, q2.appt, D.patient("s-f3")));
  assert.equal(saved.booking.appt, "x-bw-fam2");
  assert.equal(saved.booking.ref, q2.appt.ref);
  assert.equal(saved.patient, "s-f3");
  assert.equal(W.toQueue(saved, s, {}).existing, true, "idempotent");
  // an unknown name on a known number needs a date of birth before a new member file is opened
  const c3 = conv({ id: "bot-fam3", kind: "booking", st: "booked", name: "يوسف محمد العشري", mobile: "01000000101", booking: booking({ date: day.date, from: day.hs[2] }) });
  assert.equal(W.toQueue(c3, s, {}).code, "need-dob");
  const q3 = W.toQueue(c3, s, { ar: "يوسف محمد العشري", sex: "M", dob: "٥/٦/٢٠٢٠", rel: "son" });
  assert.ok(q3.ok, JSON.stringify(q3));
  const yousef = D.patient(q3.patient);
  assert.equal(yousef.household, "ca-selim-01000000101");
  assert.equal(yousef.rel, "son");
  assert.equal(yousef.provisional, true);
  s.reset();
});

test("toQueue: three and more bookings for different members of one family all succeed (no mobile-level limit)", () => {
  const { s } = newStore();
  const day = freeDay(s, "s-ahmed", "main", 4);
  const who = ["s-p1", "s-f1", "s-f2", "s-f3"];
  const done = who.map((pid, i) => W.toQueue(conv({ id: "bot-m" + i, kind: "booking", st: "booked", mobile: "01000000101", name: "x y",
    booking: booking({ date: day.date, from: day.hs[i] }) }), s, { patient: pid }));
  done.forEach((q, i) => { assert.ok(q && q.ok, "booking " + (i + 1) + ": " + JSON.stringify(q && q.code)); assert.equal(q.appt.patient, who[i]); });
  assert.equal(new Set(done.map((q) => q.appt.ref)).size, 4, "each booking has its own reference");
  assert.equal(s.bookings({ account: "ca-selim-01000000101", date: day.date }).filter((a) => a.status === "confirmed").length, 4);
  s.reset();
});

test("toQueue: same patient + same doctor + same day is refused (show / move it); a taken slot is refused", () => {
  const { s } = newStore();
  const day = freeDay(s, "s-ahmed", "main", 3);
  const q1 = W.toQueue(conv({ id: "bot-d1", kind: "booking", st: "booked", mobile: "01000000101", booking: booking({ date: day.date, from: day.hs[0] }) }), s, { patient: "s-p1" });
  assert.ok(q1.ok);
  const q2 = W.toQueue(conv({ id: "bot-d2", kind: "booking", st: "booked", mobile: "01000000101", booking: booking({ date: day.date, from: day.hs[1] }) }), s, { patient: "s-p1" });
  assert.equal(q2.ok, false);
  assert.equal(q2.code, "patient-open");
  assert.equal(q2.reason, "same-day");
  assert.equal(q2.appt.id, q1.appt.id, "points at the booking to show or move");
  const q3 = W.toQueue(conv({ id: "bot-d3", kind: "booking", st: "booked", mobile: "01000000101", booking: booking({ date: day.date, from: day.hs[0] }) }), s, { patient: "s-f1" });
  assert.equal(q3.ok, false);
  assert.equal(q3.code, "taken", "the slot the husband took is no longer free for the wife");
  s.reset();
});

test("toQueue: a new number opens a new family with the owner as account holder", () => {
  const { s } = newStore();
  const day = freeDay(s, "s-ahmed", "main", 1);
  const c = conv({ id: "bot-n1", kind: "booking", st: "booked", name: "خالد سمير عبد العزيز", mobile: "01155554444", booking: booking({ date: day.date, from: day.hs[0] }) });
  assert.equal(W.toQueue(c, s, {}).code, "need-dob");
  const q = W.toQueue(c, s, { ar: "خالد سمير عبد العزيز", sex: "M", dob: "1/2/1990" });
  assert.ok(q.ok, JSON.stringify(q));
  const f = s.findHousehold("selim", "01155554444");
  assert.equal(f.primary.id, q.patient);
  assert.equal(f.primary.dob, "1990-02-01");
  s.reset();
});

test("syncQueue: links a conversation to its appointment, a chat cancellation cancels it, a reception move reaches the chat", () => {
  const { s, local } = newStore();
  const day = freeDay(s, "s-ahmed", "main", 3);
  const c = conv({ id: "bot-s1", kind: "booking", st: "booked", name: "نجلاء سعيد عبد الحميد الدسوقي", mobile: "01000000161", sex: "F", booking: booking({ date: day.date, from: day.hs[0] }) });
  W.upsert(local, c);
  assert.equal(W.syncQueue(D, s, local), 1, "booked for the wife (her own number, her name)");
  let back = W.get(local, "bot-s1");
  assert.equal(back.booking.appt, "x-bw-s1");
  assert.equal(back.patient, "s-f1");
  assert.equal(W.syncQueue(D, s, local), 0, "idempotent");
  // reception moves it in the calendar
  const r = s.reschedule("x-bw-s1", { date: day.date, from: day.hs[2] });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(W.syncQueue(D, s, local), 1);
  back = W.get(local, "bot-s1");
  assert.equal(back.booking.from, day.hs[2]);
  assert.equal(back.booking.moved, true);
  // the customer cancels in the chat
  back.booking.status = "cancelled"; back.st = "cancelled"; W.upsert(local, back);
  assert.equal(W.syncQueue(D, s, local), 1);
  assert.equal(D.by("appointments", "x-bw-s1").status, "cancelled");
  s.reset();
});
