// The one shared store (assets/patient-store.js): households and recognition by mobile + date of birth,
// members and the family[] mirror, booking slots from hours + slot length, taken slots kept (dimmed),
// booking / cancel / reschedule, per-patient limits, two tabs on one storage, role projection,
// migration of the older keys, kv hand-offs, caps, invalid records and reset.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/patient-store.js");
const D = globalThis.TamargiData;
const TS = globalThis.TamargiStore;

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
}
function blocked() { const no = () => { throw new Error("SecurityError"); }; return { getItem: no, setItem: no, removeItem: no, key: no, get length() { return no(); } }; }
let clock = Date.UTC(2026, 10, 14, 15, 30);
function store(local = memStorage(), session = memStorage()) {
  const s = TS.create({ storage: local, session, now: () => clock });
  s.attach(D);
  return s;
}
const MON = D.addDays(D.today, 2);          // Monday: Dr. Ahmed Selim works 10:00-15:00
const SUN = D.addDays(D.today, 1);          // Sunday: his conference leave 10:00-12:00
const free = (list) => list.filter((x) => x.free);

test("parseDob: Arabic digits, d/m/yyyy, d-m-yyyy, yyyy-mm-dd; impossible and future dates refused", () => {
  assert.equal(TS.parseDob("12/3/1974"), "1974-03-12");
  assert.equal(TS.parseDob("١٢/٠٣/١٩٧٤"), "1974-03-12");
  assert.equal(TS.parseDob("12-03-1974"), "1974-03-12");
  assert.equal(TS.parseDob("12.3.1974"), "1974-03-12");
  assert.equal(TS.parseDob("1974-03-12"), "1974-03-12");
  assert.equal(TS.parseDob("12031974"), "1974-03-12");
  assert.equal(TS.parseDob("31/02/1990"), null);
  assert.equal(TS.parseDob("hello"), null);
  assert.equal(TS.parseDob("1/1/2030", D.today), null, "future");
  assert.equal(TS.parseDob("1/1/1850"), null);
});

test("seed households: one mobile = one family; recognised by the household number and by a member's own number", () => {
  const s = store();
  const f = s.findHousehold("selim", "0100 000 0101");
  assert.equal(f.via, "household");
  assert.equal(f.primary.id, "s-p1");
  assert.equal(f.person.id, "s-p1");
  assert.deepEqual(f.members.map((m) => m.rel).sort(), ["daughter", "self", "son", "spouse"]);
  assert.equal(f.members[0].rel, "self", "primary first");
  assert.equal(f.members.length, 4);
  const wife = f.members.find((m) => m.rel === "spouse").patient;
  const viaWife = s.findHousehold("selim", wife.mobile);
  assert.equal(viaWife.via, "member");
  assert.equal(viaWife.household.id, f.household.id);
  assert.equal(viaWife.person.id, wife.id, "the person on that number is the wife");
  assert.equal(s.findHousehold("selim", "٠١٠٠٠٠٠٠١٠١").household.id, f.household.id, "Arabic digits");
  assert.equal(s.findHousehold("nile", "0100 000 0101"), null, "households are per org");
  assert.equal(s.findHousehold("selim", "0109 123 4567"), null);
  assert.equal(s.findHousehold("selim", "123"), null);
  // Saad El-Fayoumi is on his son's number
  const saad = D.patient("n-p23");
  assert.equal(saad.rel, "father");
  assert.equal(saad.mobile, null);
  assert.equal(D.household(saad.household).primary, saad.contactVia);
});

test("verifyDob: right date passes in any format, 3 wrong tries lock the number for 15 minutes", () => {
  const s = store();
  const hh = s.findHousehold("selim", "01000000101").household.id;
  assert.equal(s.verifyDob(hh, "١٢/٣/١٩٧٤", clock).ok, true);
  assert.equal(s.verifyDob(hh, "not a date", clock).code, "format", "unreadable input does not count as a try");
  let r = s.verifyDob(hh, "1/1/1980", clock);
  assert.deepEqual([r.ok, r.tries, r.left, r.locked], [false, 1, 2, false]);
  s.verifyDob(hh, "2/1/1980", clock);
  r = s.verifyDob(hh, "3/1/1980", clock);
  assert.equal(r.locked, true);
  assert.equal(r.lockUntil, clock + 15 * 60000);
  assert.equal(s.verifyDob(hh, "12/3/1974", clock + 60000).ok, false, "locked even with the right date");
  assert.equal(s.verifyDob(hh, "12/3/1974", clock + 16 * 60000).ok, true, "unlocked after 15 minutes");
  // validating the person on a member's own number
  const f = s.findHousehold("selim", "01000000161");
  assert.equal(s.verifyDob(f.household.id, "20/8/1979", clock, f.person.id).ok, true);
  s.reset();
});

