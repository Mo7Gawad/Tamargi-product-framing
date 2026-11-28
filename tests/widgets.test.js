// Pure helpers of the specialty widgets (assets/widgets.js): widget ids per doctor, pre-fill
// chip text, catalog path pre-fill, WHO growth points / domain / SVG coordinate mapping.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
await import("../assets/demo-data.js");
await import("../assets/clinical/growth-lms.js");
await import("../assets/calculators.js");
await import("../assets/widgets.js");
const D = globalThis.TamargiData;
const W = globalThis.TamargiWidgets;

test("idsForSp: ordered union over specialties, no duplicates", () => {
  const sp = D.specialties;
  assert.deepEqual(W.idsForSp(["im"], "visit"), sp.im.widgets.visit);
  const both = W.idsForSp(["im", "cardio"], "visit");
  assert.deepEqual(both.slice(0, sp.im.widgets.visit.length), sp.im.widgets.visit, "primary specialty first");
  assert.equal(new Set(both).size, both.length, "no duplicates");
  assert.equal(both.filter((x) => x === "bp_category").length, 1);
  for (const id of sp.cardio.widgets.visit) assert.ok(both.includes(id));
  assert.deepEqual(W.idsForSp(["derma", "laser"], "visit"), sp.derma.widgets.visit.concat(sp.laser.widgets.visit), "derma tools, then the laser tools");
  assert.notDeepEqual(sp.laser.vitals, sp.derma.vitals, "laser has its own nurse form");
  assert.deepEqual(W.idsForSp(["nope"], "visit"), []);
});

test("idsForSp: tools = home + visit + file, minus switched-off ids", () => {
  const p = D.specialties.peds.widgets;
  const all = W.idsForSp(["peds"], "tools");
  assert.deepEqual(all, [...new Set([...p.home, ...p.visit, ...p.file])]);
  assert.ok(!W.idsForSp(["peds"], "tools", ["growth_who"]).includes("growth_who"));
});

test("idsFor reads the doctor's specialties and the localStorage off-list", () => {
  assert.deepEqual(W.idsFor("n-heba", "home"), D.specialties.gyn.widgets.home);
  assert.deepEqual(W.idsFor("unknown-doctor", "visit"), []);
  store["tamargi.widgets.off.n-heba"] = JSON.stringify(["preg_bp_flag"]);
  assert.deepEqual(W.idsFor("n-heba", "home"), ["preg_today"]);
  store["tamargi.widgets.off.n-heba"] = "{not json";
  assert.deepEqual(W.idsFor("n-heba", "home"), D.specialties.gyn.widgets.home, "broken storage is ignored");
  delete store["tamargi.widgets.off.n-heba"];
});

test("chipText: source of a pre-filled value, AR and EN", () => {
  assert.equal(W.chipText({ kind: "vitals", date: "2026-11-14" }, "ar"), "من قياس الممرضة ١٤ نوفمبر");
  assert.equal(W.chipText({ kind: "vitals", date: "2026-11-14" }, "en"), "from nurse reading 14 Nov");
  assert.equal(W.chipText({ kind: "vitals", date: "2026-11-14", byDoctor: true }, "en"), "from doctor's reading 14 Nov");
  assert.equal(W.chipText({ kind: "labs", date: "2026-11-05" }, "ar"), "من التحليل ٥ نوفمبر");
  assert.equal(W.chipText({ kind: "patient" }, "ar"), "من ملف المريض");
  assert.equal(W.chipText({ kind: "manual" }, "ar"), "اتعدّل يدوي");
  assert.equal(W.chipText({ kind: "manual" }, "en"), "Edited by hand");
  assert.equal(W.chipText({ ar: "من قياس ٣ نوفمبر", en: "from reading 3 Nov", date: "2026-11-03" }, "ar"), "من قياس ٣ نوفمبر", "no second date");
  assert.equal(W.chipText({ ar: "من التحليل", en: "from lab", date: "2026-11-03" }, "en"), "from lab 3 Nov");
  assert.equal(W.chipText(null, "ar"), "");
});

test("resolvePath: newest vitals, bp parts, labs and patient fields", () => {
  const ctx = W.ctxFor("n-p23");
  const bp = W.resolvePath("vitals.bp", ctx);
  assert.deepEqual(bp.value, [132, 78]);
  assert.equal(bp.from.kind, "vitals"); assert.equal(bp.from.date, D.today);
  assert.equal(W.resolvePath("vitals.bp.sys", ctx).value, 132);
  assert.equal(W.resolvePath("vitals.bp.1", ctx).value, 78);
  assert.equal(W.resolvePath("vitals.height", ctx).value, 168, "falls back to an older row that has it");
  const cr = W.resolvePath("labs.creatinine", ctx);
  assert.equal(cr.value, 2.1); assert.equal(cr.from.kind, "labs");
  assert.equal(W.resolvePath("patient.sex", ctx).value, "M");
  assert.equal(W.resolvePath("patient.age", ctx).value, D.ageOf("n-p23").years);
  assert.equal(W.resolvePath("patient.pregnancy.lmp", W.ctxFor("n-p19")).value, D.patient("n-p19").pregnancy.lmp);
  assert.equal(W.resolvePath("vitals.sfh", ctx), null);
  assert.equal(W.resolvePath("patient.chronic", ctx), null, "objects are not values");
});

