// Prescription safety checks (assets/rx-safety.js): one test per rule family, plus the J10 scenario.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/drug-directory.js");
await import("../assets/rx-safety.js");
const S = globalThis.TamargiRxSafety;
const D = globalThis.TamargiData;
const today = D.today;
const adult = (o) => Object.assign({ dob: "1985-01-01", sex: "M", allergies: [], chronic: [], activeMeds: [] }, o || {});
const run = (lines, patient) => S.check({ lines, patient, today });
const find = (r, kind, level) => r.filter((x) => x.kind === kind && (!level || x.level === level));

test("contract: level, kind, ar, en, drugs, source {label, url}", () => {
  const r = run([{ drugId: "augmentin-1g", name: "Augmentin 1 g" }], adult({ allergies: [{ ar: "بنسلين", en: "Penicillin" }] }));
  assert.ok(r.length);
  for (const x of r) {
    assert.ok(["stop", "warn", "info"].includes(x.level));
    assert.ok(["allergy", "interaction", "duplicate", "elderly", "pregnancy", "renal"].includes(x.kind));
    assert.ok(x.ar && x.en && Array.isArray(x.drugs) && x.source && /^https:\/\//.test(x.source.url));
  }
  assert.deepEqual(run([], adult()), []);
});

test("allergy: penicillin class (by product, by typed name, by ingredient)", () => {
  const p = adult({ allergies: [{ ar: "بنسلين", en: "Penicillin" }] });
  assert.equal(find(run([{ drugId: "hibiotic-1g", name: "Hibiotic 1 g" }], p), "allergy", "stop").length, 1);
  assert.equal(find(run([{ name: "Megamox 625 mg" }], p), "allergy", "stop").length, 1);
  assert.equal(find(run([{ name: "x", ingredient: "amoxicillin + clavulanate" }], p), "allergy", "stop").length, 1);
  const ceph = run([{ drugId: "zinnat-500", name: "Zinnat 500 mg" }], p);
  assert.equal(find(ceph, "allergy", "info").length, 1, "cephalosporin cross-reactivity is info");
  assert.equal(find(run([{ drugId: "xithrone-500", name: "Xithrone" }], p), "allergy").length, 0);
});

test("allergy: sulfa (antibiotic stop, non-antibiotic info) and NSAID", () => {
  const s = adult({ allergies: [{ ar: "سلفا", en: "Sulfa" }] });
  assert.equal(find(run([{ drugId: "septrin-480", name: "Septrin" }], s), "allergy", "stop").length, 1);
  assert.equal(find(run([{ drugId: "lasix-40", name: "Lasix" }], s), "allergy", "info").length, 1);
  const n = adult({ allergies: [{ ar: "مسكنات", en: "NSAIDs" }] });
  for (const id of ["brufen-400", "cataflam-50", "profenid-100", "rivo-320"]) assert.equal(find(run([{ drugId: id, name: id }], n), "allergy", "stop").length, 1, id);
  assert.equal(find(run([{ drugId: "aspocid-75", name: "Aspocid 75" }], n), "allergy", "warn").length, 1, "low-dose aspirin = warn");
  assert.equal(find(run([{ drugId: "panadol-500", name: "Panadol" }], n), "allergy").length, 0);
});

test("duplicates: same ingredient twice, two NSAIDs, two PPIs, two anticoagulants", () => {
  assert.ok(find(run([{ drugId: "augmentin-1g", name: "Augmentin" }, { drugId: "hibiotic-1g", name: "Hibiotic" }], adult()), "duplicate").length >= 1);
  assert.equal(find(run([{ drugId: "brufen-400", name: "Brufen" }, { drugId: "cataflam-50", name: "Cataflam" }], adult()), "duplicate", "warn").length, 1);
  assert.equal(find(run([{ drugId: "nexium-40", name: "Nexium" }, { drugId: "controloc-40", name: "Controloc" }], adult()), "duplicate", "warn").length, 1);
  assert.equal(find(run([{ drugId: "marevan-5", name: "Marevan" }, { drugId: "xarelto-20", name: "Xarelto" }], adult()), "duplicate", "stop").length, 1);
  assert.equal(find(run([{ drugId: "concor-am-5-5", name: "Concor AM" }, { drugId: "norvasc-5", name: "Norvasc" }], adult()), "duplicate").length, 1);
});

test("interactions: warfarin with NSAID / aspirin / metronidazole / macrolide", () => {
  const w = { drugId: "marevan-5", name: "Marevan 5 mg" };
  assert.equal(find(run([w, { drugId: "brufen-400", name: "Brufen" }], adult()), "interaction", "stop").length, 1);
  assert.equal(find(run([w, { drugId: "aspocid-75", name: "Aspocid" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([w, { drugId: "flagyl-500", name: "Flagyl" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([w, { drugId: "klacid-500", name: "Klacid" }], adult()), "interaction", "warn").length, 1);
});

test("interactions: DOAC + NSAID, clopidogrel + omeprazole, ACEi/ARB + spironolactone/K, clarithromycin + statins, sildenafil + nitrates", () => {
  assert.equal(find(run([{ drugId: "eliquis-5", name: "Eliquis" }, { drugId: "celebrex-200", name: "Celebrex" }], adult()), "interaction", "stop").length, 1);
  assert.equal(find(run([{ drugId: "plavix-75", name: "Plavix" }, { drugId: "risek-20", name: "Risek" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([{ drugId: "plavix-75", name: "Plavix" }, { drugId: "controloc-40", name: "Controloc" }], adult()), "interaction").length, 0, "pantoprazole is fine");
  assert.equal(find(run([{ drugId: "tritace-5", name: "Tritace" }, { drugId: "aldactone-25", name: "Aldactone" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([{ drugId: "tareg-80", name: "Tareg" }, { drugId: "slowk-600", name: "Slow-K" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([{ drugId: "klacid-500", name: "Klacid" }, { drugId: "zocor-20", name: "Zocor" }], adult()), "interaction", "stop").length, 1);
  assert.equal(find(run([{ drugId: "klacid-500", name: "Klacid" }, { drugId: "lipitor-40", name: "Lipitor" }], adult()), "interaction", "warn").length, 1);
  assert.equal(find(run([{ drugId: "viagra-50", name: "Viagra" }, { drugId: "imdur-60", name: "Imdur" }], adult()), "interaction", "stop").length, 1);
});

test("interactions include the patient's regular medicines, not renewed ones twice", () => {
  const p = adult({ activeMeds: [{ ingredient: "warfarin", brand: "Marevan", strength: "5 mg", chronic: true, since: "2025-01-01", until: null }] });
  const r = run([{ drugId: "cataflam-50", name: "Cataflam" }], p);
  assert.equal(find(r, "interaction", "stop").length, 1);
  assert.match(find(r, "interaction")[0].en, /regular medicine/);
  assert.equal(find(run([{ drugId: "marevan-5", name: "Marevan 5 mg" }], p), "duplicate").length, 0, "renewing a regular medicine is not a duplicate");
});

test("renal: metformin by eGFR (stop < 30, warn 30-44) and NSAIDs in CKD", () => {
  const m = [{ drugId: "glucophage-500", name: "Glucophage" }];
  assert.equal(find(run(m, adult({ egfr: 25 })), "renal", "stop").length, 1);
  assert.equal(find(run(m, adult({ egfr: 38 })), "renal", "warn").length, 1);
  assert.equal(find(run(m, adult({ egfr: 75 })), "renal").length, 0);
  assert.equal(find(run([{ drugId: "brufen-400", name: "Brufen" }], adult({ egfr: 50 })), "renal", "warn").length, 1);
  assert.equal(S.egfr(2.1, 78, "M"), 32);
  assert.equal(S.egfr(0.8, 40, "F"), 95);
});

test("elderly (Beers 2023): long-acting sulfonylurea, benzodiazepines, first-generation antihistamines, NSAIDs, PPI > 8 weeks", () => {
  const old = adult({ dob: "1950-01-01" });
  for (const id of ["daonil-5", "amaryl-2", "valium-5", "rivotril-0.5", "xanax-0.25", "avil-25", "atarax-25", "brufen-400"]) assert.equal(find(run([{ drugId: id, name: id }], old), "elderly", "warn").length, 1, id);
  assert.equal(find(run([{ drugId: "nexium-40", name: "Nexium", dur: "مستمر" }], old), "elderly", "info").length, 1);
  assert.equal(find(run([{ drugId: "nexium-40", name: "Nexium", dur: "١٤ يوم" }], old), "elderly").length, 0);
  assert.equal(find(run([{ drugId: "daonil-5", name: "Daonil" }], adult()), "elderly").length, 0, "not under 65");
});

test("pregnancy: ACEi / warfarin stop, NSAID stop from 20 weeks, statin warn, favourite tag warn", () => {
  const preg = adult({ sex: "F", pregnant: true, pregnancy: { lmp: "2026-05-01" } });
  assert.equal(find(run([{ drugId: "capoten-25", name: "Capoten" }], preg), "pregnancy", "stop").length, 1);
  assert.equal(find(run([{ drugId: "marevan-5", name: "Marevan" }], preg), "pregnancy", "stop").length, 1);
  assert.equal(find(run([{ drugId: "brufen-400", name: "Brufen" }], preg), "pregnancy", "stop").length, 1);
  assert.equal(find(run([{ drugId: "lipitor-20", name: "Lipitor" }], preg), "pregnancy", "warn").length, 1);
  assert.equal(find(run([{ name: "Differin 0.1% gel", preg: true }], preg), "pregnancy", "warn").length, 1);
  assert.equal(find(run([{ drugId: "panadol-500", name: "Panadol" }], preg), "pregnancy").length, 0);
});

test("J10: Cataflam for Saad (n-p23, 78, AF on apixaban, CKD) = interaction stop + elderly warning", () => {
  const p = Object.assign({}, D.patient("n-p23"), { scr: 2.1 });
  const r = run([{ drugId: "cataflam-50", name: "Cataflam 50 mg" }], p);
  assert.equal(r[0].level, "stop");
  assert.ok(find(r, "interaction", "stop").some((x) => /apixaban|DOAC/i.test(x.en)));
  assert.equal(find(r, "elderly", "warn").length, 1);
  assert.equal(find(r, "renal", "warn").length, 1);
  const s = S.summary(r); assert.ok(s.stop >= 1 && s.warn >= 2);
});

test("rulesFor lists the interactions of an ingredient", () => {
  assert.ok(S.rulesFor("apixaban").some((r) => r.level === "stop"));
  assert.ok(S.rulesFor("sildenafil").length >= 1);
});

test("same ingredient as a regular medicine at another strength; warfarin with co-trimoxazole / quinolones; trimethoprim and potassium", () => {
  const saad = adult({ dob: "1948-03-02", activeMeds: [{ ingredient: "bisoprolol", brand: "Concor", strength: "2.5 mg", chronic: true, since: "2024-01-01", until: null }] });
  const dup = find(run([{ drugId: "concor-5", name: "Concor 5 mg" }], saad), "duplicate", "warn");
  assert.equal(dup.length, 1); assert.match(dup[0].en, /bisoprolol/);
  assert.equal(find(run([{ name: "Concor 2.5 mg", ingredient: "bisoprolol" }], saad), "duplicate").length, 0, "same strength = renewal");
  const warf = adult({ activeMeds: [{ ingredient: "warfarin", brand: "Marevan", strength: "5 mg", chronic: true }] });
  assert.equal(find(run([{ drugId: "septrin-480", name: "Septrin" }], warf), "interaction", "stop").length, 1);
  assert.equal(find(run([{ name: "Ciprobay 500 mg", ingredient: "ciprofloxacin" }], warf), "interaction", "warn").length, 1);
  const acei = adult({ activeMeds: [{ ingredient: "captopril", brand: "Capoten", strength: "25 mg", chronic: true }] });
  assert.equal(find(run([{ drugId: "septrin-480", name: "Septrin" }], acei), "interaction", "warn").length, 1);
  assert.ok(S.rulesFor("trimethoprim").length >= 3);
});

test("allergy text by brand or member name: Augmentin, ampicillin, ceftriaxone", () => {
  assert.equal(find(run([{ drugId: "hibiotic-1g", name: "Hibiotic 1 g" }], adult({ allergies: [{ ar: "أوجمنتين", en: "Augmentin" }] })), "allergy", "stop").length, 1);
  assert.equal(find(run([{ name: "Megamox 625 mg" }], adult({ allergies: [{ en: "Ampicillin" }] })), "allergy", "stop").length, 1);
  assert.equal(find(run([{ name: "Suprax 400 mg", ingredient: "cefixime" }], adult({ allergies: [{ en: "Ceftriaxone" }] })), "allergy", "stop").length, 1);
});

test("Congestal carries chlorpheniramine: first-generation antihistamine warning at 65+", () => {
  const r = run([{ drugId: "congestal", name: "Congestal" }], adult({ dob: "1950-01-01" }));
  assert.equal(find(r, "elderly", "warn").length, 1);
});