test("createHousehold + addMember: new number = new family; members mirror into family[] with relations", () => {
  const s = store();
  const r = s.createHousehold("nile", "0111 222 3344", { ar: "هشام فؤاد السيد النجار", sex: "M", dob: "5/6/1985" }, { source: "web", branch: "gam" });
  assert.equal(r.ok, true);
  assert.equal(r.patient.rel, "self");
  assert.equal(r.patient.provisional, true, "web files are provisional until the desk confirms them");
  assert.equal(r.patient.mobile, "01112223344");
  assert.equal(r.patient.fileNo, String(Math.max(...D.patients.filter((p) => p.org === "nile" && p.id !== r.patient.id).map((p) => +p.fileNo)) + 1).padStart(4, "0"));
  assert.equal(s.createHousehold("nile", "01112223344", { ar: "أي حد تاني", sex: "M", dob: "1/1/1990" }).code, "exists", "a number already in a family cannot start a second one");
  assert.equal(s.createHousehold("nile", "01112229999", { ar: "<b>x</b>", sex: "M", dob: "1/1/1990" }).field, "name");
  assert.equal(s.createHousehold("nile", "01112229999", { ar: "اسم سليم", sex: "M", dob: "1/1/2040" }).field, "dob");
  const hh = r.household.id;
  const son = s.addMember(hh, { ar: "يوسف هشام فؤاد النجار", sex: "M", dob: "2018-02-03", rel: "son" }, { source: "web" });
  const wife = s.addMember(hh, { ar: "دينا محمد عبد العزيز", sex: "F", dob: "1988-09-09", rel: "spouse", mobile: "0122 333 4455" });
  assert.equal(son.rel, "son");
  assert.equal(son.mobile, null);
  assert.equal(son.noMobile, true);
  assert.equal(son.contactVia, r.patient.id, "a child is reached on the primary's number");
  assert.equal(son.phone, "0111 222 3344");
  assert.equal(son.child, true);
  assert.equal(wife.mobile, "01223334455");
  const pr = D.patient(r.patient.id);
  assert.deepEqual(pr.family.map((x) => x.rel).sort(), ["child", "spouse"]);
  assert.ok(son.family.some((x) => x.patient === pr.id && x.rel === "father"));
  assert.ok(son.family.some((x) => x.patient === wife.id && x.rel === "mother"));
  assert.ok(wife.family.some((x) => x.patient === son.id && x.rel === "child"));
  assert.equal(s.addMember(hh, { ar: "يوسف هشام فؤاد النجار", sex: "M", dob: "3/2/2018", rel: "son" }).id, son.id, "the same person twice is not a new file");
  assert.equal(s.addMember(hh, { ar: "حد تالت", sex: "M", dob: "1/1/1990", rel: "sibling", mobile: "0100 000 0218" }), null, "a number of another family is refused");
  assert.equal(s.findHousehold("nile", "01223334455").person.id, wife.id);
  assert.equal(s.listMembers(hh, "reception")[0].id, pr.id, "primary first");
  // moving a member (reception) is logged; the primary of a family with members cannot be moved out
  const other = s.createHousehold("nile", "0111 999 8877", { ar: "سامح فؤاد السيد النجار", sex: "M", dob: "1/1/1983" });
  assert.equal(s.moveMember(son.id, other.household.id, "son", "m-n-doaa").ok, true);
  assert.equal(D.patient(son.id).household, other.household.id);
  assert.equal(s.state().moves.at(-1).by, "m-n-doaa");
  assert.equal(s.moveMember(pr.id, other.household.id, "sibling").code, "primary");
  s.reset();
  assert.equal(D.patient(pr.id), null);
  assert.equal(s.findHousehold("nile", "01112223344"), null);
});

