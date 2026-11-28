/* Tamargi prototype — SAMPLE Egyptian drug directory (window.TamargiDrugs).
   دليل أدوية تجريبي (عينة) — مش مرجع رسمي. A small hand-made sample of medicines sold in Egypt
   (trade name, Arabic name, active ingredients as lowercase INN, strength, form, company where known),
   used by the Rx builder, the favourites, the drug directory screen and the safety checks.
   It is NOT an official formulary: no prices, no complete strength lists, no approval status.
   Pure data + search, no DOM. Works in the browser (window.TamargiDrugs) and in node tests. */
(function (root) {
  "use strict";

  var LABEL = { ar: "دليل أدوية تجريبي (عينة) — مش مرجع رسمي", en: "Sample drug directory — not an official reference" };

  /* ---------- Forms ---------- */
  var FORMS = {
    tab:     { ar: "أقراص", en: "Tablets", unit: ["قرص", "1 tab"], group: "oral" },
    cap:     { ar: "كبسول", en: "Capsules", unit: ["كبسولة", "1 cap"], group: "oral" },
    eff:     { ar: "أقراص فوار", en: "Effervescent", unit: ["قرص فوار في نص كوب مية", "1 eff. tab"], group: "oral" },
    sl:      { ar: "أقراص تحت اللسان", en: "Sublingual tablets", unit: ["قرص تحت اللسان", "1 tab under the tongue"], group: "sl" },
    syrup:   { ar: "شراب", en: "Syrup", unit: ["٥ مل", "5 ml"], group: "liquid" },
    susp:    { ar: "معلق", en: "Suspension", unit: ["٥ مل", "5 ml"], group: "liquid" },
    drops:   { ar: "نقط بالفم", en: "Oral drops", unit: ["١ مل", "1 ml"], group: "drops" },
    sachet:  { ar: "أكياس", en: "Sachets", unit: ["كيس في كوب مية", "1 sachet"], group: "oral" },
    inj:     { ar: "حقن", en: "Injection", unit: ["حقنة", "1 injection"], group: "inj" },
    pen:     { ar: "قلم إنسولين", en: "Insulin pen", unit: ["حسب الجرعة", "as directed"], group: "inj" },
    inhaler: { ar: "بخاخ استنشاق", en: "Inhaler", unit: ["بختين", "2 puffs"], group: "inhaler" },
    nasal:   { ar: "بخاخ / نقط أنف", en: "Nasal spray / drops", unit: ["بخة بكل فتحة", "1 puff each nostril"], group: "nasal" },
    eye:     { ar: "قطرة عين", en: "Eye drops", unit: ["نقطة في كل عين", "1 drop each eye"], group: "eye" },
    cream:   { ar: "كريم / مرهم", en: "Cream / ointment", unit: ["دهان طبقة رفيعة", "apply thinly"], group: "topical" },
    gel:     { ar: "جل", en: "Gel", unit: ["دهان", "apply"], group: "topical" }
  };

  /* ---------- Ingredients (lowercase INN) ----------
     cls = classes used by the safety rules; chronic = usually a long-term medicine;
     preg = "avoid" | "caution" (sample pregnancy flags, see rx-safety.js for the cited rules);
     sig = default line [freq, duration, instruction] in the Rx builder vocabulary. */
  var I = {};
  function ing(id, ar, en, cls, o) { o = o || {}; I[id] = { id: id, ar: ar, en: en, cls: cls, chronic: !!o.chronic, preg: o.preg || null, sig: o.sig || ["مرتين يوميًا", "٥ أيام", "بعد الأكل"] }; }
  /* pain and fever */
  ing("paracetamol", "باراسيتامول", "Paracetamol", ["analgesic"], { sig: ["كل ٨ ساعات", "٥ أيام", "بعد الأكل"] });
  ing("caffeine", "كافيين", "Caffeine", ["stimulant"]);
  ing("ibuprofen", "إيبوبروفين", "Ibuprofen", ["nsaid"], { preg: "avoid", sig: ["كل ٨ ساعات", "٣ أيام", "بعد الأكل"] });
  ing("diclofenac", "ديكلوفيناك", "Diclofenac", ["nsaid"], { preg: "avoid", sig: ["مرتين يوميًا", "٣ أيام", "بعد الأكل"] });
  ing("ketoprofen", "كيتوبروفين", "Ketoprofen", ["nsaid"], { preg: "avoid", sig: ["مرتين يوميًا", "٣ أيام", "بعد الأكل"] });
  ing("celecoxib", "سيليكوكسيب", "Celecoxib", ["nsaid", "cox2"], { preg: "avoid", sig: ["مرة يوميًا", "١٠ أيام", "بعد الأكل"] });
  ing("aspirin", "أسبرين", "Aspirin", ["aspirin", "antiplatelet"], { chronic: true, preg: "caution", sig: ["مرة يوميًا", "مستمر", "بعد الأكل"] });
  /* antibiotics */
  ing("amoxicillin", "أموكسيسيلين", "Amoxicillin", ["penicillin", "antibiotic"], { sig: ["كل ٨ ساعات", "٧ أيام", "بعد الأكل"] });
  ing("clavulanic acid", "حمض الكلافيولانيك", "Clavulanic acid", ["beta-lactamase-inhibitor"], { sig: ["كل ١٢ ساعة", "٧ أيام", "بعد الأكل"] });
  ing("flucloxacillin", "فلوكلوكساسيلين", "Flucloxacillin", ["penicillin", "antibiotic"], { sig: ["كل ٦ ساعات", "٧ أيام", "قبل الأكل"] });
  ing("cefuroxime", "سيفوروكسيم", "Cefuroxime", ["ceph", "antibiotic"], { sig: ["كل ١٢ ساعة", "٧ أيام", "بعد الأكل"] });
  ing("cefixime", "سيفيكسيم", "Cefixime", ["ceph", "antibiotic"], { sig: ["مرة يوميًا", "٧ أيام", ""] });
  ing("ceftriaxone", "سيفترياكسون", "Ceftriaxone", ["ceph", "antibiotic"], { sig: ["مرة يوميًا", "٥ أيام", ""] });
  ing("azithromycin", "أزيثرومايسين", "Azithromycin", ["macrolide", "antibiotic"], { sig: ["مرة يوميًا", "٣ أيام", "قبل الأكل"] });
  ing("clarithromycin", "كلاريثرومايسين", "Clarithromycin", ["macrolide", "strong-cyp3a4-inhibitor", "antibiotic"], { sig: ["كل ١٢ ساعة", "٧ أيام", "بعد الأكل"] });
  ing("ciprofloxacin", "سيبروفلوكساسين", "Ciprofloxacin", ["quinolone", "antibiotic"], { preg: "caution", sig: ["كل ١٢ ساعة", "٧ أيام", "بعد الأكل"] });
  ing("levofloxacin", "ليفوفلوكساسين", "Levofloxacin", ["quinolone", "antibiotic"], { preg: "caution", sig: ["مرة يوميًا", "٧ أيام", ""] });
  ing("metronidazole", "ميترونيدازول", "Metronidazole", ["nitroimidazole", "antibiotic"], { preg: "caution", sig: ["كل ٨ ساعات", "٧ أيام", "بعد الأكل"] });
  ing("sulfamethoxazole", "سلفاميثوكسازول", "Sulfamethoxazole", ["sulfa-antibiotic", "antibiotic"], { preg: "avoid", sig: ["كل ١٢ ساعة", "٥ أيام", "بعد الأكل"] });
  ing("trimethoprim", "تراي ميثوبريم", "Trimethoprim", ["trimethoprim", "antibiotic"], { preg: "avoid", sig: ["كل ١٢ ساعة", "٥ أيام", "بعد الأكل"] });
  ing("doxycycline", "دوكسيسيكلين", "Doxycycline", ["tetracycline", "antibiotic"], { preg: "avoid", sig: ["مرة يوميًا", "١٠ أيام", "بعد الأكل"] });
  ing("nifuroxazide", "نيفوروكسازيد", "Nifuroxazide", ["antidiarrhoeal"], { sig: ["كل ٦ ساعات", "٣ أيام", ""] });
  /* stomach and gut */
  ing("omeprazole", "أوميبرازول", "Omeprazole", ["ppi", "cyp2c19-inhibitor"], { sig: ["مرة يوميًا", "١٤ يوم", "على الريق"] });
  ing("esomeprazole", "إيزوميبرازول", "Esomeprazole", ["ppi", "cyp2c19-inhibitor"], { sig: ["مرة يوميًا", "١٤ يوم", "على الريق"] });
  ing("pantoprazole", "بانتوبرازول", "Pantoprazole", ["ppi"], { sig: ["مرة يوميًا", "١٤ يوم", "على الريق"] });
  ing("famotidine", "فاموتيدين", "Famotidine", ["h2"], { sig: ["مرتين يوميًا", "١٤ يوم", ""] });
  ing("domperidone", "دومبيريدون", "Domperidone", ["prokinetic"], { sig: ["٣ مرات يوميًا", "٥ أيام", "قبل الأكل"] });
  ing("ondansetron", "أوندانسيترون", "Ondansetron", ["antiemetic"], { sig: ["كل ٨ ساعات", "٣ أيام", ""] });
  ing("hyoscine butylbromide", "هيوسين بيوتيل بروميد", "Hyoscine butylbromide", ["antispasmodic"], { sig: ["٣ مرات يوميًا", "عند اللزوم", "عند المغص"] });
  ing("mebeverine", "ميبيفرين", "Mebeverine", ["antispasmodic"], { sig: ["مرتين يوميًا", "١٤ يوم", "قبل الأكل"] });
  ing("oral rehydration salts", "أملاح معالجة الجفاف", "Oral rehydration salts", ["ors"], { sig: ["عند اللزوم", "٣ أيام", "بعد كل مرة إسهال"] });
  /* heart and blood pressure */
  ing("bisoprolol", "بيسوبرولول", "Bisoprolol", ["beta-blocker"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "بعد الأكل"] });
  ing("amlodipine", "أملوديبين", "Amlodipine", ["ccb"], { chronic: true, sig: ["مرة يوميًا", "مستمر", ""] });
  ing("captopril", "كابتوبريل", "Captopril", ["acei"], { chronic: true, preg: "avoid", sig: ["مرتين يوميًا", "مستمر", "قبل الأكل"] });
  ing("ramipril", "راميبريل", "Ramipril", ["acei"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", ""] });
  ing("perindopril", "بيريندوبريل", "Perindopril", ["acei"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", "قبل الأكل"] });
  ing("losartan", "لوسارتان", "Losartan", ["arb"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", ""] });
  ing("valsartan", "فالسارتان", "Valsartan", ["arb"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", ""] });
  ing("spironolactone", "سبيرونولاكتون", "Spironolactone", ["k-sparing"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("potassium chloride", "كلوريد البوتاسيوم", "Potassium chloride", ["potassium"], { sig: ["مرتين يوميًا", "١٤ يوم", "بعد الأكل"] });
  ing("furosemide", "فوروسيميد", "Furosemide", ["loop", "sulfonamide-nonantibiotic"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("hydrochlorothiazide", "هيدروكلوروثيازيد", "Hydrochlorothiazide", ["thiazide", "sulfonamide-nonantibiotic"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("isosorbide mononitrate", "أيزوسوربيد أحادي النترات", "Isosorbide mononitrate", ["nitrate"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("glyceryl trinitrate", "نيتروجلسرين", "Glyceryl trinitrate", ["nitrate"], { sig: ["عند اللزوم", "عند اللزوم", ""] });
  ing("atorvastatin", "أتورفاستاتين", "Atorvastatin", ["statin", "statin-3a4"], { chronic: true, preg: "avoid", sig: ["قبل النوم", "مستمر", ""] });
  ing("simvastatin", "سيمفاستاتين", "Simvastatin", ["statin", "statin-3a4"], { chronic: true, preg: "avoid", sig: ["قبل النوم", "مستمر", ""] });
  ing("rosuvastatin", "روزوفاستاتين", "Rosuvastatin", ["statin"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", ""] });
  ing("clopidogrel", "كلوبيدوجريل", "Clopidogrel", ["antiplatelet", "p2y12"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "بعد الأكل"] });
  ing("warfarin", "وارفارين", "Warfarin", ["anticoagulant", "vka"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", "بالليل"] });
  ing("apixaban", "أبيكسابان", "Apixaban", ["anticoagulant", "doac"], { chronic: true, preg: "avoid", sig: ["كل ١٢ ساعة", "مستمر", ""] });
  ing("rivaroxaban", "ريفاروكسابان", "Rivaroxaban", ["anticoagulant", "doac"], { chronic: true, preg: "avoid", sig: ["مرة يوميًا", "مستمر", "مع الأكل"] });
  ing("sildenafil", "سيلدينافيل", "Sildenafil", ["pde5"], { sig: ["عند اللزوم", "عند اللزوم", "قبل العلاقة بساعة"] });
  /* diabetes */
  ing("metformin", "ميتفورمين", "Metformin", ["biguanide"], { chronic: true, sig: ["مرتين يوميًا", "مستمر", "مع الأكل"] });
  ing("glimepiride", "جليميبيريد", "Glimepiride", ["sulfonylurea", "su-long"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "مع الفطار"] });
  ing("glibenclamide", "جليبنكلاميد", "Glibenclamide", ["sulfonylurea", "su-long"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "مع الفطار"] });
  ing("gliclazide", "جليكلازيد", "Gliclazide", ["sulfonylurea"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "مع الفطار"] });
  ing("empagliflozin", "إمباجليفلوزين", "Empagliflozin", ["sglt2"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("dapagliflozin", "داباجليفلوزين", "Dapagliflozin", ["sglt2"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "الصبح"] });
  ing("linagliptin", "ليناجليبتين", "Linagliptin", ["dpp4"], { chronic: true, sig: ["مرة يوميًا", "مستمر", ""] });
  ing("sitagliptin", "سيتاجليبتين", "Sitagliptin", ["dpp4"], { chronic: true, sig: ["مرة يوميًا", "مستمر", ""] });
  ing("insulin glargine", "إنسولين جلارجين", "Insulin glargine", ["insulin"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "قبل النوم"] });
  ing("insulin aspart", "إنسولين أسبارت", "Insulin aspart", ["insulin"], { chronic: true, sig: ["٣ مرات يوميًا", "مستمر", "قبل الأكل"] });
  ing("insulin human", "إنسولين بشري", "Insulin human (30/70)", ["insulin"], { chronic: true, sig: ["مرتين يوميًا", "مستمر", "قبل الأكل"] });
  /* chest and allergy */
  ing("salbutamol", "سالبيوتامول", "Salbutamol", ["saba"], { sig: ["عند اللزوم", "عند اللزوم", ""] });
  ing("budesonide", "بوديزونيد", "Budesonide", ["ics"], { chronic: true, sig: ["مرتين يوميًا", "مستمر", "مضمضة بعد البخة"] });
  ing("ambroxol", "أمبروكسول", "Ambroxol", ["mucolytic"], { sig: ["٣ مرات يوميًا", "٧ أيام", "بعد الأكل"] });
  ing("cetirizine", "سيتريزين", "Cetirizine", ["antihistamine"], { sig: ["قبل النوم", "٧ أيام", ""] });
  ing("loratadine", "لوراتادين", "Loratadine", ["antihistamine"], { sig: ["مرة يوميًا", "٧ أيام", ""] });
  ing("desloratadine", "ديسلوراتادين", "Desloratadine", ["antihistamine"], { sig: ["مرة يوميًا", "٧ أيام", ""] });
  ing("fexofenadine", "فيكسوفينادين", "Fexofenadine", ["antihistamine"], { sig: ["مرة يوميًا", "٧ أيام", ""] });
  ing("pheniramine", "فينيرامين", "Pheniramine", ["antihistamine-1st", "anticholinergic"], { sig: ["٣ مرات يوميًا", "٥ أيام", ""] });
  ing("hydroxyzine", "هيدروكسيزين", "Hydroxyzine", ["antihistamine-1st", "anticholinergic"], { sig: ["قبل النوم", "٧ أيام", ""] });
  ing("chlorpheniramine", "كلورفينيرامين", "Chlorpheniramine", ["antihistamine-1st", "anticholinergic"], { sig: ["٣ مرات يوميًا", "٥ أيام", ""] });
  ing("xylometazoline", "زايلوميتازولين", "Xylometazoline", ["decongestant"], { sig: ["مرتين يوميًا", "٥ أيام", "لا تزيد عن ٥ أيام"] });
  ing("pseudoephedrine", "سودوإيفيدرين", "Pseudoephedrine", ["decongestant"], { preg: "caution", sig: ["مرتين يوميًا", "٣ أيام", "بعد الأكل"] });
  /* nerves and sleep */
  ing("alprazolam", "ألبرازولام", "Alprazolam", ["benzodiazepine"], { preg: "avoid", sig: ["قبل النوم", "٧ أيام", ""] });
  ing("diazepam", "ديازيبام", "Diazepam", ["benzodiazepine", "benzo-long"], { preg: "avoid", sig: ["قبل النوم", "٥ أيام", ""] });
  ing("clonazepam", "كلونازيبام", "Clonazepam", ["benzodiazepine", "benzo-long"], { preg: "avoid", sig: ["قبل النوم", "١٤ يوم", ""] });
  /* thyroid, vitamins, minerals */
  ing("levothyroxine", "ليفوثيروكسين", "Levothyroxine", ["thyroid"], { chronic: true, sig: ["مرة يوميًا", "مستمر", "على الريق"] });
  ing("cholecalciferol", "فيتامين د٣", "Cholecalciferol (vitamin D3)", ["vitamin-d"], { sig: ["مرة يوميًا", "شهر", ""] });
  ing("folic acid", "حمض الفوليك", "Folic acid", ["vitamin"], { sig: ["مرة يوميًا", "مستمر", ""] });
  ing("ferrous sulfate", "كبريتات الحديدوز", "Ferrous sulfate", ["iron"], { sig: ["مرة يوميًا", "شهر", "قبل الأكل"] });
  ing("calcium carbonate", "كربونات الكالسيوم", "Calcium carbonate", ["calcium"], { sig: ["مرتين يوميًا", "شهر", "بعد الأكل"] });
  /* eye */
  ing("latanoprost", "لاتانوبروست", "Latanoprost", ["prostaglandin-eye"], { chronic: true, sig: ["قبل النوم", "مستمر", ""] });
  ing("timolol", "تيمولول", "Timolol", ["beta-blocker-eye"], { chronic: true, sig: ["مرتين يوميًا", "مستمر", ""] });

  /* ---------- Products ----------
     P(id, brand, brandAr, ingredients, strength, form, company, extra)
     extra: otc, pop (1 = most prescribed), mg (mg of the main ingredient per unit, for dose rules),
            conc [mg, ml] for liquids, peds (key in peds-dosing.js). */
  var LIST = [];
  function P(id, brand, brandAr, ings, strength, form, company, x) {
    x = x || {};
    LIST.push({ id: id, brand: brand, brandAr: brandAr, ingredient: ings, strength: strength, form: form, company: company || null,
      otc: !!x.otc, pop: x.pop || 5, mg: x.mg || null, conc: x.conc || null, peds: x.peds || null });
  }
  var AC = ["amoxicillin", "clavulanic acid"];
  /* paracetamol */
  P("panadol-500", "Panadol 500 mg", "بنادول ٥٠٠ مجم", ["paracetamol"], "500 mg", "tab", "Haleon", { otc: true, pop: 1, mg: 500 });
  P("panadol-extra", "Panadol Extra", "بنادول إكسترا", ["paracetamol", "caffeine"], "500/65 mg", "tab", "Haleon", { otc: true, pop: 2, mg: 500 });
  P("panadol-susp-120", "Panadol Baby & Infant 120 mg/5 ml", "بنادول أطفال ١٢٠ مجم/٥ مل", ["paracetamol"], "120 mg/5 ml", "susp", "Haleon", { otc: true, pop: 3, conc: [120, 5], peds: "paracetamol-120" });
  P("abimol-500", "Abimol 500 mg", "أبيمول ٥٠٠ مجم", ["paracetamol"], "500 mg", "tab", null, { otc: true, pop: 3, mg: 500 });
  P("abimol-syr-120", "Abimol syrup 120 mg/5 ml", "أبيمول شراب ١٢٠ مجم/٥ مل", ["paracetamol"], "120 mg/5 ml", "syrup", null, { otc: true, pop: 4, conc: [120, 5], peds: "paracetamol-120" });
  P("cetal-500", "Cetal 500 mg", "سيتال ٥٠٠ مجم", ["paracetamol"], "500 mg", "tab", null, { otc: true, pop: 3, mg: 500 });
  P("cetal-syr-120", "Cetal syrup 120 mg/5 ml", "سيتال شراب ١٢٠ مجم/٥ مل", ["paracetamol"], "120 mg/5 ml", "syrup", null, { otc: true, pop: 1, conc: [120, 5], peds: "paracetamol-120" });
  P("cetal-syr-250", "Cetal 250 mg/5 ml syrup", "سيتال ٢٥٠ مجم/٥ مل شراب", ["paracetamol"], "250 mg/5 ml", "syrup", null, { otc: true, pop: 3, conc: [250, 5], peds: "paracetamol-250" });
  P("cetal-drops-100", "Cetal drops 100 mg/ml", "سيتال نقط ١٠٠ مجم/مل", ["paracetamol"], "100 mg/ml", "drops", null, { otc: true, pop: 4, conc: [100, 1], peds: "paracetamol-drops" });
  P("adol-500", "Adol 500 mg", "أدول ٥٠٠ مجم", ["paracetamol"], "500 mg", "tab", "Julphar", { otc: true, pop: 4, mg: 500 });
  /* NSAIDs */
  P("brufen-400", "Brufen 400 mg", "بروفين ٤٠٠ مجم", ["ibuprofen"], "400 mg", "tab", "Abbott", { otc: true, pop: 1, mg: 400 });
  P("brufen-600", "Brufen 600 mg", "بروفين ٦٠٠ مجم", ["ibuprofen"], "600 mg", "tab", "Abbott", { pop: 3, mg: 600 });
  P("brufen-syr-100", "Brufen syrup 100 mg/5 ml", "بروفين شراب ١٠٠ مجم/٥ مل", ["ibuprofen"], "100 mg/5 ml", "syrup", "Abbott", { otc: true, pop: 1, conc: [100, 5], peds: "ibuprofen-100" });
  P("cataflam-50", "Cataflam 50 mg", "كتافلام ٥٠ مجم", ["diclofenac"], "50 mg", "tab", "Novartis", { pop: 1, mg: 50 });
  P("cataflam-25", "Cataflam 25 mg", "كتافلام ٢٥ مجم", ["diclofenac"], "25 mg", "tab", "Novartis", { pop: 3, mg: 25 });
  P("olfen-50", "Olfen 50 mg", "أولفن ٥٠ مجم", ["diclofenac"], "50 mg", "tab", "Mepha", { pop: 4, mg: 50 });
  P("voltaren-75", "Voltaren 75 mg ampoule", "فولتارين ٧٥ مجم أمبول", ["diclofenac"], "75 mg/3 ml", "inj", "Novartis", { pop: 2, mg: 75 });
  P("voltaren-emulgel", "Voltaren Emulgel 1%", "فولتارين إيمولجيل ١٪", ["diclofenac"], "1%", "gel", "Haleon", { otc: true, pop: 2 });
  P("profenid-100", "Profenid 100 mg", "بروفينيد ١٠٠ مجم", ["ketoprofen"], "100 mg", "cap", "Sanofi", { pop: 4, mg: 100 });
  P("celebrex-200", "Celebrex 200 mg", "سيليبركس ٢٠٠ مجم", ["celecoxib"], "200 mg", "cap", "Pfizer", { pop: 2, mg: 200 });
  P("aspocid-75", "Aspocid 75 mg", "أسبوسيد ٧٥ مجم", ["aspirin"], "75 mg", "tab", "CID", { otc: true, pop: 1, mg: 75 });
  P("jusprin-81", "Jusprin 81 mg", "جسبرين ٨١ مجم", ["aspirin"], "81 mg", "tab", "Julphar", { otc: true, pop: 3, mg: 81 });
  P("rivo-320", "Rivo 320 mg", "ريفو ٣٢٠ مجم", ["aspirin"], "320 mg", "tab", null, { otc: true, pop: 4, mg: 320 });
  /* penicillins */
  P("augmentin-1g", "Augmentin 1 g", "أوجمنتين ١ جم", AC, "875/125 mg", "tab", "GSK", { pop: 1, mg: 875 });
  P("augmentin-625", "Augmentin 625 mg", "أوجمنتين ٦٢٥ مجم", AC, "500/125 mg", "tab", "GSK", { pop: 1, mg: 500 });
  P("augmentin-457", "Augmentin 457 mg/5 ml suspension", "أوجمنتين ٤٥٧ مجم/٥ مل معلق", AC, "400/57 mg/5 ml", "susp", "GSK", { pop: 1, conc: [400, 5], peds: "amoxiclav-457" });
  P("augmentin-228", "Augmentin 228 mg/5 ml suspension", "أوجمنتين ٢٢٨ مجم/٥ مل معلق", AC, "200/28.5 mg/5 ml", "susp", "GSK", { pop: 3, conc: [200, 5] });
  P("hibiotic-1g", "Hibiotic 1 g", "هاي بيوتك ١ جم", AC, "875/125 mg", "tab", "Amoun", { pop: 2, mg: 875 });
  P("hibiotic-625", "Hibiotic 625 mg", "هاي بيوتك ٦٢٥ مجم", AC, "500/125 mg", "tab", "Amoun", { pop: 2, mg: 500 });
  P("hibiotic-457", "Hibiotic 457 mg/5 ml suspension", "هاي بيوتك ٤٥٧ مجم/٥ مل معلق", AC, "400/57 mg/5 ml", "susp", "Amoun", { pop: 2, conc: [400, 5], peds: "amoxiclav-457" });
  P("megamox-1g", "Megamox 1 g", "ميجاموكس ١ جم", AC, "875/125 mg", "tab", null, { pop: 2, mg: 875 });
  P("megamox-625", "Megamox 625 mg", "ميجاموكس ٦٢٥ مجم", AC, "500/125 mg", "tab", null, { pop: 3, mg: 500 });
  P("megamox-457", "Megamox 457 mg/5 ml suspension", "ميجاموكس ٤٥٧ مجم/٥ مل معلق", AC, "400/57 mg/5 ml", "susp", null, { pop: 3, conc: [400, 5], peds: "amoxiclav-457" });
  P("curam-1g", "Curam 1 g", "كيورام ١ جم", AC, "875/125 mg", "tab", "Sandoz", { pop: 4, mg: 875 });
  P("amoxil-500", "Amoxil 500 mg", "أموكسيل ٥٠٠ مجم", ["amoxicillin"], "500 mg", "cap", "GSK", { pop: 3, mg: 500 });
  P("amoxil-susp-250", "Amoxil 250 mg/5 ml suspension", "أموكسيل ٢٥٠ مجم/٥ مل معلق", ["amoxicillin"], "250 mg/5 ml", "susp", "GSK", { pop: 3, conc: [250, 5], peds: "amoxicillin-250" });
  P("emox-500", "E-Mox 500 mg", "إي موكس ٥٠٠ مجم", ["amoxicillin"], "500 mg", "cap", "EIPICO", { pop: 3, mg: 500 });
  P("emox-susp-250", "E-Mox 250 mg/5 ml suspension", "إي موكس ٢٥٠ مجم/٥ مل معلق", ["amoxicillin"], "250 mg/5 ml", "susp", "EIPICO", { pop: 3, conc: [250, 5], peds: "amoxicillin-250" });
  P("flucloxacillin-500", "Flucloxacillin 500 mg", "فلوكلوكساسيلين ٥٠٠ مجم", ["flucloxacillin"], "500 mg", "cap", null, { pop: 5, mg: 500 });
  /* cephalosporins */
  P("zinnat-500", "Zinnat 500 mg", "زينات ٥٠٠ مجم", ["cefuroxime"], "500 mg", "tab", "GSK", { pop: 2, mg: 500 });
  P("zinnat-250", "Zinnat 250 mg", "زينات ٢٥٠ مجم", ["cefuroxime"], "250 mg", "tab", "GSK", { pop: 3, mg: 250 });
  P("suprax-400", "Suprax 400 mg", "سوبراكس ٤٠٠ مجم", ["cefixime"], "400 mg", "cap", null, { pop: 2, mg: 400 });
  P("suprax-susp-100", "Suprax 100 mg/5 ml suspension", "سوبراكس ١٠٠ مجم/٥ مل معلق", ["cefixime"], "100 mg/5 ml", "susp", null, { pop: 2, conc: [100, 5], peds: "cefixime-100" });
  P("rocephin-1g", "Rocephin 1 g vial", "روسيفين ١ جم فيال", ["ceftriaxone"], "1 g", "inj", "Roche", { pop: 2, mg: 1000 });
  /* macrolides */
  P("zithromax-500", "Zithromax 500 mg", "زيثروماكس ٥٠٠ مجم", ["azithromycin"], "500 mg", "tab", "Pfizer", { pop: 2, mg: 500 });
  P("zithromax-susp-200", "Zithromax 200 mg/5 ml suspension", "زيثروماكس ٢٠٠ مجم/٥ مل معلق", ["azithromycin"], "200 mg/5 ml", "susp", "Pfizer", { pop: 2, conc: [200, 5], peds: "azithromycin-200" });
  P("xithrone-500", "Xithrone 500 mg", "زيثرون ٥٠٠ مجم", ["azithromycin"], "500 mg", "cap", "Amoun", { pop: 1, mg: 500 });
  P("xithrone-susp-200", "Xithrone 200 mg/5 ml suspension", "زيثرون ٢٠٠ مجم/٥ مل معلق", ["azithromycin"], "200 mg/5 ml", "susp", "Amoun", { pop: 1, conc: [200, 5], peds: "azithromycin-200" });
  P("klacid-500", "Klacid 500 mg", "كلاسيد ٥٠٠ مجم", ["clarithromycin"], "500 mg", "tab", "Abbott", { pop: 2, mg: 500 });
  P("klacid-250", "Klacid 250 mg", "كلاسيد ٢٥٠ مجم", ["clarithromycin"], "250 mg", "tab", "Abbott", { pop: 4, mg: 250 });
  /* quinolones, others */
  P("ciprobay-500", "Ciprobay 500 mg", "سيبروباي ٥٠٠ مجم", ["ciprofloxacin"], "500 mg", "tab", "Bayer", { pop: 2, mg: 500 });
  P("tavanic-500", "Tavanic 500 mg", "تافانيك ٥٠٠ مجم", ["levofloxacin"], "500 mg", "tab", "Sanofi", { pop: 3, mg: 500 });
  P("flagyl-500", "Flagyl 500 mg", "فلاجيل ٥٠٠ مجم", ["metronidazole"], "500 mg", "tab", "Sanofi", { pop: 1, mg: 500 });
  P("flagyl-susp-125", "Flagyl 125 mg/5 ml suspension", "فلاجيل ١٢٥ مجم/٥ مل معلق", ["metronidazole"], "125 mg/5 ml", "susp", "Sanofi", { pop: 3, conc: [125, 5] });
  P("amrizole-500", "Amrizole 500 mg", "أمريزول ٥٠٠ مجم", ["metronidazole"], "500 mg", "tab", null, { pop: 3, mg: 500 });
  P("septrin-480", "Septrin 480 mg", "سبترين ٤٨٠ مجم", ["sulfamethoxazole", "trimethoprim"], "400/80 mg", "tab", null, { pop: 4, mg: 400 });
  P("antinal-200", "Antinal 200 mg", "أنتينال ٢٠٠ مجم", ["nifuroxazide"], "200 mg", "cap", "Amoun", { otc: true, pop: 1, mg: 200 });
  P("antinal-susp-220", "Antinal 220 mg/5 ml suspension", "أنتينال ٢٢٠ مجم/٥ مل معلق", ["nifuroxazide"], "220 mg/5 ml", "susp", "Amoun", { otc: true, pop: 2, conc: [220, 5], peds: "nifuroxazide-220" });
  P("vibramycin-100", "Vibramycin 100 mg", "فيبراميسين ١٠٠ مجم", ["doxycycline"], "100 mg", "cap", "Pfizer", { pop: 3, mg: 100 });
  /* stomach and gut */
  P("nexium-40", "Nexium 40 mg", "نيكسيوم ٤٠ مجم", ["esomeprazole"], "40 mg", "tab", "AstraZeneca", { pop: 1, mg: 40 });
  P("nexium-20", "Nexium 20 mg", "نيكسيوم ٢٠ مجم", ["esomeprazole"], "20 mg", "tab", "AstraZeneca", { pop: 2, mg: 20 });
  P("controloc-40", "Controloc 40 mg", "كونترولوك ٤٠ مجم", ["pantoprazole"], "40 mg", "tab", "Takeda", { pop: 1, mg: 40 });
  P("controloc-20", "Controloc 20 mg", "كونترولوك ٢٠ مجم", ["pantoprazole"], "20 mg", "tab", "Takeda", { pop: 3, mg: 20 });
  P("risek-20", "Risek 20 mg", "ريسك ٢٠ مجم", ["omeprazole"], "20 mg", "cap", "Julphar", { pop: 2, mg: 20 });
  P("risek-40", "Risek 40 mg", "ريسك ٤٠ مجم", ["omeprazole"], "40 mg", "cap", "Julphar", { pop: 3, mg: 40 });
  P("antodine-40", "Antodine 40 mg", "أنتودين ٤٠ مجم", ["famotidine"], "40 mg", "tab", "Amoun", { pop: 2, mg: 40 });
  P("antodine-20", "Antodine 20 mg", "أنتودين ٢٠ مجم", ["famotidine"], "20 mg", "tab", "Amoun", { otc: true, pop: 3, mg: 20 });
  P("motilium-10", "Motilium 10 mg", "موتيليوم ١٠ مجم", ["domperidone"], "10 mg", "tab", "Janssen", { pop: 1, mg: 10 });
  P("motilium-susp", "Motilium 1 mg/ml suspension", "موتيليوم ١ مجم/مل معلق", ["domperidone"], "1 mg/ml", "susp", "Janssen", { pop: 3, conc: [1, 1] });
  P("zofran-8", "Zofran 8 mg", "زوفران ٨ مجم", ["ondansetron"], "8 mg", "tab", "Novartis", { pop: 3, mg: 8 });
  P("buscopan-10", "Buscopan 10 mg", "بسكوبان ١٠ مجم", ["hyoscine butylbromide"], "10 mg", "tab", "Opella", { otc: true, pop: 1, mg: 10 });
  P("buscopan-amp", "Buscopan 20 mg ampoule", "بسكوبان ٢٠ مجم أمبول", ["hyoscine butylbromide"], "20 mg/ml", "inj", "Opella", { pop: 3, mg: 20 });
  P("duspatalin-200", "Duspatalin 200 mg retard", "دوسباتالين ٢٠٠ مجم", ["mebeverine"], "200 mg", "cap", "Abbott", { pop: 2, mg: 200 });
  P("rehydran", "Rehydran sachets", "ريهيدران أكياس", ["oral rehydration salts"], "1 sachet", "sachet", null, { otc: true, pop: 2 });
  /* heart and blood pressure */
  P("concor-2.5", "Concor 2.5 mg", "كونكور ٢٫٥ مجم", ["bisoprolol"], "2.5 mg", "tab", "Merck", { pop: 2, mg: 2.5 });
  P("concor-5", "Concor 5 mg", "كونكور ٥ مجم", ["bisoprolol"], "5 mg", "tab", "Merck", { pop: 1, mg: 5 });
  P("concor-10", "Concor 10 mg", "كونكور ١٠ مجم", ["bisoprolol"], "10 mg", "tab", "Merck", { pop: 3, mg: 10 });
  P("concor-am-5-5", "Concor AM 5/5 mg", "كونكور إيه إم ٥/٥ مجم", ["bisoprolol", "amlodipine"], "5/5 mg", "tab", "Merck", { pop: 3, mg: 5 });
  P("norvasc-5", "Norvasc 5 mg", "نورفاسك ٥ مجم", ["amlodipine"], "5 mg", "tab", "Viatris", { pop: 1, mg: 5 });
  P("norvasc-10", "Norvasc 10 mg", "نورفاسك ١٠ مجم", ["amlodipine"], "10 mg", "tab", "Viatris", { pop: 2, mg: 10 });
  P("amlodipine-5-gen", "Amlodipine 5 mg (generic)", "أملوديبين ٥ مجم (جنيس)", ["amlodipine"], "5 mg", "tab", null, { pop: 4, mg: 5 });
  P("capoten-25", "Capoten 25 mg", "كابوتين ٢٥ مجم", ["captopril"], "25 mg", "tab", "BMS", { pop: 2, mg: 25 });
  P("tritace-5", "Tritace 5 mg", "تريتاس ٥ مجم", ["ramipril"], "5 mg", "tab", "Sanofi", { pop: 2, mg: 5 });
  P("tritace-10", "Tritace 10 mg", "تريتاس ١٠ مجم", ["ramipril"], "10 mg", "tab", "Sanofi", { pop: 3, mg: 10 });
  P("coversyl-5", "Coversyl 5 mg", "كوفرسيل ٥ مجم", ["perindopril"], "5 mg", "tab", "Servier", { pop: 3, mg: 5 });
  P("cozaar-50", "Cozaar 50 mg", "كوزار ٥٠ مجم", ["losartan"], "50 mg", "tab", "Organon", { pop: 2, mg: 50 });
  P("tareg-80", "Tareg 80 mg", "تاريج ٨٠ مجم", ["valsartan"], "80 mg", "tab", "Novartis", { pop: 2, mg: 80 });
  P("tareg-160", "Tareg 160 mg", "تاريج ١٦٠ مجم", ["valsartan"], "160 mg", "tab", "Novartis", { pop: 3, mg: 160 });
  P("aldactone-25", "Aldactone 25 mg", "ألداكتون ٢٥ مجم", ["spironolactone"], "25 mg", "tab", "Pfizer", { pop: 2, mg: 25 });
  P("aldactone-100", "Aldactone 100 mg", "ألداكتون ١٠٠ مجم", ["spironolactone"], "100 mg", "tab", "Pfizer", { pop: 4, mg: 100 });
  P("slowk-600", "Slow-K 600 mg", "سلو-ك ٦٠٠ مجم", ["potassium chloride"], "600 mg", "tab", "Novartis", { pop: 3, mg: 600 });
  P("lasix-40", "Lasix 40 mg", "لازكس ٤٠ مجم", ["furosemide"], "40 mg", "tab", "Sanofi", { pop: 1, mg: 40 });
  P("lasix-amp", "Lasix 20 mg ampoule", "لازكس ٢٠ مجم أمبول", ["furosemide"], "20 mg/2 ml", "inj", "Sanofi", { pop: 3, mg: 20 });
  P("esidrex-25", "Esidrex 25 mg", "إيسيدريكس ٢٥ مجم", ["hydrochlorothiazide"], "25 mg", "tab", null, { pop: 4, mg: 25 });
  P("imdur-60", "Imdur 60 mg", "إمدور ٦٠ مجم", ["isosorbide mononitrate"], "60 mg", "tab", "AstraZeneca", { pop: 3, mg: 60 });
  P("gtn-sl-0.5", "Glyceryl trinitrate 0.5 mg sublingual", "نيتروجلسرين ٠٫٥ مجم تحت اللسان", ["glyceryl trinitrate"], "0.5 mg", "sl", null, { pop: 4, mg: 0.5 });
  P("lipitor-20", "Lipitor 20 mg", "ليبيتور ٢٠ مجم", ["atorvastatin"], "20 mg", "tab", "Viatris", { pop: 1, mg: 20 });
  P("lipitor-40", "Lipitor 40 mg", "ليبيتور ٤٠ مجم", ["atorvastatin"], "40 mg", "tab", "Viatris", { pop: 2, mg: 40 });
  P("ator-20", "Ator 20 mg", "أتور ٢٠ مجم", ["atorvastatin"], "20 mg", "tab", null, { pop: 1, mg: 20 });
  P("ator-40", "Ator 40 mg", "أتور ٤٠ مجم", ["atorvastatin"], "40 mg", "tab", null, { pop: 2, mg: 40 });
  P("zocor-20", "Zocor 20 mg", "زوكور ٢٠ مجم", ["simvastatin"], "20 mg", "tab", "Organon", { pop: 3, mg: 20 });
  P("crestor-10", "Crestor 10 mg", "كريستور ١٠ مجم", ["rosuvastatin"], "10 mg", "tab", "AstraZeneca", { pop: 2, mg: 10 });
  P("crestor-20", "Crestor 20 mg", "كريستور ٢٠ مجم", ["rosuvastatin"], "20 mg", "tab", "AstraZeneca", { pop: 3, mg: 20 });
  P("plavix-75", "Plavix 75 mg", "بلافيكس ٧٥ مجم", ["clopidogrel"], "75 mg", "tab", "Sanofi", { pop: 1, mg: 75 });
  P("marevan-1", "Marevan 1 mg", "ماريفان ١ مجم", ["warfarin"], "1 mg", "tab", null, { pop: 3, mg: 1 });
  P("marevan-5", "Marevan 5 mg", "ماريفان ٥ مجم", ["warfarin"], "5 mg", "tab", null, { pop: 2, mg: 5 });
  P("eliquis-2.5", "Eliquis 2.5 mg", "إليكويس ٢٫٥ مجم", ["apixaban"], "2.5 mg", "tab", "BMS-Pfizer", { pop: 2, mg: 2.5 });
  P("eliquis-5", "Eliquis 5 mg", "إليكويس ٥ مجم", ["apixaban"], "5 mg", "tab", "BMS-Pfizer", { pop: 1, mg: 5 });
  P("xarelto-20", "Xarelto 20 mg", "زاريلتو ٢٠ مجم", ["rivaroxaban"], "20 mg", "tab", "Bayer", { pop: 1, mg: 20 });
  P("xarelto-15", "Xarelto 15 mg", "زاريلتو ١٥ مجم", ["rivaroxaban"], "15 mg", "tab", "Bayer", { pop: 3, mg: 15 });
  P("viagra-50", "Viagra 50 mg", "فياجرا ٥٠ مجم", ["sildenafil"], "50 mg", "tab", "Viatris", { pop: 3, mg: 50 });
  /* diabetes */
  P("glucophage-500", "Glucophage 500 mg", "جلوكوفاج ٥٠٠ مجم", ["metformin"], "500 mg", "tab", "Merck", { pop: 1, mg: 500 });
  P("glucophage-850", "Glucophage 850 mg", "جلوكوفاج ٨٥٠ مجم", ["metformin"], "850 mg", "tab", "Merck", { pop: 2, mg: 850 });
  P("glucophage-1000", "Glucophage 1000 mg", "جلوكوفاج ١٠٠٠ مجم", ["metformin"], "1000 mg", "tab", "Merck", { pop: 2, mg: 1000 });
  P("cidophage-500", "Cidophage 500 mg", "سيدوفاج ٥٠٠ مجم", ["metformin"], "500 mg", "tab", "CID", { pop: 2, mg: 500 });
  P("cidophage-850", "Cidophage 850 mg", "سيدوفاج ٨٥٠ مجم", ["metformin"], "850 mg", "tab", "CID", { pop: 3, mg: 850 });
  P("cidophage-1000", "Cidophage 1000 mg", "سيدوفاج ١٠٠٠ مجم", ["metformin"], "1000 mg", "tab", "CID", { pop: 3, mg: 1000 });
  P("amaryl-2", "Amaryl 2 mg", "أماريل ٢ مجم", ["glimepiride"], "2 mg", "tab", "Sanofi", { pop: 1, mg: 2 });
  P("amaryl-3", "Amaryl 3 mg", "أماريل ٣ مجم", ["glimepiride"], "3 mg", "tab", "Sanofi", { pop: 2, mg: 3 });
  P("daonil-5", "Daonil 5 mg", "داونيل ٥ مجم", ["glibenclamide"], "5 mg", "tab", "Sanofi", { pop: 3, mg: 5 });
  P("diamicron-mr-60", "Diamicron MR 60 mg", "دياميكرون إم آر ٦٠ مجم", ["gliclazide"], "60 mg", "tab", "Servier", { pop: 2, mg: 60 });
  P("diamicron-mr-30", "Diamicron MR 30 mg", "دياميكرون إم آر ٣٠ مجم", ["gliclazide"], "30 mg", "tab", "Servier", { pop: 3, mg: 30 });
  P("jardiance-10", "Jardiance 10 mg", "جارديانس ١٠ مجم", ["empagliflozin"], "10 mg", "tab", "Boehringer Ingelheim", { pop: 1, mg: 10 });
  P("jardiance-25", "Jardiance 25 mg", "جارديانس ٢٥ مجم", ["empagliflozin"], "25 mg", "tab", "Boehringer Ingelheim", { pop: 3, mg: 25 });
  P("forxiga-10", "Forxiga 10 mg", "فورزيجا ١٠ مجم", ["dapagliflozin"], "10 mg", "tab", "AstraZeneca", { pop: 1, mg: 10 });
  P("trajenta-5", "Trajenta 5 mg", "تراجنتا ٥ مجم", ["linagliptin"], "5 mg", "tab", "Boehringer Ingelheim", { pop: 1, mg: 5 });
  P("januvia-100", "Januvia 100 mg", "جانوفيا ١٠٠ مجم", ["sitagliptin"], "100 mg", "tab", "MSD", { pop: 2, mg: 100 });
  P("lantus-solostar", "Lantus SoloStar 100 units/ml", "لانتوس سولوستار ١٠٠ وحدة/مل", ["insulin glargine"], "100 units/ml", "pen", "Sanofi", { pop: 1 });
  P("novorapid-flexpen", "NovoRapid FlexPen 100 units/ml", "نوفورابيد فليكس بن ١٠٠ وحدة/مل", ["insulin aspart"], "100 units/ml", "pen", "Novo Nordisk", { pop: 2 });
  P("mixtard-30", "Mixtard 30 100 units/ml", "ميكستارد ٣٠ ١٠٠ وحدة/مل", ["insulin human"], "100 units/ml", "inj", "Novo Nordisk", { pop: 2 });
  /* chest and allergy */
  P("ventolin-inhaler", "Ventolin inhaler 100 mcg", "فنتولين بخاخ ١٠٠ مكجم", ["salbutamol"], "100 mcg/dose", "inhaler", "GSK", { pop: 1 });
  P("ventolin-syr", "Ventolin syrup 2 mg/5 ml", "فنتولين شراب ٢ مجم/٥ مل", ["salbutamol"], "2 mg/5 ml", "syrup", "GSK", { pop: 3, conc: [2, 5] });
  P("farcolin-inhaler", "Farcolin inhaler 100 mcg", "فاركولين بخاخ ١٠٠ مكجم", ["salbutamol"], "100 mcg/dose", "inhaler", "Pharco", { pop: 2 });
  P("pulmicort-200", "Pulmicort Turbuhaler 200 mcg", "بلميكورت تيربيوهيلر ٢٠٠ مكجم", ["budesonide"], "200 mcg/dose", "inhaler", "AstraZeneca", { pop: 3 });
  P("mucosolvan-syr", "Mucosolvan syrup 15 mg/5 ml", "ميوكوسولفان شراب ١٥ مجم/٥ مل", ["ambroxol"], "15 mg/5 ml", "syrup", "Opella", { otc: true, pop: 2, conc: [15, 5] });
  P("mucosolvan-30", "Mucosolvan 30 mg", "ميوكوسولفان ٣٠ مجم", ["ambroxol"], "30 mg", "tab", "Opella", { otc: true, pop: 3, mg: 30 });
  P("zyrtec-10", "Zyrtec 10 mg", "زيرتك ١٠ مجم", ["cetirizine"], "10 mg", "tab", "UCB", { otc: true, pop: 1, mg: 10 });
  P("zyrtec-syr", "Zyrtec syrup 5 mg/5 ml", "زيرتك شراب ٥ مجم/٥ مل", ["cetirizine"], "5 mg/5 ml", "syrup", "UCB", { otc: true, pop: 2, conc: [5, 5] });
  P("claritine-10", "Claritine 10 mg", "كلاريتين ١٠ مجم", ["loratadine"], "10 mg", "tab", "Bayer", { otc: true, pop: 1, mg: 10 });
  P("claritine-syr", "Claritine syrup 5 mg/5 ml", "كلاريتين شراب ٥ مجم/٥ مل", ["loratadine"], "5 mg/5 ml", "syrup", "Bayer", { otc: true, pop: 3, conc: [5, 5] });
  P("aerius-5", "Aerius 5 mg", "إيريوس ٥ مجم", ["desloratadine"], "5 mg", "tab", "Organon", { otc: true, pop: 3, mg: 5 });
  P("telfast-120", "Telfast 120 mg", "تلفاست ١٢٠ مجم", ["fexofenadine"], "120 mg", "tab", "Opella", { otc: true, pop: 1, mg: 120 });
  P("telfast-180", "Telfast 180 mg", "تلفاست ١٨٠ مجم", ["fexofenadine"], "180 mg", "tab", "Opella", { otc: true, pop: 2, mg: 180 });
  P("avil-25", "Avil 25 mg", "أفيل ٢٥ مجم", ["pheniramine"], "25 mg", "tab", "Sanofi", { otc: true, pop: 3, mg: 25 });
  P("avil-amp", "Avil ampoule 45.5 mg/2 ml", "أفيل أمبول", ["pheniramine"], "45.5 mg/2 ml", "inj", "Sanofi", { pop: 3 });
  P("atarax-25", "Atarax 25 mg", "أتاراكس ٢٥ مجم", ["hydroxyzine"], "25 mg", "tab", "UCB", { pop: 3, mg: 25 });
  P("otrivin-0.1", "Otrivin 0.1% nasal spray", "أوتريفين ٠٫١٪ بخاخ أنف", ["xylometazoline"], "0.1%", "nasal", "Haleon", { otc: true, pop: 1 });
  P("otrivin-0.05", "Otrivin 0.05% paediatric nasal drops", "أوتريفين ٠٫٠٥٪ نقط أطفال", ["xylometazoline"], "0.05%", "nasal", "Haleon", { otc: true, pop: 2 });
  P("congestal", "Congestal", "كونجستال", ["paracetamol", "pseudoephedrine", "chlorpheniramine"], "650/60/4 mg", "tab", "Sigma", { otc: true, pop: 1, mg: 650 });
  /* nerves and sleep */
  P("xanax-0.25", "Xanax 0.25 mg", "زاناكس ٠٫٢٥ مجم", ["alprazolam"], "0.25 mg", "tab", "Viatris", { pop: 3, mg: 0.25 });
  P("valium-5", "Valium 5 mg", "فاليوم ٥ مجم", ["diazepam"], "5 mg", "tab", "Roche", { pop: 3, mg: 5 });
  P("rivotril-0.5", "Rivotril 0.5 mg", "ريفوتريل ٠٫٥ مجم", ["clonazepam"], "0.5 mg", "tab", "Roche", { pop: 3, mg: 0.5 });
  /* thyroid, vitamins, minerals */
  P("eltroxin-50", "Eltroxin 50 mcg", "إلتروكسين ٥٠ مكجم", ["levothyroxine"], "50 mcg", "tab", "Aspen", { pop: 1 });
  P("eltroxin-100", "Eltroxin 100 mcg", "إلتروكسين ١٠٠ مكجم", ["levothyroxine"], "100 mcg", "tab", "Aspen", { pop: 2 });
  P("euthyrox-50", "Euthyrox 50 mcg", "يوثيروكس ٥٠ مكجم", ["levothyroxine"], "50 mcg", "tab", "Merck", { pop: 2 });
  P("vidrop", "Vidrop oral drops 2800 IU/ml", "فيدروب نقط ٢٨٠٠ وحدة/مل", ["cholecalciferol"], "2800 IU/ml", "drops", "MUP", { otc: true, pop: 1 });
  P("devarol-s", "Devarol-S 200,000 IU ampoule", "ديفارول-إس ٢٠٠ ألف وحدة أمبول", ["cholecalciferol"], "200,000 IU/2 ml", "inj", null, { pop: 2 });
  P("folic-5", "Folic acid 5 mg", "حمض الفوليك ٥ مجم", ["folic acid"], "5 mg", "tab", null, { otc: true, pop: 1, mg: 5 });
  P("ferrotron-150", "Ferrotron 150 mg", "فيروترون ١٥٠ مجم", ["ferrous sulfate"], "150 mg", "cap", null, { otc: true, pop: 2, mg: 150 });
  P("calcimate-500", "Calcimate 500 mg", "كالسيميت ٥٠٠ مجم", ["calcium carbonate"], "500 mg", "tab", null, { otc: true, pop: 3, mg: 500 });
  /* eye */
  P("xalatan", "Xalatan 0.005% eye drops", "زالاتان ٠٫٠٠٥٪ قطرة", ["latanoprost"], "0.005%", "eye", "Viatris", { pop: 1 });
  P("timolol-0.5", "Timolol 0.5% eye drops", "تيمولول ٠٫٥٪ قطرة", ["timolol"], "0.5%", "eye", null, { pop: 2 });

  var BY = {};
  LIST.forEach(function (p) { BY[p.id] = p; });

  /* ---------- Normalising and matching ---------- */
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  function norm(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(/[ً-ٰٟـ]/g, "")      /* tashkeel, tatweel */
      .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
      .replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); }).replace(/٫/g, ".")
      .replace(/[-_/().,+%]/g, " ").replace(/\s+/g, " ").trim();
  }
  function compact(s) { return norm(s).replace(/\s+/g, ""); }
  /* Levenshtein distance with an early cut-off */
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  /* searchable keys per product: [text, weight] */
  function keysOf(p) {
    var k = [];
    var base = p.brand.split(" ")[0];
    k.push([norm(p.brand), 100], [compact(base), 98], [norm(p.brandAr), 100], [compact(p.brandAr.split(" ")[0]), 98]);
    p.ingredient.forEach(function (g) { var x = I[g]; k.push([norm(g), 72]); if (x) k.push([norm(x.ar), 72]); });
    return k;
  }
  var KEYS = {};
  LIST.forEach(function (p) { KEYS[p.id] = keysOf(p); });
  function scoreOf(p, q, qc) {
    var best = 0;
    KEYS[p.id].forEach(function (kw) {
      var t = kw[0], w = kw[1], s = 0;
      if (t.indexOf(q) === 0 || t.replace(/\s+/g, "").indexOf(qc) === 0) s = w;
      else if ((" " + t).indexOf(" " + q) !== -1) s = w - 10;
      else if (q.length >= 3 && t.indexOf(q) !== -1) s = w - 40;
      else if (qc.length >= 4) {
        /* typo-tolerant prefix: compare with the start of the key */
        var head = t.replace(/\s+/g, "").slice(0, qc.length), d = lev(qc, head, qc.length >= 7 ? 2 : 1);
        var head2 = t.replace(/\s+/g, "").slice(0, qc.length + 1), d2 = lev(qc, head2, qc.length >= 7 ? 2 : 1);
        if (Math.min(d, d2) <= (qc.length >= 7 ? 2 : 1)) s = w - 55;
      }
      if (s > best) best = s;
    });
    return best;
  }
  function pub(p) {
    return { id: p.id, brand: p.brand, brandAr: p.brandAr, ingredient: p.ingredient.slice(), strength: p.strength, form: p.form,
      company: p.company, otc: p.otc, conc: p.conc ? p.conc.slice() : null, mg: p.mg, peds: p.peds, chronic: isChronic(p) };
  }
  function isChronic(p) { return p.ingredient.some(function (g) { return I[g] && I[g].chronic; }); }

  /* search(q, {limit, form, otc, chronic}) — Arabic or Latin, brand or ingredient, prefix + small typos */
  function search(q, o) {
    o = o || {};
    var limit = o.limit || 12, nq = norm(q), qc = nq.replace(/\s+/g, "");
    var pool = LIST.filter(function (p) {
      if (o.form && FORMS[p.form] && FORMS[p.form].group !== o.form && p.form !== o.form) return false;
      if (o.otc === true && !p.otc) return false;
      if (o.chronic === true && !isChronic(p)) return false;
      return true;
    });
    if (!nq) return pool.slice().sort(function (a, b) { return a.pop - b.pop || a.brand.localeCompare(b.brand); }).slice(0, limit).map(pub);
    /* a strength typed after the name narrows the list ("augmentin 625", "concor 5") */
    var parts = nq.split(" "), num = null;
    if (parts.length > 1 && /^\d+(\.\d+)?$/.test(parts[parts.length - 1])) { num = parts.pop(); nq = parts.join(" "); qc = nq.replace(/\s+/g, ""); }
    var hits = [];
    pool.forEach(function (p) {
      var s = scoreOf(p, nq, qc);
      if (!s) return;
      if (num) { if ((" " + norm(p.strength) + " " + norm(p.brand)).indexOf(" " + num) !== -1) s += 6; else s -= 30; }
      if (s > 0) hits.push({ p: p, s: s });
    });
    hits.sort(function (a, b) { return b.s - a.s || a.p.pop - b.p.pop || a.p.brand.localeCompare(b.p.brand); });
    return hits.slice(0, limit).map(function (h) { return pub(h.p); });
  }
  function get(id) { return BY[id] ? pub(BY[id]) : null; }
  function ingKey(p) { return p.ingredient.slice().sort().join("+"); }
  function strengthKey(p) { return norm(p.strength).replace(/\s+/g, ""); }
  function formGroup(p) { return FORMS[p.form] ? FORMS[p.form].group : p.form; }
  /* same ingredient(s) + same strength + same kind of form, other brands */
  function alternatives(id) {
    var p = BY[id]; if (!p) return [];
    var base = p.brand.split(" ")[0];
    return LIST.filter(function (x) {
      return x.id !== id && x.brand.split(" ")[0] !== base && ingKey(x) === ingKey(p) && strengthKey(x) === strengthKey(p) && formGroup(x) === formGroup(p);
    }).sort(function (a, b) { return a.pop - b.pop; }).map(pub);
  }
  /* other strengths / forms of the same brand */
  function family(id) {
    var p = BY[id]; if (!p) return [];
    var base = p.brand.split(" ")[0];
    return LIST.filter(function (x) { return x.brand.split(" ")[0] === base; }).map(pub);
  }
  function byIngredient(inn) { var n = norm(inn); return LIST.filter(function (p) { return p.ingredient.indexOf(n) !== -1; }).sort(function (a, b) { return a.pop - b.pop; }).map(pub); }
  /* best product for a free-text name like "Augmentin 1 g" or "Concor 5 mg" (null when nothing fits well) */
  function match(name) {
    var n = norm(name); if (!n) return null;
    var first = n.split(" ")[0], exact = null;
    LIST.forEach(function (p) { if (!exact && norm(p.brand) === n) exact = p; });
    if (exact) return pub(exact);
    var cands = LIST.filter(function (p) { return compact(p.brand.split(" ")[0]) === first.replace(/\s+/g, "") || norm(p.brandAr.split(" ")[0]) === first; });
    if (!cands.length) return null;
    var nums = n.match(/\d+(\.\d+)?/g) || [];
    cands.sort(function (a, b) {
      var sa = nums.filter(function (x) { return (" " + norm(a.brand) + " " + norm(a.strength) + " ").indexOf(" " + x + " ") !== -1; }).length;
      var sb = nums.filter(function (x) { return (" " + norm(b.brand) + " " + norm(b.strength) + " ").indexOf(" " + x + " ") !== -1; }).length;
      var fa = /susp|syrup|شراب|معلق/.test(n) === /susp|syrup/.test(a.form) ? 1 : 0, fb = /susp|syrup|شراب|معلق/.test(n) === /susp|syrup/.test(b.form) ? 1 : 0;
      return (sb - sa) || (fb - fa) || a.pop - b.pop;
    });
    return pub(cands[0]);
  }
  /* product for a patient's active medicine {ingredient, brand, strength} */
  function fromMed(m) {
    if (!m) return null;
    var hit = match((m.brand || "") + " " + (m.strength || ""));
    if (hit && hit.ingredient.indexOf(m.ingredient) !== -1) return hit;
    var s = norm(m.strength || "").replace(/\s+/g, "");
    var list = LIST.filter(function (p) { return p.ingredient.length === 1 && p.ingredient[0] === m.ingredient; });
    var same = list.filter(function (p) { return strengthKey(p) === s; })[0];
    return same ? pub(same) : list[0] ? pub(list[0]) : null;
  }
  function ingredient(inn) { var x = I[norm(inn)] || I[inn]; return x ? { id: x.id, ar: x.ar, en: x.en, cls: x.cls.slice(), chronic: x.chronic, preg: x.preg, sig: x.sig.slice() } : null; }
  /* "amoxicillin + clavulanic acid" in the language asked */
  function ingredientText(p, lang) {
    var list = p && p.ingredient ? p.ingredient : [];
    return list.map(function (g) { var x = I[g]; return x ? (lang === "ar" ? x.ar : x.en) : g; }).join(" + ");
  }
  /* default printed line for a product: {dose, doseEn, freq, dur, instr} */
  function defaultLine(id) {
    var p = BY[id]; if (!p) return null;
    var f = FORMS[p.form] || FORMS.tab, main = I[p.ingredient.indexOf("clavulanic acid") !== -1 ? "clavulanic acid" : p.ingredient[0]], sig = main ? main.sig : ["مرتين يوميًا", "٥ أيام", "بعد الأكل"];
    return { dose: f.unit[0], doseEn: f.unit[1], freq: sig[0], dur: sig[1], instr: sig[2] };
  }
  /* strength in mg of the main ingredient per unit (tablets) or per ml (liquids) */
  function mgOf(id) { var p = BY[id]; if (!p) return null; if (p.conc) return p.conc[0] / p.conc[1]; return p.mg; }

  var API = {
    LABEL: LABEL, FORMS: FORMS, norm: norm, lev: lev,
    search: search, get: get, alternatives: alternatives, family: family, byIngredient: byIngredient, match: match, fromMed: fromMed,
    ingredient: ingredient, ingredientText: ingredientText, defaultLine: defaultLine, mgOf: mgOf,
    all: function () { return LIST.map(pub); }, ingredients: function () { return Object.keys(I).map(ingredient); },
    count: function () { return { products: LIST.length, ingredients: Object.keys(I).length }; }
  };
  root.TamargiDrugs = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
