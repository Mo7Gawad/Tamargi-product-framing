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
  const named = (o) => D.patients.filter((p) => p.org === o && !/-[gf]\d+$/.test(p.id)).length;   /* -f = family members added by the households */
  const per = (o) => D.patients.filter((p) => p.org === o).length;
  assert.equal(named("selim"), 15); assert.equal(named("nile"), 37); assert.equal(named("mona"), 14);
  assert.ok(per("selim") >= 80 && per("nile") >= 250 && per("mona") >= 80, "a realistic number of files per org");
  for (const p of D.patients) {
    assert.ok(p.area && p.area.ar && p.area.en, "area " + p.id);
    if (p.payer) assert.ok(p.payer.ar && p.payer.en && (p.payer.pct > 0 || p.payer.cover > 0) && D.payer(p.payer.id), "payer " + p.id);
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
    const open = D.patientInvoices(p.id).filter((i) => i.status !== "void" && i.status !== "credit").reduce((t, i) => t + i.total - (i.payerShare || 0) - i.paid, 0);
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
  const ids = ["im", "cardio", "endo", "peds", "gyn", "derma", "laser", "dent", "ophtha", "ortho", "ent", "chest", "nephro", "psych", "nutrition", "neuro", "uro", "physio", "surg", "vasc", "gp", "onco"];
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

/* ---------------- clinic operations data ---------------- */
const inv = (id) => D.invoices.find((i) => i.id === id);
const paidBy = (list) => { const m = {}; list.forEach((i) => i.payments.forEach((p) => { m[p.method] = (m[p.method] || 0) + p.amount; })); return m; };
const cashShare = (list) => { const m = paidBy(list), t = Object.values(m).reduce((a, b) => a + b, 0); return t ? (m.cash || 0) / t : 1; };

test("invoices: no unexplained 0 EGP, cash-heavy payment mix, splits and partials", () => {
  for (const i of D.invoices) if (i.status === "paid" && i.total === 0) assert.ok(i.note || i.followup, "a 0 EGP paid invoice must be a free follow-up or a waived visit with its reason: " + i.id);
  for (const o of ["selim", "nile", "mona"]) {
    assert.ok(cashShare(D.invoices.filter((i) => i.org === o && i.date === D.today)) >= 0.8, o + ": cash is at least 80% of today's money");
    assert.ok(cashShare(D.invoices.filter((i) => i.org === o)) >= 0.8, o + ": cash is at least 80% overall");
  }
  const splits = D.invoices.filter((i) => i.payments.length > 1 && i.payments.some((p) => p.method === "cash") && i.payments.some((p) => p.method === "instapay"));
  assert.ok(splits.length >= 2, "cash + InstaPay split invoices exist");
  assert.ok(D.invoices.filter((i) => i.status === "partial").length >= 3, "partial invoices exist");
  for (const i of D.invoices) {
    assert.equal(i.payments.reduce((t, p) => t + p.amount, 0), i.paid, "payments add up to paid " + i.id);
    for (const p of i.payments) if (p.method === "instapay") assert.match(p.ref, /^IPN\d{9}$/, "InstaPay reference " + i.id);
  }
});

test("dailyNo: short receipt number restarts every day per branch", () => {
  const today = D.invoices.filter((i) => i.branch === "tor" && i.date === D.today).sort((a, b) => a.time - b.time);
  assert.deepEqual(today.map((i) => D.dailyNo(i).n), today.map((_, k) => k + 1));
  const y = D.invoices.filter((i) => i.branch === "tor" && i.date === D.addDays(D.today, -1)).sort((a, b) => a.time - b.time)[0];
  if (y) assert.equal(D.dailyNo(y).n, 1);
  assert.equal(D.dailyNo(inv("inv-n-a44")).date, D.today);
});

test("doctorShare and commissionFor", () => {
  const s = D.doctorShare(inv("inv-n-a9"));
  assert.deepEqual(s.lines.map((l) => l.pct), [60, 50], "consult 60 %, test 50 %");
  /* Nadia has the university contract: 10 % off the 300 consult = 270 */
  assert.equal(s.lines[0].doctor, 162); assert.equal(s.lines[0].clinic, 108);
  assert.equal(inv("inv-n-a9").payer, "pay-n-uni"); assert.equal(inv("inv-n-a9").discount.tier, "contract");
  assert.equal(s.doctor + s.clinic, inv("inv-n-a9").total, "doctor + clinic = invoice total");
  assert.equal(D.ruleFor("n-noha", "n-lz-s").pct, 40);
  const own = D.invoices.find((i) => i.doctor === "n-hossam" && i.status === "paid");
  assert.equal(D.doctorShare(own).doctor, 0); assert.equal(D.doctorShare(own).owner, true);
  const c = D.commissionFor("n-tarek", "2026-11-01", "2026-11-30");
  const manual = D.invoices.filter((i) => i.doctor === "n-tarek" && i.status !== "void" && i.date >= "2026-11-01" && i.date <= "2026-11-30").reduce((t, i) => t + D.doctorShare(i).doctor, 0);
  assert.equal(c.doctorShare, manual);
  assert.equal(c.due, c.doctorShare - c.paidOut);
  assert.ok(c.paidOut > 0, "first week of November was handed over");
  for (const p of D.doctorPayouts) assert.match(p.no, /^HO-[A-Z]{3}-2026-\d{6}$/);
  /* a payer's share counts for the doctor only once its claim is paid */
  const pend = D.invoices.find((i) => i.payer && i.claim && D.claim(i.claim).status === "draft");
  assert.ok(D.doctorShare(pend).payerPending > 0);
});

test("followupFee: one free follow-up, then reduced, then full", () => {
  const f = D.followupFee("n-p4", "n-ahmed", D.today, "tor");
  assert.equal(f.kind, "free"); assert.equal(f.fee, 0);
  assert.equal(D.patient("n-p4").followupUntil, f.until, "the patient's window comes from followupFee");
  /* Ibrahim's last consult (early October): reduced two weeks later, full by today (the cashier bills the full consult) */
  assert.equal(D.followupFee("n-p12", "n-ahmed", D.today, "tor").kind, "full");
  const r = D.followupFee("n-p12", "n-ahmed", "2026-10-20", "tor");
  assert.equal(r.kind, "reduced"); assert.equal(r.fee, r.full * D.followupPolicy.nile.reducedPct / 100);
  assert.equal(D.followupFee("n-p23", "n-tarek", "2027-06-01").kind, "full");
});

test("payers: splitPayer, claims and the company patient", () => {
  assert.deepEqual(D.splitPayer(400, "pay-n-delta"), { payer: 320, patient: 80 });
  assert.deepEqual(D.splitPayer(400, "pay-n-eng"), { payer: 0, patient: 400 });
  assert.equal(D.patient("n-p18").payer.id, "pay-n-delta");
  assert.ok(D.appointments.find((a) => a.id === "n-a12" && a.patient === "n-p18" && a.date === D.today));
  assert.equal(D.patient("n-p6").payer.id, "pay-n-care");
  assert.equal(inv("inv-h-vs7").payer, "pay-n-delta");
  assert.ok(D.invoices.filter((i) => i.payer).length >= 3);
  for (const c of D.claims) assert.equal(c.total, c.invoices.reduce((t, id) => t + inv(id).payerShare, 0), "claim total " + c.id);
  assert.ok(D.claims.some((c) => c.status === "draft") && D.claims.some((c) => c.status === "paid") && D.claims.some((c) => c.rejected.length));
});

test("price lists: 3-argument call unchanged, urgent / home / payer lists", () => {
  assert.equal(D.price("n-im-c", "n-ahmed", "tor"), 300);
  assert.equal(D.price("n-im-c", "n-ahmed", "tor", "normal"), 300);
  assert.equal(D.price("n-im-c", "n-ahmed", "tor", "urgent"), 400);
  assert.equal(D.price("n-cd-c", "n-tarek", "tor", "home"), 800);
  assert.equal(D.price("n-cd-c", "n-tarek", "tor", "ins-care"), 320);
});

test("queue: expectedWait and queuePosition", () => {
  assert.equal(D.queuePosition("n-a32"), 0, "in the room");
  assert.equal(D.expectedWait("n-a32"), 0);
  const p1 = D.queuePosition("m-a7"), p2 = D.queuePosition("m-a8");
  assert.ok(p1 >= 1 && p2 > p1, "later ticket = later position");
  assert.ok(D.expectedWait("m-a8") > D.expectedWait("m-a7"), "waits grow down the queue");
  for (const a of D.appointments) if (a.date === D.today && (a.status === "done" || a.status === "inroom")) {
    assert.ok(a.t && a.t.arrived != null && a.t.inroom >= a.t.arrived, "timings " + a.id);
    if (a.status === "done") assert.ok(a.t.done > a.t.inroom, "done after in room " + a.id);
  }
  assert.ok(D.appointments.every((a) => a.visitType && a.session && a.priority), "every appointment has visit type, session and priority");
  assert.ok(D.waitlist.length >= 3);
  const s = D.sessionsOf("n-tarek", "tor", D.today)[0];
  assert.equal(s.session, "pm"); assert.equal(s.free, s.limit - s.booked);
});

test("vaccineStatus: Egypt compulsory schedule, given / late / due / upcoming", () => {
  assert.ok(D.vaccineSchedule.filter((v) => !v.optional).every((v) => /unicef\.org\/egypt/.test(v.source.url)));
  assert.ok(D.vaccineSchedule.filter((v) => v.optional).every((v) => /who\.int/.test(v.source.url)));
  const ids = D.vaccineSchedule.filter((v) => !v.optional && v.ageDays <= 548).map((v) => v.id);
  for (const id of ["hepb0", "bcg", "opv0", "penta1", "penta3", "ipv1", "opv4", "mmr1", "mmr2", "dtp-b"]) assert.ok(ids.includes(id), id);
  const st = (pid, d) => D.vaccineStatus(pid).find((x) => x.dose === d).status;
  assert.ok(D.vaccineStatus("m-p8").filter((x) => x.due <= D.today && x.dose !== "opv4").every((x) => x.status === "given"), "m-p8 up to date except today's dose");
  assert.equal(st("m-p8", "opv4"), "due", "Sila's 9-month dose is due today (J18 records it)");
  assert.equal(st("m-p4", "penta2"), "late");
  assert.equal(st("m-p3", "mmr2"), "due");
  assert.equal(st("m-p3", "td7"), "upcoming");
  assert.ok(D.vaccineStatus("m-p8", D.today, { optional: true }).some((x) => x.optional && x.status === "given"));
});

test("clinical extras: active meds, family, antenatal plan, lab orders, cold chain, specialties", () => {
  const saad = D.patient("n-p23");
  assert.ok(saad.activeMeds.length >= 5 && saad.activeMeds.every((m) => m.ingredient === m.ingredient.toLowerCase()));
  assert.ok(saad.activeMeds.some((m) => m.ingredient === "apixaban"));
  assert.ok(D.patient("m-p12").family.some((f) => f.patient === "m-p13"));
  assert.equal(D.patient("m-p13").contactVia, D.household(D.patient("m-p13").household).primary, "a child is reached on the parent's number");
  assert.equal(D.patient(D.patient("m-p13").contactVia).rel, "self");
  const rehab = D.patient("n-p19");
  assert.equal(Calc.preg.fromLmp(rehab.pregnancy.lmp, D.today, 28).gaWeeks, 34);
  assert.ok(rehab.pregnancy.edd && rehab.pregnancy.rh && rehab.pregnancy.scans.length >= 2);
  assert.deepEqual(D.antenatalPlan.contacts.map((c) => c.week), [12, 20, 26, 30, 34, 36, 38, 40]);
  assert.equal(D.patient("n-p8").pregnancy.rh, "-");
  for (const o of D.labOrders) for (const t of o.tests) assert.ok(D.test(t.test), o.id + " " + t.test);
  assert.ok(D.labOrdersOf("n-p23")[0].tests.some((t) => t.test === "hba1c" && t.status === "ready"));
  assert.equal(D.labRemindersOf("n-p23").find((r) => r.test === "hba1c").status, "overdue");
  assert.equal(D.coldStatus("msh").ok, false); assert.equal(D.coldStatus("msh").last.temp, 9.4);
  for (const id of ["neuro", "uro", "physio", "surg", "vasc", "gp", "onco"]) assert.ok(D.specialties[id].widgetsPlanned, id);
  assert.equal(D.doctors.length, 13, "no new doctors");
  assert.ok(D.consumptionCost("n-lz-s") > 0);
  assert.equal(D.seatsOf("nile").doctors, 10);
  assert.ok(D.can("owner", "revenue.all") && !D.can("reception", "revenue.all") && !D.can("secretary", "rx.sign"));
  assert.equal(D.canSeeRevenue("doctor", "n-tarek", "n-tarek"), true);
  assert.equal(D.canSeeRevenue("doctor", "n-noha", "n-tarek"), false);
});

test("cross-screen consistency: one place per patient today, waitlist, claims, packages, messages", async () => {
  /* a patient is never live or booked in two branches at once today, and never with two doctors at overlapping times */
  const today = D.appointments.filter((a) => a.date === D.today && a.status !== "cancelled" && a.status !== "noshow");
  const byP = {};
  today.forEach((a) => (byP[a.patient] = byP[a.patient] || []).push(a));
  for (const [pid, list] of Object.entries(byP)) {
    assert.ok(new Set(list.map((a) => a.branch)).size === 1, pid + " is in two branches today");
    const live = list.filter((a) => ["arrived", "waiting", "called", "inroom"].includes(a.status));
    assert.ok(live.length <= 1, pid + " is live in two queues");
  }
  /* an older waitlist entry is not for a patient who is already in that doctor's queue today */
  for (const w of D.waitlist) if (w.added < D.today) assert.ok(!today.some((a) => a.patient === w.patient && a.doctor === w.doctor && a.status !== "done" && a.status !== "left"), w.id);
  /* a claim only carries invoices with a payer share */
  for (const c of D.claims) for (const id of c.invoices) assert.ok(D.by("invoices", id).payerShare > 0, c.id + " " + id);
  /* an active package covers the visit booked for it today */
  const pp3 = D.patientPackages.find((p) => p.id === "pp3"), def3 = D.packageDefs.find((d) => d.id === pp3.def);
  assert.equal(D.by("appointments", "n-a36").service, def3.service);
  const pp5 = D.patientPackages.find((p) => p.id === "pp5"), def5 = D.packageDefs.find((d) => d.id === pp5.def);
  assert.equal(D.by("appointments", "n-a19").service, def5.service);
  /* follow-up windows on the services match the org policy shown on the banner */
  for (const s of D.services) if (s.kind === "followup" && s.freeWithinDays) assert.equal(s.freeWithinDays, D.followupPolicy[s.org].freeDays, s.id);
  /* patient messages are never timed after "now" */
  await import("../assets/messages-data.js");
  for (const c of globalThis.TamargiMessages.convs) {
    if (c.t != null) assert.ok(c.t <= D.now, c.id + " is in the future");
    if (c.t != null) for (const m of c.msgs) assert.ok(m[3] <= D.now, c.id + " message in the future");
  }
});

test("customer accounts: seeded, one mobile = one account per org, every patient has exactly one primary account, children without own mobile", () => {
  assert.ok(D.accounts.length > 0 && D.households.length === D.accounts.length);
  const seen = new Set(), member = new Map();
  for (const h of D.households) {
    const a = D.account(h.id);
    assert.match(h.id, /^ca-[a-z]+-01[0125]\d{8}$/);
    assert.equal(h.id, "ca-" + h.org + "-" + h.mobile);
    assert.ok(!seen.has(h.org + h.mobile), "one account per mobile: " + h.id); seen.add(h.org + h.mobile);
    assert.ok(h.members.filter((m) => m.rel === "self").length <= 1, h.id + " has at most one self");
    if (a.self) assert.equal(h.members.find((m) => m.rel === "self").patient, h.primary);
    else { assert.equal(h.primary, a.id, "a customer who is not a patient"); assert.ok(a.ar && a.en); assert.equal(D.patient(a.id).holder, true); }
    for (const m of h.members) {
      assert.ok(P[m.patient] && P[m.patient].org === h.org, m.patient);
      if (!m.primary) continue;
      assert.ok(!member.has(m.patient), m.patient + " has two primary accounts"); member.set(m.patient, h.id);
    }
  }
  for (const p of D.patients) {
    assert.equal(member.get(p.id), p.household, "household of " + p.id);
    assert.ok(D.RELS.includes(p.rel), "rel " + p.id);
    if (p.mobile) assert.ok(!(p.rel !== "self" && seen.has(p.org + p.mobile)), "a member's own mobile is not another household's number: " + p.id);
    if (p.child || D.ageOf(p).years < 12) assert.equal(p.mobile, null, "a child has no own mobile: " + p.id);
    if (!p.mobile) { assert.equal(p.noMobile, true); assert.equal(p.contactVia, D.household(p.household).primary); }
    assert.equal(p.phone, D.formatMobile(p.mobile || D.household(p.household).mobile), "phone = own or household number " + p.id);
    for (const f of p.family) assert.ok(D.familyRels[f.rel] && D.household(p.household).members.some((m) => m.patient === f.patient), "family mirror " + p.id);
  }
  // the seeded families used by the demo journeys
  const fam = (id) => D.household(D.patient(id).household);
  assert.equal(fam("s-p1").mobile, "01000000101"); assert.equal(fam("s-p1").members.length, 5); assert.equal(D.patient("s-p1").dob, "1974-03-12");
  assert.deepEqual(fam("s-p1").members.map((m) => m.rel).sort(), ["daughter", "mother", "self", "son", "spouse"]);
  // the grandmother (no mobile) has two accounts: her son's (primary) and her daughter Hala's (secondary, Hala is not a patient)
  const gm = fam("s-p1").members.find((m) => m.rel === "mother").patient;
  assert.equal(D.patient(gm).mobile, null);
  assert.deepEqual(D.accountsOfPatient(gm).map((x) => [x.account.id, x.primary]), [["ca-selim-01000000101", true], ["ca-selim-01000000102", false]]);
  assert.equal(D.account("ca-selim-01000000102").self, null);
  assert.equal(fam("s-p5").mobile, "01000000105"); assert.equal(D.patient(fam("s-p5").primary).en, "Ahmed Abdelfattah Zaki"); assert.equal(D.patient("s-p5").rel, "daughter");
  assert.equal(fam("n-p18").members.length, 4);
  assert.ok(fam("n-p19").members.some((m) => m.rel === "spouse"));
  assert.equal(D.patient("n-p23").rel, "father"); assert.notEqual(fam("n-p23").primary, "n-p23");
  assert.equal(fam("m-p12").id, fam("m-p13").id, "twins under one parent");
  assert.ok(D.patients.filter((p) => p.org === "mona" && p.child).every((p) => D.patient(D.household(p.household).primary).child !== true), "every mona child has a parent customer");
  // invoices belong to an account and name the patient per line
  for (const i of D.invoices.slice(0, 200)) { assert.equal(i.account, D.patient(i.patient).account, "invoice owner " + i.id); for (const l of i.lines) assert.equal(l.patient, i.patient); }
  // existing ids, file numbers and clinical data are kept
  assert.equal(D.patient("n-p23").fileNo, "3123"); assert.equal(D.patient("n-p23").chronic.length, 4);
  for (const p of D.patients) assert.ok(["seed"].includes(p.source) && p.provisional === false && p.dobApprox === false, "seed fields " + p.id);
});

test("the two weeks ahead: every g- booking fits a shift, no two bookings overlap the same doctor, about half the slots are taken", () => {
  for (const a of D.appointments.filter((x) => /^g-/.test(x.id) && x.date > D.today)) {
    const sh = D.shiftsOn(a.doctor, a.date, [a.branch]);
    assert.ok(sh.some((s) => a.from >= s.from - 1e-6 && a.from + a.dur / 60 <= s.to + 1e-6), `${a.id} fits inside a shift`);
    assert.ok(!D.leaveAt(a.doctor, a.date, a.from), `${a.id} is not in a leave`);
  }
  const live = D.appointments.filter((a) => a.date > D.today && a.status !== "cancelled" && a.status !== "noshow");
  const by = {};
  for (const a of live) (by[a.doctor + "|" + a.date] = by[a.doctor + "|" + a.date] || []).push(a);
  for (const k in by) {
    const l = by[k].sort((x, y) => x.from - y.from);
    for (let i = 1; i < l.length; i++) assert.ok(l[i].from >= l[i - 1].from + l[i - 1].dur / 60 - 1e-6, `${l[i - 1].id} and ${l[i].id} overlap`);
  }
  let total = 0, taken = 0;
  for (let n = 1; n <= 14; n++) {
    const date = D.addDays(D.today, n);
    for (const d of D.doctors) {
      const slot = D.slotMinOf(d.id), lv = D.leaveAt(d.id, date);
      if (lv && !lv.hours) continue;
      for (const sh of D.shiftsOn(d.id, date)) {
        if (sh.id === "sh11") continue;
        for (let m = sh.from * 60; m + slot <= sh.to * 60; m += slot) {
          total++;
          if ((by[d.id + "|" + date] || []).some((b) => b.from < m / 60 + slot / 60 - 1e-6 && b.from + b.dur / 60 > m / 60 + 1e-6)) taken++;
        }
      }
    }
  }
  assert.ok(taken / total >= 0.35 && taken / total <= 0.65, "fill " + (taken / total).toFixed(2));
  assert.equal(D.demoLoad("s-ahmed", D.addDays(D.today, 3), 11), 0, "no synthetic load");
  // open bookings: at most 2 per patient in the seed, so every seeded patient can still book
  const open = {};
  for (const a of D.appointments) if (a.date >= D.today && (a.status === "booked" || a.status === "confirmed")) open[a.patient] = (open[a.patient] || 0) + 1;
  assert.ok(Object.values(open).every((n) => n <= 2));
  assert.equal(D.slotMinOf("m-mona"), 15); assert.equal(D.slotMinOf("n-hossam"), 30); assert.equal(D.slotMinOf("s-ahmed"), 20);
});
