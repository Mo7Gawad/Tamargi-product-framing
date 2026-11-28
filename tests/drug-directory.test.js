// Sample drug directory (assets/drug-directory.js): size, search (Arabic / Latin / typos), alternatives, contract.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/drug-directory.js");
const T = globalThis.TamargiDrugs;
const D = globalThis.TamargiData;
const brands = (list) => list.map((x) => x.brand);

test("sample size and label", () => {
  const c = T.count();
  assert.ok(c.products >= 120, "products " + c.products);
  assert.ok(c.ingredients >= 45, "ingredients " + c.ingredients);
  assert.match(T.LABEL.ar, /دليل أدوية تجريبي \(عينة\) — مش مرجع رسمي/);
});

test("every product is well formed and its ingredients are known", () => {
  const ids = new Set();
  for (const p of T.all()) {
    assert.ok(!ids.has(p.id), "duplicate id " + p.id); ids.add(p.id);
    for (const k of ["id", "brand", "brandAr", "strength", "form"]) assert.ok(p[k], p.id + " missing " + k);
    assert.ok(T.FORMS[p.form], p.id + " unknown form " + p.form);
    assert.ok(Array.isArray(p.ingredient) && p.ingredient.length, p.id + " ingredient");
    for (const g of p.ingredient) { assert.equal(g, g.toLowerCase(), p.id + " INN lowercase"); assert.ok(T.ingredient(g), p.id + " unknown ingredient " + g); }
    assert.ok(/[؀-ۿ]/.test(p.brandAr), p.id + " Arabic name");
  }
});

test("search returns the public contract shape", () => {
  const r = T.search("panadol", { limit: 3 });
  assert.ok(r.length >= 1 && r.length <= 3);
  for (const k of ["id", "brand", "brandAr", "ingredient", "strength", "form", "company", "otc"]) assert.ok(k in r[0], k);
});

test("Augmentin is found by Arabic, Latin prefix, ingredient and with a typo", () => {
  for (const q of ["اوجمنتين", "أوجمنتين", "augm", "AUGMENTIN", "augmntin"]) {
    const r = brands(T.search(q, { limit: 6 }));
    assert.ok(r.includes("Augmentin 1 g"), q + " -> " + r.join(", "));
    assert.ok(r.includes("Augmentin 625 mg"), q);
    assert.ok(r.some((b) => /Augmentin 457/.test(b)), q);
  }
  const amoxi = brands(T.search("amoxi", { limit: 12 }));
  assert.ok(amoxi.includes("Augmentin 1 g") && amoxi.includes("Hibiotic 1 g") && amoxi.includes("Megamox 1 g"), amoxi.join(", "));
  assert.equal(T.search("أموكسيسيلين", { limit: 20 }).every((p) => p.ingredient.includes("amoxicillin")), true);
});

test("a strength after the name narrows the list", () => {
  assert.equal(T.search("concor 5", { limit: 1 })[0].id, "concor-5");
  assert.equal(T.search("augmentin 625", { limit: 1 })[0].id, "augmentin-625");
});

test("filters: form, OTC, chronic", () => {
  assert.ok(T.search("", { limit: 200, form: "liquid" }).every((p) => p.form === "syrup" || p.form === "susp"));
  assert.ok(T.search("", { limit: 200, otc: true }).every((p) => p.otc));
  assert.ok(T.search("", { limit: 200, chronic: true }).every((p) => p.chronic));
  assert.deepEqual(T.search("zzzzqqq"), []);
});

test("alternatives = same ingredients + strength + form group, other brands", () => {
  assert.deepEqual(brands(T.alternatives("augmentin-1g")).sort(), ["Curam 1 g", "Hibiotic 1 g", "Megamox 1 g"]);
  assert.deepEqual(brands(T.alternatives("augmentin-457")).sort(), ["Hibiotic 457 mg/5 ml suspension", "Megamox 457 mg/5 ml suspension"]);
  assert.ok(T.alternatives("glucophage-500").some((p) => p.id === "cidophage-500"));
  assert.ok(T.alternatives("augmentin-1g").every((p) => !/Augmentin/.test(p.brand)));
  assert.deepEqual(T.alternatives("nope"), []);
});

test("match() and fromMed() map free text and regular medicines to products", () => {
  assert.equal(T.match("Augmentin 457 mg/5 ml susp.").id, "augmentin-457");
  assert.equal(T.match("Concor 5 mg").id, "concor-5");
  assert.equal(T.match("Something unknown"), null);
  for (const m of D.patient("n-p23").activeMeds) {
    const p = T.fromMed(m);
    assert.ok(p && p.ingredient.includes(m.ingredient), m.brand + " -> " + (p && p.id));
  }
});

test("default line and helpers", () => {
  const l = T.defaultLine("augmentin-1g");
  assert.equal(l.dose, "قرص"); assert.equal(l.freq, "كل ١٢ ساعة");
  assert.equal(T.ingredientText(T.get("augmentin-1g"), "en"), "Amoxicillin + Clavulanic acid");
  assert.equal(T.mgOf("cetal-syr-120"), 24);
  assert.equal(T.norm("أوجمنتين"), "اوجمنتين");
});
