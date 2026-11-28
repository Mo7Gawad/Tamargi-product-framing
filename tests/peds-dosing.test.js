// Children's doses by weight (assets/peds-dosing.js): mg -> ml -> spoons, rounding, caps and floors.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/peds-dosing.js");
const T = globalThis.TamargiDosing;

test("paracetamol 120 mg/5 ml for 12 kg = 7.5 ml (1½ teaspoons) every 6 h, max 4 a day", () => {
  const r = T.calc("paracetamol-120", { weightKg: 12, ageMonths: 30 });
  assert.equal(r.ok, true);
  assert.equal(r.mgExact, 180); assert.equal(r.ml, 7.5); assert.equal(r.mg, 180);
  assert.deepEqual(r.spoons, { ar: "معلقة ونص صغيرة", en: "1½ teaspoons" });
  assert.equal(r.text.ar, "٧٫٥ مل (معلقة ونص صغيرة) كل ٦ ساعات، بحد أقصى ٤ مرات في اليوم");
  assert.equal(r.perDay, 4);
});

test("syrups round to 0.5 ml, drops to 0.1 ml", () => {
  assert.equal(T.calc("paracetamol-120", { weightKg: 5.63, ageMonths: 6 }).ml, 3.5);
  assert.equal(T.calc("paracetamol-drops", { weightKg: 7.4, ageMonths: 8 }).ml, 1.1);
  assert.equal(T.calc("paracetamol-drops", { weightKg: 7.3, ageMonths: 8 }).ml, 1); /* 1.1 ml x 4 = 440 mg would pass 60 mg/kg/day (438 mg) */
  assert.equal(T.round(3.26, "syrup"), 3.5); assert.equal(T.round(3.24, "syrup"), 3); assert.equal(T.round(1.04, "drops"), 1);
});

test("spoons: only quarter-teaspoon steps get a spoon, the rest use the syringe", () => {
  assert.equal(T.spoons(5).ar, "معلقة صغيرة");
  assert.equal(T.spoons(2.5).ar, "نص معلقة صغيرة");
  assert.equal(T.spoons(10).en, "2 teaspoons");
  assert.equal(T.spoons(3.5), null);
  assert.match(T.calc("paracetamol-120", { weightKg: 5.63, ageMonths: 6 }).text.ar, /بالسرنجة/);
});

test("per-dose cap: paracetamol never above 1 g, azithromycin never above 500 mg", () => {
  const p = T.calc("paracetamol-120", { weightKg: 80, ageMonths: 160 });
  assert.equal(p.capped, true); assert.ok(p.mg <= 1000); assert.ok(p.warnings.length);
  const a = T.calc("azithromycin-200", { weightKg: 60, ageMonths: 150 });
  assert.equal(a.mg, 500); assert.equal(a.capped, true);
});

test("per-day cap: ibuprofen never above 30 mg/kg/day (within one rounding step)", () => {
  for (const w of [6, 9.4, 13.7, 22, 45]) {
    const r = T.calc("ibuprofen-100", { weightKg: w, ageMonths: 24 });
    assert.ok(r.ok);
    assert.ok(r.mgDay <= Math.min(30 * w, 1200) + 3 * 10, w + " kg -> " + r.mgDay);
    assert.ok(r.mg <= 400, w + " kg dose " + r.mg);
  }
});

test("age and weight floors", () => {
  const ibuYoung = T.calc("ibuprofen-100", { weightKg: 6, ageMonths: 2 });
  assert.equal(ibuYoung.ok, false); assert.match(ibuYoung.blocked.ar, /٣ شهور/);
  const ibuLight = T.calc("ibuprofen-100", { weightKg: 4.9, ageMonths: 4 });
  assert.equal(ibuLight.ok, false); assert.match(ibuLight.blocked.en, /5 kg/);
  assert.equal(T.calc("azithromycin-200", { weightKg: 7, ageMonths: 4 }).ok, false);
  assert.equal(T.calc("nifuroxazide-220", { weightKg: 10, ageMonths: 18 }).ok, false);
  assert.equal(T.calc("paracetamol-120", { weightKg: 0 }).ok, false);
});

test("co-amoxiclav 457 is dosed on amoxicillin 400 mg/5 ml, twice a day", () => {
  const r = T.calc("amoxiclav-457", { weightKg: 14, ageMonths: 30 });
  /* 315 mg = 3.94 ml; 4 ml (640 mg a day) would pass 45 mg/kg/day (630 mg), so it rounds down to 3.5 ml */
  assert.equal(r.mgExact, 315); assert.equal(r.ml, 3.5); assert.equal(r.perDay, 2); assert.equal(r.roundedDown, true);
  assert.match(r.text.en, /every 12 hours/);
});

test("rounded doses never pass the mg/kg/day maximum", () => {
  const cases = [["paracetamol-120", 7, 12], ["paracetamol-250", 4.2, 4], ["paracetamol-drops", 3, 2]];
  for (const [k, w, age] of cases) {
    const r = T.calc(k, { weightKg: w, ageMonths: age });
    assert.ok(r.ok, k);
    assert.ok(r.mgDay <= 60 * w + 1e-9, k + " " + w + " kg -> " + r.mgDay + " mg/day");
  }
  for (const k of ["amoxicillin-250", "amoxiclav-457", "azithromycin-200", "cefixime-100", "ibuprofen-100"]) {
    const r = T.rule(k);
    for (let w = 5; w <= 30; w += 0.1) {
      const c = T.calc(k, { weightKg: Math.round(w * 10) / 10, ageMonths: 36 });
      if (c.ok) assert.ok(c.mgDay <= Math.min(r.maxDayPerKg * (Math.round(w * 10) / 10), r.maxDay) + 1e-6, k + " " + w);
    }
  }
});

test("ibuprofen from 5 kg; paracetamol under 3 months warns instead of blocking", () => {
  assert.equal(T.calc("ibuprofen-100", { weightKg: 5, ageMonths: 4 }).ok, true);
  const young = T.calc("paracetamol-120", { weightKg: 4.5, ageMonths: 1.5 });
  assert.equal(young.ok, true); assert.ok(young.warnings.some((x) => /3 months/.test(x.en)));
  assert.equal(T.calc("paracetamol-120", { weightKg: 3.5, ageMonths: 0.5 }).ok, false);
});

test("every rule has a source and the decision-aid line", () => {
  for (const k of T.keys()) {
    const r = T.rule(k);
    assert.ok(r.sources.length && r.sources.every((s) => /^https:\/\//.test(s.url)), k);
  }
  assert.equal(T.AID.ar, "أداة مساعدة للقرار، والقرار للدكتور");
});
