// Clinic website chat assistant (assets/webchat.js): mobiles, names, booking reference, slots, evening
// period numbers, the keyword router, the shared inbox store and the hand-off to the calendar overlay.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/queue-logic.js");
await import("../assets/webchat.js");
const D = globalThis.TamargiData;
const Q = globalThis.TamargiQueue;
const W = globalThis.TamargiWebChat;

function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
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

test("toQueue + syncQueue: a bot booking becomes a calendar appointment with a provisional patient, once", () => {
  const s = mem();
  W.upsert(s, conv({ id: "bot-q1", kind: "booking", st: "booked", sex: "F", booking: booking({ date: D.addDays(D.today, 2) }) }));
  const q = W.toQueue(W.get(s, "bot-q1"), { patients: [], fileNo: "901", room: "S1" });
  assert.equal(q.appt.id, "x-bw-q1");
  assert.equal(q.patient.id, "x-pw-q1");
  assert.equal(q.patient.sex, "F");
  assert.equal(q.appt.status, "confirmed");
  assert.equal(q.appt.source, "online");
  assert.match(q.appt.note.ar, /SLM-1611-4821/);
  // an existing patient with the same mobile is reused (no duplicate file)
  const known = D.patients.find((p) => p.org === "selim" && p.phone && W.mobile(p.phone));
  const q2 = W.toQueue(conv({ id: "bot-q2", kind: "booking", st: "booked", mobile: W.mobile(known.phone), booking: booking() }), { patients: D.patients.filter((p) => p.org === "selim") });
  assert.equal(q2.patient, null);
  assert.equal(q2.patientId, known.id);

  Q.store.load(D);
  const before = D.appointments.length;
  assert.equal(W.syncQueue(D, Q.store, s), 1);
  assert.equal(D.appointments.length, before + 1);
  const a = D.appointments.find((x) => x.id === "x-bw-q1");
  assert.ok(a && a.doctor === "s-ahmed" && a.room === "S1");
  assert.ok(D.patient("x-pw-q1"), "the provisional patient is added");
  assert.equal(W.syncQueue(D, Q.store, s), 0, "idempotent");
  // cancelling in the store cancels the appointment
  const c = W.get(s, "bot-q1"); c.booking.status = "cancelled"; W.upsert(s, c);
  assert.equal(W.syncQueue(D, Q.store, s), 1);
  assert.equal(D.appointments.find((x) => x.id === "x-bw-q1").status, "cancelled");
});
