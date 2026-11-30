/* Tamargi prototype — FAKE clinical demo content (window.TamargiClinical).
   Load AFTER demo-data.js and BEFORE shell.js on clinical screens
   (visit-note, prescription-builder, prescription-print, rx-favourites, settings-templates).
   Holds what demo-data.js does not: drug lines, Rx favourites and sets, visit templates,
   ICD-10 labels, exam rows and text shortcuts, all keyed by SPECIALTY (the specialty belongs
   to the doctor: tenancy-model §3 rule 1), plus helpers that turn a demo appointment into a
   "current visit" (patient, doctor, branch, room, history, letterhead).
   Drug names are public trade names; usage counts and everything else are invented.
   Plain ES5, works from file://. */
(function () {
  "use strict";
  var D = window.TamargiData;
  if (!D) return;
  var K = {};

  /* ---------- Vocabularies (Arabic is printed on the Rx; English shown in the UI) ---------- */
  K.FREQ = [["مرة يوميًا", "Once daily"], ["مرتين يوميًا", "Twice daily"], ["٣ مرات يوميًا", "3 times daily"], ["كل ٦ ساعات", "Every 6 h"], ["كل ٨ ساعات", "Every 8 h"], ["كل ١٢ ساعة", "Every 12 h"], ["قبل النوم", "At bedtime"], ["عند اللزوم", "As needed"]];
  K.DUR = [["٣ أيام", "3 days"], ["٥ أيام", "5 days"], ["٧ أيام", "7 days"], ["١٠ أيام", "10 days"], ["١٤ يوم", "14 days"], ["شهر", "1 month"], ["مستمر", "Ongoing"], ["عند اللزوم", "As needed"]];
  K.INSTR = [["بعد الأكل", "After meals"], ["قبل الأكل", "Before meals"], ["على الريق", "Empty stomach"], ["قبل النوم", "At bedtime"], ["مع الأكل", "With meals"], ["", "None"]];
  K.INSTR_EN = { "بعد الأكل": "After meals", "قبل الأكل": "Before meals", "على الريق": "Empty stomach", "قبل النوم": "At bedtime", "مع الأكل": "With meals",
    "لا تزيد عن ٥ أيام": "Max 5 days", "في نص كوب ماء": "In ½ glass of water", "عند المغص": "For colic", "بعد كل مرة إسهال": "After each loose stool",
    "طبقة رفيعة": "Thin layer", "بالليل على الوش كله": "At night, whole face", "قبل الخروج بنص ساعة": "30 min before going out", "مضمضة ثم تفل": "Rinse, then spit" };
  K.FAM = { penicillin: ["بنسلين", "Penicillin"], nsaid: ["مسكنات NSAID", "NSAID"], macrolide: ["ماكروليد", "Macrolide"], ceph: ["سيفالوسبورين", "Cephalosporin"], sulfa: ["سلفا", "Sulfa"], tetra: ["تتراسيكلين", "Tetracycline"] };
  K.FORM_EN = { "أقراص": "Tablets", "كبسول": "Capsules", "شراب": "Syrup", "معلق": "Suspension", "بخاخ أنف": "Nasal spray", "أكياس": "Sachets", "كريم / مرهم": "Cream / ointment", "جل": "Gel", "حقن": "Injection", "نقط": "Drops", "أقراص فوار": "Effervescent", "غسول فم": "Mouthwash", "استحلاب": "Lozenges", "قطرة عين": "Eye drops", "قلم إنسولين": "Insulin pen" };
  K.MONTHS = { ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
  K.PEN = /amox|augmentin|penicil|ampicil|cloxacil|unasyn|megamox|hibiotic|curam|e-?mox|fluclox/i;

  /* ---------- Drug lines: id -> {drug, g (generic), form, dose, doseEn, freq, dur, instr, fam?, preg?} ---------- */
  function R(drug, g, form, dose, doseEn, freq, dur, instr, extra) {
    var r = { drug: drug, g: g, form: form, dose: dose, doseEn: doseEn, freq: freq, dur: dur, instr: instr || "" };
    if (extra) for (var k in extra) r[k] = extra[k];
    return r;
  }
  K.drugs = {
    /* general / internal medicine */
    panadol:    R("Panadol 500 mg", "paracetamol", "أقراص", "قرص", "1 tab", "كل ٨ ساعات", "٥ أيام", "بعد الأكل"),
    congestal:  R("Congestal", "paracetamol + pseudoephedrine", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "٣ أيام", "بعد الأكل", { preg: true }),
    augmentin:  R("Augmentin 1 g", "amoxicillin + clavulanate", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "٧ أيام", "بعد الأكل", { fam: "penicillin" }),
    controloc:  R("Controloc 40 mg", "pantoprazole", "أقراص", "قرص", "1 tab", "مرة يوميًا", "١٤ يوم", "على الريق"),
    concor:     R("Concor 5 mg", "bisoprolol", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "بعد الأكل"),
    brufen:     R("Brufen 400 mg", "ibuprofen", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "٣ أيام", "بعد الأكل", { fam: "nsaid", preg: true }),
    xithrone:   R("Xithrone 500 mg", "azithromycin", "كبسول", "كبسولة", "1 cap", "مرة يوميًا", "٣ أيام", "قبل الأكل", { fam: "macrolide" }),
    klacid:     R("Klacid 500 mg", "clarithromycin", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "٧ أيام", "بعد الأكل", { fam: "macrolide" }),
    antinal:    R("Antinal 200 mg", "nifuroxazide", "كبسول", "كبسولة", "1 cap", "كل ٦ ساعات", "٣ أيام", ""),
    otrivin:    R("Otrivin 0.1% nasal spray", "xylometazoline", "بخاخ أنف", "بخة بكل فتحة", "1 puff/nostril", "مرتين يوميًا", "٥ أيام", "لا تزيد عن ٥ أيام"),
    buscopan:   R("Buscopan 10 mg", "hyoscine", "أقراص", "قرص", "1 tab", "٣ مرات يوميًا", "عند اللزوم", "عند المغص"),
    telfast:    R("Telfast 120 mg", "fexofenadine", "أقراص", "قرص", "1 tab", "مرة يوميًا", "٧ أيام", ""),
    glucophage: R("Glucophage 500 mg", "metformin", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "مستمر", "مع الأكل"),
    mucosolvan: R("Mucosolvan syrup", "ambroxol", "شراب", "١٠ مل", "10 ml", "٣ مرات يوميًا", "٧ أيام", "بعد الأكل"),
    vitacid:    R("Vitacid C 500 mg effervescent", "vitamin C", "أقراص فوار", "قرص فوار", "1 eff. tab", "مرة يوميًا", "١٠ أيام", "في نص كوب ماء"),
    strepsils:  R("Strepsils lozenges", "amylmetacresol", "استحلاب", "استحلاب", "1 lozenge", "كل ٦ ساعات", "٥ أيام", ""),
    rehydran:   R("Rehydran sachets", "ORS", "أكياس", "كيس في كوب ماء", "1 sachet", "عند اللزوم", "٣ أيام", "بعد كل مرة إسهال"),
    nexium:     R("Nexium 40 mg", "esomeprazole", "أقراص", "قرص", "1 tab", "مرة يوميًا", "١٤ يوم", "على الريق"),
    motilium:   R("Motilium 10 mg", "domperidone", "أقراص", "قرص", "1 tab", "٣ مرات يوميًا", "٧ أيام", "قبل الأكل"),
    gaviscon:   R("Gaviscon Advance susp.", "alginate", "معلق", "١٠ مل", "10 ml", "٣ مرات يوميًا", "عند اللزوم", "بعد الأكل"),
    /* dermatology / laser */
    zyrtec:     R("Zyrtec 10 mg", "cetirizine", "أقراص", "قرص", "1 tab", "قبل النوم", "١٤ يوم", ""),
    fucidin:    R("Fucidin 2% cream", "fusidic acid", "كريم / مرهم", "دهان", "apply", "مرتين يوميًا", "٧ أيام", "طبقة رفيعة"),
    differin:   R("Differin 0.1% gel", "adapalene", "جل", "دهان", "apply", "قبل النوم", "شهر", "بالليل على الوش كله", { preg: true }),
    lamisil:    R("Lamisil 1% cream", "terbinafine", "كريم / مرهم", "دهان", "apply", "مرتين يوميًا", "١٤ يوم", "طبقة رفيعة"),
    fluclox:    R("Flucloxacillin 500 mg", "flucloxacillin", "كبسول", "كبسولة", "1 cap", "كل ٦ ساعات", "٧ أيام", "قبل الأكل", { fam: "penicillin" }),
    betnovate:  R("Betnovate 0.1% cream", "betamethasone", "كريم / مرهم", "دهان", "apply", "مرتين يوميًا", "٧ أيام", "طبقة رفيعة"),
    doxy:       R("Vibramycin 100 mg", "doxycycline", "كبسول", "كبسولة", "1 cap", "مرة يوميًا", "شهر", "بعد الأكل", { fam: "tetra", preg: true }),
    sunblock:   R("Sunscreen SPF 50+ cream", "sunscreen", "كريم / مرهم", "دهان", "apply", "مرتين يوميًا", "مستمر", "قبل الخروج بنص ساعة"),
    /* paediatrics (child doses) */
    cetal:      R("Cetal syrup 120 mg/5 ml", "paracetamol", "شراب", "٥ مل", "5 ml", "كل ٦ ساعات", "عند اللزوم", ""),
    brufenSyr:  R("Brufen syrup 100 mg/5 ml", "ibuprofen", "شراب", "٥ مل", "5 ml", "كل ٨ ساعات", "٣ أيام", "بعد الأكل", { fam: "nsaid" }),
    augSusp:    R("Augmentin 457 mg/5 ml susp.", "amoxicillin + clavulanate", "معلق", "٥ مل", "5 ml", "كل ١٢ ساعة", "٧ أيام", "بعد الأكل", { fam: "penicillin" }),
    zithroSusp: R("Zithromax 200 mg/5 ml susp.", "azithromycin", "معلق", "٥ مل", "5 ml", "مرة يوميًا", "٣ أيام", "قبل الأكل", { fam: "macrolide" }),
    otrivinPed: R("Otrivin 0.05% paediatric drops", "xylometazoline", "نقط", "نقطة بكل فتحة", "1 drop/nostril", "مرتين يوميًا", "٣ أيام", ""),
    /* ENT */
    ciprodex:   R("Ciprodex ear drops", "ciprofloxacin + dexamethasone", "نقط", "٤ نقط بالأذن", "4 drops", "مرتين يوميًا", "٧ أيام", ""),
    avamys:     R("Avamys nasal spray", "fluticasone furoate", "بخاخ أنف", "بختين بكل فتحة", "2 puffs/nostril", "مرة يوميًا", "شهر", ""),
    /* dental */
    flagyl:     R("Flagyl 500 mg", "metronidazole", "أقراص", "قرص", "1 tab", "كل ٨ ساعات", "٧ أيام", "بعد الأكل", { preg: true }),
    panadolX:   R("Panadol Extra", "paracetamol + caffeine", "أقراص", "قرص", "1 tab", "كل ٨ ساعات", "٣ أيام", "بعد الأكل"),
    hexitol:    R("Hexitol mouthwash", "chlorhexidine", "غسول فم", "١٥ مل", "15 ml", "مرتين يوميًا", "٧ أيام", "مضمضة ثم تفل"),
    /* OB/GYN */
    folic:      R("Folic acid 5 mg", "folic acid", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", ""),
    feroglobin: R("Feroglobin capsules", "iron + vitamins", "كبسول", "كبسولة", "1 cap", "مرة يوميًا", "شهر", "بعد الأكل"),
    calmag:     R("Cal-Mag tablets", "calcium + magnesium", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "شهر", "بعد الأكل"),
    gynodakt:   R("Gyno-Daktarin vaginal cream", "miconazole", "كريم / مرهم", "أبلكيتور", "1 applicator", "قبل النوم", "٧ أيام", ""),
    /* cardiology */
    amlodipine: R("Norvasc 5 mg", "amlodipine", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", ""),
    atorva:     R("Lipitor 20 mg", "atorvastatin", "أقراص", "قرص", "1 tab", "قبل النوم", "مستمر", ""),
    aspocid:    R("Aspocid 75 mg", "aspirin", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "بعد الأكل", { fam: "nsaid" }),
    apixaban:   R("Eliquis 5 mg", "apixaban", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "مستمر", ""),
    lasix:      R("Lasix 40 mg", "furosemide", "أقراص", "قرص", "1 tab", "مرة يوميًا", "٧ أيام", "الصبح", { fam: "sulfa" }),
    /* diabetes and endocrine */
    gliclazide: R("Diamicron MR 60 mg", "gliclazide", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "مع الفطار", { fam: "sulfa" }),
    empagli:    R("Jardiance 10 mg", "empagliflozin", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "الصبح"),
    glargine:   R("Lantus SoloStar", "insulin glargine", "قلم إنسولين", "١٦ وحدة", "16 units", "مرة يوميًا", "مستمر", "قبل النوم"),
    eltroxin:   R("Eltroxin 50 mcg", "levothyroxine", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "على الريق"),
    /* ophthalmology */
    xalatan:    R("Xalatan 0.005% eye drops", "latanoprost", "قطرة عين", "نقطة في كل عين", "1 drop each eye", "قبل النوم", "مستمر", ""),
    timolol:    R("Timolol 0.5% eye drops", "timolol", "قطرة عين", "نقطة في كل عين", "1 drop each eye", "مرتين يوميًا", "مستمر", ""),
    tobradex:   R("Tobradex eye drops", "tobramycin + dexamethasone", "قطرة عين", "نقطة", "1 drop", "كل ٦ ساعات", "٧ أيام", ""),
    tears:      R("Tears Guard eye drops", "artificial tears", "قطرة عين", "نقطة", "1 drop", "٤ مرات يوميًا", "شهر", ""),
    /* orthopaedics */
    celebrex:   R("Celebrex 200 mg", "celecoxib", "كبسول", "كبسولة", "1 cap", "مرة يوميًا", "١٠ أيام", "بعد الأكل", { fam: "nsaid", preg: true }),
    voltarenGel: R("Voltaren Emulgel", "diclofenac gel", "جل", "دهان", "apply", "٣ مرات يوميًا", "١٤ يوم", "مساج خفيف", { fam: "nsaid" }),
    jointFlex:  R("Jointace", "glucosamine + chondroitin", "أقراص", "قرص", "1 tab", "مرة يوميًا", "٣ شهور", "بعد الأكل"),
    myolgin:    R("Myolgin", "paracetamol + chlorzoxazone", "أقراص", "قرص", "1 tab", "كل ٨ ساعات", "٥ أيام", "بعد الأكل")
  };
  K.drug = function (id) { return K.drugs[id] || null; };

  /* ---------- Specialty -> which content pack (laser shares the derma pack) ---------- */
  K.packOf = function (sp) { var x = D.specialties && D.specialties[sp]; return x && x.pack ? x.pack : sp === "laser" ? "derma" : sp; };

  /* ---------- Rx favourites per specialty pack: [drugId, uses, lastAr, lastEn] (order = builder order) ---------- */
  K.favs = {
    im:    [["panadol", 212, "اليوم", "Today"], ["congestal", 164, "أمس", "Yesterday"], ["augmentin", 131, "أمس", "Yesterday"], ["controloc", 120, "١٢ نوفمبر", "12 Nov"],
            ["concor", 104, "اليوم", "Today"], ["brufen", 97, "١٣ نوفمبر", "13 Nov"], ["xithrone", 88, "اليوم", "Today"], ["antinal", 76, "١٠ نوفمبر", "10 Nov"],
            ["otrivin", 69, "اليوم", "Today"], ["buscopan", 54, "٩ نوفمبر", "9 Nov"], ["telfast", 45, "٢ نوفمبر", "2 Nov"], ["glucophage", 44, "أمس", "Yesterday"],
            ["klacid", 41, "٨ نوفمبر", "8 Nov"], ["vitacid", 38, "اليوم", "Today"]],
    derma: [["zyrtec", 140, "اليوم", "Today"], ["fucidin", 122, "اليوم", "Today"], ["differin", 98, "أمس", "Yesterday"], ["lamisil", 81, "١٢ نوفمبر", "12 Nov"],
            ["fluclox", 60, "١١ نوفمبر", "11 Nov"], ["betnovate", 55, "أمس", "Yesterday"], ["doxy", 47, "١٠ نوفمبر", "10 Nov"], ["sunblock", 38, "اليوم", "Today"]],
    peds:  [["cetal", 188, "اليوم", "Today"], ["augSusp", 121, "اليوم", "Today"], ["brufenSyr", 96, "أمس", "Yesterday"], ["zithroSusp", 72, "١٢ نوفمبر", "12 Nov"],
            ["otrivinPed", 64, "أمس", "Yesterday"], ["rehydran", 58, "١٣ نوفمبر", "13 Nov"], ["mucosolvan", 40, "٩ نوفمبر", "9 Nov"]],
    ent:   [["augmentin", 102, "اليوم", "Today"], ["avamys", 90, "أمس", "Yesterday"], ["ciprodex", 77, "اليوم", "Today"], ["otrivin", 70, "١٢ نوفمبر", "12 Nov"],
            ["brufen", 61, "أمس", "Yesterday"], ["telfast", 44, "١٠ نوفمبر", "10 Nov"], ["xithrone", 39, "٨ نوفمبر", "8 Nov"]],
    dent:  [["brufen", 150, "اليوم", "Today"], ["augmentin", 98, "اليوم", "Today"], ["flagyl", 74, "أمس", "Yesterday"], ["panadolX", 66, "١٣ نوفمبر", "13 Nov"], ["hexitol", 59, "أمس", "Yesterday"]],
    gyn:   [["folic", 133, "اليوم", "Today"], ["feroglobin", 109, "اليوم", "Today"], ["calmag", 92, "أمس", "Yesterday"], ["gynodakt", 57, "١٢ نوفمبر", "12 Nov"],
            ["flagyl", 41, "١٠ نوفمبر", "10 Nov"], ["panadol", 37, "أمس", "Yesterday"]],
    cardio: [["amlodipine", 142, "اليوم", "Today"], ["concor", 128, "اليوم", "Today"], ["atorva", 117, "أمس", "Yesterday"], ["aspocid", 96, "١٢ نوفمبر", "12 Nov"],
             ["apixaban", 51, "اليوم", "Today"], ["lasix", 33, "١٠ نوفمبر", "10 Nov"]],
    endo:  [["glucophage", 160, "اليوم", "Today"], ["gliclazide", 88, "أمس", "Yesterday"], ["empagli", 74, "اليوم", "Today"], ["glargine", 52, "١٢ نوفمبر", "12 Nov"],
            ["eltroxin", 47, "١٣ نوفمبر", "13 Nov"], ["atorva", 30, "٩ نوفمبر", "9 Nov"]],
    ophtha: [["xalatan", 66, "اليوم", "Today"], ["tears", 61, "اليوم", "Today"], ["tobradex", 49, "أمس", "Yesterday"], ["timolol", 35, "١١ نوفمبر", "11 Nov"]],
    ortho: [["celebrex", 98, "اليوم", "Today"], ["voltarenGel", 90, "اليوم", "Today"], ["myolgin", 72, "أمس", "Yesterday"], ["jointFlex", 41, "١٢ نوفمبر", "12 Nov"], ["panadol", 30, "١٠ نوفمبر", "10 Nov"]]
  };
  /* Rx sets per pack */
  K.sets = {
    im:    [{ ar: "نزلة برد — بالغين", en: "URTI — adult", dx: "J06.9", items: ["panadol", "congestal", "otrivin", "vitacid"], uses: 58 },
            { ar: "التهاب حلق بكتيري", en: "Bacterial sore throat", dx: "J02.9", items: ["augmentin", "panadol", "vitacid"], uses: 41 },
            { ar: "نزلة معوية", en: "Gastroenteritis", dx: "A09", items: ["antinal", "buscopan"], uses: 27 },
            { ar: "حموضة وارتجاع", en: "Reflux / GERD", dx: "K21.9", items: ["controloc"], uses: 19 },
            { ar: "حساسية موسمية", en: "Seasonal allergy", dx: "J30.2", items: ["telfast", "otrivin"], uses: 12 }],
    derma: [{ ar: "حب شباب متوسط", en: "Moderate acne", dx: "L70.0", items: ["differin", "doxy", "sunblock"], uses: 44 },
            { ar: "فطريات جلد", en: "Tinea corporis", dx: "B35.4", items: ["lamisil", "zyrtec"], uses: 31 },
            { ar: "قوباء (إمبتيجو)", en: "Impetigo", dx: "L01.0", items: ["fucidin", "fluclox"], uses: 18 },
            { ar: "إكزيما", en: "Eczema", dx: "L30.9", items: ["betnovate", "zyrtec"], uses: 15 }],
    peds:  [{ ar: "التهاب لوز (أطفال)", en: "Tonsillitis — child", dx: "J03.9", items: ["augSusp", "cetal"], uses: 52 },
            { ar: "نزلة برد (أطفال)", en: "URTI — child", dx: "J06.9", items: ["cetal", "otrivinPed", "mucosolvan"], uses: 47 },
            { ar: "نزلة معوية (أطفال)", en: "Gastroenteritis — child", dx: "A09", items: ["rehydran", "cetal"], uses: 22 }],
    ent:   [{ ar: "التهاب أذن خارجية", en: "Otitis externa", dx: "H60.9", items: ["ciprodex", "brufen"], uses: 33 },
            { ar: "التهاب جيوب", en: "Acute sinusitis", dx: "J01.9", items: ["augmentin", "avamys", "otrivin"], uses: 29 },
            { ar: "حساسية أنف", en: "Allergic rhinitis", dx: "J30.4", items: ["avamys", "telfast"], uses: 21 }],
    dent:  [{ ar: "خراج سن", en: "Dental abscess", dx: "K04.7", items: ["augmentin", "flagyl", "brufen"], uses: 38 },
            { ar: "بعد الخلع", en: "After extraction", dx: "K08.1", items: ["brufen", "hexitol"], uses: 26 }],
    gyn:   [{ ar: "مكملات الحمل", en: "Pregnancy supplements", dx: "Z34.9", items: ["folic", "feroglobin", "calmag"], uses: 61 },
            { ar: "التهاب مهبلي فطري", en: "Vaginal candidiasis", dx: "B37.3", items: ["gynodakt"], uses: 23 }],
    cardio: [{ ar: "ضغط + دهون", en: "Hypertension + lipids", dx: "I10", items: ["amlodipine", "atorva"], uses: 39 },
             { ar: "رجفان أذيني", en: "Atrial fibrillation", dx: "I48.91", items: ["concor", "apixaban"], uses: 17 }],
    endo:  [{ ar: "سكر نوع ٢ - بداية", en: "Type 2 diabetes - start", dx: "E11.9", items: ["glucophage"], uses: 44 },
            { ar: "سكر نوع ٢ - تكثيف", en: "Type 2 diabetes - intensify", dx: "E11.65", items: ["glucophage", "empagli", "gliclazide"], uses: 28 }],
    ophtha: [{ ar: "جلوكوما", en: "Glaucoma", dx: "H40.11", items: ["xalatan", "timolol"], uses: 21 },
             { ar: "جفاف عين", en: "Dry eye", dx: "H04.12", items: ["tears"], uses: 35 }],
    ortho: [{ ar: "خشونة ركبة", en: "Knee osteoarthritis", dx: "M17.11", items: ["celebrex", "voltarenGel", "jointFlex"], uses: 46 },
            { ar: "التواء كاحل", en: "Ankle sprain", dx: "S93.4", items: ["myolgin", "voltarenGel"], uses: 31 }]
  };

  /* ---------- ICD-10 labels used by the demo ---------- */
  K.icd = {
    "I10": ["ضغط مرتفع أساسي", "Essential hypertension"], "E11.9": ["سكر نوع ٢", "Type 2 diabetes mellitus"], "E03.9": ["قصور الغدة الدرقية", "Hypothyroidism"],
    "K29.7": ["التهاب المعدة", "Gastritis, unspecified"], "K30": ["عسر هضم وظيفي", "Functional dyspepsia"], "K21.9": ["ارتجاع المريء", "Gastro-oesophageal reflux"],
    "J02.9": ["التهاب البلعوم الحاد", "Acute pharyngitis"], "J03.9": ["التهاب اللوزتين الحاد", "Acute tonsillitis"], "J06.9": ["عدوى الجهاز التنفسي العلوي", "Acute upper respiratory infection"],
    "J01.9": ["التهاب الجيوب الحاد", "Acute sinusitis"], "J30.2": ["حساسية موسمية", "Seasonal allergic rhinitis"], "J30.4": ["حساسية الأنف", "Allergic rhinitis"],
    "A09": ["نزلة معوية", "Infectious gastroenteritis"], "R51": ["صداع", "Headache"], "D50.9": ["أنيميا نقص الحديد", "Iron deficiency anaemia"], "N39.0": ["التهاب مسالك بولية", "Urinary tract infection"],
    "L70.0": ["حب الشباب", "Acne vulgaris"], "B35.4": ["فطريات الجلد", "Tinea corporis"], "L01.0": ["قوباء", "Impetigo"], "L30.9": ["إكزيما", "Dermatitis, unspecified"],
    "H60.9": ["التهاب الأذن الخارجية", "Otitis externa"], "H66.9": ["التهاب الأذن الوسطى", "Otitis media"], "K04.7": ["خراج حول الجذر", "Periapical abscess"], "K02.9": ["تسوس الأسنان", "Dental caries"],
    "K08.1": ["فقد سن بالخلع", "Tooth loss after extraction"], "Z34.9": ["متابعة حمل طبيعي", "Normal pregnancy supervision"], "B37.3": ["فطريات مهبلية", "Vaginal candidiasis"], "N76.0": ["التهاب مهبلي", "Acute vaginitis"],
    "I48.91": ["رجفان أذيني", "Atrial fibrillation"], "E78.5": ["دهون عالية", "Hyperlipidaemia"], "I50.9": ["هبوط في القلب", "Heart failure"], "R00.2": ["خفقان", "Palpitations"],
    "E11.65": ["سكر نوع ٢ غير منضبط", "Type 2 diabetes with hyperglycaemia"], "E10.9": ["سكر نوع أول", "Type 1 diabetes mellitus"], "R73.03": ["مقدمات السكر", "Prediabetes"], "E66.9": ["سمنة", "Obesity"],
    "H40.11": ["جلوكوما زاوية مفتوحة", "Primary open-angle glaucoma"], "H04.12": ["جفاف العين", "Dry eye syndrome"], "H10.9": ["التهاب ملتحمة", "Conjunctivitis"], "E11.3": ["اعتلال شبكية سكري", "Diabetic retinopathy"],
    "M17.11": ["خشونة الركبة", "Knee osteoarthritis"], "S93.4": ["التواء الكاحل", "Ankle sprain"], "M54.5": ["ألم أسفل الظهر", "Low back pain"], "N18.32": ["قصور كلى مزمن مرحلة ٣ب", "CKD stage 3b"]
  };
  /* chronic condition (patients[].chronic[].en) -> ICD + continuing drug */
  K.chronic = { "Diabetes": { icd: "E11.9", drug: "glucophage" }, "Hypertension": { icd: "I10", drug: "concor" } };

  /* ---------- Visit templates per pack ----------
     rx / svc are ticked (applied); rxOff / svcOff are "suggested only".
     svc codes resolve to the org's own service through K.service(code, org). */
  function T(id, ar, en, uses, dx, rx, svc, soap, extra) {
    var t = { id: id, ar: ar, en: en, uses: uses, dx: dx, rx: rx, svc: svc || [], s: soap[0], o: soap[1], p: soap[2], rxOff: [], svcOff: [] };
    if (extra) for (var k in extra) t[k] = extra[k];
    return t;
  }
  K.templates = {
    im: [
      T("htn", "متابعة ضغط مرتفع", "Hypertension follow-up", 112, ["I10"], ["concor"], ["ecg"],
        [{ ar: "صداع الصبح، ملتزم بالعلاج ___ ، مفيش ألم صدر.", en: "Morning headache, adherent to treatment ___, no chest pain." },
         { ar: "الضغط ___/___، النبض ___، القلب والصدر طبيعي.", en: "BP ___/___, pulse ___, heart and chest normal." },
         { ar: "تقليل الملح، مشي ٣٠ دقيقة يوميًا، قياس الضغط في البيت وتسجيله.", en: "Low-salt diet, walk 30 min daily, record home BP." }]),
      T("dm", "متابعة سكر نوع ٢", "Type 2 diabetes follow-up", 97, ["E11.9"], ["glucophage"], [],
        [{ ar: "متابعة سكر، مفيش أعراض هبوط.", en: "Diabetes follow-up, no hypo symptoms." },
         { ar: "سكر صايم ___، فاطر ___، القدم سليمة.", en: "FBS ___, PPBS ___, feet intact." },
         { ar: "نظام أكل السكر، تحليل تراكمي كل ٣ شهور.", en: "Diabetic diet, HbA1c every 3 months." }]),
      T("gas", "التهاب معدة / عسر هضم", "Gastritis / dyspepsia", 86, ["K29.7", "K30"], ["nexium", "motilium"], [],
        [{ ar: "ألم وحرقان في أعلى البطن بعد الأكل منذ ___ أسابيع، مع انتفاخ. لا يوجد قيء دموي أو براز أسود.", en: "Epigastric burning after meals for ___ weeks, with bloating. No haematemesis or melaena." },
         { ar: "ألم عند الضغط في منطقة فم المعدة. البطن لينة، لا يوجد تضخم بالكبد أو الطحال.", en: "Epigastric tenderness. Soft abdomen, no hepatosplenomegaly." },
         { ar: "تجنب الأكل الحار والمقلي والمنبهات. وجبات صغيرة. عدم النوم بعد الأكل مباشرة.", en: "Avoid spicy and fried food and stimulants. Small meals. Do not lie down right after eating." }],
        { rxOff: ["gaviscon"] }),
      T("throat", "التهاب حلق بكتيري", "Bacterial sore throat", 73, ["J02.9"], ["augmentin", "panadol", "strepsils"], [],
        [{ ar: "التهاب في الزور وسخونية من ___ أيام.", en: "Sore throat and fever for ___ days." },
         { ar: "احمرار في البلعوم واللوز، صديد ___.", en: "Congested pharynx and tonsils, exudate ___." },
         { ar: "سوائل دافية، راحة، ومتابعة لو السخونية استمرت ٣ أيام.", en: "Warm fluids, rest; return if fever lasts 3 days." }]),
      T("ge", "نزلة معوية", "Gastroenteritis", 58, ["A09"], ["antinal", "rehydran"], ["inj"],
        [{ ar: "إسهال ___ مرات وقيء من امبارح.", en: "Diarrhoea ___ times and vomiting since yesterday." },
         { ar: "البطن لينة، علامات جفاف ___.", en: "Soft abdomen, dehydration signs ___." },
         { ar: "محلول جفاف بعد كل مرة إسهال، أكل خفيف.", en: "ORS after each loose stool, light diet." }]),
      T("gerd", "ارتجاع المريء", "Reflux (GERD)", 41, ["K21.9"], ["controloc"], [],
        [{ ar: "حرقان خلف عظمة الصدر بالليل.", en: "Retrosternal burning at night." },
         { ar: "الفحص طبيعي.", en: "Examination normal." },
         { ar: "رفع راس السرير، آخر وجبة قبل النوم بـ٣ ساعات.", en: "Raise the bed head; last meal 3 h before sleep." }],
        { rxOff: ["gaviscon"] })
    ],
    derma: [
      T("acne", "حب شباب متوسط", "Moderate acne", 64, ["L70.0"], ["differin", "doxy", "sunblock"], [],
        [{ ar: "حبوب في الوش من ___ شهور.", en: "Facial spots for ___ months." },
         { ar: "حبوب ملتهبة ورؤوس سودا على الخدود والجبهة.", en: "Inflamed papules and comedones on cheeks and forehead." },
         { ar: "غسول لطيف مرتين، ممنوع العصر، واقي شمس يوميًا.", en: "Gentle wash twice daily, no squeezing, daily sunscreen." }]),
      T("tinea", "فطريات جلد", "Tinea corporis", 37, ["B35.4"], ["lamisil", "zyrtec"], [],
        [{ ar: "بقعة بتهرش من ___ أسابيع.", en: "Itchy patch for ___ weeks." },
         { ar: "بقعة حلقية حوافها مرتفعة.", en: "Annular plaque with raised edge." },
         { ar: "تنشيف كويس، فوطة شخصية.", en: "Keep dry, personal towel." }]),
      T("impetigo", "قوباء (إمبتيجو)", "Impetigo", 21, ["L01.0"], ["fucidin", "fluclox"], [],
        [{ ar: "قشور عسلية حوالين البق والمناخير.", en: "Honey-coloured crusts around mouth and nose." },
         { ar: "قشور على قاعدة حمرا، مفيش سخونية.", en: "Crusts on red base, afebrile." },
         { ar: "غسيل بالمية والصابون، أدوات شخصية.", en: "Soap-and-water cleansing, personal items." }])
    ],
    peds: [
      T("ton", "التهاب لوز (أطفال)", "Tonsillitis (child)", 73, ["J03.9"], ["augSusp", "cetal"], [],
        [{ ar: "سخونية وألم في الزور من ___ أيام، الأكل قليل.", en: "Fever and sore throat for ___ days, eating less." },
         { ar: "اللوز متضخم وعليه صديد، الوزن ___ كجم.", en: "Enlarged tonsils with exudate, weight ___ kg." },
         { ar: "الجرعة محسوبة على الوزن، سوائل كتير.", en: "Weight-based dose, plenty of fluids." }]),
      T("nb", "متابعة حديث ولادة", "Newborn check", 41, ["Z00.1"], [], [],
        [{ ar: "متابعة بعد الولادة: الرضاعة ___ مرة في اليوم، البول والبراز طبيعيين، الصفار ___.", en: "Newborn follow-up: feeds ___ times a day, normal urine and stool, jaundice ___." },
         { ar: "الوزن ___ كجم، المحيط ___ سم، السرة نضيفة، اليافوخ طبيعي، الفحص العام سليم.", en: "Weight ___ kg, head ___ cm, clean umbilicus, normal fontanelle, normal general exam." },
         { ar: "رضاعة طبيعية حسب الطلب، شمس الصبح، ممنوع أي دوا من غير الدكتور، يرجع فورًا لو السخونية ٣٨ أو الصفار زاد أو الرضاعة قلت.", en: "Breastfeed on demand; no medicine without the doctor; come back at once for a temperature of 38, more jaundice or poor feeding." }],
        { maxAgeDays: 90 }),
      T("urti-c", "نزلة برد (أطفال)", "URTI (child)", 52, ["J06.9"], ["cetal", "otrivinPed"], ["neb"],
        [{ ar: "رشح وكحة من ___ أيام.", en: "Runny nose and cough for ___ days." },
         { ar: "الصدر سليم، الأذن سليمة.", en: "Chest clear, ears normal." },
         { ar: "غسيل أنف بمحلول ملح، متابعة لو النفس اتغير.", en: "Saline nose wash; return if breathing changes." }],
        { svcOff: ["neb"], svc: [] })
    ],
    ent: [
      T("oe", "التهاب أذن خارجية", "Otitis externa", 33, ["H60.9"], ["ciprodex", "brufen"], [],
        [{ ar: "ألم في الأذن ___ بعد البحر/الحمام.", en: "Ear pain ___ after swimming/bath." },
         { ar: "قناة الأذن ملتهبة، الطبلة سليمة.", en: "Inflamed ear canal, intact drum." },
         { ar: "الأذن ناشفة، ممنوع أعواد القطن.", en: "Keep ear dry, no cotton buds." }]),
      T("sinus", "التهاب جيوب", "Acute sinusitis", 29, ["J01.9"], ["augmentin", "avamys"], [],
        [{ ar: "صداع وانسداد في الأنف من ___ أيام.", en: "Headache and blocked nose for ___ days." },
         { ar: "إفرازات صديدية، ألم عند الضغط على الجيوب.", en: "Purulent discharge, sinus tenderness." },
         { ar: "بخار، غسيل أنف.", en: "Steam inhalation, nasal wash." }],
        { svcOff: ["scope"] })
    ],
    dent: [
      T("abscess", "خراج سن", "Dental abscess", 38, ["K04.7"], ["augmentin", "flagyl", "brufen"], [],
        [{ ar: "ألم شديد وتورم في سن ___.", en: "Severe pain and swelling at tooth ___." },
         { ar: "ألم عند الطرق، تورم في اللثة.", en: "Tender to percussion, gingival swelling." },
         { ar: "مضمضة مية دافية وملح، ميعاد علاج عصب.", en: "Warm salt rinses; book root-canal visit." }],
        { svcOff: ["ext"] }),
      T("caries", "تسوس — حشو", "Caries — filling", 26, ["K02.9"], ["panadolX", "hexitol"], ["fill"],
        [{ ar: "حساسية من البارد في سن ___.", en: "Cold sensitivity at tooth ___." },
         { ar: "تسوس متوسط، مفيش ألم عند الطرق.", en: "Moderate caries, no percussion pain." },
         { ar: "فرشة مرتين، خيط أسنان.", en: "Brush twice daily, floss." }])
    ],
    gyn: [
      T("anc", "متابعة حمل", "Antenatal visit", 61, ["Z34.9"], ["folic", "feroglobin", "calmag"], ["us"],
        [{ ar: "حامل في الأسبوع ___، مفيش نزيف أو ألم.", en: "Pregnant ___ weeks, no bleeding or pain." },
         { ar: "الضغط ___، ارتفاع الرحم ___، نبض الجنين ___.", en: "BP ___, fundal height ___, FHR ___." },
         { ar: "مكملات يومية، ميعاد السونار الجاي.", en: "Daily supplements; next scan date." }]),
      T("cand", "التهاب مهبلي فطري", "Vaginal candidiasis", 23, ["B37.3"], ["gynodakt"], [],
        [{ ar: "إفرازات وهرش من ___ أيام.", en: "Discharge and itching for ___ days." },
         { ar: "إفرازات بيضا متجبنة.", en: "White curd-like discharge." },
         { ar: "ملابس قطن، تجنب الغسولات المعطرة.", en: "Cotton underwear, avoid scented washes." }])
    ],
    cardio: [
      T("htn-c", "متابعة ضغط ودهون", "Hypertension + lipids follow-up", 58, ["I10", "E78.5"], ["amlodipine", "atorva"], ["ecg"],
        [{ ar: "متابعة ضغط ودهون، مفيش ألم صدر أو نهجان.", en: "BP and lipid follow-up, no chest pain or breathlessness." },
         { ar: "الضغط ___/___، النبض ___ منتظم، القلب طبيعي.", en: "BP ___/___, pulse ___ regular, heart normal." },
         { ar: "ملح قليل، مشي، تحليل دهون بعد ٦ أسابيع.", en: "Low salt, walking, lipids in 6 weeks." }]),
      T("af", "رجفان أذيني", "Atrial fibrillation", 24, ["I48.91"], ["concor", "apixaban"], ["ecg"],
        [{ ar: "خفقان ___، مفيش إغماء.", en: "Palpitations ___, no syncope." },
         { ar: "النبض ___ مش منتظم، الضغط ___/___.", en: "Pulse ___ irregular, BP ___/___." },
         { ar: "مضاد التجلط في ميعاده، رسم قلب كل زيارة.", en: "Anticoagulant on time, ECG every visit." }])
    ],
    endo: [
      T("dm-e", "متابعة سكر نوع ٢", "Type 2 diabetes review", 71, ["E11.65"], ["glucophage", "empagli"], [],
        [{ ar: "متابعة سكر، بيقيس في البيت ___ مرات في الأسبوع.", en: "Diabetes review, home checks ___ times a week." },
         { ar: "سكر صايم ___، فاطر ___، التراكمي ___٪، القدم سليمة.", en: "FBS ___, PPBS ___, HbA1c ___%, feet intact." },
         { ar: "نظام أكل، تراكمي كل ٣ شهور، فحص قاع عين سنوي.", en: "Diet plan, HbA1c every 3 months, yearly eye check." }]),
      T("dm1", "سكر نوع أول", "Type 1 diabetes", 22, ["E10.9"], ["glargine"], [],
        [{ ar: "قراءات السكر في البيت: ___، نوبات هبوط ___.", en: "Home readings: ___, hypos ___." },
         { ar: "الوزن ___، أماكن الحقن سليمة.", en: "Weight ___, injection sites fine." },
         { ar: "تعديل جرعة الإنسولين، قياس ٤ مرات يوميًا.", en: "Adjust insulin dose, check 4 times daily." }])
    ],
    ophtha: [
      T("poag", "متابعة جلوكوما", "Glaucoma follow-up", 30, ["H40.11"], ["xalatan"], [],
        [{ ar: "ملتزم بالقطرة ___، مفيش ألم.", en: "Using drops ___, no pain." },
         { ar: "ضغط العين يمين ___ شمال ___، نسبة التجويف ___.", en: "IOP R ___ L ___, cup-to-disc ___." },
         { ar: "نفس القطرة، مجال إبصار كل ٦ شهور.", en: "Same drops, visual fields every 6 months." }]),
      T("dry", "جفاف عين", "Dry eye", 41, ["H04.12"], ["tears"], [],
        [{ ar: "حرقان ورمل في العين.", en: "Burning, gritty eyes." },
         { ar: "اختبار الدموع ___.", en: "Tear test ___." },
         { ar: "تقليل الشاشات، رمش كتير.", en: "Less screen time, blink often." }])
    ],
    ortho: [
      T("koa", "خشونة ركبة", "Knee osteoarthritis", 52, ["M17.11"], ["celebrex", "voltarenGel"], [],
        [{ ar: "ألم في الركبة ___ مع السلم، درجة الألم ___ من ١٠.", en: "Knee pain ___ on stairs, pain ___/10." },
         { ar: "مدى الحركة ___ درجة، طقطقة، مفيش ارتشاح.", en: "Range of motion ___°, crepitus, no effusion." },
         { ar: "علاج طبيعي، تخسيس، تمارين تقوية.", en: "Physiotherapy, weight loss, strengthening." }]),
      T("sprain", "التواء كاحل", "Ankle sprain", 37, ["S93.4"], ["myolgin", "voltarenGel"], [],
        [{ ar: "التواء في الكاحل ___ من ___ ساعات.", en: "Twisted ___ ankle ___ hours ago." },
         { ar: "تورم وألم عند الضغط، قواعد أوتاوا ___.", en: "Swelling and tenderness, Ottawa rules ___." },
         { ar: "راحة وتلج ورباط ضاغط ورفع الرجل.", en: "Rest, ice, compression, elevation." }])
    ]
  };
  /* Specialty exam rows (only the doctor's own specialty tab is shown in the visit) */
  K.exam = {
    im:    { ar: "فحص الباطنة", en: "Internal medicine exam", rows: [["general", "الحالة العامة", "General"], ["chest", "الصدر", "Chest"], ["heart", "القلب", "Heart"], ["abd", "البطن", "Abdomen"], ["throat", "الزور", "Throat"], ["ll", "الرجلين (تورم)", "Legs (oedema)"]] },
    derma: { ar: "فحص الجلدية", en: "Dermatology exam", rows: [["lesion", "نوع الطفح", "Lesion type"], ["dist", "التوزيع", "Distribution"], ["nails", "الشعر والضوافر", "Hair & nails"], ["inf", "عدوى ثانوية", "Secondary infection"]] },
    peds:  { ar: "فحص الأطفال", en: "Paediatric exam", rows: [["hyd", "الحالة والجفاف", "General & hydration"], ["throat", "الزور واللوز", "Throat & tonsils"], ["ears", "الأذن", "Ears"], ["chest", "الصدر", "Chest"], ["growth", "الوزن للسن", "Weight for age"]] },
    ent:   { ar: "فحص الأنف والأذن", en: "ENT exam", rows: [["ear", "الأذن (منظار)", "Ears (otoscopy)"], ["nose", "الأنف", "Nose"], ["throat", "الحلق", "Throat"], ["neck", "غدد الرقبة", "Neck nodes"]] },
    dent:  { ar: "فحص الأسنان", en: "Dental exam", rows: [["perc", "الطرق على السن", "Percussion"], ["gum", "اللثة", "Gums"], ["swell", "التورم", "Swelling"], ["occl", "الإطباق", "Occlusion"]] },
    gyn:   { ar: "فحص النسا", en: "OB/GYN exam", rows: [["bp", "الضغط", "Blood pressure"], ["fundus", "ارتفاع الرحم", "Fundal height"], ["fhr", "نبض الجنين", "Fetal heart"], ["oed", "التورم", "Oedema"]] },
    cardio: { ar: "فحص القلب", en: "Cardiac exam", rows: [["pulse", "النبض وانتظامه", "Pulse & rhythm"], ["heart", "أصوات القلب", "Heart sounds"], ["jvp", "أوردة الرقبة", "Neck veins (JVP)"], ["chest", "قاعدة الرئة", "Lung bases"], ["ll", "تورم الرجلين", "Leg oedema"]] },
    endo:  { ar: "فحص السكر والغدد", en: "Diabetes & endocrine exam", rows: [["feet", "القدم (إحساس ونبض)", "Feet (sensation, pulses)"], ["inj", "أماكن الحقن", "Injection sites"], ["thy", "الغدة الدرقية", "Thyroid"], ["skin", "الجلد", "Skin"]] },
    ophtha: { ar: "فحص العين", en: "Eye exam", rows: [["va", "حدة الإبصار", "Visual acuity"], ["ant", "الجزء الأمامي", "Anterior segment"], ["iop", "ضغط العين", "Eye pressure"], ["fundus", "قاع العين", "Fundus"]] },
    ortho: { ar: "فحص العظام", en: "Orthopaedic exam", rows: [["look", "الشكل والتورم", "Look & swelling"], ["feel", "الألم عند الضغط", "Tenderness"], ["move", "مدى الحركة", "Range of motion"], ["neuro", "الأعصاب والدورة الدموية", "Neurovascular"]] }
  };
  /* Text shortcuts: owner "org" = whole organization, otherwise a specialty pack (doctor-level) */
  K.shortcuts = [
    { k: "/fu",   owner: "org",   ar: "متابعة بعد أسبوعين ومعاه نتيجة التحاليل", uses: 156 },
    { k: "/cbc",  owner: "org",   ar: "CBC, ESR, CRP", uses: 142 },
    { k: "/lft",  owner: "im",    ar: "ALT, AST, Albumin, Bilirubin (T & D)", uses: 88 },
    { k: "/neg",  owner: "im",    ar: "لا يوجد سخونية أو قيء أو إسهال", uses: 131 },
    { k: "/htn",  owner: "im",    ar: "الضغط ___/___ على Concor 5 مرة يوميًا، ملتزم بالعلاج", uses: 104 },
    { k: "/diet", owner: "im",    ar: "تجنب الأكل الحار والمقلي والمنبهات، وجبات صغيرة", uses: 77 },
    { k: "/acne", owner: "derma", ar: "غسول لطيف مرتين يوميًا، ممنوع العصر، واقي شمس", uses: 58 },
    { k: "/wt",   owner: "peds",  ar: "الوزن ___ كجم، الجرعة محسوبة على الوزن", uses: 61 },
    { k: "/oto",  owner: "ent",   ar: "الطبلة سليمة، القناة نظيفة", uses: 33 },
    { k: "/perc", owner: "dent",  ar: "ألم عند الطرق على سن ___", uses: 29 },
    { k: "/anc",  owner: "gyn",   ar: "الضغط ___، ارتفاع الرحم ___، نبض الجنين ___", uses: 47 },
    { k: "/ecg",  owner: "cardio", ar: "رسم القلب: إيقاع جيبي منتظم، مفيش تغيرات", uses: 39 },
    { k: "/foot", owner: "endo",  ar: "القدم سليمة، الإحساس والنبض طبيعي", uses: 44 },
    { k: "/iop",  owner: "ophtha", ar: "ضغط العين يمين ___ شمال ___ مم زئبق", uses: 28 },
    { k: "/rom",  owner: "ortho", ar: "مدى حركة الركبة ___ درجة، الألم ___ من ١٠", uses: 31 }
  ];
  /* Specialty pack catalogue (counts shown on settings-templates and rx-favourites import) */
  K.packs = [
    { sp: "im",    templates: 14, favs: 38, shortcuts: 22, services: 9,  ver: "2026.10" },
    { sp: "peds",  templates: 12, favs: 45, shortcuts: 18, services: 4,  ver: "2026.10" },
    { sp: "gyn",   templates: 16, favs: 30, shortcuts: 11, services: 11, ver: "2026.09" },
    { sp: "derma", templates: 10, favs: 34, shortcuts: 12, services: 12, ver: "2026.10" },
    { sp: "ent",   templates: 9,  favs: 26, shortcuts: 6,  services: 6,  ver: "2026.08" },
    { sp: "dent",  templates: 0,  favs: 18, shortcuts: 5,  services: 14, ver: "—", later: true },
    { sp: "cardio", templates: 8, favs: 22, shortcuts: 7,  services: 5,  ver: "2026.11" },
    { sp: "endo",  templates: 7,  favs: 20, shortcuts: 6,  services: 4,  ver: "2026.11" },
    { sp: "ophtha", templates: 6, favs: 16, shortcuts: 5,  services: 6,  ver: "2026.11" },
    { sp: "ortho", templates: 6,  favs: 18, shortcuts: 5,  services: 7,  ver: "2026.11" }
  ];
  /* Pack import candidates per pack (rx-favourites "Import specialty pack"): drug ids not always in the favourites */
  K.packDrugs = {
    im: ["panadol", "augmentin", "flagyl", "nexium", "motilium", "rehydran", "brufen", "glucophage", "concor"],
    derma: ["zyrtec", "fucidin", "differin", "lamisil", "betnovate", "sunblock"],
    peds: ["cetal", "brufenSyr", "augSusp", "zithroSusp", "otrivinPed", "rehydran"],
    ent: ["ciprodex", "avamys", "otrivin", "augmentin", "brufen"],
    dent: ["brufen", "augmentin", "flagyl", "hexitol", "panadolX"],
    gyn: ["folic", "feroglobin", "calmag", "gynodakt", "flagyl"],
    cardio: ["amlodipine", "concor", "atorva", "aspocid", "apixaban", "lasix"],
    endo: ["glucophage", "gliclazide", "empagli", "glargine", "eltroxin"],
    ophtha: ["xalatan", "timolol", "tobradex", "tears"],
    ortho: ["celebrex", "voltarenGel", "myolgin", "jointFlex"]
  };

  /* ---------- Services by short code -> the org's own service id ---------- */
  var SVC = { ecg: { selim: "s-ecg", nile: "n-ecg" }, inj: { selim: "s-inj", nile: "n-inj", mona: "m-inj" }, neb: { selim: "s-neb", mona: "m-neb" }, us: { nile: "n-gy-us" },
              scope: { nile: "n-en-sc" }, fill: { nile: "n-dt-fl" }, ext: { nile: "n-dt-ex" },
              echo: { nile: "n-echo" }, a1c: { nile: "n-ed-a1c" }, iop: { nile: "n-op-iop" }, oct: { nile: "n-op-oct" }, kneeinj: { nile: "n-or-inj" }, cast: { nile: "n-or-cast" } };
  K.service = function (code, org) { var m = SVC[code]; return m && m[org] ? D.service(m[org]) : null; };

  /* ---------- Formatting helpers ---------- */
  K.t = function (pair, lang) { return lang === "en" ? pair[1] : pair[0]; };
  K.enOf = function (list, ar) { for (var i = 0; i < list.length; i++) if (list[i][0] === ar) return list[i][1]; return K.INSTR_EN[ar] || ar; };
  /* a regular medicine with an end date prints that date on its own line ("مستمر — لحد …"), so the sig drops the duration */
  K.sigAr = function (f) { var base = f.dose + " " + f.freq + (f.instr ? " " + f.instr : ""); if (f.chronic && f.until) return base; return base + (!f.dur ? "" : f.dur === "مستمر" || f.dur === "عند اللزوم" ? " — " + f.dur : " لمدة " + f.dur); };
  K.sigEn = function (f) {
    var dur = K.enOf(K.DUR, f.dur);
    return (f.doseEn || f.dose) + " " + K.enOf(K.FREQ, f.freq).toLowerCase() + (f.instr ? ", " + K.enOf(K.INSTR, f.instr).toLowerCase() : "") + (f.dur === "مستمر" || f.dur === "عند اللزوم" ? " — " + dur.toLowerCase() : " for " + dur);
  };
  K.parse = function (iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); };
  K.iso = function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
  K.addDays = function (iso, n) { var d = K.parse(iso); d.setDate(d.getDate() + n); return K.iso(d); };
  /* "السبت ٢٨ نوفمبر" / "Sat 28 Nov" (withDay = include weekday) */
  K.dateText = function (iso, lang, withDay) {
    var d = K.parse(iso), di = (d.getDay() + 1) % 7;
    var s = D.fmt.num(d.getDate(), lang) + " " + K.MONTHS[lang === "en" ? "en" : "ar"][d.getMonth()];
    return withDay === false ? s : D.fmt.day(di, lang) + " " + s;
  };
  K.slash = function (iso) { var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; };

  /* ---------- Patient helpers ---------- */
  K.flags = function (p) {
    var al = p.allergies || [];
    return {
      pen: al.some(function (a) { return /penicillin/i.test(a.en); }),
      preg: !!p.pregnant,
      child: !!p.child
    };
  };
  K.initials = function (p) { var w = p.ar.split(" "); return w[0].charAt(0) + " " + (w[w.length - 1] || "").replace(/^ال/, "").charAt(0); };
  K.firstName = function (p, lang) { var s = lang === "en" ? p.en : p.ar; return D.firstName ? D.firstName(s) : s.split(" ")[0]; };
  K.sexWord = function (p, lang) { return lang === "en" ? (p.sex === "F" ? "F" : "M") : (p.sex === "F" ? "أنثى" : "ذكر"); };
  K.isMine = function (a) { var d = D.doctor(a.doctor); return !!(d && d.person === D.me); };

  /* ---------- Current visit ----------
     Live appointments today in the current scope, the signed-in doctor's own first,
     then in-room > called > waiting > arrived, then by time. */
  var RANK = { inroom: 0, called: 1, waiting: 2, arrived: 3 };
  K.liveVisits = function (C) {
    return D.scoped("appointments", C, function (a) { return a.date === D.today && D.isLive(a); }).sort(function (a, b) {
      return (K.isMine(b) - K.isMine(a)) || (RANK[a.status] - RANK[b.status]) || (a.from - b.from);
    });
  };
  /* ?appt=<id> in the URL (links between visit, Rx builder and print carry it) */
  K.wanted = function () { var m = /[?&]appt=([\w-]+)/.exec(location.search); return m ? m[1] : null; };
  /* returns { appt, requested, list } — requested = the wanted appointment when it is outside the current scope */
  K.pickVisit = function (C, want) {
    var list = K.liveVisits(C), hit = null, req = null;
    if (want) {
      hit = list.filter(function (a) { return a.id === want; })[0] || null;
      if (!hit) {
        req = D.by("appointments", want) || null;
        if (req && D.inScope(req, C)) { hit = req; req = null; }
      }
    }
    return { appt: hit || list[0] || null, requested: req, list: list };
  };
  /* Visit history (other visits of the same org-wide file), newest first.
     Each item: {date, from, doctor, branch, service, appt|null}. */
  K.history = function (patientId, exceptId) {
    var out = [];
    D.patientAppointments(patientId).forEach(function (a) { if (a.id !== exceptId && a.status === "done") out.push({ date: a.date, from: a.from, doctor: a.doctor, branch: a.branch, service: a.service, appt: a.id }); });
    D.patientInvoices(patientId).forEach(function (i) { if (!i.appointment) out.push({ date: i.date, from: i.time, doctor: i.doctor, branch: i.branch, service: i.lines[0] && i.lines[0].service, appt: null }); });
    out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.from - a.from; });
    return out;
  };
  /* Clinical visibility: a doctor with "own patients only" sees only their own notes,
     and their notes are hidden from every other doctor. */
  K.canSee = function (viewerDoctorId, authorDoctorId) {
    if (viewerDoctorId === authorDoctorId) return true;
    return D.visibilityOf(viewerDoctorId) !== "own" && D.visibilityOf(authorDoctorId) !== "own";
  };
  /* Everything a clinical screen needs about one appointment */
  K.visit = function (a) {
    if (!a) return null;
    var p = D.patient(a.patient), doc = D.doctor(a.doctor), br = D.branch(a.branch), org = D.org(a.org), svc = D.service(a.service);
    var sp = (D.shifts.filter(function (s) { return s.doctor === a.doctor && s.room === a.room; })[0] || {}).sp || doc.sp[0];
    var hist = K.history(p.id, a.id);
    var seen = hist.filter(function (h) { return K.canSee(doc.id, h.doctor); });
    var free = !!(svc && svc.kind === "followup" && p.followupUntil && p.followupUntil >= a.date);
    return { appt: a, patient: p, doctor: doc, branch: br, org: org, room: D.room(a.room), service: svc, sp: sp, pack: K.packOf(sp),
      flags: K.flags(p), history: seen, hiddenHistory: hist.length - seen.length, last: seen[0] || null,
      free: free, price: svc ? D.price(svc.id, doc.id, br.id) : 0 };
  };
  /* Next date (>= today + days) that this doctor works in this branch -> {iso, from, to} */
  K.nextShift = function (doctorId, branchId, days) {
    var sh = D.shiftsOf(doctorId).filter(function (s) { return s.branch === branchId; });
    for (var k = days; k < days + 21; k++) {
      var iso = K.addDays(D.today, k), di = D.dayIndex(iso);
      var s = sh.filter(function (x) { return x.days.indexOf(di) > -1; })[0];
      if (s) return { iso: iso, from: s.from, to: s.to, k: k };
    }
    return null;
  };
  /* Doctor's hours in one branch: "السبت، الاتنين، الأربع ٥–١١ م" */
  K.hoursText = function (doctorId, branchId, lang) {
    return D.shiftsOf(doctorId).filter(function (s) { return s.branch === branchId; }).map(function (s) {
      return s.days.map(function (d) { return D.fmt.day(d, lang); }).join(lang === "en" ? ", " : "، ") + " " + D.fmt.range(s.from, s.to, lang);
    }).join(" · ");
  };
  /* Per-branch document series: certificate / report numbers carry the branch code */
  K.branchCode = function (br) { return br.code || D.branchCode(br.id); };   /* branches carry `code` in demo-data.js */
  K.docNo = function (kind, br, seq) { return kind + "-" + K.branchCode(br) + "-2026-" + ("000" + seq).slice(-4); };

  /* ---------- Shared markup ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
  K.esc = esc;
  /* Patient banner inner HTML (the .t-banner element stays in the page) */
  K.banner = function (v, lang, extraFact) {
    var p = v.patient, F = D.fmt, en = lang === "en", fl = v.flags, a = v.appt;
    var alerts = (p.allergies || []).map(function (al) { return '<span class="t-allergy"><svg class="t-icon sm"><use href="#i-alert"/></svg><span>' + (en ? "Allergy: " : "حساسية: ") + esc(F.t(al, lang)) + "</span></span>"; }).join("");
    if (!(p.allergies || []).length) alerts += '<span class="t-flag">' + (en ? "No known allergies" : "مفيش حساسية مسجلة") + "</span>";
    if ((p.chronic || []).length) alerts += '<span class="t-flag">' + p.chronic.map(function (c) { return esc(F.t(c, lang)); }).join(" · ") + "</span>";
    if (p.note) alerts += '<span class="t-flag">' + esc(F.t(p.note, lang)) + "</span>";
    if (p.debt) alerts += '<span class="t-balance debt">' + (en ? "Owes " + F.money(p.debt) + " EGP" : (p.sex === "F" ? "عليها " : "عليه ") + F.money(p.debt) + " ج.م") + "</span>";
    if (p.deposit) alerts += '<span class="t-balance deposit">' + (en ? "Deposit " + F.money(p.deposit) + " EGP" : "رصيد مقدم " + F.money(p.deposit) + " ج.م") + "</span>";
    if (p.followupUntil && p.followupUntil >= D.today) alerts += '<span class="t-balance followup">' + (en ? "Free follow-up until " : "استشارة مجانية حتى ") + K.dateText(p.followupUntil, lang, false) + "</span>";
    var reg = D.branch(p.regBranch);
    return '<div class="t-banner-id"><span class="t-avatar">' + esc(K.initials(p)) + "</span><div>" +
      '<div class="t-banner-name">' + esc(F.t(p, lang)) + "</div>" +
      '<div class="t-banner-facts">' +
        "<span><b>" + F.num(p.age, lang) + "</b> " + (en ? "yrs · " : "سنة · ") + K.sexWord(p, lang) + "</span>" +
        "<span>" + (en ? "File " : "ملف ") + '<b class="t-ltr">' + esc(p.fileNo) + "</b></span>" +
        '<span class="t-ltr">' + esc(p.phone) + "</span>" +
        (p.guardian ? "<span>" + (en ? "Guardian: " : "ولي الأمر: ") + esc(F.t(p.guardian, lang)) + "</span>" : "") +
        (D.branchesOf(p.org).length > 1 && reg ? "<span>" + (en ? "Registered at " + reg.shortEn : "مسجل في " + reg.shortAr) + "</span>" : "") +
        (extraFact || "") +
      "</div></div></div>" +
      '<div class="t-banner-alerts">' + alerts + "</div>";
  };
  /* Letterhead = org logo + doctor block (per org profile) ; branch block goes in the sheet footer */
  K.letterhead = function (v) {
    var d = v.doctor, o = v.org, b = v.branch, sps = d.sp.map(function (s) { return D.specialties[s]; });
    var multi = D.branchesOf(o.id).length > 1;
    return '<header class="t-letterhead"><div><div class="lh-name">' + esc(d.ar) + '</div><div class="lh-title">' +
      "أخصائي " + sps.map(function (s) { return s.ar; }).join(" و") + "<br>" + esc(o.ar) + (multi ? " — فرع " + esc(b.shortAr) : "") + "<br>رقم القيد بالنقابة: <span class=\"t-ltr\">" + esc(d.licence) + "</span></div></div>" +
      '<div class="lh-logo">' + esc(o.ini) + "</div>" +
      '<div class="lh-en"><div class="lh-name">' + esc(d.shortEn) + '</div><div class="lh-title">' + sps.map(function (s) { return s.en; }).join(" & ") + " specialist<br>" + esc(o.en) + (multi ? " — " + esc(b.shortEn) + " branch" : "") + "<br>Syndicate no. " + esc(d.licence) + "</div></div></header>";
  };
  /* Branch block for the sheet footer: address + phone (+ the doctor's hours in this branch) */
  K.branchFoot = function (v, withHours) {
    var b = v.branch;
    return "<span>" + (withHours ? "مواعيد " + esc(v.doctor.shortAr) + ": " + K.hoursText(v.doctor.id, b.id, "ar") + "<br>" : "") + esc(b.addressAr) + '<br><span class="t-ltr">' + esc(b.phone) + "</span></span>";
  };

  /* ---------- one visit draft per appointment ("tamargi.visit.<appt>", localStorage via TamargiStore.kv) ----------
     The visit note, the prescription builder and the printout read and write the same draft:
     { rx: [line], dx: [icd codes], fu: follow-up days (0 = none), notes: advice text,
       cc: chief complaint typed by the nurse, ccBy: staff id, nurseNote: the nursing note }.
     A line = { id, drug, g, dose, doseEn, freq, dur, instr, cls, preg, cont, ovr } (id = drug key, or null if typed). */
  var LINE_KEYS = ["id", "drug", "g", "dose", "doseEn", "freq", "dur", "instr", "cls"];
  function cleanLine(l) {
    if (!l || typeof l !== "object" || typeof l.drug !== "string" || !l.drug) return null;
    var o = {};
    LINE_KEYS.forEach(function (key) { o[key] = typeof l[key] === "string" ? l[key].slice(0, 160) : (key === "id" ? null : ""); });
    if (o.id && !K.drugs[o.id]) o.id = null;
    o.preg = !!l.preg; o.cont = !!l.cont; o.ovr = !!l.ovr;
    return o;
  }
  K.rxLine = function (id, extra) {
    var d = K.drug(id); if (!d) return null;
    var l = cleanLine({ id: id, drug: d.drug, g: d.g, dose: d.dose, doseEn: d.doseEn || d.dose, freq: d.freq, dur: d.dur, instr: d.instr, cls: d.fam, preg: d.preg });
    if (extra) { l.cont = !!extra.cont; l.ovr = !!extra.ovr; }
    return l;
  };
  K.draftKey = function (apptId) { return "tamargi.visit." + apptId; };
  /* stored through TamargiStore.kv (localStorage, every tab; reads an older sessionStorage copy once) when loaded */
  function draftGet(apptId) {
    var S = window.TamargiStore; if (S && S.kv) return S.kv.get(K.draftKey(apptId));
    try { return JSON.parse(window.sessionStorage.getItem(K.draftKey(apptId)) || "null"); } catch (e) { return null; }
  }
  function draftSet(apptId, val) {
    var S = window.TamargiStore; if (S && S.kv) return S.kv.set(K.draftKey(apptId), val);
    try { window.sessionStorage.setItem(K.draftKey(apptId), JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  /* the advice of the template that matches the visit's diagnoses (never another condition's advice); "" when none fits */
  K.adviceFor = function (pack, dx, lang) {
    var codes = dx instanceof Array ? dx : [];
    var t = (K.templates[pack] || []).filter(function (x) { return x.p && x.dx.some(function (c) { return codes.indexOf(c) > -1; }); })[0];
    return t ? (lang === "en" ? t.p.en : t.p.ar) : "";
  };
  K.loadDraft = function (apptId) {
    if (!apptId) return null;
    try {
      var d = draftGet(apptId);
      if (!d || typeof d !== "object") return null;
      var out = {};
      if (d.rx instanceof Array) out.rx = d.rx.map(cleanLine).filter(Boolean).slice(0, 30);
      if (d.dx instanceof Array) out.dx = d.dx.filter(function (c) { return typeof c === "string" && K.icd[c]; }).slice(0, 10);
      if (typeof d.fu === "number" && d.fu >= 0 && d.fu <= 365) out.fu = Math.round(d.fu);
      if (typeof d.notes === "string") out.notes = d.notes.slice(0, 1000);
      if (typeof d.cc === "string") out.cc = d.cc.slice(0, 500);                 /* chief complaint typed by the nurse */
      if (typeof d.nurseNote === "string") out.nurseNote = d.nurseNote.slice(0, 1000);
      if (typeof d.ccBy === "string") out.ccBy = d.ccBy.slice(0, 40);
      return out;
    } catch (e) { return null; }
  };
  K.saveDraft = function (apptId, patch) {
    if (!apptId) return null;
    /* merge onto the stored draft so fields owned by other screens (rxMeta, orders, line extras) survive */
    var cur = null;
    cur = draftGet(apptId);
    if (!cur || typeof cur !== "object" || cur instanceof Array) cur = {};
    for (var key in patch) if (Object.prototype.hasOwnProperty.call(patch, key)) cur[key] = patch[key];
    draftSet(apptId, cur);
    return K.loadDraft(apptId) || cur;
  };

  /* ---------- New specialties: drug lines, Rx sets and visit templates (keyed by specialty id) ----------
     neuro, uro, physio, surg, vasc, gp, onco share a content pack in D.specialties (im / ortho); these are their own sets
     on top of it. K.setsFor(sp) / K.templatesFor(sp) return the specialty's own items first, then the pack's. */
  var MORE = {
    keppra:     R("Keppra 500 mg", "levetiracetam", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "مستمر", ""),
    lyrica:     R("Lyrica 75 mg", "pregabalin", "كبسول", "كبسولة", "1 cap", "مرتين يوميًا", "شهر", ""),
    plavix:     R("Plavix 75 mg", "clopidogrel", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "بعد الأكل"),
    imigran:    R("Imigran 50 mg", "sumatriptan", "أقراص", "قرص", "1 tab", "عند اللزوم", "عند اللزوم", "أول ما الصداع يبدأ"),
    omnic:      R("Omnic Ocas 0.4 mg", "tamsulosin", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "بعد الفطار"),
    proscar:    R("Proscar 5 mg", "finasteride", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", ""),
    vesicare:   R("Vesicare 5 mg", "solifenacin", "أقراص", "قرص", "1 tab", "مرة يوميًا", "شهر", ""),
    uralyt:     R("Uralyt-U granules", "potassium sodium citrate", "أكياس", "مكيال في كوب ماء", "1 scoop", "٣ مرات يوميًا", "شهر", "بعد الأكل"),
    zinnat:     R("Zinnat 500 mg", "cefuroxime", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "٧ أيام", "بعد الأكل", { fam: "ceph" }),
    ketolac:    R("Ketolac 10 mg", "ketorolac", "أقراص", "قرص", "1 tab", "كل ٨ ساعات", "٣ أيام", "بعد الأكل", { fam: "nsaid", preg: true }),
    daflon:     R("Daflon 500 mg", "diosmin + hesperidin", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "شهر", "مع الأكل"),
    pletal:     R("Pletal 100 mg", "cilostazol", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "مستمر", "قبل الأكل بنص ساعة"),
    xarelto:    R("Xarelto 20 mg", "rivaroxaban", "أقراص", "قرص", "1 tab", "مرة يوميًا", "مستمر", "مع العشا"),
    zofran:     R("Zofran 8 mg", "ondansetron", "أقراص", "قرص", "1 tab", "كل ١٢ ساعة", "٣ أيام", "قبل الكيماوي بساعة"),
    clexane:    R("Clexane 40 mg", "enoxaparin", "حقن", "حقنة تحت الجلد", "1 SC injection", "مرة يوميًا", "١٠ أيام", ""),
    dexa4:      R("Dexamethasone 4 mg", "dexamethasone", "أقراص", "قرص", "1 tab", "مرتين يوميًا", "٣ أيام", "بعد الأكل")
  };
  Object.keys(MORE).forEach(function (k) { if (!K.drugs[k]) K.drugs[k] = MORE[k]; });
  K.INSTR_EN["أول ما الصداع يبدأ"] = "At headache onset"; K.INSTR_EN["بعد الفطار"] = "After breakfast";
  K.INSTR_EN["قبل الأكل بنص ساعة"] = "30 min before meals"; K.INSTR_EN["مع العشا"] = "With dinner"; K.INSTR_EN["قبل الكيماوي بساعة"] = "1 h before chemotherapy";
  var ICD_MORE = {
    "G43.9": ["صداع نصفي", "Migraine"], "G40.9": ["صرع", "Epilepsy"], "G45.9": ["نوبة نقص تروية عابرة", "Transient ischaemic attack"], "G62.9": ["التهاب أعصاب طرفية", "Polyneuropathy"],
    "N40.1": ["تضخم البروستاتا مع أعراض", "BPH with lower urinary tract symptoms"], "N20.0": ["حصوة كلى", "Kidney stone"], "N32.81": ["مثانة عصبية مفرطة النشاط", "Overactive bladder"],
    "M54.2": ["ألم الرقبة", "Neck pain"], "M75.1": ["التهاب أوتار الكتف", "Rotator cuff syndrome"], "Z98.89": ["تأهيل بعد عملية", "Post-operative rehabilitation"],
    "K35.80": ["التهاب الزايدة الحاد", "Acute appendicitis"], "K40.90": ["فتق إربي", "Inguinal hernia"], "L02.9": ["خراج جلد", "Skin abscess"], "Z48.0": ["غيار على جرح", "Wound dressing"],
    "I73.9": ["قصور الشرايين الطرفية", "Peripheral artery disease"], "I83.9": ["دوالي الساقين", "Varicose veins of legs"], "I80.2": ["جلطة الأوردة العميقة", "Deep vein thrombosis"],
    "J06.9": K.icd["J06.9"], "Z00.0": ["كشف دوري", "General health check"], "C50.9": ["ورم الثدي", "Breast cancer"], "R11.2": ["غثيان وترجيع", "Nausea with vomiting"], "Z51.1": ["جلسة علاج كيماوي", "Chemotherapy session"]
  };
  Object.keys(ICD_MORE).forEach(function (c) { if (!K.icd[c]) K.icd[c] = ICD_MORE[c]; });
  if (!K.icd["Z00.1"]) K.icd["Z00.1"] = ["كشف متابعة روتيني للطفل", "Routine child health examination"];

  /* the youngest age (days) a drug line is meant for (labelled minimum ages: ibuprofen 3 months, BNFc; co-amoxiclav 457 mg/5 ml
     2 months; azithromycin suspension 6 months; xylometazoline paediatric drops 2 years) — suggestions skip it below that age */
  K.minAgeDays = { brufenSyr: 90, brufen: 4380, augSusp: 60, zithroSusp: 180, otrivinPed: 730, mucosolvan: 730, congestal: 4380 };
  K.ageDays = function (patient, today) {
    if (!patient || !patient.dob) return null;
    var a = Date.parse(patient.dob + "T00:00:00Z"), b = Date.parse((today || patient.dob) + "T00:00:00Z");
    return isNaN(a) || isNaN(b) ? null : Math.round((b - a) / 864e5);
  };
  K.ageOk = function (drugKey, patient, today) { var d = K.ageDays(patient, today), m = K.minAgeDays[drugKey]; return d == null || m == null || d >= m; };
  /* templates that fit the patient's age: every ticked drug allowed at this age, and the template's own age band */
  K.templatesForAge = function (pack, patient, today) {
    var d = K.ageDays(patient, today);
    return (K.templates[pack] || []).filter(function (t) {
      if (d == null) return !t.maxAgeDays;
      if (t.maxAgeDays != null && d > t.maxAgeDays) return false;
      return t.rx.every(function (k) { return K.ageOk(k, patient, today); });
    });
  };
  K.spSets = {
    neuro: [{ ar: "صداع نصفي", en: "Migraine", dx: "G43.9", items: ["imigran", "panadol"], uses: 22 }, { ar: "صرع — متابعة", en: "Epilepsy follow-up", dx: "G40.9", items: ["keppra"], uses: 14 },
            { ar: "التهاب أعصاب سكري", en: "Diabetic neuropathy", dx: "G62.9", items: ["lyrica"], uses: 18 }, { ar: "بعد نقص تروية عابر", en: "After TIA", dx: "G45.9", items: ["plavix", "atorva"], uses: 9 }],
    uro:   [{ ar: "تضخم البروستاتا", en: "Benign prostatic enlargement", dx: "N40.1", items: ["omnic", "proscar"], uses: 31 }, { ar: "حصوة كلى صغيرة", en: "Small kidney stone", dx: "N20.0", items: ["uralyt", "buscopan"], uses: 17 },
            { ar: "مثانة مفرطة النشاط", en: "Overactive bladder", dx: "N32.81", items: ["vesicare"], uses: 11 }],
    physio: [{ ar: "ألم الرقبة", en: "Neck pain", dx: "M54.2", items: ["voltarenGel", "myolgin"], uses: 26 }, { ar: "ألم أسفل الظهر", en: "Low back pain", dx: "M54.5", items: ["voltarenGel", "panadol"], uses: 33 }],
    surg:  [{ ar: "بعد عملية صغيرة", en: "After minor surgery", dx: "Z48.0", items: ["zinnat", "ketolac"], uses: 29 }, { ar: "خراج جلد بعد الفتح", en: "Skin abscess after drainage", dx: "L02.9", items: ["fluclox", "panadol"], uses: 16 }],
    vasc:  [{ ar: "قصور شرايين الرجل", en: "Peripheral artery disease", dx: "I73.9", items: ["pletal", "aspocid", "atorva"], uses: 15 }, { ar: "دوالي الساقين", en: "Varicose veins", dx: "I83.9", items: ["daflon"], uses: 24 },
            { ar: "جلطة أوردة عميقة", en: "Deep vein thrombosis", dx: "I80.2", items: ["xarelto"], uses: 7 }],
    gp:    [{ ar: "نزلة برد — بالغين", en: "URTI — adult", dx: "J06.9", items: ["panadol", "congestal", "vitacid"], uses: 64 }, { ar: "ضغط مرتفع — بداية", en: "Hypertension — start", dx: "I10", items: ["amlodipine"], uses: 28 }],
    onco:  [{ ar: "وقاية من الترجيع مع الكيماوي", en: "Chemotherapy nausea prevention", dx: "R11.2", items: ["zofran", "dexa4"], uses: 19 }, { ar: "وقاية من الجلطات", en: "Thromboprophylaxis", dx: "Z51.1", items: ["clexane"], uses: 8 }]
  };
  function ST(ar, en) { return { ar: ar, en: en }; }
  K.spTemplates = {
    neuro: [T("mig", "صداع نصفي", "Migraine", 22, ["G43.9"], ["imigran"], [], [ST("صداع نص الراس نابض من ___ ساعة، مع غثيان وحساسية للضوء.", "Throbbing one-sided headache for ___ h, nausea, photophobia."),
      ST("الضغط ___/___، فحص الأعصاب طبيعي، قاع العين ___.", "BP ___/___, neurological exam normal, fundi ___."), ST("مذكرة صداع، نوم منتظم، يرجع فورًا لو صداع مفاجئ شديد أو ضعف.", "Headache diary, regular sleep, return at once with sudden severe headache or weakness.")])],
    uro:   [T("bph", "تضخم البروستاتا", "Benign prostatic enlargement", 31, ["N40.1"], ["omnic"], [], [ST("بيصحى ___ مرات بالليل، البول ضعيف، IPSS ___.", "Nocturia ___ times, weak stream, IPSS ___."),
      ST("فحص شرجي: البروستاتا ___، البول المتبقي ___ مل.", "DRE: prostate ___, post-void residual ___ mL."), ST("تقليل السوايل بالليل، PSA وسونار، متابعة بعد ٦ أسابيع.", "Less fluid at night, PSA and ultrasound, review in 6 weeks.")])],
    physio: [T("lbp", "ألم أسفل الظهر — جلسات", "Low back pain — sessions", 33, ["M54.5"], [], [], [ST("ألم أسفل الظهر من ___ أسابيع، الألم ___ من ١٠، مفيش تنميل أو ضعف.", "Low back pain for ___ weeks, pain ___/10, no numbness or weakness."),
      ST("مدى الحركة ___، اختبار رفع الرجل ___، TUG ___ ثانية.", "Range of motion ___, straight-leg raise ___, TUG ___ s."), ST("١٠ جلسات: تمارين تقوية وإطالة، حرارة، تعليم وضع الجسم.", "10 sessions: strengthening and stretching, heat, posture education.")])],
    surg:  [T("app", "اشتباه زايدة", "Suspected appendicitis", 12, ["K35.80"], [], [], [ST("ألم حوالين السرة نزل تحت يمين من ___ ساعة، فقدان شهية، ___.", "Periumbilical pain moving to the right iliac fossa for ___ h, anorexia, ___."),
      ST("الحرارة ___، ألم وRebound تحت يمين، Alvarado ___.", "Temperature ___, RIF tenderness and rebound, Alvarado ___."), ST("صورة دم وسونار بطن، صايم، تحويل للطوارئ لو Alvarado ٧ أو أكتر.", "CBC and abdominal ultrasound, nil by mouth, refer to ER if Alvarado 7 or more.")])],
    vasc:  [T("pad", "قصور شرايين الرجل", "Peripheral artery disease", 15, ["I73.9"], ["pletal", "aspocid"], [], [ST("ألم في السمانة مع المشي بعد ___ متر، بيروح بالراحة.", "Calf pain on walking after ___ m, relieved by rest."),
      ST("النبض في الرجل ___، ABI يمين ___ شمال ___.", "Foot pulses ___, ABI right ___ left ___."), ST("بطّل سجاير، مشي منتظم، دوبلر شرايين، متابعة بعد شهر.", "Stop smoking, structured walking, arterial Doppler, review in 1 month.")])],
    gp:    [T("chk", "كشف دوري", "General health check", 40, ["Z00.0"], [], [], [ST("كشف دوري، مفيش شكوى، تاريخ العيلة ___.", "Routine check, no complaints, family history ___."),
      ST("الضغط ___/___، الوزن ___، مؤشر الكتلة ___، FINDRISC ___.", "BP ___/___, weight ___, BMI ___, FINDRISC ___."), ST("تحاليل دورية: سكر صايم ودهون، نشاط بدني، كشف كل سنة.", "Routine labs: fasting glucose and lipids, physical activity, yearly check.")])],
    onco:  [T("chemo", "متابعة قبل جلسة كيماوي", "Pre-chemotherapy review", 19, ["Z51.1"], ["zofran"], [], [ST("قبل الجلسة رقم ___، الأكل ___، الترجيع ___، الحرارة ___.", "Before cycle ___, appetite ___, vomiting ___, fever ___."),
      ST("ECOG ___، الوزن ___، صورة الدم: كرات بيضا ___ صفايح ___.", "ECOG ___, weight ___, CBC: WBC ___ platelets ___."), ST("الجلسة في ميعادها لو صورة الدم مناسبة، Khorana ___، يتصل فورًا لو حرارة ٣٨ أو أكتر.", "Proceed if counts allow, Khorana ___, call at once with fever 38 °C or more.")])]
  };
  K.setsFor = function (sp) { return (K.spSets[sp] || []).concat(K.sets[K.packOf(sp)] || []); };
  K.templatesFor = function (sp) { return (K.spTemplates[sp] || []).concat(K.templates[K.packOf(sp)] || []); };

  /* ---------- Chief complaint chips the nurse taps, by specialty (the draft's "cc") ---------- */
  var CC_GEN = [["متابعة", "Follow-up"], ["سخونية", "Fever"], ["ألم", "Pain"], ["كحة", "Cough"], ["دوخة", "Dizziness"]];
  K.ccChips = {
    peds: [["سخونية", "Fever"], ["كحة", "Cough"], ["إسهال", "Diarrhoea"], ["ترجيع", "Vomiting"], ["تطعيم", "Vaccination"], ["متابعة نمو", "Growth check"]],
    gyn: [["متابعة حمل", "Antenatal visit"], ["نزيف", "Bleeding"], ["ألم بطن", "Abdominal pain"], ["قلة حركة الجنين", "Reduced fetal movements"], ["صداع وزغللة", "Headache, blurred vision"]],
    im: [["متابعة ضغط", "BP follow-up"], ["متابعة سكر", "Diabetes follow-up"], ["ألم معدة", "Stomach pain"], ["سخونية وكحة", "Fever and cough"], ["دوخة", "Dizziness"]],
    cardio: [["ألم صدر", "Chest pain"], ["نهجان", "Breathlessness"], ["خفقان", "Palpitations"], ["تورم الرجلين", "Leg swelling"], ["متابعة ضغط", "BP follow-up"]],
    endo: [["متابعة سكر", "Diabetes follow-up"], ["هبوط سكر", "Low sugar episode"], ["عطش وكترة تبول", "Thirst, frequent urination"], ["متابعة غدة", "Thyroid follow-up"]],
    derma: [["حكة", "Itching"], ["طفح", "Rash"], ["حب شباب", "Acne"], ["متابعة صدفية", "Psoriasis follow-up"]],
    laser: [["جلسة ليزر", "Laser session"], ["احمرار بعد الجلسة", "Redness after session"]],
    dent: [["ألم سنان", "Toothache"], ["تورم", "Swelling"], ["نزيف لثة", "Bleeding gums"], ["كشف دوري", "Check-up"]],
    ophtha: [["ضعف نظر", "Blurred vision"], ["احمرار", "Red eye"], ["متابعة ضغط العين", "Glaucoma follow-up"]],
    ortho: [["ألم ركبة", "Knee pain"], ["ألم ضهر", "Back pain"], ["التواء", "Sprain"], ["متابعة كسر", "Fracture follow-up"]],
    ent: [["ألم ودن", "Earache"], ["التهاب حلق", "Sore throat"], ["انسداد أنف", "Blocked nose"], ["ضعف سمع", "Hearing loss"]],
    chest: [["كحة", "Cough"], ["نهجان", "Breathlessness"], ["أزمة ربو", "Asthma attack"]],
    nephro: [["تورم", "Swelling"], ["متابعة كلى", "Kidney follow-up"], ["قلة البول", "Less urine"]],
    psych: [["قلق", "Anxiety"], ["قلة نوم", "Poor sleep"], ["مزاج مكتئب", "Low mood"]],
    nutrition: [["متابعة وزن", "Weight follow-up"], ["زيادة وزن", "Weight gain"]],
    neuro: [["صداع", "Headache"], ["تنميل", "Numbness"], ["تشنجات", "Seizure"], ["ضعف في ناحية", "One-sided weakness"], ["دوخة", "Dizziness"]],
    uro: [["حرقان في البول", "Burning urine"], ["كترة تبول بالليل", "Night-time urination"], ["مغص كلوي", "Renal colic"], ["دم في البول", "Blood in urine"]],
    physio: [["جلسة علاج طبيعي", "Physio session"], ["ألم رقبة", "Neck pain"], ["ألم ضهر", "Back pain"], ["تيبّس مفصل", "Joint stiffness"]],
    surg: [["ألم بطن", "Abdominal pain"], ["غيار على جرح", "Wound dressing"], ["فك غرز", "Stitch removal"], ["ورم", "Lump"]],
    vasc: [["ألم السمانة مع المشي", "Calf pain on walking"], ["دوالي", "Varicose veins"], ["تورم رجل واحدة", "One swollen leg"], ["جرح مبيلمش", "Non-healing wound"]],
    gp: CC_GEN.concat([["كشف دوري", "General check"]]),
    onco: [["قبل جلسة كيماوي", "Before chemotherapy"], ["ترجيع", "Vomiting"], ["سخونية", "Fever"], ["تعب شديد", "Severe fatigue"]]
  };
  K.ccFor = function (spIds) {
    var out = [], seen = {};
    (spIds || []).forEach(function (sp) { (K.ccChips[sp] || []).forEach(function (c) { if (!seen[c[0]]) { seen[c[0]] = 1; out.push(c); } }); });
    return out.length ? out : CC_GEN;
  };

  /* ---------- Session overlay: what the staff changed in this browser session ----------
     sessionStorage, validated on read, applied to the demo data as this file loads (so every screen that loads it
     shows the same allergies, medicines, history, lab results, urgent flags, vaccinations and fridge readings):
       "tamargi.patient.<id>" = { allergies: [{ar, en, kind, reaction, severity}], nka: bool, history: {medical..obstetric},
                                  meds: { <ingredient>: { stopped: iso } | { renewed: iso } }, labs: [{test, value, date}] }
       "tamargi.urgent"  = [appointment ids marked urgent by the nurse]
       "tamargi.vax"     = [{ id, patient, dose, date, by, batch, stockItem, site }]
       "tamargi.cold"    = [{ branch, at: "YYYY-MM-DD HH:MM", temp, by }] */
  /* through TamargiStore.kv when it is loaded (localStorage: the nurse's allergy or dose shows in the doctor's tab too) */
  function kvOf() { return window.TamargiStore && window.TamargiStore.kv ? window.TamargiStore.kv : null; }
  function ssGet(key) { var kv = kvOf(); if (kv) { try { return kv.get(key); } catch (e0) { /* fall back */ } } try { var v = window.sessionStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function ssSet(key, val) { var kv = kvOf(); if (kv) { try { kv.set(key, val); return true; } catch (e0) { /* fall back */ } } try { window.sessionStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function str(x, n) { return typeof x === "string" ? x.slice(0, n || 200) : ""; }
  var KINDS = ["drug", "food", "other"], SEV = ["mild", "severe"], HX = ["medical", "surgical", "family", "social", "obstetric"];
  function cleanPatient(o) {
    var out = { allergies: [], nka: false, history: {}, meds: {}, labs: [] };
    if (!o || typeof o !== "object") return out;
    if (o.allergies instanceof Array) out.allergies = o.allergies.filter(function (a) { return a && typeof a.ar === "string" && a.ar; }).slice(0, 12).map(function (a) {
      return { ar: str(a.ar, 80), en: str(a.en || a.ar, 80), kind: KINDS.indexOf(a.kind) > -1 ? a.kind : "drug", reaction: str(a.reaction, 120), severity: SEV.indexOf(a.severity) > -1 ? a.severity : "mild" };
    });
    out.nka = o.nka === true && !out.allergies.length;
    if (o.history && typeof o.history === "object") HX.forEach(function (k) { if (typeof o.history[k] === "string") out.history[k] = str(o.history[k], 600); });
    if (o.meds && typeof o.meds === "object") Object.keys(o.meds).slice(0, 30).forEach(function (k) {
      var m = o.meds[k]; if (!m || typeof m !== "object") return;
      if (/^\d{4}-\d{2}-\d{2}$/.test(m.stopped)) out.meds[k] = { stopped: m.stopped }; else if (/^\d{4}-\d{2}-\d{2}$/.test(m.renewed)) out.meds[k] = { renewed: m.renewed };
    });
    if (o.labs instanceof Array) out.labs = o.labs.filter(function (l) { return l && typeof l.test === "string" && isFinite(+l.value) && /^\d{4}-\d{2}-\d{2}$/.test(l.date); }).slice(0, 40)
      .map(function (l) { return { test: str(l.test, 20), value: +l.value, date: l.date }; });
    return out;
  }
  K.patientSession = function (pid) { return cleanPatient(ssGet("tamargi.patient." + pid)); };
  K.savePatientSession = function (pid, patch) {
    var cur = K.patientSession(pid);
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) cur[k] = patch[k];
    cur = cleanPatient(cur); ssSet("tamargi.patient." + pid, cur); applyPatient(pid, cur); return cur;
  };
  var BASE = {};   /* the demo data as loaded, before this session's changes */
  function applyPatient(pid, s) {
    var p = D.patient(pid); if (!p) return;
    if (!BASE[pid]) BASE[pid] = { allergies: p.allergies.slice(), history: p.history ? JSON.parse(JSON.stringify(p.history)) : null, meds: (p.activeMeds || []).map(function (m) { return { ingredient: m.ingredient, until: m.until }; }) };
    var b = BASE[pid];
    p.allergies = s.nka ? [] : b.allergies.concat(s.allergies.filter(function (a) { return !b.allergies.some(function (x) { return x.en.toLowerCase() === a.en.toLowerCase(); }); }));
    p.allergyInfo = s.allergies; p.nka = s.nka;
    if (Object.keys(s.history).length) { p.history = p.history || {}; Object.keys(s.history).forEach(function (k) { p.history[k] = { ar: s.history[k], en: s.history[k] }; }); }
    (p.activeMeds || []).forEach(function (m) {
      var o = s.meds[m.ingredient], base = b.meds.filter(function (x) { return x.ingredient === m.ingredient; })[0];
      if (o && o.stopped) { m.until = o.stopped; m.stoppedNow = true; m.renewedOn = null; }
      else if (o && o.renewed) { m.until = base && base.until ? D.addDays(o.renewed, 90) : null; m.renewedOn = o.renewed; m.stoppedNow = false; }
      else if (base) { m.until = base.until; m.stoppedNow = false; m.renewedOn = null; }
    });
    D.labs = D.labs.filter(function (l) { return !(l.patient === pid && l.session); });
    s.labs.forEach(function (l, i) { D.labs.push({ id: "ss-lab-" + pid + "-" + i, org: p.org, patient: pid, date: l.date, test: l.test, value: l.value, unit: (D.labUnits || {})[l.test] || "", session: true }); });
  }
  K.urgentList = function () { var a = ssGet("tamargi.urgent"); return a instanceof Array ? a.filter(function (x) { return typeof x === "string"; }).slice(0, 100) : []; };
  K.markUrgent = function (apptId, on) {
    var a = K.urgentList().filter(function (x) { return x !== apptId; }); if (on !== false) a.push(apptId); ssSet("tamargi.urgent", a);
    var ap = D.by("appointments", apptId); if (ap) { if (on !== false) { ap.priorityWas = ap.priorityWas || ap.priority; ap.priority = "urgent"; } else if (ap.priorityWas) ap.priority = ap.priorityWas; }
    return a;
  };
  K.vaxSession = function () {
    var a = ssGet("tamargi.vax"); if (!(a instanceof Array)) return [];
    return a.filter(function (v) { return v && typeof v.patient === "string" && typeof v.dose === "string" && D.vaccineDose && D.vaccineDose(v.dose) && /^\d{4}-\d{2}-\d{2}$/.test(v.date); }).slice(0, 100)
      .map(function (v) { return { id: "ss-" + str(v.patient, 20) + "-" + str(v.dose, 20), patient: str(v.patient, 20), dose: str(v.dose, 20), date: v.date, by: str(v.by, 30) || null, batch: str(v.batch, 30) || null, stockItem: str(v.stockItem, 20) || null, site: null, office: v.office === true, place: v.office === true ? { ar: "مكتب الصحة", en: "Health office" } : { ar: "في العيادة", en: "At the clinic" }, session: true }; });
  };
  K.recordVaccination = function (rec) {
    var a = K.vaxSession().filter(function (v) { return !(v.patient === rec.patient && v.dose === rec.dose); });
    a.push(rec); ssSet("tamargi.vax", a.map(function (v) { return { patient: v.patient, dose: v.dose, date: v.date, by: v.by, batch: v.batch, stockItem: v.stockItem, office: v.office === true }; }));
    applyVax(); return a;
  };
  var COUNTED = {};   /* session doses already taken out of the fridge stock */
  function applyVax() {
    if (!D.vaccinations) return;
    for (var i = D.vaccinations.length - 1; i >= 0; i--) if (D.vaccinations[i].session) D.vaccinations.splice(i, 1);
    K.vaxSession().forEach(function (v) {
      var d = D.vaccineDose(v.dose); v.site = d ? d.route : null;
      if (!D.vaccinations.some(function (x) { return x.patient === v.patient && x.dose === v.dose; })) {
        D.vaccinations.push(v);
        var st = v.stockItem ? D.by("stock", v.stockItem) : null; if (st && st.qty > 0 && !COUNTED[v.id]) { st.qty -= 1; COUNTED[v.id] = 1; }
      }
    });
  }
  K.coldSession = function () {
    var a = ssGet("tamargi.cold"); if (!(a instanceof Array)) return [];
    return a.filter(function (r) { return r && typeof r.branch === "string" && isFinite(+r.temp) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.at); }).slice(0, 60).map(function (r) { return { branch: str(r.branch, 20), at: r.at, temp: Math.round(+r.temp * 10) / 10, by: str(r.by, 30) || null, session: true }; });
  };
  K.addColdReading = function (r) { var a = K.coldSession(); a.push(r); ssSet("tamargi.cold", a); applyCold(); return a; };
  function applyCold() {
    if (!D.coldChain) return;
    Object.keys(D.coldChain).forEach(function (b) { var cc = D.coldChain[b]; for (var i = cc.readings.length - 1; i >= 0; i--) if (cc.readings[i].session) cc.readings.splice(i, 1); });
    K.coldSession().forEach(function (r) { var cc = D.coldChain[r.branch]; if (cc) cc.readings.push(r); });
  }
  K.applySession = function () {
    try {
      for (var i = 0; i < window.sessionStorage.length; i++) {
        var k = window.sessionStorage.key(i), m = /^tamargi\.patient\.([\w-]+)$/.exec(k || "");
        if (m && D.patient(m[1])) applyPatient(m[1], K.patientSession(m[1]));
      }
    } catch (e) { /* no storage */ }
    K.urgentList().forEach(function (id) { var ap = D.by("appointments", id); if (ap) { ap.priorityWas = ap.priorityWas || ap.priority; ap.priority = "urgent"; } });
    applyVax(); applyCold();
  };
  K.applySession();

  window.TamargiClinical = K;
})();
