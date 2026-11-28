/* Tamargi prototype — prescription safety checks (window.TamargiRxSafety).
   check({lines, patient, today}) -> [{level, kind, ar, en, drugs, source, key}] sorted stop > warn > info.
     lines:   [{drugId?, name, ingredient? (string "a + b" or [INN]), dur?, chronic?}]  (the Rx being written)
     patient: a demo-data patient (allergies [{ar,en}], chronic, activeMeds, dob/age, sex, pregnant / pregnancy)
              plus optional egfr (ml/min/1.73m²) or scr (creatinine, mg/dL) to compute it.
   A SAMPLE rule set for the prototype, each rule with its source. It does not replace a full
   interaction database; it is a decision aid and the doctor decides.
   Pure logic, no DOM. Uses window.TamargiDrugs (drug-directory.js) when it is loaded. */
(function (root) {
  "use strict";

  var SRC = {
    beers: { label: "AGS Beers Criteria 2023", url: "https://doi.org/10.1111/jgs.18372" },
    bnf: { label: "BNF — interactions", url: "https://bnf.nice.org.uk/interactions/" },
    bnfPen: { label: "BNF — penicillins (allergy and cross-sensitivity)", url: "https://bnf.nice.org.uk/treatment-summaries/penicillins/" },
    sulfa: { label: "Strom et al., NEJM 2003 — sulfonamide cross-reactivity", url: "https://doi.org/10.1056/NEJMoa025451" },
    kdigoDm: { label: "KDIGO 2022 — diabetes management in CKD", url: "https://kdigo.org/guidelines/diabetes-ckd/" },
    kdigoCkd: { label: "KDIGO 2024 — CKD evaluation and management", url: "https://kdigo.org/guidelines/ckd-evaluation-and-management/" },
    fdaMet: { label: "FDA 2016 — metformin and kidney function", url: "https://www.fda.gov/drugs/drug-safety-and-availability/fda-drug-safety-communication-fda-revises-warnings-regarding-use-diabetes-medicine-metformin-certain" },
    fdaSimva: { label: "FDA 2011 — simvastatin restrictions", url: "https://www.fda.gov/drugs/drug-safety-and-availability/fda-drug-safety-communication-new-restrictions-contraindications-and-dose-limitations-zocor-simvastatin" },
    fdaNsaidPreg: { label: "FDA 2020 — NSAIDs at 20 weeks of pregnancy or later", url: "https://www.fda.gov/drugs/drug-safety-and-availability/fda-recommends-avoiding-use-nsaids-pregnancy-20-weeks-or-later-because-they-can-result-low-amniotic-fluid" },
    fdaClopi: { label: "BNF — clopidogrel interactions (Plavix label: avoid omeprazole/esomeprazole)", url: "https://bnf.nice.org.uk/interactions/clopidogrel/" },
    fdaPde5: { label: "BNF — sildenafil interactions (label: contraindicated with nitrates)", url: "https://bnf.nice.org.uk/interactions/sildenafil/" },
    preg: { label: "BNF — prescribing in pregnancy", url: "https://bnf.nice.org.uk/medicines-guidance/prescribing-in-pregnancy/" }
  };
  var AID = { ar: "أداة مساعدة للقرار، والقرار للدكتور", en: "Decision aid, the doctor decides" };
  var LEVEL = { stop: 0, warn: 1, info: 2 };

  /* fallback classes when the directory is not loaded (node tests load it; screens load it first) */
  var CLS = {
    paracetamol: ["analgesic"], ibuprofen: ["nsaid"], diclofenac: ["nsaid"], ketoprofen: ["nsaid"], celecoxib: ["nsaid", "cox2"], aspirin: ["aspirin", "antiplatelet"],
    amoxicillin: ["penicillin"], flucloxacillin: ["penicillin"], ampicillin: ["penicillin"], cefuroxime: ["ceph"], cefixime: ["ceph"], ceftriaxone: ["ceph"],
    azithromycin: ["macrolide"], clarithromycin: ["macrolide", "strong-cyp3a4-inhibitor"], erythromycin: ["macrolide", "strong-cyp3a4-inhibitor"],
    metronidazole: ["nitroimidazole"], sulfamethoxazole: ["sulfa-antibiotic"], omeprazole: ["ppi", "cyp2c19-inhibitor"], esomeprazole: ["ppi", "cyp2c19-inhibitor"], pantoprazole: ["ppi"], lansoprazole: ["ppi"],
    captopril: ["acei"], ramipril: ["acei"], perindopril: ["acei"], lisinopril: ["acei"], enalapril: ["acei"], losartan: ["arb"], valsartan: ["arb"], candesartan: ["arb"],
    spironolactone: ["k-sparing"], eplerenone: ["k-sparing"], "potassium chloride": ["potassium"], furosemide: ["loop", "sulfonamide-nonantibiotic"], hydrochlorothiazide: ["thiazide", "sulfonamide-nonantibiotic"],
    atorvastatin: ["statin", "statin-3a4"], simvastatin: ["statin", "statin-3a4"], rosuvastatin: ["statin"], clopidogrel: ["antiplatelet", "p2y12"],
    warfarin: ["anticoagulant", "vka"], apixaban: ["anticoagulant", "doac"], rivaroxaban: ["anticoagulant", "doac"], dabigatran: ["anticoagulant", "doac"], edoxaban: ["anticoagulant", "doac"],
    sildenafil: ["pde5"], tadalafil: ["pde5"], "isosorbide mononitrate": ["nitrate"], "isosorbide dinitrate": ["nitrate"], "glyceryl trinitrate": ["nitrate"],
    metformin: ["biguanide"], glimepiride: ["sulfonylurea", "su-long"], glibenclamide: ["sulfonylurea", "su-long"], gliclazide: ["sulfonylurea"],
    diazepam: ["benzodiazepine", "benzo-long"], clonazepam: ["benzodiazepine", "benzo-long"], alprazolam: ["benzodiazepine"], lorazepam: ["benzodiazepine"],
    pheniramine: ["antihistamine-1st"], chlorpheniramine: ["antihistamine-1st"], hydroxyzine: ["antihistamine-1st"], diphenhydramine: ["antihistamine-1st"], promethazine: ["antihistamine-1st"],
    doxycycline: ["tetracycline"], trimethoprim: ["trimethoprim"], ciprofloxacin: ["quinolone"], levofloxacin: ["quinolone"], bisoprolol: ["beta-blocker"]
  };
  var PREG = { warfarin: "stop", captopril: "stop", ramipril: "stop", perindopril: "stop", lisinopril: "stop", losartan: "stop", valsartan: "stop",
    atorvastatin: "warn", simvastatin: "warn", rosuvastatin: "warn", doxycycline: "warn", ibuprofen: "nsaid", diclofenac: "nsaid", ketoprofen: "nsaid", celecoxib: "nsaid",
    alprazolam: "warn", diazepam: "warn", clonazepam: "warn", spironolactone: "warn", sulfamethoxazole: "warn", trimethoprim: "warn", apixaban: "warn", rivaroxaban: "warn" };
  var SYN = { clavulanate: "clavulanic acid", "co-amoxiclav": "amoxicillin", hyoscine: "hyoscine butylbromide", ors: "oral rehydration salts", "vitamin d": "cholecalciferol",
    "diclofenac gel": "diclofenac", acetaminophen: "paracetamol", glyburide: "glibenclamide", nitroglycerin: "glyceryl trinitrate", "co-trimoxazole": "sulfamethoxazole", salbutamol: "salbutamol" };

  function an(n) { return String(n).replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; }); }
  function drugs() { return root.TamargiDrugs || null; }
  function low(s) { return String(s == null ? "" : s).toLowerCase().trim(); }
  function splitIng(x) {
    var a = Array.isArray(x) ? x : String(x || "").split(/\s*\+\s*/);
    return a.map(function (s) { s = low(s); return SYN[s] || s; }).filter(Boolean);
  }
  function classesOf(inn) {
    var T = drugs(), info = T && T.ingredient(inn);
    return info ? info.cls : (CLS[inn] || []);
  }
  function mgFromText(s) { var m = /(\d+(?:\.\d+)?)\s*mg/i.exec(String(s || "")); return m ? +m[1] : null; }
  /* a line -> {name, ings[], cls{}, mg, long, src: "line"|"active", product} */
  function resolve(l, src) {
    var T = drugs(), p = null, ings = [];
    if (l.drugId && T) p = T.get(l.drugId);
    if (p) ings = p.ingredient.slice();
    else if (l.ingredient && (Array.isArray(l.ingredient) ? l.ingredient.length : String(l.ingredient).trim())) ings = splitIng(l.ingredient);
    else if (T && l.name) { p = T.match(l.name); if (p) ings = p.ingredient.slice(); }
    var cls = {};
    ings.forEach(function (g) { classesOf(g).forEach(function (c) { cls[c] = true; }); });
    var mg = (p && p.mg) || mgFromText(l.name) || mgFromText(l.strength) || (p ? mgFromText(p.strength) : null);
    var dur = String(l.dur || ""), long = !!l.chronic || /مستمر|شهر|ongoing|month/i.test(dur);
    return { name: l.name || (p ? p.brand : ings.join(" + ")), ings: ings, cls: cls, mg: mg, long: long, since: l.since || null, src: src, preg: !!l.preg, fam: l.fam || l.cls || null };
  }
  function has(r, x) { return r.ings.indexOf(x) !== -1 || !!r.cls[x]; }
  function isNsaid(r) { return !!r.cls.nsaid || (has(r, "aspirin") && r.mg != null && r.mg >= 300) || (r.fam === "nsaid" && !has(r, "aspirin")); }
  function isAnalgesicAspirin(r) { return has(r, "aspirin") && r.mg != null && r.mg >= 300; }

  /* ---------- patient facts ---------- */
  function ageOf(p, today) {
    if (typeof p.age === "number" && !p.dob) return p.age;
    if (p.dob) {
      var t = today ? new Date(today + "T00:00:00") : new Date(), d = new Date(p.dob + "T00:00:00");
      var y = t.getFullYear() - d.getFullYear(); if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) y--;
      return y;
    }
    return typeof p.age === "number" ? p.age : null;
  }
  /* CKD-EPI 2021 (race-free): 142 × min(Scr/κ,1)^α × max(Scr/κ,1)^-1.200 × 0.9938^age × 1.012 [female] */
  function egfr(scr, age, sex) {
    if (!(scr > 0) || !(age > 0)) return null;
    var f = sex === "F", k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302, r = scr / k;
    return Math.round(142 * Math.pow(Math.min(r, 1), a) * Math.pow(Math.max(r, 1), -1.2) * Math.pow(0.9938, age) * (f ? 1.012 : 1));
  }
  function allergyClasses(p) {
    var out = {};
    (p.allergies || []).forEach(function (a) {
      var t = low((a && (a.en || a.ar)) || a);
      if (/penicil|amoxi|ampi|augment|clav|cloxa|بنسلين|أموكس|أوجمنتين|اوجمنتين/.test(t)) out.penicillin = a;
      if (/cephal|cef|سيفال|سيف/.test(t)) out.ceph = a;
      if (/sulfa|sulpha|sulfon|سلفا/.test(t)) out.sulfa = a;
      if (/nsaid|ibuprofen|aspirin|diclofenac|مسكن|أسبرين/.test(t)) out.nsaid = a;
      if (/macrolide|azithro|clarithro|erythro/.test(t)) out.macrolide = a;
      if (/quinolone|cipro|levoflox/.test(t)) out.quinolone = a;
    });
    return out;
  }
  function isPregnant(p) { return !!(p.pregnant || (p.pregnancy && p.pregnant !== false && p.pregnancy.lmp)); }
  function gaWeeks(p, today) {
    if (!p.pregnancy || !p.pregnancy.lmp) return null;
    var t = today ? new Date(today + "T00:00:00") : new Date();
    return Math.floor((t - new Date(p.pregnancy.lmp + "T00:00:00")) / 864e5 / 7);
  }

  /* ---------- interaction pairs (also listed on the drug directory page) ---------- */
  var PAIRS = [
    { a: "vka", b: "nsaid", level: "stop", ar: "خطر نزيف: الوارفارين مع مسكن NSAID بيزوّد النزيف، خصوصًا في المعدة. استخدم باراسيتامول بداله.", en: "Bleeding risk: warfarin with an NSAID raises bleeding, especially from the stomach. Use paracetamol instead.", src: "bnf" },
    { a: "vka", b: "aspirin", level: "warn", ar: "الوارفارين مع الأسبرين بيزوّد خطر النزيف. اكتبهم مع بعض بس لو في سبب قلب واضح.", en: "Warfarin with aspirin raises bleeding risk. Combine only for a clear cardiac reason.", src: "bnf" },
    { a: "vka", b: "nitroimidazole", level: "warn", ar: "الميترونيدازول بيرفع سيولة الوارفارين (INR). قلّل الجرعة أو اعمل INR بعد ٣–٥ أيام.", en: "Metronidazole raises the warfarin effect (INR). Reduce the dose or check INR in 3–5 days.", src: "bnf" },
    { a: "vka", b: "sulfa-antibiotic", level: "stop", ar: "الوارفارين مع السبترين (كوتريموكسازول) بيرفع السيولة (INR) جامد وخطر نزيف. تجنّبه واختار مضاد تاني، ولو لازم قلّل الجرعة واعمل INR بعد ٣–٥ أيام.", en: "Warfarin with co-trimoxazole raises INR sharply (bleeding risk). Avoid and choose another antibiotic; if it must be used, reduce the dose and check INR in 3–5 days.", src: "bnf" },
    { a: "vka", b: "quinolone", level: "warn", ar: "الكينولون (سيبروفلوكساسين / ليفوفلوكساسين) ممكن يرفع INR مع الوارفارين. اعمل INR بعد ٣–٥ أيام.", en: "Quinolones (ciprofloxacin / levofloxacin) can raise INR with warfarin. Check INR in 3–5 days.", src: "bnf" },
    { a: "acei", b: "trimethoprim", level: "warn", ar: "خطر ارتفاع البوتاسيوم: تراي ميثوبريم (في السبترين) مع مثبط ACE. حلّل بوتاسيوم لو المريض كبير أو عنده قصور كلى.", en: "Hyperkalaemia risk: trimethoprim (in co-trimoxazole) with an ACE inhibitor. Check potassium in older patients or CKD.", src: "bnf" },
    { a: "arb", b: "trimethoprim", level: "warn", ar: "خطر ارتفاع البوتاسيوم: تراي ميثوبريم (في السبترين) مع ARB. حلّل بوتاسيوم لو المريض كبير أو عنده قصور كلى.", en: "Hyperkalaemia risk: trimethoprim (in co-trimoxazole) with an ARB. Check potassium in older patients or CKD.", src: "bnf" },
    { a: "k-sparing", b: "trimethoprim", level: "warn", ar: "خطر ارتفاع البوتاسيوم: تراي ميثوبريم (في السبترين) مع سبيرونولاكتون. حلّل بوتاسيوم خلال أيام.", en: "Hyperkalaemia risk: trimethoprim (in co-trimoxazole) with spironolactone. Check potassium within days.", src: "bnf" },
    { a: "vka", b: "macrolide", level: "warn", ar: "الماكروليد ممكن يرفع INR مع الوارفارين. تابع التحليل.", en: "Macrolides can raise INR with warfarin. Monitor INR.", src: "bnf" },
    { a: "doac", b: "nsaid", level: "stop", ar: "خطر نزيف: مضاد التجلط (أبيكسابان / ريفاروكسابان) مع مسكن NSAID. استخدم باراسيتامول بداله.", en: "Bleeding risk: a DOAC (apixaban / rivaroxaban) with an NSAID. Use paracetamol instead.", src: "bnf" },
    { a: "doac", b: "aspirin", level: "warn", ar: "مضاد التجلط مع الأسبرين بيزوّد النزيف. راجع هل الأسبرين لازم.", en: "A DOAC with aspirin raises bleeding. Check whether aspirin is still needed.", src: "bnf" },
    { a: "anticoagulant", b: "p2y12", level: "warn", ar: "مضاد تجلط مع كلوبيدوجريل: خطر نزيف عالي. المدة لازم تكون محددة.", en: "Anticoagulant with clopidogrel: high bleeding risk. Keep the combination time-limited.", src: "bnf" },
    { a: "p2y12", b: "cyp2c19-inhibitor", level: "warn", ar: "الأوميبرازول / الإيزوميبرازول بيقللوا مفعول البلافيكس. لو محتاج مثبط حموضة استخدم بانتوبرازول.", en: "Omeprazole / esomeprazole reduce clopidogrel's effect. If a PPI is needed, use pantoprazole.", src: "fdaClopi" },
    { a: "acei", b: "k-sparing", level: "warn", ar: "خطر ارتفاع البوتاسيوم: مثبط ACE مع سبيرونولاكتون. حلّل بوتاسيوم ووظائف كلى خلال أسبوع.", en: "Hyperkalaemia risk: ACE inhibitor with spironolactone. Check potassium and creatinine within a week.", src: "bnf" },
    { a: "arb", b: "k-sparing", level: "warn", ar: "خطر ارتفاع البوتاسيوم: ARB مع سبيرونولاكتون. حلّل بوتاسيوم ووظائف كلى خلال أسبوع.", en: "Hyperkalaemia risk: ARB with spironolactone. Check potassium and creatinine within a week.", src: "bnf" },
    { a: "acei", b: "potassium", level: "warn", ar: "خطر ارتفاع البوتاسيوم: مثبط ACE مع أقراص بوتاسيوم.", en: "Hyperkalaemia risk: ACE inhibitor with potassium supplements.", src: "bnf" },
    { a: "arb", b: "potassium", level: "warn", ar: "خطر ارتفاع البوتاسيوم: ARB مع أقراص بوتاسيوم.", en: "Hyperkalaemia risk: ARB with potassium supplements.", src: "bnf" },
    { a: "acei", b: "arb", level: "warn", ar: "مثبط ACE مع ARB مع بعض: مش موصى بيه (كلى وبوتاسيوم).", en: "ACE inhibitor with an ARB: not recommended (kidney injury, potassium).", src: "kdigoCkd" },
    { a: "strong-cyp3a4-inhibitor", b: "simvastatin", level: "stop", ar: "ممنوع: الكلاريثرومايسين مع السيمفاستاتين (خطر تكسير العضلات). وقّف الستاتين أيام المضاد أو استخدم أزيثرومايسين.", en: "Contraindicated: clarithromycin with simvastatin (rhabdomyolysis). Pause the statin or use azithromycin.", src: "fdaSimva" },
    { a: "strong-cyp3a4-inhibitor", b: "atorvastatin", level: "warn", ar: "الكلاريثرومايسين بيرفع مستوى الأتورفاستاتين. ما تزيدش عن ٢٠ مجم أو وقّفه أيام المضاد.", en: "Clarithromycin raises atorvastatin levels. Keep it at 20 mg or less, or pause it during the course.", src: "bnf" },
    { a: "pde5", b: "nitrate", level: "stop", ar: "ممنوع: السيلدينافيل مع النترات بيعمل هبوط حاد في الضغط.", en: "Contraindicated: sildenafil with a nitrate causes severe hypotension.", src: "fdaPde5" }
  ];

  /* ---------- the check ---------- */
  function check(o) {
    o = o || {};
    var p = o.patient || {}, today = o.today || null, out = [], seen = {};
    function add(level, kind, ar, en, names, src) {
      var key = kind + ":" + names.slice().sort().join("|") + ":" + (ar.length % 97);
      if (seen[key]) return; seen[key] = true;
      out.push({ level: level, kind: kind, ar: ar, en: en, drugs: names, source: SRC[src] || src, key: key });
    }
    var lines = (o.lines || []).map(function (l) { return resolve(l, "line"); });
    var lineIngs = {};
    lines.forEach(function (r) { r.ings.forEach(function (g) { lineIngs[g] = true; }); });
    /* the patient's regular medicines count too, except those renewed on this Rx */
    var active = (p.activeMeds || []).filter(function (m) { return (!m.until || !today || m.until >= today) && !lineIngs[m.ingredient]; })
      .map(function (m) { return resolve({ name: m.brand + " " + (m.strength || ""), ingredient: [m.ingredient], strength: m.strength, chronic: m.chronic, since: m.since }, "active"); });
    var all = lines.concat(active);
    var age = ageOf(p, today);
    var gfr = typeof p.egfr === "number" ? p.egfr : (p.scr ? egfr(p.scr, age, p.sex) : null);

    /* 1. allergy */
    var al = allergyClasses(p);
    lines.forEach(function (r) {
      var pen = has(r, "penicillin") || r.fam === "penicillin";
      if (al.penicillin && pen) add("stop", "allergy", "حساسية بنسلين مسجلة، و" + r.name + " من عائلة البنسلين.", "Penicillin allergy recorded; " + r.name + " is a penicillin.", [r.name], "bnfPen");
      if (al.penicillin && has(r, "ceph")) add("info", "allergy", "حساسية بنسلين: احتمال الحساسية المتبادلة مع السيفالوسبورين قليل. لو الحساسية كانت شديدة (تورم / ضيق نفس) اختار مجموعة تانية.", "Penicillin allergy: cross-reactivity with cephalosporins is low. If the reaction was severe (angioedema, wheeze), choose another class.", [r.name], "bnfPen");
      if (al.ceph && has(r, "ceph")) add("stop", "allergy", "حساسية سيفالوسبورين مسجلة، و" + r.name + " سيفالوسبورين.", "Cephalosporin allergy recorded; " + r.name + " is a cephalosporin.", [r.name], "bnfPen");
      if (al.sulfa && (has(r, "sulfa-antibiotic") || r.fam === "sulfa" && !has(r, "sulfonamide-nonantibiotic") && !has(r, "sulfonylurea"))) add("stop", "allergy", "حساسية سلفا مسجلة، و" + r.name + " مضاد حيوي سلفا.", "Sulfa allergy recorded; " + r.name + " is a sulfonamide antibiotic.", [r.name], "sulfa");
      else if (al.sulfa && (has(r, "sulfonamide-nonantibiotic") || has(r, "sulfonylurea"))) add("info", "allergy", "حساسية سلفا: " + r.name + " سلفوناميد مش مضاد حيوي، والحساسية المتبادلة نادرة. تابع أي طفح.", "Sulfa allergy: " + r.name + " is a non-antibiotic sulfonamide; cross-reactivity is unlikely. Watch for rash.", [r.name], "sulfa");
      if (al.nsaid && isNsaid(r) && !has(r, "cox2")) add("stop", "allergy", "حساسية مسكنات NSAID مسجلة، و" + r.name + " من نفس المجموعة.", "NSAID allergy recorded; " + r.name + " is an NSAID.", [r.name], "bnf");
      else if (al.nsaid && (has(r, "cox2") || (has(r, "aspirin") && !isAnalgesicAspirin(r)))) add("warn", "allergy", "حساسية NSAID: " + r.name + " ممكن يتعمل معاه رد فعل. لو لازم، أول جرعة تحت الملاحظة.", "NSAID allergy: " + r.name + " can still react. If needed, give the first dose under observation.", [r.name], "bnf");
      if (al.macrolide && has(r, "macrolide")) add("stop", "allergy", "حساسية ماكروليد مسجلة، و" + r.name + " ماكروليد.", "Macrolide allergy recorded; " + r.name + " is a macrolide.", [r.name], "bnf");
      if (al.quinolone && has(r, "quinolone")) add("stop", "allergy", "حساسية كينولون مسجلة، و" + r.name + " كينولون.", "Quinolone allergy recorded; " + r.name + " is a quinolone.", [r.name], "bnf");
    });

    /* 2. duplicates: same ingredient twice on the Rx; same class with a regular medicine */
    for (var i = 0; i < lines.length; i++) for (var j = i + 1; j < lines.length; j++) {
      var same = lines[i].ings.filter(function (g) { return lines[j].ings.indexOf(g) !== -1; });
      if (same.length) add("warn", "duplicate", "نفس المادة الفعالة مكتوبة مرتين: " + lines[i].name + " و" + lines[j].name + ".", "Same active ingredient twice: " + lines[i].name + " and " + lines[j].name + ".", [lines[i].name, lines[j].name], "bnf");
    }
    /* same active ingredient as a regular medicine at another strength (the same strength is a renewal) */
    (p.activeMeds || []).forEach(function (m) {
      if (m.until && today && m.until < today) return;
      var inn = low(m.ingredient); inn = SYN[inn] || inn;
      lines.forEach(function (r) {
        if (r.ings.indexOf(inn) === -1) return;
        var amg = mgFromText(m.strength), cur = m.brand + " " + (m.strength || "");
        if (amg != null && r.mg != null && Math.abs(amg - r.mg) > 0.01) add("warn", "duplicate", "المريض بياخد بالفعل " + cur.trim() + " (" + inn + ")، و" + r.name + " نفس المادة بتركيز تاني. لو ده تعديل جرعة، وقّف القديم.", "Already on " + cur.trim() + " (" + inn + "); " + r.name + " is the same ingredient at another strength. If this is a dose change, stop the old one.", [r.name, cur.trim()], "bnf");
      });
    });
    function dupClass(test, level, ar, en) {
      var hit = all.filter(test);
      if (hit.length >= 2 && hit.some(function (r) { return r.src === "line"; })) add(level, "duplicate", ar(hit), en(hit), hit.map(function (r) { return r.name; }), "bnf");
    }
    function names(h) { return h.map(function (r) { return r.name; }).join(" + "); }
    dupClass(function (r) { return isNsaid(r); }, "warn", function (h) { return "مسكنين NSAID مع بعض (" + names(h) + "): نفس المفعول وضعف الضرر على المعدة والكلى."; }, function (h) { return "Two NSAIDs together (" + names(h) + "): no extra benefit, double the stomach and kidney harm."; });
    dupClass(function (r) { return !!r.cls.ppi; }, "warn", function (h) { return "مثبطين حموضة (PPI) مع بعض: " + names(h) + "."; }, function (h) { return "Two proton-pump inhibitors: " + names(h) + "."; });
    dupClass(function (r) { return !!r.cls["antihistamine-1st"]; }, "warn", function (h) { return "مضادين هيستامين قدام مع بعض (" + names(h) + "): نعاس أكتر من غير فايدة زيادة."; }, function (h) { return "Two first-generation antihistamines (" + names(h) + "): more sedation, no extra benefit."; });
    dupClass(function (r) { return !!r.cls.anticoagulant; }, "stop", function (h) { return "مضادين تجلط مع بعض (" + names(h) + "): خطر نزيف شديد."; }, function (h) { return "Two anticoagulants together (" + names(h) + "): severe bleeding risk."; });

    /* 3. interactions: any pair where at least one side is on this Rx */
    for (var a = 0; a < all.length; a++) for (var b = a + 1; b < all.length; b++) {
      var x = all[a], y = all[b];
      if (x.src !== "line" && y.src !== "line") continue;
      PAIRS.forEach(function (rule) {
        function sideA(r) { return rule.a === "nsaid" ? isNsaid(r) : rule.a === "aspirin" ? has(r, "aspirin") : has(r, rule.a); }
        function sideB(r) { return rule.b === "nsaid" ? isNsaid(r) : rule.b === "aspirin" ? has(r, "aspirin") && !isNsaid(r) : has(r, rule.b); }
        if ((sideA(x) && sideB(y)) || (sideA(y) && sideB(x))) {
          var act = x.src === "active" ? x : y.src === "active" ? y : null;
          add(rule.level, "interaction", rule.ar + (act ? " (" + act.name + " من أدوية المريض المستمرة)" : ""), rule.en + (act ? " (" + act.name + " is a regular medicine)" : ""), [x.name, y.name], rule.src);
        }
      });
    }

    /* 4. kidney (eGFR) */
    if (gfr != null) {
      lines.forEach(function (r) {
        if (has(r, "biguanide")) {
          if (gfr < 30) add("stop", "renal", "الميتفورمين ممنوع: eGFR " + an(gfr) + " (أقل من ٣٠).", "Metformin is contraindicated: eGFR " + gfr + " (below 30).", [r.name], "fdaMet");
          else if (gfr < 45) add("warn", "renal", "eGFR " + an(gfr) + ": ما تبدأش ميتفورمين جديد، ولو مستمر خلّي الجرعة بحد أقصى ١٠٠٠ مجم في اليوم وتابع الكلى كل ٣ شهور.", "eGFR " + gfr + ": do not start metformin; if continuing, max 1000 mg a day and kidney checks every 3 months.", [r.name], "kdigoDm");
        }
        if (isNsaid(r)) {
          if (gfr < 30) add("stop", "renal", "مسكن NSAID مع eGFR " + an(gfr) + ": بيقلل وظائف الكلى. ممنوع.", "NSAID with eGFR " + gfr + ": worsens kidney function. Avoid.", [r.name], "kdigoCkd");
          else if (gfr < 60) add("warn", "renal", "مسكن NSAID مع قصور كلى (eGFR " + an(gfr) + "): أقل جرعة لأقصر مدة، ويفضّل باراسيتامول.", "NSAID with CKD (eGFR " + gfr + "): lowest dose for the shortest time; prefer paracetamol.", [r.name], "kdigoCkd");
        }
      });
    }

    /* 5. older adults (65+): AGS Beers 2023 */
    if (age != null && age >= 65) {
      lines.forEach(function (r) {
        if (has(r, "su-long")) add("warn", "elderly", "سن " + an(age) + ": " + r.name + " سلفونيل يوريا طويلة المفعول وبتعمل هبوط سكر شديد في كبار السن. اختار بديل.", "Age " + age + ": " + r.name + " is a long-acting sulfonylurea with a high risk of prolonged hypoglycaemia. Choose an alternative.", [r.name], "beers");
        if (has(r, "benzodiazepine")) add("warn", "elderly", "سن " + an(age) + ": " + r.name + " بنزوديازيبين" + (has(r, "benzo-long") ? " طويل المفعول" : "") + " بيزوّد الدوخة والوقوع والكسور. تجنّبه.", "Age " + age + ": " + r.name + " is a " + (has(r, "benzo-long") ? "long-acting " : "") + "benzodiazepine; raises falls, fractures and confusion. Avoid.", [r.name], "beers");
        if (has(r, "antihistamine-1st")) add("warn", "elderly", "سن " + an(age) + ": " + r.name + " مضاد هيستامين قديم بيعمل نعاس ولخبطة واحتباس بول. استخدم لوراتادين أو فيكسوفينادين.", "Age " + age + ": " + r.name + " is a first-generation antihistamine (sedation, confusion, urinary retention). Prefer loratadine or fexofenadine.", [r.name], "beers");
        if (isNsaid(r)) add("warn", "elderly", "سن " + an(age) + ": تجنّب مسكنات NSAID لفترة طويلة في كبار السن، وخصوصًا مع مضادات التجلط أو قصور الكلى.", "Age " + age + ": avoid long-term NSAIDs in older adults, especially with anticoagulants or CKD.", [r.name], "beers");
        if (r.cls.ppi && (r.long || r.src === "active")) add("info", "elderly", "سن " + an(age) + ": مثبط الحموضة أكتر من ٨ أسابيع. راجع هل لسه محتاجه (كسور، نقص B12، عدوى معوية).", "Age " + age + ": PPI beyond 8 weeks. Review whether still needed (fractures, B12 deficiency, C. difficile).", [r.name], "beers");
      });
      active.forEach(function (r) {
        if (r.cls.ppi && r.since && today && (new Date(today) - new Date(r.since)) / 864e5 > 56) add("info", "elderly", "سن " + an(age) + ": " + r.name + " مستمر من أكتر من ٨ أسابيع. راجع هل لسه محتاجه.", "Age " + age + ": " + r.name + " for more than 8 weeks. Review whether still needed.", [r.name], "beers");
      });
    }

    /* 6. pregnancy */
    if (isPregnant(p)) {
      var ga = gaWeeks(p, today);
      lines.forEach(function (r) {
        var worst = null;
        r.ings.forEach(function (g) { var v = PREG[g]; if (v === "stop") worst = "stop"; else if (v && worst !== "stop") worst = v; });
        if (worst === "stop") add("stop", "pregnancy", r.name + " ممنوع في الحمل (ضرر على الجنين).", r.name + " is contraindicated in pregnancy (fetal harm).", [r.name], "preg");
        else if (worst === "nsaid") add(ga != null && ga >= 20 ? "stop" : "warn", "pregnancy", "مسكن NSAID في الحمل" + (ga != null ? " (الأسبوع " + an(ga) + ")" : "") + ": يتجنّب من الأسبوع ٢٠ (قلة السائل حوالين الجنين). استخدم باراسيتامول.", "NSAID in pregnancy" + (ga != null ? " (week " + ga + ")" : "") + ": avoid from 20 weeks (low amniotic fluid). Use paracetamol.", [r.name], "fdaNsaidPreg");
        else if (worst === "warn") add("warn", "pregnancy", r.name + " يتجنّب في الحمل إلا لو مفيش بديل.", r.name + " should be avoided in pregnancy unless there is no alternative.", [r.name], "preg");
        else if (r.preg) add("warn", "pregnancy", r.name + " عليه ملاحظة «يتجنّب في الحمل» في المفضلة. راجعه.", r.name + " is tagged 'avoid in pregnancy' in the favourites. Review it.", [r.name], "preg");
      });
    }

    out.sort(function (m, n) { return LEVEL[m.level] - LEVEL[n.level]; });
    return out;
  }
  /* interaction rules that involve one ingredient (for the directory page) */
  function rulesFor(inn) {
    var cls = classesOf(inn).concat([inn]);
    if (inn === "aspirin") cls.push("aspirin");
    return PAIRS.filter(function (r) { return cls.indexOf(r.a) !== -1 || cls.indexOf(r.b) !== -1 || (r.a === "nsaid" || r.b === "nsaid") && cls.indexOf("nsaid") !== -1; })
      .map(function (r) { return { level: r.level, ar: r.ar, en: r.en, source: SRC[r.src], with: cls.indexOf(r.a) !== -1 ? r.b : r.a }; });
  }
  function summary(list) {
    var s = { stop: 0, warn: 0, info: 0 };
    (list || []).forEach(function (x) { s[x.level]++; });
    return s;
  }

  var API = { check: check, egfr: egfr, rulesFor: rulesFor, summary: summary, pairs: PAIRS, sources: SRC, AID: AID, ageOf: ageOf };
  root.TamargiRxSafety = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