test("slotsFor: slot length 10/15/20/30 from the doctor's hours; taken slots are kept (dimmed) with their appointment", () => {
  const s = store();
  const busy = D.appointments.filter((a) => a.doctor === "s-ahmed" && a.date === MON && a.status !== "cancelled" && a.status !== "noshow");
  assert.ok(busy.length > 0, "the seed already fills part of the day");
  for (const min of [10, 15, 20, 30]) {
    assert.ok(s.setSlotMin("selim", "s-ahmed", min));
    assert.equal(s.slotMin("s-ahmed"), min);
    const list = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON, visitType: "followup" });
    const span = Math.ceil(10 / min) * min;
    assert.equal(list[0].h, 10);
    assert.ok(list.every((x, i) => i === 0 || Math.abs(x.h - list[i - 1].h - min / 60) < 1e-3), "evenly spaced by " + min);
    assert.ok(list.every((x) => x.h + (x.reason === "booked" ? 0 : span / 60) <= 15 + 1e-6));
    const taken = list.filter((x) => x.reason === "booked");
    assert.ok(taken.length > 0 && taken.every((x) => !x.free && x.appt && x.appt.doctor === "s-ahmed"), "booked slots stay in the list");
    for (const b of busy) assert.ok(!free(list).some((x) => x.h < b.from + b.dur / 60 - 1e-3 && x.h + span / 60 > b.from + 1e-3), `free slot overlaps ${b.id} (${min} min)`);
  }
  assert.equal(s.setSlotMin("selim", "s-ahmed", 25), false, "only 10/15/20/30/45/60");
  assert.equal(s.setSlotMin("selim", "n-ahmed", 20), false, "a doctor of another org");
  // the visit type decides how many slots a booking takes: a 20-min visit on 10-min slots needs two in a row
  s.setSlotMin("selim", "s-ahmed", 10);
  const nw = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON, visitType: "new" });
  for (const x of free(nw)) assert.ok(!busy.some((b) => b.from < x.h + 20 / 60 - 1e-3 && b.from + b.dur / 60 > x.h + 1e-3));
  // clinic default after the doctor's own setting is cleared
  s.setSlotMin("selim", "s-ahmed", null);
  s.setSlotMin("selim", null, 30);
  assert.equal(s.slotMin("s-ahmed"), 30);
  s.reset();
  assert.equal(s.slotMin("s-ahmed"), D.visitTypesFor("s-ahmed")[0].min, "seed = the doctor's new-visit minutes");
});

test("slotsFor: leave, past starts today, saved hours and an evening queue-number period", () => {
  const s = store();
  const sun = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: SUN });
  assert.ok(sun.filter((x) => x.h < 12).every((x) => x.reason === "leave" && !x.free), "conference 10-12");
  assert.ok(sun.some((x) => x.h >= 12 && x.reason !== "leave"));
  const today = s.slotsFor({ doctor: "s-noha", branch: "main", date: D.today });
  assert.ok(today.length && today.every((x) => x.h >= D.now - 1e-6), "past starts are not offered today");
  assert.equal(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: D.addDays(D.today, -1) }).length, 0);
  // saved weekly hours replace the seed shifts (Monday 16:00-18:00 only)
  const week = [null, null, [{ from: "16:00", to: "18:00", branch: "main" }], null, null, null, null];
  assert.ok(s.setHours("s-ahmed", week));
  assert.equal(s.hoursOf("s-ahmed").saved, true);
  const mon = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON });
  assert.ok(mon.length && mon.every((x) => x.h >= 16 && x.h < 18));
  assert.equal(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: D.addDays(MON, 1) }).length, 0, "no hours on Tuesday any more");
  assert.equal(s.setHours("s-ahmed", [1, 2, 3]), false);
  // evening period (Dr. Noha 15:00-19:00 on Wednesday 25 Nov; she is on leave on the 18th): number and time from the real bookings only
  assert.equal(s.periodFor({ doctor: "s-noha", branch: "main", date: D.addDays(D.today, 4), session: "pm" }).closed, true, "full-day leave");
  const wed = D.addDays(D.today, 11);
  const p1 = s.periodFor({ doctor: "s-noha", branch: "main", date: wed, session: "pm" });
  const booked = D.appointments.filter((a) => a.doctor === "s-noha" && a.date === wed && a.status !== "cancelled" && a.status !== "noshow").length;
  assert.equal(p1.n, booked + 1);
  assert.equal(p1.closed, false);
  assert.ok(p1.eta >= 15 && p1.eta < 19);
  assert.equal(s.periodFor({ doctor: "s-noha", branch: "main", date: D.addDays(D.today, 2), session: "pm" }).closed, true, "she does not work on Monday");
  s.reset();
});

