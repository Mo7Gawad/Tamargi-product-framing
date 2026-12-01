// The date-of-birth field (assets/dob-input.js): typing mask with auto slashes, Arabic digits, validation,
// exact age in years and months; plus the ID document kept with the patient (assets/patient-store.js).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
await import("../assets/dob-input.js");
const B = globalThis.TamargiDob;
const D = globalThis.TamargiData;
const TS = globalThis.TamargiStore;
const TODAY = "2026-11-14";

/* type one character at a time, like the input event does */
function typeIn(chars) { let v = ""; for (const ch of chars) v = B.mask(v + ch, false); return v; }

test("mask: slash after the day and the month; the year completes at 4 digits", () => {
  assert.equal(typeIn("1"), "1");
  assert.equal(typeIn("12"), "12/");
  assert.equal(typeIn("1204"), "12/04/");
  assert.equal(typeIn("12041988"), "12/04/1988");
  assert.equal(typeIn("120419881"), "12/04/1988", "nothing after a 4-digit year");
});

test("mask: leading zeros, typed slashes and one-digit day or month", () => {
  assert.equal(typeIn("4"), "04/", "a day cannot start with 4-9");
  assert.equal(typeIn("12/4/1988"), "12/04/1988", "the J1 test types this");
  assert.equal(typeIn("5/"), "05/");
  assert.equal(typeIn("05/2"), "05/02/", "a month cannot start with 2-9");
  assert.equal(typeIn("3/11/2020"), "03/11/2020");
  assert.equal(typeIn("//"), "", "a slash with nothing before it is ignored");
});

test("mask: Arabic digits, pasted ISO, ddmmyyyy and deleting", () => {
  assert.equal(B.mask("١٢/٠٤/١٩٨٨"), "12/04/1988");
  assert.equal(B.mask("۱۲۰۴۱۹۸۸"), "12/04/1988");
  assert.equal(B.mask("1989-11-05"), "05/11/1989");
  assert.equal(B.mask("05.11.1989"), "05/11/1989");
  assert.equal(B.mask("12", true), "12", "backspace over the slash does not put it back");
  assert.equal(B.mask("12/04", true), "12/04");
});

test("parse: real past dates only", () => {
  assert.deepEqual(B.parse("12/04/1988", TODAY), { iso: "1988-04-12", code: "ok" });
  assert.deepEqual(B.parse("١٢/٤/١٩٨٨", TODAY), { iso: "1988-04-12", code: "ok" });
  assert.deepEqual(B.parse("1988-04-12", TODAY), { iso: "1988-04-12", code: "ok" });
  assert.equal(B.parse("", TODAY).code, "empty");
  assert.equal(B.parse("12/04/19", TODAY).code, "incomplete");
  assert.equal(B.parse("12/", TODAY).code, "incomplete");
  assert.equal(B.parse("31/02/2000", TODAY).code, "invalid");
  assert.equal(B.parse("29/02/2023", TODAY).code, "invalid");
  assert.equal(B.parse("29/02/2024", TODAY).code, "ok");
  assert.equal(B.parse("00/01/2000", TODAY).code, "invalid");
  assert.equal(B.parse("15/11/2026", TODAY).code, "future");
  assert.equal(B.parse("14/11/2026", TODAY).code, "ok", "born today is allowed");
  assert.equal(B.parse("01/01/1890", TODAY).code, "invalid", "before 1900");
  assert.equal(B.parse("01/01/1901", TODAY).code, "old", "over 120 years");
  assert.equal(B.parse("abc", TODAY).code, "invalid");
});

test("fromIso round-trips with parse", () => {
  assert.equal(B.fromIso("1989-11-05"), "05/11/1989");
  assert.equal(B.parse(B.fromIso("1989-11-05"), TODAY).iso, "1989-11-05");
  assert.equal(B.fromIso("bad"), "");
});

test("ageLabel: years and months; months under a year; days under a month", () => {
  assert.deepEqual(B.ageLabel("1992-06-10", TODAY), { ar: "٣٤ سنة و٥ شهور", en: "34 y 5 m" });
  assert.deepEqual(B.ageLabel("1992-11-14", TODAY), { ar: "٣٤ سنة", en: "34 y" });
  assert.deepEqual(B.ageLabel("2025-10-14", TODAY), { ar: "سنة وشهر", en: "1 y 1 m" });
  assert.deepEqual(B.ageLabel("2024-09-14", TODAY), { ar: "سنتين وشهرين", en: "2 y 2 m" });
  assert.deepEqual(B.ageLabel("2020-02-14", TODAY), { ar: "٦ سنين و٩ شهور", en: "6 y 9 m" });
  assert.deepEqual(B.ageLabel("2015-01-14", TODAY), { ar: "١١ سنة و١٠ شهور", en: "11 y 10 m" });
  assert.deepEqual(B.ageLabel("2026-06-01", TODAY), { ar: "٥ شهور", en: "5 months" });
  assert.deepEqual(B.ageLabel("2026-10-14", TODAY), { ar: "شهر", en: "1 month" });
  assert.deepEqual(B.ageLabel("2026-11-02", TODAY), { ar: "١٢ يوم", en: "12 days" });
  assert.deepEqual(B.ageLabel("2026-11-07", TODAY), { ar: "٧ أيام", en: "7 days" });
  assert.deepEqual(B.ageLabel("2026-11-13", TODAY), { ar: "يوم", en: "1 day" });
  assert.deepEqual(B.ageLabel("2026-11-14", TODAY), { ar: "اتولد النهارده", en: "born today" });
  assert.equal(B.ageLabel("2027-01-01", TODAY), null, "future");
});

