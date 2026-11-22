// Integrity and realism checks for the shared demo dataset (assets/demo-data.js).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/clinical/growth-lms.js");
await import("../assets/calculators.js");
const D = globalThis.TamargiData;
const Calc = globalThis.TamargiCalc;

const byId = (coll) => Object.fromEntries(D[coll].map((r) => [r.id, r]));
const P = byId("patients"), A = byId("appointments"), V = byId("visits"), DOC = byId("doctors"), ROOM = byId("rooms");
const visitCount = (pid) => D.visits.filter((v) => v.patient === pid).length;

test("ids are unique in every collection", () => {
  for (const c of ["orgs", "branches", "rooms", "doctors", "staff", "patients", "services", "appointments", "invoices", "vitals", "visits", "labs", "equipment"]) {
    const ids = D[c].map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, "duplicate id in " + c);
  }
});

test("orgs: types, order and the single-doctor clinic", () => {
  assert.deepEqual(D.orgs.map((o) => o.id), ["selim", "nile", "mona"]);
  assert.deepEqual(D.orgs.map((o) => o.type), ["clinic", "medical_center", "clinic"]);
  assert.equal(D.isSoloDoctor("mona"), true);
  assert.equal(D.isSoloDoctor("selim"), false);
  assert.equal(D.isSoloDoctor("nile"), false);
  assert.deepEqual(D.branchesOf("mona").map((b) => b.id), ["msh"]);
});

test("one room per doctor per branch, never shared", () => {
  const seen = new Set();
  for (const s of D.shifts) {
    const rooms = D.rooms.filter((r) => r.doctor === s.doctor && r.branch === s.branch);
    assert.equal(rooms.length, 1, `${s.doctor} in ${s.branch} must have exactly one room`);
    assert.equal(s.room, rooms[0].id, `shift ${s.id} uses the doctor's room`);
    seen.add(s.doctor + "|" + s.branch);
  }
  for (const r of D.rooms) {
    assert.ok(DOC[r.doctor], `room ${r.id} has a doctor`);
    assert.ok(seen.has(r.doctor + "|" + r.branch), `room ${r.id} belongs to a doctor who works in that branch`);
    assert.equal(DOC[r.doctor].rooms[r.branch], r.id);
  }
  for (const o of D.orgs) assert.equal(D.conflicts(o.id).filter((c) => c.type === "room").length, 0, "no room clashes in " + o.id);
  for (const a of D.appointments) assert.equal(a.room, D.roomOf(a.doctor, a.branch).id, `appointment ${a.id} is in its doctor's room`);
  for (const e of D.equipment) if (e.room) assert.ok(ROOM[e.room], `device ${e.id} room exists`);
});

test("every reference resolves", () => {
  for (const v of D.vitals) {
    assert.ok(P[v.patient], "vitals patient " + v.id);
    if (v.visit) assert.ok(V[v.visit], "vitals.visit " + v.id);
    if (v.appointment) assert.ok(A[v.appointment], "vitals.appointment " + v.id);
  }
  for (const v of D.visits) {
    assert.ok(P[v.patient], "visit patient " + v.id);
    assert.ok(DOC[v.doctor], "visit doctor " + v.id);
    assert.ok(A[v.appointment], "visit appointment " + v.id);
    assert.ok(D.specialties[v.sp], "visit sp " + v.id);
    assert.equal(P[v.patient].org, v.org, "visit org " + v.id);
  }
  for (const l of D.labs) assert.ok(P[l.patient], "lab patient " + l.id);
  for (const a of D.appointments) {
    assert.ok(P[a.patient], "appointment patient " + a.id);
    assert.ok(DOC[a.doctor], "appointment doctor " + a.id);
    assert.ok(D.service(a.service), "appointment service " + a.id);
    assert.equal(P[a.patient].org, a.org, "appointment org " + a.id);
  }
  for (const i of D.invoices) { assert.ok(P[i.patient], "invoice patient " + i.id); assert.ok(i.cashier, "invoice cashier " + i.id); }
});

test("patients: dob for all, realistic counts per org", () => {
  for (const p of D.patients) {
    assert.match(p.dob, /^\d{4}-\d{2}-\d{2}$/, "dob " + p.id);
    assert.equal(p.age, D.ageOf(p).years, "age derived " + p.id);
  }
  /* named patients (hand-written histories) + generated registered patients */
  const named = (o) => D.patients.filter((p) => p.org === o && !/-g\d+$/.test(p.id)).length;
  const per = (o) => D.patients.filter((p) => p.org === o).length;
  assert.equal(named("selim"), 15); assert.equal(named("nile"), 37); assert.equal(named("mona"), 14);
  assert.ok(per("selim") >= 80 && per("nile") >= 250 && per("mona") >= 80, "a realistic number of files per org");
  for (const p of D.patients) {
    assert.ok(p.area && p.area.ar && p.area.en, "area " + p.id);
    if (p.payer) assert.ok(p.payer.ar && p.payer.en && p.payer.pct > 0, "payer " + p.id);
  }
  assert.equal(new Set(D.patients.map((p) => p.org + p.fileNo)).size, D.patients.length, "file numbers unique per org");
});

