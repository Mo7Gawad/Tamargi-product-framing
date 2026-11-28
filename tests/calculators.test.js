// Clinical calculators (assets/calculators.js): worked examples from the cited sources, contract and demo-data coverage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/clinical/growth-lms.js");
await import("../assets/calculators.js");
const C = globalThis.TamargiCalc;
const D = globalThis.TamargiData;
const G = globalThis.TamargiGrowth;

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " expected " + b + " ± " + tol + ", got " + a);
const run = (id, inputs, opts) => { const r = C.run(id, inputs, opts); return r; };
const okRun = (id, inputs, opts) => { const r = run(id, inputs, opts); assert.equal(r.ok, true, id + " failed: missing " + JSON.stringify(r.missing) + " " + (r.error || "")); return r; };
const sd = (row, k) => row[2] * Math.pow(1 + row[1] * row[3] * k, 1 / row[1]);

/* ---------- contract ---------- */
test("module is the real engine with the agreed API", () => {
  assert.equal(C.stub, false);
  for (const k of ["catalog", "run", "prefill", "growth", "ageParts", "vitalRange", "preg", "AID"]) assert.ok(C[k], k);
  for (const k of ["z", "curve", "indicatorFor"]) assert.equal(typeof C.growth[k], "function", k);
  assert.equal(typeof C.preg.fromLmp, "function");
  assert.deepEqual(C.AID, { ar: "أداة مساعدة للقرار، والقرار للدكتور", en: "Decision aid, the doctor decides" });
});

test("every widget id used by D.specialties exists in the catalog", () => {
  const ids = new Set();
  for (const s of Object.values(D.specialties)) for (const p of ["home", "visit", "file"]) (s.widgets[p] || []).forEach((w) => ids.add(w));
  for (const id of ids) assert.ok(C.catalog[id], "missing catalog id " + id);
  for (const x of ["dlqi", "odi", "epworth", "kfre4", "frax", "cat"]) assert.equal(C.catalog[x], undefined, x + " must not ship");
});