test("ageParts: month-end borrow is exact", () => {
  const g = B.ageParts("2000-01-31", "2000-03-01");
  assert.equal(g.years, 0); assert.equal(g.months, 1); assert.equal(g.days, 1);
  assert.equal(B.ageParts("1988-04-12", TODAY).years, 38);
});

test("message: every code has Arabic and English text", () => {
  ["empty", "incomplete", "invalid", "future", "old"].forEach((c) => { const m = B.message(c); assert.ok(m.ar && m.en, c); });
});

/* ---------- ID document on the patient record ---------- */
function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
let clock = Date.UTC(2026, 10, 14, 15, 30);
function store(local = memStorage()) { const s = TS.create({ storage: local, session: memStorage(), now: () => clock++ }); s.attach(D); return s; }
const PNG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD" + "A".repeat(40) + "==";

test("ID document (D109): patient and customer identity; reception, cashier, owner, manager and the owner-doctor only", () => {
  const s = store(); const pid = D.patients[0].id;
  const r = s.setIdDoc(pid, { type: "image/jpeg", name: "card.jpg", size: 1200, data: PNG, via: "camera", w: 800, h: 500 }, "reception");
  assert.equal(r.ok, true); assert.equal(r.stored, true);
  for (const role of ["reception", "cashier", "owner", "manager", "all"]) assert.equal(s.idDocOf(pid, role).data, PNG, role);
  for (const role of ["nurse", "secretary", "doctor"]) assert.equal(s.idDocOf(pid, role), null, role + " (no owner grant)");
  // a doctor sees it only when he is the tenant owner (staff membership with the owner grant)
  assert.equal(s.idDocOf(pid, "doctor", "m-s-ahmed").via, "camera", "owner-doctor");
  assert.equal(s.idDocOf(pid, "doctor", "m-s-noha"), null, "a doctor who is not the owner");
  assert.equal(s.canSeeIdDoc("nurse", "m-s-ahmed"), false, "the grant only lifts the doctor's column");
  // the customer account's own ID document (a customer who is not a patient)
  const acc = "ca-selim-01000000102";
  assert.equal(s.setIdDoc(acc, { type: "application/pdf", name: "hala-id.pdf", size: 900 }, "reception").ok, true);
  assert.equal(s.idDocOf(acc, "cashier").name, "hala-id.pdf");
  assert.equal(s.idDocOf(acc, "nurse"), null);
  s.removeIdDoc(acc);
  assert.equal(s.removeIdDoc(pid), true); assert.equal(s.idDocOf(pid, "reception"), null);
});

test("ID document: bad input refused; a bad picture keeps the name only; unknown patient refused", () => {
  const s = store(); const pid = D.patients[1].id;
  assert.equal(s.setIdDoc(pid, { type: "text/html", name: "x", data: "data:text/html;base64,AAAA" }).ok, false);
  assert.equal(s.setIdDoc("nope-404", { type: "image/png", data: PNG }).code, "patient");
  const r = s.setIdDoc(pid, { type: "image/png", name: "<b>id</b>.png", size: 9, data: "javascript:alert(1)" });
  assert.equal(r.ok, true); assert.equal(r.stored, false); assert.equal(r.doc.data, null); assert.ok(!/[<>]/.test(r.doc.name));
  const pdf = s.setIdDoc(pid, { type: "application/pdf", name: "id.pdf", size: 3000000, data: null });
  assert.equal(pdf.doc.kind, "pdf"); assert.equal(pdf.stored, false);
});

test("ID document: only the newest keep their picture; a full browser drops older pictures first", () => {
  const local = memStorage(); const s = store(local);
  const ids = D.patients.slice(0, TS.IDDOC.withData + 2).map((p) => p.id);
  ids.forEach((pid) => s.setIdDoc(pid, { type: "image/jpeg", name: "c.jpg", data: PNG }));
  const kept = ids.filter((pid) => s.idDocOf(pid, "reception").data);
  assert.equal(kept.length, TS.IDDOC.withData);
  assert.equal(s.idDocOf(ids[0], "reception").data, null, "oldest lost its picture");
  assert.equal(s.idDocOf(ids[0], "reception").name, "c.jpg", "but keeps its name");
  /* quota: the write fails while more than one picture is stored */
  const full = memStorage(); const set = full.setItem;
  full.setItem = (k, v) => { if (k === TS.IDDOC_KEY && (v.match(/data:image/g) || []).length > 1) throw new Error("QuotaExceededError"); set(k, v); };
  const s2 = store(full);
  s2.setIdDoc(ids[0], { type: "image/jpeg", name: "a.jpg", data: PNG });
  const r = s2.setIdDoc(ids[1], { type: "image/jpeg", name: "b.jpg", data: PNG });
  assert.equal(r.stored, true);
  assert.equal(s2.idDocOf(ids[0], "reception").data, null);
  assert.equal(s2.idDocOf(ids[1], "reception").data, PNG);
});

test("ID document: reset clears it", () => {
  const local = memStorage(); const s = store(local); const pid = D.patients[0].id;
  s.setIdDoc(pid, { type: "image/jpeg", data: PNG });
  s.reset();
  assert.equal(s.idDocOf(pid, "reception"), null);
});