test("practice volume: past month, week ahead, invoices and balances agree", () => {
  for (const a of D.appointments) {
    const p = P[a.patient];
    assert.ok(a.date >= p.dob, `appointment ${a.id} is after ${p.id} was born`);
    if (a.date !== D.today) {
      const sh = D.shiftsOn(a.doctor, a.date, [a.branch]);
      if (/^g-/.test(a.id)) assert.ok(sh.some((s) => a.from >= s.from && a.from < s.to), `generated ${a.id} sits inside a shift`);
    }
  }
  for (let d = 1; d <= 7; d++) for (const o of ["selim", "nile", "mona"]) {
    const day = D.addDays(D.today, d), open = D.doctorsOf(o).some((doc) => D.shiftsOn(doc.id, day).length);
    if (open) assert.ok(D.appointments.some((a) => a.org === o && a.date === day), `${o} has bookings on ${day}`);
  }
  const month = D.appointments.filter((a) => a.date >= D.addDays(D.today, -30) && a.date < D.today);
  for (const s of ["done", "noshow", "cancelled"]) assert.ok(month.filter((a) => a.status === s).length >= 10, "past month has " + s);
  /* every finished visit is invoiced; numbers are unique per series */
  const invOf = new Set(D.invoices.map((i) => i.appointment));
  for (const a of D.appointments) if (a.status === "done" && a.date <= D.today) assert.ok(invOf.has(a.id), "invoice for " + a.id);
  assert.equal(new Set(D.invoices.map((i) => i.no)).size, D.invoices.length, "invoice numbers unique");
  const cns = D.invoices.filter((i) => i.creditNote).map((i) => i.creditNote.no);
  assert.equal(new Set(cns).size, cns.length, "credit-note numbers unique");
  for (const s of ["paid", "partial", "unpaid", "credit", "void"]) assert.ok(D.invoices.some((i) => i.status === s), "an invoice that is " + s);
  for (const m of ["cash", "card", "instapay", "wallet"]) assert.ok(D.invoices.some((i) => i.method === m), "paid by " + m);
  for (const i of D.invoices) {
    assert.equal(i.total, i.lines.reduce((t, l) => t + l.qty * l.price - l.discount, 0), "total " + i.id);
    assert.ok(i.paid >= 0 && i.paid <= i.total, "paid within total " + i.id);
  }
  /* the patient's debt is exactly what their open invoices still owe */
  for (const p of D.patients) {
    const open = D.patientInvoices(p.id).filter((i) => i.status !== "void" && i.status !== "credit").reduce((t, i) => t + i.total - i.paid, 0);
    assert.equal(p.debt, open, "debt matches open invoices " + p.id);
  }
  /* pregnancies are consistent with their visits */
  for (const v of D.vitals) if (v.sfh != null) {
    const ga = Calc.preg.fromLmp(P[v.patient].pregnancy.lmp, v.date, 28).gaWeeks;
    assert.ok(ga >= 20 && ga <= 41 && Math.abs(v.sfh - ga) <= 4, `fundal height ${v.sfh} at ${ga} w (${v.id})`);
  }
});

test("visit-count distribution covers 0 / 1 / 2 / 3-5 / 10+ visits", () => {
  const counts = D.patients.map((p) => visitCount(p.id));
  const n = (f) => counts.filter(f).length;
  assert.ok(n((c) => c === 0) >= 8, "8+ patients with no visits");
  assert.ok(n((c) => c === 1) >= 8, "8+ patients with one visit");
  assert.ok(n((c) => c === 2) >= 6, "6+ patients with two visits");
  assert.ok(n((c) => c >= 3 && c <= 5) >= 6, "6+ patients with 3-5 visits");
  assert.ok(n((c) => c >= 10) >= 3, "3+ patients with 10+ visits");
  assert.ok(n((c) => c >= 12) >= 1, "one patient with 12+ visits");
});