test("catalog entries are complete: names, inputs, output, sources", () => {
  const types = new Set(["number", "select", "bool", "date"]);
  for (const [id, c] of Object.entries(C.catalog)) {
    assert.ok(c.ar && c.en, id + " names");
    assert.ok(/[؀-ۿ]/.test(c.ar), id + " Arabic name");
    assert.ok(Array.isArray(c.sp) && c.sp.length, id + " sp");
    assert.ok(Array.isArray(c.inputs) && c.inputs.length, id + " inputs");
    const keys = new Set();
    for (const i of c.inputs) {
      assert.ok(i.key && i.ar && i.en && types.has(i.type), id + "." + i.key + " input shape");
      assert.ok(!keys.has(i.key), id + " duplicate input " + i.key); keys.add(i.key);
      if (i.type === "select") assert.ok(i.options.length >= 2 && i.options.every((o) => o.ar && o.en && o.v !== undefined), id + "." + i.key + " options");
    }
    assert.ok(c.output && typeof c.output.ar === "string" && typeof c.output.en === "string", id + " output");
    assert.ok(c.sources.length >= 1, id + " sources");
    for (const s of c.sources) assert.ok(s.short && /^https?:\/\//.test(s.url), id + " source " + JSON.stringify(s));
    assert.ok(c.chart === null || c.chart === "growth" || c.chart === "series", id + " chart");
  }
  assert.ok(Object.keys(C.catalog).length >= 60);
});

test("run() never throws and reports missing / invalid inputs", () => {
  let r = run("bmi_bsa", { weight: 70 });
  assert.equal(r.ok, false); assert.deepEqual(r.missing, ["height"]); assert.equal(r.band, null);
  r = run("bmi_bsa", { weight: "abc", height: 170 });
  assert.equal(r.ok, false); assert.deepEqual(r.missing, ["weight"]);
  r = run("bmi_bsa", { weight: 70, height: 9000 });
  assert.deepEqual(r.missing, ["height"]);
  r = run("nope", {});
  assert.equal(r.ok, false); assert.equal(r.error, "unknown");
  r = run("bp_category", { sbp: 120, dbp: 80, guideline: "x" });
  assert.deepEqual(r.missing, ["guideline"]);
  for (const id of Object.keys(C.catalog)) {
    for (const bad of [undefined, null, {}, { weight: -5, sex: "Q", lmp: "2026-99-99" }]) {
      const out = C.run(id, bad);
      assert.equal(typeof out.ok, "boolean", id);
      assert.ok(Array.isArray(out.missing) && Array.isArray(out.details), id);
      assert.equal(out.error, undefined, id + " threw: " + out.error);
    }
  }
});

test("Arabic-Indic digits are accepted as numbers", () => {
  assert.equal(okRun("fluids_hs", { weight: "٢٥" }).value, 65);
});

/* ---------- WHO growth ---------- */
test("WHO LMS: boys 12 m weight 9.6479 kg is the median", () => {
  const g = C.growth.z("wfa", "M", 12, 9.6479);
  assert.equal(g.z, 0); assert.equal(g.pct, 50); assert.equal(g.restricted, false);
});

test("WHO LMS: SD-2 recomputed from L, M, S gives z = -2 (table value 7.7 kg)", () => {
  const row = G.tables.wfa.boys[0].rows[12];
  const sd2 = sd(row, -2);
  near(sd2, 7.74, 0.01, "SD-2");
  near(C.growth.z("wfa", "M", 12, sd2).zExact, -2, 1e-9);
  near(C.growth.z("wfa", "M", 12, 7.7).z, -2, 0.06, "table SD-2");
  near(C.growth.z("wfa", "M", 12, sd2).pct, 2.3, 0.05, "percentile of -2 SD");
});

test("WHO 2007: girls 120 m height 138.6363 cm is the median", () => {
  const g = C.growth.z("lhfa", "F", 120, 138.6363);
  assert.equal(g.z, 0); assert.equal(g.pct, 50);
});

test("WHO restricted z above +3 for weight-for-age; not applied to length", () => {
  const row = G.tables.wfa.boys[0].rows[12];
  const s3 = sd(row, 3), s2 = sd(row, 2), y = s3 + 0.5 * (s3 - s2);
  const g = C.growth.z("wfa", "M", 12, y);
  assert.equal(g.restricted, true);
  near(g.zExact, 3.5, 1e-9);
  const raw = (Math.pow(y / row[2], row[1]) - 1) / (row[1] * row[3]);
  assert.ok(Math.abs(raw - 3.5) > 0.01, "restricted value differs from the raw LMS z");
  const low = sd(row, -3) - 0.5 * (sd(row, -2) - sd(row, -3));
  near(C.growth.z("wfa", "M", 12, low).zExact, -3.5, 1e-9);
  const l = C.growth.z("lhfa", "M", 12, 95);
  assert.equal(l.restricted, false); assert.ok(l.z > 3);
});

test("24 months: length row vs height row", () => {
  assert.equal(C.growth.z("lhfa", "M", 24, 87.8161, { measure: "length" }).z, 0);
  assert.equal(C.growth.z("lhfa", "M", 24, 87.1161, { measure: "height" }).z, 0);
  assert.equal(C.growth.z("lhfa", "M", 24, 87.1161).z, 0, "default at 24 m is standing height");
  assert.ok(C.growth.z("lhfa", "M", 24, 87.1161, { measure: "length" }).z < 0);
});

test("linear interpolation between monthly rows and across the 60/61 m gap", () => {
  const a = G.tables.wfa.boys[0].rows[12], b = G.tables.wfa.boys[0].rows[13];
  const g = C.growth.z("wfa", "M", 12.5, (a[2] + b[2]) / 2);
  near(g.row[2], (a[2] + b[2]) / 2, 1e-9); assert.equal(g.z, 0);
  assert.ok(C.growth.z("wfa", "M", 60.5, 19));
  assert.equal(C.growth.z("wfa", "M", 130, 30), null, "no weight-for-age after 10 y");
});

test("growth.curve returns the requested SD line", () => {
  const c = C.growth.curve("wfa", "M", 0, 0, 24);
  assert.equal(c.length, 25); assert.deepEqual(c[12], [12, 9.6479]);
  const both = C.growth.curve("lhfa", "M", 0, 20, 30);
  assert.equal(both.filter((p) => p[0] === 24).length, 2, "both 24 m rows when no measure is given");
  assert.equal(C.growth.curve("lhfa", "M", 0, 20, 30, "height").filter((p) => p[0] === 24).length, 1);
  assert.deepEqual(C.growth.indicatorFor(6), ["wfa", "lhfa", "wfl", "hcfa", "bmi"]);
});

test("growth_who: per-indicator bands, BMI-for-age 5-19 y, corrected age for the preterm baby", () => {
  const r = okRun("growth_who", { sex: "M", dob: "2025-11-14", date: "2026-11-14", weight: 9.6479, height: 75.7, hc: 46.1 });
  for (const k of ["wfa", "lhfa", "wfl", "bmi", "hcfa"]) assert.ok(r.indicators[k], k);
  assert.equal(r.indicators.wfh, undefined);
  near(r.indicators.wfa.z, 0, 0.05);
  assert.equal(r.band.level, "ok");
  const ctx = (id) => ({ patient: D.patients.find((p) => p.id === id), vitals: D.vitals.filter((v) => v.patient === id), labs: [], date: D.today });
  const m5 = C.run("growth_who", C.prefill("growth_who", ctx("m-p5")).inputs, { date: D.today });
  assert.equal(m5.ok, true); near(m5.indicators.bmi.z, 2.4, 0.15); assert.equal(m5.indicators.bmi.band.en, "Obesity");
  const m4 = C.run("growth_who", C.prefill("growth_who", ctx("m-p4")).inputs, { date: D.today });
  assert.equal(m4.ok, true); assert.equal(m4.corrected, true);
  assert.equal(run("growth_who", { sex: "M", dob: "2026-01-01" }).ok, false);
  const under = okRun("growth_who", { sex: "F", dob: "2025-11-14", date: "2026-11-14", weight: 6.0 });
  assert.equal(under.indicators.wfa.band.level, "critical");
});

test("growth_alert: NICE NG75 centile-space fall", () => {
  const base = { sex: "M", dob: "2026-01-14", date: "2026-11-14", baseDate: "2026-01-14", baseWeight: 3.3464 };
  const row = G.tables.wfa.boys[0].rows[10];
  const steady = okRun("growth_alert", { ...base, weight: row[2] });
  assert.equal(steady.band.level, "ok");
  const fall = okRun("growth_alert", { ...base, weight: sd(row, -1.5) });
  assert.equal(fall.band.level, "high"); near(fall.fall, 1.5 / 0.67, 0.05);
});

test("corrected age: baby born at 32+3 weeks", () => {
  const r = okRun("corrected_age", { dob: "2026-05-02", gaWeeks: 32, gaDays: 3, date: "2026-11-14" });
  assert.equal(r.chronoDays, 196);
  assert.equal(r.correctedDays, 196 - (280 - (32 * 7 + 3)));
  assert.equal(r.correctedDays, 143);
  assert.ok(r.details.some((d) => d.value === "60+3 w"), "PMA 60+3");
  assert.equal(okRun("corrected_age", { dob: "2026-05-02", gaWeeks: 39, date: "2026-11-14" }).band.level, "ok");
  assert.match(okRun("corrected_age", { dob: "2023-01-01", gaWeeks: 30, date: "2026-11-14" }).text.en, /chronological/);
});

test("mid-parental height (Tanner)", () => {
  const g = okRun("midparental_height", { sex: "F", fatherHeight: 175, motherHeight: 161 });
  assert.equal(g.value, 161.5); assert.equal(g.lo, 153); assert.equal(g.hi, 170);
  assert.equal(okRun("midparental_height", { sex: "M", fatherHeight: 180, motherHeight: 165 }).value, 179);
});

test("Holliday-Segar: 25 kg -> 65 mL/h, 1600 mL/day", () => {
  const r = okRun("fluids_hs", { weight: 25 });
  assert.equal(r.value, 65); assert.match(r.text.en, /1600 mL\/day/);
  assert.equal(okRun("fluids_hs", { weight: 8 }).value, 32);
});

test("dose by weight: arithmetic, caps, volume", () => {
  const r = okRun("dose_weight", { weight: 12, mgPerKg: 15, dosesPerDay: 4, conc: 120 });
  assert.equal(r.value, 180); assert.ok(r.details.some((d) => d.value === "7.5 mL"));
  assert.equal(okRun("dose_weight", { weight: 50, mgPerKg: 15, maxDose: 500 }).value, 500);
  assert.equal(okRun("dose_weight", { weight: 50, mgPerKg: 20, dosesPerDay: 4, maxDaily: 2000 }).value, 500);
  assert.deepEqual(run("dose_weight", { weight: 12 }).missing, ["mgPerKg"]);
});

test("WHO dehydration plans A / B / C", () => {
  assert.equal(okRun("dehydration_who", { condition: "well", eyes: "normal", thirst: "normal", pinch: "quick" }).plan, "A");
  const b = okRun("dehydration_who", { condition: "restless", eyes: "sunken", thirst: "eager", pinch: "quick", weight: 10 });
  assert.equal(b.plan, "B"); assert.match(b.text.en, /750 mL/);
  assert.equal(okRun("dehydration_who", { condition: "lethargic", eyes: "sunken", thirst: "poor", pinch: "veryslow", weight: 10 }).band.level, "critical");
});

/* ---------- OB/GYN ---------- */
test("Naegele: LMP 2026-01-01 -> EDD 2026-10-08; cycle 35 -> +7 days", () => {
  assert.equal(C.preg.fromLmp("2026-01-01", "2026-04-01").edd, "2026-10-08");
  assert.equal(C.preg.fromLmp("2026-01-01", "2026-04-01", 35).edd, "2026-10-15");
  const g = C.preg.fromLmp("2026-01-01", "2026-03-05");
  assert.equal(g.gaWeeks, 9); assert.equal(g.gaDays, 0); assert.equal(g.trimester, 1);
  assert.equal(okRun("preg_dating", { lmp: "2026-01-01", date: "2026-04-01" }).value, "2026-10-08");
  assert.equal(okRun("preg_dating", { lmp: "2026-01-01", cycle: 35, date: "2026-04-01" }).value, "2026-10-15");
});

test("CRL dating (Robinson-Fleming) and ACOG CO 700 redating", () => {
  near(C.preg.crlGaDays(24), 8.052 * Math.sqrt(24) + 23.73, 1e-12);
  const keep = okRun("preg_dating", { lmp: "2026-01-01", scanDate: "2026-03-05", crl: 22, date: "2026-03-05" });
  assert.equal(keep.method, "lmp");
  const redate = okRun("preg_dating", { lmp: "2026-01-01", scanDate: "2026-03-05", crl: 40, date: "2026-03-05" });
  assert.equal(redate.method, "redated"); assert.equal(redate.band.level, "watch");
  assert.equal(C.preg.redateLimit(62), 5); assert.equal(C.preg.redateLimit(63), 7); assert.equal(C.preg.redateLimit(200), 21);
  assert.equal(okRun("preg_dating", { crl: 24, scanDate: "2026-11-14", date: "2026-11-14" }).method, "us");
  assert.deepEqual(run("preg_dating", { date: "2026-11-14" }).missing, ["lmp"]);
});

test("IOM 2009: normal pre-pregnancy BMI -> total gain 11.5-16 kg", () => {
  const r = okRun("preg_weight_gain_iom", { prePregWeight: 62, height: 160, weight: 70, lmp: "2026-05-02", date: "2026-11-14" });
  assert.deepEqual(r.total, [11.5, 16]); assert.deepEqual(r.rate, [0.35, 0.5]);
  assert.deepEqual(r.expected, [5.8, 9.5]); assert.equal(r.band.level, "ok");
  assert.deepEqual(okRun("preg_weight_gain_iom", { prePregWeight: 50, height: 170, weight: 55, lmp: "2026-05-02", date: "2026-11-14" }).total, [12.5, 18]);
  assert.deepEqual(okRun("preg_weight_gain_iom", { prePregWeight: 95, height: 160, weight: 100, lmp: "2026-05-02", date: "2026-11-14", twins: true }).total, [11, 19]);
});

test("OGTT WHO 2013 thresholds at the edges", () => {
  assert.equal(okRun("ogtt_who2013", { fasting: 91, h1: 179, h2: 152 }).band.level, "ok");
  assert.equal(okRun("ogtt_who2013", { fasting: 92 }).band.level, "high");
  assert.equal(okRun("ogtt_who2013", { h1: 180 }).band.level, "high");
  assert.equal(okRun("ogtt_who2013", { h2: 153 }).band.level, "high");
  assert.equal(okRun("ogtt_who2013", { fasting: 126 }).band.level, "critical");
  assert.equal(okRun("ogtt_who2013", { h2: 200 }).band.level, "critical");
  assert.deepEqual(run("ogtt_who2013", {}).missing, ["fasting", "h1", "h2"]);
});

test("Bishop score sum and favourable cut-off", () => {
  const fav = okRun("bishop", { dilation: 2, effacement: 2, station: 2, consistency: 1, position: 1 });
  assert.equal(fav.value, 8); assert.equal(fav.band.level, "ok");
  assert.equal(okRun("bishop", { dilation: 3, effacement: 3, station: 3, consistency: 2, position: 2 }).value, 13);
  assert.equal(okRun("bishop", { dilation: 0, effacement: 1, station: 1, consistency: 0, position: 0 }).band.level, "watch");
});

test("SFH vs GA, antenatal BP flags (ACOG PB 222)", () => {
  assert.equal(okRun("sfh_ga", { sfh: 28, lmp: "2026-05-02", date: "2026-11-14" }).band.level, "ok");
  assert.equal(okRun("sfh_ga", { sfh: 24, lmp: "2026-05-02", date: "2026-11-14" }).band.level, "high");
  assert.equal(okRun("preg_bp_flag", { sbp: 146, dbp: 94, urineProt: "+", lmp: "2026-03-28", date: "2026-11-14" }).band.level, "high");
  assert.equal(okRun("preg_bp_flag", { sbp: 142, dbp: 92, urineProt: "++", lmp: "2026-03-28", date: "2026-11-14" }).band.level, "critical");
  assert.equal(okRun("preg_bp_flag", { sbp: 160, dbp: 100 }).band.level, "critical");
  assert.equal(okRun("preg_bp_flag", { sbp: 120, dbp: 78 }).band.level, "ok");
});

test("ovulation window and PCOS 2-of-3", () => {
  const o = okRun("ovulation", { lmp: "2026-11-01", cycle: 28, date: "2026-11-05" });
  assert.equal(o.ovulation, "2026-11-15"); assert.equal(o.fertileFrom, "2026-11-10");
  assert.equal(okRun("ovulation", { lmp: "2026-11-01", cycle: 40, date: "2026-11-05" }).band.level, "watch");
  assert.equal(okRun("pcos_checklist", { irregular: true, hyperandrogenism: true }).value, 2);
  assert.equal(okRun("pcos_checklist", { cycle: 45, pcom: true }).band.level, "high");
  assert.equal(okRun("pcos_checklist", { pcom: true, menarcheYears: 3, irregular: true }).value, 1, "no ultrasound within 8 years of menarche");
});

/* ---------- adult ---------- */
test("eGFR CKD-EPI 2021: creatinine 1.0, 50 y, male -> 92", () => {
  assert.equal(okRun("egfr_ckdepi2021", { scr: 1.0, age: 50, sex: "M" }).value, 92);
  assert.equal(okRun("egfr_ckdepi2021", { scr: 2.1, age: 78, sex: "M" }).band.level, "high");
  assert.equal(okRun("egfr_ckdepi2021", { scr: 3.5, age: 78, sex: "M" }).band.level, "critical");
});

test("Pooled Cohort Equations reference case (Goff 2013)", () => {
  const b = { age: 55, tc: 213, hdl: 50, sbp: 120 };
  near(okRun("ascvd_pce", { ...b, sex: "F" }).value, 2.1, 0.05, "white female");
  near(okRun("ascvd_pce", { ...b, sex: "F" }, { race: "aa" }).value, 3.0, 0.05, "AA female");
  const wm = okRun("ascvd_pce", { ...b, sex: "M" }).value; assert.ok(wm >= 5.3 && wm <= 5.4, "white male " + wm);
  near(okRun("ascvd_pce", { ...b, sex: "M" }, { race: "aa" }).value, 6.1, 0.05, "AA male");
  assert.deepEqual(run("ascvd_pce", { ...b, age: 35, sex: "M" }).missing, ["age"]);
});

test("BP category: ESH 2023 default, ACC/AHA 2017 on request", () => {
  assert.equal(okRun("bp_category", { sbp: 135, dbp: 82 }).band.en, "High-normal");
  assert.equal(okRun("bp_category", { sbp: 135, dbp: 82 }, { guideline: "acc" }).band.en, "Stage 1 hypertension");
  assert.equal(okRun("bp_category", { sbp: 150, dbp: 80 }).band.en, "Grade 1 hypertension (isolated systolic)");
  assert.equal(okRun("bp_category", { sbp: 185, dbp: 100 }).band.level, "critical");
  assert.equal(okRun("bp_category", { sbp: 118, dbp: 76 }).band.en, "Optimal");
});

test("HbA1c 7% -> eAG 154 mg/dL; Friedewald LDL", () => {
  assert.equal(okRun("hba1c_eag", { hba1c: 7 }).value, 154);
  assert.equal(okRun("ldl_friedewald", { tc: 200, hdl: 50, tg: 150 }).value, 120);
  const bad = run("ldl_friedewald", { tc: 300, hdl: 40, tg: 450 });
  assert.equal(bad.ok, false); assert.deepEqual(bad.missing, ["tg"]); assert.match(bad.text.en, /direct LDL/);
});

test("QTc Bazett: QT 400 ms at HR 75 -> 447 ms; Fridericia when HR > 90", () => {
  const q = okRun("qtc", { qt: 400, hr: 75 });
  assert.equal(q.value, 447); assert.equal(q.bazett, 447); assert.equal(q.fridericia, 431);
  assert.equal(okRun("qtc", { qt: 360, hr: 100 }).value, okRun("qtc", { qt: 360, hr: 100 }).fridericia);
  assert.equal(okRun("qtc", { qt: 420, hr: 75, sex: "F" }).band.level, "high");
});

test("CHA2DS2-VA and HAS-BLED sums", () => {
  const c = okRun("cha2ds2_va", { htn: true, age: 76, dm: true, sex: "F" });
  assert.equal(c.value, 4); assert.equal(c.details[0].value, "5"); assert.equal(c.band.level, "high");
  assert.equal(okRun("cha2ds2_va", { age: 66 }).value, 1);
  assert.equal(okRun("cha2ds2_va", { age: 50, stroke: true, chf: true, vasc: true }).value, 4);
  const h = okRun("has_bled", { h: true, elderly: true, drugs: true });
  assert.equal(h.value, 3); assert.equal(h.band.level, "high");
  assert.equal(okRun("has_bled", { renal: true }).band.level, "ok");
});

test("FIB-4, Cockcroft-Gault, corrected calcium", () => {
  const f = okRun("fib4", { age: 50, ast: 40, alt: 36, plt: 200 });
  assert.equal(f.value, 1.67); assert.equal(f.band.level, "watch");
  assert.equal(okRun("fib4", { age: 70, ast: 30, alt: 36, plt: 250 }).band.level, "ok", "age > 65 uses 2.0");
  assert.equal(okRun("cockcroft_gault", { age: 60, weight: 72, scr: 1, sex: "M" }).value, 80);
  assert.equal(okRun("cockcroft_gault", { age: 60, weight: 72, scr: 1, sex: "F" }).value, 68);
  assert.equal(okRun("corrected_ca", { ca: 8.0, albumin: 3.0 }).value, 8.8);
});

test("KDIGO heat map cells", () => {
  assert.equal(okRun("kdigo_heatmap", { egfr: 95, uacr: 10 }).color, "green");
  assert.equal(okRun("kdigo_heatmap", { egfr: 50, uacr: 100 }).color, "orange");
  assert.equal(okRun("kdigo_heatmap", { egfr: 35, uacr: 100 }).value, "G3b A2");
  assert.equal(okRun("kdigo_heatmap", { egfr: 35, uacr: 100 }).band.level, "critical");
});

test("PHQ-9 bands and the item-9 safety flag; GAD-7", () => {
  const lv = (t) => okRun("phq9", { total: t }).band.level;
  assert.equal(lv(4), "ok"); assert.equal(lv(5), "watch"); assert.equal(lv(10), "high"); assert.equal(lv(15), "high"); assert.equal(lv(20), "critical");
  const items = { q1: 1, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0, q7: 0, q8: 0, q9: 1 };
  const f = okRun("phq9", items);
  assert.equal(f.value, 2); assert.equal(f.item9Flag, true); assert.equal(f.band.level, "critical");
  assert.equal(okRun("phq9", { ...items, q9: 0 }).band.level, "ok");
  assert.equal(okRun("gad7", { total: 12 }).band.level, "high");
});

test("Snellen -> logMAR and WHO vision categories", () => {
  near(okRun("va_logmar", { denR: 12 }).value, 0.3, 1e-9);
  assert.equal(okRun("va_logmar", { denR: 12 }).band.level, "ok", "6/12 is no impairment");
  assert.equal(okRun("va_logmar", { base: 20, denR: 40 }).value, 0.3);
  assert.equal(okRun("va_logmar", { denR: 18 }).band.level, "watch");
  assert.equal(okRun("va_logmar", { denR: 60, denL: 120 }).band.level, "high");
  assert.equal(okRun("va_logmar", { denR: 6, denL: 60 }).value, 0, "better eye");
});

test("WHO 2021 hearing grades by the better ear", () => {
  const g = (db) => okRun("hearing_who", { ptaR: db }).band.en;
  assert.equal(g(19), "Normal hearing"); assert.equal(g(20), "Mild hearing loss"); assert.equal(g(35), "Moderate hearing loss");
  assert.equal(g(50), "Moderately severe hearing loss"); assert.equal(g(65), "Severe hearing loss"); assert.equal(g(80), "Profound hearing loss");
  assert.equal(g(95), "Complete or total hearing loss");
  const a = okRun("hearing_who", { ptaR: 15, ptaL: 45 });
  assert.equal(a.value, 15); assert.equal(a.band.level, "watch", "asymmetry flag");
});

test("McIsaac age adjustment", () => {
  const base = { temp: 38.5, noCough: true, nodes: true, exudate: true };
  assert.equal(okRun("mcisaac", { ...base, age: 10 }).value, 5);
  assert.equal(okRun("mcisaac", { ...base, age: 30 }).value, 4);
  assert.equal(okRun("mcisaac", { ...base, age: 50 }).value, 3);
  assert.equal(okRun("mcisaac", { temp: 37, age: 50 }).band.level, "ok");
});

test("other adult scores: BMI/BSA, WHtR, FINDRISC, STOP-Bang, CRB-65, Wells, Ottawa, Beighton, peak flow, pack-years", () => {
  const b = okRun("bmi_bsa", { weight: 80, height: 180 });
  assert.equal(b.value, 24.7); assert.equal(b.bsa, 2); assert.equal(b.band.level, "ok");
  assert.equal(okRun("whtr", { waist: 90, height: 170 }).value, 0.53);
  assert.equal(okRun("findrisc", { age: 56, bmi: 31, waist: 100, sex: "M", inactive: true, family: "first" }).value, 3 + 3 + 3 + 2 + 5);
  assert.equal(okRun("stop_bang", { snore: true, observed: true, bmi: 30, age: 40, neck: 38, sex: "M" }).band.level, "high");
  assert.equal(okRun("crb65", { rr: 32, sbp: 85, dbp: 50, age: 70 }).value, 3);
  assert.equal(okRun("wells_dvt", { cancer: true, tender: true, altDx: true }).value, 0);
  assert.equal(okRun("ottawa_ankle", { malleolarPain: true, lateral: true }).ankle, true);
  assert.equal(okRun("ottawa_knee", { age: 30 }).band.level, "ok");
  assert.equal(okRun("ottawa_knee", { age: 60 }).band.level, "high");
  assert.equal(okRun("beighton", { pinkyR: true, pinkyL: true, thumbR: true, thumbL: true, age: 55 }).band.level, "watch");
  assert.equal(okRun("peak_flow_zone", { pef: 300, best: 500 }).band.level, "high");
  assert.equal(okRun("pack_years", { cigDay: 20, years: 25 }).value, 25);
  assert.equal(okRun("la_max_dose", { weight: 20, agent: "lidocaine" }).value, 88);
  assert.equal(okRun("la_max_dose", { weight: 90, agent: "prilocaine" }).value, 400);
  assert.equal(okRun("spherical_eq", { sph: -2, cyl: -1 }).value, -2.5);
  assert.equal(okRun("ibw_abw", { height: 175, weight: 70, sex: "M" }).value, 70.5);
  assert.equal(okRun("mifflin_tdee", { weight: 70, height: 175, age: 30, sex: "M" }).ree, 1649);
  assert.equal(okRun("metsyn_idf", { sex: "M", waist: 100, tg: 180, hdl: 35 }).met, true);
  assert.equal(okRun("perio_stage", { cal: 6, boneLossPct: 50, age: 60, teethLost: 0 }).value, "Stage III Grade B");
  assert.equal(okRun("perio_stage", { cal: 6, boneLossPct: 50, age: 40 }).value, "Stage III Grade C");
  assert.equal(okRun("gingival_index", { t16: 1, t12: 2 }).value, 1.5);
  assert.equal(okRun("dmft", { d: 2, m: 1, f: 3 }).value, 6);
});

/* ---------- helpers ---------- */
test("ageParts and age-based vital ranges", () => {
  assert.deepEqual(C.ageParts("2026-05-02", "2026-11-14"), { years: 0, months: 6, days: 12, totalMonths: 6, totalDays: 196 });
  const nb = C.vitalRange("pulse", { ageMonths: 0.7 });
  assert.ok(nb.lo <= 146 && 146 <= nb.hi, "newborn pulse 146 is in range");
  assert.deepEqual([C.vitalRange("pulse", {}).lo, C.vitalRange("pulse", {}).hi], [60, 100]);
  assert.equal(C.vitalRange("bp", { pregnant: true }).hi, 139);
  assert.equal(C.vitalRange("bp", { pregnant: true }).dia.hi, 89);
  assert.equal(C.vitalRange("bp", { ageMonths: 14 * 12 }).hi, 119);
  assert.equal(C.vitalRange("bp", { ageMonths: 6 }), null);
  assert.ok(C.vitalRange("bp", { ageMonths: 60, sex: "F" }).hi < 110);
  assert.deepEqual([C.vitalRange("sfh", { gaWeeks: 30 }).lo, C.vitalRange("sfh", { gaWeeks: 30 }).hi], [28, 32]);
  assert.equal(C.vitalRange("waist", { sex: "F" }).hi, 79);
  assert.ok(C.vitalRange("rr", { ageMonths: 1 }).hi > 40);
});

test("prefill picks the latest non-null vitals and labs, with source labels", () => {
  const ctx = {
    patient: { sex: "M", dob: "1976-01-10" },
    vitals: [
      { date: "2026-11-14", pulse: 80 },
      { date: "2026-10-01", weight: 81, bp: [150, 95], height: 175 },
      { date: "2026-06-01", weight: 86, bp: [160, 100], peakFlow: 410 },
      { date: "2026-01-01", weight: 90, peakFlow: 380 }
    ],
    labs: [
      { test: "creatinine", value: 1.1, date: "2026-03-01" },
      { test: "creatinine", value: 1.4, date: "2026-09-01" },
      { test: "creatinine", value: null, date: "2026-11-01" }
    ],
    date: "2026-11-14"
  };
  const b = C.prefill("bmi_bsa", ctx);
  assert.equal(b.inputs.weight, 81); assert.equal(b.from.weight.date, "2026-10-01"); assert.match(b.from.weight.ar, /من قياس/);
  const e = C.prefill("egfr_ckdepi2021", ctx);
  assert.equal(e.inputs.scr, 1.4); assert.equal(e.from.scr.date, "2026-09-01"); assert.equal(e.inputs.age, 50); assert.equal(e.inputs.sex, "M");
  assert.equal(C.prefill("bp_category", ctx).inputs.sbp, 150);
  const w = C.prefill("weight_change", ctx);
  assert.equal(w.inputs.baseline, 90); assert.equal(w.inputs.current, 81); assert.equal(w.inputs.baseDate, "2026-01-01");
  assert.equal(C.prefill("peak_flow_zone", ctx).inputs.best, 410);
  const f = C.prefill("findrisc", ctx);
  assert.equal(f.inputs.bmi, 26.4); assert.match(f.from.bmi.en, /Calculated/);
  assert.equal(C.prefill("has_bled", ctx).inputs.h, false);
  assert.deepEqual(C.prefill("nope", ctx), { inputs: {}, from: {} });
  const r = C.run("weight_change", w.inputs);
  assert.equal(r.ok, true); assert.equal(r.value, -10);
});

test("prefill + run over every demo patient and every calculator: no errors", () => {
  let ok = 0;
  for (const p of D.patients) {
    const ctx = { patient: p, vitals: D.vitals.filter((v) => v.patient === p.id), labs: D.labs.filter((l) => l.patient === p.id), date: D.today };
    for (const id of Object.keys(C.catalog)) {
      const pf = C.prefill(id, ctx);
      assert.ok(pf.inputs && pf.from, id);
      const r = C.run(id, pf.inputs, { date: D.today });
      assert.equal(r.error, undefined, p.id + " " + id + " " + r.error);
      if (r.ok) ok++;
    }
  }
  assert.ok(ok > 300, "many calculators resolve from demo data alone: " + ok);
  const ctx = (id) => ({ patient: D.patients.find((p) => p.id === id), vitals: D.vitals.filter((v) => v.patient === id), labs: D.labs.filter((l) => l.patient === id), date: D.today });
  assert.equal(C.run("preg_today", C.prefill("preg_today", ctx("n-p8")).inputs).gaWeeks, 28);
  assert.equal(C.run("preg_bp_flag", C.prefill("preg_bp_flag", ctx("n-p19")).inputs).band.level, "high");
  assert.equal(C.run("kdigo_heatmap", C.prefill("kdigo_heatmap", ctx("n-p23")).inputs).ok, true);
});

test("source file is ES5, pure (no DOM, no network)", () => {
  const src = readFileSync(new URL("../assets/calculators.js", import.meta.url), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  assert.ok(!/=>/.test(code), "no arrow functions");
  assert.ok(!/`/.test(code), "no template literals");
  assert.ok(!/\b(let|const|class)\s/.test(code), "no let/const/class");
  assert.ok(!/\b(document|fetch|XMLHttpRequest|localStorage|innerHTML)\b/.test(code), "no DOM or network");
  assert.ok(!/\.(includes|find|findIndex|startsWith|endsWith|padStart|assign)\(/.test(code), "no ES2015+ built-ins");
  assert.ok(!/\bverify\b/i.test(JSON.stringify(C.catalog)), "verify flags stay in code comments, not in the UI");
});

/* ---------- fixed-value locks: Fleming 2011 HR/RR centiles and AAP 2017 screening table ---------- */
test("Fleming 2011: 10th-90th centile HR and RR for every age row", () => {
  /* [age in months inside the row, HR 10th, HR 90th, RR 10th, RR 90th] (Lancet 2011;377:1011) */
  const rows = [[1, 123, 164, 34, 57], [4, 120, 159, 33, 55], [7, 114, 152, 31, 52], [10, 109, 145, 30, 50],
    [15, 103, 140, 28, 46], [20, 98, 135, 25, 40], [30, 92, 128, 22, 34], [42, 86, 123, 21, 29],
    [60, 81, 117, 20, 27], [84, 74, 111, 18, 24], [120, 67, 103, 16, 22], [168, 62, 96, 15, 21], [200, 58, 92, 13, 19]];
  for (const [m, h10, h90, r10, r90] of rows) {
    const hr = C.vitalRange("pulse", { ageMonths: m }), rr = C.vitalRange("rr", { ageMonths: m });
    assert.deepEqual([hr.lo, hr.hi, rr.lo, rr.hi], [h10, h90, r10, r90], "age " + m + " m");
    assert.match(hr.source, /Fleming 2011/);
  }
});

test("AAP 2017 Table 6: screening BP by age and sex (normal = below the screening value)", () => {
  const boys = { 1: [98, 52], 2: [100, 55], 3: [101, 58], 4: [102, 60], 5: [103, 63], 6: [105, 66], 7: [106, 68], 8: [107, 69], 9: [107, 70], 10: [108, 72], 11: [110, 74], 12: [113, 75] };
  const girls = { 1: [98, 54], 2: [101, 58], 3: [102, 60], 4: [103, 62], 5: [104, 64], 6: [105, 67], 7: [106, 68], 8: [107, 69], 9: [108, 71], 10: [109, 72], 11: [111, 74], 12: [114, 75] };
  for (const [sex, tab] of [["M", boys], ["F", girls]]) for (const [y, [s, d]] of Object.entries(tab)) {
    const r = C.vitalRange("bp", { ageMonths: +y * 12 + 6, sex });
    assert.equal(r.hi, s - 1, sex + " " + y + " y systolic");
    assert.equal(r.dia.hi, d - 1, sex + " " + y + " y diastolic");
  }
  assert.equal(C.vitalRange("bp", { ageMonths: 160 }).hi, 119, "13 y and older: 120/80");
});

test("MUAC band only for 6-59 months (WHO/UNICEF 2009)", () => {
  assert.equal(C.vitalRange("muac", { ageMonths: 2 }), null);
  assert.equal(C.vitalRange("muac", { ageMonths: 400 }), null);
  const r = C.vitalRange("muac", { ageMonths: 24 });
  assert.equal(r.lo, 12.5); assert.equal(r.hi, null); assert.match(r.source, /WHO\/UNICEF 2009/);
});

/* ---------- pre-fill pairs values from one visit ---------- */
test("growth_alert: baseline weight and date come from the same source (no birth weight)", () => {
  const pt = { dob: "2024-05-01", sex: "M" };
  const pf = C.prefill("growth_alert", { patient: pt, vitals: [{ date: "2025-05-01", weight: 10 }, { date: "2026-11-01", weight: 13 }], date: "2026-11-01" });
  assert.equal(pf.inputs.baseWeight, 10);
  assert.equal(pf.inputs.baseDate, "2025-05-01", "the first weight goes with its own date, not the date of birth");
  const r = C.run("growth_alert", pf.inputs);
  assert.ok(r.fall < 1, "fall " + r.fall);
  assert.equal(r.band.level, "ok");
});

test("growth pre-fill: height from an older visit is not combined with today's weight", () => {
  const pt = { dob: "2024-05-01", sex: "M" };
  const pf = C.prefill("growth_who", { patient: pt, vitals: [{ date: "2026-02-01", height: 80 }, { date: "2026-11-01", weight: 13 }], date: "2026-11-01" });
  assert.equal(pf.inputs.weight, 13);
  assert.equal(pf.inputs.height, undefined);
  assert.equal(pf.inputs.date, "2026-11-01");
  assert.ok(pf.locked.includes("height"));
  const r = C.run("growth_who", pf.inputs);
  assert.equal(r.band.level, "ok", r.text.en);
});

test("growth_alert: normal newborn weight loss is judged by % of birth weight (NICE NG75)", () => {
  const pt = { dob: "2026-11-01", sex: "M", birth: { weight: 3.35 } };
  let r = C.run("growth_alert", C.prefill("growth_alert", { patient: pt, vitals: [{ date: "2026-11-06", weight: 3.10 }], date: "2026-11-06" }).inputs);
  assert.equal(r.fall, null); assert.equal(r.band.level, "ok", "7.5% loss on day 5 is not a centile fall");
  r = C.run("growth_alert", C.prefill("growth_alert", { patient: pt, vitals: [{ date: "2026-11-08", weight: 3.0 }], date: "2026-11-08" }).inputs);
  assert.equal(r.band.level, "high", "10% or more");
});

test("PCOS: cycle limits follow the years since menarche (Teede 2023)", () => {
  assert.notEqual(C.run("pcos_checklist", { cycle: 40, menarcheYears: 2, hyperandrogenism: true }).band.level, "high", "40 days at 2 years is not irregular");
  assert.equal(C.run("pcos_checklist", { cycle: 50, menarcheYears: 2, hyperandrogenism: true }).band.level, "high");
  assert.notEqual(C.run("pcos_checklist", { cycle: 50, menarcheYears: 0.5, hyperandrogenism: true }).band.level, "high", "first year: not assessed");
  assert.equal(C.run("pcos_checklist", { cycle: 40, menarcheYears: 10, hyperandrogenism: true }).band.level, "high");
});

test("every source link uses https", () => {
  for (const [id, c] of Object.entries(C.catalog)) for (const s of c.sources) assert.match(s.url, /^https:\/\//, id + " " + s.url);
});

/* ---------- new specialties: neurology, urology, physiotherapy, surgery, vascular, oncology, antenatal ---------- */
test("GCS (Teasdale & Jennett 1974): E + V + M, bands 15 / 13-14 / 9-12 / 8 or less", () => {
  let r = okRun("gcs", { e: 4, vb: 5, m: 6 }); assert.equal(r.value, 15); assert.equal(r.band.level, "ok");
  r = okRun("gcs", { e: 3, vb: 4, m: 6 }); assert.equal(r.value, 13); assert.equal(r.band.level, "watch");
  r = okRun("gcs", { e: 2, vb: 3, m: 4 }); assert.equal(r.value, 9); assert.equal(r.band.level, "high");
  r = okRun("gcs", { e: 1, vb: 2, m: 5 }); assert.equal(r.value, 8); assert.equal(r.band.level, "critical");
  r = okRun("gcs", { total: 14 }); assert.equal(r.value, 14, "total from the nurse reading");
  assert.equal(run("gcs", {}).ok, false);
});

test("ABCD2 (Johnston 2007): points and the NICE NG128 refer-anyway line", () => {
  let r = okRun("abcd2", { age: 65, sbp: 150, dbp: 85, clin: 2, dur: 2, dm: true }); assert.equal(r.value, 7); assert.equal(r.band.level, "critical");
  r = okRun("abcd2", { age: 50, sbp: 130, dbp: 92, clin: 1, dur: 1, dm: false }); assert.equal(r.value, 3); assert.equal(r.band.level, "watch");
  r = okRun("abcd2", { age: 61, sbp: 120, dbp: 70, clin: 2, dur: 1, dm: false }); assert.equal(r.value, 4); assert.equal(r.band.level, "high");
  assert.ok(r.details.some((d) => /24 h/.test(d.en)), "every TIA is referred within 24 h");
  assert.ok(C.catalog.abcd2.sources.some((s) => /ng128/.test(s.url)));
});

test("IPSS (AUA / Barry 1992): 7 items 0-35, mild 0-7 / moderate 8-19 / severe 20-35", () => {
  const all = (n) => ({ q1: n, q2: n, q3: n, q4: n, q5: n, q6: n, q7: n });
  assert.equal(okRun("ipss", all(1)).value, 7); assert.equal(okRun("ipss", all(1)).band.level, "ok");
  let r = okRun("ipss", { ...all(1), q7: 2 }); assert.equal(r.value, 8); assert.equal(r.band.level, "watch");
  r = okRun("ipss", { ...all(3), q1: 1 }); assert.equal(r.value, 19); assert.equal(r.band.level, "watch");
  r = okRun("ipss", all(3)); assert.equal(r.value, 21); assert.equal(r.band.level, "high");
  assert.equal(okRun("ipss", all(5)).value, 35);
  assert.equal(okRun("ipss", { total: 12 }).value, 12);
});

test("PSA density (EAU, cut-off 0.15): PSA / volume, ellipsoid volume when only dimensions", () => {
  let r = okRun("psa_density", { psa: 6, vol: 40 }); assert.equal(r.value, 0.15); assert.equal(r.band.level, "high");
  r = okRun("psa_density", { psa: 5.6, vol: 40 }); assert.equal(r.value, 0.14); assert.equal(r.band.level, "ok");
  r = okRun("psa_density", { psa: 4, l: 4.5, w: 4, h: 4 });          /* 4.5*4*4*0.52 = 37.44 mL */
  near(r.value, 0.11, 0.005); assert.ok(r.details.some((d) => /0\.52/.test(d.en)));
  assert.deepEqual(run("psa_density", { psa: 4 }).missing, ["vol"]);
});

test("Timed Up and Go (Podsiadlo 1991; CDC STEADI 12 s)", () => {
  assert.equal(okRun("tug", { sec: 11.9 }).band.level, "ok");
  assert.equal(okRun("tug", { sec: 12 }).band.level, "high");
  assert.ok(okRun("tug", { sec: 22 }).details[0].en.includes("20 s or more"));
  assert.ok(C.catalog.tug.sources.some((s) => /cdc\.gov/.test(s.url)));
});

test("Alvarado (1986): 10 points, temperature 37.3 and WBC > 10 scored from values", () => {
  const full = { migr: true, anorexia: true, nv: true, tender: true, rebound: true, shift: true, temp: 37.5, wbc: 14 };
  let r = okRun("alvarado", full); assert.equal(r.value, 10); assert.equal(r.band.level, "critical");
  r = okRun("alvarado", { migr: true, tender: true, temp: 37.2, wbc: 9 }); assert.equal(r.value, 3); assert.equal(r.band.level, "ok");
  r = okRun("alvarado", { tender: true, nv: true, rebound: true, temp: 37.3 }); assert.equal(r.value, 5); assert.equal(r.band.level, "watch");
  assert.ok(r.details.some((d) => /WBC not recorded/.test(d.en)));
  r = okRun("alvarado", { migr: true, anorexia: true, tender: true, temp: 37.8, wbc: 13 }); assert.equal(r.value, 7); assert.equal(r.band.level, "high");
});

test("ABI (AHA/ACC 2016): ankle / higher arm pressure; bands > 1.40, 1.00-1.40, 0.91-0.99, <= 0.90, <= 0.40", () => {
  let r = okRun("abi", { brach: 140, ankR: 112, ankL: 150 }); assert.equal(r.value, 0.8); assert.equal(r.band.level, "high");
  r = okRun("abi", { brach: 130, ankR: 140, ankL: 135 }); assert.equal(r.band.level, "ok");
  r = okRun("abi", { abiR: 0.95 }); assert.equal(r.band.level, "watch");
  r = okRun("abi", { abiR: 0.35, abiL: 0.9 }); assert.equal(r.value, 0.35); assert.equal(r.band.level, "critical");
  r = okRun("abi", { abiR: 1.1, abiL: 1.5 }); assert.equal(r.band.level, "watch", "non-compressible side is flagged");
  assert.equal(okRun("abi", { abiR: 1.0 }).band.level, "ok"); assert.equal(okRun("abi", { abiR: 0.9 }).band.level, "high");
  assert.equal(run("abi", { brach: 130 }).ok, false);
});

test("ECOG (Oken 1982) and Khorana (2008)", () => {
  assert.equal(okRun("ecog", { ps: 0 }).band.level, "ok"); assert.equal(okRun("ecog", { ps: 2 }).band.level, "watch"); assert.equal(okRun("ecog", { ps: 4 }).band.level, "high");
  assert.equal(C.catalog.ecog.inputs[0].options.length, 5);
  let r = okRun("khorana", { site: 2, plt: 400, hb: 11, wbc: 9, bmi: 24 }); assert.equal(r.value, 3); assert.equal(r.band.level, "high");
  r = okRun("khorana", { site: 0, plt: 250, hb: 13, wbc: 7, bmi: 28 }); assert.equal(r.value, 0); assert.equal(r.band.level, "ok");
  r = okRun("khorana", { site: 1, plt: 250, hb: 9.5, wbc: 7, bmi: 36 }); assert.equal(r.value, 3);
  r = okRun("khorana", { site: 1, plt: 250, hb: 13, wbc: 12, bmi: 25 }); assert.equal(r.value, 2); assert.equal(r.band.level, "watch");
  assert.ok(r.details.some((d) => /ASCO/.test(d.value)));
  r = okRun("khorana", { site: 0, plt: 250, hb: 12, esa: true, wbc: 7, bmi: 25 }); assert.equal(r.value, 1, "ESA counts like Hb < 10");
});

test("antenatal schedule (WHO 2016 eight contacts) and anti-D at 28 weeks for Rh negative (NICE NG201)", () => {
  assert.deepEqual(okRun("anc_schedule", { lmp: "2026-04-04", rh: "+" }, { date: "2026-10-17" }).weeks, [12, 20, 26, 30, 34, 36, 38, 40]);
  let r = okRun("anc_schedule", { lmp: "2026-04-04", rh: "-" }, { date: "2026-10-17" });   /* 28+0 */
  assert.equal(r.value, "28+0"); assert.equal(r.band.level, "high"); assert.equal(r.antiD, "2026-10-17");
  r = okRun("anc_schedule", { lmp: "2026-04-04", rh: "-" }, { date: "2026-09-01" });
  assert.equal(r.band.level, "watch"); assert.equal(r.next.week, 26, "21+3 weeks: next contact 26");
  r = okRun("anc_schedule", { lmp: "2026-04-04", rh: "+" }, { date: "2026-10-17" }); assert.equal(r.band.level, "ok"); assert.equal(r.antiD, null);
  /* J9: Rehab (n-p19) is 34+0 on the demo day, next contact = 34 now */
  const ctx = { patient: D.patient("n-p19"), vitals: [], labs: [], date: D.today };
  const pre = C.prefill("anc_schedule", ctx);
  assert.equal(pre.inputs.rh, "+");
  r = okRun("anc_schedule", pre.inputs, { date: D.today }); assert.equal(r.value, "34+0"); assert.equal(r.next.week, 34); assert.equal(r.edd, "2026-12-26");
  /* Shaimaa (n-p8) is Rh negative at 28 weeks: anti-D due */
  r = okRun("anc_schedule", C.prefill("anc_schedule", { patient: D.patient("n-p8"), vitals: [], labs: [], date: D.today }).inputs, { date: D.today });
  assert.equal(r.band.level, "high");
  assert.equal(run("anc_schedule", { lmp: "2020-01-01" }, { date: D.today }).ok, false);
});

test("the new specialties' planned tools all exist in the catalogue", () => {
  for (const sp of ["neuro", "uro", "physio", "surg", "vasc", "gp", "onco"]) {
    const pl = D.specialties[sp].widgetsPlanned;
    for (const page of ["home", "visit", "file"]) for (const id of pl[page] || []) assert.ok(C.catalog[id], sp + " " + page + " " + id);
  }
});