test("book / cancel / reschedule: refs, conflicts, per-patient and per-family limits", () => {
  const s = store();
  const list = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON, visitType: "new" });
  const [f1, f2] = free(list);
  const taken = list.find((x) => x.reason === "booked");
  const pid = D.patient("s-f2").id;   // the El-Ashry son (no other bookings)
  assert.equal(s.book({ doctor: "s-ahmed", branch: "main", patient: pid, date: MON, from: taken.h, source: "web" }).code, "taken");
  const r = s.book({ org: "selim", doctor: "s-ahmed", branch: "main", patient: pid, date: MON, from: f1.h, visitType: "new", source: "web" });
  assert.equal(r.ok, true);
  assert.match(r.appt.ref, /^SLM-\d{4}-\d{4}$/);
  assert.equal(r.appt.ref.slice(4, 8), MON.slice(8, 10) + MON.slice(5, 7));
  assert.equal(r.appt.status, "confirmed", "website bookings are confirmed");
  assert.equal(r.appt.source, "online");
  assert.equal(r.appt.dur, D.visitTypesFor("s-ahmed")[0].min);
  assert.equal(s.last("booking"), r.appt.id);
  assert.equal(s.resolve("last", "appt", "s-a1"), r.appt.id);
  assert.equal(s.resolve("nope", "appt", "s-a1"), "s-a1");
  // the slot is now dimmed for everyone
  const again = s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON, visitType: "new" }).find((x) => x.h === f1.h);
  assert.equal(again.reason, "booked");
  assert.equal(again.appt.id, r.appt.id);
  // same patient, same doctor, same day
  const dup = s.book({ doctor: "s-ahmed", branch: "main", patient: pid, date: MON, from: f2.h, source: "phone" });
  assert.deepEqual([dup.code, dup.reason, dup.appt.id], ["patient-open", "same-day", r.appt.id]);
  // second open booking OK, third refused (max 2 open per patient)
  const tue = D.addDays(MON, 1), wed = D.addDays(MON, 2);
  const t1 = free(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: tue }))[0];
  assert.equal(s.book({ doctor: "s-ahmed", branch: "main", patient: pid, date: tue, from: t1.h, source: "phone" }).appt.status, "booked");
  const w1 = free(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: wed }))[0];
  const third = s.book({ doctor: "s-ahmed", branch: "main", patient: pid, date: wed, from: w1.h });
  assert.deepEqual([third.ok, third.code, third.reason], [false, "patient-open", "max"]);
  assert.equal(s.canBook(pid, "s-ahmed", wed).ok, false);
  assert.equal(s.book({ doctor: "s-ahmed", branch: "main", patient: pid, date: D.addDays(D.today, -1), from: 11 }).code, "past");
  assert.equal(s.book({ doctor: "s-ahmed", branch: "main", patient: "nope", date: MON, from: 11 }).code, "invalid");
  assert.equal(s.book({ doctor: "s-ahmed", branch: "main", patient: "s-f3", date: SUN, from: 10 }).code, "leave");
  // reschedule keeps the ref and marks it moved; cancel frees the slot
  const mv = s.reschedule(r.appt.id, { date: wed, from: w1.h });
  assert.equal(mv.ok, true);
  assert.equal(mv.appt.ref, r.appt.ref);
  assert.equal(mv.appt.moved, true);
  assert.equal(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON, visitType: "new" }).find((x) => x.h === f1.h).free, true, "old slot is free again");
  assert.equal(s.cancel(r.appt.id, { reason: "ظرف طارئ", by: "m-s-sara" }).appt.status, "cancelled");
  assert.equal(s.openBookingsOf(pid).length, 1);
  assert.equal(s.bookings({ org: "selim", patient: pid }).length, 2);
  assert.equal(s.bookings({ household: D.patient(pid).household, status: "cancelled" }).length, 1);
  // a family may hold at most 6 open bookings
  const fam = s.findHousehold("selim", "01000000101").members.map((m) => m.patient.id);
  let n = s.bookings({ household: D.patient(pid).household, status: ["booked", "confirmed"] }).length, day = 3, stop = 0;
  while (n < 6 && stop++ < 40) {
    const date = D.addDays(MON, day++); const who = fam[n % fam.length];
    const sl = free(s.slotsFor({ doctor: "s-ahmed", branch: "main", date }))[0]; if (!sl) continue;
    if (s.book({ doctor: "s-ahmed", branch: "main", patient: who, date, from: sl.h }).ok) n++;
  }
  assert.equal(n, 6);
  const fri = D.addDays(MON, 12); const fsl = free(s.slotsFor({ doctor: "s-ahmed", branch: "main", date: fri }))[0];
  const seventh = fam.map((who) => s.book({ doctor: "s-ahmed", branch: "main", patient: who, date: fri, from: fsl.h })).find((x) => x.code === "limit");
  assert.ok(seventh, "the 7th open booking of the family is refused");
  s.reset();
});