test("required clinical cases", () => {
  const age = (id) => D.ageOf(id);
  assert.ok(age("m-p1").totalDays >= 18 && age("m-p1").totalDays <= 24, "newborn ~3 weeks");
  assert.equal(age("m-p2").totalMonths, 4); assert.equal(visitCount("m-p2"), 5);
  const w = D.vitalSeries("m-p2", "weight"), z0 = Calc.growth.z("wfa", "F", D.ageOf("m-p2", w[0].date).totalDays / 30.4375, w[0].value).z,
    z1 = Calc.growth.z("wfa", "F", D.ageOf("m-p2", w[w.length - 1].date).totalDays / 30.4375, w[w.length - 1].value).z;
  assert.ok(z0 > -0.5 && z1 < -1, `infant crosses percentile lines (z ${z0} -> ${z1})`);
  assert.equal(age("m-p3").totalMonths, 18); assert.ok(visitCount("m-p3") >= 12);
  assert.deepEqual([P["m-p4"].birth.gaWeeks, P["m-p4"].birth.gaDays], [32, 3]);
  assert.equal(age("m-p5").years, 7); assert.equal(visitCount("m-p5"), 4);
  const b = D.vitalSeries("m-p5", "bmi").pop(), bz = Calc.growth.z("bmi", "M", age("m-p5").totalMonths, b.value).z;
  assert.ok(bz > 2, "BMI-for-age z above +2 (" + bz + ")");
  assert.ok(D.patients.some((p) => p.age >= 13 && p.age <= 17), "a teenager");
  assert.equal(Calc.preg.fromLmp(P["n-p8"].pregnancy.lmp, D.today, 28).gaWeeks, 28); assert.equal(visitCount("n-p8"), 7);
  assert.equal(Calc.preg.fromLmp(P["n-p22"].pregnancy.lmp, D.today, 28).gaWeeks, 9); assert.ok(P["n-p22"].pregnancy.crl); assert.equal(visitCount("n-p22"), 1);
  assert.equal(Calc.preg.fromLmp(P["n-p19"].pregnancy.lmp, D.today, 28).gaWeeks, 34);
  const bp19 = D.vitalSeries("n-p19", "bp"); assert.ok(bp19[bp19.length - 1].value[0] >= 140 && bp19[0].value[0] < 120, "BP rising");
  assert.ok(D.vitalSeries("n-p19", "urineProt").some((x) => x.value === "+"), "urine protein +");
  assert.equal(age("n-p23").years, 78); assert.ok(visitCount("n-p23") >= 12);
  const cr = D.labsOf("n-p23", "creatinine"); assert.ok(cr.length >= 5 && cr[0].value > cr[cr.length - 1].value, "creatinine rising -> eGFR falling");
  assert.ok(D.vitalSeries("n-p24", "rhythm").some((x) => x.value === "irregular"), "AF patient");
  const a1c = D.labsOf("n-p10", "hba1c").map((l) => l.value); assert.equal(a1c[a1c.length - 1], 9.1); assert.equal(a1c[0], 7.2);
  assert.deepEqual(D.vitalSeries("n-p25", "pasi").map((x) => x.value), [14.2, 6.1, 2.8]);
  assert.ok(D.vitalSeries("n-p26", "iopR").length >= 5 && D.vitalSeries("n-p26", "iopL").length >= 5, "glaucoma R/L over 5 visits");
  assert.ok(D.vitalSeries("n-p27", "pain").length >= 3 && D.vitalSeries("n-p27", "rom").length >= 3, "knee pain + ROM");
  assert.equal(D.vitalSeries("n-p28", "ptaR").length, 2);
  assert.ok(D.vitals.some((v) => v.patient === "n-p13" && v.date === D.today && v.bp && v.appointment === "n-a21"), "dental BP before LA");
});

test("names, guardians, debts, queue and calendar coverage", () => {
  const parts = (s) => s.trim().split(/\s+/).length;
  assert.ok(D.patients.some((p) => parts(p.ar) >= 6 && parts(p.en) >= 6), "a 6+ part name");
  assert.ok(D.patients.some((p) => p.guardian), "a guardian case");
  assert.ok(D.patients.filter((p) => p.debt > 0).length >= 8, "8+ patients with debt");
  const today = D.appointments.filter((a) => a.date === D.today);
  assert.ok(new Set(today.map((a) => a.doctor)).size >= 8, "today's queue covers 8+ doctors");
  for (const s of ["waiting", "called", "inroom", "done", "left", "noshow", "cancelled"]) assert.ok(today.some((a) => a.status === s), "today has " + s);
  assert.ok(D.appointments.filter((a) => a.status === "cancelled").length >= 4);
  assert.ok(D.appointments.filter((a) => a.status === "noshow").length >= 4);
  for (const d of [D.addDays(D.today, -1), D.today, D.addDays(D.today, 1), D.addDays(D.today, 7)]) assert.ok(D.appointments.some((a) => a.date === d), "appointments on " + d);
  /* queue numbers are per doctor; tickets use the doctor's code */
  const q = D.queueOf("m-mona", "msh").filter((a) => a.queueNo);
  assert.deepEqual(q.map((a) => a.queueNo), q.map((_, i) => i + 1));
  assert.equal(D.ticket(q[0]), "MS-1");
});

