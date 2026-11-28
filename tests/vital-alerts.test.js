// Critical nurse-station thresholds (assets/vital-alerts.js): one test per rule family, edges included.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/vital-alerts.js");
const VA = globalThis.TamargiVitalAlerts;
const ADULT = { ageMonths: 50 * 12 };
const keys = (list) => list.map((a) => a.key);

test("contract: every alert is critical, bilingual, has an action and an https source", () => {
  const all = VA.check({ bp: [190, 120], pulse: 140, spo2: 88, temp: 39.6, rr: 30, glucose: 40, gcs: 7 }, ADULT);
  assert.ok(all.length >= 7);
  for (const a of all) {
    assert.equal(a.level, "critical");
    assert.ok(/[؀-ۿ]/.test(a.ar) && a.en, a.key + " text");
    assert.ok(a.act.ar && a.act.en, a.key + " action");
    assert.match(a.source.url, /^https:\/\//, a.key + " source");
  }
  assert.deepEqual(VA.check({}, ADULT), []);
  assert.deepEqual(VA.check({ bp: [120, 80], pulse: 72, spo2: 98, temp: 36.8, rr: 16, glucose: 110 }, ADULT), []);
});

test("adult BP: ESH 2023 grade 3 (180 and/or 110) and NEWS2 low (90 or less)", () => {
  assert.deepEqual(keys(VA.check({ bp: [190, 120] }, ADULT)), ["bp"], "190/120 must alert");
  assert.deepEqual(keys(VA.check({ bp: [180, 100] }, ADULT)), ["bp"]);
  assert.deepEqual(keys(VA.check({ bp: [170, 110] }, ADULT)), ["bp"]);
  assert.deepEqual(VA.check({ bp: [179, 109] }, ADULT), []);
  assert.deepEqual(keys(VA.check({ bp: [90, 60] }, ADULT)), ["bp"]);
  assert.deepEqual(VA.check({ bp: [91, 60] }, ADULT), []);
  assert.deepEqual(VA.check({ bp: [80, 120] }, ADULT), [], "implausible pair (dia >= sys) is not an alert");
  assert.match(VA.check({ bp: [190, 120] }, ADULT)[0].source.short, /ESH/);
});

test("pregnancy BP: ACOG severe 160/110, and 140/90 with proteinuria", () => {
  const P = { ageMonths: 28 * 12, pregnant: true, gaWeeks: 34 };
  assert.deepEqual(keys(VA.check({ bp: [160, 100] }, P)), ["bp"]);
  assert.deepEqual(keys(VA.check({ bp: [150, 110] }, P)), ["bp"]);
  assert.deepEqual(VA.check({ bp: [150, 95] }, P), [], "140-159 without protein: warning on the form, not critical");
  assert.deepEqual(keys(VA.check({ bp: [146, 94], urineProt: "+" }, P)), ["bp"]);
  assert.deepEqual(VA.check({ bp: [146, 94], urineProt: "trace" }, P), []);
  assert.match(VA.check({ bp: [165, 112] }, P)[0].source.short, /ACOG/);
});

test("adult NEWS2 single-parameter 3: pulse, respiratory rate, temperature", () => {
  assert.deepEqual(keys(VA.check({ pulse: 131 }, ADULT)), ["pulse"]);
  assert.deepEqual(VA.check({ pulse: 130 }, ADULT), []);
  assert.deepEqual(keys(VA.check({ pulse: 40 }, ADULT)), ["pulse"]);
  assert.deepEqual(VA.check({ pulse: 41 }, ADULT), []);
  assert.deepEqual(keys(VA.check({ rr: 25 }, ADULT)), ["rr"]);
  assert.deepEqual(VA.check({ rr: 24 }, ADULT), []);
  assert.deepEqual(keys(VA.check({ rr: 8 }, ADULT)), ["rr"]);
  assert.deepEqual(keys(VA.check({ temp: 39.1 }, ADULT)), ["temp"]);
  assert.deepEqual(VA.check({ temp: 39.0 }, ADULT), []);
  assert.deepEqual(keys(VA.check({ temp: 35.0 }, ADULT)), ["temp"]);
});

test("SpO2: NEWS2 scale 1 (91 or less), scale 2 / BTS target 88-92 when CO2 retention (83 or less)", () => {
  assert.deepEqual(keys(VA.check({ spo2: 91 }, ADULT)), ["spo2"]);
  assert.deepEqual(VA.check({ spo2: 92 }, ADULT), []);
  assert.deepEqual(VA.check({ spo2: 88 }, { ageMonths: 70 * 12, copd: true }), []);
  assert.deepEqual(keys(VA.check({ spo2: 83 }, { ageMonths: 70 * 12, copd: true })), ["spo2"]);
  assert.match(VA.check({ spo2: 80 }, { ageMonths: 70 * 12, copd: true })[0].source.short, /BTS/);
});

test("glucose: ADA level 1 (< 70), level 2 (< 54) and very high (300 or more)", () => {
  assert.match(VA.check({ glucose: 69 }, ADULT)[0].en, /under 70/);
  assert.match(VA.check({ glucose: 53 }, ADULT)[0].en, /under 54/);
  assert.deepEqual(VA.check({ glucose: 70 }, ADULT), []);
  assert.deepEqual(VA.check({ glucose: 299 }, ADULT), []);
  assert.deepEqual(keys(VA.check({ glucose: 300 }, ADULT)), ["glucose"]);
  assert.deepEqual(keys(VA.check({ glucose: 50 }, { ageMonths: 18 })), ["glucose"], "children too");
});

test("children: NICE NG51 high-risk thresholds by age", () => {
  assert.deepEqual(keys(VA.check({ rr: 60, pulse: 150 }, { ageMonths: 6 })), ["rr"], "infant: RR 60, HR 150 < 160");
  assert.deepEqual(keys(VA.check({ pulse: 160 }, { ageMonths: 6 })), ["pulse"]);
  assert.deepEqual(VA.check({ rr: 45, pulse: 145 }, { ageMonths: 24 }), [], "toddler: under 50 / 150");
  assert.deepEqual(keys(VA.check({ rr: 40 }, { ageMonths: 48 })), ["rr"]);
  assert.deepEqual(keys(VA.check({ rr: 29, pulse: 130 }, { ageMonths: 66 })), ["rr", "pulse"], "5 years");
  assert.deepEqual(VA.check({ rr: 26, pulse: 119 }, { ageMonths: 84 }), [], "6-7 years: 27 / 120");
  assert.deepEqual(keys(VA.check({ pulse: 115 }, { ageMonths: 120 })), ["pulse"], "8-11 years: 115");
  assert.deepEqual(keys(VA.check({ pulse: 60 }, { ageMonths: 120 })), ["pulse"], "60 or less at any age");
  assert.deepEqual(keys(VA.check({ spo2: 89 }, { ageMonths: 30 })), ["spo2"]);
  assert.deepEqual(VA.check({ spo2: 92 }, { ageMonths: 30 }), []);
  assert.deepEqual(keys(VA.check({ temp: 38 }, { ageMonths: 2 })), ["temp"], "fever under 3 months");
  assert.deepEqual(VA.check({ temp: 38.5 }, { ageMonths: 14 }), [], "fever at 14 months is not critical by itself");
  assert.deepEqual(keys(VA.check({ temp: 35.8 }, { ageMonths: 14 })), ["temp"]);
  assert.deepEqual(VA.check({ bp: [190, 120] }, { ageMonths: 120 }), [], "child BP uses the age table on the form, not adult thresholds");
  for (const a of VA.check({ rr: 70, pulse: 170, spo2: 85 }, { ageMonths: 3 })) assert.match(a.source.short, /NG51/);
});

test("consciousness: GCS 8 or less", () => {
  assert.deepEqual(keys(VA.check({ gcs: 8 }, ADULT)), ["gcs"]);
  assert.deepEqual(VA.check({ gcs: 9 }, ADULT), []);
});

test("Arabic text uses Arabic digits", () => {
  const a = VA.check({ bp: [190, 120] }, ADULT)[0];
  assert.ok(a.ar.includes("١٩٠/١٢٠"), a.ar);
  assert.ok(!/[0-9]/.test(a.ar), "no Latin digits in Arabic text: " + a.ar);
});
