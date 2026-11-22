import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/vitals-chart.js");
const V = globalThis.TamargiVitalsChart;
const D = globalThis.TamargiData;

test("mode follows the number of readings", () => {
  assert.equal(V.mode(0), "empty");
  assert.equal(V.mode(1), "tiles");
  assert.equal(V.mode(2), "compare");
  assert.equal(V.mode(3), "chart");
  assert.equal(V.mode(12), "chart");
  assert.equal(V.mode(undefined), "empty");
});

test("delta: weight loss in obesity moves toward the healthy band", () => {
  const bmi = D.vitalDefs.bmi;
  const d = V.delta(34.2, 32.1, bmi);
  assert.equal(d.dir, "down");
  assert.equal(d.abs, -2.1);
  assert.equal(d.pct, -6.1);
  assert.equal(d.towardNormal, true);
  /* weight itself, with the healthy-weight band for a 165 cm adult */
  const w = V.delta(98, 94, D.vitalDefs.weight, { lo: 50.4, hi: 67.8 });
  assert.equal(w.towardNormal, true);
  assert.equal(w.pct, -4.1);
});

test("delta: falling eGFR is worse, falling PASI is better (lower is better)", () => {
  const egfr = { normal: [90, 200], digits: 0 };
  const e = V.delta(58, 41, egfr);
  assert.equal(e.dir, "down");
  assert.equal(e.towardNormal, false);
  assert.equal(e.pct, -29.3);
  const p = V.delta(14.2, 6.1, D.vitalDefs.pasi);
  assert.equal(p.towardNormal, true);
  assert.equal(p.pct, -57);
  /* inside the band a fall still counts as better when lower is better */
  assert.equal(V.delta(2.8, 1.2, D.vitalDefs.pasi).towardNormal, true);
  /* lower is better without a range */
  assert.equal(V.delta(5, 7, D.vitalDefs.dmft).towardNormal, false);
});

test("delta: blood pressure going up is worse, diastolic change is reported", () => {
  const d = V.delta([132, 84], [146, 94], D.vitalDefs.bp);
  assert.equal(d.dir, "up");
  assert.equal(d.abs, 14);
  assert.equal(d.absDia, 10);
  assert.equal(d.towardNormal, false);
  const f = V.delta([120, 80], [120, 80], D.vitalDefs.bp);
  assert.equal(f.dir, "flat");
  assert.equal(f.pct, 0);
});

test("scale includes the normal band and gives 3-6 ticks", () => {
  const cases = [
    [[132, 141, 150], { lo: 90, hi: 119 }],
    [[3.2, 4.1, 5.6, 6.3], null],
    [[18, 24, 26], { lo: 10, hi: 21 }],
    [[0.3, 0.5, 1.0], { lo: -0.3, hi: 0.2 }],
    [[37], { lo: 36.1, hi: 37.5 }],
    [[[150, 95], [138, 88]], { lo: 90, hi: 119, diaLo: 60, diaHi: 79 }],
    [[1, 1, 1], null]
  ];
  cases.forEach(([vals, band]) => {
    const s = V.scale(vals, band);
    assert.ok(s.ticks.length >= 3 && s.ticks.length <= 6, "tick count " + s.ticks.length + " for " + JSON.stringify(vals));
    const flat = vals.flat();
    assert.ok(s.min <= Math.min(...flat) && s.max >= Math.max(...flat), "covers values " + JSON.stringify(vals));
    if (band) {
      ["lo", "hi", "diaLo", "diaHi"].forEach((k) => { if (band[k] != null) assert.ok(s.min <= band[k] && s.max >= band[k], k + " inside axis"); });
    }
    for (let i = 1; i < s.ticks.length; i++) assert.ok(s.ticks[i] > s.ticks[i - 1]);
  });
});

test("bandLevel edges", () => {
  const pulse = D.vitalDefs.pulse;
  assert.equal(V.bandLevel(60, pulse), "ok");
  assert.equal(V.bandLevel(100, pulse), "ok");
  assert.equal(V.bandLevel(59, pulse), "low");
  assert.equal(V.bandLevel(101, pulse), "high");
  assert.equal(V.bandLevel(null, pulse), null);
  assert.equal(V.bandLevel(70, D.vitalDefs.hc), null);
  assert.equal(V.bandLevel(146, pulse, { lo: 100, hi: 160 }), "ok");
  const bp = D.vitalDefs.bp;
  /* adult BP follows ESH 2023: < 130/85 normal, 130-139/85-89 high-normal (watch), >= 140/90 high */
  assert.equal(V.bandLevel([126, 82], bp), "ok");
  assert.equal(V.bandLevel([129, 84], bp), "ok");
  assert.equal(V.bandLevel([132, 82], bp), "watch");
  assert.equal(V.bandLevel([118, 86], bp), "watch");
  assert.equal(V.bandLevel([140, 82], bp), "high");
  assert.equal(V.bandLevel([128, 90], bp), "high");
  assert.equal(V.bandLevel([88, 70], bp), "low");
  /* open-ended bands (MUAC: 12.5 cm or more) */
  assert.equal(V.bandLevel(14, D.vitalDefs.pulse, { lo: 12.5, hi: null }), "ok");
  assert.equal(V.bandLevel(12, D.vitalDefs.pulse, { lo: 12.5, hi: null }), "low");
  assert.equal(V.bandLevel("irregular", D.vitalDefs.rhythm), "high");
  assert.equal(V.bandLevel("regular", D.vitalDefs.rhythm), "ok");
  assert.equal(V.bandLevel(85, D.vitalDefs.waist, { lo: 0, hi: 79 }), "high");
});

test("rangeFor: adult weight band from height, fundal height from weeks of pregnancy", () => {
  const p = D.patients.find((x) => x.pregnancy && D.vitalSeries(x, "sfh").length >= 3);
  if (p) {
    const last = D.vitalSeries(p, "sfh").slice(-1)[0];
    const r = V.rangeFor(p, "sfh", last.date);
    assert.ok(r && r.hi - r.lo === 4, "sfh band is GA ± 2 cm");
  }
  const adult = D.patients.find((x) => !x.pregnancy && x.age >= 30 && D.vitalSeries(x, "height").length);
  const rw = V.rangeFor(adult, "weight");
  assert.ok(rw && rw.lo < rw.hi && rw.kind === "bmi" && /WHO BMI/.test(rw.source));
});

test("scale keeps a minimum span so a normal pulse sits inside its band", () => {
  const s = V.scale([74, 78, 82, 63, 93], [{ lo: 60, hi: 100 }]);
  assert.ok(s.min <= 60 && s.max >= 100);
});