test("indicatorsFor follows the WHO table age ranges", () => {
  assert.deepEqual(W.indicatorsFor(4), ["wfa", "lhfa", "wfl", "bmi", "hcfa"]);
  assert.deepEqual(W.indicatorsFor(36), ["wfa", "lhfa", "wfh", "bmi", "hcfa"]);
  assert.deepEqual(W.indicatorsFor(84), ["wfa", "lhfa", "bmi"]);
  assert.deepEqual(W.indicatorsFor(168), ["lhfa", "bmi"]);
  assert.deepEqual(W.indicatorsFor(240), []);
});

test("WHO LMS: the median curve returns M, and z round-trips", () => {
  const lms = W.lmsAt("wfa", "M", 0);
  assert.ok(Math.abs(lms.M - 3.3464) < 1e-9);
  assert.ok(Math.abs(W.lmsValue(lms, 0) - 3.3464) < 1e-9);
  const mid = W.lmsAt("wfa", "F", 4.5);
  const a = W.lmsAt("wfa", "F", 4), b = W.lmsAt("wfa", "F", 5);
  assert.ok(Math.abs(mid.M - (a.M + b.M) / 2) < 1e-9, "linear interpolation between monthly rows");
  assert.ok(W.lmsValue(lms, 2) > W.lmsValue(lms, 0) && W.lmsValue(lms, -2) < W.lmsValue(lms, 0));
  const len = W.lmsAt("lhfa", "M", 24, "length"), ht = W.lmsAt("lhfa", "M", 24, "height");
  assert.ok(len.M > ht.M, "length row at 24 m is longer than the standing-height row");
});

test("growthPoints: 18-month toddler has 12+ connected points on every indicator", () => {
  const pts = W.growthPoints("m-p3", "wfa");
  assert.ok(pts.length >= 12);
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x > pts[i - 1].x, "oldest first");
  assert.ok(pts.every((q) => q.z != null && Math.abs(q.z) < 2));
  assert.ok(Math.abs(pts[pts.length - 1].x - 18) < 0.5, "latest point at ~18 months");
  assert.ok(W.growthPoints("m-p3", "wfl").every((q) => q.x === q.row.height), "x = length for weight-for-length");
});

test("growthPoints: 4-month infant crosses down on weight-for-age", () => {
  const pts = W.growthPoints("m-p2", "wfa");
  assert.equal(pts.length, 5);
  assert.ok(pts[0].z > -0.3 && pts[pts.length - 1].z < -1.1);
  const gs = W.growthStatus("m-p2");
  assert.ok(gs.drop && gs.drop.dz >= 0.67);
  assert.equal(gs.worst.band.level, "watch");
});

test("growthPoints: preterm baby uses corrected age and drops pre-term-date points", () => {
  const chrono = W.growthPoints("m-p4", "wfa");
  const corr = W.growthPoints("m-p4", "wfa", { corrected: true });
  assert.ok(corr.length < chrono.length, "birth point (corrected age < 0) is not plotted");
  const lastC = corr[corr.length - 1], lastR = chrono[chrono.length - 1];
  const shift = (280 - (32 * 7 + 3)) / 30.4375;
  assert.ok(Math.abs((lastR.x - lastC.x) - shift) < 0.02, "shift = weeks born early");
  assert.ok(lastC.z > lastR.z, "corrected age gives a fairer z");
  assert.equal(W.growthStatus("m-p4").corrected, true);
});

test("growthStatus: WHO cut-offs flag the overweight 7-year-old", () => {
  const gs = W.growthStatus("m-p5");
  assert.equal(gs.worst.ind, "bmi");
  assert.equal(gs.worst.band.level, "high");
  assert.equal(W.bandFor("wfl", -3.2, 10).level, "critical");
  assert.equal(W.bandFor("lhfa", -2.5, 10).level, "high");
  assert.equal(W.bandFor("bmi", 1.5, 100).level, "watch");
  assert.equal(W.bandFor("bmi", 1.5, 30).level, "ok");
});