test("two tabs on one storage: the second booking of the same slot is refused as taken", () => {
  const local = memStorage();
  const tabA = store(local, memStorage()), tabB = store(local, memStorage());
  const slot = free(tabB.slotsFor({ doctor: "s-ahmed", branch: "main", date: MON }))[0];   // tab B looked before A booked
  assert.equal(tabA.book({ doctor: "s-ahmed", branch: "main", patient: "s-f2", date: MON, from: slot.h, source: "web" }).ok, true);
  const b = tabB.book({ doctor: "s-ahmed", branch: "main", patient: "s-p6", date: MON, from: slot.h, source: "phone" });
  assert.equal(b.code, "taken");
  assert.equal(b.appt.patient, "s-f2");
  // tab B hears about it (storage event) and notifies its listeners
  let heard = 0; tabB.on(() => heard++);
  tabA.patch(tabA.last("booking"), { status: "arrived" });
  tabB.onStorage({ key: "tamargi.demo" });
  assert.equal(heard, 1);
  assert.equal(D.by("appointments", tabA.last("booking")).status, "arrived");
  tabA.reset();
});

test("project(): each role sees only its part of the file", () => {
  const s = store();
  const p = D.patient("n-p23");
  const cash = s.project(p, "cashier");
  assert.equal(cash.allergies, undefined); assert.equal(cash.chronic, undefined); assert.equal(cash.activeMeds, undefined); assert.equal(cash.dob, undefined);
  assert.equal(cash.debt, 200); assert.ok(cash.phone);
  const nurse = s.project(p, "nurse");
  assert.equal(nurse.phone, undefined); assert.equal(nurse.mobile, undefined); assert.equal(nurse.debt, undefined);
  assert.ok(nurse.allergies.length && nurse.chronic.length);
  const doc = s.project(p, "doctor");
  assert.equal(doc.debt, undefined); assert.equal(doc.hasBalance, true); assert.ok(doc.nationalId);
  const rec = s.project(p, "reception");
  assert.match(rec.nationalId, /^•+\d{4}$/); assert.equal(rec.chronic, undefined); assert.ok(rec.allergies.length);
  assert.equal(s.project(p, "owner").allergies, undefined);
  const web = s.project(D.patient("s-f1"), "web");
  assert.deepEqual(Object.keys(web).sort(), ["ar", "child", "en", "id", "mobile", "org", "projected", "rel", "sex"]);
  assert.equal(web.ar, "نجلاء");
  assert.match(web.mobile, /^010•+161$/);
  assert.equal(s.project(p, "all").chronic.length, p.chronic.length);
  assert.equal(s.listMembers(p.household, "cashier").every((m) => m.allergies === undefined), true);
});