test("specialty registry: vitals, emphasis and widgets are all defined", () => {
  const ids = ["im", "cardio", "endo", "peds", "gyn", "derma", "laser", "dent", "ophtha", "ortho", "ent", "chest", "nephro", "psych", "nutrition"];
  assert.deepEqual(Object.keys(D.specialties).sort(), ids.slice().sort());
  for (const id of ids) {
    const s = D.specialties[id];
    for (const k of ["ar", "en", "cls", "pack", "vitals", "emphasis", "widgets", "show"]) assert.ok(k in s, `${id}.${k}`);
    for (const k of s.vitals.concat(s.emphasis)) assert.ok(D.vitalDefs[k], `${id}: vital ${k} defined`);
    for (const k of s.emphasis) assert.ok(s.vitals.includes(k), `${id}: emphasis ${k} is on the form`);
    for (const p of ["home", "visit", "file"]) for (const w of s.widgets[p]) {
      assert.ok(Calc.catalog[w], `${id}: widget ${w} in TamargiCalc.catalog`);
      assert.ok(Calc.catalog[w].sources.length > 0, `${w} cites a source`);
    }
  }
  for (const d of D.doctors) for (const s of d.sp) assert.ok(D.specialties[s].show, `${d.id} specialty ${s} is showcased`);
  for (const v of D.vitals) for (const k of Object.keys(v)) {
    if (["id", "org", "patient", "appointment", "visit", "date", "at", "by", "note"].includes(k)) continue;
    assert.ok(D.vitalDefs[k], `vitals key ${k} (${v.id}) is defined`);
  }
});

test("launch pricing", () => {
  assert.equal(D.planPrice(1, "monthly"), 299);
  assert.equal(D.planPrice(3, "monthly"), 497);
  assert.equal(D.planPrice(1, "annual"), 2990);
  assert.equal(D.planPrice(2, "quarterly"), 1130);
  assert.equal(D.planPrice(4, "monthly"), null);
  assert.equal(D.launchPlan.trialDays, 30);
  assert.ok(D.plans.solo && D.plans.clinic && D.plans.poly, "older plans kept");
});

test("helpers: profile, age labels, series order", () => {
  const pr = D.doctorProfile("m-mona");
  assert.equal(pr.fees.consult, 300); assert.equal(pr.fees.freeDays, 7); assert.ok(pr.hours.length && pr.doctor.quals.length >= 2);
  assert.equal(D.ageOf("m-p2").label.ar, "٤ شهور");
  assert.equal(D.ageOf("m-p3").label.ar, "سنة و٦ شهور");
  const s = D.vitalSeries("m-p3", "weight"); for (let i = 1; i < s.length; i++) assert.ok(s[i].date >= s[i - 1].date);
  /* derma + laser doctor: the dermatology form, then the laser session fields (no duplicates) */
  assert.deepEqual(D.vitalsSetFor("n-noha"), D.specialties.derma.vitals.concat(D.specialties.laser.vitals.filter((k) => !D.specialties.derma.vitals.includes(k))));
});

test("every finished appointment has a visit row", () => {
  const byAppt = new Set(D.visits.map((v) => v.appointment));
  const missing = D.appointments.filter((a) => a.status === "done" && !byAppt.has(a.id)).map((a) => a.id);
  assert.deepEqual(missing, []);
});

test("past visits fall on a day the doctor works in that branch (Saturday-first days)", () => {
  const off = D.visits.filter((v) => {
    if (v.date >= D.today) return false;
    const shs = D.shiftsOf(v.doctor).filter((s) => s.branch === v.branch);
    if (!shs.length) return false;
    const di = D.dayIndex(v.date);
    return !shs.some((s) => s.days.includes(di));
  }).map((v) => v.id + " " + v.date);
  assert.deepEqual(off, []);
});

test("counted nouns follow Arabic number agreement", () => {
  const c = (n, w) => D.fmt.count(n, w, "ar");
  assert.equal(c(1, "visit"), "زيارة واحدة");
  assert.equal(c(2, "visit"), "زيارتين");
  assert.equal(c(3, "visit"), "٣ زيارات");
  assert.equal(c(12, "visit"), "١٢ زيارة");
  assert.equal(c(7, "day"), "٧ أيام");
  assert.equal(c(9, "year"), "٩ سنين");
  assert.equal(D.fmt.count(1, "visit", "en"), "1 visit");
  assert.equal(D.fmt.count(3, "vitals", "en"), "3 sets of vitals");
});