test("growthDomain snaps to readable stops and covers the points", () => {
  const inf = W.growthDomain("wfa", W.growthPoints("m-p2", "wfa"), 4, "F");
  assert.deepEqual(inf, { x0: 0, x1: 6 });
  const tod = W.growthDomain("wfa", W.growthPoints("m-p3", "wfa"), 18, "M");
  assert.deepEqual(tod, { x0: 0, x1: 24 });
  const kid = W.growthDomain("bmi", W.growthPoints("m-p5", "bmi"), 86, "M");
  assert.ok(kid.x0 <= 74 && kid.x1 >= 86 && kid.x1 <= 228);
  const wfl = W.growthDomain("wfl", W.growthPoints("m-p3", "wfl"), null, "M");
  assert.ok(wfl.x0 >= 45 && wfl.x0 <= 52 && wfl.x1 >= 84 && wfl.x1 <= 110);
  const none = W.growthDomain("wfa", [], 0.5, "M");
  assert.ok(none.x1 > none.x0);
});

test("plotMap maps the data box onto the SVG box (y grows downward)", () => {
  const m = W.plotMap({ x0: 0, x1: 24, y0: 2, y1: 18 }, { w: 640, h: 300, l: 44, r: 50, t: 14, b: 34 });
  assert.equal(m.x(0), 44);
  assert.equal(m.x(24), 590);
  assert.equal(m.x(12), 317);
  assert.equal(m.y(2), 266);
  assert.equal(m.y(18), 14);
  assert.equal(m.y(10), 140);
});

test("DOM helpers are inert without a document", () => {
  assert.equal(W.card("bmi_bsa", {}), null);
  assert.equal(W.mount(null, {}), null);
});

test("prefillFor: calculator values carry one source phrasing (nurse reading / lab / file)", () => {
  const ctx = W.ctxFor("n-p23");
  const ids = Object.keys(globalThis.TamargiCalc.catalog).filter((id) => (globalThis.TamargiCalc.catalog[id].inputs || []).some((i) => /^vitals\.bp/.test(i.prefill || "")));
  assert.ok(ids.length, "some calculator reads BP from vitals");
  const r = W.prefillFor(ids[0], ctx);
  const k = Object.keys(r.from).find((key) => r.from[key] && r.from[key].kind === "vitals");
  assert.ok(k, "a BP input is marked as a nurse/doctor reading");
  assert.match(W.chipText(r.from[k], "ar"), /^من قياس (الممرضة|الدكتور) [٠-٩]+ نوفمبر$/);
  assert.deepEqual(W.prefillFor(ids[0], null), { inputs: {}, from: {} }, "no patient, no pre-fill");
});

test("planned tools: new specialties use widgetsPlanned (catalogue ids only); gyn gets the antenatal schedule", () => {
  assert.deepEqual(W.idsForSp(["neuro"], "visit"), ["gcs", "abcd2", "bp_category"]);
  assert.deepEqual(W.idsForSp(["uro"], "file"), ["ipss"]);
  assert.deepEqual(W.idsForSp(["onco"], "visit"), ["ecog", "bmi_bsa", "cockcroft_gault", "khorana"]);
  assert.deepEqual(W.idsForSp(["vasc"], "tools"), ["abi", "wells_dvt"]);
  assert.ok(W.idsForSp(["gyn"], "visit").includes("anc_schedule"));
  assert.ok(W.idsForSp(["gyn"], "file").includes("anc_schedule"));
  for (const sp of Object.keys(D.specialties)) for (const id of W.idsForSp([sp], "tools")) assert.ok(W.known(id), sp + " " + id);
});

test("my tools (per doctor, per page): replace, reorder, hide, reset; unknown ids are dropped", () => {
  const doc = "n-heba", def = W.idsFor(doc, "visit");
  assert.deepEqual(def, W.defaultsFor(doc, "visit"));
  assert.ok(W.setMine(doc, "visit", ["bishop", "preg_dating", "nope", "bishop"]));
  assert.deepEqual(W.idsFor(doc, "visit"), ["bishop", "preg_dating"], "order kept, unknown and duplicate ids dropped");
  assert.deepEqual(W.idsFor(doc, "home"), W.defaultsFor(doc, "home"), "other pages keep the specialty default");
  assert.ok(W.idsFor(doc, "tools").includes("bishop"));
  W.setMine(doc, "visit", def.filter((x) => x !== "preg_bp_flag"));
  assert.ok(!W.idsFor(doc, "visit").includes("preg_bp_flag"), "a hidden tool leaves that doctor's visit page");
  assert.ok(W.idsFor("n-noha", "visit").length >= 0 && !W.mineOf("n-noha").visit, "other doctors are not affected");
  W.resetMine(doc, "visit");
  assert.deepEqual(W.idsFor(doc, "visit"), def);
  store["tamargi.widgets.mine." + doc] = "{broken";
  assert.deepEqual(W.idsFor(doc, "visit"), def, "broken storage is ignored");
  W.resetMine(doc);
});