test("migration: website bookings in tamargi.webchat become appointments on the right family member", () => {
  const local = memStorage(), session = memStorage();
  const conv = (id, name, mobile, date, from, extra = {}) => Object.assign({ v: 1, id, org: "selim", branch: "main", doctor: "s-ahmed", kind: "booking", st: "booked", name, mobile, sex: "M",
    unread: 1, created: clock, updated: clock, booking: { ref: "SLM-1611-4821", date, from, mode: "slot", session: "am", queueNo: null, visitType: "new", service: "s-im-c", dur: 20, status: "confirmed" }, msgs: [] }, extra);
  local.setItem("tamargi.webchat", JSON.stringify([
    conv("bot-aa1", "عمر محمد", "01000000101", MON, 13.5),                        // the El-Ashry son, by first name
    conv("bot-aa2", "كريم سمير عبده", "01055554444", MON, 14),                     // a new number -> new family
    conv("bot-aa3", "<script>", "01055554444", MON, 14.5),                         // bad name -> dropped
    { id: "bot-bad", kind: "booking" }
  ]));
  session.setItem("tamargi.patientEdits", JSON.stringify({ "s-p4": { area: "المنصورة - جديلة" } }));
  const s = store(local, session);
  const a1 = D.by("appointments", "x-bw-aa1"), a2 = D.by("appointments", "x-bw-aa2");
  assert.equal(a1.patient, "s-f2", "matched to the family member, never to whoever owns the number");
  assert.equal(a1.ref, "SLM-1611-4821");
  assert.equal(a1.channel, "web");
  assert.equal(D.patient(a2.patient).provisional, true);
  assert.equal(D.patient(a2.patient).rel, "self");
  assert.equal(D.by("appointments", "x-bw-aa3"), null);
  assert.equal(D.patient("s-p4").area.ar, "المنصورة - جديلة");
  assert.equal(session.getItem("tamargi.patientEdits"), null, "legacy session key removed");
  // the conversation is cancelled later on the website -> the appointment follows
  const list = JSON.parse(local.getItem("tamargi.webchat")); list[0].booking.status = "cancelled"; local.setItem("tamargi.webchat", JSON.stringify(list));
  s.onStorage({ key: "tamargi.webchat" });
  assert.equal(D.by("appointments", "x-bw-aa1").status, "cancelled");
  s.reset();
  assert.equal(local.getItem("tamargi.webchat"), null, "reset clears the assistant's conversations too");
  assert.equal(D.patient("s-p4").area.ar === "المنصورة - جديلة", false, "edits go back to the seed");
});

test("kv: localStorage shared copy, this tab's older sessionStorage copy read through once", () => {
  const local = memStorage(), session = memStorage();
  const s = store(local, session);
  session.setItem("tamargi.visit.n-a33", JSON.stringify({ rx: [], notes: "old tab" }));
  assert.equal(s.kv.get("tamargi.visit.n-a33").notes, "old tab", "read through from the tab copy");
  assert.equal(JSON.parse(local.getItem("tamargi.visit.n-a33")).notes, "old tab", "copied up to the shared copy");
  local.setItem("tamargi.visit.n-a33", JSON.stringify({ notes: "other tab" }));
  assert.equal(s.kv.get("tamargi.visit.n-a33").notes, "other tab", "a newer shared copy wins over an unchanged tab copy");
  session.setItem("tamargi.visit.n-a33", JSON.stringify({ notes: "old writer" }));
  assert.equal(s.kv.get("tamargi.visit.n-a33").notes, "old writer", "an older screen's direct write still counts");
  assert.ok(s.kv.set("tamargi.collected", [{ id: "ses-1" }]));
  assert.deepEqual(s.kv.get("tamargi.collected"), [{ id: "ses-1" }]);
  assert.equal(s.kv.set("other.key", 1), false, "only tamargi.* keys");
  s.kv.del("tamargi.collected");
  assert.equal(s.kv.get("tamargi.collected"), null);
  s.reset();
  assert.equal(local.getItem("tamargi.visit.n-a33"), null, "reset clears visit drafts");
});

