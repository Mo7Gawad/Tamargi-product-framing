// Hand-off between the calculators (TamargiCalc.vitalRange) and the vitals chart (TamargiVitalsChart.rangeFor):
// the chart must use the calculator's age- and pregnancy-aware bands, diastolic included.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/clinical/growth-lms.js");
await import("../assets/calculators.js");
await import("../assets/vitals-chart.js");
const V = globalThis.TamargiVitalsChart;
const D = globalThis.TamargiData;
const bp = D.vitalDefs.bp;

test("pregnant patient: diastolic band follows ACOG 140/90 (89 is in range)", () => {
  for (const id of ["n-p8", "n-p19"]) {
    const r = V.rangeFor(id, "bp", D.today);
    assert.equal(r.hi, 139, id + " systolic");
    assert.equal(r.diaHi, 89, id + " diastolic");
    assert.equal(V.bandLevel([120, 85], bp, r), "ok");
    assert.equal(V.bandLevel([128, 89], bp, r), "ok");
    assert.equal(V.bandLevel([128, 90], bp, r), "high");
    assert.match(r.source, /ACOG/);
  }
});

test("child: diastolic band follows the AAP 2017 screening table", () => {
  const p = D.patient("s-p5");               /* girl, 5 years: screening values 104/64 */
  const r = V.rangeFor(p, "bp", D.today);
  assert.equal(r.hi, 103);
  assert.equal(r.diaHi, 63);
  assert.equal(V.bandLevel([100, 66], bp, r), "high", "an elevated diastolic in a child is flagged");
  assert.match(r.source, /AAP 2017/);
});

test("adult BP: one banding source with the BP calculator (ESH 2023)", () => {
  const r = V.rangeFor("n-p4", "bp", D.today);
  assert.equal(V.bandLevel([126, 82], bp, r), "ok");
  const calc = globalThis.TamargiCalc.run("bp_category", { sbp: 126, dbp: 82 });
  assert.equal(calc.band.level, "ok");
  assert.equal(V.bandLevel([134, 86], bp, r), "watch");
  assert.equal(globalThis.TamargiCalc.run("bp_category", { sbp: 134, dbp: 86 }).band.level, "watch");
  assert.equal(V.bandLevel([142, 86], bp, r), "high");
});

test("fundal height band starts at 24 weeks and carries its citation", () => {
  const p = { id: "x", sex: "F", dob: "1995-01-01", pregnancy: { lmp: "2026-05-01", cycle: 28 } };
  assert.equal(V.rangeFor(p, "sfh", "2026-10-02"), null, "22 weeks: no band");
  const r = V.rangeFor(p, "sfh", "2026-10-30");          /* 26 weeks */
  assert.equal(r.lo, 24); assert.equal(r.hi, 28);
  assert.match(r.source, /NG201/);
});

test("adult ranges carry a named guideline, never a generic label", () => {
  const p = D.patient("n-p4");
  for (const k of ["pulse", "temp", "spo2", "rr", "bp"]) {
    const r = V.rangeFor(p, k, D.today);
    assert.ok(r && r.source && !/Adult reference range/.test(r.source), k + " " + (r && r.source));
  }
});