test("invalid records are dropped, caps hold, unknown versions start empty, blocked storage never throws", () => {
  const local = memStorage();
  local.setItem("tamargi.demo", JSON.stringify({ v: 2,
    patients: [{ id: "<img>", org: "selim" }, { id: "x-p-ok", org: "selim", fileNo: "9100", ar: "منى علي حسن", en: "Mona Ali Hassan", sex: "F", dob: "1990-01-01", regBranch: "main", mobile: "01055501234", household: "hh-selim-01055501234", rel: "self" }],
    households: [{ id: "hh-selim-01055501234", org: "selim", mobile: "01055501234", primary: "x-p-ok", members: [{ patient: "x-p-ok", rel: "self" }] }, { id: "bad", org: "selim" }],
    appts: [{ id: "s-a1", org: "selim" }, { id: "x-a-ok", org: "selim", branch: "main", doctor: "s-ahmed", patient: "x-p-ok", date: MON, from: 11, status: "hacked" }],
    apptPatch: { "s-a2": { status: "noshow", evil: "<script>", late: "x" } },
    settings: { slot: { selim: { defaultMin: 7, doctors: { "s-ahmed": 15, "s-noha": 99 } } } } }));
  const s = store(local);
  const st = s.state();
  assert.deepEqual(st.patients.map((p) => p.id), ["x-p-ok"]);
  assert.equal(st.households.length, 1);
  assert.equal(st.appts.length, 0);
  assert.deepEqual(st.apptPatch["s-a2"], { status: "noshow" });
  assert.equal(st.settings.slot.selim.defaultMin, undefined);
  assert.deepEqual(st.settings.slot.selim.doctors, { "s-ahmed": 15 });
  assert.equal(D.patient("x-p-ok").household, "hh-selim-01055501234");
  assert.equal(D.by("appointments", "s-a2").status, "noshow");
  s.reset();
  assert.equal(D.by("appointments", "s-a2").status, "done", "reset returns the seed");
  assert.equal(D.patient("x-p-ok"), null);
  // caps
  const big = { v: 2, patients: Array.from({ length: 320 }, (_, i) => ({ id: "x-p-c" + i, org: "selim", fileNo: String(9200 + i), ar: "اسم تجريبي", en: "Test Name", sex: "M", dob: "1990-01-01", regBranch: "main" })) };
  assert.equal(TS.parse(JSON.stringify(big)).patients.length, TS.CAPS.patients);
  assert.equal(TS.parse(JSON.stringify({ v: 9, patients: big.patients })).patients.length, 0, "unknown version -> empty");
  assert.equal(TS.parse("{not json").patients.length, 0);
  // private mode: storage that throws -> in-memory, no exception
  const p = TS.create({ storage: blocked(), session: blocked(), now: () => clock });
  assert.doesNotThrow(() => p.attach(D));
  const r = p.createHousehold("selim", "0109 777 6655", { ar: "سارة أحمد", sex: "F", dob: "1/1/1999" });
  assert.equal(r.ok, true);
  assert.ok(p.kv.set("tamargi.collected", []));
  assert.doesNotThrow(() => p.reset());
  assert.equal(D.patient(r.patient.id), null);
});

test("reset returns the seed state", () => {
  const s = store();
  const before = { p: D.patients.length, a: D.appointments.length, h: D.households.length, w: D.waitlist.length };
  s.createHousehold("mona", "0101 555 6677", { ar: "رحاب محمود", sex: "F", dob: "1/1/1992" });
  s.patch("m-a11", { status: "arrived" });
  s.addWait({ id: "wl-r", org: "mona", branch: "msh", doctor: "m-mona", patient: "m-p7", date: MON, session: "pm" });
  s.removeWait("wl1");
  s.setSlotMin("mona", "m-mona", 30);
  assert.notEqual(D.patients.length, before.p);
  s.reset();
  assert.deepEqual({ p: D.patients.length, a: D.appointments.length, h: D.households.length, w: D.waitlist.length }, before);
  assert.equal(D.by("appointments", "m-a11").status, "confirmed");
  assert.equal(s.slotMin("m-mona"), 15);
  assert.equal(s.state().patients.length, 0);
});
