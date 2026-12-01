/* =====================================================================
   Tamargi prototype — demo-data.js
   ONE shared FAKE dataset for every screen. No real people, no real phones.
   Load BEFORE shell.js:
     <script src="../assets/demo-data.js"></script>
     <script src="../assets/shell.js"></script>
   Global: window.TamargiData  (alias: Tamargi.data once shell.js has run)

   Tenancy:
     Business = Organization (tenant), type "clinic" | "medical_center" -> Branches -> Doctors.
     Every doctor has exactly ONE room in each branch he works in ("أوضة د. X"); rooms are
     never shared, so the queue is per doctor (= per room). A solo clinic is a clinic with
     one doctor (D.isSoloDoctor). org.kind keeps its older meaning: "solo" = one branch.
     Specialty belongs to the DOCTOR. Doctor profile is per org.
     One patient file per org (shared by its branches, never across orgs).
     Branch scopes operations (queue, cash, stock, prices), not clinical privacy.
   Conventions
     - Every org-owned record has `org`; branch-owned records also have `branch`.
     - Bilingual text = { ar, en } fields on the record (or ar/en keys).
     - Hours are decimal (17.5 = 5:30 pm). Dates are ISO "YYYY-MM-DD".
     - Day index: 0 = Sat, 1 = Sun, 2 = Mon, 3 = Tue, 4 = Wed, 5 = Thu, 6 = Fri.
     - Money is whole EGP.
     - Demo clock: TODAY = 2026-11-14 (Saturday), NOW = 17.5.
     - Numbering: invoices, receipts, credit notes run one series PER BRANCH
       (D.invoiceNo / D.docNo / D.nextInvoiceNo, branch `code`); file numbers run one
       series per ORG. Queue numbers per doctor per branch per day (D.ticket = doctor code-number).
     - Clinical extras: D.specialties (vitals form, emphasis, widgets per specialty), D.vitalDefs,
       D.vitals (one row per reading, linked to its visit), D.visits, D.labs, D.launchPlan.
     - Also here: D.leaves, D.vitals, D.visits (+ slot/leave/ticket/initials helpers).
       Clinical content by specialty (drugs, templates, Rx sets) lives in demo-clinical.js,
       loaded only by the clinical screens, between demo-data.js and shell.js.
   ===================================================================== */
(function () {
  "use strict";

  var D = {
    version: "1.0",
    today: "2026-11-14",
    now: 17.5,
    me: "p-ahmed",                 /* the signed-in demo person */
    currency: { ar: "ج.م", en: "EGP" }
  };

  /* ---------------- Lookups (global, not tenant data) ---------------- */
  D.days = [
    { ar: "السبت", en: "Sat" }, { ar: "الأحد", en: "Sun" }, { ar: "الاتنين", en: "Mon" }, { ar: "التلات", en: "Tue" },
    { ar: "الأربع", en: "Wed" }, { ar: "الخميس", en: "Thu" }, { ar: "الجمعة", en: "Fri" }
  ];
  /* ---------------- Specialty registry ----------------
     cls = .t-spec-tag colour class in tamargi.css. pack = clinical content pack (demo-clinical.js).
     vitals = the nurse vitals form for this specialty, in order (keys of D.vitalDefs).
     emphasis = the vitals shown first / in bold and charted on the doctor's pages.
     widgets = calculator ids (assets/calculators.js catalog) auto-added on the doctor's
       home / visit / patient-file pages when a doctor has this specialty.
     show = a doctor with this specialty exists in the demo data (false = selectable in setup only). */
  var SP_DERMA_VITALS = ["pasi", "bsaPct", "itch", "weight"], SP_DERMA_EMPH = ["pasi", "bsaPct", "itch"];
  D.specialties = {
    im:    { ar: "باطنة",          en: "Internal med.",   cls: "im", pack: "im", show: true,
             vitals: ["bp", "glucose", "weight", "height", "bmi", "pulse", "temp", "spo2", "rr", "waist"], emphasis: ["bp", "glucose", "weight"],
             widgets: { home: ["bp_category"], visit: ["bmi_bsa", "bp_category", "egfr_ckdepi2021", "fib4", "ldl_friedewald", "corrected_ca"], file: ["egfr_ckdepi2021", "bmi_bsa"] } },
    cardio: { ar: "قلب",           en: "Cardiology",      cls: "cardio", pack: "cardio", show: true,
             vitals: ["bp", "pulse", "rhythm", "weight", "edema", "spo2", "height", "waist"], emphasis: ["bp", "pulse", "rhythm", "weight", "edema"],
             widgets: { home: ["bp_category"], visit: ["bp_category", "ascvd_pce", "cha2ds2_va", "has_bled", "qtc"], file: ["ascvd_pce", "cha2ds2_va"] } },
    endo:  { ar: "سكر وغدد",        en: "Diabetes & endocrine", cls: "endo", pack: "endo", show: true,
             vitals: ["fbs", "ppbs", "weight", "waist", "height", "bmi", "bp", "pulse"], emphasis: ["fbs", "ppbs", "weight", "waist"],
             widgets: { home: ["glucose_dx"], visit: ["hba1c_eag", "glucose_dx", "homa_ir", "whtr"], file: ["hba1c_eag", "findrisc"] } },
    peds:  { ar: "أطفال",          en: "Paediatrics",     cls: "peds", pack: "peds", show: true,
             vitals: ["weight", "height", "lenMethod", "hc", "temp", "tempSite", "pulse", "rr", "spo2", "bp", "muac"], emphasis: ["weight", "height", "hc"],
             widgets: { home: ["growth_alert"], visit: ["growth_who", "dose_weight", "fluids_hs", "dehydration_who", "corrected_age"], file: ["growth_who", "midparental_height"] } },
    gyn:   { ar: "نسا وتوليد",      en: "OB/GYN",          cls: "gyn", pack: "gyn", show: true,
             vitals: ["weight", "bp", "sfh", "fhr", "pulse", "temp", "urineProt", "urineGlu", "edema", "height"], emphasis: ["weight", "bp", "sfh", "fhr"],
             widgets: { home: ["preg_today", "preg_bp_flag"], visit: ["preg_dating", "preg_bp_flag", "ogtt_who2013", "bishop"], file: ["preg_weight_gain_iom", "sfh_ga", "preg_dating", "ovulation", "pcos_checklist"] } },
    derma: { ar: "جلدية",          en: "Dermatology",     cls: "derma", pack: "derma", show: true,
             vitals: SP_DERMA_VITALS, emphasis: SP_DERMA_EMPH, widgets: { home: [], visit: ["pasi", "bsa_burden", "scorad"], file: ["pasi"] } },
    laser: { ar: "ليزر تجميل",      en: "Cosmetic laser",  cls: "laser", pack: "derma", show: true,
             vitals: ["fitz", "laserArea", "laserSession", "fluence", "pain"], emphasis: ["fitz", "laserSession", "fluence"],
             widgets: { home: [], visit: ["fitzpatrick"], file: ["fitzpatrick"] } },
    dent:  { ar: "أسنان",          en: "Dental",          cls: "dent", pack: "dent", show: true,
             vitals: ["bp", "pulse", "dmft", "weight", "pain"], emphasis: ["bp", "pulse", "dmft"],
             widgets: { home: [], visit: ["la_max_dose", "dmft", "perio_stage", "gingival_index"], file: ["dmft"] } },
    ophtha: { ar: "رمد",           en: "Ophthalmology",   cls: "ophtha", pack: "ophtha", show: true,
             vitals: ["vaR", "vaL", "iopR", "iopL", "cdrR", "cdrL", "bp", "glucose"], emphasis: ["vaR", "vaL", "iopR", "iopL"],
             widgets: { home: [], visit: ["va_logmar", "iop_assess", "spherical_eq", "icdr"], file: ["iop_assess", "va_logmar"] } },
    ortho: { ar: "عظام",           en: "Orthopaedics",    cls: "ortho", pack: "ortho", show: true,
             vitals: ["pain", "rom", "weight", "height", "bmi", "bp", "pulse"], emphasis: ["pain", "rom", "weight"],
             widgets: { home: [], visit: ["ottawa_ankle", "ottawa_knee", "wells_dvt", "beighton"], file: [] } },
    ent:   { ar: "أنف وأذن",        en: "ENT",             cls: "ent", pack: "ent", show: true,
             vitals: ["ptaR", "ptaL", "temp", "pulse", "spo2", "tymp", "neck", "weight"], emphasis: ["ptaR", "ptaL", "temp"],
             widgets: { home: [], visit: ["hearing_who", "mcisaac", "stop_bang"], file: ["hearing_who"] } },
    chest: { ar: "صدرية",          en: "Chest",           cls: "chest", pack: "im", show: false,
             vitals: ["spo2", "rr", "peakFlow", "mmrc", "pulse", "temp"], emphasis: ["spo2", "rr", "peakFlow"],
             widgets: { home: [], visit: ["crb65", "peak_flow_zone", "pack_years"], file: [] } },
    nephro: { ar: "كلى",           en: "Nephrology",      cls: "nephro", pack: "im", show: false,
             vitals: ["weight", "dryWeight", "bp", "edema", "urineMl"], emphasis: ["weight", "bp", "edema"],
             widgets: { home: [], visit: ["egfr_ckdepi2021", "kdigo_heatmap", "cockcroft_gault"], file: [] } },
    psych: { ar: "نفسية",          en: "Psychiatry",      cls: "psych", pack: "im", show: false,
             vitals: ["phq9", "gad7", "sleep", "weight"], emphasis: ["phq9", "gad7"],
             widgets: { home: [], visit: ["phq9", "gad7"], file: [] } },
    nutrition: { ar: "تغذية وسمنة", en: "Nutrition & obesity", cls: "nutrition", pack: "im", show: false,
             vitals: ["weight", "waist", "hip", "bodyFat", "bmi", "bp"], emphasis: ["weight", "waist", "bodyFat"],
             widgets: { home: [], visit: ["bmi_bsa", "whtr", "weight_change", "mifflin_tdee", "ibw_abw", "metsyn_idf"], file: ["weight_change"] } },
    /* Selectable in setup (no doctor in the sample data). `widgets` lists the tools that exist in the
       calculator catalog today; `widgetsPlanned` is the full tool set per page for the specialty. */
    neuro: { ar: "مخ وأعصاب",       en: "Neurology",       cls: "neuro", pack: "im", show: false,
             vitals: ["bp", "pulse", "gcs", "temp", "glucose", "glType", "weight"], emphasis: ["bp", "gcs"],
             widgets: { home: [], visit: ["bp_category"], file: ["bp_category"] },
             widgetsPlanned: { home: [], visit: ["gcs", "abcd2", "bp_category"], file: ["bp_category"] } },
    uro:   { ar: "مسالك بولية",      en: "Urology",         cls: "uro", pack: "im", show: false,
             vitals: ["bp", "pulse", "temp", "weight", "pvr", "urineMl"], emphasis: ["pvr", "bp"],
             widgets: { home: [], visit: ["egfr_ckdepi2021"], file: [] },
             widgetsPlanned: { home: [], visit: ["ipss", "psa_density", "egfr_ckdepi2021"], file: ["ipss"] } },
    physio: { ar: "علاج طبيعي",      en: "Physiotherapy",   cls: "physio", pack: "ortho", show: false,
             vitals: ["pain", "rom", "weight", "height", "bmi", "bp", "pulse"], emphasis: ["pain", "rom"],
             widgets: { home: [], visit: ["beighton", "bmi_bsa"], file: [] },
             widgetsPlanned: { home: [], visit: ["tug", "beighton", "bmi_bsa"], file: ["tug"] } },
    surg:  { ar: "جراحة عامة",       en: "General surgery", cls: "surg", pack: "im", show: false,
             vitals: ["bp", "pulse", "temp", "weight", "height", "bmi", "pain"], emphasis: ["temp", "pain", "bp"],
             widgets: { home: [], visit: ["wells_dvt", "bmi_bsa"], file: [] },
             widgetsPlanned: { home: [], visit: ["alvarado", "wells_dvt", "bmi_bsa"], file: [] } },
    vasc:  { ar: "جراحة أوعية دموية", en: "Vascular surgery", cls: "vasc", pack: "im", show: false,
             vitals: ["bp", "pulse", "abiR", "abiL", "edema", "weight", "glucose"], emphasis: ["abiR", "abiL", "edema"],
             widgets: { home: [], visit: ["wells_dvt"], file: [] },
             widgetsPlanned: { home: [], visit: ["abi", "wells_dvt"], file: ["abi"] } },
    gp:    { ar: "ممارس عام / طب أسرة", en: "GP / family medicine", cls: "gp", pack: "im", show: false,
             vitals: ["bp", "pulse", "temp", "weight", "height", "bmi", "glucose", "spo2", "waist"], emphasis: ["bp", "weight", "glucose"],
             widgets: { home: ["bp_category"], visit: ["bmi_bsa", "bp_category", "mcisaac", "findrisc", "phq9"], file: ["bmi_bsa"] },
             widgetsPlanned: { home: ["bp_category"], visit: ["bmi_bsa", "bp_category", "mcisaac", "findrisc", "phq9"], file: ["bmi_bsa"] } },
    onco:  { ar: "أورام",            en: "Oncology",        cls: "onco", pack: "im", show: false,
             vitals: ["weight", "height", "bmi", "bp", "pulse", "temp", "spo2", "pain"], emphasis: ["weight", "pain", "temp"],
             widgets: { home: [], visit: ["bmi_bsa", "cockcroft_gault"], file: [] },
             widgetsPlanned: { home: [], visit: ["ecog", "bmi_bsa", "cockcroft_gault", "khorana"], file: ["ecog"] } }
  };

  /* ---------------- Vital-sign catalogue ----------------
     normal: adult reference [lo, hi] | {M:[lo,hi], F:[lo,hi]} (sex-split) | "ga" (fundal height ≈ weeks ±2) | null.
     byAge: true = children use age-based ranges (TamargiCalc.vitalRange). lowerBetter: a fall is an improvement.
     pair "sys/dia": value is [systolic, diastolic] (normalDia = diastolic range).
     pair "R/L": right/left eye or ear; `other` = the partner key. input: number | select (options [{v, ar, en}]).
     modifierOf: a select that qualifies another reading (not charted). derived: computed, never typed.
     Adult ranges and sources: see assets/calculators.js (vitalRange) for the cited references. */
  function OPT(list) { return list.map(function (o) { return { v: o[0], ar: o[1], en: o[2] }; }); }
  var PROT = OPT([["neg", "سلبي", "Negative"], ["trace", "أثر", "Trace"], ["+", "+", "+"], ["++", "++", "++"], ["+++", "+++", "+++"]]);
  D.vitalDefs = {
    weight:   { ar: "الوزن", en: "Weight", unit: "kg", step: 0.01, min: 0.4, max: 250, digits: 2, input: "number", normal: null },
    height:   { ar: "الطول", en: "Height / length", unit: "cm", step: 0.1, min: 25, max: 220, digits: 1, input: "number", normal: null, byAge: true },
    lenMethod: { ar: "طريقة القياس", en: "Measured", unit: "", input: "select", modifierOf: "height", normal: null,
                 options: OPT([["length", "نايم (طول)", "Lying (length)"], ["height", "واقف (طول)", "Standing (height)"]]) },
    bmi:      { ar: "مؤشر كتلة الجسم", en: "BMI", unit: "kg/m²", step: 0.1, min: 8, max: 80, digits: 1, input: "number", normal: [18.5, 24.9], derived: true, byAge: true },
    bp:       { ar: "الضغط", en: "Blood pressure", unit: "mmHg", step: 1, min: 40, max: 260, digits: 0, input: "number", pair: "sys/dia", normal: [90, 129], normalDia: [60, 84], watchHi: 139, watchDiaHi: 89, byAge: true },
    pulse:    { ar: "النبض", en: "Pulse", unit: "bpm", step: 1, min: 30, max: 240, digits: 0, input: "number", normal: [60, 100], byAge: true },
    rhythm:   { ar: "انتظام النبض", en: "Pulse rhythm", unit: "", input: "select", normal: "regular",
                options: OPT([["regular", "منتظم", "Regular"], ["irregular", "مش منتظم", "Irregular"]]) },
    temp:     { ar: "الحرارة", en: "Temperature", unit: "°C", step: 0.1, min: 33, max: 43, digits: 1, input: "number", normal: [36.1, 38.0], byAge: true },
    tempSite: { ar: "مكان القياس", en: "Site", unit: "", input: "select", modifierOf: "temp", normal: null,
                options: OPT([["axillary", "تحت الباط", "Axillary"], ["oral", "في البق", "Oral"], ["tympanic", "في الودن", "Tympanic"], ["rectal", "شرجي", "Rectal"]]) },
    spo2:     { ar: "نسبة الأكسجين", en: "SpO2", unit: "%", step: 1, min: 60, max: 100, digits: 0, input: "number", normal: [94, 100] },
    rr:       { ar: "معدل التنفس", en: "Respiratory rate", unit: "/min", step: 1, min: 6, max: 90, digits: 0, input: "number", normal: [12, 20], byAge: true },
    glucose:  { ar: "سكر عشوائي", en: "Random glucose", unit: "mg/dL", step: 1, min: 20, max: 600, digits: 0, input: "number", normal: [70, 139] },
    glType:   { ar: "نوع قياس السكر", en: "Glucose type", unit: "", input: "select", modifierOf: "glucose", normal: null,
                options: OPT([["random", "عشوائي", "Random"], ["fasting", "صايم", "Fasting"], ["pp", "فاطر (بعد ساعتين)", "2 h after meal"]]) },
    fbs:      { ar: "سكر صايم", en: "Fasting glucose", unit: "mg/dL", step: 1, min: 20, max: 600, digits: 0, input: "number", normal: [70, 99] },
    ppbs:     { ar: "سكر فاطر (بعد ساعتين)", en: "2 h post-meal glucose", unit: "mg/dL", step: 1, min: 20, max: 600, digits: 0, input: "number", normal: [70, 139] },
    hc:       { ar: "محيط الرأس", en: "Head circumference", unit: "cm", step: 0.1, min: 25, max: 60, digits: 1, input: "number", normal: null, byAge: true },
    muac:     { ar: "محيط منتصف الذراع", en: "MUAC", unit: "cm", step: 0.1, min: 7, max: 35, digits: 1, input: "number", normal: null, byAge: true },
    waist:    { ar: "محيط الوسط", en: "Waist", unit: "cm", step: 0.5, min: 40, max: 200, digits: 1, input: "number", normal: { M: [0, 93], F: [0, 79] }, lowerBetter: true },
    hip:      { ar: "محيط الحوض", en: "Hip", unit: "cm", step: 0.5, min: 50, max: 200, digits: 1, input: "number", normal: null },
    bodyFat:  { ar: "نسبة الدهون", en: "Body fat", unit: "%", step: 0.1, min: 3, max: 70, digits: 1, input: "number", normal: { M: [8, 24], F: [21, 35] } },
    neck:     { ar: "محيط الرقبة", en: "Neck", unit: "cm", step: 0.5, min: 20, max: 70, digits: 1, input: "number", normal: { M: [0, 42.9], F: [0, 40.9] } },
    edema:    { ar: "تورّم القدمين", en: "Pitting oedema", unit: "0-4+", step: 1, min: 0, max: 4, digits: 0, input: "select", normal: [0, 0], lowerBetter: true,
                options: OPT([[0, "مفيش", "None"], [1, "+١", "1+"], [2, "+٢", "2+"], [3, "+٣", "3+"], [4, "+٤", "4+"]]) },
    urineMl:  { ar: "كمية البول في اليوم", en: "Urine output (24 h)", unit: "mL", step: 50, min: 0, max: 6000, digits: 0, input: "number", normal: [800, 2000] },
    dryWeight: { ar: "الوزن الجاف", en: "Dry weight", unit: "kg", step: 0.1, min: 20, max: 250, digits: 1, input: "number", normal: null },
    sfh:      { ar: "ارتفاع الرحم", en: "Fundal height (SFH)", unit: "cm", step: 0.5, min: 10, max: 45, digits: 1, input: "number", normal: "ga" },
    fhr:      { ar: "نبض الجنين", en: "Fetal heart rate", unit: "bpm", step: 1, min: 60, max: 220, digits: 0, input: "number", normal: [110, 160] },
    urineProt: { ar: "زلال في البول", en: "Urine protein", unit: "", input: "select", normal: "neg", options: PROT },
    urineGlu: { ar: "سكر في البول", en: "Urine glucose", unit: "", input: "select", normal: "neg", options: PROT },
    peakFlow: { ar: "قوة النفخ (Peak flow)", en: "Peak flow", unit: "L/min", step: 10, min: 50, max: 900, digits: 0, input: "number", normal: null },
    mmrc:     { ar: "درجة النهجان", en: "mMRC dyspnoea", unit: "0-4", step: 1, min: 0, max: 4, digits: 0, input: "number", normal: [0, 1], lowerBetter: true },
    pain:     { ar: "درجة الألم", en: "Pain score", unit: "0-10", step: 1, min: 0, max: 10, digits: 0, input: "number", normal: [0, 4], lowerBetter: true },
    rom:      { ar: "مدى حركة المفصل", en: "Range of motion", unit: "°", step: 5, min: 0, max: 180, digits: 0, input: "number", normal: null },
    pasi:     { ar: "مؤشر الصدفية PASI", en: "PASI", unit: "0-72", step: 0.1, min: 0, max: 72, digits: 1, input: "number", normal: [0, 2.9], lowerBetter: true },
    bsaPct:   { ar: "نسبة الجلد المصاب", en: "Affected BSA", unit: "%", step: 1, min: 0, max: 100, digits: 0, input: "number", normal: [0, 2.9], lowerBetter: true },
    itch:     { ar: "درجة الهرش", en: "Itch score", unit: "0-10", step: 1, min: 0, max: 10, digits: 0, input: "number", normal: [0, 3], lowerBetter: true },
    dmft:     { ar: "مؤشر التسوس DMFT", en: "DMFT", unit: "teeth", step: 1, min: 0, max: 32, digits: 0, input: "number", normal: null, lowerBetter: true },
    vaR:      { ar: "حدة الإبصار - اليمين", en: "Visual acuity R", unit: "logMAR", step: 0.1, min: -0.3, max: 3, digits: 1, input: "number", normal: [-0.3, 0.2], lowerBetter: true, pair: "R/L", other: "vaL" },
    vaL:      { ar: "حدة الإبصار - الشمال", en: "Visual acuity L", unit: "logMAR", step: 0.1, min: -0.3, max: 3, digits: 1, input: "number", normal: [-0.3, 0.2], lowerBetter: true, pair: "R/L", other: "vaR" },
    iopR:     { ar: "ضغط العين - اليمين", en: "Eye pressure R", unit: "mmHg", step: 1, min: 3, max: 70, digits: 0, input: "number", normal: [10, 21], lowerBetter: true, pair: "R/L", other: "iopL" },
    iopL:     { ar: "ضغط العين - الشمال", en: "Eye pressure L", unit: "mmHg", step: 1, min: 3, max: 70, digits: 0, input: "number", normal: [10, 21], lowerBetter: true, pair: "R/L", other: "iopR" },
    cdrR:     { ar: "نسبة التجويف - اليمين", en: "Cup-to-disc R", unit: "ratio", step: 0.05, min: 0, max: 1, digits: 2, input: "number", normal: [0, 0.5], lowerBetter: true, pair: "R/L", other: "cdrL" },
    cdrL:     { ar: "نسبة التجويف - الشمال", en: "Cup-to-disc L", unit: "ratio", step: 0.05, min: 0, max: 1, digits: 2, input: "number", normal: [0, 0.5], lowerBetter: true, pair: "R/L", other: "cdrR" },
    ptaR:     { ar: "السمع - الودن اليمين", en: "Hearing R (PTA)", unit: "dB HL", step: 1, min: -10, max: 120, digits: 0, input: "number", normal: [0, 19], lowerBetter: true, pair: "R/L", other: "ptaL" },
    ptaL:     { ar: "السمع - الودن الشمال", en: "Hearing L (PTA)", unit: "dB HL", step: 1, min: -10, max: 120, digits: 0, input: "number", normal: [0, 19], lowerBetter: true, pair: "R/L", other: "ptaR" },
    tymp:     { ar: "رسم طبلة الأذن", en: "Tympanogram", unit: "", input: "select", normal: "A",
                options: OPT([["A", "A", "A"], ["As", "As", "As"], ["Ad", "Ad", "Ad"], ["B", "B", "B"], ["C", "C", "C"]]) },
    phq9:     { ar: "مقياس الاكتئاب PHQ-9", en: "PHQ-9", unit: "0-27", step: 1, min: 0, max: 27, digits: 0, input: "number", normal: [0, 4], lowerBetter: true },
    gad7:     { ar: "مقياس القلق GAD-7", en: "GAD-7", unit: "0-21", step: 1, min: 0, max: 21, digits: 0, input: "number", normal: [0, 4], lowerBetter: true },
    sleep:    { ar: "ساعات النوم", en: "Sleep", unit: "h", step: 0.5, min: 0, max: 16, digits: 1, input: "number", normal: [7, 9] },
    fitz:     { ar: "نوع البشرة (فيتزباتريك)", en: "Skin type (Fitzpatrick)", unit: "", input: "select", normal: null,
                options: OPT([["I", "I", "I"], ["II", "II", "II"], ["III", "III", "III"], ["IV", "IV", "IV"], ["V", "V", "V"], ["VI", "VI", "VI"]]) },
    laserArea: { ar: "منطقة الجلسة", en: "Treated area", unit: "", input: "select", normal: null,
                options: OPT([["face", "الوش", "Face"], ["underarm", "تحت الباط", "Underarms"], ["arms", "الدراعات", "Arms"], ["legs", "الرجلين", "Legs"], ["bikini", "منطقة البكيني", "Bikini"], ["back", "الضهر", "Back"]]) },
    laserSession: { ar: "رقم الجلسة", en: "Session no.", unit: "", step: 1, min: 1, max: 30, digits: 0, input: "number", normal: null },
    fluence:  { ar: "قوة الجلسة (فلونس)", en: "Fluence", unit: "J/cm²", step: 0.5, min: 1, max: 120, digits: 1, input: "number", normal: null },
    /* Glasgow Coma Scale 3-15 (Teasdale & Jennett 1974); ankle-brachial index R/L, normal 1.00-1.40 (AHA/ACC 2016 PAD);
       post-void residual urine, normal up to 100 mL (EAU guideline on non-neurogenic male LUTS) */
    gcs:      { ar: "مقياس جلاسكو للوعي", en: "Glasgow Coma Scale", unit: "3-15", step: 1, min: 3, max: 15, digits: 0, input: "number", normal: [15, 15] },
    abiR:     { ar: "مؤشر الكاحل للذراع - اليمين", en: "Ankle-brachial index R", unit: "ratio", step: 0.01, min: 0.2, max: 2, digits: 2, input: "number", normal: [1.0, 1.4], pair: "R/L", other: "abiL" },
    abiL:     { ar: "مؤشر الكاحل للذراع - الشمال", en: "Ankle-brachial index L", unit: "ratio", step: 0.01, min: 0.2, max: 2, digits: 2, input: "number", normal: [1.0, 1.4], pair: "R/L", other: "abiR" },
    pvr:      { ar: "البول المتبقي بعد التبول", en: "Post-void residual", unit: "mL", step: 5, min: 0, max: 1500, digits: 0, input: "number", normal: [0, 100], lowerBetter: true }
  };
  D.roomTypes = {
    consult: { ar: "كشف", en: "Consult" }, dental: { ar: "كرسي أسنان", en: "Dental chair" },
    laser: { ar: "ليزر", en: "Laser" }, proc: { ar: "إجراءات", en: "Procedures" }
  };
  D.roles = {
    owner:     { ar: "المالك",     en: "Owner" },
    manager:   { ar: "مدير فرع",   en: "Branch manager" },
    doctor:    { ar: "طبيب",       en: "Doctor" },
    nurse:     { ar: "تمريض",      en: "Nurse" },
    reception: { ar: "استقبال",    en: "Receptionist" },
    cashier:   { ar: "خزنة",       en: "Cashier" },
    secretary: { ar: "سكرتارية الدكتور", en: "Doctor's assistant" }
  };
  /* status -> .t-chip class is the same word */
  D.apptStatus = {
    booked: { ar: "محجوز", en: "Booked" }, confirmed: { ar: "مأكد", en: "Confirmed" }, arrived: { ar: "وصل", en: "Arrived" },
    waiting: { ar: "منتظر", en: "Waiting" }, called: { ar: "اتنادى", en: "Called" }, inroom: { ar: "في الكشف", en: "In room" },
    done: { ar: "خلص", en: "Done" }, left: { ar: "مشي", en: "Left" }, noshow: { ar: "مجاش", en: "No-show" }, cancelled: { ar: "اتلغى", en: "Cancelled" }
  };
  D.invoiceStatus = {
    paid: { ar: "مدفوعة", en: "Paid" }, partial: { ar: "مدفوع جزء", en: "Part-paid" }, unpaid: { ar: "مش مدفوعة", en: "Unpaid" },
    credit: { ar: "عليها مرتجع", en: "Credited" }, "void": { ar: "ملغية", en: "Void" }
  };
  D.payMethods = { cash: { ar: "كاش", en: "Cash" }, card: { ar: "فيزا", en: "Card" }, instapay: { ar: "إنستاباي", en: "InstaPay" }, wallet: { ar: "محفظة", en: "Mobile wallet" } };
  D.equipStatus = { service: { ar: "في الخدمة", en: "In service" }, maint: { ar: "في الصيانة", en: "Under maintenance" }, oos: { ar: "عطلان", en: "Out of service" } };
  D.maintKinds = { pm: { ar: "صيانة دورية", en: "Preventive maintenance" }, cal: { ar: "معايرة", en: "Calibration" }, fix: { ar: "إصلاح", en: "Repair" }, chk: { ar: "فحص", en: "Check" } };
  /* stock flag -> chip class + label */
  D.stockFlags = {
    ok:   { cls: "ok",       ar: "متوفر",        en: "OK" },
    low:  { cls: "low",      ar: "قرب يخلص",     en: "Low" },
    exp:  { cls: "expiring", ar: "قرب ينتهي",    en: "Expiring" },
    dead: { cls: "expired",  ar: "منتهي — معزول", en: "Expired — quarantined" }
  };

  /* ---------------- People (global identity; one login, many orgs) ---------------- */
  D.people = [
    { id: "p-ahmed", ar: "د. أحمد سليم عبد الحميد", en: "Dr. Ahmed Selim Abdelhamid", phone: "0100 000 1001" },
    { id: "p-noha",  ar: "د. نهى الشربيني",          en: "Dr. Noha El-Sherbini",        phone: "0100 000 1002" },
    { id: "p-mona",  ar: "د. منى محمد الشريف",        en: "Dr. Mona Mohamed El-Sherif",  phone: "0100 000 1009" }
  ];

  /* ---------------- Organizations (businesses) ----------------
     type: clinic | medical_center (what the business is). kind: solo (one branch) | polyclinic (branches).
     A clinic with one doctor is a single-doctor clinic: its public page shows that doctor (D.isSoloDoctor).
     plan: clinic | poly (older plan ids, D.plans).
     clinicalVisibility: "org" = every doctor of the org sees the whole file (default);
     a membership may override with "own" (own patients only).
     myRole*: how the signed-in person (D.me) sits in this org (org switcher label). */
  D.orgs = [
    { id: "selim", kind: "solo", type: "clinic", ar: "عيادة د. أحمد سليم", en: "Dr. Ahmed Selim Clinic", ini: "أس",
      plan: "clinic", planAr: "باقة العيادة", planEn: "Clinic plan", myRoleAr: "مالك + طبيب", myRoleEn: "Owner + doctor",
      gov: { ar: "الدقهلية", en: "Dakahlia" }, invPrefix: "INV", clinicalVisibility: "org", followupDays: 14, discountApprovalAbove: 20 },
    { id: "nile", kind: "polyclinic", type: "medical_center", ar: "مجمع النيل الطبي", en: "Nile Medical Centre", ini: "ن",
      plan: "poly", planAr: "باقة المجمعات", planEn: "Polyclinic plan", myRoleAr: "طبيب في فرعين", myRoleEn: "Doctor in 2 branches",
      gov: { ar: "الدقهلية", en: "Dakahlia" }, invPrefix: "NMC", clinicalVisibility: "org", followupDays: 10, discountApprovalAbove: 10 },
    { id: "mona", kind: "solo", type: "clinic", ar: "عيادة د. منى الشريف للأطفال", en: "Dr. Mona El-Sherif Pediatric Clinic", ini: "مش",
      plan: "clinic", planAr: "تمرجي الأساسية", planEn: "Tamargi Basic", myRoleAr: "عرض: عيادة دكتورة واحدة", myRoleEn: "Demo: single-doctor clinic",
      gov: { ar: "الدقهلية", en: "Dakahlia" }, invPrefix: "MSC", clinicalVisibility: "org", followupDays: 7, discountApprovalAbove: 15 }
  ];

  /* ---------------- Plans: monthly EGP price + included seats; extra doctor / branch add-ons ----------------
     Rooms and chairs are never limited. org.plan points here. */
  D.plans = {
    solo:   { ar: "فردي", en: "Solo", price: 199, doctors: 1, branches: 1, staff: 3, addDoc: 99, addBranch: null, subAr: "دكتور واحد ومساعدة", subEn: "One doctor and an assistant" },
    clinic: { ar: "العيادة", en: "Clinic", price: 399, doctors: 3, branches: 1, staff: 8, addDoc: 99, addBranch: null, subAr: "٢–٣ أطباء في مكان واحد", subEn: "2–3 doctors in one place" },
    poly:   { ar: "المجمعات", en: "Polyclinic", price: 699, doctors: 8, branches: 2, staff: 25, addDoc: 79, addBranch: 249, subAr: "مراكز طبية وفروع", subEn: "Medical centres and branches" }
  };
  /* Launch plan shown in sign-up and subscription (EGP, VAT included). One plan, priced per doctor:
     base includes 1 doctor, +extraDoctor per extra doctor, up to maxDoctors. 4+ doctors or a medical
     center = free trial + the centers plan by contact (no online price). */
  D.trialLeft = 12;   /* days left in the sample organizations' free trial */
  D.launchPlan = {
    id: "basic", ar: "تمرجي الأساسية", en: "Tamargi Basic", vatIncluded: true, maxDoctors: 3,
    periods: {
      monthly:   { months: 1,  base: 299,  extraDoctor: 99,  ar: "شهري", en: "Monthly" },
      quarterly: { months: 3,  base: 850,  extraDoctor: 280, ar: "كل ٣ شهور", en: "Quarterly" },
      annual:    { months: 12, base: 2990, extraDoctor: 990, ar: "سنوي", en: "Annual" }
    },
    trialDays: 30,
    centers: { ar: "باقة المراكز", en: "Centers plan", contact: true }
  };
  /* total for a number of doctors and a period; null = over the limit (centers plan, contact) */
  D.planPrice = function (doctors, period) {
    var p = D.launchPlan.periods[period || "monthly"], n = Math.max(1, Math.round(+doctors || 1));
    if (!p || n > D.launchPlan.maxDoctors) return null;
    return p.base + (n - 1) * p.extraDoctor;
  };

  /* ---------------- Branches ---------------- */
  D.branches = [
    { id: "main", org: "selim", code: "SLM", ar: "المنصورة — الفرع الرئيسي", en: "Mansoura — main branch", shortAr: "الرئيسي", shortEn: "Main",
      city: { ar: "المنصورة", en: "Mansoura" }, addressAr: "المنصورة، شارع الجمهورية، برج النور، الدور ٣", addressEn: "Mansoura, El-Gomhoreya St., Al-Nour tower, 3rd floor",
      phone: "050 000 1100", hours: { from: 10, to: 21 }, closedDays: [6] },
    { id: "tor", org: "nile", code: "TOR", ar: "المنصورة - توريل", en: "Mansoura - Toreil", shortAr: "توريل", shortEn: "Toreil",
      city: { ar: "المنصورة", en: "Mansoura" }, addressAr: "توريل، شارع السلام، أمام الحديقة", addressEn: "Toreil, El-Salam St., facing the park",
      phone: "050 000 2200", hours: { from: 10, to: 23 }, closedDays: [6] },
    { id: "gam", org: "nile", code: "UNI", ar: "المنصورة - الجامعة", en: "Mansoura - University", shortAr: "الجامعة", shortEn: "University",
      city: { ar: "المنصورة", en: "Mansoura" }, addressAr: "شارع الجامعة، بجوار بوابة ٢", addressEn: "University St., next to gate 2",
      phone: "050 000 3300", hours: { from: 16, to: 23 }, closedDays: [6] },
    { id: "msh", org: "mona", code: "MSH", ar: "المنصورة - حي الجامعة", en: "Mansoura - University district", shortAr: "حي الجامعة", shortEn: "University district",
      city: { ar: "المنصورة", en: "Mansoura" }, addressAr: "حي الجامعة، شارع جيهان، عمارة ١٢، الدور الأول", addressEn: "University district, Gihan St., building 12, 1st floor",
      phone: "050 000 4400", hours: { from: 12, to: 21 }, closedDays: [3] }
  ];

  /* ---------------- Rooms: exactly one per doctor per branch (created with the doctor) ----------------
     Each room belongs to one doctor and is named after him; rooms are never shared. */
  function R(id, org, branch, doctor, ar, en, type) { return { id: id, org: org, branch: branch, doctor: doctor, ar: "أوضة " + ar, en: en + "'s room", type: type || "consult", bookable: true }; }
  D.rooms = [
    R("S1", "selim", "main", "s-ahmed", "د. أحمد سليم", "Dr. Ahmed Selim"),
    R("S2", "selim", "main", "s-noha", "د. نهى الشربيني", "Dr. Noha El-Sherbini"),
    R("T1", "nile", "tor", "n-ahmed", "د. أحمد سليم", "Dr. Ahmed Selim"),
    R("T2", "nile", "tor", "n-tarek", "د. طارق البرعي", "Dr. Tarek El-Boraey"),
    R("T3", "nile", "tor", "n-noha", "د. نهى الشربيني", "Dr. Noha El-Sherbini", "laser"),
    R("T4", "nile", "tor", "n-marwa", "د. مروة حجازي", "Dr. Marwa Hegazy"),
    R("T5", "nile", "tor", "n-karim", "د. كريم الدسوقي", "Dr. Karim El-Desouky"),
    R("T6", "nile", "tor", "n-hossam", "أ.د. حسام رشاد", "Prof. Hossam Rashad"),
    R("G1", "nile", "gam", "n-heba", "د. هبة النجار", "Dr. Heba El-Naggar"),
    R("G2", "nile", "gam", "n-ahmed", "د. أحمد سليم", "Dr. Ahmed Selim"),
    R("G3", "nile", "gam", "n-yasser", "د. ياسر الشافعي", "Dr. Yasser El-Shafei", "dental"),
    R("G4", "nile", "gam", "n-sara", "د. سارة الحناوي", "Dr. Sara El-Hennawy"),
    R("G5", "nile", "gam", "n-omar", "د. عمر زغلول", "Dr. Omar Zaghloul"),
    R("M1", "mona", "msh", "m-mona", "د. منى الشريف", "Dr. Mona El-Sherif")
  ];

  /* ---------------- Doctor profiles (per org; `person` links the same human) ----------------
     sp[0] is the primary specialty. visibility overrides org.clinicalVisibility.
     code = 2 Latin letters for queue tickets (unique in the org). title, gender, quals, bio, years,
     langs feed the doctor profile (single-doctor clinic page, doctors list). rooms {branch: roomId}
     is filled from D.rooms below. Fees come from D.prices / D.services, hours from D.shifts. */
  var AR_L = { ar: "العربية", en: "Arabic" }, EN_L = { ar: "الإنجليزية", en: "English" }, FR_L = { ar: "الفرنسية", en: "French" };
  var DR = { ar: "د.", en: "Dr." }, PROF = { ar: "أ.د.", en: "Prof." };
  function Q(ar, en) { return { ar: ar, en: en }; }
  D.doctors = [
    { id: "s-ahmed", org: "selim", person: "p-ahmed", ar: "د. أحمد سليم عبد الحميد", en: "Dr. Ahmed Selim Abdelhamid", shortAr: "د. أحمد سليم", shortEn: "Dr. Ahmed Selim", ini: "أس", code: "AS",
      sp: ["im"], packAr: "باقة الباطنة: قوالب SOAP وروشتات جاهزة", packEn: "Internal medicine pack: SOAP templates, Rx sets", phone: "0100 000 1001", licence: "00000-DEMO",
      title: DR, gender: "M", years: 16, langs: [AR_L, EN_L],
      quals: [Q("بكالوريوس الطب والجراحة - جامعة المنصورة", "MB BCh - Mansoura University"), Q("ماجستير الباطنة العامة - جامعة المنصورة", "MSc Internal Medicine - Mansoura University"), Q("دكتوراه الباطنة العامة - جامعة المنصورة", "MD Internal Medicine - Mansoura University")],
      bio: Q("استشاري باطنة بيتابع الضغط والسكر والكلى من ١٦ سنة. بيحب يشرح للمريض حالته وخطة العلاج بالراحة.", "Internal medicine consultant following blood pressure, diabetes and kidney patients for 16 years. He takes time to explain the condition and the plan.") },
    { id: "s-noha", org: "selim", person: "p-noha", ar: "د. نهى الشربيني", en: "Dr. Noha El-Sherbini", shortAr: "د. نهى الشربيني", shortEn: "Dr. Noha El-Sherbini", ini: "نش", code: "NS",
      sp: ["derma"], packAr: "باقة الجلدية", packEn: "Dermatology pack", phone: "0100 000 1002", licence: "00000-DEMO",
      title: DR, gender: "F", years: 11, langs: [AR_L, EN_L],
      quals: [Q("ماجستير الأمراض الجلدية والتناسلية - جامعة المنصورة", "MSc Dermatology & Venereology - Mansoura University"), Q("دبلومة الليزر التجميلي - جامعة القاهرة", "Diploma in Cosmetic Laser - Cairo University")],
      bio: Q("أخصائية جلدية وليزر، شغلها الأساسي حب الشباب والصدفية والإكزيما. بتتابع الحالات المزمنة بالصور ومؤشرات الشدة.", "Dermatology and laser specialist focused on acne, psoriasis and eczema. She follows chronic cases with photos and severity scores.") },

    { id: "n-ahmed", org: "nile", person: "p-ahmed", ar: "د. أحمد سليم عبد الحميد", en: "Dr. Ahmed Selim Abdelhamid", shortAr: "د. أحمد سليم", shortEn: "Dr. Ahmed Selim", ini: "أس", code: "AS",
      sp: ["im"], packAr: "باقة الباطنة: قوالب SOAP وروشتات جاهزة", packEn: "Internal medicine pack: SOAP templates, Rx sets", phone: "0100 000 1001", licence: "00000-DEMO",
      title: DR, gender: "M", years: 16, langs: [AR_L, EN_L],
      quals: [Q("ماجستير الباطنة العامة - جامعة المنصورة", "MSc Internal Medicine - Mansoura University"), Q("دكتوراه الباطنة العامة - جامعة المنصورة", "MD Internal Medicine - Mansoura University")],
      bio: Q("استشاري باطنة في فرعي توريل والجامعة. بيتابع مرضى الضغط والسكر والكلى المزمن.", "Internal medicine consultant in the Toreil and University branches, following hypertension, diabetes and chronic kidney patients.") },
    { id: "n-noha", org: "nile", person: "p-noha", ar: "د. نهى الشربيني", en: "Dr. Noha El-Sherbini", shortAr: "د. نهى الشربيني", shortEn: "Dr. Noha El-Sherbini", ini: "نش", code: "NS",
      sp: ["derma", "laser"], packAr: "باقة الجلدية + باقة الليزر (جلسات وصور قبل/بعد)", packEn: "Dermatology + laser packs (sessions, before/after photos)", phone: "0100 000 1002", licence: "00000-DEMO",
      title: DR, gender: "F", years: 11, langs: [AR_L, EN_L],
      quals: [Q("ماجستير الأمراض الجلدية والتناسلية - جامعة المنصورة", "MSc Dermatology & Venereology - Mansoura University"), Q("دبلومة الليزر التجميلي - جامعة القاهرة", "Diploma in Cosmetic Laser - Cairo University")],
      bio: Q("أخصائية جلدية وليزر. بتعمل جلسات إزالة الشعر وتتابع الصدفية بمؤشر PASI.", "Dermatology and laser specialist. She runs hair-removal sessions and follows psoriasis with PASI.") },
    { id: "n-marwa", org: "nile", ar: "د. مروة السيد حجازي", en: "Dr. Marwa El-Sayed Hegazy", shortAr: "د. مروة حجازي", shortEn: "Dr. Marwa Hegazy", ini: "مح", code: "MH",
      sp: ["peds"], packAr: "باقة الأطفال: منحنيات النمو وجرعات بالوزن", packEn: "Paediatrics pack: growth charts, weight-based doses", phone: "0100 000 1003", licence: "00000-DEMO",
      title: DR, gender: "F", years: 9, langs: [AR_L, EN_L],
      quals: [Q("ماجستير طب الأطفال - جامعة المنصورة", "MSc Paediatrics - Mansoura University"), Q("الزمالة المصرية في طب الأطفال", "Egyptian Fellowship in Paediatrics")],
      bio: Q("أخصائية أطفال، بتتابع النمو والتطعيمات من الولادة. هادية مع الأطفال وبتشرح للأهل كل خطوة.", "Paediatrician following growth and vaccines from birth. Calm with children and clear with parents.") },
    { id: "n-karim", org: "nile", ar: "د. كريم عبد الرؤوف الدسوقي", en: "Dr. Karim Abdelraouf El-Desouky", shortAr: "د. كريم الدسوقي", shortEn: "Dr. Karim El-Desouky", ini: "كد", code: "KD",
      sp: ["ent"], packAr: "باقة الأنف والأذن", packEn: "ENT pack", phone: "0100 000 1004", licence: "00000-DEMO",
      title: DR, gender: "M", years: 12, langs: [AR_L, EN_L],
      quals: [Q("ماجستير الأنف والأذن والحنجرة - جامعة طنطا", "MSc Otorhinolaryngology - Tanta University"), Q("دكتوراه الأنف والأذن والحنجرة - جامعة المنصورة", "MD Otorhinolaryngology - Mansoura University")],
      bio: Q("استشاري أنف وأذن، بيعمل منظار الأنف ورسم السمع في العيادة.", "ENT consultant doing nasal endoscopy and hearing tests in clinic.") },
    { id: "n-yasser", org: "nile", ar: "د. ياسر منصور الشافعي", en: "Dr. Yasser Mansour El-Shafei", shortAr: "د. ياسر الشافعي", shortEn: "Dr. Yasser El-Shafei", ini: "يش", code: "YS",
      sp: ["dent"], packAr: "باقة الأسنان: خريطة الأسنان وخطط العلاج", packEn: "Dental pack: tooth chart, treatment plans", phone: "0100 000 1005", licence: "00000-DEMO",
      visibility: "own", rentsShift: true,
      title: DR, gender: "M", years: 8, langs: [AR_L, EN_L],
      quals: [Q("بكالوريوس طب الفم والأسنان - جامعة القاهرة", "BDS - Cairo University"), Q("ماجستير علاج الجذور - جامعة المنصورة", "MSc Endodontics - Mansoura University")],
      bio: Q("طبيب أسنان، شغله الأساسي علاج الجذور والحشو التجميلي. بيقيس الضغط قبل أي بنج.", "Dentist focused on root canals and cosmetic fillings. He checks blood pressure before any anaesthetic.") },
    { id: "n-heba", org: "nile", ar: "د. هبة علي النجار", en: "Dr. Heba Ali El-Naggar", shortAr: "د. هبة النجار", shortEn: "Dr. Heba El-Naggar", ini: "هن", code: "HN",
      sp: ["gyn"], packAr: "باقة النسا: متابعة الحمل", packEn: "OB/GYN pack: pregnancy follow-up", phone: "0100 000 1006", licence: "00000-DEMO",
      title: DR, gender: "F", years: 14, langs: [AR_L, EN_L],
      quals: [Q("دكتوراه أمراض النساء والتوليد - جامعة المنصورة", "MD Obstetrics & Gynaecology - Mansoura University"), Q("عضو الجمعية المصرية لأمراض النساء والتوليد", "Member, Egyptian Society of Obstetrics & Gynaecology")],
      bio: Q("استشاري نسا وتوليد، بتتابع الحمل من أول زيارة لحد الولادة بالسونار في العيادة.", "Obstetrics consultant following pregnancies from booking to delivery, with in-clinic ultrasound.") },
    { id: "n-tarek", org: "nile", ar: "د. طارق فهمي البرعي", en: "Dr. Tarek Fahmy El-Boraey", shortAr: "د. طارق البرعي", shortEn: "Dr. Tarek El-Boraey", ini: "طب", code: "TB",
      sp: ["cardio"], packAr: "باقة القلب: رسم قلب، إيكو، حساب خطر الجلطات", packEn: "Cardiology pack: ECG, echo, risk scores", phone: "0100 000 1007", licence: "00000-DEMO",
      title: DR, gender: "M", years: 18, langs: [AR_L, EN_L],
      quals: [Q("دكتوراه أمراض القلب والأوعية الدموية - جامعة المنصورة", "MD Cardiology - Mansoura University"), Q("زمالة الجمعية الأوروبية لأمراض القلب", "Fellow, European Society of Cardiology")],
      bio: Q("استشاري قلب، بيتابع الضغط والرجفان الأذيني وعوامل خطر الجلطات. بيعمل رسم القلب والإيكو في نفس الزيارة.", "Cardiology consultant for hypertension, atrial fibrillation and vascular risk, with ECG and echo in the same visit.") },
    { id: "n-sara", org: "nile", ar: "د. سارة مجدي الحناوي", en: "Dr. Sara Magdy El-Hennawy", shortAr: "د. سارة الحناوي", shortEn: "Dr. Sara El-Hennawy", ini: "سح", code: "SH",
      sp: ["endo"], packAr: "باقة السكر والغدد: متابعة التراكمي والإنسولين", packEn: "Diabetes pack: HbA1c and insulin follow-up", phone: "0100 000 1008", licence: "00000-DEMO",
      title: DR, gender: "F", years: 10, langs: [AR_L, EN_L],
      quals: [Q("ماجستير الباطنة العامة - جامعة الزقازيق", "MSc Internal Medicine - Zagazig University"), Q("دبلومة السكر والغدد الصماء - جامعة عين شمس", "Diploma in Diabetes & Endocrinology - Ain Shams University")],
      bio: Q("أخصائية سكر وغدد، بتتابع السكر من النوع الأول والتاني وتظبط الإنسولين مع المريض خطوة بخطوة.", "Diabetes and endocrine specialist for type 1 and type 2 diabetes, adjusting insulin step by step with the patient.") },
    { id: "n-omar", org: "nile", ar: "د. عمر عصام زغلول", en: "Dr. Omar Essam Zaghloul", shortAr: "د. عمر زغلول", shortEn: "Dr. Omar Zaghloul", ini: "عز", code: "OZ",
      sp: ["ophtha"], packAr: "باقة الرمد: حدة الإبصار وضغط العين", packEn: "Ophthalmology pack: visual acuity and eye pressure", phone: "0100 000 1010", licence: "00000-DEMO",
      title: DR, gender: "M", years: 7, langs: [AR_L, EN_L, FR_L],
      quals: [Q("ماجستير طب وجراحة العيون - جامعة المنصورة", "MSc Ophthalmology - Mansoura University"), Q("الزمالة المصرية في طب العيون", "Egyptian Fellowship in Ophthalmology")],
      bio: Q("أخصائي رمد، بيتابع الجلوكوما واعتلال الشبكية السكري ويقيس ضغط العين كل زيارة.", "Ophthalmologist following glaucoma and diabetic retinopathy, measuring eye pressure at every visit.") },
    { id: "n-hossam", org: "nile", ar: "أ.د. حسام الدين رشاد", en: "Prof. Hossam El-Din Rashad", shortAr: "أ.د. حسام رشاد", shortEn: "Prof. Hossam Rashad", ini: "حر", code: "HR",
      sp: ["ortho"], packAr: "باقة العظام: الألم ومدى الحركة والحقن", packEn: "Orthopaedics pack: pain, range of motion, injections", phone: "0100 000 2001", licence: "00000-DEMO",
      title: PROF, gender: "M", years: 27, langs: [AR_L, EN_L],
      quals: [Q("أستاذ جراحة العظام - كلية الطب جامعة المنصورة", "Professor of Orthopaedic Surgery - Mansoura Faculty of Medicine"), Q("دكتوراه جراحة العظام والمفاصل - جامعة المنصورة", "MD Orthopaedics - Mansoura University")],
      bio: Q("أستاذ عظام ومؤسس المجمع. بيتابع خشونة المفاصل وإصابات الملاعب بقياس الألم ومدى الحركة.", "Orthopaedics professor and founder of the centre. He follows arthritis and sports injuries with pain and range-of-motion scores.") },

    { id: "m-mona", org: "mona", person: "p-mona", ar: "د. منى محمد الشريف", en: "Dr. Mona Mohamed El-Sherif", shortAr: "د. منى الشريف", shortEn: "Dr. Mona El-Sherif", ini: "مش", code: "MS",
      sp: ["peds"], packAr: "باقة الأطفال: منحنيات النمو وجرعات بالوزن", packEn: "Paediatrics pack: growth charts, weight-based doses", phone: "0100 000 1009", licence: "00000-DEMO",
      title: DR, gender: "F", years: 15, langs: [AR_L, EN_L],
      quals: [Q("ماجستير طب الأطفال - جامعة المنصورة", "MSc Paediatrics - Mansoura University"), Q("دكتوراه طب الأطفال وحديثي الولادة - جامعة المنصورة", "MD Paediatrics & Neonatology - Mansoura University"), Q("دبلومة تغذية الأطفال - جامعة عين شمس", "Diploma in Paediatric Nutrition - Ain Shams University")],
      bio: Q("استشاري أطفال وحديثي الولادة، عيادتها في حي الجامعة من ١٥ سنة. بتتابع النمو والتطعيمات والتغذية لحد سن المراهقة.", "Paediatrics and neonatology consultant in the University district for 15 years, following growth, vaccines and nutrition up to the teenage years.") }
  ];
  D.doctors.forEach(function (d) { d.rooms = {}; });
  D.rooms.forEach(function (r) { var d = null; for (var i = 0; i < D.doctors.length; i++) if (D.doctors[i].id === r.doctor) d = D.doctors[i]; if (d) d.rooms[r.branch] = r.id; });

  /* ---------------- Shifts: doctor x branch x days x time (room = that doctor's room) ----------------
     Built-in conflict (for the doctors screen): Thu n-ahmed in Toreil 18-20 and University 17-22
     (one doctor in two branches at the same time). Rooms never clash: each doctor has his own. */
  function SH(id, org, branch, doctor, sp, days, from, to) {
    var room = null; for (var i = 0; i < D.rooms.length; i++) if (D.rooms[i].doctor === doctor && D.rooms[i].branch === branch) room = D.rooms[i].id;
    return { id: id, org: org, branch: branch, room: room, doctor: doctor, sp: sp, days: days, from: from, to: to };
  }
  D.shifts = [
    SH("sh1",  "selim", "main", "s-ahmed", "im",    [0, 1, 2, 3, 4, 5], 10, 15),
    SH("sh2",  "selim", "main", "s-noha",  "derma", [0, 4], 15, 19),

    SH("sh10", "nile", "tor", "n-ahmed",  "im",     [0, 2, 4], 17, 23),
    SH("sh11", "nile", "tor", "n-ahmed",  "im",     [5], 18, 20),
    SH("sh12", "nile", "tor", "n-noha",   "derma",  [0, 1, 2, 3, 4, 5], 10, 14),
    SH("sh13", "nile", "tor", "n-marwa",  "peds",   [0, 1, 3, 4], 14.5, 18),
    SH("sh14", "nile", "tor", "n-karim",  "ent",    [0, 2], 19, 23),
    SH("sh15", "nile", "tor", "n-karim",  "ent",    [4], 17.5, 23),
    SH("sh16", "nile", "tor", "n-noha",   "laser",  [2, 5], 15, 19),
    SH("sh17", "nile", "gam", "n-heba",   "gyn",    [0, 2, 4], 16, 20),
    SH("sh18", "nile", "gam", "n-ahmed",  "im",     [1, 3, 5], 17, 22),
    SH("sh19", "nile", "gam", "n-yasser", "dent",   [0, 1, 2, 3, 4, 5], 16, 23),
    SH("sh20", "nile", "tor", "n-tarek",  "cardio", [0, 2, 4], 16, 21),
    SH("sh21", "nile", "tor", "n-hossam", "ortho",  [0, 3], 17, 22),
    SH("sh22", "nile", "gam", "n-sara",   "endo",   [0, 1, 3], 16, 21),
    SH("sh23", "nile", "gam", "n-omar",   "ophtha", [0, 2, 4], 17, 22),

    SH("sh30", "mona", "msh", "m-mona",   "peds",   [0, 1, 2, 4, 5, 6], 13, 20)
  ];

  /* ---------------- Staff = memberships (person x org) with role grants per branch ----------------
     grants: [{ role, branches: "all" | [branchIds] }]. Owner is always "all".
     status: active | invited | inactive (default active). lastActive: { ar, en } display text.
     Doctor memberships without ar/en take their name from the linked doctor profile (D.memberName). */
  D.staff = [
    { id: "m-s-ahmed", org: "selim", person: "p-ahmed", doctor: "s-ahmed", ar: "د. أحمد سليم عبد الحميد", en: "Dr. Ahmed Selim Abdelhamid", ini: "أس", phone: "0100 000 1001",
      grants: [{ role: "owner", branches: "all" }, { role: "doctor", branches: "all" }], discountCap: 100, lastActive: { ar: "دلوقتي", en: "Now" } },
    { id: "m-s-noha", org: "selim", person: "p-noha", doctor: "s-noha", ar: "د. نهى الشربيني", en: "Dr. Noha El-Sherbini", ini: "نش", phone: "0100 000 1002",
      grants: [{ role: "doctor", branches: ["main"] }], discountCap: 30, lastActive: { ar: "النهارده ١:٤٠ م", en: "Today 1:40 pm" } },
    { id: "m-s-sara", org: "selim", ar: "سارة رمضان علي", en: "Sara Ramadan Ali", ini: "سر", phone: "0100 000 1101",
      grants: [{ role: "reception", branches: ["main"] }, { role: "cashier", branches: ["main"] }], discountCap: 20, lastActive: { ar: "دلوقتي · كمبيوتر الاستقبال", en: "Now · reception PC" } },
    { id: "m-s-menna", org: "selim", ar: "منة خالد إبراهيم", en: "Menna Khaled Ibrahim", ini: "مخ", phone: "0100 000 1102",
      grants: [{ role: "reception", branches: ["main"] }], discountCap: 20, lastActive: { ar: "النهارده ٢:٠٥ م", en: "Today 2:05 pm" } },
    { id: "m-s-samar", org: "selim", ar: "سمر عبد الله مصطفى", en: "Samar Abdallah Mostafa", ini: "سع", phone: "0100 000 1103", status: "invited",
      grants: [{ role: "nurse", branches: ["main"] }], discountCap: 0, lastActive: { ar: "الدعوة اتبعتت ١٣ نوفمبر · تنتهي بعد ٦ أيام", en: "Invite sent 13 Nov · expires in 6 days" } },
    { id: "m-s-hala", org: "selim", ar: "هالة محمود سعد", en: "Hala Mahmoud Saad", ini: "هم", phone: "0100 000 1104", status: "inactive",
      grants: [{ role: "reception", branches: ["main"] }], discountCap: null, lastActive: { ar: "اتوقفت ١ أكتوبر · تاريخها محفوظ", en: "Stopped 1 Oct · history kept" } },

    { id: "m-n-hossam", org: "nile", doctor: "n-hossam", ar: "أ.د. حسام الدين رشاد", en: "Prof. Hossam El-Din Rashad", ini: "حر", phone: "0100 000 2001",
      grants: [{ role: "owner", branches: "all" }, { role: "doctor", branches: ["tor"] }], discountCap: 100 },
    { id: "m-n-walid", org: "nile", ar: "وليد سمير عبد الفتاح", en: "Walid Samir Abdelfattah", ini: "وس", phone: "0100 000 2002",
      grants: [{ role: "manager", branches: ["tor"] }], discountCap: 25 },
    { id: "m-n-doaa", org: "nile", ar: "دعاء حمدي البيلي", en: "Doaa Hamdy El-Beily", ini: "دب", phone: "0100 000 2003",
      grants: [{ role: "reception", branches: ["tor"] }], discountCap: 10 },
    { id: "m-n-mahmoud", org: "nile", ar: "محمود عاطف سلامة", en: "Mahmoud Atef Salama", ini: "مس", phone: "0100 000 2004",
      grants: [{ role: "cashier", branches: ["tor"] }], discountCap: 10 },
    { id: "m-n-esraa", org: "nile", ar: "إسراء فتحي زيدان", en: "Esraa Fathy Zidan", ini: "إز", phone: "0100 000 2005",
      grants: [{ role: "reception", branches: ["gam"] }, { role: "cashier", branches: ["gam"] }], discountCap: 10 },
    { id: "m-n-amal", org: "nile", ar: "أمل عبد المنعم شحاتة", en: "Amal Abdelmoneim Shehata", ini: "أش", phone: "0100 000 2006",
      grants: [{ role: "nurse", branches: ["tor"] }] },
    { id: "m-n-ahmed",  org: "nile", person: "p-ahmed", doctor: "n-ahmed",  grants: [{ role: "doctor", branches: ["tor", "gam"] }], discountCap: 0 },
    { id: "m-n-noha",   org: "nile", person: "p-noha",  doctor: "n-noha",   grants: [{ role: "doctor", branches: ["tor"] }], discountCap: 0 },
    { id: "m-n-marwa",  org: "nile", doctor: "n-marwa",  grants: [{ role: "doctor", branches: ["tor"] }], discountCap: 0 },
    { id: "m-n-karim",  org: "nile", doctor: "n-karim",  grants: [{ role: "doctor", branches: ["tor"] }], discountCap: 0 },
    { id: "m-n-yasser", org: "nile", doctor: "n-yasser", grants: [{ role: "doctor", branches: ["gam"] }], discountCap: 0 },
    { id: "m-n-heba",   org: "nile", doctor: "n-heba",   grants: [{ role: "doctor", branches: ["gam"] }], discountCap: 0 },
    { id: "m-n-tarek",  org: "nile", doctor: "n-tarek",  grants: [{ role: "doctor", branches: ["tor"] }], discountCap: 0, lastActive: { ar: "النهارده ٤:٠٥ م", en: "Today 4:05 pm" } },
    { id: "m-n-sara",   org: "nile", doctor: "n-sara",   grants: [{ role: "doctor", branches: ["gam"] }], discountCap: 0, lastActive: { ar: "دلوقتي", en: "Now" } },
    { id: "m-n-omar",   org: "nile", doctor: "n-omar",   grants: [{ role: "doctor", branches: ["gam"] }], discountCap: 0, lastActive: { ar: "النهارده ٥:١٠ م", en: "Today 5:10 pm" } },
    { id: "m-n-shahd",  org: "nile", ar: "شهد عادل الصياد", en: "Shahd Adel El-Sayyad", ini: "شص", phone: "0100 000 2007",
      grants: [{ role: "nurse", branches: ["gam"] }], discountCap: 0, lastActive: { ar: "دلوقتي · محطة التمريض", en: "Now · nurse station" } },

    { id: "m-m-mona",  org: "mona", person: "p-mona", doctor: "m-mona", ar: "د. منى محمد الشريف", en: "Dr. Mona Mohamed El-Sherif", ini: "مش", phone: "0100 000 1009",
      grants: [{ role: "owner", branches: "all" }, { role: "doctor", branches: "all" }], discountCap: 100, lastActive: { ar: "دلوقتي", en: "Now" } },
    { id: "m-m-rania", org: "mona", ar: "رانيا سعيد عبد الهادي", en: "Rania Saeed Abdelhady", ini: "رع", phone: "0100 000 4401",
      grants: [{ role: "reception", branches: ["msh"] }, { role: "cashier", branches: ["msh"] }, { role: "nurse", branches: ["msh"] }], discountCap: 15,
      lastActive: { ar: "دلوقتي · كمبيوتر الاستقبال", en: "Now · reception PC" } }
  ];

  /* ---------------- Patients (one file per org; regBranch = where registered) ----------------
     debt / deposit are org-wide balances in EGP. followupUntil = free follow-up window end.
     dob is stored; `age` (whole years) is derived from it (D.ageOf gives months/days + an Egyptian label).
     Children: birth {weight kg, gaWeeks, gaDays}, parents {fatherHeight, motherHeight} cm, guardian.
     Pregnancy: pregnancy {lmp, cycle, crl? {mm, date}, gravida, para, prePregWeight, height, twins}. */
  function yearsOn(dob, on) {
    var a = dob.split("-"), b = on.split("-"), y = +b[0] - +a[0];
    if (+b[1] < +a[1] || (+b[1] === +a[1] && +b[2] < +a[2])) y--;
    return y;
  }
  function P(id, org, fileNo, ar, en, sex, dob, phone, regBranch, extra) {
    var p = { id: id, org: org, fileNo: fileNo, ar: ar, en: en, sex: sex, dob: dob, age: yearsOn(dob, D.today), phone: phone, regBranch: regBranch, allergies: [], chronic: [], debt: 0, deposit: 0 };
    if (extra) for (var k in extra) p[k] = extra[k];
    return p;
  }
  var PEN = { ar: "بنسلين", en: "Penicillin" }, DM = { ar: "سكر", en: "Diabetes" }, HTN = { ar: "ضغط", en: "Hypertension" };
  var CKD = { ar: "قصور كلى مزمن", en: "Chronic kidney disease" }, AF = { ar: "رجفان أذيني", en: "Atrial fibrillation" }, DM1 = { ar: "سكر نوع أول", en: "Type 1 diabetes" };
  var ASTHMA = { ar: "ربو شعبي", en: "Asthma" }, PSO = { ar: "صدفية", en: "Psoriasis" }, GLAU = { ar: "جلوكوما", en: "Glaucoma" }, LIPID = { ar: "دهون عالية", en: "High cholesterol" };
  var NSAID = { ar: "مسكنات (NSAID)", en: "NSAIDs" }, SULFA = { ar: "سلفا", en: "Sulfa" }, EGG = { ar: "بيض", en: "Egg" };
  function G(ar, en) { return { ar: ar, en: en }; }
  function KID(bw, gw, gd, fh, mh, gAr, gEn, more) {
    var o = { child: true, birth: { weight: bw, gaWeeks: gw, gaDays: gd }, parents: { fatherHeight: fh, motherHeight: mh } };
    if (gAr) o.guardian = G(gAr, gEn);
    if (more) for (var k in more) o[k] = more[k];
    return o;
  }
  D.patients = [
    /* selim — names match the solo-clinic screens (patient-search etc.); phones are fake */
    P("s-p1",  "selim", "0871", "محمد عبد الله إبراهيم العشري", "Mohamed Abdallah Ibrahim El-Ashry", "M", "1974-03-12", "0100 000 0101", "main", { deposit: 200, chronic: [DM], bloodGroup: "A+" }),
    P("s-p2",  "selim", "1310", "محمد عبدالله فوزي الجندي", "Mohamed Abdallah Fawzy El-Gendy", "M", "1997-07-30", "0100 000 0102", "main", { followupUntil: "2026-11-25" }),
    P("s-p3",  "selim", "1043", "منى عبد الرحمن السيد الشناوي", "Mona Abdelrahman El-Sayed El-Shennawy", "F", "1992-02-08", "0100 000 0103", "main", { allergies: [PEN], debt: 40, followupUntil: "2026-11-19", bloodGroup: "O+" }),
    P("s-p4",  "selim", "0655", "هبة محمود عبد الله سرور", "Heba Mahmoud Abdallah Sorour", "F", "1985-09-21", "0100 000 0104", "main"),
    P("s-p5",  "selim", "2214", "ريم أحمد عبد الفتاح زكي", "Reem Ahmed Abdelfattah Zaki", "F", "2021-04-17", "0100 000 0105", "main", KID(3.1, 39, 2, 176, 162, "أحمد عبد الفتاح (الأب)", "Ahmed Abdelfattah (father)")),
    P("s-p6",  "selim", "0412", "عبد الله فتحي القط", "Abdallah Fathy El-Qott", "M", "1963-01-05", "0100 000 0106", "main", { debt: 150, chronic: [HTN, DM], bloodGroup: "B+" }),
    P("s-p7",  "selim", "1502", "أسماء عبد العاطي المرسي", "Asmaa Abdelaty El-Morsy", "F", "1999-06-14", "0100 000 0107", "main"),
    P("s-p8",  "selim", "1188", "إسراء محمد الشربيني", "Esraa Mohamed El-Sherbiny", "F", "1995-03-03", "0100 000 0108", "main"),
    P("s-p9",  "selim", "1620", "كريم محمود عبد العزيز", "Karim Mahmoud Abdelaziz", "M", "1988-10-29", "0100 000 0109", "main", { debt: 150 }),
    P("s-p10", "selim", "1621", "سامية فؤاد البدراوي", "Samia Fouad El-Badrawy", "F", "1980-05-11", "0100 000 0110", "main", { allergies: [PEN] }),
    P("s-p11", "selim", "1655", "دعاء سمير عبد الستار", "Doaa Samir Abdelsattar", "F", "1993-08-02", "0100 000 0111", "main", { debt: 75 }),
    P("s-p12", "selim", "1660", "فتحي عبد الحميد الشرقاوي", "Fathy Abdelhamid El-Sharkawy", "M", "1956-02-19", "0100 000 0112", "main", { chronic: [HTN], allergies: [NSAID] }),
    P("s-p13", "selim", "1671", "ندى خالد أبو زيد", "Nada Khaled Abou Zeid", "F", "2002-12-24", "0100 000 0113", "main"),
    P("s-p14", "selim", "1684", "أشرف رمضان بدوي", "Ashraf Ramadan Badawy", "M", "1981-04-07", "0100 000 0114", "main"),
    P("s-p15", "selim", "1690", "سعاد إبراهيم محمد عبد الله السيد الدسوقي", "Soad Ibrahim Mohamed Abdallah El-Sayed El-Desouky", "F", "1968-09-15", "0100 000 0115", "main", { bloodGroup: "AB+" }),

    /* nile — one file per patient across Toreil + University */
    P("n-p1",  "nile", "3101", "ياسمين حسن عبد الواحد", "Yasmin Hassan Abdelwahed", "F", "1997-01-26", "0100 000 0201", "tor"),
    P("n-p2",  "nile", "3102", "عمر خالد الدمرداش", "Omar Khaled El-Demerdash", "M", "2019-03-08", "0100 000 0202", "tor", KID(3.4, 40, 0, 180, 160, "خالد الدمرداش (الأب)", "Khaled El-Demerdash (father)")),
    P("n-p3",  "nile", "3103", "نادية سعيد البنا", "Nadia Saeed El-Banna", "F", "1968-06-30", "0100 000 0203", "tor", { chronic: [HTN] }),
    P("n-p4",  "nile", "3104", "مصطفى إبراهيم شلبي", "Moustafa Ibrahim Shalaby", "M", "1982-07-09", "0100 000 0204", "tor", { debt: 100 }),
    P("n-p5",  "nile", "3105", "ملك محمد عبد الغني", "Malak Mohamed Abdelghani", "F", "2022-05-23", "0100 000 0205", "tor", KID(2.9, 38, 4, 172, 158, "محمد عبد الغني (الأب)", "Mohamed Abdelghani (father)")),
    P("n-p6",  "nile", "3106", "رضا عبد الحليم فرج", "Reda Abdelhalim Farag", "M", "1990-11-02", "0100 000 0206", "tor"),
    P("n-p7",  "nile", "3107", "دينا أشرف الجمّال", "Dina Ashraf El-Gammal", "F", "1994-04-18", "0100 000 0207", "tor", { deposit: 1600, note: { ar: "باقة ليزر ٦ جلسات — فاضل ٢", en: "Laser package 6 sessions — 2 left" } }),
    P("n-p8",  "nile", "3108", "شيماء طارق منصور", "Shaimaa Tarek Mansour", "F", "1999-08-27", "0100 000 0208", "gam", { pregnant: true, bloodGroup: "O-",
      pregnancy: { lmp: "2026-05-02", cycle: 28, crl: { mm: 56, date: "2026-07-25" }, gravida: 2, para: 1, prePregWeight: 62, height: 160, twins: false },
      note: { ar: "متابعة حمل — الأسبوع ٢٨", en: "Pregnancy follow-up — week 28" } }),
    P("n-p9",  "nile", "3109", "هالة فاروق النحاس", "Hala Farouk El-Nahhas", "F", "1987-02-13", "0100 000 0209", "gam"),
    P("n-p10", "nile", "3110", "طارق سمير عوض", "Tarek Samir Awad", "M", "1975-09-01", "0100 000 0210", "gam", { chronic: [DM], bloodGroup: "A-" }),
    P("n-p11", "nile", "3111", "نور الهدى رمضان", "Nour El-Hoda Ramadan", "F", "2003-05-05", "0100 000 0211", "tor"),
    P("n-p12", "nile", "3112", "إبراهيم عادل قنديل", "Ibrahim Adel Kandil", "M", "1964-03-28", "0100 000 0212", "gam", { allergies: [PEN], chronic: [HTN, DM], bloodGroup: "B+" }),
    P("n-p13", "nile", "3113", "زياد وائل حمدي", "Ziad Wael Hamdy", "M", "2007-07-16", "0100 000 0213", "gam"),
    P("n-p14", "nile", "3114", "سلمى أيمن رزق", "Salma Ayman Rizk", "F", "2016-01-10", "0100 000 0214", "tor", KID(3.2, 39, 0, 175, 165, "أيمن رزق (الأب)", "Ayman Rizk (father)")),
    P("n-p15", "nile", "3115", "فاطمة السيد غنيم", "Fatma El-Sayed Ghoneim", "F", "1979-10-04", "0100 000 0215", "tor"),
    P("n-p16", "nile", "3116", "محمود جمال الصاوي", "Mahmoud Gamal El-Sawy", "M", "1993-02-22", "0100 000 0216", "gam"),
    P("n-p17", "nile", "3117", "آدم محمود سلامة", "Adam Mahmoud Salama", "M", "2023-06-01", "0100 000 0217", "tor", KID(3.3, 39, 5, 178, 160, "محمود سلامة (الأب)", "Mahmoud Salama (father)")),
    P("n-p18", "nile", "3118", "عادل منير الشامي", "Adel Mounir El-Shamy", "M", "1971-03-19", "0100 000 0218", "tor"),
    P("n-p19", "nile", "3119", "رحاب صلاح عيد", "Rehab Salah Eid", "F", "1996-06-06", "0100 000 0219", "gam", { pregnant: true, bloodGroup: "A+",
      pregnancy: { lmp: "2026-03-21", cycle: 28, crl: { mm: 58, date: "2026-06-13" }, gravida: 1, para: 0, prePregWeight: 66, height: 163, twins: false },
      note: { ar: "حمل الأسبوع ٣٤ — الضغط بيعلى، قياس كل أسبوع", en: "Week 34 — BP rising, weekly checks" } }),
    P("n-p20", "nile", "3120", "مي عبد الفتاح خليل", "Mai Abdelfattah Khalil", "F", "2000-03-17", "0100 000 0220", "gam"),
    P("n-p21", "nile", "3121", "عبد الرحمن محمد عبد العزيز السيد إبراهيم الشرقاوي", "Abdelrahman Mohamed Abdelaziz El-Sayed Ibrahim El-Sharkawy", "M", "1982-01-30", "0100 000 0221", "tor"),
    P("n-p22", "nile", "3122", "نورهان سامح عبد الجواد", "Nourhan Sameh Abdelgawad", "F", "2000-10-11", "0100 000 0222", "gam", { pregnant: true,
      pregnancy: { lmp: "2026-09-12", cycle: 30, crl: { mm: 24, date: "2026-11-14" }, gravida: 1, para: 0, prePregWeight: 57.5, height: 158, twins: false } }),
    P("n-p23", "nile", "3123", "سعد عبد المقصود محمد الفيومي", "Saad Abdelmaksoud Mohamed El-Fayoumi", "M", "1948-03-05", "0100 000 0223", "tor",
      { chronic: [HTN, DM, CKD, AF], allergies: [SULFA], debt: 200, bloodGroup: "O+", note: { ar: "بييجي مع ابنه، سمعه ضعيف شوية", en: "Comes with his son, slightly hard of hearing" } }),
    P("n-p24", "nile", "3124", "فتحية حسن عبد الغفار", "Fathia Hassan Abdelghaffar", "F", "1955-04-22", "0100 000 0224", "tor", { chronic: [AF, HTN], debt: 350 }),
    P("n-p25", "nile", "3125", "وائل محمد الصباغ", "Wael Mohamed El-Sabbagh", "M", "1985-07-08", "0100 000 0225", "tor", { chronic: [PSO] }),
    P("n-p26", "nile", "3126", "سميرة عبد الحكيم الدالي", "Samira Abdelhakim El-Daly", "F", "1960-11-30", "0100 000 0226", "gam", { chronic: [GLAU, DM] }),
    P("n-p27", "nile", "3127", "عزت فاروق البسيوني", "Ezzat Farouk El-Bassiouny", "M", "1967-05-14", "0100 000 0227", "tor", { debt: 400 }),
    P("n-p28", "nile", "3128", "حسن علي أبو العلا", "Hassan Ali Abou El-Ela", "M", "1978-08-25", "0100 000 0228", "tor"),
    P("n-p29", "nile", "3129", "مجدي رأفت سليمان", "Magdy Raafat Soliman", "M", "1970-02-03", "0100 000 0229", "tor", { chronic: [HTN, LIPID] }),
    P("n-p30", "nile", "3130", "أمل حمدي الشناوي", "Amal Hamdy El-Shennawy", "F", "1988-12-12", "0100 000 0230", "gam", { debt: 250 }),
    P("n-p31", "nile", "3131", "جمال عبد الناصر الغندور", "Gamal Abdelnasser El-Ghandour", "M", "1966-06-19", "0100 000 0231", "gam", { chronic: [DM] }),
    P("n-p32", "nile", "3132", "ملك أحمد زين الدين", "Malak Ahmed Zein El-Din", "F", "2004-09-09", "0100 000 0232", "tor"),
    P("n-p33", "nile", "3133", "رشا محمود عطية", "Rasha Mahmoud Attia", "F", "1977-03-26", "0100 000 0233", "tor"),
    P("n-p34", "nile", "3134", "يوسف هشام البنداري", "Youssef Hesham El-Bendary", "M", "2009-04-04", "0100 000 0234", "gam",
      { chronic: [DM1], guardian: G("هشام البنداري (الأب)", "Hesham El-Bendary (father)") }),
    P("n-p35", "nile", "3135", "تيام شريف عبد الهادي", "Tayam Sherif Abdelhady", "M", "2024-11-02", "0100 000 0235", "tor", KID(3.0, 38, 6, 177, 163, "شريف عبد الهادي (الأب)", "Sherif Abdelhady (father)")),
    P("n-p36", "nile", "3136", "هند مصطفى الجارحي", "Hend Moustafa El-Garhy", "F", "1991-01-19", "0100 000 0236", "tor"),
    P("n-p37", "nile", "3137", "منة الله أحمد حسن الطوخي", "Menatallah Ahmed Hassan El-Toukhy", "F", "2000-03-18", "0100 000 0237", "gam", { pregnant: true, bloodGroup: "B+",
      pregnancy: { lmp: "2026-07-11", cycle: 28, crl: { mm: 45, date: "2026-09-26" }, gravida: 1, para: 0, prePregWeight: 62.5, height: 158, twins: false },
      note: { ar: "حمل أول — الأسبوع ١٨، سونار الأنومالي الشهر الجاي", en: "First pregnancy — week 18, anomaly scan next month" } }),

    /* mona — single-doctor paediatric clinic: babies, children, teenagers (guardian = who brings the child) */
    P("m-p1",  "mona", "0201", "يوسف أحمد عبد الرحمن البيومي", "Youssef Ahmed Abdelrahman El-Bayoumi", "M", "2026-10-24", "0100 000 0301", "msh",
      KID(3.4, 39, 3, 178, 160, "أحمد البيومي (الأب)", "Ahmed El-Bayoumi (father)", { note: G("مولود جديد - رضاعة طبيعية", "Newborn - breastfed") })),
    P("m-p2",  "mona", "0188", "جنى محمود السيد عبد الحميد", "Gana Mahmoud El-Sayed Abdelhamid", "F", "2026-07-14", "0100 000 0302", "msh",
      KID(3.2, 39, 6, 174, 158, "نهال فتحي (الأم)", "Nehal Fathy (mother)")),
    P("m-p3",  "mona", "0142", "آدم كريم مصطفى الشناوي", "Adam Karim Moustafa El-Shennawy", "M", "2025-05-14", "0100 000 0303", "msh",
      KID(3.5, 40, 1, 182, 165, "كريم الشناوي (الأب)", "Karim El-Shennawy (father)", { allergies: [EGG] })),
    P("m-p4",  "mona", "0176", "ليلى عمرو فتحي الجمال", "Laila Amr Fathy El-Gammal", "F", "2026-05-02", "0100 000 0304", "msh",
      KID(1.65, 32, 3, 175, 161, "عمرو الجمال (الأب)", "Amr El-Gammal (father)", { note: G("مبتسرة ٣٢ أسبوع - النمو بالسن المصحح", "Born at 32 weeks - plot growth by corrected age") })),
    P("m-p5",  "mona", "0098", "مالك وليد حسن الدسوقي", "Malek Walid Hassan El-Desouky", "M", "2019-09-10", "0100 000 0305", "msh",
      KID(3.6, 40, 0, 176, 164, "وليد الدسوقي (الأب)", "Walid El-Desouky (father)")),
    P("m-p6",  "mona", "0034", "ريم طارق عبد الله الصياد", "Reem Tarek Abdallah El-Sayyad", "F", "2012-06-20", "0100 000 0306", "msh",
      KID(3.1, 39, 0, 170, 160, "منال الصياد (الأم)", "Manal El-Sayyad (mother)")),
    P("m-p7",  "mona", "0151", "حمزة إسلام عبد اللطيف", "Hamza Islam Abdellatif", "M", "2024-08-05", "0100 000 0307", "msh",
      KID(3.0, 38, 2, 173, 159, "إسلام عبد اللطيف (الأب)", "Islam Abdellatif (father)", { debt: 100 })),
    P("m-p8",  "mona", "0181", "سيلا أحمد فوزي", "Sila Ahmed Fawzy", "F", "2026-02-11", "0100 000 0308", "msh",
      KID(3.3, 39, 4, 179, 166, "شيماء عادل منصور (الأم)", "Shaimaa Adel Mansour (mother)")),
    P("m-p9",  "mona", "0129", "علي مصطفى البحيري", "Ali Moustafa El-Beheiry", "M", "2022-10-03", "0100 000 0309", "msh",
      KID(3.4, 39, 1, 180, 162, "مصطفى البحيري (الأب)", "Moustafa El-Beheiry (father)", { chronic: [ASTHMA] })),
    P("m-p10", "mona", "0203", "فريدة محمد عبد السلام", "Farida Mohamed Abdelsalam", "F", "2025-12-01", "0100 000 0310", "msh",
      KID(3.0, 38, 0, 176, 157, "محمد عبد السلام (الأب)", "Mohamed Abdelsalam (father)")),
    P("m-p11", "mona", "0112", "عمر خالد الشافعي", "Omar Khaled El-Shafei", "M", "2021-07-19", "0100 000 0311", "msh",
      KID(3.2, 39, 5, 174, 163, "خالد الشافعي (الأب)", "Khaled El-Shafei (father)")),
    P("m-p12", "mona", "0166", "عائشة هاني رزق", "Aisha Hany Rizk", "F", "2025-01-20", "0100 000 0312", "msh",
      KID(2.4, 36, 2, 177, 160, "هاني رزق (الأب)", "Hany Rizk (father)", { note: G("توأم مع فاطمة", "Twin of Fatma") })),
    P("m-p13", "mona", "0167", "فاطمة هاني رزق", "Fatma Hany Rizk", "F", "2025-01-20", "0100 000 0312", "msh",
      KID(2.2, 36, 2, 177, 160, "هاني رزق (الأب)", "Hany Rizk (father)", { note: G("توأم مع عائشة", "Twin of Aisha") })),
    P("m-p14", "mona", "0071", "عبد الله محمد عبد الرحمن السيد أحمد المنشاوي", "Abdallah Mohamed Abdelrahman El-Sayed Ahmed El-Menshawy", "M", "2016-04-08", "0100 000 0314", "msh",
      KID(3.5, 40, 0, 181, 163, "محمد المنشاوي (الأب)", "Mohamed El-Menshawy (father)", { allergies: [PEN] }))
  ];

  /* ---------------- Services (org catalogue) + price overrides ----------------
     kind: consult | followup | procedure | session | test.
     main: the headline service of a specialty (used for "consult fee" columns).
     base = org default price. Overrides in D.prices (doctor and/or branch). */
  D.services = [
    { id: "s-im-c",  org: "selim", sp: "im",    kind: "consult",   main: true, ar: "كشف باطنة", en: "Internal med. consult", minutes: 15, base: 250 },
    { id: "s-im-f",  org: "selim", sp: "im",    kind: "followup",  ar: "استشارة (متابعة)", en: "Follow-up", minutes: 10, base: 100, freeWithinDays: 14 },
    { id: "s-dr-c",  org: "selim", sp: "derma", kind: "consult",   main: true, ar: "كشف جلدية", en: "Dermatology consult", minutes: 15, base: 300 },
    { id: "s-ecg",   org: "selim", sp: null,    kind: "test",      ar: "رسم قلب", en: "ECG (resting)", minutes: 10, base: 150 },
    { id: "s-inj",   org: "selim", sp: null,    kind: "procedure", ar: "حقنة", en: "Injection", minutes: 5, base: 50 },
    { id: "s-neb",   org: "selim", sp: null,    kind: "procedure", ar: "جلسة نيبولايزر", en: "Nebuliser session", minutes: 15, base: 60 },

    { id: "n-im-c",  org: "nile", sp: "im",    kind: "consult",   main: true, ar: "كشف باطنة", en: "Internal med. consult", minutes: 15, base: 300 },
    { id: "n-im-f",  org: "nile", sp: "im",    kind: "followup",  ar: "استشارة باطنة", en: "Internal med. follow-up", minutes: 10, base: 150, freeWithinDays: 10 },
    { id: "n-dr-c",  org: "nile", sp: "derma", kind: "consult",   main: true, ar: "كشف جلدية", en: "Dermatology consult", minutes: 15, base: 350 },
    { id: "n-dr-f",  org: "nile", sp: "derma", kind: "followup",  ar: "استشارة جلدية", en: "Dermatology follow-up", minutes: 10, base: 150, freeWithinDays: 10 },
    { id: "n-lz-s",  org: "nile", sp: "laser", kind: "session",   main: true, ar: "جلسة ليزر (منطقة)", en: "Laser session (one area)", minutes: 30, base: 800, fromPrice: true },
    { id: "n-pd-c",  org: "nile", sp: "peds",  kind: "consult",   main: true, ar: "كشف أطفال", en: "Paediatrics consult", minutes: 15, base: 250 },
    { id: "n-en-c",  org: "nile", sp: "ent",   kind: "consult",   main: true, ar: "كشف أنف وأذن", en: "ENT consult", minutes: 15, base: 300 },
    { id: "n-en-sc", org: "nile", sp: "ent",   kind: "procedure", ar: "منظار أنف", en: "Nasal endoscopy", minutes: 15, base: 500 },
    { id: "n-dt-c",  org: "nile", sp: "dent",  kind: "consult",   main: true, ar: "كشف أسنان", en: "Dental consult", minutes: 15, base: 200 },
    { id: "n-dt-fl", org: "nile", sp: "dent",  kind: "procedure", ar: "حشو كومبوزيت", en: "Composite filling", minutes: 30, base: 600 },
    { id: "n-dt-ex", org: "nile", sp: "dent",  kind: "procedure", ar: "خلع ضرس", en: "Tooth extraction", minutes: 20, base: 400 },
    { id: "n-gy-c",  org: "nile", sp: "gyn",   kind: "consult",   main: true, ar: "كشف نسا", en: "OB/GYN consult", minutes: 15, base: 350 },
    { id: "n-gy-us", org: "nile", sp: "gyn",   kind: "test",      ar: "سونار", en: "Ultrasound", minutes: 15, base: 300 },
    { id: "n-ecg",   org: "nile", sp: null,    kind: "test",      ar: "رسم قلب", en: "ECG (resting)", minutes: 10, base: 150 },
    { id: "n-inj",   org: "nile", sp: null,    kind: "procedure", ar: "حقنة", en: "Injection", minutes: 5, base: 50 },
    { id: "n-pd-f",  org: "nile", sp: "peds",  kind: "followup",  ar: "استشارة أطفال", en: "Paediatrics follow-up", minutes: 10, base: 100, freeWithinDays: 10 },
    { id: "n-en-f",  org: "nile", sp: "ent",   kind: "followup",  ar: "استشارة أنف وأذن", en: "ENT follow-up", minutes: 10, base: 150, freeWithinDays: 10 },
    { id: "n-gy-f",  org: "nile", sp: "gyn",   kind: "followup",  ar: "متابعة حمل", en: "Antenatal follow-up", minutes: 15, base: 250 },
    { id: "n-cd-c",  org: "nile", sp: "cardio", kind: "consult",  main: true, ar: "كشف قلب", en: "Cardiology consult", minutes: 20, base: 400 },
    { id: "n-cd-f",  org: "nile", sp: "cardio", kind: "followup", ar: "استشارة قلب", en: "Cardiology follow-up", minutes: 15, base: 200, freeWithinDays: 10 },
    { id: "n-echo",  org: "nile", sp: "cardio", kind: "test",     ar: "إيكو على القلب", en: "Echocardiogram", minutes: 30, base: 600 },
    { id: "n-ed-c",  org: "nile", sp: "endo",  kind: "consult",   main: true, ar: "كشف سكر وغدد", en: "Diabetes & endocrine consult", minutes: 20, base: 350 },
    { id: "n-ed-f",  org: "nile", sp: "endo",  kind: "followup",  ar: "استشارة سكر", en: "Diabetes follow-up", minutes: 15, base: 150, freeWithinDays: 10 },
    { id: "n-ed-a1c", org: "nile", sp: "endo", kind: "test",      ar: "سكر تراكمي سريع (جهاز)", en: "Point-of-care HbA1c", minutes: 10, base: 200 },
    { id: "n-op-c",  org: "nile", sp: "ophtha", kind: "consult",  main: true, ar: "كشف رمد", en: "Ophthalmology consult", minutes: 15, base: 300 },
    { id: "n-op-f",  org: "nile", sp: "ophtha", kind: "followup", ar: "استشارة رمد", en: "Ophthalmology follow-up", minutes: 10, base: 150, freeWithinDays: 10 },
    { id: "n-op-iop", org: "nile", sp: "ophtha", kind: "test",    ar: "قياس ضغط العين", en: "Eye pressure (tonometry)", minutes: 10, base: 100 },
    { id: "n-op-oct", org: "nile", sp: "ophtha", kind: "test",    ar: "أشعة مقطعية على العين (OCT)", en: "OCT scan", minutes: 20, base: 600 },
    { id: "n-or-c",  org: "nile", sp: "ortho", kind: "consult",   main: true, ar: "كشف عظام", en: "Orthopaedics consult", minutes: 20, base: 500 },
    { id: "n-or-f",  org: "nile", sp: "ortho", kind: "followup",  ar: "استشارة عظام", en: "Orthopaedics follow-up", minutes: 15, base: 250, freeWithinDays: 10 },
    { id: "n-or-inj", org: "nile", sp: "ortho", kind: "procedure", ar: "حقن مفصل الركبة", en: "Knee joint injection", minutes: 20, base: 900 },
    { id: "n-or-cast", org: "nile", sp: "ortho", kind: "procedure", ar: "جبيرة", en: "Cast / splint", minutes: 30, base: 500 },
    { id: "s-dr-f",  org: "selim", sp: "derma", kind: "followup", ar: "استشارة جلدية", en: "Dermatology follow-up", minutes: 10, base: 150, freeWithinDays: 14 },

    { id: "m-pd-c",  org: "mona", sp: "peds",  kind: "consult",   main: true, ar: "كشف أطفال", en: "Paediatrics consult", minutes: 15, base: 300 },
    { id: "m-pd-f",  org: "mona", sp: "peds",  kind: "followup",  ar: "استشارة", en: "Follow-up", minutes: 10, base: 100, freeWithinDays: 7 },
    { id: "m-nb-c",  org: "mona", sp: "peds",  kind: "consult",   ar: "كشف حديث ولادة", en: "Newborn check", minutes: 20, base: 350 },
    { id: "m-neb",   org: "mona", sp: null,    kind: "procedure", ar: "جلسة نيبولايزر", en: "Nebuliser session", minutes: 15, base: 80 },
    { id: "m-inj",   org: "mona", sp: null,    kind: "procedure", ar: "حقنة", en: "Injection", minutes: 5, base: 50 }
  ];
  /* Most specific wins: doctor+branch > doctor > branch > base. */
  D.prices = [
    { org: "nile", service: "n-im-c", doctor: "n-ahmed", branch: "tor", price: 300 },
    { org: "nile", service: "n-im-c", doctor: "n-ahmed", branch: "gam", price: 250 },
    { org: "nile", service: "n-im-f", doctor: "n-ahmed", branch: "gam", price: 120 },
    { org: "nile", service: "n-dr-c", doctor: "n-noha",  branch: null,  price: 350 },
    { org: "nile", service: "n-inj",  doctor: null,      branch: "gam", price: 60 },
    { org: "nile", service: "n-or-c", doctor: "n-hossam", branch: null, price: 600 }
  ];

  /* ---------------- Appointments + live queue ----------------
     status: booked | confirmed | arrived | waiting | called | inroom | done | left | noshow | cancelled
     source: walkin | phone | whatsapp | online. queueNo is filled below (per doctor per branch per day).
     room is always the doctor's own room in that branch (one room per doctor). */
  function roomFor(doctor, branch) { for (var i = 0; i < D.rooms.length; i++) if (D.rooms[i].doctor === doctor && D.rooms[i].branch === branch) return D.rooms[i].id; return null; }
  function A(id, org, branch, room, doctor, patient, date, from, service, status, source) {
    var s = null; for (var i = 0; i < D.services.length; i++) if (D.services[i].id === service) s = D.services[i];
    return { id: id, org: org, branch: branch, room: roomFor(doctor, branch) || room, doctor: doctor, patient: patient, date: date, from: from, dur: s ? s.minutes : 15, service: service, status: status, source: source || "phone" };
  }
  var T = D.today;
  D.appointments = [
    /* selim, today: Dr. Ahmed morning (finished), Dr. Noha afternoon (live) */
    A("s-a1", "selim", "main", "S1", "s-ahmed", "s-p1", T, 10,    "s-im-c", "done"),
    A("s-a2", "selim", "main", "S1", "s-ahmed", "s-p6", T, 10.5,  "s-im-f", "done"),
    A("s-a3", "selim", "main", "S1", "s-ahmed", "s-p7", T, 11.25, "s-im-c", "done", "walkin"),
    A("s-a4", "selim", "main", "S1", "s-ahmed", "s-p9", T, 12,    "s-im-c", "done"),
    A("s-a5", "selim", "main", "S1", "s-ahmed", "s-p2", T, 13,    "s-im-f", "left", "whatsapp"),
    A("s-a6", "selim", "main", "S1", "s-noha",  "s-p3", T, 15,    "s-dr-c", "done"),
    A("s-a7", "selim", "main", "S1", "s-noha",  "s-p4", T, 16,    "s-dr-c", "done"),
    A("s-a8", "selim", "main", "S1", "s-noha",  "s-p10", T, 17.25, "s-dr-c", "inroom", "walkin"),
    A("s-a9", "selim", "main", "S1", "s-noha",  "s-p8", T, 17.5,  "s-dr-c", "waiting"),
    A("s-a10","selim", "main", "S1", "s-noha",  "s-p5", T, 18,    "s-dr-c", "confirmed", "whatsapp"),
    /* selim, tomorrow */
    A("s-a11","selim", "main", "S1", "s-ahmed", "s-p3", "2026-11-15", 10.5, "s-im-f", "booked"),
    A("s-a12","selim", "main", "S1", "s-ahmed", "s-p6", "2026-11-15", 11,   "s-im-c", "booked", "online"),

    /* nile Toreil, today */
    A("n-a1",  "nile", "tor", "T3", "n-noha",  "n-p11", T, 10,    "n-dr-c", "done"),
    A("n-a2",  "nile", "tor", "T3", "n-noha",  "n-p15", T, 10.5,  "n-dr-c", "done"),
    A("n-a3",  "nile", "tor", "T3", "n-noha",  "n-p7",  T, 11,    "n-dr-f", "done"),
    A("n-a4",  "nile", "tor", "T3", "n-noha",  "n-p1",  T, 12,    "n-dr-c", "done", "online"),
    A("n-a5",  "nile", "tor", "T3", "n-marwa", "n-p2",  T, 14.5,  "n-pd-c", "done"),
    A("n-a6",  "nile", "tor", "T3", "n-marwa", "n-p14", T, 15.25, "n-pd-c", "done"),
    A("n-a7",  "nile", "tor", "T3", "n-marwa", "n-p5",  T, 17,    "n-pd-c", "inroom"),
    A("n-a8",  "nile", "tor", "T3", "n-marwa", "n-p17", T, 17.5,  "n-pd-c", "waiting", "walkin"),
    A("n-a9",  "nile", "tor", "T1", "n-ahmed", "n-p3",  T, 17,    "n-im-c", "done"),
    A("n-a10", "nile", "tor", "T1", "n-ahmed", "n-p4",  T, 17.25, "n-im-f", "inroom"),
    A("n-a11", "nile", "tor", "T1", "n-ahmed", "n-p12", T, 17.5,  "n-im-c", "waiting"),     /* registered at University, seen in Toreil: one org-wide file */
    A("n-a12", "nile", "tor", "T1", "n-ahmed", "n-p18", T, 18,    "n-im-c", "confirmed"),
    A("n-a13", "nile", "tor", "T1", "n-ahmed", "n-g81", T, 18.5,  "n-im-c", "booked", "whatsapp"),
    A("n-a14", "nile", "tor", "T3", "n-karim", "n-p6",  T, 19,    "n-en-c", "booked"),
    A("n-a15", "nile", "tor", "T3", "n-karim", "n-p1",  T, 19.5,  "n-en-c", "booked", "online"),
    /* nile University, today */
    A("n-a16", "nile", "gam", "G1", "n-heba",   "n-p8",  T, 16,   "n-gy-c", "done"),
    A("n-a17", "nile", "gam", "G1", "n-heba",   "n-p20", T, 16.5, "n-gy-c", "noshow"),
    A("n-a18", "nile", "gam", "G1", "n-heba",   "n-p9",  T, 17,   "n-gy-c", "called"),
    A("n-a19", "nile", "gam", "G1", "n-heba",   "n-p19", T, 17.5, "n-gy-f", "waiting", "walkin"),
    A("n-a20", "nile", "gam", "G3", "n-yasser", "n-p10", T, 16,   "n-dt-fl", "done"),
    A("n-a21", "nile", "gam", "G3", "n-yasser", "n-p13", T, 17,   "n-dt-c", "inroom"),
    A("n-a22", "nile", "gam", "G3", "n-yasser", "n-p16", T, 18,   "n-dt-ex", "booked"),
    A("n-a23", "nile", "gam", "G3", "n-yasser", "n-p13", T, 20,   "n-dt-fl", "cancelled"),
    /* nile, tomorrow (Sun) */
    A("n-a24", "nile", "gam", "G2", "n-ahmed", "n-p12", "2026-11-15", 17,  "n-im-f", "booked"),
    A("n-a25", "nile", "gam", "G2", "n-ahmed", "n-p9",  "2026-11-15", 17.5, "n-im-c", "booked", "online"),
    A("n-a26", "nile", "tor", "T3", "n-noha",  "n-p7",  "2026-11-15", 10,  "n-dr-f", "booked"),
    A("n-a27", "nile", "tor", "T3", "n-marwa", "n-p2",  "2026-11-15", 15,  "n-pd-c", "booked"),
    /* nile, today: early pregnancy (University) */
    A("n-a28", "nile", "gam", null, "n-heba",   "n-p22", T, 16.25, "n-gy-c", "done", "walkin"),
    /* nile Toreil, today: cardiology (Dr. Tarek) and orthopaedics (Prof. Hossam) */
    A("n-a30", "nile", "tor", null, "n-tarek",  "n-p29", T, 16,    "n-cd-f", "done"),
    A("n-a31", "nile", "tor", null, "n-tarek",  "n-p24", T, 16.5,  "n-cd-f", "done"),
    A("n-a32", "nile", "tor", null, "n-tarek",  "n-p33", T, 17,    "n-cd-f", "inroom"),
    A("n-a33", "nile", "tor", null, "n-tarek",  "n-p23", T, 17.25, "n-cd-c", "waiting"),
    A("n-a34", "nile", "tor", null, "n-tarek",  "n-p3",  T, 17.75, "n-cd-c", "confirmed"),
    A("n-a35", "nile", "tor", null, "n-tarek",  "n-p15", T, 18.5,  "n-cd-c", "booked", "whatsapp"),
    A("n-a36", "nile", "tor", null, "n-hossam", "n-p27", T, 17.5,  "n-pt-s", "waiting"),
    A("n-a37", "nile", "tor", null, "n-hossam", "n-p32", T, 17,    "n-or-c", "inroom", "walkin"),
    A("n-a38", "nile", "tor", null, "n-hossam", "n-p36", T, 19.5,  "n-or-c", "cancelled", "online"),
    /* nile University, today: diabetes (Dr. Sara) and ophthalmology (Dr. Omar) */
    A("n-a41", "nile", "gam", null, "n-sara",   "n-p30", T, 16,    "n-ed-f", "done"),
    A("n-a42", "nile", "gam", null, "n-sara",   "n-p34", T, 16.5,  "n-ed-c", "done"),
    A("n-a40", "nile", "gam", null, "n-sara",   "n-p10", T, 17,    "n-ed-f", "inroom"),
    A("n-a43", "nile", "gam", null, "n-sara",   "n-g50", T, 17.5,  "n-ed-c", "waiting", "walkin"),
    A("n-a44", "nile", "gam", null, "n-omar",   "n-p26", T, 17,    "n-op-f", "done"),
    A("n-a45", "nile", "gam", null, "n-omar",   "n-p31", T, 17.25, "n-op-f", "inroom"),
    A("n-a46", "nile", "gam", null, "n-omar",   "n-g58", T, 18,    "n-op-c", "confirmed"),
    A("n-a47", "nile", "gam", null, "n-omar",   "n-g34", T, 18.5,  "n-op-c", "booked", "online"),
    A("n-a48", "nile", "gam", null, "n-heba",   "n-p37", T, 18.75, "n-gy-f", "confirmed", "whatsapp"),
    A("n-a49", "nile", "tor", null, "n-ahmed",  "n-p21", T, 17.75, "n-im-c", "arrived", "walkin"),
    /* nile, +7 days and later */
    A("n-w1",  "nile", "tor", null, "n-tarek",  "n-p21", "2026-11-21", 16.5, "n-cd-c", "booked", "online"),
    A("n-w2",  "nile", "gam", null, "n-heba",   "n-p19", "2026-11-21", 16,   "n-gy-f", "booked"),
    A("n-w3",  "nile", "gam", null, "n-heba",   "n-p8",  "2026-11-28", 16,   "n-gy-f", "booked"),
    A("n-w4",  "nile", "tor", null, "n-hossam", "n-p27", "2026-11-21", 18,   "n-or-inj", "booked"),

    /* selim, extra today + next week */
    A("s-a13", "selim", "main", null, "s-ahmed", "s-p12", T, 14,    "s-im-f", "noshow"),
    A("s-a14", "selim", "main", null, "s-noha",  "s-p11", T, 17.75, "s-dr-c", "arrived", "walkin"),
    A("s-w1",  "selim", "main", null, "s-noha",  "s-p13", "2026-11-21", 15.5, "s-dr-f", "booked", "whatsapp"),
    A("s-w2",  "selim", "main", null, "s-ahmed", "s-p1",  "2026-11-21", 10.5, "s-im-f", "booked"),

    /* mona (single-doctor paediatric clinic), yesterday (Fri, open), today, tomorrow, next week */
    A("m-y1",  "mona", "msh", null, "m-mona", "m-p12", "2026-11-13", 13,   "m-pd-c", "done"),
    A("m-y2",  "mona", "msh", null, "m-mona", "m-p13", "2026-11-13", 13.25, "m-pd-c", "done"),
    A("m-y3",  "mona", "msh", null, "m-mona", "m-p6",  "2026-11-13", 14,   "m-pd-f", "done", "whatsapp"),
    A("m-y4",  "mona", "msh", null, "m-mona", "m-p11", "2026-11-13", 15,   "m-pd-c", "noshow"),
    A("m-y5",  "mona", "msh", null, "m-mona", "m-p9",  "2026-11-13", 16,   "m-pd-f", "cancelled"),
    A("m-a1",  "mona", "msh", null, "m-mona", "m-p2",  T, 13,    "m-pd-f", "done"),
    A("m-a2",  "mona", "msh", null, "m-mona", "m-p8",  T, 17.45, "m-pd-c", "waiting"),
    A("m-a3",  "mona", "msh", null, "m-mona", "m-p9",  T, 14,    "m-pd-f", "done"),
    A("m-a4",  "mona", "msh", null, "m-mona", "m-p7",  T, 15,    "m-pd-c", "left", "walkin"),
    A("m-a9",  "mona", "msh", null, "m-mona", "m-p14", T, 16,    "m-pd-c", "noshow"),
    A("m-a5",  "mona", "msh", null, "m-mona", "m-p3",  T, 17,    "m-pd-c", "inroom"),
    A("m-a6",  "mona", "msh", null, "m-mona", "m-p1",  T, 17.25, "m-nb-c", "called"),
    A("m-a7",  "mona", "msh", null, "m-mona", "m-p10", T, 17.4,  "m-pd-c", "waiting", "walkin"),
    A("m-a8",  "mona", "msh", null, "m-mona", "m-p4",  T, 17.75, "m-pd-f", "waiting"),
    A("m-a10", "mona", "msh", null, "m-mona", "m-p13", T, 18.5,  "m-pd-f", "cancelled", "whatsapp"),
    A("m-a13", "mona", "msh", null, "m-mona", "m-p12", T, 17.9,  "m-pd-f", "arrived", "walkin"),
    A("m-a11", "mona", "msh", null, "m-mona", "m-p5",  T, 19,    "m-pd-f", "confirmed"),
    A("m-a12", "mona", "msh", null, "m-mona", "m-p11", "2026-11-15", 14, "m-pd-c", "booked", "whatsapp"),
    A("m-w1",  "mona", "msh", null, "m-mona", "m-p2",  "2026-11-21", 13, "m-pd-f", "booked"),
    A("m-w2",  "mona", "msh", null, "m-mona", "m-p4",  "2026-11-21", 13.5, "m-pd-f", "booked")
  ];
  /* queue numbers: order of arrival per org + branch + date + DOCTOR (each doctor = one room = one queue).
     Re-run after the history rows are added further down. */
  function numberQueue() {
    var arrived = { arrived: 1, waiting: 1, called: 1, inroom: 1, done: 1, left: 1 }, seq = {};
    D.appointments.slice().sort(function (a, b) { return a.from - b.from; }).forEach(function (a) {
      if (!arrived[a.status]) { delete a.queueNo; return; }
      var k = a.org + "|" + a.branch + "|" + a.date + "|" + a.doctor; seq[k] = (seq[k] || 0) + 1; a.queueNo = seq[k];
    });
  }
  numberQueue();

  /* ---------------- Invoices ----------------
     lines: [{ service, ar, en, qty, price, discount }]. total = sum(qty*price - discount).
     Generated for every "done" appointment today, plus a few historical ones. */
  D.invoices = [];
  function buildInvoices() {   /* runs after the helpers below exist */
    var special = {                       /* per-appointment payment quirks */
      "s-a2": { lines: [["s-im-f", 1, 0]], note: { ar: "متابعة مجانية خلال ١٤ يوم", en: "Free follow-up within 14 days" } },
      "s-a4": { paid: 100, method: "cash" },                                   /* owes 150 */
      "s-a6": { extra: [["s-inj", 1, 0]], paid: 310, method: "cash" },          /* owes 40 */
      "n-a3": { method: "card" },
      "n-a20": { extra: [["n-dt-c", 1, 200]] },                                /* consult waived inside a filling visit */
      "n-a9": { extra: [["n-ecg", 1, 0]], method: "cash", split: { instapay: 150 } },     /* cash + InstaPay */
      "n-a30": { extra: [["n-ecg", 1, 0]] },
      "n-a42": { extra: [["n-ed-a1c", 1, 0]], paid: 400, method: "wallet" },   /* owes 150 */
      "n-a44": { extra: [["n-op-iop", 1, 0]] },
      "m-a3": { extra: [["m-neb", 1, 0]], method: "cash", split: { instapay: 30 } }       /* cash + InstaPay */
    };
    var cashier = { selim: { main: "m-s-sara" }, nile: { tor: "m-n-mahmoud", gam: "m-n-esraa" }, mona: { msh: "m-m-rania" } };
    var seq = { main: 2390, tor: 3120, gam: 1240, msh: 880 };   /* per-branch series */
    D.appointments.forEach(function (a) {
      if (a.status !== "done" || a.date !== D.today) return;   /* earlier visits are summarised in D.visits, not re-invoiced here */
      if (seq[a.branch] == null) seq[a.branch] = 1;
      var q = special[a.id] || {}, lines = [];
      var base = q.lines || [[a.service, 1, 0]];
      base.concat(q.extra || []).forEach(function (l) {
        var price = D.price(l[0], a.doctor, a.branch), s = D.service(l[0]);
        lines.push({ service: l[0], ar: s.ar, en: s.en, qty: l[1], price: q.lines ? 0 : price, discount: l[2] });
      });
      var total = lines.reduce(function (t, l) { return t + l.qty * l.price - l.discount; }, 0);
      var paid = q.paid != null ? q.paid : total;
      seq[a.branch]++;
      D.invoices.push({ id: "inv-" + a.id, no: D.invoiceNo(a.branch, seq[a.branch]), org: a.org, branch: a.branch, patient: a.patient, doctor: a.doctor,
        appointment: a.id, date: a.date, time: a.from + 0.25, lines: lines, total: total, paid: paid, method: q.method || "cash",
        status: paid >= total ? "paid" : paid > 0 ? "partial" : "unpaid", cashier: (cashier[a.org] || {})[a.branch] || null, note: q.note || null,
        split: q.split || null, followup: q.lines ? true : undefined });
    });
    /* historical */
    D.invoices.push(
      { id: "inv-h2", no: D.invoiceNo("tor", 3104), org: "nile", branch: "tor", patient: "n-p7", doctor: "n-noha", appointment: null, date: "2026-11-11", time: 16,
        lines: [{ service: "n-lz-s", ar: "جلسة ليزر (منطقة)", en: "Laser session (one area)", qty: 1, price: 800, discount: 0 }], total: 800, paid: 800, method: "card", status: "credit",
        cashier: "m-n-mahmoud", creditNote: { no: D.docNo("CN", "tor", 7), amount: 800, reason: { ar: "الجهاز وقف في نص الجلسة — الجلسة اتعادت مجانًا", en: "Device stopped mid-session — session redone free" } } },
      { id: "inv-h3", no: D.invoiceNo("main", 2384), org: "selim", branch: "main", patient: "s-p6", doctor: "s-ahmed", appointment: null, date: "2026-11-03", time: 11,
        lines: [{ service: "s-im-c", ar: "كشف باطنة", en: "Internal med. consult", qty: 1, price: 250, discount: 0 }, { service: "s-ecg", ar: "رسم قلب", en: "ECG (resting)", qty: 1, price: 150, discount: 0 }],
        total: 400, paid: 250, method: "cash", status: "partial", cashier: "m-s-sara" },
      { id: "inv-h4", no: D.invoiceNo("msh", 861), org: "mona", branch: "msh", patient: "m-p7", doctor: "m-mona", appointment: null, date: "2026-10-20", time: 15,
        lines: [{ service: "m-pd-c", ar: "كشف أطفال", en: "Paediatrics consult", qty: 1, price: 300, discount: 0 }], total: 300, paid: 200, method: "wallet", status: "partial", cashier: "m-m-rania" }
    );
  }

  /* ---------------- Suppliers ---------------- */
  D.suppliers = [
    { id: "v-nour",  org: "nile",  ar: "شركة النور للأجهزة الطبية", en: "Al-Nour Medical Devices Co.", kind: "devices" },
    { id: "v-emes",  org: "nile",  ar: "المصرية لصيانة الأجهزة الطبية", en: "Egyptian Medical Equipment Service", kind: "devices" },
    { id: "v-delta", org: "nile",  ar: "شركة الدلتا للمستلزمات الطبية", en: "Delta Medical Supplies Co.", kind: "supplies" },
    { id: "v-shrq",  org: "nile",  ar: "منشأة الشروق للأدوية والمستلزمات", en: "Al-Shorouk Pharma & Supplies", kind: "supplies" },
    { id: "v-s-dev", org: "selim", ar: "المصرية لصيانة الأجهزة الطبية", en: "Egyptian Medical Equipment Service", kind: "devices" },
    { id: "v-s-sup", org: "selim", ar: "شركة الدلتا للمستلزمات الطبية", en: "Delta Medical Supplies Co.", kind: "supplies" },
    { id: "v-m-dev", org: "mona",  ar: "المصرية لصيانة الأجهزة الطبية", en: "Egyptian Medical Equipment Service", kind: "devices" }
  ];

  /* ---------------- Stock (per branch store; nearest-expiry batch shown) ----------------
     expiry "YYYY-MM" = end of that month. Status from D.stockStatus(item). */
  function S(id, org, branch, ar, en, cat, unit, qty, min, expiry, batch, extra) {
    var s = { id: id, org: org, branch: branch, ar: ar, en: en, cat: cat, unit: unit, qty: qty, min: min, expiry: expiry, batch: batch };
    if (extra) for (var k in extra) s[k] = extra[k];
    return s;
  }
  var INJ = { ar: "حقن", en: "Injections" }, CON = { ar: "مستلزمات", en: "Consumables" }, IV = { ar: "محاليل", en: "IV fluids" }, DEN = { ar: "أسنان", en: "Dental" }, LZC = { ar: "مستلزمات ليزر", en: "Laser consumables" }, VAC = { ar: "لقاحات", en: "Vaccines" };
  var AMP = { ar: "أمبول", en: "amp" }, VIAL = { ar: "فيال", en: "vial" }, DOSE = { ar: "جرعة", en: "dose" }, CAN = { ar: "جركن", en: "can" }, PCS = { ar: "قطعة", en: "pcs" }, BOX = { ar: "علبة", en: "box" }, BAG = { ar: "كيس", en: "bag" }, CART = { ar: "كارتريدج", en: "cart." }, SYR = { ar: "سرنجة", en: "syr." };
  D.stock = [
    S("st1",  "nile", "tor", "ديكلوفيناك ٧٥ مجم حقن", "Diclofenac 75 mg injection", INJ, AMP, 46, 20, "2027-03", "DK-2611"),
    S("st2",  "nile", "tor", "سيفترياكسون ١ جم فيال", "Ceftriaxone 1 g vial", INJ, VIAL, 12, 20, "2027-01", "CF-5512"),
    S("st3",  "nile", "tor", "فيتامين ب١٢ أمبول", "Vitamin B12 ampoule", INJ, AMP, 30, 10, "2026-12", "B12-0934"),
    S("st4",  "nile", "tor", "لقاح الإنفلونزا الموسمي", "Seasonal flu vaccine", VAC, DOSE, 8, 5, "2027-02", "FL-26-07", { cold: true, device: "fridge" }),
    S("st5",  "nile", "tor", "جل ليزر (٥ لتر)", "Laser gel (5 L)", LZC, CAN, 1, 2, "2028-06", "LG-118"),
    S("st6",  "nile", "tor", "سرنجة ٥ مل", "Syringe 5 ml", CON, PCS, 180, 100, "2029-09", "SY5-77"),
    S("st7",  "nile", "tor", "جوانتي فحص M (علبة ١٠٠)", "Exam gloves M (box of 100)", CON, BOX, 9, 5, "2028-04", "GL-M-21"),
    S("st8",  "nile", "tor", "محلول ملح ٠٫٩٪ ٥٠٠ مل", "Saline 0.9% 500 ml", IV, BAG, 4, 6, "2026-10", "NS-4410"),
    S("st9",  "nile", "gam", "ليدوكايين ٢٪ كارتريدج أسنان", "Lidocaine 2% dental cartridge", DEN, CART, 14, 20, "2026-11", "LD-2207"),
    S("st10", "nile", "gam", "خيط جراحي ٣/٠", "Suture 3/0", CON, PCS, 20, 10, "2028-07", "SU3-09"),
    S("st11", "nile", "gam", "حشو كومبوزيت A2", "Composite filling A2", DEN, SYR, 6, 4, "2027-08", "CA2-31"),
    S("st12", "nile", "gam", "ديكلوفيناك ٧٥ مجم حقن", "Diclofenac 75 mg injection", INJ, AMP, 15, 10, "2027-05", "DK-2588"),
    S("st13", "nile", "gam", "جوانتي فحص M (علبة ١٠٠)", "Exam gloves M (box of 100)", CON, BOX, 4, 5, "2028-04", "GL-M-21"),
    S("st20", "selim", "main", "ديكلوفيناك ٧٥ مجم حقن", "Diclofenac 75 mg injection", INJ, AMP, 18, 10, "2027-04", "DK-2702"),
    S("st21", "selim", "main", "سرنجة ٥ مل", "Syringe 5 ml", CON, PCS, 60, 50, "2029-01", "SY5-80"),
    S("st22", "selim", "main", "محلول نيبولايزر (فنتولين)", "Nebuliser solution (salbutamol)", INJ, AMP, 3, 10, "2027-02", "VN-118"),
    S("st23", "selim", "main", "قطب رسم قلب (علبة ٥٠)", "ECG electrodes (box of 50)", CON, BOX, 2, 1, "2026-12", "EL-55"),
    S("st24", "selim", "main", "ديكساميثازون ٨ مجم حقن", "Dexamethasone 8 mg injection", INJ, AMP, 22, 10, "2027-06", "DX-3310"),
    S("st25", "selim", "main", "جوانتي فحص M (علبة ١٠٠)", "Exam gloves M (box of 100)", CON, BOX, 3, 4, "2028-02", "GL-M-30"),
    S("st26", "selim", "main", "شرايط قياس سكر (علبة ٥٠)", "Glucose test strips (box of 50)", CON, BOX, 5, 3, "2026-12", "GS-1187"),
    S("st27", "selim", "main", "نيتروجين سائل للكي (لتر)", "Liquid nitrogen for cryotherapy (L)", CON, CAN, 1, 2, "2026-11", "LN-0458"),
    S("st28", "selim", "main", "محلول ملح ٠٫٩٪ ٥٠٠ مل", "Saline 0.9% 500 ml", IV, BAG, 6, 4, "2026-09", "NS-3920"),
    S("st14", "nile", "tor", "ورق رسم قلب (لفة)", "ECG paper (roll)", CON, PCS, 3, 6, "2029-01", "EP-210"),
    S("st15", "nile", "tor", "جبيرة جبس ١٠ سم", "Plaster bandage 10 cm", CON, PCS, 24, 10, "2028-03", "PB-10-6"),
    S("st16", "nile", "tor", "هيالورونيك أسيد حقن مفصل", "Hyaluronic acid joint injection", INJ, SYR, 2, 4, "2027-09", "HA-771"),
    S("st17", "nile", "gam", "قطرة مخدر موضعي للعين", "Topical anaesthetic eye drops", CON, PCS, 5, 3, "2026-12", "OX-551"),
    S("st18", "nile", "gam", "قطرة توسيع الحدقة", "Pupil-dilating eye drops", CON, PCS, 2, 3, "2026-11", "TR-208"),
    S("st19", "nile", "gam", "جل سونار (جركن ٥ لتر)", "Ultrasound gel (5 L can)", CON, CAN, 2, 1, "2028-01", "UG-904"),
    S("st29", "nile", "gam", "شرايط سكر تراكمي للجهاز (علبة ١٠)", "HbA1c test cartridges (box of 10)", CON, BOX, 1, 2, "2027-01", "A1C-332"),
    S("st30", "mona", "msh", "لقاح الروتا (بالفم)", "Rotavirus vaccine (oral)", VAC, DOSE, 3, 5, "2027-04", "RV-26-11", { cold: true, device: "fridge" }),
    S("st31", "mona", "msh", "لقاح المكورات الرئوية", "Pneumococcal conjugate vaccine", VAC, DOSE, 9, 4, "2027-07", "PCV-2604", { cold: true, device: "fridge" }),
    S("st32", "mona", "msh", "لقاح الجديري المائي", "Varicella vaccine", VAC, DOSE, 4, 3, "2026-12", "VZ-1902", { cold: true, device: "fridge" }),
    S("st33", "mona", "msh", "لقاح الإنفلونزا للأطفال", "Children's flu vaccine", VAC, DOSE, 6, 5, "2026-10", "FL-25-12", { cold: true, device: "fridge" }),
    S("st34", "mona", "msh", "لقاح الالتهاب الكبدي A", "Hepatitis A vaccine", VAC, DOSE, 7, 3, "2027-05", "HA-8810", { cold: true, device: "fridge" }),
    S("st35", "mona", "msh", "سالبيوتامول محلول نيبولايزر", "Salbutamol nebuliser solution", INJ, AMP, 14, 20, "2027-02", "SB-441"),
    S("st36", "mona", "msh", "بوديزونايد محلول نيبولايزر", "Budesonide nebuliser solution", INJ, AMP, 25, 10, "2027-03", "BD-208"),
    S("st37", "mona", "msh", "ماسك نيبولايزر أطفال", "Child nebuliser mask", CON, PCS, 4, 10, "2029-06", "NM-C-12"),
    S("st38", "mona", "msh", "سرنجة ١ مل (تطعيمات)", "Syringe 1 ml (vaccines)", CON, PCS, 140, 100, "2029-04", "SY1-53"),
    S("st39", "mona", "msh", "خافض حرارة حقن (باراسيتامول)", "Paracetamol injection", INJ, AMP, 10, 5, "2026-12", "PR-702")
  ];

  /* ---------------- Equipment ----------------
     room: room id, or null = branch level. next: { kind, date }. war = warranty end "YYYY-MM".
     log: [{ date, kind, ar, en, cost, warranty }]. files: [{ ar, en, type }]. */
  function E(o) { o.log = o.log || []; o.files = o.files || []; return o; }
  function LG(date, kind, ar, en, cost, warranty) { return { date: date, kind: kind, ar: ar, en: en, cost: cost, warranty: !!warranty }; }
  function FL(ar, en, type) { return { ar: ar, en: en, type: type }; }
  D.equipment = [
    E({ id: "laser", org: "nile", branch: "tor", room: "T3", ar: "جهاز ليزر إزالة الشعر (دايود)", en: "Diode hair-removal laser", status: "service", next: { kind: "pm", date: "2026-12-02" }, war: "2027-06", serial: "LZ-2291-A", bought: "2025-06", cost: 420000, vendor: "v-nour",
      log: [LG("2026-09-02", "pm", "تغيير فلتر المياه وتنظيف الهاند بيس", "Water filter change, handpiece cleaning", 1500), LG("2026-06-15", "fix", "عطل في التبريد — اتصلح", "Cooling fault — repaired", 0, true), LG("2026-03-02", "pm", "صيانة دورية", "Preventive maintenance", 1500)],
      files: [FL("فاتورة الشراء", "Purchase invoice", "PDF"), FL("شهادة الضمان", "Warranty certificate", "PDF"), FL("تقرير صيانة سبتمبر ٢٠٢٦", "Service report Sep 2026", "PDF"), FL("دليل التشغيل", "User manual", "PDF")] }),
    E({ id: "ecg", org: "nile", branch: "tor", room: "T2", ar: "جهاز رسم قلب ١٢ قناة", en: "12-lead ECG", status: "service", next: { kind: "cal", date: "2027-01-15" }, war: "2026-03", serial: "ECG-7781", bought: "2024-03", cost: 38000, vendor: "v-emes",
      log: [LG("2026-01-15", "cal", "معايرة سنوية — مطابق", "Annual calibration — passed", 900)], files: [FL("شهادة معايرة ٢٠٢٦", "Calibration certificate 2026", "PDF"), FL("فاتورة الشراء", "Purchase invoice", "JPG")] }),
    E({ id: "fridge", org: "nile", branch: "tor", room: "T4", ar: "ثلاجة اللقاحات (٢–٨°)", en: "Vaccine fridge (2–8 °C)", status: "service", next: { kind: "chk", date: "2026-12-20" }, war: "2027-11", serial: "VF-120-339", bought: "2025-11", cost: 26000, vendor: "v-nour", cold: true,
      log: [LG("2026-11-14", "chk", "قراءة الحرارة الصبح ٤٫٦° والمسا ٥٫١°", "Temperature am 4.6 °C, pm 5.1 °C", 0), LG("2026-06-20", "chk", "فحص كل ٦ شهور — سليم", "6-month check — OK", 400)], files: [FL("سجل الحرارة نوفمبر", "Temperature log Nov", "PDF")] }),
    E({ id: "suction", org: "nile", branch: "tor", room: "T5", ar: "جهاز شفط", en: "Suction unit", status: "service", next: { kind: "pm", date: "2027-03-01" }, war: "2027-09", serial: "SU-0457", bought: "2025-09", cost: 9500, vendor: "v-emes", log: [LG("2026-09-01", "pm", "صيانة دورية", "Preventive maintenance", 300)] }),
    E({ id: "bp1", org: "nile", branch: "tor", room: "T1", ar: "جهاز ضغط ديجيتال", en: "Digital BP monitor", status: "service", next: { kind: "cal", date: "2026-11-20" }, war: "2027-02", serial: "BP-55-1021", bought: "2025-02", cost: 2200, vendor: "v-emes", log: [LG("2025-11-20", "cal", "معايرة — فرق ٢ مم زئبق", "Calibration — 2 mmHg offset", 250)] }),
    E({ id: "gluco", org: "nile", branch: "tor", room: "T1", ar: "جهاز قياس السكر", en: "Glucometer", status: "service", next: { kind: "chk", date: "2027-02-10" }, war: "2027-02", serial: "GM-3390", bought: "2025-02", cost: 900, vendor: "v-emes" }),
    E({ id: "scale", org: "nile", branch: "tor", room: null, ar: "ميزان ديجيتال بالطول", en: "Digital scale with height rod", status: "service", next: { kind: "cal", date: "2027-04-01" }, war: "2026-10", serial: "SC-2210", bought: "2024-10", cost: 4800, vendor: "v-emes" }),
    E({ id: "neb", org: "nile", branch: "tor", room: "T4", ar: "جهاز نيبولايزر", en: "Nebuliser", status: "service", next: { kind: "pm", date: "2027-05-01" }, war: "2027-05", serial: "NB-8812", bought: "2025-05", cost: 1800, vendor: "v-emes" }),
    E({ id: "scope", org: "nile", branch: "tor", room: "T5", ar: "منظار أنف وأذن", en: "ENT endoscope", status: "service", next: { kind: "pm", date: "2026-12-28" }, war: "2027-08", serial: "EN-4471", bought: "2025-08", cost: 65000, vendor: "v-nour",
      log: [LG("2026-06-28", "pm", "صيانة دورية وتعقيم", "Preventive maintenance and sterilisation", 800)], files: [FL("فاتورة الشراء", "Purchase invoice", "PDF")] }),
    E({ id: "us", org: "nile", branch: "gam", room: "G1", ar: "جهاز سونار محمول", en: "Portable ultrasound", status: "maint", next: { kind: "fix", date: "2026-11-18" }, war: "2027-02", serial: "US-PX-6630", bought: "2025-02", cost: 185000, vendor: "v-nour",
      log: [LG("2026-11-10", "fix", "الصورة بتقطع — الجهاز عند المورد (في الضمان)", "Image dropouts — with vendor (under warranty)", 0, true), LG("2026-08-02", "pm", "صيانة دورية", "Preventive maintenance", 1200)],
      files: [FL("إيصال استلام المورد", "Vendor pick-up receipt", "JPG"), FL("شهادة الضمان", "Warranty certificate", "PDF")] }),
    E({ id: "bp2", org: "nile", branch: "gam", room: "G2", ar: "جهاز ضغط ديجيتال", en: "Digital BP monitor", status: "service", next: { kind: "cal", date: "2027-09-01" }, war: "2028-09", serial: "BP-55-1140", bought: "2026-09", cost: 2400, vendor: "v-emes" }),
    E({ id: "chair", org: "nile", branch: "gam", room: "G3", ar: "كرسي أسنان كامل + كمبروسر", en: "Dental unit + compressor", status: "service", next: { kind: "pm", date: "2026-11-20" }, war: "2027-09", serial: "DU-9920", bought: "2026-09", cost: 310000, vendor: "v-nour",
      log: [LG("2026-09-20", "chk", "تركيب وتشغيل", "Installation and commissioning", 0, true)], files: [FL("فاتورة الشراء", "Purchase invoice", "PDF"), FL("محضر التركيب", "Installation report", "PDF")] }),
    E({ id: "xray", org: "nile", branch: "gam", room: "G3", ar: "جهاز أشعة أسنان صغير", en: "Intra-oral dental X-ray", status: "service", next: { kind: "cal", date: "2027-01-05" }, war: "2027-09", serial: "XR-IO-3307", bought: "2026-09", cost: 95000, vendor: "v-nour", files: [FL("شهادة الفحص الإشعاعي", "Radiation safety check", "PDF")] }),
    E({ id: "auto", org: "nile", branch: "gam", room: null, ar: "جهاز تعقيم (أوتوكلاف)", en: "Autoclave steriliser", status: "oos", next: { kind: "fix", date: "2026-11-05" }, war: "2026-08", serial: "AC-23L-118", bought: "2024-08", cost: 48000, vendor: "v-emes", impact: true,
      log: [LG("2026-11-05", "fix", "عطل في الحساس — مستني قطعة غيار (بره الضمان)", "Sensor fault — waiting for spare part (out of warranty)", 3200)], files: [FL("عرض سعر الإصلاح", "Repair quotation", "PDF")] }),
    E({ id: "s-ecg", org: "selim", branch: "main", room: "S1", ar: "جهاز رسم قلب ٣ قنوات", en: "3-channel ECG", status: "service", next: { kind: "cal", date: "2027-02-01" }, war: "2027-02", serial: "ECG-3C-410", bought: "2025-02", cost: 22000, vendor: "v-s-dev" }),
    E({ id: "s-bp", org: "selim", branch: "main", room: "S1", ar: "جهاز ضغط ديجيتال", en: "Digital BP monitor", status: "service", next: { kind: "cal", date: "2026-12-10" }, war: "2027-06", serial: "BP-55-0877", bought: "2025-06", cost: 2100, vendor: "v-s-dev" }),
    E({ id: "s-neb", org: "selim", branch: "main", room: "S1", ar: "جهاز نيبولايزر", en: "Nebuliser", status: "service", next: { kind: "pm", date: "2027-03-15" }, war: "2027-03", serial: "NB-7720", bought: "2025-03", cost: 1700, vendor: "v-s-dev" }),
    E({ id: "m-scale", org: "mona", branch: "msh", room: "M1", ar: "ميزان أطفال ديجيتال + لوح قياس الطول", en: "Digital baby scale + length board", status: "service", next: { kind: "cal", date: "2026-12-05" }, war: "2027-05", serial: "BS-2025-118", bought: "2025-05", cost: 6500, vendor: "v-m-dev",
      log: [LG("2026-06-05", "cal", "معايرة - مطابق", "Calibration - passed", 300)] }),
    E({ id: "m-neb", org: "mona", branch: "msh", room: "M1", ar: "جهاز نيبولايزر", en: "Nebuliser", status: "service", next: { kind: "pm", date: "2027-01-20" }, war: "2027-01", serial: "NB-9031", bought: "2025-01", cost: 1900, vendor: "v-m-dev" }),
    E({ id: "m-pulse", org: "mona", branch: "msh", room: "M1", ar: "جهاز قياس الأكسجين للأطفال", en: "Paediatric pulse oximeter", status: "service", next: { kind: "chk", date: "2027-02-01" }, war: "2027-08", serial: "PO-P-772", bought: "2025-08", cost: 2400, vendor: "v-m-dev" })
  ];

  /* =====================================================================
     Helpers
     ===================================================================== */
  var idx = {};
  function by(coll, id) {
    if (!idx[coll]) { idx[coll] = {}; (D[coll] || []).forEach(function (r) { idx[coll][r.id] = r; }); }
    return idx[coll][id] || null;
  }
  D.by = by;
  D.org = function (id) { return by("orgs", id); };
  D.branch = function (id) { return by("branches", id); };
  D.room = function (id) { return by("rooms", id); };
  D.doctor = function (id) { return by("doctors", id); };
  D.patient = function (id) { return by("patients", id); };
  D.service = function (id) { return by("services", id); };
  D.member = function (id) { return by("staff", id); };
  D.supplier = function (id) { return by("suppliers", id); };
  D.device = function (id) { return by("equipment", id); };

  D.branchesOf = function (orgId) { return D.branches.filter(function (b) { return b.org === orgId; }); };

  /* ctx = { org, branch } where branch may be "all". A record is in scope when it is in ctx.org
     and (it has no branch, or ctx.branch is "all", or its branch equals ctx.branch). */
  D.inScope = function (rec, ctx) {
    if (!rec || !ctx || rec.org !== ctx.org) return false;
    return !rec.branch || ctx.branch === "all" || rec.branch === ctx.branch;
  };
  /* D.scoped("rooms", Tamargi.ctx [, extraFilterFn]) -> array */
  D.scoped = function (coll, ctx, fn) {
    return (D[coll] || []).filter(function (r) { return D.inScope(r, ctx) && (!fn || fn(r)); });
  };
  /* Branch ids covered by ctx (["tor"] or every branch of the org under "all"). */
  D.scopeBranches = function (ctx) {
    return ctx.branch === "all" ? D.branchesOf(ctx.org).map(function (b) { return b.id; }) : [ctx.branch];
  };

  /* Doctors */
  D.shiftsOf = function (doctorId) { return D.shifts.filter(function (s) { return s.doctor === doctorId; }); };
  D.doctorBranches = function (doctorId) {
    var out = []; D.shiftsOf(doctorId).forEach(function (s) { if (out.indexOf(s.branch) === -1) out.push(s.branch); }); return out;
  };
  /* Doctors of ctx.org with at least one shift in the scoped branch(es). */
  D.doctorsIn = function (ctx) {
    var brs = D.scopeBranches(ctx);
    return D.doctors.filter(function (d) { return d.org === ctx.org && D.doctorBranches(d.id).some(function (b) { return brs.indexOf(b) > -1; }); });
  };
  D.visibilityOf = function (doctorId) { var d = D.doctor(doctorId); return d ? (d.visibility || D.org(d.org).clinicalVisibility) : "org"; };
  D.memberOfDoctor = function (doctorId) { return D.staff.filter(function (m) { return m.doctor === doctorId; })[0] || null; };
  /* display name of a membership (falls back to the linked doctor profile) */
  D.memberName = function (m, lang) { var d = m.doctor ? D.doctor(m.doctor) : null; var r = m.ar ? m : d || m; return lang === "en" ? r.en : r.ar; };
  D.rolesIn = function (m, branchId) {
    return m.grants.filter(function (g) { return g.branches === "all" || g.branches.indexOf(branchId) > -1; }).map(function (g) { return g.role; });
  };

  /* Prices: most specific wins (doctor+branch > doctor > branch > base). */
  D.price = function (serviceId, doctorId, branchId) {
    var s = D.service(serviceId); if (!s) return 0;
    var best = null, bestScore = -1;
    D.prices.forEach(function (p) {
      if (p.service !== serviceId) return;
      if (p.doctor && p.doctor !== doctorId) return;
      if (p.branch && p.branch !== branchId) return;
      var score = (p.doctor ? 2 : 0) + (p.branch ? 1 : 0);
      if (score > bestScore) { best = p; bestScore = score; }
    });
    return best ? best.price : s.base;
  };
  /* Services a doctor offers (their specialties + general ones), priced for a branch. */
  D.servicesFor = function (doctorId, branchId) {
    var d = D.doctor(doctorId); if (!d) return [];
    return D.services.filter(function (s) { return s.org === d.org && (!s.sp || d.sp.indexOf(s.sp) > -1); })
      .map(function (s) { return { service: s, price: D.price(s.id, doctorId, branchId) }; });
  };
  /* headline service for a specialty in an org (consult, or laser session) */
  D.mainService = function (orgId, sp) { return D.services.filter(function (s) { return s.org === orgId && s.sp === sp && s.main; })[0] || null; };

  /* Schedule expansion + conflict detection.
     D.blocks(orgId) -> [{ key, org, shift, room, doctor, sp, day, from, to, branch, conflict: null|"room"|"doctor" }]
     D.conflicts(orgId) -> [{ type: "room"|"doctor", a: block, b: block, from, to }] */
  var blockCache = {};
  D.blocks = function (orgId) {
    if (blockCache[orgId]) return blockCache[orgId];
    var B = [];
    D.shifts.filter(function (s) { return s.org === orgId; }).forEach(function (s) {
      s.days.forEach(function (d) { B.push({ key: s.id + "-" + d, org: s.org, shift: s.id, room: s.room, doctor: s.doctor, sp: s.sp, day: d, from: s.from, to: s.to, branch: s.branch, conflict: null }); });
    });
    var C = [];
    for (var i = 0; i < B.length; i++) for (var j = i + 1; j < B.length; j++) {
      var a = B[i], b = B[j];
      if (a.day !== b.day || !(a.from < b.to && b.from < a.to)) continue;
      var span = { from: Math.max(a.from, b.from), to: Math.min(a.to, b.to) };
      if (a.room === b.room) { a.conflict = b.conflict = "room"; C.push({ type: "room", a: a, b: b, from: span.from, to: span.to }); }
      else if (a.doctor === b.doctor && a.branch !== b.branch) { a.conflict = b.conflict = "doctor"; C.push({ type: "doctor", a: a, b: b, from: span.from, to: span.to }); }
    }
    blockCache[orgId] = B; blockCache[orgId + ":c"] = C;
    return B;
  };
  D.conflicts = function (orgId) { D.blocks(orgId); return blockCache[orgId + ":c"]; };

  /* Appointments / queue */
  D.dayIndex = function (iso) { var p = iso.split("-"); return (new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 1) % 7; }; /* 0 = Sat */
  D.appointmentsOn = function (ctx, date) { return D.scoped("appointments", ctx, function (a) { return a.date === (date || D.today); }).sort(function (a, b) { return a.from - b.from; }); };
  var LIVE = { arrived: 1, waiting: 1, called: 1, inroom: 1 };
  D.queue = function (ctx, date) { return D.appointmentsOn(ctx, date).filter(function (a) { return a.status !== "cancelled"; }); };
  D.isLive = function (a) { return !!LIVE[a.status]; };
  D.patientAppointments = function (patientId) { return D.appointments.filter(function (a) { return a.patient === patientId; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.from - a.from; }); };
  D.patientInvoices = function (patientId) { return D.invoices.filter(function (i) { return i.patient === patientId; }); };

  /* Stock status. Returns { flags: ["low","exp"] | ["ok"] | ["dead"], days, short } */
  function monthEnd(ym) { var p = ym.split("-"); return new Date(+p[0], +p[1], 0); }
  function todayDate() { var p = D.today.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  D.daysTo = function (iso) { var t = iso.length === 7 ? monthEnd(iso) : (function () { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); })(); return Math.round((t - todayDate()) / 864e5); };
  D.stockStatus = function (item) {
    var days = D.daysTo(item.expiry), flags = [];
    if (days < 0) flags.push("dead");
    else { if (days <= 60) flags.push("exp"); if (item.qty < item.min) flags.push("low"); }
    if (!flags.length) flags.push("ok");
    return { flags: flags, days: days, short: Math.max(0, item.min - item.qty) };
  };
  /* devices per room (rooms screen "N devices" link) */
  D.devicesIn = function (roomId) { return D.equipment.filter(function (e) { return e.room === roomId; }); };

  /* ---------------- Document numbering (one series per branch) ----------------
     Invoice:  <org invPrefix>-<branch code>-<year>-<6 digits>   e.g. NMC-TOR-2026-003121
     Others:   <kind>-<branch code>-<year>-<6 digits>             e.g. CN-TOR-2026-000007, RCV-UNI-2026-000193
     The patient FILE number stays one sequence per org (no branch prefix). */
  function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
  D.branchCode = function (branchId) { var b = D.branch(branchId); return b ? b.code : String(branchId || "").toUpperCase(); };
  D.series = function (kind, branchId) { return kind + "-" + D.branchCode(branchId) + "-" + D.today.slice(0, 4) + "-"; };
  D.docNo = function (kind, branchId, seq) { return D.series(kind, branchId) + pad(seq, 6); };
  D.invoiceSeries = function (branchId) { var b = D.branch(branchId); return D.series(D.org(b.org).invPrefix, branchId); };
  D.invoiceNo = function (branchId, seq) { return D.invoiceSeries(branchId) + pad(seq, 6); };
  /* next free number in a series; `extra` = numbers created on the page (strings) */
  D.nextNo = function (prefix, extra) {
    var max = 0;
    D.invoices.forEach(function (i) {
      [i.no, i.creditNote && i.creditNote.no].forEach(function (no) { if (no && no.indexOf(prefix) === 0) max = Math.max(max, +no.slice(prefix.length) || 0); });
    });
    (extra || []).forEach(function (no) { if (no && no.indexOf(prefix) === 0) max = Math.max(max, +no.slice(prefix.length) || 0); });
    return prefix + pad(max + 1, 6);
  };
  D.nextInvoiceNo = function (branchId, extra) { return D.nextNo(D.invoiceSeries(branchId), extra); };

  /* ---------------- Formatting (lang = "ar" | "en") ---------------- */
  var AD = "٠١٢٣٤٥٦٧٨٩";
  D.fmt = {
    t: function (rec, lang) { return rec ? (lang === "en" ? rec.en : rec.ar) : ""; },
    num: function (n, lang) { var s = String(n); return lang === "en" ? s : s.replace(/\d/g, function (d) { return AD[d]; }); },
    /* money uses Latin digits in both languages (matches .t-money in the screens) */
    money: function (n) { return Number(n).toLocaleString("en-US"); },
    hour: function (h, lang) {
      var hh = Math.floor(h), mm = Math.round((h - hh) * 60), pm = hh >= 12, h12 = hh > 12 ? hh - 12 : hh;
      var s = h12 + (mm ? ":" + (mm < 10 ? "0" : "") + mm : "");
      return lang === "en" ? s + (pm ? " pm" : " am") : D.fmt.num(s, "ar") + (pm ? " م" : " ص");
    },
    range: function (a, b, lang) { return D.fmt.hour(a, lang) + "–" + D.fmt.hour(b, lang); },
    /* clock time with minutes, Arabic digits and ص/م in Arabic ("٥:٣٠ م", "٥:٠٠ م"; EN "5:30 pm"). x = 17.5 or "17:30" */
    clock: function (x, lang) {
      var h = typeof x === "string" ? (function (p) { return +p[0] + (+p[1] || 0) / 60; })(x.split(":")) : +x;
      if (!isFinite(h)) return "";
      var t = Math.round(h * 60), hh = Math.floor(t / 60) % 24, mm = t % 60, h12 = hh % 12 === 0 ? 12 : hh % 12, pm = hh >= 12;
      var s = h12 + ":" + (mm < 10 ? "0" : "") + mm;
      return lang === "en" ? s + (pm ? " pm" : " am") : D.fmt.num(s, "ar") + (pm ? " م" : " ص");
    },
    day: function (i, lang) { return D.fmt.t(D.days[i], lang); },
    date: function (iso) { var p = iso.split("-"); return (p[2] ? p[2] + "/" : "") + p[1] + "/" + p[0]; }, /* wrap in .t-ltr */
    /* "١٤ نوفمبر" / "14 Nov" (D.months is defined further down) */
    dayMonth: function (iso, lang) { var p = iso.split("-"); return D.fmt.num(+p[2], lang) + " " + D.fmt.t(D.months[+p[1] - 1], lang); },
    pct: function (n, lang) { return lang === "en" ? n + "%" : D.fmt.num(n, "ar") + "٪"; },
    /* counted nouns with Arabic number agreement: 1 "زيارة واحدة", 2 "زيارتين", 3-10 "٣ زيارات", 11+ "١٢ زيارة" */
    count: function (n, noun, lang) {
      var f = D.fmt.NOUNS[noun]; if (!f) return D.fmt.num(n, lang);
      if (lang === "en") return n + " " + (n === 1 ? f[4] : f[5]);
      return n === 1 ? f[0] : n === 2 ? f[1] : D.fmt.num(n, "ar") + " " + (n >= 3 && n <= 10 ? f[2] : f[3]);
    },
    NOUNS: {
      year: ["سنة واحدة", "سنتين", "سنين", "سنة", "year", "years"],
      month: ["شهر واحد", "شهرين", "شهور", "شهر", "month", "months"],
      week: ["أسبوع واحد", "أسبوعين", "أسابيع", "أسبوع", "week", "weeks"],
      day: ["يوم واحد", "يومين", "أيام", "يوم", "day", "days"],
      visit: ["زيارة واحدة", "زيارتين", "زيارات", "زيارة", "visit", "visits"],
      time: ["مرة واحدة", "مرتين", "مرات", "مرة", "time", "times"],
      vitals: ["مرة واحدة", "مرتين", "مرات", "مرة", "set of vitals", "sets of vitals"]
    }
  };

  buildInvoices();

  /* ---------------- Scheduling + clinical extras (merged from demo-data-ext.js) ----------------
     D.leaves (full or partial day), D.vitals (nurse readings; today's carry `appointment`),
     D.visits (past visit summaries), plus date/slot/ticket/initials helpers. */
  (function () {
    var F = D.fmt;

    /* ---------------- Dates ---------------- */
    function parse(iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
    function iso(d) { var m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x; }
    D.addDays = function (s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
    D.months = [
      { ar: "يناير", en: "Jan" }, { ar: "فبراير", en: "Feb" }, { ar: "مارس", en: "Mar" }, { ar: "أبريل", en: "Apr" }, { ar: "مايو", en: "May" }, { ar: "يونيو", en: "Jun" },
      { ar: "يوليو", en: "Jul" }, { ar: "أغسطس", en: "Aug" }, { ar: "سبتمبر", en: "Sep" }, { ar: "أكتوبر", en: "Oct" }, { ar: "نوفمبر", en: "Nov" }, { ar: "ديسمبر", en: "Dec" }
    ];
    /* "السبت ١٤ نوفمبر" / "Sat 14 Nov" (opts: { noDay, year }) */
    F.dateLong = function (s, lang, opts) {
      opts = opts || {};
      var d = parse(s), m = D.months[d.getMonth()];
      var out = (opts.noDay ? "" : F.day(D.dayIndex(s), lang) + " ") + F.num(d.getDate(), lang) + " " + F.t(m, lang);
      return out + (opts.year ? " " + F.num(d.getFullYear(), lang) : "");
    };
    /* 17.5 -> "17:30" for <input type=time> and URLs */
    F.hhmm = function (h) { var hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60); return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm; };
    F.fromHHMM = function (s) { if (!s) return null; var p = s.split(":"); return +p[0] + (+p[1] || 0) / 60; };

    /* ---------------- Leaves ----------------
       hours: null = full day(s); otherwise { from, to } on every date in the range.
       past: true + doneAr/En = a closed leave kept for history. */
    D.leaves = [
      { id: "lv1", org: "selim", doctor: "s-ahmed", from: "2026-11-15", to: "2026-11-15", hours: { from: 10, to: 12 },
        ar: "مؤتمر طبي، القاهرة", en: "Medical conference, Cairo" },
      { id: "lv2", org: "selim", doctor: "s-ahmed", from: "2026-12-24", to: "2026-12-26", hours: null, ar: "سفر", en: "Travel" },
      { id: "lv3", org: "selim", doctor: "s-ahmed", from: "2026-10-01", to: "2026-10-01", hours: null, ar: "ظرف شخصي", en: "Personal",
        past: true, doneAr: "انتهت · ٣ اتنقلوا", doneEn: "Past · 3 moved" },
      { id: "lv4", org: "selim", doctor: "s-noha", from: "2026-11-18", to: "2026-11-18", hours: null, ar: "ظرف شخصي", en: "Personal" },
      { id: "lv5", org: "nile", doctor: "n-ahmed", from: "2026-11-15", to: "2026-11-15", hours: { from: 17, to: 19 },
        ar: "مؤتمر طبي، القاهرة", en: "Medical conference, Cairo" },
      { id: "lv6", org: "nile", doctor: "n-marwa", from: "2026-11-17", to: "2026-11-17", hours: null, ar: "إجازة عارضة", en: "Casual leave" },
      { id: "lv7", org: "nile", doctor: "n-heba", from: "2026-11-16", to: "2026-11-16", hours: { from: 16, to: 18 }, ar: "عملية في مستشفى تاني", en: "Surgery at another hospital" }
    ];
    D.leavesOf = function (doctorId) { return D.leaves.filter(function (l) { return l.doctor === doctorId; }).sort(function (a, b) { return a.from < b.from ? -1 : 1; }); };
    /* the leave covering doctor+date (and hour h, if given) */
    D.leaveAt = function (doctorId, s, h) {
      return D.leaves.filter(function (l) {
        if (l.doctor !== doctorId || s < l.from || s > l.to) return false;
        return h == null || !l.hours || (h >= l.hours.from && h < l.hours.to);
      })[0] || null;
    };
    /* live appointments of the doctor that fall inside a leave */
    D.inLeave = function (l) {
      return D.appointments.filter(function (a) {
        return a.doctor === l.doctor && a.date >= l.from && a.date <= l.to && a.status !== "cancelled" &&
          (!l.hours || (a.from >= l.hours.from && a.from < l.hours.to));
      }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.from - b.from; });
    };

    /* ---------------- Slots ----------------
       Booking grid uses 30-min slots; patients per slot = 30 / main service minutes. */
    D.slotLen = 30;
    D.slotPer = function (doctorId) {
      var d = D.doctor(doctorId), s = d && D.mainService(d.org, d.sp[0]);
      return Math.max(1, Math.floor(D.slotLen / (s ? s.minutes : 30)));
    };
    /* shifts of a doctor on a date, optionally limited to branch ids */
    D.shiftsOn = function (doctorId, s, branches) {
      var di = D.dayIndex(s);
      return D.shiftsOf(doctorId).filter(function (x) { return x.days.indexOf(di) > -1 && (!branches || branches.indexOf(x.branch) > -1); })
        .sort(function (a, b) { return a.from - b.from; });
    };
    /* true when the dataset has real appointments for that org + date */
    D.hasDay = function (orgId, s) { return D.appointments.some(function (a) { return a.org === orgId && a.date === s; }); };
    /* Retired: availability is never synthetic any more. Every busy slot is a real appointment (the two weeks
       ahead are materialised as g- appointments below), so this always returns 0. Kept for older callers. */
    D.demoLoad = function () { return 0; };
    /* booked (not cancelled) count in one 30-min slot, from the real appointments only */
    D.slotLoad = function (doctorId, s, h) {
      return D.appointments.filter(function (a) { return a.doctor === doctorId && a.date === s && a.status !== "cancelled" && a.from >= h && a.from < h + D.slotLen / 60; }).length;
    };

    /* ---------------- Queue ticket = doctor code + arrival number in that doctor's queue ----------------
       e.g. "MS-3" = 3rd patient who arrived for Dr. Mona El-Sherif today. */
    D.ticket = function (a) {
      if (!a || !a.queueNo) return "—";
      var d = D.doctor(a.doctor);
      return (d && d.code ? d.code : String(a.room || "")) + "-" + a.queueNo;
    };
    D.initials = function (rec, lang) {
      var w = F.t(rec, lang).replace(/^(د\.|Dr\.)\s*/, "").split(/\s+/);
      return (w[0] ? w[0].charAt(0) : "") + (w[1] ? (lang === "en" ? "" : " ") + w[1].charAt(0) : "");
    };
    /* doctor who last saw the patient (live/finished visit, else last invoice) */
    D.lastDoctor = function (patientId) {
      var seen = { done: 1, inroom: 1, called: 1, waiting: 1, arrived: 1 };
      var a = D.patientAppointments(patientId).filter(function (x) { return seen[x.status] && x.date <= D.today; })[0];
      if (a) return a.doctor;
      var inv = D.patientInvoices(patientId).sort(function (x, y) { return x.date < y.date ? 1 : -1; })[0];
      return inv ? inv.doctor : null;
    };

    /* ---------------- Vitals (nurse readings) ----------------
       by = staff member id (nurse) or doctor id. bp = [systolic, diastolic]. Keys = D.vitalDefs.
       appointment = the visit's appointment (today's readings are sent to the doctor);
       visit = the D.visits row the reading belongs to (history). */
    D.vitals = [
      /* today, sent to the doctor */
      { id: "v1", org: "selim", patient: "s-p10", appointment: "s-a8", date: D.today, at: 17.1, by: "m-s-samar", bp: [118, 76], pulse: 78, temp: 36.8, spo2: 99, weight: 64, itch: 3, bsaPct: 2 },
      { id: "v2", org: "nile", patient: "n-p12", appointment: "n-a11", date: D.today, at: 17.3, by: "m-n-amal", bp: [150, 95], pulse: 88, temp: 37.1, spo2: 98, weight: 80, glucose: 212, glType: "random",
        note: { ar: "صداع من ٣ أيام، بيقول نسي دوا الضغط مرتين الأسبوع ده.", en: "Headache for 3 days, says he missed his BP tablets twice this week." } },
      { id: "v3", org: "nile", patient: "n-p5", appointment: "n-a7", date: D.today, at: 16.9, by: "m-n-amal", temp: 38.6, spo2: 97, weight: 16 },
      { id: "v4", org: "nile", patient: "n-p4", appointment: "n-a10", date: D.today, at: 17.1, by: "m-n-amal", bp: [126, 82], pulse: 92, temp: 37.4, spo2: 96, weight: 88 },
      { id: "v5", org: "nile", patient: "n-p9", appointment: "n-a18", date: D.today, at: 16.9, by: "n-heba", bp: [112, 70], pulse: 84, weight: 68 },
      { id: "v20", org: "nile", patient: "n-p33", appointment: "n-a32", date: D.today, at: 16.95, by: "m-n-amal", bp: [128, 80], pulse: 112, rhythm: "regular", weight: 67.5, height: 164, spo2: 99 },
      { id: "v21", org: "nile", patient: "n-p23", appointment: "n-a33", date: D.today, at: 17.2, by: "m-n-amal", bp: [132, 78], pulse: 74, rhythm: "regular", weight: 73.8, edema: 2, glucose: 148, glType: "random", spo2: 95,
        note: { ar: "تورم القدمين زاد من أسبوع، بينهج على السلم.", en: "Ankle swelling worse for a week, breathless on stairs." } },
      { id: "v22", org: "nile", patient: "n-p27", appointment: "n-a36", date: D.today, at: 17.4, by: "m-n-amal", pain: 3, rom: 120, weight: 93, bp: [134, 82], pulse: 76 },
      { id: "v23", org: "nile", patient: "n-p32", appointment: "n-a37", date: D.today, at: 16.9, by: "m-n-amal", pain: 7, weight: 59, height: 165, bp: [118, 74], pulse: 92,
        note: { ar: "اتلوى كاحلها الشمال في التمرين، مش قادرة تدوس عليه.", en: "Twisted her left ankle at training, cannot bear weight." } },
      { id: "v24", org: "nile", patient: "n-p10", appointment: "n-a40", date: D.today, at: 16.95, by: "m-n-shahd", glucose: 176, glType: "random", weight: 90.6, waist: 97, height: 172, bp: [126, 80], pulse: 80 },
      { id: "v26", org: "nile", patient: "n-p31", appointment: "n-a45", date: D.today, at: 17.1, by: "m-n-shahd", vaR: 0.6, vaL: 0.3, iopR: 17, iopL: 16, glucose: 214, glType: "random", bp: [148, 90] },
      { id: "v27", org: "nile", patient: "n-p13", appointment: "n-a21", date: D.today, at: 16.95, by: "m-n-shahd", bp: [128, 82], pulse: 96, pain: 6,
        note: { ar: "اتقاس قبل البنج: الضغط والنبض مناسبين.", en: "Checked before the local anaesthetic: BP and pulse fine." } },
      { id: "v28", org: "nile", patient: "n-p19", appointment: "n-a19", date: D.today, at: 17.45, by: "m-n-shahd", weight: 77.4, bp: [146, 94], pulse: 92, sfh: 33, fhr: 142, urineProt: "+", urineGlu: "neg", edema: 1,
        note: { ar: "صداع خفيف من امبارح، مفيش زغللة.", en: "Mild headache since yesterday, no blurred vision." } },
      { id: "v29", org: "mona", patient: "m-p1", appointment: "m-a6", date: D.today, at: 17.2, by: "m-m-rania", weight: 3.85, height: 53, lenMethod: "length", hc: 36.5, temp: 37, tempSite: "axillary", pulse: 146, rr: 46, spo2: 98 },
      { id: "v30", org: "mona", patient: "m-p3", appointment: "m-a5", date: D.today, at: 16.95, by: "m-m-rania", weight: 11.21, height: 83.6, lenMethod: "length", hc: 47.7, temp: 37.6, tempSite: "tympanic", pulse: 118, rr: 30, spo2: 98 },
      { id: "v32", org: "mona", patient: "m-p10", appointment: "m-a7", date: D.today, at: 17.45, by: "m-m-rania", weight: 8.9, temp: 38.4, tempSite: "tympanic", pulse: 140, rr: 36, spo2: 97,
        note: { ar: "سخونية من امبارح وبترضع أقل.", en: "Fever since yesterday, feeding less." } },
      /* history */
      { id: "v10", org: "nile", patient: "n-p12", appointment: null, visit: "vs2", date: "2026-10-03", by: "m-n-amal", bp: [140, 90], pulse: 84, weight: 81, height: 168, glucose: 236, glType: "random" },
      { id: "v11", org: "nile", patient: "n-p12", appointment: null, date: "2026-09-14", by: "n-ahmed", bp: [130, 85], pulse: 80, weight: 82, glucose: 188, glType: "random" },
      { id: "v12", org: "selim", patient: "s-p8", appointment: null, visit: "vs3", date: "2026-10-12", by: "m-s-samar", bp: [110, 70], pulse: 76, weight: 61, height: 162 },
      { id: "v13", org: "nile", patient: "n-p17", appointment: null, visit: "vs8", date: "2026-10-04", by: "m-n-amal", temp: 37, tempSite: "tympanic", weight: 14.5, height: 96, lenMethod: "height" },
      { id: "v15", org: "selim", patient: "s-p5", appointment: null, visit: "vs5", date: "2026-10-03", by: "m-s-samar", temp: 37.8, weight: 18, height: 108, lenMethod: "height" },
      { id: "v17", org: "selim", patient: "s-p10", appointment: null, visit: "vs4", date: "2026-10-05", by: "m-s-samar", itch: 8, bsaPct: 6, weight: 65 },
      { id: "v16", org: "nile", patient: "n-p18", appointment: null, visit: "vs7", date: "2026-10-06", by: "m-n-amal", bp: [135, 85], pulse: 76, weight: 90, height: 175 }
    ];
    D.vitalsOf = function (patientId) { return D.vitals.filter(function (v) { return v.patient === patientId; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0); }); };
    D.vitalsFor = function (apptId) { return D.vitals.filter(function (v) { return v.appointment === apptId; })[0] || null; };
    /* name of whoever took a reading */
    D.byName = function (id, lang) {
      var d = D.doctor(id); if (d) return lang === "en" ? d.shortEn : d.shortAr;
      var m = D.member(id); if (!m) return "";
      var first = F.t(m, lang).split(/\s+/)[0];
      return m.grants.some(function (g) { return g.role === "nurse"; }) ?(lang === "en" ? "Nurse " + first : "الممرضة " + first) : first;
    };

    /* ---------------- Past visits (doctor's summary) ---------------- */
    D.visits = [
      { id: "vs1", org: "nile", branch: "gam", patient: "n-p12", doctor: "n-yasser", date: "2026-11-01", dx: { ar: "كشف أسنان دوري", en: "Routine dental check" }, plan: { ar: "تنضيف جير", en: "Scaling" } },
      { id: "vs2", org: "nile", branch: "tor", patient: "n-p12", doctor: "n-ahmed", date: "2026-10-03", dx: { ar: "ضغط مرتفع (I10) + سكر نوع ٢ (E11)", en: "Essential hypertension (I10) + type 2 diabetes (E11)" },
        plan: { ar: "كونكور ٥ مجم مرة يوميًا، تحليل سكر تراكمي الزيارة الجاية", en: "Concor 5 mg once daily, HbA1c next visit" } },
      { id: "vs3", org: "selim", branch: "main", patient: "s-p8", doctor: "s-noha", date: "2026-10-12", dx: { ar: "حب شباب (L70)", en: "Acne vulgaris (L70)" }, plan: { ar: "كريم موضعي بالليل، مراجعة بعد ٤ أسابيع", en: "Topical cream at night, review in 4 weeks" } },
      { id: "vs4", org: "selim", branch: "main", patient: "s-p10", doctor: "s-noha", date: "2026-10-05", dx: { ar: "التهاب جلد تلامسي (L25)", en: "Contact dermatitis (L25)" }, plan: { ar: "كريم كورتيزون خفيف أسبوع", en: "Mild steroid cream for one week" } },
      { id: "vs5", org: "selim", branch: "main", patient: "s-p5", doctor: "s-noha", date: "2026-10-03", dx: { ar: "إكزيما أطفال (L20)", en: "Childhood eczema (L20)" }, plan: { ar: "مرطب مرتين يوميًا", en: "Emollient twice daily" } },
      { id: "vs6", org: "nile", branch: "tor", patient: "n-p4", doctor: "n-ahmed", date: "2026-11-10", dx: { ar: "التهاب شعبي حاد (J20)", en: "Acute bronchitis (J20)" }, plan: { ar: "مضاد حيوي ٥ أيام، متابعة خلال ١٠ أيام", en: "Antibiotic for 5 days, follow-up within 10 days" } },
      { id: "vs7", org: "nile", branch: "tor", patient: "n-p18", doctor: "n-ahmed", date: "2026-10-06", dx: { ar: "التهاب معدة (K29)", en: "Gastritis (K29)" }, plan: { ar: "مضاد حموضة ٤ أسابيع", en: "Acid reducer for 4 weeks" } },
      { id: "vs8", org: "nile", branch: "tor", patient: "n-p17", doctor: "n-marwa", date: "2026-10-04", dx: { ar: "متابعة نمو", en: "Growth check" }, plan: { ar: "نقط فيتامين د", en: "Vitamin D drops" } },
      { id: "vs10", org: "nile", branch: "gam", patient: "n-p16", doctor: "n-yasser", date: "2026-11-07", dx: { ar: "تسوس ضرس سفلي", en: "Caries, lower molar" }, plan: { ar: "خلع مخطط", en: "Extraction planned" } }
    ];

    /* ---------------- Visit history (visits + their readings + their appointments) ----------------
       Row: [id, patient, doctor, branch, date, hour, vitals | null, dx [ar, en], plan [ar, en], opts]
       opts: { by: who took the readings, appt: existing appointment id (today / yesterday), v: existing vitals id }.
       Child growth values were computed from the WHO growth standards (length/height, weight, head
       circumference at chosen z-scores) so the curves are physiologically plausible. */
    var HX = [
      ["m1", "m-p1", "m-mona", "msh", "2026-10-31", 13, {weight: 3.33, height: 50.8, lenMethod: "length", hc: 35.2, temp: 36.9, tempSite: "axillary", pulse: 142, rr: 44, spo2: 98}, ["كشف حديث ولادة - صفرا خفيفة", "Newborn check - mild jaundice"], ["رضاعة كل ٢-٣ ساعات، شمس الصبح، متابعة بعد أسبوعين", "Feed every 2-3 h, review in 2 weeks"], {by: "m-m-rania"}],
      ["m2a", "m-p2", "m-mona", "msh", "2026-07-28", 13, {weight: 3.72, height: 51.6, lenMethod: "length", hc: 35.2, temp: 36.8, tempSite: "axillary", pulse: 140, rr: 42}, ["كشف أسبوعين", "Two-week check"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m2b", "m-p2", "m-mona", "msh", "2026-08-15", 13.5, {weight: 4.24, height: 54.3, lenMethod: "length", hc: 36.6, temp: 36.9, tempSite: "axillary", pulse: 138}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m2c", "m-p2", "m-mona", "msh", "2026-09-14", 14, {weight: 4.86, height: 57.5, lenMethod: "length", hc: 38.3, temp: 37, tempSite: "axillary", pulse: 136}, ["متابعة نمو - الوزن بطيء شوية", "Growth check - weight gain slowing"], ["مراجعة طريقة الرضاعة، وزن بعد شهر", "Review feeding technique, weigh in 1 month"], {by: "m-m-rania"}],
      ["m2d", "m-p2", "m-mona", "msh", "2026-10-14", 14.5, {weight: 5.2, height: 60.1, lenMethod: "length", hc: 39.5, temp: 36.8, tempSite: "axillary", pulse: 134}, ["بطء زيادة الوزن (R62.51)", "Poor weight gain (R62.51)"], ["رضعة صناعية مكملة بعد الطبيعي، تحليل بول", "Formula top-up after breastfeeds, urine test"], {by: "m-m-rania"}],
      ["m2e", "m-p2", "m-mona", "msh", "2026-11-14", 13, {weight: 5.45, height: 62.3, lenMethod: "length", hc: 40.5, temp: 36.9, tempSite: "axillary", pulse: 132, rr: 38, spo2: 99}, ["الوزن نزل خطين على المنحنى", "Weight has crossed two centile lines"], ["تحويل لاستشاري تغذية أطفال، متابعة بعد أسبوع", "Refer to paediatric dietitian, review in 1 week"], {by: "m-m-rania", appt: "m-a1"}],
      ["m3a", "m-p3", "m-mona", "msh", "2025-05-22", 13, {weight: 3.88, height: 52.3, lenMethod: "length", hc: 35.5, temp: 36.8, tempSite: "axillary", pulse: 140}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m3b", "m-p3", "m-mona", "msh", "2025-05-29", 13.5, {weight: 4.14, height: 53.4, lenMethod: "length", hc: 36.2, temp: 36.9, tempSite: "axillary", pulse: 139}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m3c", "m-p3", "m-mona", "msh", "2025-06-13", 14, {weight: 4.7, height: 55.8, lenMethod: "length", hc: 37.5, temp: 37, tempSite: "axillary", pulse: 138}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m3d", "m-p3", "m-mona", "msh", "2025-07-14", 14.5, {weight: 5.85, height: 59.6, lenMethod: "length", hc: 39.4, temp: 36.7, tempSite: "axillary", pulse: 137}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m3e", "m-p3", "m-mona", "msh", "2025-08-13", 15, {weight: 6.65, height: 62.5, lenMethod: "length", hc: 40.8, temp: 36.9, tempSite: "axillary", pulse: 135}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["رضاعة طبيعية، فيتامين د ٤٠٠ وحدة يوميًا", "Breastfeeding, vitamin D 400 IU daily"], {by: "m-m-rania"}],
      ["m3f", "m-p3", "m-mona", "msh", "2025-09-13", 15.5, {weight: 7.29, height: 65, lenMethod: "length", hc: 41.9, temp: 38.4, tempSite: "axillary", pulse: 134}, ["حرارة بعد التطعيم", "Post-vaccine fever"], ["خافض حرارة بالوزن عند اللزوم", "Weight-based antipyretic as needed"], {by: "m-m-rania"}],
      ["m3g", "m-p3", "m-mona", "msh", "2025-10-13", 13, {weight: 7.79, height: 67, lenMethod: "length", hc: 42.9, temp: 36.8, tempSite: "axillary", pulse: 132}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["أكل بيتي متنوع، تطعيمات في ميعادها", "Varied home food, vaccines on schedule"], {by: "m-m-rania"}],
      ["m3h", "m-p3", "m-mona", "msh", "2025-11-13", 13.5, {weight: 8.21, height: 68.8, lenMethod: "length", hc: 43.6, temp: 36.9, tempSite: "tympanic", pulse: 130}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["أكل بيتي متنوع، تطعيمات في ميعادها", "Varied home food, vaccines on schedule"], {by: "m-m-rania"}],
      ["m3i", "m-p3", "m-mona", "msh", "2026-02-12", 14, {weight: 9.19, height: 73.1, lenMethod: "length", hc: 45.3, temp: 37.1, tempSite: "tympanic", pulse: 126}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["أكل بيتي متنوع، تطعيمات في ميعادها", "Varied home food, vaccines on schedule"], {by: "m-m-rania"}],
      ["m3j", "m-p3", "m-mona", "msh", "2026-05-14", 14.5, {weight: 9.93, height: 77, lenMethod: "length", hc: 46.4, temp: 36.8, tempSite: "tympanic", pulse: 121}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["أكل بيتي متنوع، تطعيمات في ميعادها", "Varied home food, vaccines on schedule"], {by: "m-m-rania"}],
      ["m3k", "m-p3", "m-mona", "msh", "2026-08-14", 15, {weight: 10.6, height: 80.4, lenMethod: "length", hc: 47.1, temp: 38.9, tempSite: "tympanic", pulse: 116}, ["التهاب لوز صديدي (J03.9)", "Acute tonsillitis (J03.9)"], ["مضاد حيوي شراب ١٠ أيام بالوزن", "Weight-based antibiotic syrup for 10 days"], {by: "m-m-rania"}],
      ["m3l", "m-p3", "m-mona", "msh", "2026-10-13", 15.5, {weight: 11.01, height: 82.5, lenMethod: "length", hc: 47.5, temp: 36.9, tempSite: "tympanic", pulse: 113}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["أكل بيتي متنوع، تطعيمات في ميعادها", "Varied home food, vaccines on schedule"], {by: "m-m-rania"}],
      ["m4a", "m-p4", "m-mona", "msh", "2026-06-02", 13, {weight: 2.51, height: 46.5, lenMethod: "length", hc: 32.7, temp: 36.7, tempSite: "axillary", pulse: 152, rr: 48, spo2: 97}, ["متابعة مبتسرة بعد الحضانة", "Preterm follow-up after NICU"], ["حديد وفيتامين د، لبن مبتسرين", "Iron and vitamin D, preterm formula"], {by: "m-m-rania"}],
      ["m4b", "m-p4", "m-mona", "msh", "2026-07-04", 13.5, {weight: 2.96, height: 48.5, lenMethod: "length", hc: 33.9, temp: 36.8, tempSite: "axillary", pulse: 148}, ["متابعة نمو - مبتسرة", "Growth check - preterm"], ["نفس العلاج، فحص قاع عين", "Same treatment, eye screening"], {by: "m-m-rania"}],
      ["m4c", "m-p4", "m-mona", "msh", "2026-08-18", 14, {weight: 4.39, height: 54.7, lenMethod: "length", hc: 37.4, temp: 36.9, tempSite: "axillary", pulse: 144}, ["متابعة نمو وتطعيمات", "Well-baby check and vaccines"], ["تطعيمات بالسن الحقيقي، النمو بالسن المصحح", "Vaccines by actual age, growth by corrected age"], {by: "m-m-rania"}],
      ["m4d", "m-p4", "m-mona", "msh", "2026-10-03", 14.5, {weight: 5.63, height: 59.3, lenMethod: "length", hc: 39.5, temp: 36.8, tempSite: "axillary", pulse: 138, spo2: 99}, ["لحاق نمو كويس", "Good catch-up growth"], ["إدخال أكل مهروس على السن المصحح ٦ شهور", "Start purees at corrected age 6 months"], {by: "m-m-rania"}],
      ["m5a", "m-p5", "m-mona", "msh", "2025-11-09", 13, {weight: 26.6, height: 118.9, lenMethod: "height", bp: [104, 66], pulse: 92, temp: 36.9, waist: 66}, ["زيادة وزن (E66.9)", "Overweight (E66.9)"], ["نظام أكل للأسرة كلها، ساعة لعب يوميًا", "Family eating plan, one hour of play daily"], {by: "m-m-rania"}],
      ["m5b", "m-p5", "m-mona", "msh", "2026-03-11", 13.5, {weight: 28, height: 120.9, lenMethod: "height", bp: [106, 68], pulse: 90, temp: 36.8, waist: 68}, ["سمنة أطفال (E66.9)", "Childhood obesity (E66.9)"], ["تقليل العصاير والسكريات، متابعة بعد ٤ شهور", "Cut juice and sweets, review in 4 months"], {by: "m-m-rania"}],
      ["m5c", "m-p5", "m-mona", "msh", "2026-07-11", 14, {weight: 29.7, height: 123.1, lenMethod: "height", bp: [108, 70], pulse: 94, temp: 37, waist: 70}, ["سمنة أطفال - بتزيد", "Childhood obesity - rising"], ["تحليل سكر صايم ودهون، تحويل تغذية", "Fasting glucose and lipids, dietitian referral"], {by: "m-m-rania"}],
      ["m5d", "m-p5", "m-mona", "msh", "2026-11-10", 14.5, {weight: 31.4, height: 125.1, lenMethod: "height", bp: [112, 72], pulse: 92, temp: 36.9, waist: 72}, ["سمنة أطفال - BMI فوق +٢", "Childhood obesity - BMI above +2 SD"], ["نتايج التحاليل طبيعية، نفس الخطة", "Results normal, same plan"], {by: "m-m-rania"}],
      ["m6a", "m-p6", "m-mona", "msh", "2026-06-06", 13, {weight: 51.1, height: 158.3, lenMethod: "height", bp: [108, 68], pulse: 82, temp: 36.8}, ["أنيميا نقص حديد (D50.9)", "Iron-deficiency anaemia (D50.9)"], ["حديد ٣ شهور، تحليل صورة دم بعدها", "Iron for 3 months, then CBC"], {by: "m-m-rania"}],
      ["m6b", "m-p6", "m-mona", "msh", "2026-11-13", 13.5, {weight: 52.5, height: 159.3, lenMethod: "height", bp: [110, 70], pulse: 78, temp: 36.7}, ["متابعة أنيميا - اتحسنت", "Anaemia follow-up - improved"], ["وقف الحديد، أكل غني بالحديد", "Stop iron, iron-rich diet"], {by: "m-m-rania", appt: "m-y3"}],
      ["m7a", "m-p7", "m-mona", "msh", "2026-10-20", 13, {weight: 12.2, height: 89.2, lenMethod: "height", temp: 38.1, tempSite: "tympanic", pulse: 120, rr: 28}, ["نزلة معوية (A09)", "Gastroenteritis (A09)"], ["محلول جفاف، أكل خفيف", "ORS, light diet"], {by: "m-m-rania"}],
      ["m8a", "m-p8", "m-mona", "msh", "2026-08-12", 13.5, {weight: 7.6, height: 66.5, lenMethod: "length", hc: 42.6, temp: 37.0, tempSite: "axillary", pulse: 130, rr: 34, spo2: 98}, ["متابعة ٦ شهور + تطعيمات الشهر السادس", "6-month check + 6-month vaccines"], ["بداية الأكل البيتي، فيتامين د", "Start home food, vitamin D"], {by: "m-m-rania"}],
      ["m9a", "m-p9", "m-mona", "msh", "2026-09-26", 13, {weight: 16.5, height: 104, lenMethod: "height", temp: 37.4, tempSite: "tympanic", pulse: 112, rr: 32, spo2: 94}, ["ربو شعبي - نوبة خفيفة (J45.9)", "Asthma - mild attack (J45.9)"], ["جلسة نيبولايزر، بخاخة بالفاصل", "Nebuliser, inhaler with spacer"], {by: "m-m-rania"}],
      ["m9b", "m-p9", "m-mona", "msh", "2026-11-14", 14, {weight: 16.8, height: 104.9, lenMethod: "height", temp: 36.9, tempSite: "tympanic", pulse: 104, rr: 24, spo2: 98}, ["متابعة ربو - مستقر", "Asthma follow-up - stable"], ["بخاخة وقائية، خطة نوبة مكتوبة للأهل", "Preventer inhaler, written attack plan"], {by: "m-m-rania", appt: "m-a3"}],
      ["m12a", "m-p12", "m-mona", "msh", "2026-11-13", 13, {weight: 10.23, height: 83.1, lenMethod: "length", hc: 46.4, temp: 36.8, tempSite: "tympanic", pulse: 118}, ["متابعة توأم - نمو كويس", "Twin follow-up - growing well"], ["تطعيم سنة ونص في ميعاده", "18-month vaccine on time"], {by: "m-m-rania", appt: "m-y1"}],
      ["m13a", "m-p13", "m-mona", "msh", "2026-11-13", 13, {weight: 9.87, height: 82.5, lenMethod: "length", hc: 46.2, temp: 36.9, tempSite: "tympanic", pulse: 120}, ["متابعة توأم - الوزن أقل من أختها", "Twin follow-up - lighter than her sister"], ["وجبة زيادة في اليوم، متابعة بعد شهرين", "One extra meal daily, review in 2 months"], {by: "m-m-rania", appt: "m-y2"}],
      ["n35a", "n-p35", "n-marwa", "tor", "2026-06-20", 15, {weight: 11.6, height: 84, lenMethod: "length", temp: 36.9, tempSite: "tympanic", pulse: 112, hc: 47.8}, ["متابعة نمو", "Growth check"], ["تطعيم سنة ونص", "18-month vaccine"], {by: "m-n-amal"}],
      ["n35b", "n-p35", "n-marwa", "tor", "2026-10-17", 15, {weight: 12.4, height: 87.6, lenMethod: "length", temp: 38.2, tempSite: "tympanic", pulse: 126, hc: 48.3}, ["التهاب أذن وسطى (H66.9)", "Acute otitis media (H66.9)"], ["مضاد حيوي شراب بالوزن، خافض حرارة", "Weight-based antibiotic, antipyretic"], {by: "m-n-amal"}],
      ["n23a", "n-p23", "n-ahmed", "tor", "2024-12-07", 17.5, {bp: [158, 92], pulse: 76, weight: 79.5, height: 168, glucose: 210, glType: "random", edema: 0, spo2: 96}, ["ضغط + سكر نوع ٢ + قصور كلى مزمن مرحلة ٣أ", "HTN + type 2 diabetes + CKD stage 3a"], ["أملوديبين ٥، ميتفورمين ٥٠٠ مرتين", "Amlodipine 5 mg, metformin 500 mg twice daily"], {by: "m-n-amal"}],
      ["n23b", "n-p23", "n-ahmed", "gam", "2025-02-08", 17.5, {bp: [150, 88], pulse: 78, weight: 79, height: 168, glucose: 188, glType: "random", edema: 0, spo2: 96}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {by: "m-n-shahd"}],
      ["n23c", "n-p23", "n-ahmed", "tor", "2025-04-12", 17.5, {bp: [146, 86], pulse: 80, weight: 78.6, height: 168, glucose: 176, glType: "random", edema: 0, spo2: 96}, ["متابعة - الكرياتينين بيزيد", "Follow-up - creatinine rising"], ["تقليل الميتفورمين، تحليل وظائف كلى بعد شهرين", "Reduce metformin, kidney function in 2 months"], {by: "m-n-amal"}],
      ["n23d", "n-p23", "n-ahmed", "gam", "2025-06-14", 17.5, {bp: [148, 88], pulse: 82, weight: 78, height: 168, glucose: 194, glType: "random", edema: 1, spo2: 96}, ["تورم بسيط في القدمين", "Mild ankle oedema"], ["تقليل الملح، رفع الرجلين", "Less salt, raise legs"], {by: "m-n-shahd"}],
      ["n23e", "n-p23", "n-ahmed", "tor", "2025-08-09", 17.5, {bp: [142, 84], pulse: 76, weight: 77.4, height: 168, glucose: 168, glType: "random", edema: 0, spo2: 96}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {by: "m-n-amal"}],
      ["n23f", "n-p23", "n-ahmed", "gam", "2025-10-11", 17.5, {bp: [140, 84], pulse: 78, weight: 77, height: 168, glucose: 172, glType: "random", edema: 1, spo2: 96}, ["قصور كلى مزمن مرحلة ٣أ (N18.31)", "CKD stage 3a (N18.31)"], ["إضافة مثبط SGLT2، تحليل زلال البول", "Add SGLT2 inhibitor, urine albumin test"], {by: "m-n-shahd"}],
      ["n23g", "n-p23", "n-ahmed", "tor", "2025-12-13", 17.5, {bp: [144, 86], pulse: 80, weight: 76.8, height: 168, glucose: 182, glType: "random", edema: 1, spo2: 96}, ["متابعة - زلال في البول زاد", "Follow-up - albuminuria rising"], ["تحويل كلى للمتابعة", "Nephrology referral"], {by: "m-n-amal"}],
      ["n23h", "n-p23", "n-ahmed", "gam", "2026-02-14", 17.5, {bp: [138, 82], pulse: 82, weight: 76.1, height: 168, glucose: 160, glType: "random", edema: 1, spo2: 96}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {by: "m-n-shahd"}],
      ["n23i", "n-p23", "n-ahmed", "tor", "2026-04-11", 17.5, {bp: [136, 80], pulse: 76, weight: 75.6, height: 168, glucose: 158, glType: "random", edema: 1, spo2: 96}, ["قصور كلى مرحلة ٣ب (N18.32)", "CKD stage 3b (N18.32)"], ["وقف الميتفورمين، جرعات الأدوية على الكلى", "Stop metformin, renally dosed drugs"], {by: "m-n-amal"}],
      ["n23j", "n-p23", "n-tarek", "tor", "2026-06-13", 17.5, {bp: [142, 82], pulse: 78, weight: 75, height: 168, glucose: 174, glType: "random", edema: 2, spo2: 96}, ["تورم القدمين - تقييم قلب", "Ankle oedema - cardiac review"], ["إيكو على القلب", "Echocardiogram"], {by: "m-n-amal"}],
      ["n23k", "n-p23", "n-ahmed", "tor", "2026-08-08", 17.5, {bp: [138, 80], pulse: 80, weight: 74.6, height: 168, glucose: 166, glType: "random", edema: 1, spo2: 96}, ["متابعة الكلى والضغط", "Kidney and BP follow-up"], ["نفس العلاج، تحليل كل ٣ شهور", "Same treatment, labs every 3 months"], {by: "m-n-amal"}],
      ["n23l", "n-p23", "n-ahmed", "gam", "2026-11-07", 17.5, {bp: [134, 78], pulse: 82, weight: 74, height: 168, glucose: 152, glType: "random", edema: 2, spo2: 96}, ["قصور كلى مرحلة ٣ب - eGFR بينزل", "CKD stage 3b - eGFR falling"], ["تحويل كلى عاجل، تعديل جرعات", "Urgent nephrology review, adjust doses"], {by: "m-n-shahd"}],
      ["n12a", "n-p12", "n-ahmed", "tor", "2025-12-06", 18, {bp: [138, 88], pulse: 80, weight: 83.5, glucose: 196, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12b", "n-p12", "n-ahmed", "gam", "2026-01-17", 18, {bp: [142, 90], pulse: 80, weight: 83, glucose: 204, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12c", "n-p12", "n-ahmed", "tor", "2026-03-07", 18, {bp: [136, 86], pulse: 80, weight: 82.6, glucose: 188, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12d", "n-p12", "n-ahmed", "gam", "2026-04-25", 18, {bp: [134, 84], pulse: 80, weight: 82.4, glucose: 182, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12e", "n-p12", "n-ahmed", "tor", "2026-06-13", 18, {bp: [140, 88], pulse: 80, weight: 82.8, glucose: 214, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12f", "n-p12", "n-ahmed", "gam", "2026-07-25", 18, {bp: [132, 84], pulse: 80, weight: 82, glucose: 176, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12g", "n-p12", "n-tarek", "tor", "2026-08-29", 18, {bp: [136, 86], pulse: 80, weight: 82.2, glucose: 190, glType: "random"}, ["خفقان - رسم قلب طبيعي", "Palpitations - normal ECG"], ["نفس العلاج", "Same treatment"], {v: null, by: "m-n-amal"}],
      ["n12h", "n-p12", "n-ahmed", "gam", "2026-09-14", 18, null, ["متابعة ضغط وسكر - السكر عالي", "BP and diabetes follow-up - glucose high"], ["زيادة جرعة الميتفورمين، تحليل تراكمي", "Increase metformin, HbA1c"], {v: "v11", by: "m-n-amal"}],
      ["n8a", "n-p8", "n-heba", "gam", "2026-06-27", 16, {weight: 62.5, bp: [110, 70], pulse: 84, urineProt: "neg", urineGlu: "neg", edema: 0, height: 160}, ["متابعة حمل - الأسبوع ٨", "Antenatal visit - week 8"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba"}],
      ["n8b", "n-p8", "n-heba", "gam", "2026-07-25", 16, {weight: 63.4, bp: [108, 68], pulse: 85, urineProt: "neg", urineGlu: "neg", edema: 0, fhr: 160}, ["متابعة حمل - الأسبوع ١٢", "Antenatal visit - week 12"], ["سونار الأسبوع ١٢ طبيعي، فوليك", "12-week scan normal, folic acid"], {by: "n-heba"}],
      ["n8c", "n-p8", "n-heba", "gam", "2026-08-22", 16, {weight: 64.8, bp: [106, 66], pulse: 86, urineProt: "neg", urineGlu: "neg", edema: 0, fhr: 150}, ["متابعة حمل - الأسبوع ١٦", "Antenatal visit - week 16"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba"}],
      ["n8d", "n-p8", "n-heba", "gam", "2026-09-19", 16, {weight: 66.5, bp: [108, 68], pulse: 87, urineProt: "neg", urineGlu: "neg", edema: 0, fhr: 148}, ["متابعة حمل - الأسبوع ٢٠", "Antenatal visit - week 20"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba"}],
      ["n8e", "n-p8", "n-heba", "gam", "2026-10-17", 16, {weight: 68.4, bp: [112, 72], pulse: 88, urineProt: "neg", urineGlu: "neg", edema: 0, sfh: 24, fhr: 145}, ["متابعة حمل - الأسبوع ٢٤", "Antenatal visit - week 24"], ["منحنى سكر ٧٥ جم الأسبوع ٢٦", "75 g OGTT at week 26"], {by: "n-heba"}],
      ["n8f", "n-p8", "n-heba", "gam", "2026-10-31", 16, {weight: 69.3, bp: [110, 70], pulse: 89, urineProt: "trace", urineGlu: "neg", edema: 0, sfh: 26, fhr: 142}, ["متابعة حمل - الأسبوع ٢٦", "Antenatal visit - week 26"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba"}],
      ["n8g", "n-p8", "n-heba", "gam", "2026-11-14", 16, {weight: 70.4, bp: [114, 72], pulse: 90, urineProt: "neg", urineGlu: "neg", edema: 0, sfh: 28, fhr: 140}, ["متابعة حمل - الأسبوع ٢٨", "Antenatal visit - week 28"], ["حديد وكالسيوم، متابعة بعد أسبوعين", "Iron + calcium, review in 2 weeks"], {appt: "n-a16", by: "n-heba"}],
      ["n19a", "n-p19", "n-heba", "gam", "2026-06-13", 16.5, {weight: 66.8, bp: [110, 70], pulse: 86, urineProt: "neg", urineGlu: "neg", edema: 0, fhr: 158, height: 163}, ["متابعة حمل - الأسبوع ١٢", "Antenatal visit - week 12"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba", v: null}],
      ["n19b", "n-p19", "n-heba", "gam", "2026-08-08", 16.5, {weight: 69.5, bp: [112, 70], pulse: 87, urineProt: "neg", urineGlu: "neg", edema: 0, fhr: 150}, ["متابعة حمل - الأسبوع ٢٠", "Antenatal visit - week 20"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba", v: null}],
      ["n19c", "n-p19", "n-heba", "gam", "2026-09-19", 16.5, {weight: 72.4, bp: [118, 74], pulse: 88, urineProt: "neg", urineGlu: "neg", edema: 0, sfh: 26, fhr: 146}, ["متابعة حمل - الأسبوع ٢٦", "Antenatal visit - week 26"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba", v: null}],
      ["n19d", "n-p19", "n-heba", "gam", "2026-10-17", 16.5, {weight: 74.6, bp: [126, 80], pulse: 89, urineProt: "neg", urineGlu: "neg", edema: 0, sfh: 30, fhr: 144}, ["متابعة حمل - الأسبوع ٣٠", "Antenatal visit - week 30"], ["حديد وفوليك", "Iron + folic acid"], {by: "n-heba", v: null}],
      ["vs9", "n-p19", "n-heba", "gam", "2026-10-31", 16.5, {weight: 76.2, bp: [134, 86], pulse: 90, urineProt: "trace", urineGlu: "neg", edema: 1, sfh: 32, fhr: 142}, ["متابعة حمل - الأسبوع ٣٢", "Antenatal visit - week 32"], ["الضغط بيعلى: قياس كل أسبوع، تحليل زلال", "BP rising: weekly BP, urine protein test"], {by: "n-heba", v: "v14"}],
      ["n22a", "n-p22", "n-heba", "gam", "2026-11-14", 16.25, {weight: 58.2, height: 158, bp: [104, 64], pulse: 88, urineProt: "neg", urineGlu: "neg"}, ["حمل أول - الأسبوع ٩ (CRL ٢٤ مم)", "Early pregnancy - week 9 (CRL 24 mm)"], ["فوليك، تحاليل الحمل الأولى، سونار الأسبوع ١٢", "Folic acid, booking bloods, 12-week scan"], {appt: "n-a28", by: "n-heba"}],
      ["n10a", "n-p10", "n-sara", "gam", "2026-02-10", 17, {fbs: 210, ppbs: 290, weight: 96, waist: 104, height: 172, bp: [132, 84], pulse: 82}, ["سكر نوع ٢ غير منضبط (E11.65)", "Uncontrolled type 2 diabetes (E11.65)"], ["ميتفورمين ١٠٠٠ مرتين + جليكلازيد، نظام أكل", "Metformin 1 g twice + gliclazide, diet plan"], {by: "m-n-shahd"}],
      ["n10b", "n-p10", "n-sara", "gam", "2026-05-12", 17, {fbs: 176, ppbs: 248, weight: 94.2, waist: 102, height: 172, bp: [130, 83], pulse: 82}, ["متابعة سكر - تحسن", "Diabetes follow-up - improving"], ["نفس العلاج، تراكمي بعد ٣ شهور", "Same treatment, HbA1c in 3 months"], {by: "m-n-shahd"}],
      ["n10c", "n-p10", "n-sara", "gam", "2026-08-11", 17, {fbs: 150, ppbs: 214, weight: 92.5, waist: 100, height: 172, bp: [128, 82], pulse: 82}, ["متابعة سكر - تحسن", "Diabetes follow-up - improving"], ["نفس العلاج، تراكمي بعد ٣ شهور", "Same treatment, HbA1c in 3 months"], {by: "m-n-shahd"}],
      ["n10d", "n-p10", "n-sara", "gam", "2026-11-12", 17, {fbs: 132, ppbs: 188, weight: 91, waist: 98, height: 172, bp: [126, 81], pulse: 82}, ["متابعة سكر - تحسن", "Diabetes follow-up - improving"], ["نفس العلاج، تراكمي بعد ٣ شهور", "Same treatment, HbA1c in 3 months"], {by: "m-n-shahd"}],
      ["n24a", "n-p24", "n-tarek", "tor", "2026-07-11", 16.5, {bp: [148, 90], pulse: 96, rhythm: "irregular", weight: 71, height: 155, edema: 1, spo2: 96}, ["رجفان أذيني جديد (I48.91)", "New atrial fibrillation (I48.91)"], ["مضاد تجلط حسب خطر الجلطة والنزيف، بيسوبرولول", "Anticoagulation by stroke/bleed risk, bisoprolol"], {by: "m-n-amal"}],
      ["n24b", "n-p24", "n-tarek", "tor", "2026-09-12", 16.5, {bp: [138, 84], pulse: 82, rhythm: "irregular", weight: 70.5, height: 155, edema: 0, spo2: 96}, ["متابعة رجفان أذيني", "Atrial fibrillation follow-up"], ["نفس العلاج، رسم قلب كل زيارة", "Same treatment, ECG every visit"], {by: "m-n-amal"}],
      ["n24c", "n-p24", "n-tarek", "tor", "2026-11-14", 16.5, {bp: [132, 80], pulse: 74, rhythm: "irregular", weight: 70, height: 155, edema: 0, spo2: 96}, ["متابعة رجفان أذيني", "Atrial fibrillation follow-up"], ["نفس العلاج، رسم قلب كل زيارة", "Same treatment, ECG every visit"], {appt: "n-a31", by: "m-n-amal"}],
      ["n25a", "n-p25", "n-noha", "tor", "2026-06-08", 11, {pasi: 14.2, bsaPct: 18, itch: 8, weight: 88}, ["صدفية لويحات متوسطة (L40.0)", "Moderate plaque psoriasis (L40.0)"], ["علاج ضوئي ٣ مرات أسبوعيًا + كريم موضعي", "Phototherapy 3x weekly + topical"], {by: "m-n-amal"}],
      ["n25b", "n-p25", "n-noha", "tor", "2026-08-17", 11, {pasi: 6.1, bsaPct: 7, itch: 4, weight: 87}, ["متابعة صدفية - تحسن", "Psoriasis follow-up - improving"], ["تقليل جلسات الضوء لمرتين", "Phototherapy down to twice weekly"], {by: "m-n-amal"}],
      ["n25c", "n-p25", "n-noha", "tor", "2026-10-19", 11, {pasi: 2.8, bsaPct: 3, itch: 2, weight: 86}, ["متابعة صدفية - تحسن", "Psoriasis follow-up - improving"], ["كريم موضعي بس، متابعة بعد ٣ شهور", "Topical only, review in 3 months"], {by: "m-n-amal"}],
      ["n26a", "n-p26", "n-omar", "gam", "2026-03-09", 17, {iopR: 27, iopL: 24, cdrR: 0.6, cdrL: 0.5, vaR: 0.3, vaL: 0.2, bp: [138, 82], glucose: 168, glType: "random"}, ["جلوكوما زاوية مفتوحة (H40.11)", "Primary open-angle glaucoma (H40.11)"], ["قطرة لاتانوبروست بالليل للعينين", "Latanoprost drops at night, both eyes"], {by: "m-n-shahd"}],
      ["n26b", "n-p26", "n-omar", "gam", "2026-05-11", 17, {iopR: 22, iopL: 20, cdrR: 0.6, cdrL: 0.5, vaR: 0.3, vaL: 0.2, bp: [138, 82], glucose: 168, glType: "random"}, ["متابعة ضغط العين", "Eye pressure follow-up"], ["إضافة قطرة تيمولول", "Add timolol drops"], {by: "m-n-shahd"}],
      ["n26c", "n-p26", "n-omar", "gam", "2026-07-13", 17, {iopR: 19, iopL: 18, cdrR: 0.6, cdrL: 0.5, vaR: 0.3, vaL: 0.2, bp: [138, 82], glucose: 168, glType: "random"}, ["متابعة ضغط العين", "Eye pressure follow-up"], ["نفس القطرات، مجال إبصار كل ٦ شهور", "Same drops, visual fields every 6 months"], {by: "m-n-shahd"}],
      ["n26d", "n-p26", "n-omar", "gam", "2026-09-14", 17, {iopR: 18, iopL: 17, cdrR: 0.65, cdrL: 0.5, vaR: 0.3, vaL: 0.3, bp: [138, 82], glucose: 168, glType: "random"}, ["متابعة ضغط العين", "Eye pressure follow-up"], ["نفس القطرات، مجال إبصار كل ٦ شهور", "Same drops, visual fields every 6 months"], {by: "m-n-shahd"}],
      ["n26e", "n-p26", "n-omar", "gam", "2026-11-14", 17, {iopR: 17, iopL: 16, cdrR: 0.65, cdrL: 0.5, vaR: 0.4, vaL: 0.3, bp: [138, 82], glucose: 168, glType: "random"}, ["متابعة ضغط العين", "Eye pressure follow-up"], ["نفس القطرات، مجال إبصار كل ٦ شهور", "Same drops, visual fields every 6 months"], {appt: "n-a44", by: "m-n-shahd"}],
      ["n27a", "n-p27", "n-hossam", "tor", "2026-08-01", 18, {pain: 8, rom: 95, weight: 96, height: 174, bp: [136, 84], pulse: 78}, ["خشونة ركبة يمين (M17.11)", "Right knee osteoarthritis (M17.11)"], ["علاج طبيعي ١٢ جلسة، مسكن، تخسيس", "Physio x12, analgesic, weight loss"], {by: "m-n-amal"}],
      ["n27b", "n-p27", "n-hossam", "tor", "2026-09-12", 18, {pain: 6, rom: 105, weight: 95, height: 174, bp: [136, 84], pulse: 78}, ["متابعة الركبة - الألم أقل", "Knee follow-up - less pain"], ["حقن مفصل الركبة", "Knee joint injection"], {by: "m-n-amal"}],
      ["n27c", "n-p27", "n-hossam", "tor", "2026-10-24", 18, {pain: 4, rom: 115, weight: 94, height: 174, bp: [136, 84], pulse: 78}, ["متابعة الركبة - الألم أقل", "Knee follow-up - less pain"], ["تمارين في البيت، متابعة بعد شهرين", "Home exercises, review in 2 months"], {by: "m-n-amal"}],
      ["n28a", "n-p28", "n-karim", "tor", "2026-09-05", 19.5, {ptaR: 45, ptaL: 20, tymp: "B", temp: 36.9, pulse: 80, weight: 82}, ["ارتشاح في الأذن الوسطى يمين (H65.9)", "Right middle-ear effusion (H65.9)"], ["بخاخ كورتيزون للأنف، مناورة فالسالفا، رسم سمع بعد ٦ أسابيع", "Nasal steroid, Valsalva, repeat audiogram in 6 weeks"], {by: "m-n-amal"}],
      ["n28b", "n-p28", "n-karim", "tor", "2026-10-24", 19.5, {ptaR: 22, ptaL: 18, tymp: "A", temp: 36.9, pulse: 80, weight: 82}, ["متابعة السمع - رجع طبيعي", "Hearing follow-up - back to normal"], ["لا يحتاج علاج", "No treatment needed"], {by: "m-n-amal"}],
      ["n29a", "n-p29", "n-tarek", "tor", "2026-09-26", 16, {bp: [152, 94], pulse: 84, rhythm: "regular", weight: 94, height: 176, waist: 104, spo2: 98}, ["ضغط مرتفع + دهون عالية (I10, E78.5)", "Hypertension + dyslipidaemia (I10, E78.5)"], ["أملوديبين ٥، أتورفاستاتين ٢٠، تحليل دهون بعد ٦ أسابيع", "Amlodipine 5 mg, atorvastatin 20 mg, lipids in 6 weeks"], {by: "m-n-amal"}],
      ["n29b", "n-p29", "n-tarek", "tor", "2026-11-14", 16, {bp: [140, 88], pulse: 78, rhythm: "regular", weight: 94, height: 176, waist: 104, spo2: 98}, ["متابعة ضغط ودهون", "BP and lipid follow-up"], ["زيادة الستاتين لـ ٤٠", "Atorvastatin up to 40 mg"], {appt: "n-a30", by: "m-n-amal"}],
      ["n30a", "n-p30", "n-sara", "gam", "2026-08-15", 16, {fbs: 112, ppbs: 168, weight: 98.5, waist: 106, height: 162, bp: [128, 82], pulse: 84}, ["مقدمات سكر + سمنة (R73.03, E66.9)", "Prediabetes + obesity (R73.03, E66.9)"], ["نظام أكل ومشي ٣٠ دقيقة يوميًا، ميتفورمين ٥٠٠", "Diet, walking 30 min daily, metformin 500 mg"], {by: "m-n-shahd"}],
      ["n30b", "n-p30", "n-sara", "gam", "2026-11-14", 16, {fbs: 104, ppbs: 150, weight: 95, waist: 102, height: 162, bp: [128, 82], pulse: 84}, ["متابعة - الوزن نزل ٣٫٥ كجم", "Follow-up - lost 3.5 kg"], ["نفس الخطة", "Same plan"], {appt: "n-a41", by: "m-n-shahd"}],
      ["n37a", "n-p37", "n-heba", "gam", "2026-08-29", 16.5, {weight: 63.2, height: 158, bp: [110, 70], pulse: 82, urineProt: "neg", urineGlu: "neg"}, ["حمل - الأسبوع ٧ (Z34.0)", "Pregnancy - week 7 (Z34.0)"], ["حمض الفوليك، سونار تأكيد نبض بعد ٤ أسابيع", "Folic acid, viability scan in 4 weeks"], { by: "m-n-shahd" }],
      ["n37b", "n-p37", "n-heba", "gam", "2026-09-26", 16.5, {weight: 63.6, bp: [108, 68], pulse: 84, fhr: 158, urineProt: "neg", urineGlu: "neg"}, ["حمل - الأسبوع ١١، طول الجنين ٤٥ مم", "Pregnancy - week 11, CRL 45 mm"], ["فحص الأسبوع ١٢ ومسح الدم", "First-trimester screening and bloods"], { by: "m-n-shahd" }],
      ["n37c", "n-p37", "n-heba", "gam", "2026-10-24", 16.5, {weight: 65.1, bp: [112, 70], pulse: 86, fhr: 150, urineProt: "neg", urineGlu: "neg"}, ["حمل - الأسبوع ١٥، كله طبيعي", "Pregnancy - week 15, all normal"], ["حديد وكالسيوم، سونار الأنومالي في الأسبوع ٢٠", "Iron and calcium, anomaly scan at week 20"], { by: "m-n-shahd" }],
      ["s10b", "s-p10", "s-noha", "main", "2026-10-19", 16, {itch: 5, bsaPct: 3, weight: 64.5}, ["التهاب جلد تلامسي - بيتحسن (L25)", "Contact dermatitis - improving (L25)"], ["كمّلي الكريم أسبوع كمان، جوانتي في شغل البيت", "One more week of the cream, gloves for housework"], { by: "m-s-samar" }],
      ["s11a", "s-p11", "s-ahmed", "main", "2026-09-15", 11, {bp: [116, 74], pulse: 80, weight: 71, height: 160, temp: 37.9, spo2: 98}, ["التهاب مسالك بولية (N39.0)", "Urinary tract infection (N39.0)"], ["مضاد حيوي ٥ أيام، مزرعة بول لو رجع", "Antibiotic for 5 days, urine culture if it comes back"], { by: "m-s-samar" }],
      ["n17a", "n-p17", "n-marwa", "tor", "2025-12-01", 15, {weight: 13, height: 91, lenMethod: "height", temp: 36.8, tempSite: "tympanic", pulse: 112}, ["متابعة نمو سنتين ونص", "Growth check at 2½ years"], ["أكل متنوع، فيتامين د", "Varied diet, vitamin D"], { by: "m-n-amal" }],
      ["n17b", "n-p17", "n-marwa", "tor", "2026-06-01", 15, {weight: 13.9, height: 94, lenMethod: "height", temp: 37, tempSite: "tympanic", pulse: 108}, ["متابعة نمو ٣ سنين", "Growth check at 3 years"], ["كشف نظر وأسنان قبل الحضانة", "Eye and dental check before nursery"], { by: "m-n-amal" }],
      ["n31a", "n-p31", "n-omar", "gam", "2026-09-28", 17.5, {vaR: 0.5, vaL: 0.3, iopR: 16, iopL: 15, cdrR: 0.3, cdrL: 0.3, glucose: 232, glType: "random", bp: [146, 88]}, ["اعتلال شبكية سكري متوسط (E11.3)", "Moderate diabetic retinopathy (E11.3)"], ["تحويل ليزر شبكية، ضبط السكر", "Retinal laser referral, tighten glucose control"], {by: "m-n-shahd"}],
      ["n33a", "n-p33", "n-tarek", "tor", "2026-10-03", 16.5, {bp: [128, 80], pulse: 104, rhythm: "regular", weight: 68, height: 164, spo2: 99}, ["خفقان - رسم قلب: تسارع جيبي", "Palpitations - ECG: sinus tachycardia"], ["تحليل غدة درقية، تقليل الكافيين", "Thyroid test, cut caffeine"], {by: "m-n-amal"}],
      ["n34a", "n-p34", "n-sara", "gam", "2026-11-14", 16.5, {fbs: 186, ppbs: 254, weight: 58, height: 171, bp: [112, 70], pulse: 88}, ["سكر نوع أول (E10.9) - متابعة", "Type 1 diabetes (E10.9) - follow-up"], ["تعديل جرعة الإنسولين، قياس سكر ٤ مرات يوميًا", "Adjust insulin, check glucose 4 times daily"], {appt: "n-a42", by: "m-n-shahd"}],
      ["s6a", "s-p6", "s-ahmed", "main", "2026-06-16", 11, {bp: [150, 92], pulse: 78, weight: 86, height: 170, glucose: 190, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {by: "m-s-samar"}],
      ["s6b", "s-p6", "s-ahmed", "main", "2026-09-08", 11, {bp: [144, 88], pulse: 78, weight: 85, height: 170, glucose: 176, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["نفس العلاج", "Same treatment"], {by: "m-s-samar"}],
      ["s6c", "s-p6", "s-ahmed", "main", "2026-11-03", 11, {bp: [140, 86], pulse: 78, weight: 84.5, height: 170, glucose: 168, glType: "random"}, ["متابعة ضغط وسكر", "BP and diabetes follow-up"], ["رسم قلب، نفس العلاج", "ECG, same treatment"], {by: "m-s-samar"}],
      ["s1a", "s-p1", "s-ahmed", "main", "2026-05-19", 10.5, {glucose: 230, glType: "random", weight: 96, height: 175, bp: [128, 82], pulse: 80}, ["سكر نوع ٢ (E11.9)", "Type 2 diabetes (E11.9)"], ["ميتفورمين ١٠٠٠ مرتين", "Metformin 1 g twice daily"], {by: "m-s-samar"}],
      ["s1b", "s-p1", "s-ahmed", "main", "2026-09-22", 10.5, {glucose: 198, glType: "random", weight: 94, height: 175, bp: [128, 82], pulse: 80}, ["سكر نوع ٢ (E11.9)", "Type 2 diabetes (E11.9)"], ["ميتفورمين ١٠٠٠ مرتين", "Metformin 1 g twice daily"], {by: "m-s-samar"}],
      ["s12a", "s-p12", "s-ahmed", "main", "2026-07-07", 12, {bp: [156, 90], pulse: 72, weight: 77, height: 168}, ["ضغط مرتفع (I10)", "Hypertension (I10)"], ["أملوديبين ٥ مجم", "Amlodipine 5 mg"], {by: "m-s-samar"}],
      ["s12b", "s-p12", "s-ahmed", "main", "2026-10-06", 12, {bp: [146, 86], pulse: 72, weight: 77, height: 168}, ["ضغط مرتفع (I10)", "Hypertension (I10)"], ["أملوديبين ٥ مجم", "Amlodipine 5 mg"], {by: "m-s-samar"}],
      ["s13a", "s-p13", "s-noha", "main", "2026-08-08", 15.5, {itch: 3, weight: 58}, ["حب شباب متوسط (L70.0)", "Moderate acne (L70.0)"], ["جل موضعي + مضاد حيوي ٦ أسابيع", "Topical gel + antibiotic for 6 weeks"], {by: "m-s-samar"}],
      ["s13b", "s-p13", "s-noha", "main", "2026-10-10", 15.5, {itch: 2, weight: 58}, ["حب شباب متوسط (L70.0)", "Moderate acne (L70.0)"], ["كمّلي الجل، وقف المضاد", "Continue gel, stop antibiotic"], {by: "m-s-samar"}],
      ["s15a", "s-p15", "s-ahmed", "main", "2026-10-27", 12.5, {bp: [124, 78], pulse: 76, weight: 71, height: 158, glucose: 104, glType: "fasting"}, ["فحص دوري", "Routine check-up"], ["تحاليل سنوية", "Annual blood tests"], {by: "m-s-samar"}]
    ];
    function orgOfDoctor(id) { var d = D.doctor(id); return d ? d.org : null; }
    var mainSvc = function (doctorId, kind) {
      var d = D.doctor(doctorId); if (!d) return null;
      var list = D.services.filter(function (s) { return s.org === d.org && s.sp === d.sp[0] && s.kind === kind; });
      return list[0] || null;
    };
    var seen = {};
    HX.forEach(function (r) {
      var id = r[0], pid = r[1], doc = r[2], br = r[3], date = r[4], from = r[5], vit = r[6], opts = r[9] || {};
      var org = orgOfDoctor(doc), vid = /^vs/.test(id) ? id : "vs-" + id, apptId = opts.appt || null;
      var key = pid + "|" + doc;
      if (!apptId) {
        var svc = (seen[key] && mainSvc(doc, "followup")) || mainSvc(doc, "consult") || D.mainService(org, D.doctor(doc).sp[0]);
        apptId = "h-" + id;
        D.appointments.push(A(apptId, org, br, null, doc, pid, date, from, svc ? svc.id : null, "done", "phone"));
      }
      seen[key] = 1;
      D.visits.push({ id: vid, org: org, branch: br, patient: pid, doctor: doc, date: date, appointment: apptId, sp: D.doctor(doc).sp[0], status: "done",
        dx: { ar: r[7][0], en: r[7][1] }, plan: { ar: r[8][0], en: r[8][1] } });
      if (vit) {
        var row = { id: opts.v || "v-" + id, org: org, patient: pid, appointment: apptId, visit: vid, date: date, by: opts.by || doc };
        if (date === D.today) row.at = from - 0.2;
        for (var k in vit) row[k] = vit[k];
        D.vitals.push(row);
      } else if (opts.v) {
        D.vitals.forEach(function (x) { if (x.id === opts.v) { x.visit = vid; x.appointment = apptId; } });
      }
    });
    /* older visits without an appointment get one; every visit gets sp + status */
    D.visits.forEach(function (v) {
      var d = D.doctor(v.doctor);
      if (!v.sp) v.sp = d ? d.sp[0] : null;
      if (!v.status) v.status = "done";
      if (!v.appointment) {
        var sh = D.shiftsOf(v.doctor).filter(function (s) { return s.branch === v.branch; })[0];
        var svc = mainSvc(v.doctor, "consult") || D.mainService(v.org, v.sp);
        v.appointment = "h-" + v.id;
        D.appointments.push(A(v.appointment, v.org, v.branch, null, v.doctor, v.patient, v.date, sh ? sh.from + 0.5 : 17, svc ? svc.id : null, "done", "phone"));
      }
    });
    /* past cancellations and no-shows (history only) */
    D.appointments.push(
      A("h-c1", "nile", "tor", null, "n-karim", "n-p1", "2026-11-07", 19.5, "n-en-c", "noshow", "online"),
      A("h-c2", "nile", "tor", null, "n-karim", "n-p6", "2026-11-02", 20, "n-en-c", "cancelled"),
      A("h-c3", "selim", "main", null, "s-ahmed", "s-p9", "2026-11-08", 12, "s-im-c", "noshow", "whatsapp"),
      A("h-c4", "nile", "tor", null, "n-noha", "n-p36", "2026-10-31", 15.5, "n-lz-s", "cancelled", "online"),
      A("h-c5", "nile", "tor", null, "n-hossam", "n-p27", "2026-10-10", 18, "n-or-f", "noshow")
    );
    numberQueue();

    /* ---------------- Lab results (entered from the patient's lab sheet) ----------------
       { id, org, patient, date, test, value, unit }. Tests: creatinine, hba1c, tc, hdl, ldl, tg, alt, ast,
       plt, albumin, ca, fbs, insulin, uacr, hb. */
    var LAB_UNIT = { creatinine: "mg/dL", hba1c: "%", tc: "mg/dL", hdl: "mg/dL", ldl: "mg/dL", tg: "mg/dL", alt: "U/L", ast: "U/L",
      plt: "×10³/µL", albumin: "g/dL", ca: "mg/dL", fbs: "mg/dL", insulin: "µU/mL", uacr: "mg/g", hb: "g/dL" };
    D.labUnits = LAB_UNIT;
    var LB = [
      ["n-p23", "2024-12-05", { creatinine: 1.3, hba1c: 7.9, uacr: 45, hb: 12.8 }], ["n-p23", "2025-04-10", { creatinine: 1.4 }], ["n-p23", "2025-08-07", { creatinine: 1.5, hba1c: 7.6 }],
      ["n-p23", "2025-12-11", { creatinine: 1.6, uacr: 120, albumin: 3.9 }], ["n-p23", "2026-04-09", { creatinine: 1.8, hba1c: 7.4, hb: 11.6 }], ["n-p23", "2026-08-06", { creatinine: 2.0, uacr: 260 }],
      ["n-p23", "2026-11-05", { creatinine: 2.1, hb: 11.2, albumin: 3.6, ca: 8.6 }],
      ["n-p10", "2026-02-08", { hba1c: 9.1, fbs: 214, insulin: 14 }], ["n-p10", "2026-05-10", { hba1c: 8.4 }], ["n-p10", "2026-08-09", { hba1c: 7.8, tc: 210, hdl: 40, tg: 180 }], ["n-p10", "2026-11-12", { hba1c: 7.2, fbs: 134, creatinine: 0.9 }],
      ["n-p12", "2026-06-11", { hba1c: 8.6, creatinine: 1.1 }], ["n-p12", "2026-10-18", { hba1c: 8.9, tc: 236, hdl: 38, tg: 210, ldl: 156, alt: 34, ast: 29, plt: 240 }],
      ["n-p29", "2026-09-24", { tc: 245, hdl: 36, tg: 235, ldl: 162 }], ["n-p29", "2026-11-12", { tc: 198, hdl: 39, tg: 190, ldl: 121 }],
      ["n-p24", "2026-07-09", { creatinine: 1.0, plt: 210, alt: 24, ast: 28, hb: 12.1 }],
      ["n-p30", "2026-08-13", { fbs: 112, insulin: 22, hba1c: 6.1, tc: 205, hdl: 44, tg: 168 }],
      ["n-p31", "2026-09-26", { hba1c: 8.8, creatinine: 1.2 }],
      ["n-p34", "2026-11-10", { hba1c: 8.2 }],
      ["s-p6", "2026-09-06", { creatinine: 1.2, hba1c: 7.4, ldl: 128 }], ["s-p1", "2026-09-20", { hba1c: 7.9, alt: 52, ast: 44, plt: 180, albumin: 4.1 }],
      ["m-p5", "2026-11-08", { fbs: 92, tc: 182, hdl: 46, tg: 120 }], ["m-p6", "2026-06-04", { hb: 9.8 }], ["m-p6", "2026-11-11", { hb: 12.1 }], ["m-p3", "2026-08-12", { hb: 10.1 }], ["m-p3", "2026-10-11", { hb: 11.4 }],
      ["n-p23", "2026-07-11", { hba1c: 7.6 }]
    ];
    D.labs = [];
    LB.forEach(function (r, i) {
      var p = null; for (var j = 0; j < D.patients.length; j++) if (D.patients[j].id === r[0]) p = D.patients[j];
      Object.keys(r[2]).forEach(function (t) { D.labs.push({ id: "lab" + (i + 1) + "-" + t, org: p ? p.org : null, patient: r[0], date: r[1], test: t, value: r[2][t], unit: LAB_UNIT[t] }); });
    });

    D.visitsOf = function (patientId) { return D.visits.filter(function (v) { return v.patient === patientId; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); };
    /* clinical visibility: may `viewerDoctorId` read a note written by `authorDoctorId`? */
    D.canRead = function (viewerDoctorId, authorDoctorId) {
      return !viewerDoctorId || viewerDoctorId === authorDoctorId || D.visibilityOf(authorDoctorId) !== "own";
    };

    /* ---------------- Business / doctors / rooms helpers ---------------- */
    D.doctorsOf = function (orgId) { return D.doctors.filter(function (d) { return d.org === orgId; }); };
    /* a clinic run by exactly one doctor: its public page shows the doctor's profile */
    D.isSoloDoctor = function (orgId) { return D.doctorsOf(orgId).length === 1; };
    /* the doctor's own room record in a branch (first branch when omitted) */
    D.roomOf = function (doctorId, branchId) {
      return D.rooms.filter(function (r) { return r.doctor === doctorId && (!branchId || r.branch === branchId); })[0] || null;
    };
    /* that doctor's queue in a branch on a date (default today): everything not cancelled, by time */
    D.queueOf = function (doctorId, branchId, date) {
      var day = date || D.today;
      return D.appointments.filter(function (a) { return a.doctor === doctorId && (!branchId || branchId === "all" || a.branch === branchId) && a.date === day && a.status !== "cancelled"; })
        .sort(function (a, b) { return a.from - b.from; });
    };
    /* everything a public page / doctors list needs about one doctor */
    D.doctorProfile = function (doctorId, branchId) {
      var d = D.doctor(doctorId); if (!d) return null;
      var brs = D.doctorBranches(doctorId), br = branchId && brs.indexOf(branchId) > -1 ? branchId : brs[0] || null;
      var sp0 = d.sp[0], consult = D.mainService(d.org, sp0);
      var fu = D.services.filter(function (s) { return s.org === d.org && s.sp === sp0 && s.kind === "followup"; })[0] || null;
      return {
        doctor: d,
        specialties: d.sp.map(function (s) { var x = D.specialties[s] || { ar: s, en: s, cls: s }; return { id: s, ar: x.ar, en: x.en, cls: x.cls }; }),
        fees: { branch: br, consult: consult ? D.price(consult.id, doctorId, br) : null, consultService: consult ? consult.id : null,
                followup: fu ? D.price(fu.id, doctorId, br) : null, followupService: fu ? fu.id : null, freeDays: fu && fu.freeWithinDays ? fu.freeWithinDays : 0 },
        hours: D.shiftsOf(doctorId).filter(function (s) { return !branchId || s.branch === branchId; })
          .map(function (s) { return { branch: s.branch, sp: s.sp, days: s.days.slice(), from: s.from, to: s.to }; }),
        rooms: D.rooms.filter(function (r) { return r.doctor === doctorId; })
      };
    };

    /* ---------------- Clinical helpers ---------------- */
    function pat(p) { return typeof p === "string" ? D.patient(p) : p; }
    /* nurse form keys for a specialty id or a doctor id (union over the doctor's specialties, primary first) */
    D.vitalsSetFor = function (spOrDoctorId) {
      var sps = D.specialties[spOrDoctorId] ? [spOrDoctorId] : ((D.doctor(spOrDoctorId) || {}).sp || []);
      var out = [];
      sps.forEach(function (s) { ((D.specialties[s] || {}).vitals || []).forEach(function (k) { if (out.indexOf(k) === -1) out.push(k); }); });
      return out;
    };
    /* age on a date (default today) -> { years, months, days, totalMonths, totalDays, label: {ar, en} }
       Egyptian labels: "٢١ يوم", "٤ شهور", "سنة و٦ شهور", "٣ سنين و٤ شهور", "٧ سنين", "٥٢ سنة". */
    function arCount(n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : F.num(n, "ar") + " " + (n <= 10 ? few : many); }
    D.ageOf = function (p, date) {
      p = pat(p); if (!p || !p.dob) return null;
      var a = parse(p.dob), b = parse(date || D.today);
      var y = b.getFullYear() - a.getFullYear(), m = b.getMonth() - a.getMonth(), d = b.getDate() - a.getDate();
      if (d < 0) { m--; d += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
      if (m < 0) { y--; m += 12; }
      var totalDays = Math.round((b - a) / 864e5), totalMonths = y * 12 + m;
      var yAr = function (n) { return arCount(n, "سنة", "سنتين", "سنين", "سنة"); };
      var mAr = function (n) { return arCount(n, "شهر", "شهرين", "شهور", "شهر"); };
      var ar, en;
      if (totalMonths < 1) { ar = arCount(totalDays, "يوم", "يومين", "أيام", "يوم"); en = totalDays + (totalDays === 1 ? " day" : " days"); }
      else if (y === 0) { ar = mAr(m); en = m + (m === 1 ? " month" : " months"); }
      else if (y < 6) { ar = yAr(y) + (m ? " و" + mAr(m) : ""); en = y + " y" + (m ? " " + m + " m" : ""); }
      else { ar = yAr(y); en = y + " years"; }
      return { years: y, months: m, days: d, totalMonths: totalMonths, totalDays: totalDays, label: { ar: ar, en: en } };
    };
    /* readings of one vital, oldest first: [{ date, value, visit, row }]. bp -> value [sys, dia].
       bmi is derived from weight + the latest height when not stored. */
    D.vitalSeries = function (p, key) {
      p = pat(p); if (!p) return [];
      var rows = D.vitals.filter(function (v) { return v.patient === p.id; })
        .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0); });
      var out = [], lastH = null;
      rows.forEach(function (r) {
        if (r.height != null) lastH = r.height;
        var v = r[key];
        if (v == null && key === "bmi" && r.weight != null && lastH) v = Math.round(r.weight / Math.pow(lastH / 100, 2) * 10) / 10;
        if (v != null) out.push({ date: r.date, value: v, visit: r.visit || null, row: r });
      });
      return out;
    };
    /* lab results newest first (all tests when `test` is omitted) */
    D.labsOf = function (p, test) {
      p = pat(p); if (!p) return [];
      return D.labs.filter(function (l) { return l.patient === p.id && (!test || l.test === test); }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    };
  })();

  /* ---------------- Practice volume ----------------
     Registered patients, 30 days of past visits (readings, invoices, no-shows, cancellations) and the
     two weeks ahead, generated with a fixed seed so every screen and test sees the same data.
     The named patients above keep their hand-written histories; the generated ones fill the
     schedule around them. Every patient also gets where they live and how they pay. */
  (function () {
    var F = D.fmt, T0 = D.today;
    var seed = 20261114;
    function rnd() { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; }
    function int(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
    function pick(a) { return a[Math.floor(rnd() * a.length)]; }
    function chance(p) { return rnd() < p; }
    function r1(x) { return Math.round(x * 10) / 10; }
    function r2(x) { return Math.round(x * 100) / 100; }
    function norm() { return (rnd() + rnd() + rnd() - 1.5) * 1.15; }   /* ~N(0,1), bounded */
    function wpick(list) { var s = 0, i; for (i = 0; i < list.length; i++) s += list[i][0]; var x = rnd() * s; for (i = 0; i < list.length; i++) { x -= list[i][0]; if (x <= 0) return list[i][1]; } return list[list.length - 1][1]; }
    function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
    function days(a, b) { var p = a.split("-"), q = b.split("-"); return Math.round((new Date(+q[0], +q[1] - 1, +q[2]) - new Date(+p[0], +p[1] - 1, +p[2])) / 864e5); }
    function Q(ar, en) { return { ar: ar, en: en }; }

    /* ---------- where patients live (Mansoura and the towns around it) ---------- */
    var AREAS = [
      [14, ["المنصورة - حي الجامعة", "Mansoura - University district"]], [10, ["المنصورة - توريل", "Mansoura - Toreil"]], [9, ["المنصورة - المشاية", "Mansoura - El-Mashaya"]],
      [8, ["المنصورة - جديلة", "Mansoura - Gedila"]], [6, ["المنصورة - سندوب", "Mansoura - Sandoub"]], [5, ["المنصورة - حي الجيش", "Mansoura - El-Geish district"]],
      [9, ["طلخا، الدقهلية", "Talkha, Dakahlia"]], [4, ["ميت غمر، الدقهلية", "Mit Ghamr, Dakahlia"]], [4, ["دكرنس، الدقهلية", "Dekernes, Dakahlia"]],
      [4, ["أجا، الدقهلية", "Aga, Dakahlia"]], [4, ["السنبلاوين، الدقهلية", "El-Senbellawein, Dakahlia"]], [3, ["شربين، الدقهلية", "Sherbin, Dakahlia"]],
      [3, ["بلقاس، الدقهلية", "Belqas, Dakahlia"]], [2, ["المنزلة، الدقهلية", "El-Manzala, Dakahlia"]], [3, ["نبروه، الدقهلية", "Nabaroh, Dakahlia"]],
      [3, ["منية النصر، الدقهلية", "Menyet El-Nasr, Dakahlia"]], [2, ["دمياط الجديدة، دمياط", "New Damietta, Damietta"]], [2, ["المحلة الكبرى، الغربية", "El-Mahalla El-Kubra, Gharbia"]],
      [1, ["كفر الشيخ", "Kafr El-Sheikh"]], [1, ["الزقازيق، الشرقية", "Zagazig, Sharqia"]]
    ];
    /* contracts: a fixed discount on the consult line, printed on the invoice */
    var CONTRACTS = {
      selim: [Q("تعاقد نقابة المعلمين · خصم ١٠٪", "Teachers' syndicate contract · 10% off"), Q("تعاقد نقابة المحامين · خصم ١٥٪", "Lawyers' syndicate contract · 15% off")],
      nile: [Q("تعاقد نقابة المهندسين · خصم ٢٠٪", "Engineers' syndicate contract · 20% off"), Q("تعاقد العاملين بالجامعة · خصم ١٠٪", "University staff contract · 10% off"), Q("أسر العاملين بالمجمع · خصم ١٠٪", "Centre staff family · 10% off")],
      mona: [Q("تعاقد نقابة الأطباء · خصم ١٥٪", "Doctors' syndicate contract · 15% off"), Q("تعاقد نقابة التمريض · خصم ١٠٪", "Nursing syndicate contract · 10% off")]
    };
    var PCT = { "١٠٪": 10, "١٥٪": 15, "٢٠٪": 20, "٥٠٪": 50 };
    function contractPct(c) { for (var k in PCT) if (c.ar.indexOf(k) > -1) return PCT[k]; return 0; }
    D.patients.forEach(function (p, i) {
      if (!p.area) { var a = AREAS[(i * 7 + p.fileNo.charCodeAt(3)) % AREAS.length][1]; p.area = Q(a[0], a[1]); }
    });
    /* a few named patients pay through a contract */
    [["s-p4", 0], ["s-p13", 1], ["n-p3", 1], ["n-p21", 0], ["n-p36", 2], ["m-p9", 0]].forEach(function (x) {
      var p = D.patient(x[0]); if (p) { var c = CONTRACTS[p.org][x[1]]; p.payer = { ar: c.ar, en: c.en, pct: contractPct(c) }; }
    });

    /* ---------- names ---------- */
    var MF = [["محمد", "Mohamed"], ["أحمد", "Ahmed"], ["محمود", "Mahmoud"], ["مصطفى", "Moustafa"], ["عمرو", "Amr"], ["خالد", "Khaled"], ["إسلام", "Islam"], ["كريم", "Karim"],
      ["هشام", "Hesham"], ["شريف", "Sherif"], ["وليد", "Walid"], ["أيمن", "Ayman"], ["حازم", "Hazem"], ["ياسر", "Yasser"], ["طارق", "Tarek"], ["سامح", "Sameh"], ["رامي", "Ramy"],
      ["عادل", "Adel"], ["السيد", "El-Sayed"], ["إبراهيم", "Ibrahim"], ["حسن", "Hassan"], ["حسين", "Hussein"], ["علي", "Ali"], ["عمر", "Omar"], ["يوسف", "Youssef"], ["زياد", "Ziad"],
      ["مازن", "Mazen"], ["سيف", "Seif"], ["ياسين", "Yassin"], ["مروان", "Marwan"], ["أنس", "Anas"], ["عبد الرحمن", "Abdelrahman"], ["عبد الله", "Abdallah"], ["صلاح", "Salah"],
      ["جمال", "Gamal"], ["رضا", "Reda"], ["فتحي", "Fathy"], ["سعيد", "Saeed"], ["نبيل", "Nabil"], ["مجدي", "Magdy"], ["أشرف", "Ashraf"], ["تامر", "Tamer"], ["باسم", "Bassem"],
      ["عصام", "Essam"], ["محمد علي", "Mohamed Ali"], ["عبد العزيز", "Abdelaziz"], ["منصور", "Mansour"], ["شادي", "Shady"]];
    var KM = [["يوسف", "Youssef"], ["آدم", "Adam"], ["عمر", "Omar"], ["مالك", "Malek"], ["ياسين", "Yassin"], ["حمزة", "Hamza"], ["سليم", "Selim"], ["زين", "Zein"], ["تيم", "Taim"],
      ["مازن", "Mazen"], ["علي", "Ali"], ["مراد", "Mourad"], ["إياد", "Eyad"], ["فارس", "Fares"], ["نوح", "Nouh"], ["محمد", "Mohamed"], ["عبد الرحمن", "Abdelrahman"], ["يحيى", "Yahya"]];
    var FF = [["فاطمة", "Fatma"], ["مريم", "Mariam"], ["آية", "Aya"], ["نورهان", "Nourhan"], ["سارة", "Sara"], ["هبة", "Heba"], ["منى", "Mona"], ["ياسمين", "Yasmin"], ["دينا", "Dina"],
      ["رانيا", "Rania"], ["شيماء", "Shaimaa"], ["إيمان", "Eman"], ["أسماء", "Asmaa"], ["هالة", "Hala"], ["نهى", "Noha"], ["مي", "Mai"], ["ريهام", "Reham"], ["سلمى", "Salma"],
      ["خديجة", "Khadiga"], ["زينب", "Zeinab"], ["سعاد", "Soad"], ["عزة", "Azza"], ["نجلاء", "Naglaa"], ["وفاء", "Wafaa"], ["صفاء", "Safaa"], ["سماح", "Samah"], ["أمل", "Amal"],
      ["نادية", "Nadia"], ["سميرة", "Samira"], ["ليلى", "Laila"], ["إسراء", "Esraa"], ["منة الله", "Menatallah"], ["رحمة", "Rahma"], ["بسمة", "Basma"], ["غادة", "Ghada"], ["عبير", "Abeer"]];
    var KF = [["جنى", "Gana"], ["ملك", "Malak"], ["حبيبة", "Habiba"], ["لمى", "Lama"], ["تقى", "Toqa"], ["رقية", "Roqaya"], ["فريدة", "Farida"], ["هنا", "Hana"], ["جودي", "Joudy"],
      ["كنزي", "Kenzy"], ["ليلى", "Laila"], ["مريم", "Mariam"], ["سيلين", "Selin"], ["تاليا", "Talia"], ["حور", "Hour"], ["رزان", "Razan"], ["خديجة", "Khadiga"], ["أسيل", "Aseel"]];
    var FAM = [["الشناوي", "El-Shennawy"], ["عبد الحميد", "Abdelhamid"], ["البيومي", "El-Bayoumi"], ["الدسوقي", "El-Desouky"], ["المنشاوي", "El-Menshawy"], ["الجمال", "El-Gammal"],
      ["السيد", "El-Sayed"], ["النجار", "El-Naggar"], ["الحداد", "El-Haddad"], ["أبو العينين", "Abou El-Enein"], ["زكي", "Zaki"], ["سليمان", "Soliman"], ["عبد العزيز", "Abdelaziz"],
      ["رزق", "Rizk"], ["عوض", "Awad"], ["حجازي", "Hegazy"], ["شحاتة", "Shehata"], ["القاضي", "El-Kady"], ["الفقي", "El-Fiky"], ["بدوي", "Badawy"], ["غنيم", "Ghoneim"], ["عطية", "Attia"],
      ["الصاوي", "El-Sawy"], ["الغمري", "El-Ghamry"], ["المتولي", "El-Metwally"], ["الدمياطي", "El-Domyati"], ["الطنطاوي", "El-Tantawy"], ["البحيري", "El-Beheiry"], ["منصور", "Mansour"],
      ["خليل", "Khalil"], ["يونس", "Younes"], ["الجوهري", "El-Gohary"], ["الألفي", "El-Alfy"], ["صقر", "Saqr"], ["الشافعي", "El-Shafei"], ["هلال", "Helal"], ["البنا", "El-Banna"],
      ["العدل", "El-Adl"], ["أبو شادي", "Abou Shady"], ["الشرقاوي", "El-Sharkawy"], ["عبد الغني", "Abdelghani"], ["مرسي", "Morsy"], ["الحسيني", "El-Husseiny"], ["قنديل", "Kandil"]];

    /* ---------- patients ---------- */
    var fileNos = {}, maxFile = {}, gp = { selim: 0, nile: 0, mona: 0 }, phoneSeq = 300;
    D.patients.forEach(function (p) { fileNos[p.org + p.fileNo] = 1; maxFile[p.org] = Math.max(maxFile[p.org] || 0, +p.fileNo); });
    var MIN_FILE = { selim: 300, nile: 2400, mona: 20 };
    function fileNo(org, isNew) {
      var n;
      if (isNew) { n = ++maxFile[org]; }
      else { do { n = int(MIN_FILE[org], maxFile[org]); } while (fileNos[org + pad(n, 4)]); }
      fileNos[org + pad(n, 4)] = 1;
      return pad(n, 4);
    }
    function phone() { phoneSeq++; return pick(["0100", "0101", "0106", "0109", "0111", "0112", "0114", "0122", "0127", "0128", "0150", "0155"]) + " 000 " + pad(phoneSeq, 4); }
    function dobFor(ageMonths, at) { return D.addDays(at < T0 ? at : T0, -Math.round(ageMonths * 30.4375) - int(1, 27)); }
    /* opts: { sex, ageMin, ageMax (years), ageMonths: [min,max], kid, branch, preg: gestation-weeks-today } */
    function newPatient(org, opts, isNew, at) {
      var sex = opts.sex || (chance(0.5) ? "F" : "M"), months = opts.ageMonths ? int(opts.ageMonths[0], opts.ageMonths[1]) : int(opts.ageMin * 12, opts.ageMax * 12 + 11);
      var kid = months < 16 * 12, father = pick(MF), fam = pick(FAM);
      var first = kid ? pick(sex === "M" ? KM : KF) : pick(sex === "M" ? MF : FF);
      var ar = first[0] + " " + father[0] + " " + fam[0], en = first[1] + " " + father[1] + " " + fam[1];
      if (!kid && chance(0.09)) { var g = pick(MF), g2 = pick(MF); ar = first[0] + " " + father[0] + " " + g[0] + " " + g2[0] + " " + fam[0]; en = first[1] + " " + father[1] + " " + g[1] + " " + g2[1] + " " + fam[1]; }
      gp[org]++;
      var id = org.charAt(0) + "-g" + gp[org], a = wpick(AREAS);
      var p = P(id, org, fileNo(org, isNew), ar, en, sex, dobFor(months, at || T0), phone(), opts.branch, { area: Q(a[0], a[1]), gen: true });
      if (kid) {
        p.child = true;
        p.birth = { weight: r2(2.6 + rnd() * 1.3), gaWeeks: int(37, 40), gaDays: int(0, 6) };
        p.parents = { fatherHeight: int(165, 183), motherHeight: int(152, 168) };
        var mm = pick(FF), mf = pick(FAM);
        p.guardian = chance(0.55) ? Q(mm[0] + " " + mf[0] + " (الأم)", mm[1] + " " + mf[1] + " (mother)") : Q(father[0] + " " + fam[0] + " (الأب)", father[1] + " " + fam[1] + " (father)");
      }
      if (chance(0.12) && CONTRACTS[org]) { var c = pick(CONTRACTS[org]); p.payer = { ar: c.ar, en: c.en, pct: contractPct(c) }; }
      if (chance(0.07)) p.allergies = [pick([Q("بنسلين", "Penicillin"), Q("سلفا", "Sulfa"), Q("مسكنات (NSAID)", "NSAIDs"), Q("بيض", "Egg"), Q("فول سوداني", "Peanut")])];
      if (chance(0.3)) p.bloodGroup = pick(["O+", "A+", "B+", "AB+", "O+", "A+", "O-", "A-", "B-"]);
      if (chance(0.05)) p.deposit = pick([100, 200, 300, 500]);
      if (opts.preg != null) {
        var lmp = D.addDays(T0, -opts.preg * 7 - int(0, 6)), ppw = int(52, 82);
        p.pregnant = true;
        p.pregnancy = { lmp: lmp, cycle: 28, gravida: int(1, 4), para: 0, prePregWeight: ppw, height: int(152, 170), twins: false };
        p.pregnancy.para = int(0, p.pregnancy.gravida - 1);
      }
      if (opts.chronic) p.chronic = opts.chronic.slice();
      D.patients.push(p);
      base[p.id] = baseline(p);
      return p;
    }
    var DM = Q("سكر", "Diabetes"), HTN = Q("ضغط", "Hypertension"), HYPO = Q("قصور غدة درقية", "Hypothyroidism"), LIPID = Q("دهون عالية", "High cholesterol");

    /* ---------- body baselines (kept per patient so repeat visits agree) ---------- */
    var base = {};
    var WM = [[0, 3.3, 49.9], [1, 4.4, 54.4], [2, 5.4, 58], [3, 6.2, 61], [4, 6.8, 63.5], [6, 7.6, 66.8], [9, 8.6, 71.3], [12, 9.4, 75], [18, 10.7, 81.5], [24, 11.9, 86.5],
      [36, 14, 95.5], [48, 16.1, 102.8], [60, 18.2, 109.6], [72, 20.4, 115.8], [84, 22.8, 121.7], [96, 25.5, 127.3], [108, 28.4, 132.6], [120, 31.6, 137.8], [144, 39.5, 149.5], [168, 50, 161], [192, 57, 167]];
    function median(m) {
      for (var i = 1; i < WM.length; i++) if (m <= WM[i][0]) { var a = WM[i - 1], b = WM[i], f = (m - a[0]) / (b[0] - a[0]); return [a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]; }
      return [WM[WM.length - 1][1], WM[WM.length - 1][2]];
    }
    function baseline(p) {
      var age = D.ageOf(p).years, z = norm() * 0.8;
      if (age < 16) { var md = median(D.ageOf(p).totalMonths); return { z: z, zw: z + norm() * 0.4, h: r1(md[1]), w: r1(md[0]), sys: int(94, 110), dia: int(56, 70), pulse: int(82, 102), glu: int(80, 110), waist: Math.round(48 + D.ageOf(p).years * 2) }; }
      var h = p.sex === "M" ? int(164, 184) : int(152, 170), bmi = 22 + rnd() * 10 + (age > 40 ? 2 : 0);
      var htn = (p.chronic || []).some(function (c) { return c.en === "Hypertension"; }) || (age > 50 && chance(0.35));
      return { h: h, w: r1(bmi * h * h / 10000), sys: htn ? int(138, 162) : int(108, 128), dia: htn ? int(86, 98) : int(68, 82), pulse: int(66, 90),
        glu: (p.chronic || []).some(function (c) { return c.en === "Diabetes"; }) ? int(170, 260) : int(88, 125), waist: Math.round(bmi * 3.3 + (p.sex === "M" ? 8 : 0)) };
    }
    function grow(p, date) {
      var b = base[p.id], m = D.ageOf(p, date).totalDays / 30.4375, med = median(m);
      var h = med[1] * (1 + b.z * 0.04), w = med[0] * (1 + b.zw * 0.11);
      return { m: m, w: m < 24 ? r2(w) : r1(w), h: r1(h) };
    }
    function jitter(x, s) { return Math.round(x + norm() * s); }

    /* ---------- what each specialty sees and records ---------- */
    function adultV(p, date, extra) {
      var b = base[p.id], v = { bp: [jitter(b.sys, 6), jitter(b.dia, 4)], pulse: jitter(b.pulse, 5), weight: r1(b.w + norm() * 0.6) };
      if (extra) for (var k in extra) v[k] = extra[k];
      return v;
    }
    function kidV(p, date, fever) {
      var g = grow(p, date), v = { weight: g.w, height: g.h, lenMethod: g.m < 24 ? "length" : "height", temp: fever ? r1(38 + rnd() * 1.4) : r1(36.6 + rnd() * 0.7), tempSite: g.m < 36 ? "axillary" : "tympanic" };
      if (g.m < 24) v.hc = r1(34.5 + 12.2 * Math.log(1 + g.m / 4.2) / Math.log(1 + 24 / 4.2) + (base[p.id].z * 0.9));
      v.pulse = Math.round((g.m < 12 ? 132 : g.m < 36 ? 118 : g.m < 72 ? 102 : 88) + (fever ? 14 : 0) + norm() * 5);
      if (g.m >= 36 && chance(0.4)) v.bp = [int(92, 110), int(55, 70)];
      return v;
    }
    /* dx rows: [weight, ar, en, planAr, planEn, tag] */
    var DX = {
      im: [[5, "ضغط مرتفع (I10)", "Essential hypertension (I10)", "أملوديبين ٥ مجم مرة يوميًا، قياس الضغط في البيت", "Amlodipine 5 mg daily, home BP readings", "htn"],
        [5, "سكر نوع ٢ (E11.9)", "Type 2 diabetes (E11.9)", "ميتفورمين ١٠٠٠ مجم مرتين، سكر تراكمي بعد ٣ شهور", "Metformin 1000 mg twice daily, HbA1c in 3 months", "dm"],
        [4, "نزلة برد (J06.9)", "Upper respiratory infection (J06.9)", "خافض حرارة وسوايل كتير، راحة ٣ أيام", "Antipyretic, plenty of fluids, 3 days' rest", "fever"],
        [3, "التهاب معدة (K29.7)", "Gastritis (K29.7)", "مضاد حموضة قبل الأكل ٤ أسابيع", "Acid reducer before meals for 4 weeks", ""],
        [2, "القولون العصبي (K58.9)", "Irritable bowel syndrome (K58.9)", "نظام أكل، مضاد تقلصات وقت اللزوم", "Diet advice, antispasmodic as needed", ""],
        [2, "التهاب مسالك بولية (N39.0)", "Urinary tract infection (N39.0)", "مضاد حيوي ٥ أيام، مزرعة بول لو اتكررت", "Antibiotic for 5 days, urine culture if it recurs", "fever"],
        [2, "دهون على الكبد (K76.0)", "Fatty liver (K76.0)", "تنزيل الوزن ١٠٪، إنزيمات كبد بعد ٣ شهور", "Lose 10% of body weight, liver enzymes in 3 months", ""],
        [2, "نقص فيتامين د (E55.9)", "Vitamin D deficiency (E55.9)", "فيتامين د أسبوعي ٨ أسابيع", "Weekly vitamin D for 8 weeks", ""],
        [2, "أنيميا (D64.9)", "Anaemia (D64.9)", "حديد بالفم، صورة دم بعد شهر", "Oral iron, blood count in a month", ""],
        [2, "نزلة معوية (A09)", "Gastroenteritis (A09)", "محلول جفاف وأكل خفيف", "Oral rehydration and light diet", "fever"]],
      derma: [[5, "حب شباب (L70.0)", "Acne vulgaris (L70.0)", "كريم موضعي بالليل وغسول، مراجعة بعد ٦ أسابيع", "Topical cream at night and a cleanser, review in 6 weeks", ""],
        [4, "إكزيما (L30.9)", "Eczema (L30.9)", "مرطب مرتين وكريم كورتيزون خفيف أسبوع", "Emollient twice daily, mild steroid cream for a week", "itch"],
        [3, "فطريات جلد (B35.4)", "Tinea corporis (B35.4)", "كريم مضاد فطريات ٣ أسابيع", "Antifungal cream for 3 weeks", "itch"],
        [3, "أرتيكاريا (L50.9)", "Urticaria (L50.9)", "مضاد هيستامين يومي أسبوعين", "Daily antihistamine for 2 weeks", "itch"],
        [2, "صدفية (L40.0)", "Psoriasis (L40.0)", "كريم فيتامين د مع كورتيزون، متابعة PASI", "Vitamin D + steroid cream, PASI follow-up", "pso"],
        [2, "كلف (L81.1)", "Melasma (L81.1)", "واقي شمس وكريم تفتيح", "Sunscreen and a lightening cream", ""],
        [2, "ثعلبة (L63.9)", "Alopecia areata (L63.9)", "حقن موضعي كل ٤ أسابيع", "Intralesional injections every 4 weeks", ""],
        [2, "سنط (B07)", "Viral warts (B07)", "كي بالتبريد، مراجعة بعد ٣ أسابيع", "Cryotherapy, review in 3 weeks", ""],
        [2, "قشرة دهنية (L21.9)", "Seborrhoeic dermatitis (L21.9)", "شامبو مضاد فطريات مرتين في الأسبوع", "Antifungal shampoo twice a week", "itch"]],
      laser: [[1, "جلسة ليزر إزالة شعر - الوش", "Laser hair removal - face", "الجلسة الجاية بعد ٤ أسابيع", "Next session in 4 weeks", ""],
        [1, "جلسة ليزر إزالة شعر - الدراعين", "Laser hair removal - arms", "الجلسة الجاية بعد ٦ أسابيع", "Next session in 6 weeks", ""],
        [1, "جلسة ليزر كربوني للبشرة", "Carbon laser facial", "واقي شمس أسبوع", "Sunscreen for a week", ""]],
      peds: [[5, "نزلة برد (J06.9)", "Common cold (J06.9)", "غسيل أنف بمحلول ملح وخافض حرارة بالوزن", "Saline nose drops, weight-based antipyretic", "fever"],
        [4, "التهاب لوز (J03.9)", "Acute tonsillitis (J03.9)", "مضاد حيوي شراب ١٠ أيام", "Antibiotic syrup for 10 days", "fever"],
        [3, "التهاب أذن وسطى (H66.9)", "Otitis media (H66.9)", "مسكن وخافض حرارة، مراجعة بعد ٣ أيام", "Pain relief and antipyretic, review in 3 days", "fever"],
        [3, "نزلة معوية (A09)", "Gastroenteritis (A09)", "محلول جفاف بعد كل مرة، زنك ١٠ أيام", "Oral rehydration after each stool, zinc for 10 days", "fever"],
        [5, "متابعة نمو وتطعيمات", "Well-child check and vaccines", "التطعيم الجاي في ميعاده، فيتامين د", "Next vaccine on schedule, vitamin D", ""],
        [2, "التهاب شعيبات (J21.9)", "Bronchiolitis (J21.9)", "غسيل أنف وجلسات بخار، علامات خطر اتشرحت للأم", "Nasal saline and steam, warning signs explained to the mother", "fever"],
        [2, "حساسية صدر (J45.9)", "Wheezy chest (J45.9)", "جلسة نيبولايزر وبخاخة بالشفاط", "Nebuliser session and an inhaler with spacer", ""],
        [2, "أنيميا نقص حديد (D50.9)", "Iron-deficiency anaemia (D50.9)", "حديد شراب ٣ شهور، صورة دم بعدها", "Iron syrup for 3 months, blood count after", ""]],
      ent: [[4, "التهاب جيوب أنفية (J32.9)", "Chronic sinusitis (J32.9)", "بخاخة كورتيزون للأنف وغسيل ملح ٦ أسابيع", "Steroid nasal spray and saline wash for 6 weeks", ""],
        [3, "التهاب لوز (J03.9)", "Acute tonsillitis (J03.9)", "مضاد حيوي ١٠ أيام", "Antibiotic for 10 days", "fever"],
        [3, "شمع في الودن (H61.2)", "Impacted ear wax (H61.2)", "نقط تليين ٥ أيام ثم شفط", "Softening drops for 5 days, then suction", "hear"],
        [3, "حساسية أنف (J30.4)", "Allergic rhinitis (J30.4)", "مضاد هيستامين وبخاخة أنف", "Antihistamine and a nasal spray", ""],
        [2, "التهاب أذن خارجية (H60.9)", "Otitis externa (H60.9)", "نقط أذن مضاد حيوي أسبوع", "Antibiotic ear drops for a week", ""],
        [2, "ضعف سمع حسي عصبي (H90.5)", "Sensorineural hearing loss (H90.5)", "رسم سمع كل ٦ شهور، تقييم سماعة", "Audiogram every 6 months, hearing aid assessment", "hear"],
        [2, "انحراف الحاجز الأنفي (J34.2)", "Deviated septum (J34.2)", "منظار أنف، مناقشة عملية", "Nasal endoscopy, discuss surgery", ""]],
      dent: [[5, "تسوس (K02.9)", "Dental caries (K02.9)", "حشو كومبوزيت للضرس", "Composite filling", "fill"],
        [3, "التهاب عصب (K04.0)", "Pulpitis (K04.0)", "علاج عصب على جلستين", "Root canal in two sessions", ""],
        [3, "التهاب لثة (K05.1)", "Gingivitis (K05.1)", "تنضيف جير وغسول", "Scaling and a mouthwash", ""],
        [2, "ضرس عقل مدفون (K01.1)", "Impacted wisdom tooth (K01.1)", "خلع جراحي، مضاد حيوي ومسكن", "Surgical extraction, antibiotic and pain relief", "ext"],
        [2, "كشف دوري", "Routine check-up", "تنضيف جير كل ٦ شهور", "Scaling every 6 months", ""]],
      gyn: [[4, "تكيس مبايض (E28.2)", "Polycystic ovaries (E28.2)", "تنظيم الدورة، تنزيل الوزن، سونار بعد ٣ شهور", "Cycle control, weight loss, ultrasound in 3 months", ""],
        [3, "التهاب مهبلي (N76.0)", "Vaginitis (N76.0)", "لبوس ٧ أيام وعلاج للزوج", "Pessaries for 7 days, partner treatment", ""],
        [3, "عدم انتظام الدورة (N92.6)", "Irregular periods (N92.6)", "تحاليل هرمونات وسونار", "Hormone tests and an ultrasound", ""],
        [2, "آلام الدورة (N94.6)", "Dysmenorrhoea (N94.6)", "مسكن قبل الدورة بيوم", "Pain relief from the day before the period", ""],
        [2, "أعراض سن اليأس (N95.1)", "Menopausal symptoms (N95.1)", "نصايح، كالسيوم وفيتامين د", "Advice, calcium and vitamin D", ""]],
      cardio: [[5, "ضغط مرتفع (I10)", "Hypertension (I10)", "بيسوبرولول ٥ مجم، قياس الضغط يوميًا", "Bisoprolol 5 mg, daily BP log", "htn"],
        [3, "قصور شرايين تاجية (I25.1)", "Coronary artery disease (I25.1)", "أسبرين وستاتين، إيكو كل سنة", "Aspirin and a statin, yearly echo", "htn"],
        [3, "خفقان (R00.2)", "Palpitations (R00.2)", "رسم قلب وهولتر ٢٤ ساعة", "ECG and a 24-hour Holter", ""],
        [2, "رجفان أذيني (I48.9)", "Atrial fibrillation (I48.9)", "مسيل دم وضبط النبض", "Anticoagulant and rate control", "af"],
        [2, "دهون عالية (E78.5)", "Dyslipidaemia (E78.5)", "ستاتين، دهون بعد ٣ شهور", "Statin, lipid profile in 3 months", "lipid"],
        [1, "ضعف عضلة القلب (I50.9)", "Heart failure (I50.9)", "مدر بول، وزن يومي، تقليل الملح", "Diuretic, daily weight, less salt", "hf"]],
      endo: [[6, "سكر نوع ٢ (E11.9)", "Type 2 diabetes (E11.9)", "ضبط جرعات العلاج، سكر تراكمي بعد ٣ شهور", "Adjust doses, HbA1c in 3 months", "dm"],
        [3, "قصور غدة درقية (E03.9)", "Hypothyroidism (E03.9)", "إلتروكسين صايم، TSH بعد ٦ أسابيع", "Levothyroxine fasting, TSH in 6 weeks", ""],
        [2, "نشاط غدة درقية (E05.9)", "Hyperthyroidism (E05.9)", "دوا مضاد للغدة، تحاليل كل شهر", "Antithyroid drug, monthly tests", ""],
        [3, "سمنة (E66.9)", "Obesity (E66.9)", "نظام أكل ومشي ٣٠ دقيقة يوميًا", "Diet plan and a daily 30-minute walk", "obese"],
        [2, "ما قبل السكر (R73.03)", "Prediabetes (R73.03)", "نظام أكل ومشي، سكر صايم بعد ٣ شهور", "Diet and walking, fasting glucose in 3 months", "predm"]],
      ophtha: [[5, "ضعف نظر (H52.1)", "Refractive error (H52.1)", "نظارة جديدة، كشف بعد سنة", "New glasses, review in a year", "refr"],
        [3, "مياه بيضاء (H25.9)", "Cataract (H25.9)", "تحضير لعملية فاكو", "Prepare for phaco surgery", "cat"],
        [2, "اشتباه جلوكوما (H40.0)", "Glaucoma suspect (H40.0)", "مجال إبصار وOCT، قياس ضغط العين كل ٣ شهور", "Visual field and OCT, eye pressure every 3 months", "glau"],
        [3, "التهاب ملتحمة (H10.9)", "Conjunctivitis (H10.9)", "قطرة مضاد حيوي أسبوع", "Antibiotic drops for a week", ""],
        [2, "جفاف العين (H04.12)", "Dry eye (H04.12)", "دموع صناعية ٤ مرات يوميًا", "Artificial tears four times a day", ""]],
      ortho: [[4, "خشونة الركبة (M17.1)", "Knee osteoarthritis (M17.1)", "علاج طبيعي ٦ أسابيع، تنزيل الوزن", "Physiotherapy for 6 weeks, weight loss", "knee"],
        [4, "ألم أسفل الظهر (M54.5)", "Low back pain (M54.5)", "مسكن وباسط عضلات، تمارين ظهر", "Pain relief and a muscle relaxant, back exercises", "pain"],
        [3, "التواء الكاحل (S93.4)", "Ankle sprain (S93.4)", "رباط ضاغط وراحة وثلج", "Compression bandage, rest and ice", "pain"],
        [2, "كتف متجمد (M75.0)", "Frozen shoulder (M75.0)", "علاج طبيعي وحقنة كورتيزون", "Physiotherapy and a steroid injection", "pain"],
        [2, "التهاب وتر أكيليس (M76.6)", "Achilles tendinitis (M76.6)", "راحة، فرش طبي، علاج طبيعي", "Rest, insoles, physiotherapy", "pain"],
        [2, "شوكة عظمية في الكعب (M72.2)", "Plantar fasciitis (M72.2)", "تمارين إطالة وفرش طبي", "Stretching and insoles", "pain"]]
    };

    function vitalsFor(sp, p, date, tag, nth) {
      var b = base[p.id], v;
      switch (sp) {
        case "im":
          v = adultV(p, date, { temp: tag === "fever" ? r1(37.9 + rnd()) : r1(36.6 + rnd() * 0.6), spo2: int(96, 99) });
          if (nth === 0) v.height = b.h;
          if (tag === "dm" || (p.chronic || []).indexOf(DM) > -1 || chance(0.25)) { v.glucose = jitter(b.glu, 18); v.glType = "random"; }
          if (chance(0.3)) v.waist = jitter(b.waist, 2);
          return v;
        case "cardio":
          v = adultV(p, date, { rhythm: tag === "af" ? "irregular" : "regular", spo2: int(95, 99), edema: tag === "hf" ? int(1, 2) : 0 });
          if (tag === "af") v.pulse = int(92, 126);
          if (nth === 0) v.height = b.h;
          return v;
        case "endo":
          v = adultV(p, date, { waist: jitter(b.waist, 2) });
          if (nth === 0) v.height = b.h;
          if (tag === "dm") { v.fbs = int(140, 230); v.ppbs = v.fbs + int(40, 90); }
          else if (tag === "predm") { v.fbs = int(100, 124); v.ppbs = int(140, 190); }
          else { v.fbs = int(82, 98); }
          return v;
        case "gyn":
          if (p.pregnancy) {
            var ga = days(p.pregnancy.lmp, date) / 7, pre = p.pregnancy.prePregWeight;
            v = { weight: r1(pre + (ga < 13 ? ga * 0.12 : 1.5 + (ga - 13) * 0.42) + norm() * 0.12), bp: [int(104, 122), int(64, 78)], pulse: int(78, 96), urineProt: "neg", urineGlu: "neg" };
            if (ga >= 12) v.fhr = int(132, 156);
            if (ga >= 20) v.sfh = Math.round(ga + norm() * 1);
            if (nth === 0) v.height = p.pregnancy.height;
            return v;
          }
          return adultV(p, date, nth === 0 ? { height: b.h } : null);
        case "derma": case "laser":
          if (sp === "laser") {
            var FZ = ["II", "III", "III", "IV", "IV", "V"], AREAS = ["face", "underarm", "legs", "arms", "bikini", "back"];
            return { fitz: FZ[(p.id.length + p.ar.length) % FZ.length], laserArea: AREAS[(p.ar.length * 7 + nth) % AREAS.length], laserSession: nth + 1,
              fluence: r1(Math.min(40, 14 + nth * 2 + rnd() * 2)), pain: int(1, 4) };
          }
          v = { weight: r1(b.w + norm() * 0.5) };
          if (tag === "itch") { v.itch = Math.max(0, 7 - nth * 2 + int(-1, 1)); v.bsaPct = Math.max(1, 9 - nth * 3 + int(-1, 1)); }
          if (tag === "pso") { v.pasi = r1(Math.max(1.2, 12 - nth * 4.5 + norm())); v.bsaPct = Math.max(1, Math.round(v.pasi * 0.9)); v.itch = int(2, 6); }
          return v;
        case "dent":
          return { bp: [jitter(b.sys, 5), jitter(b.dia, 4)], pulse: jitter(b.pulse + 6, 5), pain: tag === "ext" || tag === "fill" ? int(4, 8) : int(0, 3), dmft: int(2, 12) };
        case "ophtha":
          var vr = tag === "cat" ? r1(0.5 + rnd() * 0.5) : tag === "refr" ? r1(0.2 + rnd() * 0.5) : r1(rnd() * 0.3);
          v = { vaR: vr, vaL: r1(Math.max(0, vr + norm() * 0.15)), iopR: tag === "glau" ? int(22, 27) : int(12, 19), iopL: tag === "glau" ? int(21, 26) : int(12, 19) };
          if (tag === "glau") { v.cdrR = 0.6; v.cdrL = 0.55; }
          if (chance(0.3)) { v.bp = [jitter(b.sys, 6), jitter(b.dia, 4)]; }
          return v;
        case "ortho":
          v = adultV(p, date, { pain: Math.max(1, int(5, 8) - nth * 2) });
          if (tag === "knee") v.rom = Math.min(135, int(85, 105) + nth * 12);
          if (nth === 0) v.height = b.h;
          return v;
        case "ent":
          v = { temp: tag === "fever" ? r1(38 + rnd()) : r1(36.6 + rnd() * 0.5), pulse: jitter(b.pulse, 6), weight: r1(b.w + norm() * 0.5) };
          if (tag === "hear") { v.ptaR = int(22, 48); v.ptaL = v.ptaR + int(-6, 10); v.tymp = "A"; }
          return v;
        case "peds":
          v = kidV(p, date, tag === "fever");
          if (tag !== "fever") { v.rr = int(22, 32); v.spo2 = int(97, 99); }
          return v;
      }
      return null;
    }

    /* ---------- doctors: who they see and how busy they are ---------- */
    var NURSE = { main: "m-s-samar", tor: "m-n-amal", gam: "m-n-shahd", msh: "m-m-rania" };
    var DOCS = {
      "s-ahmed": { per: [3, 6], who: function (br) { return { ageMin: 22, ageMax: 82, branch: br }; } },
      "s-noha": { per: [3, 5], who: function (br) { return chance(0.15) ? { ageMin: 4, ageMax: 15, branch: br } : { ageMin: 16, ageMax: 60, sex: chance(0.68) ? "F" : "M", branch: br }; } },
      "n-ahmed": { per: [2, 3], who: function (br) { return { ageMin: 20, ageMax: 80, branch: br }; } },
      "n-noha": { per: [2, 3], who: function (br) { return { ageMin: 15, ageMax: 55, sex: chance(0.72) ? "F" : "M", branch: br }; } },
      "n-marwa": { per: [2, 3], who: function (br) { return { ageMonths: [1, 150], branch: br }; } },
      "n-karim": { per: [2, 3], who: function (br) { return { ageMin: 6, ageMax: 75, branch: br }; } },
      "n-yasser": { per: [2, 3], who: function (br) { return { ageMin: 8, ageMax: 70, branch: br }; } },
      "n-heba": { per: [2, 3], who: function (br) { return chance(0.55) ? { ageMin: 21, ageMax: 38, sex: "F", branch: br, preg: int(10, 38) } : { ageMin: 17, ageMax: 58, sex: "F", branch: br }; } },
      "n-tarek": { per: [2, 3], who: function (br) { return { ageMin: 38, ageMax: 84, branch: br, chronic: chance(0.6) ? [HTN] : null }; } },
      "n-hossam": { per: [2, 3], who: function (br) { return { ageMin: 18, ageMax: 78, branch: br }; } },
      "n-sara": { per: [2, 3], who: function (br) { return { ageMin: 18, ageMax: 72, branch: br, chronic: chance(0.55) ? [DM] : chance(0.2) ? [HYPO] : null }; } },
      "n-omar": { per: [2, 3], who: function (br) { return { ageMin: 8, ageMax: 82, branch: br }; } },
      "m-mona": { per: [4, 7], who: function (br) { return { ageMonths: chance(0.45) ? [0, 24] : [24, 168], branch: br }; } }
    };
    function svcOf(org, sp, kind) { return D.services.filter(function (s) { return s.org === org && s.sp === sp && s.kind === kind; })[0] || null; }

    var used = {};      /* doctor|date|hour taken */
    D.appointments.forEach(function (a) { used[a.doctor + "|" + a.date + "|" + a.from] = 1; });
    var hist = {};      /* patient|doctor -> [{date, kind, tag}] (done visits, oldest first) */
    D.visits.forEach(function (v) { var k = v.patient + "|" + v.doctor; (hist[k] = hist[k] || []).push({ date: v.date, tag: "" }); });
    var roster = {};    /* doctor -> generated patients */
    var gA = 0, gV = 0;

    function freeTimes(doc, date, sh, step, n) {
      var out = [], t, lv = D.leaveAt(doc, date) ;
      if (lv && !lv.hours) return out;
      for (t = sh.from; t <= sh.to - step; t += step) {
        if (used[doc + "|" + date + "|" + t]) continue;
        if (lv && lv.hours && t >= lv.hours.from && t < lv.hours.to) continue;
        out.push(t);
      }
      /* sample n, keep order */
      var keep = [];
      while (out.length && keep.length < n) keep.push(out.splice(Math.floor(rnd() * out.length), 1)[0]);
      return keep.sort(function (a, b) { return a - b; });
    }
    function lastVisit(pid, doc) { var h = hist[pid + "|" + doc]; return h && h.length ? h[h.length - 1] : null; }
    function addVisit(a, p, sp, tagRow) {
      var k = p.id + "|" + a.doctor, h = hist[k] = hist[k] || [], nth = h.length;
      gV++;
      var vid = "g-vs" + gV, row = tagRow, kept = tagRow;
      if (sp === "gyn" && p.pregnancy) {
        var ga = Math.floor(days(p.pregnancy.lmp, a.date) / 7);
        row = [0, "متابعة حمل - الأسبوع " + F.num(ga, "ar"), "Antenatal visit - week " + ga, ga < 14 ? "حمض الفوليك، سونار تأكيد نبض" : ga < 28 ? "حديد وكالسيوم، سونار مورفولوجي في ميعاده" : "حديد وكالسيوم، متابعة كل أسبوعين", ga < 14 ? "Folic acid, viability scan" : ga < 28 ? "Iron and calcium, anomaly scan on time" : "Iron and calcium, review every 2 weeks", "preg"];
      } else if (nth > 0 && h[nth - 1].row && chance(0.75)) {
        var pr = h[nth - 1].row; kept = pr;
        row = [0, pr[1] + " - متابعة", pr[2] + " - follow-up", nth > 1 ? "نفس العلاج، تحسن ملحوظ" : "كمّل نفس العلاج", nth > 1 ? "Same treatment, clear improvement" : "Continue the same treatment", pr[5]];
      }
      D.visits.push({ id: vid, org: a.org, branch: a.branch, patient: p.id, doctor: a.doctor, date: a.date, appointment: a.id, sp: sp, status: "done",
        dx: Q(row[1], row[2]), plan: Q(row[3], row[4]) });
      var vit = vitalsFor(sp, p, a.date, row[5], nth);
      if (vit) {
        var vr = { id: "g-v" + gV, org: a.org, patient: p.id, appointment: a.id, visit: vid, date: a.date, by: chance(0.85) ? NURSE[a.branch] : a.doctor };
        for (var key in vit) vr[key] = vit[key];
        D.vitals.push(vr);
      }
      h.push({ date: a.date, row: kept, tag: row[5] });
      /* labs that go with the visit */
      if (row[5] === "dm" && chance(0.6)) lab(p, a.date, { hba1c: r1(6.8 + rnd() * 3), fbs: int(130, 240) });
      if (row[5] === "lipid" || (row[5] === "htn" && chance(0.3))) lab(p, a.date, { tc: int(190, 270), hdl: int(34, 52), tg: int(130, 260), ldl: int(110, 180) });
      if (D.ageOf(p).years >= 60 && chance(0.25)) lab(p, a.date, { creatinine: r1(0.9 + rnd() * 0.8) });
      if (sp === "peds" && row[1].indexOf("أنيميا") > -1) lab(p, a.date, { hb: r1(8.9 + rnd() * 1.5) });
    }
    var gL = 0;
    function lab(p, date, vals) {
      var d = D.addDays(date, -int(1, 4));
      Object.keys(vals).forEach(function (t) { D.labs.push({ id: "g-lab" + (++gL), org: p.org, patient: p.id, date: d, test: t, value: vals[t], unit: D.labUnits[t] }); });
    }
    function mkAppt(doc, br, p, date, from, status, source) {
      var d = D.doctor(doc), sp = d.sp[0], last = lastVisit(p.id, doc), svc;
      var sh = D.shiftsOn(doc, date, [br]).filter(function (s) { return from >= s.from && from < s.to; })[0];
      if (sh) sp = sh.sp;
      if (sp === "laser") svc = svcOf(d.org, "laser", "session");
      else if (sp === "dent" && last) svc = svcOf(d.org, "dent", "procedure");
      else if (sp === "gyn") svc = svcOf(d.org, "gyn", last && p.pregnancy ? "followup" : "consult");
      else if (sp === "peds" && d.org === "mona" && D.ageOf(p, date).totalDays < 45) svc = D.service("m-nb-c");
      else svc = (last && svcOf(d.org, sp, "followup")) || svcOf(d.org, sp, "consult");
      if (sp === "dent" && last && last.tag === "ext") svc = D.service("n-dt-ex");
      gA++;
      var a = A("g-a" + gA, d.org, br, null, doc, p.id, date, from, svc.id, status, source);
      used[doc + "|" + date + "|" + from] = 1;
      D.appointments.push(a);
      return { a: a, sp: sp };
    }
    function srcPast() { return wpick([[40, "phone"], [22, "whatsapp"], [24, "walkin"], [14, "online"]]); }
    function srcFuture() { return wpick([[45, "phone"], [32, "whatsapp"], [23, "online"]]); }
    function dxRow(sp) { var list = DX[sp] || DX.im, w = list.map(function (r) { return [r[0], r]; }); return wpick(w); }

    /* returning patient for this doctor: last seen 6+ days ago, nothing booked after */
    function returning(doc, date) {
      var list = (roster[doc] || []).filter(function (p) {
        var l = lastVisit(p.id, doc); return l && days(l.date, date) >= 6 && days(l.date, date) <= 120 && !p._ahead;
      });
      return list.length ? pick(list) : null;
    }
    function fresh(doc, br, date, isNew) {
      var opts = DOCS[doc].who(br), p = newPatient(D.doctor(doc).org, opts, isNew, date);
      (roster[doc] = roster[doc] || []).push(p);
      return p;
    }
    function oldVisit(p, doc, br, date) {   /* an earlier visit months ago, before this window */
      var d = D.addDays(date, -int(45, 260)), sh = D.shiftsOn(doc, d, [br])[0], tries = 0;
      while (!sh && tries++ < 6) { d = D.addDays(d, -1); sh = D.shiftsOn(doc, d, [br])[0]; }
      if (!sh || d < "2025-11-01" || p.pregnancy || d <= p.dob) return;
      var t = freeTimes(doc, d, sh, 0.5, 1)[0]; if (t == null) return;
      var m = mkAppt(doc, br, p, d, t, "done", srcPast());
      addVisit(m.a, p, m.sp, dxRow(m.sp));
    }

    /* ---------- the past 30 days ---------- */
    var FROM = D.addDays(T0, -30);
    for (var day = FROM; day < T0; day = D.addDays(day, 1)) {
      Object.keys(DOCS).forEach(function (doc) {
        D.shiftsOn(doc, day).forEach(function (sh) {
          if (sh.id === "sh11") return;          /* Thursday evening overlaps his University shift */
          var svc = svcOf(D.doctor(doc).org, sh.sp, sh.sp === "laser" ? "session" : "consult"), step = svc && svc.minutes > 15 ? 0.5 : 0.25;
          var times = freeTimes(doc, day, sh, step, int(DOCS[doc].per[0], DOCS[doc].per[1]));
          times.forEach(function (t) {
            var st = wpick([[88, "done"], [6, "noshow"], [5, "cancelled"], [1, "left"]]);
            var p = chance(0.55) ? returning(doc, day) : null;
            if (!p) { var isNew = chance(0.55); p = fresh(doc, sh.branch, day, isNew); if (!isNew && st === "done") oldVisit(p, doc, sh.branch, day); }
            var m = mkAppt(doc, sh.branch, p, day, t, st, srcPast());
            if (st === "done") addVisit(m.a, p, m.sp, dxRow(m.sp));
          });
        });
      });
    }

    /* ---------- the two weeks ahead (today stays as written above) ---------- */
    for (var ahead = 1; ahead <= 14; ahead++) {
      var fd = D.addDays(T0, ahead);
      Object.keys(DOCS).forEach(function (doc) {
        D.shiftsOn(doc, fd).forEach(function (sh) {
          if (sh.id === "sh11") return;
          var svc = svcOf(D.doctor(doc).org, sh.sp, sh.sp === "laser" ? "session" : "consult"), step = svc && svc.minutes > 15 ? 0.5 : 0.25;
          var per = DOCS[doc].per, n = ahead <= 3 ? int(per[0], per[1]) : ahead <= 7 ? int(Math.max(1, per[0] - 1), per[1] - 1) : int(0, Math.max(1, per[0] - 1));
          freeTimes(doc, fd, sh, step, n).forEach(function (t) {
            var p = chance(0.5) ? returning(doc, fd) : null;
            if (!p) p = fresh(doc, sh.branch, fd, true);
            p._ahead = true;
            var st = wpick([[ahead <= 2 ? 45 : 70, "booked"], [ahead <= 2 ? 50 : 25, "confirmed"], [5, "cancelled"]]);
            mkAppt(doc, sh.branch, p, fd, t, st, srcFuture());
          });
        });
      });
    }
    D.patients.forEach(function (p) { delete p._ahead; });
    numberQueue();

    /* ---------- every finished appointment has its visit row ---------- */
    var DXSP = {
      im: [["متابعة ضغط (I10)", "Hypertension review (I10)"], ["التهاب حلق حاد (J02)", "Acute pharyngitis (J02)"], ["نزلة معوية (A09)", "Gastroenteritis (A09)"]],
      cardio: [["متابعة قلب - ضغط (I10)", "Cardiac review - hypertension (I10)"], ["خفقان (R00.2)", "Palpitations (R00.2)"]],
      endo: [["متابعة سكر نوع ٢ (E11)", "Type 2 diabetes review (E11)"], ["قصور غدة درقية (E03)", "Hypothyroidism (E03)"]],
      peds: [["نزلة برد (J00)", "Common cold (J00)"], ["متابعة نمو وتطعيمات", "Well-child check and vaccines"]],
      gyn: [["متابعة حمل", "Antenatal visit"], ["التهاب مهبلي (N76)", "Vaginitis (N76)"]],
      derma: [["حب شباب (L70)", "Acne vulgaris (L70)"], ["إكزيما (L30)", "Eczema (L30)"], ["فطريات جلد (B35)", "Tinea (B35)"]],
      laser: [["جلسة ليزر إزالة شعر", "Laser hair-removal session"]],
      dent: [["تسوس (K02)", "Dental caries (K02)"], ["تنضيف جير", "Scaling"]],
      ophtha: [["قصر نظر (H52.1)", "Myopia (H52.1)"], ["التهاب ملتحمة (H10)", "Conjunctivitis (H10)"]],
      ortho: [["خشونة ركبة (M17)", "Knee osteoarthritis (M17)"], ["ألم أسفل الضهر (M54.5)", "Low back pain (M54.5)"]],
      ent: [["التهاب أذن وسطى (H66)", "Otitis media (H66)"], ["التهاب جيوب (J01)", "Sinusitis (J01)"]]
    };
    function hashOf(s) { var x = 7; for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 9973; return x; }
    var visitOfAppt = {}; D.visits.forEach(function (v) { if (v.appointment) visitOfAppt[v.appointment] = v; });
    D.appointments.forEach(function (a) {
      if (a.status !== "done" || visitOfAppt[a.id]) return;
      var dc = D.doctor(a.doctor), sv = D.service(a.service), sp0 = (sv && sv.sp) || dc.sp[0], list = DXSP[sp0] || [[sv ? sv.ar : "كشف", sv ? sv.en : "Visit"]];
      var pk = list[hashOf(a.id) % list.length], v = { id: "vs-" + a.id, org: a.org, branch: a.branch, patient: a.patient, doctor: a.doctor, date: a.date, appointment: a.id, sp: sp0, status: "done",
        dx: Q(pk[0], pk[1]), plan: Q("العلاج في الروشتة، ويرجع لو احتاج", "Treatment as prescribed; return if needed") };
      D.visits.push(v); visitOfAppt[a.id] = v;
      D.vitals.forEach(function (x) { if (x.appointment === a.id && !x.visit) x.visit = v.id; });
    });
    /* a past visit moves to the nearest day the doctor works in that branch (days are Saturday-first) */
    var apptById = {}; D.appointments.forEach(function (a) { apptById[a.id] = a; });
    var takenDay = {}; D.visits.forEach(function (v) { takenDay[v.patient + "|" + v.date] = (takenDay[v.patient + "|" + v.date] || 0) + 1; });
    D.visits.forEach(function (v) {
      if (v.date >= T0) return;
      var shs = D.shiftsOf(v.doctor).filter(function (s) { return s.branch === v.branch; });
      if (!shs.length) return;
      var shiftOn = function (iso) { var di = D.dayIndex(iso); return shs.filter(function (s) { return s.days.indexOf(di) > -1; })[0] || null; };
      if (shiftOn(v.date)) return;
      var nd = null;
      for (var k = 1; k <= 6 && !nd; k++) [D.addDays(v.date, -k), D.addDays(v.date, k)].forEach(function (c) {
        if (!nd && c < T0 && shiftOn(c) && !takenDay[v.patient + "|" + c]) nd = c;
      });
      if (!nd) return;
      var old = v.date, sh = shiftOn(nd);
      takenDay[v.patient + "|" + old]--; takenDay[v.patient + "|" + nd] = 1;
      v.date = nd;
      var a = apptById[v.appointment];
      if (a && a.date === old) { a.date = nd; if (!(a.from >= sh.from && a.from < sh.to)) a.from = sh.from + 0.5; }
      D.vitals.forEach(function (x) { if (x.visit === v.id && x.date === old) x.date = nd; });
    });

    /* ---------- invoices for every finished visit that has none ---------- */
    for (var k0 in idx) delete idx[k0];   /* lookups must see the new patients and appointments */
    var CASHIER = { main: "m-s-sara", tor: "m-n-mahmoud", gam: "m-n-esraa", msh: "m-m-rania" };
    var EXTRA = {                          /* sometimes billed with the visit: [service, probability] */
      "s-ahmed": [["s-ecg", 0.12], ["s-inj", 0.08]], "n-tarek": [["n-ecg", 0.45], ["n-echo", 0.12]], "n-omar": [["n-op-iop", 0.3], ["n-op-oct", 0.06]],
      "n-heba": [["n-gy-us", 0.55]], "n-sara": [["n-ed-a1c", 0.25]], "n-karim": [["n-en-sc", 0.12]], "n-marwa": [["n-inj", 0.05]], "m-mona": [["m-neb", 0.08], ["m-inj", 0.05]],
      "n-ahmed": [["n-ecg", 0.08], ["n-inj", 0.06]], "n-hossam": [["n-or-inj", 0.08], ["n-or-cast", 0.05]]
    };
    var CN_REASONS = [Q("المريضة دفعت وبعدين الدكتور اعتذر عن الكشف", "Paid, then the doctor had to cancel the visit"), Q("السونار اتحسب مرتين بالغلط", "Ultrasound charged twice by mistake"),
      Q("المريض رجع في الجلسة قبل ما تبدأ", "Patient withdrew before the session started")];
    var hasInv = {}; D.invoices.forEach(function (i) { if (i.appointment) hasInv[i.appointment] = 1; });
    var past = D.appointments.filter(function (a) { return a.status === "done" && a.date < T0 && !hasInv[a.id]; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.from - b.from; });
    var lastConsult = {}, freeUsed = {}, cnSeq = { main: 3, tor: 1, gam: 2, msh: 1 }, fresh_ = [];
    past.forEach(function (a) {
      var p = D.patient(a.patient), s = D.service(a.service), lines = [], note = null;
      var lk = a.patient + "|" + a.doctor, lc = lastConsult[lk], free = s.kind === "followup" && s.freeWithinDays && lc && !freeUsed[lk] && days(lc, a.date) <= s.freeWithinDays;
      if (s.kind === "consult") { lastConsult[lk] = a.date; freeUsed[lk] = false; }
      if (free) freeUsed[lk] = true;
      var price = free ? 0 : D.price(s.id, a.doctor, a.branch), disc = 0;
      if (p.payer && p.payer.pct && price) { disc = Math.floor(price * p.payer.pct / 100); note = Q(p.payer.ar, p.payer.en); }
      else if (price && chance(0.04)) { disc = Math.floor(price * (D.member(CASHIER[a.branch]).discountCap || 10) / 100 / 5) * 5; note = disc ? Q("خصم مجاملة", "Courtesy discount") : null; }
      lines.push({ service: s.id, ar: s.ar, en: s.en, qty: 1, price: price, discount: Math.min(disc, price) });
      if (free) note = Q("متابعة مجانية خلال " + F.count(s.freeWithinDays, "day", "ar") + " من الكشف", "Free follow-up within " + s.freeWithinDays + " days of the consult");
      (EXTRA[a.doctor] || []).forEach(function (x) {
        if (!chance(x[1])) return; var e = D.service(x[0]);
        lines.push({ service: e.id, ar: e.ar, en: e.en, qty: 1, price: D.price(e.id, a.doctor, a.branch), discount: 0 });
      });
      var total = lines.reduce(function (t, l) { return t + l.qty * l.price - l.discount; }, 0);
      var method = wpick([[86, "cash"], [6, "instapay"], [5, "card"], [3, "wallet"]]), status = "paid", paid = total, cn = null;
      var roll = p.gen ? rnd() : 1;        /* named patients keep their written balances */
      if (total > 0 && roll < 0.04) { status = "partial"; paid = Math.max(50, Math.floor(total * (0.3 + rnd() * 0.4) / 50) * 50); if (paid >= total) paid = total - 50; }
      else if (total > 0 && roll < 0.055) { status = "unpaid"; paid = 0; }
      else if (total > 0 && roll < 0.063 && a.date >= D.addDays(T0, -30)) { status = "credit"; cn = { no: null, amount: total, reason: pick(CN_REASONS) }; }
      else if (total > 0 && roll < 0.068) { status = "void"; paid = 0; note = Q("اتعملت على مريض تاني بالغلط، اتلغت واتعملت صح", "Issued to the wrong patient by mistake; voided and re-issued"); }
      var inv = { id: "inv-" + a.id, no: null, org: a.org, branch: a.branch, patient: a.patient, doctor: a.doctor, appointment: a.id, date: a.date,
        time: Math.round((a.from + a.dur / 60) * 100) / 100, lines: lines, total: total, paid: paid, method: method, status: status, cashier: CASHIER[a.branch], note: note };
      if (free) inv.followup = true;
      if (cn) inv.creditNote = cn;
      D.invoices.push(inv); fresh_.push(inv);
    });
    /* credit notes: one series per branch, in date order (the existing one keeps its number) */
    var cnTaken = {}; D.invoices.forEach(function (i) { if (i.creditNote && i.creditNote.no) cnTaken[i.creditNote.no] = 1; });
    fresh_.filter(function (i) { return i.creditNote; }).forEach(function (i) {
      var no; do { no = D.docNo("CN", i.branch, cnSeq[i.branch]++); } while (cnTaken[no]); i.creditNote.no = no;
    });
    /* invoice numbers: today's run on from each branch's series; earlier ones count back from there, newest first */
    var TOP = { main: 2390, tor: 3120, gam: 1240, msh: 880 };
    var Y = T0.slice(0, 4);
    Object.keys(TOP).forEach(function (br) {
      var b = D.branch(br), o = D.org(b.org);
      var olds = D.invoices.filter(function (i) { return i.branch === br && i.date < T0; })
        .sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : c.time - a.time; });
      var n = { }; n[Y] = TOP[br]; n[+Y - 1] = Math.round(TOP[br] * 0.62);
      olds.forEach(function (i) { var y = i.date.slice(0, 4); if (n[y] == null) n[y] = 900; i.no = o.invPrefix + "-" + b.code + "-" + y + "-" + pad(n[y]--, 6); });
    });

    /* balances: open invoices carry each patient's debt; the hand-written debts of named patients stay as they were */
    D.patients.forEach(function (p) {
      var inv = D.invoices.filter(function (i) { return i.patient === p.id && i.status !== "void" && i.status !== "credit"; })
        .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
      var open = inv.reduce(function (t, i) { return t + (i.total - i.paid); }, 0), want = p.debt || 0;
      if (!p.gen && want > open) {          /* move the remainder onto their latest paid invoices */
        var left = want - open;
        inv.filter(function (i) { return i.date < T0 && i.paid > 0; }).forEach(function (i) {
          if (left <= 0) return; var take = Math.min(left, i.paid); i.paid -= take; left -= take; i.status = i.paid > 0 ? "partial" : "unpaid";
        });
        open = inv.reduce(function (t, i) { return t + (i.total - i.paid); }, 0);
      }
      p.debt = open;
      delete p.gen;
    });

    /* follow-up windows for patients seen for a consult in the last days */
    D.patients.forEach(function (p) {
      if (p.followupUntil) return;
      var a = D.patientAppointments(p.id).filter(function (x) { return x.status === "done" && x.date < T0 && D.service(x.service).kind === "consult"; })[0];
      var fu = a && svcOf(p.org, D.service(a.service).sp, "followup");
      if (a && fu && fu.freeWithinDays && days(a.date, T0) <= fu.freeWithinDays - 2 && chance(0.5)) p.followupUntil = D.addDays(a.date, fu.freeWithinDays);
    });
  })();
  for (var ik in idx) delete idx[ik];

  /* =====================================================================
     Clinic operations data (runs after the practice volume, so every invoice and
     appointment exists): roles and permissions, branch hours per day, visit types and
     sessions, price lists, follow-up policy, payers and claims, payments and receipts,
     doctor commission and payouts, expenses, packages, lab and imaging orders,
     vaccinations, the antenatal plan, medicines and family links, queue timings,
     waitlist, stock costs and the cold chain.
     ===================================================================== */
  (function () {
    var F = D.fmt, T0 = D.today;
    function Q(ar, en) { return { ar: ar, en: en }; }
    function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
    function parse(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
    function days(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
    function hash(s) { var x = 7; s = String(s); for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 999983; return x; }
    function r2(x) { return Math.round(x * 100) / 100; }
    function svc(id) { return D.service(id); }
    function clearIdx() { for (var k in idx) delete idx[k]; }

    /* ---------------- Roles and permissions ---------------- */
    D.perms = ["revenue.own", "revenue.all", "refund", "discount.10", "discount.25", "discount.any", "price.edit", "rx.sign", "rx.draft", "visit.sign", "cash.close", "expense.add", "settings"];
    D.permLabels = {
      "revenue.own": Q("يشوف إيراده هو بس", "Sees own revenue"), "revenue.all": Q("يشوف إيراد كل الدكاترة", "Sees all doctors' revenue"),
      refund: Q("يرجّع فلوس (مرتجع)", "Refunds money"), "discount.10": Q("خصم لحد ١٠٪", "Discount up to 10%"), "discount.25": Q("خصم لحد ٢٥٪", "Discount up to 25%"),
      "discount.any": Q("أي خصم أو مجاني", "Any discount or free"), "price.edit": Q("يعدّل الأسعار", "Edits prices"), "rx.sign": Q("يوقّع ويطبع الروشتة", "Signs and prints prescriptions"),
      "rx.draft": Q("يكتب مسودة روشتة", "Drafts prescriptions"), "visit.sign": Q("يقفل الكشف", "Signs the visit"), "cash.close": Q("يقفل الخزنة", "Closes the cash drawer"),
      "expense.add": Q("يسجّل مصروف", "Adds expenses"), settings: Q("الإعدادات", "Settings")
    };
    D.rolePerms = {
      all: D.perms.slice(), owner: D.perms.slice(),
      manager: ["revenue.all", "refund", "discount.10", "discount.25", "price.edit", "cash.close", "expense.add"],
      doctor: ["revenue.own", "discount.any", "rx.sign", "rx.draft", "visit.sign"],     /* any discount: on his own patients only */
      nurse: [],
      reception: ["discount.10", "cash.close", "expense.add"],
      cashier: ["discount.10", "cash.close", "expense.add"],
      secretary: ["rx.draft"]
    };
    D.can = function (role, perm) { return (D.rolePerms[role] || []).indexOf(perm) > -1; };
    /* may a viewer with `role` (and, for a doctor, his own doctor id) see `doctorId`'s money? */
    D.canSeeRevenue = function (role, doctorId, viewerDoctorId) {
      if (D.can(role, "revenue.all")) return true;
      if (D.can(role, "revenue.own")) return !!doctorId && doctorId === viewerDoctorId;
      return false;
    };

    /* ---------------- Staff: PIN, mobile login, device lock, the doctor's assistant ---------------- */
    D.demoPin = "1234";
    D.staff.push({ id: "m-n-nesma", org: "nile", ar: "نسمة عادل الشربيني", en: "Nesma Adel El-Sherbiny", ini: "نع", phone: "0100 000 2008",
      grants: [{ role: "secretary", branches: ["tor"] }], assists: "n-tarek", discountCap: 0, lastActive: Q("النهارده ٤:٣٠ م", "Today 4:30 pm") });
    D.staff.forEach(function (m) {
      var roles = m.grants.map(function (g) { return g.role; });
      m.pin = m.status !== "invited" && m.status !== "inactive";
      m.mobileLogin = roles.indexOf("owner") > -1 || roles.indexOf("doctor") > -1 || roles.indexOf("manager") > -1;
      var br = m.grants[0].branches === "all" ? null : m.grants[0].branches[0];
      m.deviceLock = roles.indexOf("cashier") > -1 && br ? { kind: "device", value: "RCP-" + D.branchCode(br) + "-01", label: Q("كمبيوتر الاستقبال — " + D.branch(br).shortAr, "Reception PC — " + D.branch(br).shortEn) } : null;
    });
    /* doctor seats in the subscription (staff accounts are unlimited) */
    var SEATS = { selim: 2, nile: 10, mona: 1 };   /* = the doctors billed on each subscription */
    D.seatsOf = function (orgId) {
      var docs = D.doctorsOf(orgId).length, limit = Math.max(docs, SEATS[orgId] || docs);
      var staff = D.staff.filter(function (m) { return m.org === orgId && !m.doctor && m.status !== "inactive"; }).length;
      return { doctors: docs, doctorLimit: limit, included: 1, extraDoctors: Math.max(0, limit - 1), extraPrice: D.launchPlan.periods.monthly.extraDoctor, staff: staff, staffUnlimited: true };
    };

    /* ---------------- Branches: hours per weekday and session, map, WhatsApp ---------------- */
    var HOURS = { main: { am: [10, 15], pm: [15, 21] }, tor: { am: [10, 15], pm: [15, 23] }, gam: { pm: [16, 23] }, msh: { am: [12, 16], pm: [16, 21] } };
    var GEO = { main: "31.0425,31.3807", tor: "31.0371,31.3626", gam: "31.0445,31.3533", msh: "31.0452,31.3549" };
    var WA = { main: "0100 000 1199", tor: "0100 000 2299", gam: "0100 000 3399", msh: "0100 000 4499" };
    D.branches.forEach(function (b) {
      var h = HOURS[b.id] || { pm: [b.hours.from, b.hours.to] };
      for (var d = 0; d < 7; d++) {
        b.hours[d] = b.closedDays.indexOf(d) > -1 ? [] : ["am", "pm"].filter(function (s) { return h[s]; }).map(function (s) { return { session: s, from: h[s][0], to: h[s][1] }; });
      }
      b.map = "https://www.google.com/maps?q=" + (GEO[b.id] || "31.04,31.37");
      b.whatsapp = WA[b.id] || b.phone;
    });
    D.branchHours = function (branchId, iso) { var b = D.branch(branchId); return b ? (b.hours[D.dayIndex(iso || T0)] || []) : []; };

    /* ---------------- Visit types, durations, sessions and booking limits ---------------- */
    D.visitTypes = [
      { id: "new", ar: "كشف جديد", en: "New visit", min: 20, priceList: "normal", kind: "consult" },
      { id: "followup", ar: "استشارة / متابعة", en: "Follow-up", min: 10, priceList: "normal", kind: "followup" },
      { id: "urgent", ar: "كشف مستعجل", en: "Urgent visit", min: 15, priceList: "urgent", kind: "consult" },
      { id: "home", ar: "زيارة منزلية", en: "Home visit", min: 60, priceList: "home", kind: "consult" },
      { id: "procedure", ar: "إجراء أو جلسة", en: "Procedure or session", min: 30, priceList: "normal", kind: "procedure" }
    ];
    var DUR = { "n-hossam": { "new": 30, followup: 15 }, "n-tarek": { followup: 15 }, "n-heba": { followup: 15 }, "n-yasser": { procedure: 45 }, "m-mona": { "new": 15 }, "s-noha": { "new": 15 } };
    D.doctors.forEach(function (d) { d.durations = DUR[d.id] || {}; });
    D.visitTypesFor = function (doctorId) {
      var o = (D.doctor(doctorId) || {}).durations || {};
      return D.visitTypes.map(function (v) { var c = {}; for (var k in v) c[k] = v[k]; if (o[v.id]) c.min = o[v.id]; return c; });
    };
    D.visitType = function (id) { return D.visitTypes.filter(function (v) { return v.id === id; })[0] || null; };
    D.SESSIONS = { am: Q("الصبح", "Morning"), pm: Q("بالليل", "Evening") };
    D.shifts.forEach(function (s) {
      s.session = s.from < 13 ? "am" : "pm";   /* a shift that starts after midday is the evening session */
      var mins = D.visitTypesFor(s.doctor)[0].min;
      s.limit = Math.max(6, Math.min(24, Math.floor((s.to - s.from) * 60 / mins)));
    });
    D.sessionsOf = function (doctorId, branchId, iso) {
      iso = iso || T0;
      return D.shiftsOn(doctorId, iso, branchId && branchId !== "all" ? [branchId] : null).map(function (s) {
        var booked = D.appointments.filter(function (a) { return a.doctor === doctorId && a.date === iso && a.branch === s.branch && a.status !== "cancelled" && a.from >= s.from && a.from < s.to; }).length;
        return { shift: s.id, branch: s.branch, session: s.session, from: s.from, to: s.to, limit: s.limit, booked: booked, free: Math.max(0, s.limit - booked), over: Math.max(0, booked - s.limit) };
      });
    };

    /* ---------------- Price lists (normal / urgent / home / late / payer) ---------------- */
    D.priceLists = [
      { id: "normal", kind: "base", ar: "السعر العادي", en: "Normal", rule: null },
      { id: "urgent", kind: "time", ar: "كشف مستعجل", en: "Urgent", rule: { pct: 50 } },
      { id: "home", kind: "place", ar: "زيارة منزلية", en: "Home visit", rule: { pct: 100 } },
      { id: "late", kind: "time", ar: "بعد ١٠ بالليل", en: "Late (after 10 pm)", rule: { pct: 25 }, after: 22 },
      { id: "corp-delta", kind: "payer", ar: "أسعار عقد الدلتا للغزل والنسيج", en: "Delta Spinning contract prices", rule: { pct: -10 } },
      { id: "ins-care", kind: "payer", ar: "أسعار الرعاية المتكاملة للتأمين", en: "Integrated Care insurance prices", rule: { pct: -15 } }
    ];
    D.prices.push({ org: "nile", service: "n-cd-c", doctor: null, branch: null, list: "ins-care", price: 320 },
      { org: "nile", service: "n-im-c", doctor: "n-ahmed", branch: "tor", list: "urgent", price: 400 });
    /* most specific row of that list wins (doctor+branch > doctor > branch); otherwise the list's rule on the normal price */
    D.price = function (serviceId, doctorId, branchId, listId) {
      var s = D.service(serviceId); if (!s) return 0;
      var list = listId || "normal", best = null, bestScore = -1;
      D.prices.forEach(function (p) {
        if (p.service !== serviceId || (p.list || "normal") !== list) return;
        if (p.doctor && p.doctor !== doctorId) return;
        if (p.branch && p.branch !== branchId) return;
        var score = (p.doctor ? 2 : 0) + (p.branch ? 1 : 0);
        if (score > bestScore || (score === bestScore && p.session))  /* a session exception beats the sample row */ { best = p; bestScore = score; }
      });
      if (best) return best.price;
      if (list === "normal") return s.base;
      var L = D.priceLists.filter(function (x) { return x.id === list; })[0], base = D.price(serviceId, doctorId, branchId, "normal");
      if (!L || !L.rule) return base;
      if (L.rule.fixed != null) return L.rule.fixed;
      return Math.round(base * (100 + L.rule.pct) / 100 / 5) * 5;
    };
    /* price exceptions set on the services & prices screen in this session (sessionStorage "tamargi.prices.overrides"),
       checked and applied here so the cashier and every other screen charge the same price */
    (function () {
      var a = null, ss = null; try { ss = typeof window !== "undefined" ? window.sessionStorage : null; a = JSON.parse((ss && ss.getItem("tamargi.prices.overrides")) || "[]"); } catch (e) { a = null; }
      if (!(a instanceof Array)) return;
      var LIST_IDS = D.priceLists.map(function (l) { return l.id; });
      a.slice(0, 200).forEach(function (p) {
        if (!p || typeof p.service !== "string" || !D.service(p.service) || typeof p.price !== "number" || !(p.price >= 0 && p.price <= 100000)) return;
        if (p.doctor != null && (typeof p.doctor !== "string" || !D.doctor(p.doctor))) return;
        if (p.branch != null && typeof p.branch !== "string") return;
        if (p.list != null && LIST_IDS.indexOf(p.list) < 0) return;
        D.prices.push({ org: typeof p.org === "string" ? p.org : null, service: p.service, doctor: p.doctor || null, branch: p.branch || null, list: p.list || "normal", price: Math.round(p.price), session: true });
      });
      D._priceOverridesLoaded = true;
    })();

    /* ---------------- Follow-up policy: free, then reduced, then full ---------------- */
    D.followupPolicy = { selim: { freeDays: 14, reducedDays: 30, reducedPct: 50 }, nile: { freeDays: 10, reducedDays: 30, reducedPct: 50 }, mona: { freeDays: 7, reducedDays: 21, reducedPct: 50 } };
    /* -> { kind: "free"|"reduced"|"full", fee, full, until, consultOn } (one free follow-up per consult) */
    /* asDone: the id of the visit in progress, counted as done (the doctor picks the next follow-up before finishing) */
    D.followupFee = function (patientId, doctorId, iso, branchId, asDone) {
      iso = iso || T0;
      var d = D.doctor(doctorId); if (!d || !D.patient(patientId)) return null;
      var br = branchId || D.doctorBranches(doctorId)[0], pol = D.followupPolicy[d.org] || { freeDays: 0, reducedDays: 0, reducedPct: 0 };
      var cs = D.mainService(d.org, d.sp[0]), full = cs ? D.price(cs.id, doctorId, br) : 0;
      /* a visit done today counts for a follow-up booked today or later (a consult seen this morning opens its free window now) */
      var mine = D.appointments.filter(function (a) { return a.patient === patientId && a.doctor === doctorId && (a.status === "done" || (asDone && a.id === asDone)) && a.date <= iso; });
      var consults = mine.filter(function (a) { var s = svc(a.service); return s && s.kind === "consult"; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
      if (!consults.length) return { kind: "full", fee: full, full: full, until: null, consultOn: null };
      var c0 = consults[0].date, gap = days(c0, iso);
      /* the free follow-up is used by a follow-up visit before this date (the visit being priced itself does not use it up) */
      var usedFree = mine.some(function (a) { var s = svc(a.service); return s && s.kind === "followup" && a.date > c0 && (a.date < iso || a.id === asDone); });
      if (gap <= pol.freeDays && !usedFree) return { kind: "free", fee: 0, full: full, until: D.addDays(c0, pol.freeDays), consultOn: c0 };
      if (gap <= pol.reducedDays) return { kind: "reduced", fee: Math.round(full * (100 - pol.reducedPct) / 100 / 5) * 5, full: full, until: D.addDays(c0, pol.reducedDays), consultOn: c0 };
      return { kind: "full", fee: full, full: full, until: null, consultOn: c0 };
    };
    /* one source for the free follow-up window: patient.followupUntil comes from D.followupFee for the doctor of the last consult,
       so the banner, the queue, the booking and the cashier show the same end date */
    D.patients.forEach(function (p) {
      var last = D.appointments.filter(function (a) { var s = svc(a.service); return a.patient === p.id && a.status === "done" && a.date < T0 && s && s.kind === "consult"; })
        .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })[0];
      var f = last ? D.followupFee(p.id, last.doctor, T0, last.branch) : null;
      if (f && f.kind === "free") p.followupUntil = f.until; else delete p.followupUntil;
    });

    /* ---------------- Payers: companies, syndicates, insurance (fictional, marked as samples) ---------------- */
    function PY(id, org, kind, ar, en, coverPct, discountPct, priceList, extra) {
      var p = { id: id, org: org, kind: kind, ar: ar, en: en, coverPct: coverPct, discountPct: discountPct, priceList: priceList || "normal",
        needsApproval: [], cardRequired: false, claimCycle: "monthly", contact: null, contract: null };
      if (extra) for (var k in extra) p[k] = extra[k];
      return p;
    }
    D.payerKinds = { corporate: Q("شركة", "Company"), syndicate: Q("نقابة", "Syndicate"), insurance: Q("تأمين طبي", "Insurance") };
    D.payers = [
      PY("pay-s-teach", "selim", "syndicate", "نقابة المعلمين بالدقهلية (نموذج)", "Dakahlia Teachers' Syndicate (sample)", 0, 10, "normal", { contract: "تعاقد نقابة المعلمين · خصم ١٠٪", cardRequired: true }),
      PY("pay-s-law", "selim", "syndicate", "نقابة المحامين بالمنصورة (نموذج)", "Mansoura Lawyers' Syndicate (sample)", 0, 15, "normal", { contract: "تعاقد نقابة المحامين · خصم ١٥٪", cardRequired: true }),
      PY("pay-n-eng", "nile", "syndicate", "نقابة المهندسين بالدقهلية (نموذج)", "Dakahlia Engineers' Syndicate (sample)", 0, 20, "normal", { contract: "تعاقد نقابة المهندسين · خصم ٢٠٪", cardRequired: true }),
      PY("pay-n-uni", "nile", "corporate", "العاملين بالجامعة — عقد خصم (نموذج)", "University staff — discount contract (sample)", 0, 10, "normal", { contract: "تعاقد العاملين بالجامعة · خصم ١٠٪", cardRequired: true }),
      PY("pay-n-fam", "nile", "corporate", "أسر العاملين بالمجمع", "Centre staff families", 0, 10, "normal", { contract: "أسر العاملين بالمجمع · خصم ١٠٪" }),
      PY("pay-n-delta", "nile", "corporate", "شركة الدلتا للغزل والنسيج — عقد علاج الموظفين (نموذج)", "Delta Spinning & Weaving Co. — staff medical contract (sample)", 80, 0, "corp-delta",
        { needsApproval: ["imaging", "n-echo", "n-or-inj"], cardRequired: true, contact: Q("إدارة الشؤون الطبية بالشركة · 050 000 7100", "Company medical affairs · 050 000 7100") }),
      PY("pay-n-care", "nile", "insurance", "شركة الرعاية المتكاملة لإدارة التأمين الطبي (نموذج)", "Integrated Care Medical Insurance Administrator (sample)", 85, 0, "ins-care",
        { needsApproval: ["imaging", "n-echo", "n-op-oct", "n-or-inj", "n-en-sc"], cardRequired: true, contact: Q("خدمة مقدمي الخدمة · 050 000 7200", "Provider service line · 050 000 7200") }),
      PY("pay-m-doc", "mona", "syndicate", "نقابة الأطباء بالدقهلية (نموذج)", "Dakahlia Doctors' Syndicate (sample)", 0, 15, "normal", { contract: "تعاقد نقابة الأطباء · خصم ١٥٪", cardRequired: true }),
      PY("pay-m-nurse", "mona", "syndicate", "نقابة التمريض (نموذج)", "Nursing Syndicate (sample)", 0, 10, "normal", { contract: "تعاقد نقابة التمريض · خصم ١٠٪" })
    ];
    D.payer = function (id) { return D.payers.filter(function (p) { return p.id === id; })[0] || null; };
    function payerRef(pr, extra) {
      var o = { id: pr.id, ar: pr.ar, en: pr.en, pct: pr.discountPct, cover: pr.coverPct };
      for (var k in extra) o[k] = extra[k];
      return o;
    }
    /* contract patients from the practice volume get their payer id and card */
    D.patients.forEach(function (p) {
      if (!p.payer || p.payer.id) return;
      var pr = D.payers.filter(function (x) { return x.org === p.org && x.contract === p.payer.ar; })[0];
      if (pr) p.payer = payerRef(pr, { memberNo: pr.id.split("-")[2].toUpperCase() + "-" + pad(hash(p.id) % 100000, 5), validTo: "2027-06-30", relation: "self" });
    });
    /* company and insurance patients (the company patient n-p18 has a visit today: n-a12) */
    var COVER = [["n-p18", "pay-n-delta", "DSW-10482", "employee"], ["n-p28", "pay-n-delta", "DSW-11307", "employee"], ["n-p6", "pay-n-care", "ICM-552019", "self"], ["n-p29", "pay-n-care", "ICM-548112", "self"]];
    D.patients.filter(function (p) { return p.org === "nile" && /^n-g\d+$/.test(p.id) && !p.payer && !p.child && hash(p.id) % 11 === 0; }).forEach(function (p, i) {
      COVER.push([p.id, i % 2 ? "pay-n-care" : "pay-n-delta", (i % 2 ? "ICM-5" : "DSW-1") + pad(hash(p.id) % 100000, 5), i % 3 === 2 ? "spouse" : "self"]);
    });
    COVER.forEach(function (c) { var p = D.patient(c[0]), pr = D.payer(c[1]); if (p && pr) p.payer = payerRef(pr, { memberNo: c[2], validTo: "2027-03-31", relation: c[3] }); });
    D.payerRelations = { self: Q("الموظف نفسه", "Member"), employee: Q("الموظف نفسه", "Employee"), spouse: Q("زوج / زوجة", "Spouse"), child: Q("ابن / بنت", "Child") };
    /* {payer, patient} split of a total by the payer's cover % */
    D.splitPayer = function (total, payerId) {
      var pr = D.payer(payerId), t = Math.max(0, +total || 0);
      var payer = pr && pr.coverPct ? Math.round(t * pr.coverPct / 100) : 0;
      return { payer: payer, patient: t - payer };
    };
    function needsApproval(pr, serviceId) {
      var s = svc(serviceId); if (!pr || !s) return false;
      return pr.needsApproval.indexOf(serviceId) > -1 || (pr.needsApproval.indexOf("imaging") > -1 && s.kind === "test" && /سونار|أشعة|إيكو|OCT/.test(s.ar + s.en));
    }
    D.needsApproval = function (payerId, serviceId) { return needsApproval(D.payer(payerId), serviceId); };

    /* payer invoices: payer share, patient share, approval; the patient paid his share */
    var apprSeq = 3100;
    D.invoices.forEach(function (i) {
      var p = D.patient(i.patient), pr = p && p.payer && p.payer.cover ? D.payer(p.payer.id) : null;
      if (!pr || i.status === "void" || i.date >= T0) return;
      var sp = D.splitPayer(i.total, pr.id);
      i.payer = pr.id; i.payerShare = sp.payer; i.patientShare = sp.patient; i.memberNo = p.payer.memberNo;
      if (i.lines.some(function (l) { return needsApproval(pr, l.service); })) i.approval = { no: "APR-" + pad(++apprSeq, 6), by: Q("مراجع الجهة", "Payer reviewer"), date: D.addDays(i.date, -1) };
      i.paid = sp.patient; i.status = "paid"; i.note = Q(pr.ar, pr.en);
    });
    /* monthly claims per payer: September paid, October partly paid (one rejected), November draft */
    D.claims = [];
    function claimState(ym) { return ym < "2026-10" ? "paid" : ym === "2026-10" ? "partly" : "draft"; }
    D.payers.filter(function (pr) { return pr.coverPct > 0; }).forEach(function (pr) {
      var months = {}; D.invoices.forEach(function (i) { if (i.payer === pr.id) months[i.date.slice(0, 7)] = 1; });
      Object.keys(months).sort().forEach(function (ym) {
        var invs = D.invoices.filter(function (i) { return i.payer === pr.id && i.payerShare > 0 && i.date.slice(0, 7) === ym; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        if (!invs.length) return;
        var st = claimState(ym), id = "CL-" + pr.id.split("-")[2].toUpperCase() + "-" + ym.replace("-", "");
        var c = { id: id, org: pr.org, branch: null, payer: pr.id, month: ym, invoices: invs.map(function (i) { return i.id; }),
          total: invs.reduce(function (t, i) { return t + i.payerShare; }, 0), status: st, submittedOn: null, paidOn: null, paidAmount: 0, rejected: [] };
        var nextM = D.addDays(ym + "-28", 6).slice(0, 7);
        if (st !== "draft") c.submittedOn = nextM + "-03";
        if (st === "paid") { c.paidOn = nextM + "-21"; c.paidAmount = c.total; }
        if (st === "partly") {
          var bad = invs.filter(function (i) { return i.patient !== "n-p18"; }).pop() || invs[invs.length - 1];
          c.rejected = [{ invoice: bad.id, amount: bad.payerShare, reason: Q("رقم الكارنيه مش مطابق لبيانات الجهة", "Member number does not match the payer's records") }];
          c.paidAmount = c.total - bad.payerShare; c.paidOn = "2026-11-12";
          if (invs.length === 1) c.status = "rejected";
        }
        invs.forEach(function (i) { i.claim = id; });
        D.claims.push(c);
      });
    });
    D.claim = function (id) { return D.claims.filter(function (c) { return c.id === id; })[0] || null; };
    D.claimStatus = { draft: Q("مسودة", "Draft"), submitted: Q("اتبعتت", "Submitted"), paid: Q("اتدفعت", "Paid"), partly: Q("اتدفع جزء", "Partly paid"), rejected: Q("اترفضت", "Rejected") };
    /* patient balances: a payer's share is a receivable from the payer, not patient debt */
    D.patients.forEach(function (p) {
      if (!p.payer || !p.payer.cover) return;
      p.debt = D.invoices.filter(function (i) { return i.patient === p.id && i.status !== "void" && i.status !== "credit"; })
        .reduce(function (t, i) { return t + Math.max(0, i.total - (i.payerShare || 0) - i.paid); }, 0);
    });

    /* ---------------- Payments, refunds, discounts, daily receipt numbers ---------------- */
    D.settings = {
      selim: { cardFeePct: 2, instapayRefRequired: true, depositAmount: 100, unpaidVisitRule: "warn", instapayAddress: "selimclinic@instapay" },
      nile: { cardFeePct: 2, instapayRefRequired: true, depositAmount: 100, unpaidVisitRule: "lock-override", instapayAddress: "nilemedical@instapay" },
      mona: { cardFeePct: 1.75, instapayRefRequired: true, depositAmount: 100, unpaidVisitRule: "warn", instapayAddress: "drmonapeds@instapay" }
    };
    D.discountTiers = [
      { id: "d5", pct: 5, perm: "discount.10", reason: false, ar: "٥٪", en: "5%" },
      { id: "d10", pct: 10, perm: "discount.10", reason: false, ar: "١٠٪", en: "10%" },
      { id: "d25", pct: 25, perm: "discount.25", reason: true, ar: "٢٥٪", en: "25%" },
      { id: "free", pct: 100, perm: "discount.any", reason: true, ar: "مجاني", en: "Free" }
    ];
    /* discount rules: the owner defines them in clinic settings; reception only picks a rule valid for this patient now
       (TamargiMoney.ruleStatus). Edited rules are kept in "tamargi.discountRules" (D.kv) and override this seed. */
    D.patientCategories = [
      { id: "colleague", ar: "زملاء المهنة", en: "Medical colleague" },
      { id: "staff", ar: "أسر العاملين", en: "Staff family" }
    ];
    D.patientCats = { "n-p4": ["colleague"], "s-p10": ["colleague"], "n-p21": ["staff"], "m-p3": ["staff"] };
    D.discountRules = {};
    ["selim", "nile", "mona"].forEach(function (org) {
      var consults = D.services.filter(function (s) { return s.org === org && s.kind === "consult"; }).map(function (s) { return s.id; });
      var tag = org.toUpperCase();
      D.discountRules[org] = [
        { id: "dr-elderly", ar: "كبار السن (٦٠ سنة وأكتر)", en: "Seniors (60 and over)", kind: "pct", value: 5, services: [], active: true, minAge: 60 },
        { id: "dr-eid", ar: "عرض عيد الفطر", en: "Eid al-Fitr offer", kind: "pct", value: 10, services: consults, active: true, from: "2027-03-08", to: "2027-03-14" },
        { id: "dr-voucher", ar: "كوبون الشتا", en: "Winter voucher", kind: "fixed", value: 50, services: [], active: true, from: "2026-11-01", to: "2026-12-31", code: "voucher", codes: [tag + "50", "WINTER26"] },
        { id: "dr-referral", ar: "ترشيح من مريض", en: "Patient referral", kind: "pct", value: 10, services: consults, active: true, code: "referral" },
        { id: "dr-morning", ar: "كشف الصبح", en: "Morning visit", kind: "pct", value: 15, services: consults, active: true, timeFrom: 9, timeTo: 12 },
        { id: "dr-colleague", ar: "زملاء المهنة", en: "Medical colleagues", kind: "pct", value: 20, services: [], active: true, category: "colleague" },
        { id: "dr-ramadan", ar: "عرض رمضان", en: "Ramadan offer", kind: "pct", value: 10, services: consults, active: false, from: "2027-02-08", to: "2027-03-07" }
      ];
    });
    function payRef(method, key) {
      var n = hash(key + method);
      if (method === "instapay") return "IPN" + pad(n % 1000000000, 9);
      if (method === "card") return "AUTH " + pad(n % 1000000, 6);
      if (method === "wallet") return "WLT" + pad(n % 100000000, 8);
      return null;
    }
    /* today's invoices of discount-contract patients (no cover) carry the contract discount, as a live checkout does */
    D.invoices.forEach(function (i) {
      var p = D.patient(i.patient), pr = p && p.payer && p.payer.id && !p.payer.cover ? D.payer(p.payer.id) : null;
      if (!pr || !(pr.discountPct > 0) || i.date !== T0 || i.followup || i.status === "void" || !(i.total > 0)) return;
      if (i.lines.some(function (l) { return l.discount > 0; })) return;
      var oldTotal = i.total;
      i.lines.forEach(function (l) { l.discount = Math.round(l.qty * l.price * pr.discountPct / 100); });
      i.total = i.lines.reduce(function (t, l) { return t + l.qty * l.price - l.discount; }, 0);
      i.paid = i.paid >= oldTotal ? i.total : Math.min(i.paid, i.total);
      i.status = i.paid >= i.total ? "paid" : i.paid > 0 ? "partial" : "unpaid";
      if (i.split) Object.keys(i.split).forEach(function (m) { i.split[m] = Math.min(i.split[m], i.paid); });
      i.payer = pr.id; i.payerShare = 0; i.patientShare = i.total; i.memberNo = p.payer.memberNo || null; i.note = Q(p.payer.ar, p.payer.en);
    });
    /* a few past cash invoices were paid half cash, half InstaPay */
    var splits = 0;
    D.invoices.filter(function (i) { return i.date < T0 && i.status === "paid" && i.method === "cash" && i.total >= 300 && !i.payer && i.org !== "mona"; })
      .sort(function (a, b) { return hash(a.id) - hash(b.id); }).forEach(function (i) {
        if (splits >= 3) return; splits++; i.split = { instapay: Math.floor(i.total / 2 / 50) * 50 };
      });
    D.invoices.forEach(function (i) {
      var at = i.time, by = i.cashier, list = [];
      if (i.paid > 0) {
        var rest = i.paid;
        if (i.split) Object.keys(i.split).forEach(function (m) { var a = Math.min(rest, i.split[m]); if (a > 0) { list.push({ method: m, amount: a, ref: payRef(m, i.id), at: at, by: by }); rest -= a; } });
        if (rest > 0) list.unshift({ method: i.method, amount: rest, ref: payRef(i.method, i.id), at: at, by: by });
      }
      i.payments = list;
      if (list.length) i.method = list.slice().sort(function (a, b) { return b.amount - a.amount; })[0].method;
      delete i.split;
      i.refunds = i.creditNote ? [{ amount: i.creditNote.amount, method: i.method === "card" ? "card" : "cash", by: by, at: i.date, reason: i.creditNote.reason, cn: i.creditNote.no }] : [];
      var disc = i.lines.reduce(function (t, l) { return t + (l.discount || 0); }, 0), gross = i.lines.reduce(function (t, l) { return t + l.qty * l.price; }, 0);
      if (disc > 0) {
        var pct = gross ? Math.round(disc / gross * 100) : 0, p = D.patient(i.patient), contract = p && p.payer && !p.payer.cover && i.note && i.note.ar === p.payer.ar;
        i.discount = { tier: contract ? "contract" : pct <= 5 ? "d5" : pct <= 10 ? "d10" : pct <= 25 ? "d25" : "free", pct: pct, amount: disc, by: by,
          reason: contract ? Q(p.payer.ar, p.payer.en) : i.note || Q("خصم مجاملة", "Courtesy discount") };
      } else i.discount = null;
    });
    /* short receipt number: restarts every day per branch ("إيصال رقم ٢٧") */
    D.dailyNo = function (inv) {
      if (!inv) return null;
      var same = D.invoices.filter(function (x) { return x.branch === inv.branch && x.date === inv.date; })
        .sort(function (a, b) { return a.time - b.time || (a.no || "").localeCompare(b.no || "") || (a.id < b.id ? -1 : 1); });
      var n = same.indexOf(inv) + 1;
      if (!n) { same = same.concat([inv]); n = same.length; }
      return { n: n, date: inv.date };
    };
    D.invoices.forEach(function (i) { i.daily = D.dailyNo(i).n; });
    D.cardNet = function (amount, orgId) { var pct = (D.settings[orgId] || {}).cardFeePct || 0; var fee = Math.round(amount * pct) / 100; return { gross: amount, feePct: pct, fee: fee, net: r2(amount - fee) }; };

    /* ---------------- Stock: costs, two units, suppliers, cold chain ---------------- */
    var BOX = Q("علبة", "box"), AMP = Q("أمبول", "amp"), STRIP = Q("شريط", "strip"), PCS = Q("قطعة", "pc"), DOSE = Q("جرعة", "dose");
    var COST = {   /* id: [unitCost per small unit, supplierPrice per big unit, per, supplier, lastPurchase, big, small] */
      st1: [9, 50, 6, "v-shrq", "2026-10-02", BOX, AMP], st2: [38, 38, 1, "v-shrq", "2026-10-15"], st3: [6, 30, 5, "v-shrq", "2026-09-20", BOX, AMP],
      st4: [210, 210, 1, "v-shrq", "2026-10-05"], st5: [950, 950, 1, "v-delta", "2026-08-11"], st6: [2, 180, 100, "v-delta", "2026-10-20", BOX, PCS],
      st7: [140, 140, 1, "v-delta", "2026-10-20"], st8: [18, 360, 20, "v-delta", "2026-07-01", BOX, Q("كيس", "bag")], st9: [12, 600, 50, "v-delta", "2026-06-11", BOX, Q("كارتريدج", "cart.")],
      st10: [22, 220, 12, "v-delta", "2026-09-02", BOX, PCS], st11: [420, 420, 1, "v-delta", "2026-09-02"], st12: [9, 50, 6, "v-shrq", "2026-10-02", BOX, AMP],
      st13: [140, 140, 1, "v-delta", "2026-10-20"], st14: [45, 45, 1, "v-delta", "2026-08-20"], st15: [14, 160, 12, "v-delta", "2026-07-15", BOX, PCS],
      st16: [1150, 1150, 1, "v-shrq", "2026-09-28"], st17: [65, 65, 1, "v-shrq", "2026-10-08"], st18: [70, 70, 1, "v-shrq", "2026-10-08"],
      st19: [260, 260, 1, "v-delta", "2026-05-14"], st29: [95, 950, 10, "v-shrq", "2026-10-10", BOX, Q("خرطوشة", "cartridge")],
      st20: [9, 50, 6, "v-s-sup", "2026-10-04", BOX, AMP], st21: [2, 180, 100, "v-s-sup", "2026-10-01", BOX, PCS], st22: [7, 60, 10, "v-s-sup", "2026-09-12", BOX, AMP],
      st23: [3, 140, 50, "v-s-sup", "2026-08-30", BOX, PCS], st24: [5, 14, 3, "v-s-sup", "2026-10-04", BOX, AMP], st25: [140, 140, 1, "v-s-sup", "2026-10-01"],
      st26: [5, 250, 50, "v-s-sup", "2026-10-25", BOX, Q("شريط", "strip")], st27: [180, 180, 1, "v-s-sup", "2026-11-02"], st28: [18, 18, 1, "v-s-sup", "2026-06-01"],
      st30: [690, 690, 1, "v-m-sup", "2026-10-12"], st31: [1180, 1180, 1, "v-m-sup", "2026-10-12"], st32: [720, 720, 1, "v-m-sup", "2026-09-30"],
      st33: [260, 260, 1, "v-m-sup", "2026-09-30"], st34: [480, 480, 1, "v-m-sup", "2026-10-12"], st35: [7, 60, 10, "v-m-sup", "2026-10-28", BOX, AMP],
      st36: [21, 105, 5, "v-m-sup", "2026-10-28", BOX, AMP], st37: [35, 35, 1, "v-m-sup", "2026-08-19"], st38: [2, 150, 100, "v-m-sup", "2026-10-28", BOX, PCS],
      st39: [11, 55, 5, "v-m-sup", "2026-10-28", BOX, AMP]
    };
    D.suppliers.push({ id: "v-m-sup", org: "mona", ar: "شركة الدلتا للمستلزمات الطبية", en: "Delta Medical Supplies Co.", kind: "supplies" },
      { id: "v-m-vac", org: "mona", ar: "الشركة المصرية لتوزيع اللقاحات (نموذج)", en: "Egyptian Vaccine Distribution Co. (sample)", kind: "supplies" });
    ["st30", "st31", "st32", "st33", "st34"].forEach(function (k) { COST[k][3] = "v-m-vac"; });
    /* other suppliers' prices for the same item (supplier comparison) */
    var ALT = { st1: [["v-delta", 55]], st6: [["v-shrq", 170]], st7: [["v-shrq", 150]], st16: [["v-delta", 1240]], st31: [["v-m-sup", 1220]], st38: [["v-m-vac", 160]] };
    /* fridge logs: twice-daily readings, 2-8 °C (WHO); the clinic fridge read 9.4 °C this afternoon */
    D.coldChain = {
      tor: { device: "fridge", min: 2, max: 8, readings: [{ at: "2026-11-13 09:10", temp: 4.4, by: "m-n-amal" }, { at: "2026-11-13 17:05", temp: 5.0, by: "m-n-amal" }, { at: "2026-11-14 09:05", temp: 4.6, by: "m-n-amal" }, { at: "2026-11-14 17:00", temp: 5.1, by: "m-n-amal" }] },
      msh: { device: null, label: Q("ثلاجة اللقاحات", "Vaccine fridge"), min: 2, max: 8, readings: [{ at: "2026-11-13 12:10", temp: 4.8, by: "m-m-rania" }, { at: "2026-11-13 20:40", temp: 5.3, by: "m-m-rania" }, { at: "2026-11-14 12:05", temp: 5.2, by: "m-m-rania" }, { at: "2026-11-14 17:10", temp: 9.4, by: "m-m-rania" }] }
    };
    D.stock.forEach(function (it) {
      var c = COST[it.id]; if (!c) return;
      it.unitCost = c[0]; it.supplierPrice = c[1]; it.supplier = c[3]; it.lastPurchase = c[4];
      if (c[5]) it.units = { big: c[5], small: c[6], per: c[2] };
      it.supplierPrices = [{ supplier: c[3], price: c[1], date: c[4] }].concat((ALT[it.id] || []).map(function (a) { return { supplier: a[0], price: a[1], date: "2026-09-15" }; }));
      if (it.cold) { var cc = D.coldChain[it.branch]; it.cold = { min: 2, max: 8, fridge: it.branch, readings: cc ? cc.readings : [] }; }
    });
    D.coldStatus = function (branchId) {
      var cc = D.coldChain[branchId]; if (!cc || !cc.readings.length) return null;
      var last = cc.readings[cc.readings.length - 1];
      return { last: last, ok: last.temp >= cc.min && last.temp <= cc.max, min: cc.min, max: cc.max };
    };
    /* "٣ علب و٤ شرايط": split a count of small units into big + small */
    D.splitUnits = function (item, qtySmall) { var per = item.units ? item.units.per : 1; return { big: Math.floor(qtySmall / per), small: qtySmall % per, per: per }; };
    D.serviceConsumption = [
      { service: "n-lz-s", item: "st5", qty: 0.1 }, { service: "n-inj", item: "st6", qty: 1 }, { service: "n-inj", item: "st1", qty: 1 },
      { service: "n-or-inj", item: "st16", qty: 1 }, { service: "n-or-inj", item: "st6", qty: 1 }, { service: "n-or-cast", item: "st15", qty: 3 },
      { service: "n-dt-fl", item: "st11", qty: 0.25 }, { service: "n-dt-fl", item: "st9", qty: 1 }, { service: "n-dt-ex", item: "st9", qty: 2 }, { service: "n-dt-ex", item: "st10", qty: 1 },
      { service: "n-gy-us", item: "st19", qty: 0.02 }, { service: "n-ecg", item: "st14", qty: 0.05 }, { service: "n-op-iop", item: "st17", qty: 0.05 },
      { service: "n-ed-a1c", item: "st29", qty: 1 }, { service: "n-en-sc", item: "st7", qty: 0.02 },
      { service: "s-neb", item: "st22", qty: 1 }, { service: "s-ecg", item: "st23", qty: 0.2 }, { service: "s-inj", item: "st21", qty: 1 }, { service: "s-inj", item: "st20", qty: 1 },
      { service: "m-neb", item: "st35", qty: 1 }, { service: "m-neb", item: "st37", qty: 0.2 }, { service: "m-inj", item: "st38", qty: 1 }, { service: "m-inj", item: "st39", qty: 1 }
    ];
    var consCache = {};
    D.consumptionCost = function (serviceId) {
      if (consCache[serviceId] != null) return consCache[serviceId];
      var t = 0; D.serviceConsumption.forEach(function (c) { if (c.service !== serviceId) return; var it = by("stock", c.item); if (it && it.unitCost) t += c.qty * it.unitCost; });
      return (consCache[serviceId] = Math.round(t));
    };

    /* ---------------- Doctor commission ---------------- */
    D.commissionRules = [
      { org: "nile", doctor: "*", service: "*", pct: 60, basis: "net" },
      { org: "nile", doctor: "*", service: "*", kind: "procedure", pct: 50, basis: "net" },
      { org: "nile", doctor: "*", service: "*", kind: "test", pct: 50, basis: "net" },
      { org: "nile", doctor: "*", service: "*", kind: "session", pct: 50, basis: "net" },
      { org: "nile", doctor: "n-noha", service: "n-lz-s", pct: 40, basis: "net" },
      { org: "nile", doctor: "n-yasser", service: "*", pct: 70, basis: "net" },
      { org: "nile", doctor: "n-hossam", service: "*", pct: 0, basis: "net", owner: true },
      { org: "selim", doctor: "s-noha", service: "*", pct: 50, basis: "net" },
      { org: "selim", doctor: "s-ahmed", service: "*", pct: 0, basis: "net", owner: true },
      { org: "mona", doctor: "m-mona", service: "*", pct: 0, basis: "net", owner: true }
    ];
    /* most specific rule: doctor (4) + exact service (2) or service kind (1) */
    D.ruleFor = function (doctorId, serviceId) {
      var d = D.doctor(doctorId), s = svc(serviceId); if (!d) return null;
      var best = null, bs = -1;
      D.commissionRules.forEach(function (r) {
        if (r.org !== d.org || (r.doctor !== "*" && r.doctor !== doctorId)) return;
        if (r.service !== "*" && r.service !== serviceId) return;
        if (r.kind && (!s || s.kind !== r.kind)) return;
        var sc = (r.doctor !== "*" ? 4 : 0) + (r.service !== "*" ? 2 : 0) + (r.kind ? 1 : 0);
        if (sc > bs) { best = r; bs = sc; }
      });
      return best;
    };
    /* doctor / clinic split of one invoice. base = line price - discount - materials, after credit notes;
       a payer's share counts only when its claim is paid (until then it shows as payerPending). */
    D.doctorShare = function (inv) {
      var out = { doctor: 0, clinic: 0, payerPending: 0, owner: false, lines: [] };
      if (!inv || inv.status === "void" || !inv.lines) return out;
      var total = inv.total || 0, cn = inv.creditNote ? inv.creditNote.amount || 0 : 0, keep = total > 0 ? Math.max(0, total - cn) / total : 0;
      var cl = inv.claim ? D.claim(inv.claim) : null, rejected = cl && cl.rejected.some(function (x) { return x.invoice === inv.id; });
      var payerPart = inv.payerShare && total ? inv.payerShare / total : 0, claimPaid = !!cl && (cl.status === "paid" || (cl.status === "partly" && !rejected));
      inv.lines.forEach(function (l) {
        var gross = l.qty * l.price, disc = l.discount || 0, mat = D.consumptionCost(l.service) * l.qty;
        var revenue = (gross - disc) * keep, base = Math.max(0, revenue - mat * keep);
        var pendRev = claimPaid ? 0 : revenue * payerPart, pendBase = claimPaid ? 0 : base * payerPart;
        var r = D.ruleFor(inv.doctor, l.service), pct = r ? r.pct : 0;
        if (r && r.owner) out.owner = true;
        var doc = Math.round((base - pendBase) * pct / 100), clinic = Math.round(revenue - pendRev) - doc;
        out.payerPending += Math.round(pendBase * pct / 100);
        out.doctor += doc; out.clinic += clinic;
        out.lines.push({ service: l.service, ar: l.ar, en: l.en, gross: gross, discount: disc, materials: Math.round(mat), base: Math.round(base - pendBase), pct: pct, doctor: doc, clinic: clinic });
      });
      return out;
    };
    D.doctorPayouts = [];
    D.commissionFor = function (doctorId, fromIso, toIso) {
      var o = { doctor: doctorId, from: fromIso, to: toIso, visits: 0, gross: 0, discounts: 0, materials: 0, payerPending: 0, doctorShare: 0, clinicShare: 0, paidOut: 0, due: 0, byService: {} };
      D.invoices.forEach(function (i) {
        if (i.doctor !== doctorId || i.status === "void" || i.date < fromIso || i.date > toIso) return;
        var s = D.doctorShare(i); o.visits++;
        s.lines.forEach(function (l) {
          o.gross += l.gross; o.discounts += l.discount; o.materials += l.materials;
          var b = o.byService[l.service] = o.byService[l.service] || { service: l.service, ar: l.ar, en: l.en, count: 0, gross: 0, base: 0, pct: l.pct, doctor: 0 };
          b.count++; b.gross += l.gross; b.base += l.base; b.doctor += l.doctor;
        });
        o.payerPending += s.payerPending; o.doctorShare += s.doctor; o.clinicShare += s.clinic;
      });
      (D.allPayouts ? D.allPayouts() : D.doctorPayouts).forEach(function (p) { if (p.doctor === doctorId && p.period.from >= fromIso && p.period.to <= toIso) o.paidOut += p.amount; });
      o.due = o.doctorShare - o.paidOut;
      return o;
    };
    /* payouts already handed over: October settlement (1 Nov) and the first week of November (8 Nov) */
    var hoSeq = { main: 40, tor: 112, gam: 58, msh: 0 };
    D.doctors.forEach(function (d) {
      var r = D.ruleFor(d.id, (D.mainService(d.org, d.sp[0]) || {}).id);
      if (!r || r.owner || !r.pct) return;
      var br = D.doctorBranches(d.id)[0], giver = { main: "m-s-sara", tor: "m-n-walid", gam: "m-n-esraa" }[br];
      [[{ from: "2026-10-01", to: "2026-10-31" }, "2026-11-01"], [{ from: "2026-11-01", to: "2026-11-07" }, "2026-11-08"]].forEach(function (x) {
        var amt = D.commissionFor(d.id, x[0].from, x[0].to).doctorShare;
        if (amt <= 0) return;
        hoSeq[br] = (hoSeq[br] || 0) + 1;
        D.doctorPayouts.push({ id: "ho-" + d.id + "-" + x[1], org: d.org, branch: br, doctor: d.id, date: x[1], amount: amt, method: "cash", by: giver, no: D.docNo("HO", br, hoSeq[br]), period: x[0] });
      });
    });

    /* ---------------- Expenses, advances, salaries ---------------- */
    D.expenseCats = [
      { id: "supplies", ar: "مستلزمات", en: "Supplies" }, { id: "cleaning", ar: "نظافة", en: "Cleaning" }, { id: "utilities", ar: "كهربا ومية", en: "Electricity & water" },
      { id: "buffet", ar: "بوفيه وضيافة", en: "Tea & hospitality" }, { id: "maint", ar: "صيانة", en: "Maintenance" }, { id: "transport", ar: "مواصلات", en: "Transport" },
      { id: "salary", ar: "مرتبات", en: "Salaries" }, { id: "other", ar: "أخرى", en: "Other" }
    ];
    function EX(id, org, branch, date, shift, cat, amount, method, ar, en, by) { return { id: id, org: org, branch: branch, date: date, shift: shift, cat: cat, amount: amount, method: method, note: Q(ar, en), by: by }; }
    D.expenses = [
      EX("ex1", "nile", "tor", T0, "pm", "buffet", 85, "cash", "شاي وسكر ومية للاستقبال", "Tea, sugar and water for reception", "m-n-mahmoud"),
      EX("ex2", "nile", "tor", T0, "pm", "transport", 60, "cash", "توصيل عينات للمعمل الخارجي", "Taking samples to the outside lab", "m-n-mahmoud"),
      EX("ex3", "nile", "tor", T0, "am", "cleaning", 150, "cash", "عاملة النظافة — يومية", "Cleaner — daily wage", "m-n-doaa"),
      EX("ex4", "nile", "gam", T0, "pm", "supplies", 240, "cash", "قطن وشاش وكحول", "Cotton, gauze and alcohol", "m-n-esraa"),
      EX("ex5", "selim", "main", T0, "am", "buffet", 50, "cash", "قهوة وشاي", "Coffee and tea", "m-s-sara"),
      EX("ex6", "mona", "msh", T0, "pm", "supplies", 120, "cash", "جوانتي ومناديل", "Gloves and tissues", "m-m-rania"),
      EX("ex7", "nile", "tor", "2026-11-12", "pm", "maint", 350, "cash", "تصليح تكييف أوضة الانتظار", "Waiting-room AC repair", "m-n-walid"),
      EX("ex8", "nile", "gam", "2026-11-11", "pm", "utilities", 900, "instapay", "فاتورة الكهربا", "Electricity bill", "m-n-esraa"),
      EX("ex9", "selim", "main", "2026-11-10", "am", "cleaning", 400, "cash", "تنضيف السجاد", "Carpet cleaning", "m-s-sara"),
      EX("ex10", "mona", "msh", "2026-11-09", "pm", "transport", 45, "cash", "مشوار للبنك", "Trip to the bank", "m-m-rania")
    ];
    D.advances = [
      { id: "adv1", org: "nile", branch: "tor", staff: "m-n-doaa", date: T0, amount: 500, method: "cash", note: Q("سلفة لظرف عائلي", "Advance for a family need"), deductMonth: "2026-11", by: "m-n-walid" },
      { id: "adv2", org: "selim", branch: "main", staff: "m-s-menna", date: "2026-11-09", amount: 300, method: "cash", note: Q("سلفة", "Advance"), deductMonth: "2026-11", by: "m-s-ahmed" },
      { id: "adv3", org: "nile", branch: "gam", staff: "m-n-shahd", date: "2026-11-03", amount: 400, method: "cash", note: Q("سلفة", "Advance"), deductMonth: "2026-11", by: "m-n-walid" }
    ];
    var SAL = { reception: 4500, cashier: 4800, nurse: 4300, manager: 9500, secretary: 4000 };
    D.salaries = D.staff.filter(function (m) { return !m.doctor && m.status !== "inactive" && m.status !== "invited"; }).map(function (m) {
      var top = 0; m.grants.forEach(function (g) { top = Math.max(top, SAL[g.role] || 0); });
      return { staff: m.id, org: m.org, monthly: top || 4000, payDay: 1, fromDrawer: m.org !== "nile" };
    });

    /* ---------------- Packages (prepaid sessions) ---------------- */
    D.services.push({ id: "n-pt-s", org: "nile", sp: "ortho", kind: "session", ar: "جلسة علاج طبيعي", en: "Physiotherapy session", minutes: 45, base: 200 });
    D.packageDefs = [
      { id: "pk-laser6", org: "nile", sp: "laser", service: "n-lz-s", ar: "باقة ليزر ٦ جلسات (منطقة)", en: "Laser package, 6 sessions (one area)", sessions: 6, price: 4200, validityDays: 180, transferable: true, freezeMaxDays: 30, refund: { kind: "pro-rata", feePct: 10 } },
      { id: "pk-physio10", org: "nile", sp: "ortho", service: "n-pt-s", ar: "باقة علاج طبيعي ١٠ جلسات", en: "Physiotherapy package, 10 sessions", sessions: 10, price: 1600, validityDays: 90, transferable: false, freezeMaxDays: 21, refund: { kind: "pro-rata", feePct: 10 } },
      { id: "pk-anc", org: "nile", sp: "gyn", service: "n-gy-f", ar: "باقة متابعة الحمل (٨ زيارات + ٢ سونار)", en: "Antenatal care package (8 visits + 2 scans)", sessions: 8, price: 2400, validityDays: 280, transferable: false, freezeMaxDays: 0, refund: { kind: "pro-rata", feePct: 0 }, extras: [{ service: "n-gy-us", count: 2 }] },
      { id: "pk-m-neb10", org: "mona", sp: null, service: "m-neb", ar: "باقة ١٠ جلسات نيبولايزر", en: "Nebuliser package, 10 sessions", sessions: 10, price: 650, validityDays: 120, transferable: true, freezeMaxDays: 30, refund: { kind: "pro-rata", feePct: 10 } }
    ];
    function used(list) { return list.map(function (u) { return { date: u[0], appt: u[1] || null, attended: u[2] !== false }; }); }
    D.patientPackages = [
      { id: "pp1", org: "nile", branch: "tor", patient: "n-p7", def: "pk-laser6", bought: "2026-07-05", paid: 4200, used: used([["2026-07-05"], ["2026-08-09"], ["2026-09-13"], ["2026-10-18"]]), frozen: null, expires: "2027-01-01", status: "active", transferredFrom: null },
      { id: "pp2", org: "nile", branch: "tor", patient: "n-p36", def: "pk-laser6", bought: "2026-05-23", paid: 4200, used: used([["2026-05-23"], ["2026-06-27"], ["2026-08-01"], ["2026-09-05"], ["2026-10-10"]]), frozen: null, expires: "2026-11-19", status: "active", transferredFrom: null },
      { id: "pp3", org: "nile", branch: "tor", patient: "n-p27", def: "pk-physio10", bought: "2026-10-20", paid: 1600, used: used([["2026-10-24"], ["2026-10-31"], ["2026-11-03", null, false], ["2026-11-07"]]), frozen: null, expires: "2027-01-18", status: "active", transferredFrom: null },
      { id: "pp4", org: "nile", branch: "tor", patient: "n-p15", def: "pk-physio10", bought: "2026-10-01", paid: 1600, used: used([["2026-10-04"], ["2026-10-11"], ["2026-10-18"], ["2026-10-25"]]), frozen: { from: "2026-11-10", to: "2026-11-24", reason: Q("سفر", "Travel") }, expires: "2027-01-13", status: "frozen", transferredFrom: null },
      { id: "pp5", org: "nile", branch: "gam", patient: "n-p19", def: "pk-anc", bought: "2026-06-13", paid: 1800, used: used([["2026-06-13"], ["2026-08-08"], ["2026-09-19"], ["2026-10-17"], ["2026-10-31"]]), frozen: null, expires: "2027-03-20", status: "active", transferredFrom: null },
      { id: "pp6", org: "nile", branch: "tor", patient: "n-p1", def: "pk-laser6", bought: "2026-04-20", paid: 4200, used: used([["2026-04-20"], ["2026-05-25"], ["2026-06-29"]]), frozen: null, expires: "2026-10-17", status: "expired", transferredFrom: null },
      { id: "pp7", org: "mona", branch: "msh", patient: "m-p12", def: "pk-m-neb10", bought: "2026-10-01", paid: 650, used: used([["2026-10-01"], ["2026-10-02"]]), frozen: null, expires: "2027-01-29", status: "active", transferredFrom: null }
    ];
    /* packages changed on the packages screen (attendance, freeze, sale, refund): "tamargi.packages" via D.kv (localStorage, shared by tabs),
       {pp: {id: package}, order: [new ids]}, read and checked here so every screen shows the same sessions left */
    function sessionPackages() {
      var s = D.kv.get("tamargi.packages");
      if (!s || typeof s.pp !== "object" || !(s.order instanceof Array)) return { pp: {}, order: [] };
      var ok = {}; Object.keys(s.pp).forEach(function (id) {
        var x = s.pp[id];
        if (x && x.id === id && typeof x.patient === "string" && D.patient(x.patient) && x.used instanceof Array && D.packageDefs.some(function (d) { return d.id === x.def; })) ok[id] = x;
      });
      return { pp: ok, order: s.order.filter(function (id) { return typeof id === "string" && ok[id]; }) };
    }
    D.packagesOf = function (patientId) {
      var s = sessionPackages(), list = D.patientPackages.map(function (x) { return s.pp[x.id] || x; });
      s.order.forEach(function (id) { if (!list.some(function (x) { return x.id === id; })) list.push(s.pp[id]); });
      return list.filter(function (x) { return x.patient === patientId; });
    };
    /* the active package that covers a visit of this service (the queue, the cashier and the account agree): {pp, def, left} | null */
    D.packageCover = function (patientId, serviceId) {
      var hit = null;
      D.packagesOf(patientId).forEach(function (pp) {
        if (hit || pp.status !== "active" || (pp.expires && pp.expires < T0)) return;
        var def = D.packageDefs.filter(function (d) { return d.id === pp.def; })[0], left = def ? D.packageLeft(pp) : 0;
        if (def && def.service === serviceId && left > 0) hit = { pp: pp, def: def, left: left };
      });
      return hit;
    };
    D.packageLeft = function (pp) { var def = D.packageDefs.filter(function (d) { return d.id === pp.def; })[0]; return def ? def.sessions - pp.used.filter(function (u) { return u.attended; }).length : 0; };

    /* ---------------- Lab and imaging: catalogue, bundles, orders, reminders ---------------- */
    function TC(id, kind, ar, en, sampleAr, sampleEn, fasting, tatHours, labKeys) { return { id: id, kind: kind, ar: ar, en: en, sample: Q(sampleAr, sampleEn), fasting: fasting, tatHours: tatHours, labKeys: labKeys || [] }; }
    D.testCatalog = [
      TC("cbc", "lab", "صورة دم كاملة", "Complete blood count (CBC)", "دم (أنبوبة بنفسجي)", "Blood (EDTA tube)", 0, 6, ["hb", "plt"]),
      TC("hba1c", "lab", "سكر تراكمي", "HbA1c", "دم (أنبوبة بنفسجي)", "Blood (EDTA tube)", 0, 24, ["hba1c"]),
      TC("fbs", "lab", "سكر صايم", "Fasting blood glucose", "دم", "Blood", 8, 4, ["fbs"]),
      TC("ppbs", "lab", "سكر فاطر (بعد ساعتين)", "2-hour post-prandial glucose", "دم", "Blood", 0, 4, []),
      TC("ogtt", "lab", "منحنى سكر ٧٥ جم", "75 g oral glucose tolerance test", "دم ٣ مرات", "Blood × 3", 8, 6, []),
      TC("lipid", "lab", "دهون كاملة", "Lipid profile", "دم", "Blood", 10, 24, ["tc", "hdl", "ldl", "tg"]),
      TC("creat", "lab", "كرياتينين", "Creatinine", "دم", "Blood", 0, 6, ["creatinine"]),
      TC("urea", "lab", "يوريا", "Urea", "دم", "Blood", 0, 6, []),
      TC("k", "lab", "بوتاسيوم", "Potassium", "دم", "Blood", 0, 6, []),
      TC("na", "lab", "صوديوم", "Sodium", "دم", "Blood", 0, 6, []),
      TC("alt", "lab", "إنزيم كبد ALT", "ALT", "دم", "Blood", 0, 6, ["alt"]),
      TC("ast", "lab", "إنزيم كبد AST", "AST", "دم", "Blood", 0, 6, ["ast"]),
      TC("alb", "lab", "ألبومين", "Albumin", "دم", "Blood", 0, 6, ["albumin"]),
      TC("ca", "lab", "كالسيوم", "Calcium", "دم", "Blood", 0, 6, ["ca"]),
      TC("tsh", "lab", "هرمون الغدة الدرقية TSH", "TSH", "دم", "Blood", 0, 24, []),
      TC("ferritin", "lab", "مخزون الحديد (فيريتين)", "Ferritin", "دم", "Blood", 0, 24, []),
      TC("urine", "lab", "تحليل بول كامل", "Urine analysis", "بول (عينة الصبح)", "Urine (morning sample)", 0, 4, []),
      TC("uacr", "lab", "زلال في البول (ACR)", "Urine albumin-to-creatinine ratio", "بول", "Urine", 0, 24, ["uacr"]),
      TC("bgrh", "lab", "فصيلة الدم وRh", "Blood group and Rh", "دم", "Blood", 0, 4, []),
      TC("hbsag", "lab", "فيروس ب (HBsAg)", "Hepatitis B surface antigen", "دم", "Blood", 0, 24, []),
      TC("hcv", "lab", "فيروس سي (أجسام مضادة)", "Hepatitis C antibody", "دم", "Blood", 0, 24, []),
      TC("crp", "lab", "CRP", "C-reactive protein", "دم", "Blood", 0, 6, []),
      TC("vitd", "lab", "فيتامين د", "Vitamin D (25-OH)", "دم", "Blood", 0, 48, []),
      TC("psa", "lab", "PSA للبروستاتا", "Prostate-specific antigen", "دم", "Blood", 0, 24, []),
      TC("ecg", "imaging", "رسم قلب", "ECG", "في العيادة", "In clinic", 0, 1, []),
      TC("cxr", "imaging", "أشعة عادية على الصدر", "Chest X-ray", "مركز أشعة", "Radiology centre", 0, 24, []),
      TC("xray-knee", "imaging", "أشعة عادية على الركبة", "Knee X-ray", "مركز أشعة", "Radiology centre", 0, 24, []),
      TC("us-abd", "imaging", "سونار على البطن", "Abdominal ultrasound", "مركز أشعة", "Radiology centre", 6, 24, []),
      TC("us-obs", "imaging", "سونار حمل", "Obstetric ultrasound", "في العيادة", "In clinic", 0, 1, []),
      TC("echo", "imaging", "إيكو على القلب", "Echocardiogram", "في العيادة", "In clinic", 0, 24, []),
      TC("doppler-ll", "imaging", "دوبلر أوردة الرجلين", "Lower-limb venous Doppler", "مركز أشعة", "Radiology centre", 0, 48, []),
      TC("mri-brain", "imaging", "رنين مغناطيسي على المخ", "Brain MRI", "مركز أشعة", "Radiology centre", 0, 72, [])
    ];
    D.test = function (id) { return D.testCatalog.filter(function (t) { return t.id === id; })[0] || null; };
    D.testBundles = [
      { id: "b-dm", sp: ["endo", "im", "cardio", "gp"], ar: "متابعة السكر", en: "Diabetes follow-up", tests: ["hba1c", "fbs", "creat", "uacr", "lipid"] },
      { id: "b-anc1", sp: ["gyn"], ar: "أول زيارة حمل", en: "First antenatal visit", tests: ["cbc", "bgrh", "hbsag", "hcv", "urine", "fbs", "us-obs"] },
      { id: "b-anemia", sp: ["peds", "gyn", "im", "gp"], ar: "أنيميا", en: "Anaemia", tests: ["cbc", "ferritin"] },
      { id: "b-kidney", sp: ["im", "cardio", "endo", "gp"], ar: "وظائف كلى", en: "Kidney function", tests: ["creat", "urea", "k", "na", "uacr"] },
      { id: "b-liver", sp: ["im", "gp"], ar: "وظائف كبد", en: "Liver function", tests: ["alt", "ast", "alb", "hbsag", "hcv"] },
      { id: "b-preop", sp: ["ortho", "surg", "dent", "ent", "ophtha"], ar: "قبل العمليات", en: "Pre-operative", tests: ["cbc", "fbs", "creat", "hbsag", "hcv", "ecg"] },
      { id: "b-lipid", sp: ["cardio", "im", "endo", "gp"], ar: "فحص دهون", en: "Lipid check", tests: ["lipid"] }
    ];
    D.labStatus = { ordered: Q("اتطلب", "Ordered"), sample: Q("العينة اتسحبت", "Sample taken"), ready: Q("النتيجة جاهزة", "Result ready"), reviewed: Q("الدكتور راجعها", "Reviewed") };
    function labId(pid, date, key) { var l = D.labs.filter(function (x) { return x.patient === pid && x.date === date && x.test === key; })[0]; return l ? l.id : null; }
    var LABN = Q("معمل النخبة للتحاليل (نموذج)", "Elite Labs (sample)"), RADN = Q("مركز المنصورة للأشعة (نموذج)", "Mansoura Radiology Centre (sample)");
    var IN = { kind: "in-house", name: Q("معمل المجمع", "Centre lab") };
    function OT(test, status, pid, date, readyAt) {
      var t = D.test(test), key = t && t.labKeys[0], res = status === "ready" || status === "reviewed" ? (key && labId(pid, date, key)) : null;
      return { test: test, status: status, result: res || null, readyAt: readyAt || (status === "ready" || status === "reviewed" ? date : null) };
    }
    var lrSeq = { tor: 210, gam: 96, main: 30, msh: 18 };
    function LO(id, org, branch, pid, doc, appt, date, lab, tests, noteAr, noteEn) {
      lrSeq[branch]++;
      return { id: id, org: org, branch: branch, patient: pid, doctor: doc, appointment: appt, date: date, lab: lab, tests: tests, note: noteAr ? Q(noteAr, noteEn) : null, letterNo: D.docNo("LR", branch, lrSeq[branch]) };
    }
    D.labOrders = [
      LO("lo1", "nile", "tor", "n-p23", "n-ahmed", null, "2026-11-03", { kind: "external", name: LABN }, [OT("creat", "reviewed", "n-p23", "2026-11-05"), OT("cbc", "reviewed", "n-p23", "2026-11-05"), OT("alb", "reviewed", "n-p23", "2026-11-05"), { test: "hba1c", status: "ready", result: null, readyAt: "2026-11-13" }],
        "متابعة كلى وسكر كل ٣ شهور", "Kidney and diabetes check every 3 months"),
      LO("lo2", "nile", "tor", "n-p12", "n-ahmed", null, "2026-10-15", IN, [OT("hba1c", "reviewed", "n-p12", "2026-10-18"), OT("lipid", "reviewed", "n-p12", "2026-10-18"), OT("alt", "reviewed", "n-p12", "2026-10-18"), OT("ast", "reviewed", "n-p12", "2026-10-18")]),
      LO("lo3", "nile", "gam", "n-p10", "n-sara", null, "2026-11-10", IN, [OT("hba1c", "reviewed", "n-p10", "2026-11-12"), OT("fbs", "reviewed", "n-p10", "2026-11-12"), OT("creat", "reviewed", "n-p10", "2026-11-12"), { test: "uacr", status: "ordered", result: null, readyAt: null }],
        "زلال البول اتبعت للمعمل الخارجي", "Urine albumin sent to the outside lab"),
      LO("lo4", "nile", "gam", "n-p19", "n-heba", "n-a19", T0, IN, [{ test: "urine", status: "sample", result: null, readyAt: null }, { test: "cbc", status: "sample", result: null, readyAt: null }],
        "زلال في البول بالشريط: محتاج تحليل كامل النهارده", "Protein on the dipstick: full urine test today"),
      LO("lo5", "nile", "tor", "n-p24", "n-tarek", null, "2026-11-11", { kind: "external", name: LABN }, [{ test: "cbc", status: "ready", result: null, readyAt: "2026-11-13" }, { test: "creat", status: "ordered", result: null, readyAt: null }],
        "قبل ضبط جرعة مسيل الدم", "Before adjusting the anticoagulant dose"),
      LO("lo6", "nile", "tor", "n-p29", "n-tarek", null, "2026-11-10", IN, [OT("lipid", "ready", "n-p29", "2026-11-12")]),
      LO("lo7", "nile", "tor", "n-p27", "n-hossam", "n-a36", T0, { kind: "external", name: RADN }, [{ test: "xray-knee", status: "ordered", result: null, readyAt: null }], "ركبة يمين وهو واقف، منظر أمامي وجانبي", "Right knee standing, AP and lateral"),
      LO("lo8", "nile", "gam", "n-p8", "n-heba", "n-a16", T0, IN, [{ test: "ogtt", status: "ordered", result: null, readyAt: null }, { test: "cbc", status: "ordered", result: null, readyAt: null }], "الأسبوع ٢٨", "Week 28"),
      LO("lo9", "mona", "msh", "m-p6", "m-mona", null, "2026-11-09", { kind: "external", name: LABN }, [OT("cbc", "reviewed", "m-p6", "2026-11-11")])
    ];
    D.labOrdersOf = function (patientId) { return D.labOrders.filter(function (o) { return o.patient === patientId; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); };
    D.openOrders = function (ctx) { return D.scoped("labOrders", ctx, function (o) { return o.tests.some(function (t) { return t.status !== "reviewed"; }); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); };
    /* a test is overdue when it is still waiting longer than its turnaround time (demo clock: today at D.now;
       an order placed at a known hour counts from it, older demo orders from noon of their day) */
    D.isOverdue = function (order, t) {
      if (!order || !t || t.status === "ready" || t.status === "reviewed") return false;
      var tc = D.test(t.test), hours = days(order.date, T0) * 24 + D.now - (typeof order.at === "number" ? order.at : 12);
      return !!tc && hours > tc.tatHours;
    };
    D.labReminders = [
      { org: "nile", patient: "n-p23", test: "hba1c", everyMonths: 3, last: "2026-07-11", due: "2026-10-11" },
      { org: "nile", patient: "n-p23", test: "uacr", everyMonths: 6, last: "2026-08-06", due: "2027-02-06" },
      { org: "nile", patient: "n-p10", test: "hba1c", everyMonths: 3, last: "2026-11-12", due: "2027-02-12" },
      { org: "nile", patient: "n-p12", test: "lipid", everyMonths: 6, last: "2026-10-18", due: "2027-04-18" },
      { org: "selim", patient: "s-p1", test: "hba1c", everyMonths: 3, last: "2026-09-20", due: "2026-12-20" }
    ];
    D.labRemindersOf = function (patientId, iso) {
      iso = iso || T0;
      return D.labReminders.filter(function (r) { return r.patient === patientId; }).map(function (r) {
        var o = {}; for (var k in r) o[k] = r[k];
        /* a newer result on file (entered at the lab desk in any tab) moves the reminder on */
        var keys = r.test === "lipid" ? ["tc", "ldl", "hdl", "tg"] : [r.test];
        D.labs.forEach(function (l) { if (l.patient === patientId && keys.indexOf(l.test) > -1 && l.date > o.last && l.date <= iso) o.last = l.date; });
        if (o.last !== r.last) { var y = +o.last.slice(0, 4), m = +o.last.slice(5, 7) - 1 + r.everyMonths; y += Math.floor(m / 12); m = m % 12; o.due = y + "-" + (m < 9 ? "0" : "") + (m + 1) + o.last.slice(7); }
        var late = days(o.due, iso);
        o.daysLate = late; o.status = late > 0 ? "overdue" : late > -14 ? "due" : "ok"; return o;
      });
    };

    /* ---------------- Vaccinations ----------------
       Compulsory: Egypt Ministry of Health and Population childhood schedule as published by UNICEF Egypt (2024),
       cross-checked with the WHO immunization data portal (Egypt). Optional (private, given at the clinic):
       WHO position papers (rotavirus 2021, pneumococcal 2019, varicella 2014, hepatitis A 2022, meningococcal 2011, influenza 2022). */
    var MOHP = { label: "وزارة الصحة والسكان — الجدول الزمني لتطعيمات الطفولة (يونيسف مصر ٢٠٢٤)", labelEn: "Ministry of Health and Population childhood immunization schedule (UNICEF Egypt, 2024)", url: "https://www.unicef.org/egypt/media/11676/file" };
    var WHOP = { label: "منظمة الصحة العالمية — بوابة بيانات التطعيم (مصر)", labelEn: "WHO immunization data portal (Egypt)", url: "https://immunizationdata.who.int/global/wiise-detail-page/vaccination-schedule-for-egypt" };
    var WHOPP = { label: "منظمة الصحة العالمية — أوراق موقف اللقاحات", labelEn: "WHO vaccine position papers", url: "https://www.who.int/teams/immunization-vaccines-and-biologicals/policies/position-papers" };
    D.vaccineSources = [MOHP, WHOP, WHOPP];
    function VX(id, vaccine, ar, en, ageDays, ageAr, ageEn, dose, route, optional, kind) {
      return { id: id, vaccine: vaccine, ar: ar, en: en, ageDays: ageDays, age: Q(ageAr, ageEn), dose: dose, route: route, optional: !!optional, kind: kind || "vaccine", source: optional ? WHOPP : MOHP };
    }
    var IMR = Q("حقن في العضل — الفخذ اليمين", "IM, right thigh"), IML = Q("حقن في العضل — الفخذ الشمال", "IM, left thigh"), ORAL = Q("نقطتين بالفم", "2 drops by mouth"),
      ID = Q("في الجلد — الكتف الشمال", "Intradermal, left shoulder"), SCR = Q("تحت الجلد — الدراع اليمين", "Subcutaneous, right arm"), PO = Q("بالفم", "By mouth"), IMA = Q("حقن في العضل — الدراع الشمال", "IM, left arm");
    D.vaccineSchedule = [
      VX("hepb0", "hepb", "الالتهاب الكبدي ب — الجرعة الصفرية", "Hepatitis B — birth dose", 1, "عند الميلاد (أول ٢٤ ساعة)", "At birth (first 24 h)", 0, IMR),
      VX("opv0", "opv", "شلل الأطفال بالفم — الجرعة الصفرية", "Oral polio — dose 0", 30, "أول شهر", "First month", 0, ORAL),
      VX("bcg", "bcg", "الدرن (BCG)", "Tuberculosis (BCG)", 30, "أول شهر", "First month", 1, ID),
      VX("opv1", "opv", "شلل الأطفال بالفم — الأولى", "Oral polio — dose 1", 61, "شهرين", "2 months", 1, ORAL),
      VX("ipv1", "ipv", "شلل الأطفال بالحقن — الأولى", "Injected polio (IPV) — dose 1", 61, "شهرين", "2 months", 1, IMR),
      VX("penta1", "penta", "الخماسي — الأولى", "Pentavalent — dose 1", 61, "شهرين", "2 months", 1, IML),
      VX("opv2", "opv", "شلل الأطفال بالفم — التانية", "Oral polio — dose 2", 122, "٤ شهور", "4 months", 2, ORAL),
      VX("ipv2", "ipv", "شلل الأطفال بالحقن — التانية", "Injected polio (IPV) — dose 2", 122, "٤ شهور", "4 months", 2, IMR),
      VX("penta2", "penta", "الخماسي — التانية", "Pentavalent — dose 2", 122, "٤ شهور", "4 months", 2, IML),
      VX("opv3", "opv", "شلل الأطفال بالفم — التالتة", "Oral polio — dose 3", 183, "٦ شهور", "6 months", 3, ORAL),
      VX("ipv3", "ipv", "شلل الأطفال بالحقن — التالتة", "Injected polio (IPV) — dose 3", 183, "٦ شهور", "6 months", 3, IMR),
      VX("penta3", "penta", "الخماسي — التالتة", "Pentavalent — dose 3", 183, "٦ شهور", "6 months", 3, IML),
      VX("vita1", "vita", "فيتامين أ — ١٠٠ ألف وحدة", "Vitamin A — 100,000 IU", 183, "٦ شهور", "6 months", 1, PO, false, "supplement"),
      VX("opv4", "opv", "شلل الأطفال بالفم — الرابعة", "Oral polio — dose 4", 274, "٩ شهور", "9 months", 4, ORAL),
      VX("opv5", "opv", "شلل الأطفال بالفم — جرعة السنة", "Oral polio — 12-month dose", 365, "سنة", "12 months", 5, ORAL),
      VX("mmr1", "mmr", "الحصبة والنكاف والحصبة الألماني — الأولى", "Measles, mumps, rubella — dose 1", 365, "سنة", "12 months", 1, SCR),
      VX("vita2", "vita", "فيتامين أ — ٢٠٠ ألف وحدة", "Vitamin A — 200,000 IU", 365, "سنة", "12 months", 2, PO, false, "supplement"),
      VX("opv6", "opv", "شلل الأطفال بالفم — المنشطة", "Oral polio — booster", 548, "سنة ونص", "18 months", 6, ORAL),
      VX("dtp-b", "dtp", "الثلاثي — المنشطة", "DTP — booster", 548, "سنة ونص", "18 months", 4, IML),
      VX("mmr2", "mmr", "الحصبة والنكاف والحصبة الألماني — التانية", "Measles, mumps, rubella — dose 2", 548, "سنة ونص", "18 months", 2, SCR),
      VX("vita3", "vita", "فيتامين أ — ٢٠٠ ألف وحدة", "Vitamin A — 200,000 IU", 548, "سنة ونص", "18 months", 3, PO, false, "supplement"),
      VX("mena4", "men", "الالتهاب السحائي (مدرسي)", "Meningitis (school programme)", 1461, "٤ سنين", "4 years", 1, IMA),
      VX("mena6", "men", "الالتهاب السحائي (مدرسي)", "Meningitis (school programme)", 2192, "٦ سنين", "6 years", 2, IMA),
      VX("td7", "td", "الثنائي — الدفتريا والتيتانوس (مدرسي)", "Td — diphtheria and tetanus (school)", 2557, "٧ سنين", "7 years", 1, IMA),
      VX("td10", "td", "الثنائي — الدفتريا والتيتانوس (مدرسي)", "Td — diphtheria and tetanus (school)", 3653, "١٠ سنين", "10 years", 2, IMA),
      VX("mena12", "men", "الالتهاب السحائي (مدرسي)", "Meningitis (school programme)", 4383, "١٢ سنة", "12 years", 3, IMA),
      VX("mena15", "men", "الالتهاب السحائي (مدرسي)", "Meningitis (school programme)", 5479, "١٥ سنة", "15 years", 4, IMA),
      VX("rota1", "rota", "الروتا (اختياري) — الأولى", "Rotavirus (optional) — dose 1", 61, "شهرين", "2 months", 1, PO, true),
      VX("rota2", "rota", "الروتا (اختياري) — التانية", "Rotavirus (optional) — dose 2", 122, "٤ شهور", "4 months", 2, PO, true),
      VX("pcv1", "pcv", "المكورات الرئوية (اختياري) — الأولى", "Pneumococcal (optional) — dose 1", 61, "شهرين", "2 months", 1, IMR, true),
      VX("pcv2", "pcv", "المكورات الرئوية (اختياري) — التانية", "Pneumococcal (optional) — dose 2", 122, "٤ شهور", "4 months", 2, IMR, true),
      VX("pcv3", "pcv", "المكورات الرئوية (اختياري) — المنشطة", "Pneumococcal (optional) — booster", 365, "سنة", "12 months", 3, IMR, true),
      VX("flu1", "flu", "الإنفلونزا الموسمية (اختياري)", "Seasonal influenza (optional)", 183, "من ٦ شهور، كل سنة", "From 6 months, yearly", 1, IMR, true),
      VX("var1", "var", "الجديري المائي (اختياري)", "Varicella (optional)", 365, "سنة", "12 months", 1, SCR, true),
      VX("hepa1", "hepa", "الالتهاب الكبدي أ (اختياري) — الأولى", "Hepatitis A (optional) — dose 1", 365, "سنة", "12 months", 1, IMR, true),
      VX("hepa2", "hepa", "الالتهاب الكبدي أ (اختياري) — التانية", "Hepatitis A (optional) — dose 2", 548, "سنة ونص", "18 months", 2, IMR, true)
    ];
    D.vaccineDose = function (id) { return D.vaccineSchedule.filter(function (v) { return v.id === id; })[0] || null; };
    var STOCKV = { rota: "st30", pcv: "st31", var: "st32", flu: "st33", hepa: "st34" };
    var HO = Q("مكتب الصحة", "Health office"), CL = Q("في العيادة", "At the clinic"), HOSP = Q("المستشفى عند الولادة", "Birth hospital");
    D.vaccinations = [];
    /* who gave each dose: a staff id (null = the birth hospital) */
    function give(pid, ids, date, who) {
      ids.forEach(function (d) {
        var v = D.vaccineDose(d), st = v && STOCKV[v.vaccine] ? by("stock", STOCKV[v.vaccine]) : null;
        D.vaccinations.push({ id: "vx-" + pid + "-" + d, patient: pid, dose: d, date: date, by: d === "hepb0" ? null : who, place: d === "hepb0" ? HOSP : st ? CL : HO,
          batch: st ? st.batch : null, stockItem: st ? st.id : null, site: v ? v.route : null });
      });
    }
    var R = "m-m-rania";
    /* m-p8 Sila (9 months): up to date, 9-month dose today */
    give("m-p8", ["hepb0"], "2026-02-11", null); give("m-p8", ["bcg", "opv0"], "2026-02-25", R);
    give("m-p8", ["opv1", "ipv1", "penta1", "rota1", "pcv1"], "2026-04-12", R); give("m-p8", ["opv2", "ipv2", "penta2", "rota2", "pcv2"], "2026-06-11", R);
    give("m-p8", ["opv3", "ipv3", "penta3", "vita1"], "2026-08-12", R);   /* the 9-month dose is due today */
    /* m-p3 Adam (18 months today): due now */
    give("m-p3", ["hepb0"], "2025-05-14", null); give("m-p3", ["bcg", "opv0"], "2025-05-22", R); give("m-p3", ["opv1", "ipv1", "penta1", "pcv1"], "2025-07-14", R);
    give("m-p3", ["opv2", "ipv2", "penta2", "pcv2"], "2025-09-13", R); give("m-p3", ["opv3", "ipv3", "penta3", "vita1", "flu1"], "2025-11-13", R);
    give("m-p3", ["opv4"], "2026-02-12", R); give("m-p3", ["opv5", "mmr1", "vita2", "pcv3", "var1"], "2026-05-14", R);
    /* m-p2 Gana (4 months): 4-month dose due today */
    give("m-p2", ["hepb0"], "2026-07-14", null); give("m-p2", ["bcg", "opv0"], "2026-07-28", R); give("m-p2", ["opv1", "ipv1", "penta1"], "2026-09-14", R);
    /* m-p4 Laila (preterm, 6 months by actual age): 4-month dose missed = late */
    give("m-p4", ["hepb0"], "2026-05-02", null); give("m-p4", ["bcg", "opv0"], "2026-06-02", R); give("m-p4", ["opv1", "ipv1", "penta1"], "2026-07-04", R);
    /* m-p1 Youssef (3 weeks) */
    give("m-p1", ["hepb0"], "2026-10-24", null);
    /* twins (21 months): complete to 18 months */
    ["m-p12", "m-p13"].forEach(function (pid) {
      give(pid, ["hepb0"], "2025-01-20", null); give(pid, ["bcg", "opv0"], "2025-02-05", R); give(pid, ["opv1", "ipv1", "penta1"], "2025-03-22", R);
      give(pid, ["opv2", "ipv2", "penta2"], "2025-05-21", R); give(pid, ["opv3", "ipv3", "penta3", "vita1"], "2025-07-21", R); give(pid, ["opv4"], "2025-10-20", R);
      give(pid, ["opv5", "mmr1", "vita2"], "2026-01-20", R); give(pid, ["opv6", "dtp-b", "mmr2", "vita3"], "2026-07-20", R);
    });
    D.vaccinationsOf = function (patientId) { return D.vaccinations.filter(function (v) { return v.patient === patientId; }); };
    /* -> [{dose, ar, en, due, status: given|late|due|upcoming, givenOn, optional, record}] (optional doses only when given or asked for) */
    D.vaccineStatus = function (patientId, iso, opts) {
      iso = iso || T0; opts = opts || {};
      var p = D.patient(patientId); if (!p || !p.dob) return [];
      var given = {}; D.vaccinationsOf(patientId).forEach(function (v) { given[v.dose] = v; });
      return D.vaccineSchedule.filter(function (v) { return !v.optional || opts.optional || given[v.id]; }).map(function (v) {
        var due = D.addDays(p.dob, v.ageDays), g = given[v.id], late = days(due, iso);
        var status = g ? "given" : late > 14 ? "late" : late >= -7 ? "due" : "upcoming";
        return { dose: v.id, vaccine: v.vaccine, ar: v.ar, en: v.en, age: v.age, due: due, status: status, givenOn: g ? g.date : null, optional: v.optional, kind: v.kind, record: g || null };
      });
    };

    /* ---------------- Antenatal plan: WHO 2016 eight contacts; anti-D for Rh-negative mothers ---------------- */
    var WHO_ANC = { label: "منظمة الصحة العالمية ٢٠١٦ — توصيات رعاية الحمل (٨ زيارات)", labelEn: "WHO 2016 antenatal care recommendations (8 contacts)", url: "https://www.who.int/publications/i/item/9789241549912" };
    var NICE = { label: "NICE NG201 — رعاية الحمل (٢٠٢١)", labelEn: "NICE NG201 Antenatal care (2021)", url: "https://www.nice.org.uk/guidance/ng201" };
    function AC(week, arTests, enTests, scan) { return { week: week, tests: Q(arTests, enTests), scan: scan || null }; }
    D.antenatalPlan = {
      sources: [WHO_ANC, NICE],
      contacts: [
        AC(12, "فصيلة الدم وRh، صورة دم، فيروس ب وسي، بول، سكر صايم، ضغط ووزن", "Blood group and Rh, CBC, hepatitis B and C, urine, fasting glucose, BP and weight", Q("سونار تحديد عمر الحمل", "Dating scan")),
        AC(20, "ضغط، بول، ارتفاع الرحم", "BP, urine, fundal height", Q("سونار الأنومالي (١٨–٢٠ أسبوع)", "Anomaly scan (18–20 weeks)")),
        AC(26, "منحنى سكر ٧٥ جم (٢٤–٢٨ أسبوع)، صورة دم، ضغط", "75 g OGTT (24–28 weeks), CBC, BP"),
        AC(30, "ضغط، بول، ارتفاع الرحم، حركة الجنين", "BP, urine, fundal height, fetal movements"),
        AC(34, "ضغط، بول، ارتفاع الرحم", "BP, urine, fundal height", Q("سونار نمو لو محتاج", "Growth scan if needed")),
        AC(36, "وضع الجنين، ضغط، بول، خطة الولادة", "Fetal presentation, BP, urine, birth plan"),
        AC(38, "ضغط، بول، ارتفاع الرحم", "BP, urine, fundal height"),
        AC(40, "ضغط، بول، متابعة بعد ميعاد الولادة", "BP, urine, plan if past the due date")
      ],
      antiD: { week: 28, ar: "الأم Rh سالب: حقنة Anti-D في الأسبوع ٢٨ (أو جرعتين ٢٨ و٣٤)", en: "Rh-negative mother: anti-D at 28 weeks (or two doses at 28 and 34)", source: NICE }
    };
    function preg(pid, rh, scans) {
      var p = D.patient(pid); if (!p || !p.pregnancy) return;
      p.pregnancy.rh = rh; p.pregnancy.bloodGroup = p.bloodGroup || null; p.rh = rh;
      p.pregnancy.edd = D.addDays(p.pregnancy.lmp, 280);
      p.pregnancy.scans = (scans || []).map(function (s) { return { date: s[0], ga: s[1], kind: s[2], efw: s[3] || null, note: Q(s[4], s[5]) }; });
    }
    preg("n-p19", "+", [["2026-06-13", "12+0", "dating", null, "طول الجنين ٥٨ مم، نبض منتظم", "CRL 58 mm, regular heartbeat"], ["2026-08-08", "20+0", "anomaly", 330, "تشريح طبيعي، المشيمة خلفية عالية", "Normal anatomy, posterior high placenta"],
      ["2026-10-17", "30+0", "growth", 1480, "نمو مناسب، السائل طبيعي", "Growth on track, normal liquor"]]);
    preg("n-p8", "-", [["2026-07-25", "12+0", "dating", null, "طول الجنين ٥٦ مم", "CRL 56 mm"], ["2026-09-19", "20+0", "anomaly", 320, "تشريح طبيعي", "Normal anatomy"]]);
    preg("n-p22", "+", [["2026-11-14", "9+0", "dating", null, "طول الجنين ٢٤ مم، نبض موجود", "CRL 24 mm, heartbeat seen"]]);
    preg("n-p37", "+", [["2026-09-26", "11+0", "dating", null, "طول الجنين ٤٥ مم", "CRL 45 mm"]]);
    var p8 = D.patient("n-p8"); if (p8) p8.pregnancy.antiD = { due: "2026-11-14", given: null };

    /* ---------------- Patients: active medicines, family, contact, national ID, history ---------------- */
    function M(ingredient, brand, strength, form, ar, en, since, by, until) { return { ingredient: ingredient, brand: brand, strength: strength, form: form, dose: Q(ar, en), since: since, until: until || null, chronic: !until, by: by }; }
    var TAB = "tablet", ONCE = ["قرص مرة في اليوم", "1 tablet once daily"], TWICE = ["قرص مرتين في اليوم", "1 tablet twice daily"];
    var MEDS = {
      "n-p23": [M("amlodipine", "Norvasc", "5 mg", TAB, ONCE[0], ONCE[1], "2024-12-07", "n-ahmed"), M("bisoprolol", "Concor", "2.5 mg", TAB, ONCE[0], ONCE[1], "2026-06-13", "n-tarek"),
        M("apixaban", "Eliquis", "5 mg", TAB, TWICE[0], TWICE[1], "2026-06-13", "n-tarek"), M("atorvastatin", "Ator", "20 mg", TAB, "قرص بالليل", "1 tablet at night", "2025-02-08", "n-ahmed"),
        M("dapagliflozin", "Forxiga", "10 mg", TAB, "قرص الصبح", "1 tablet in the morning", "2025-10-11", "n-ahmed"), M("linagliptin", "Trajenta", "5 mg", TAB, ONCE[0], ONCE[1], "2026-04-11", "n-ahmed"),
        M("furosemide", "Lasix", "40 mg", TAB, "قرص الصبح", "1 tablet in the morning", "2026-06-13", "n-tarek"), M("omeprazole", "Risek", "20 mg", "capsule", "كبسولة قبل الفطار", "1 capsule before breakfast", "2025-08-09", "n-ahmed")],
      "n-p12": [M("bisoprolol", "Concor", "5 mg", TAB, ONCE[0], ONCE[1], "2026-10-20", "n-ahmed"), M("metformin", "Glucophage", "1000 mg", TAB, "قرص بعد الفطار والعشا", "1 tablet after breakfast and dinner", "2025-12-06", "n-ahmed"),
        M("gliclazide", "Diamicron MR", "60 mg", TAB, "قرص مع الفطار", "1 tablet with breakfast", "2026-09-14", "n-ahmed")],
      "n-p24": [M("bisoprolol", "Concor", "5 mg", TAB, ONCE[0], ONCE[1], "2026-07-11", "n-tarek"), M("apixaban", "Eliquis", "5 mg", TAB, TWICE[0], TWICE[1], "2026-07-11", "n-tarek"), M("amlodipine", "Norvasc", "5 mg", TAB, ONCE[0], ONCE[1], "2026-07-11", "n-tarek")],
      "n-p29": [M("amlodipine", "Norvasc", "5 mg", TAB, ONCE[0], ONCE[1], "2026-09-26", "n-tarek"), M("atorvastatin", "Lipitor", "40 mg", TAB, "قرص بالليل", "1 tablet at night", T0, "n-tarek")],
      "n-p10": [M("metformin", "Cidophage", "1000 mg", TAB, "قرص بعد الفطار والعشا", "1 tablet after breakfast and dinner", "2026-02-10", "n-sara"), M("gliclazide", "Diamicron MR", "60 mg", TAB, "قرص مع الفطار", "1 tablet with breakfast", "2026-02-10", "n-sara")],
      "n-p26": [M("latanoprost", "Xalatan", "0.005%", "eye drops", "نقطة في كل عين بالليل", "1 drop each eye at night", "2026-03-09", "n-omar"), M("timolol", "Timolol", "0.5%", "eye drops", "نقطة في كل عين مرتين", "1 drop each eye twice daily", "2026-05-11", "n-omar"),
        M("metformin", "Glucophage", "850 mg", TAB, TWICE[0], TWICE[1], "2024-06-01", "n-sara")],
      "n-p34": [M("insulin glargine", "Lantus", "100 units/mL", "pen", "١٨ وحدة بالليل", "18 units at night", "2024-02-01", "n-sara"), M("insulin aspart", "NovoRapid", "100 units/mL", "pen", "حسب الوجبة (٤–٨ وحدات)", "With meals (4–8 units)", "2024-02-01", "n-sara")],
      "s-p6": [M("amlodipine", "Norvasc", "5 mg", TAB, ONCE[0], ONCE[1], "2026-06-16", "s-ahmed"), M("metformin", "Glucophage", "850 mg", TAB, TWICE[0], TWICE[1], "2025-01-10", "s-ahmed")],
      "s-p1": [M("metformin", "Glucophage", "1000 mg", TAB, TWICE[0], TWICE[1], "2026-05-19", "s-ahmed")],
      "s-p12": [M("amlodipine", "Norvasc", "5 mg", TAB, ONCE[0], ONCE[1], "2026-07-07", "s-ahmed")],
      "m-p9": [M("budesonide", "Pulmicort", "200 mcg/dose", "inhaler", "بخة مرتين في اليوم بالشفاط", "1 puff twice daily with a spacer", "2026-11-14", "m-mona")],
      "n-p19": [M("ferrous sulfate", "Ferrotron", "150 mg", "capsule", "كبسولة بعد الغدا", "1 capsule after lunch", "2026-06-13", "n-heba", "2026-12-26"), M("calcium carbonate", "Calcimate", "500 mg", TAB, TWICE[0], TWICE[1], "2026-08-08", "n-heba", "2026-12-26")]
    };
    D.patients.forEach(function (p) { p.activeMeds = MEDS[p.id] || []; });
    /* family[] (and noMobile / contactVia) are derived from the households further down (D.linkHouseholds) */
    D.patients.forEach(function (p) { if (!p.family) p.family = []; });
    D.familyRels = { mother: Q("أم", "Mother"), father: Q("أب", "Father"), sibling: Q("أخ / أخت", "Sibling"), child: Q("ابن / بنت", "Child"), spouse: Q("زوج / زوجة", "Spouse") };
    var NID = { "n-p23": "24803051201573", "n-p19": "29606061202848", "n-p12": "26403281201335", "s-p6": "26301051200917", "n-p18": "27103191201791", "n-p6": "29011021201555" };
    Object.keys(NID).forEach(function (id) { var p = D.patient(id); if (p) p.nationalId = NID[id]; });
    function HXR(m, s, f, so, o) { var h = { medical: Q(m[0], m[1]), surgical: Q(s[0], s[1]), family: Q(f[0], f[1]), social: Q(so[0], so[1]) }; if (o) h.obstetric = Q(o[0], o[1]); return h; }
    var HIST = {
      "n-p23": HXR(["ضغط من ٢٠ سنة، سكر نوع ٢ من ١٥ سنة، قصور كلى مرحلة ٣ب، رجفان أذيني من يونيو ٢٠٢٦", "Hypertension for 20 years, type 2 diabetes for 15 years, CKD stage 3b, atrial fibrillation since June 2026"],
        ["استئصال المرارة بالمنظار ٢٠١٤، مياه بيضاء عين يمين ٢٠٢٠", "Laparoscopic cholecystectomy 2014, right cataract surgery 2020"], ["الأب جلطة في المخ في السبعين", "Father had a stroke at 70"],
        ["بطّل سجاير من ١٠ سنين (٣٠ سنة تدخين)، أرمل، عايش مع ابنه", "Ex-smoker for 10 years (30 pack-years), widower, lives with his son"]),
      "n-p19": HXR(["مفيش أمراض مزمنة قبل الحمل", "No chronic illness before pregnancy"], ["مفيش", "None"], ["الأم عندها ضغط", "Mother has hypertension"], ["مدرّسة، مش بتدخن", "Teacher, non-smoker"],
        ["حمل أول (G1 P0)، الضغط بيعلى من الأسبوع ٣٢", "First pregnancy (G1 P0), BP rising since week 32"]),
      "n-p8": HXR(["مفيش", "None"], ["قيصرية ٢٠٢٣", "Caesarean section 2023"], ["مفيش حاجة مهمة", "Nothing significant"], ["ربة منزل", "Homemaker"], ["G2 P1، فصيلة O سالب: محتاجة Anti-D", "G2 P1, blood group O negative: needs anti-D"]),
      "n-p12": HXR(["ضغط وسكر نوع ٢ من ٨ سنين", "Hypertension and type 2 diabetes for 8 years"], ["فتق إربي ٢٠١٨", "Inguinal hernia repair 2018"], ["الأم سكر", "Mother diabetic"], ["مدخن — علبة في اليوم", "Smoker — 20 a day"]),
      "n-p24": HXR(["ضغط من ١٢ سنة، رجفان أذيني من يوليو ٢٠٢٦", "Hypertension for 12 years, atrial fibrillation since July 2026"], ["استئصال رحم ٢٠١٠", "Hysterectomy 2010"], ["أخوها قلب", "Brother has heart disease"], ["عايشة لوحدها، بنتها بتيجي معاها", "Lives alone, her daughter comes with her"]),
      "m-p3": HXR(["حساسية بيض", "Egg allergy"], ["مفيش", "None"], ["الأب عنده ربو", "Father has asthma"], ["في الحضانة من ٣ شهور", "At nursery for 3 months"])
    };
    Object.keys(HIST).forEach(function (id) { var p = D.patient(id); if (p) p.history = HIST[id]; });

    /* ---------------- Appointments: visit type, session, priority, notes, deposit, timings ---------------- */
    var VT = { consult: "new", followup: "followup", procedure: "procedure", test: "procedure", session: "procedure" };
    var EXTRA_A = {
      "n-a33": { priority: "elderly", late: 10, note: Q("بييجي مع ابنه، سمعه ضعيف — اندهي عليه بصوت عالي", "Comes with his son, hard of hearing — call him loudly") },
      "n-a19": { priority: "pregnant", note: Q("حامل ٣٤ أسبوع والضغط عالي", "34 weeks pregnant, BP high") },
      "n-a49": { priority: "urgent", visitType: "urgent", transferredFrom: "n-tarek", note: Q("مغص كلوي شديد — اتحوّل من د. طارق", "Severe renal colic — moved from Dr. Tarek") },
      "m-a7": { priority: "child", note: Q("سخونية ٣٨٫٤ وبترضع أقل", "Fever 38.4 °C, feeding less") },
      "n-a35": { deposit: { amount: 100, method: "instapay", ref: "IPN204118733" }, note: Q("حجز واتساب — دفعت عربون", "WhatsApp booking — deposit paid") },
      "n-w1": { deposit: { amount: 100, method: "instapay", ref: "IPN204190512" } },
      "n-a12": { note: Q("موظف شركة الدلتا — معاه الكارنيه", "Delta company employee — has his card") },
      "n-a14": { note: Q("تأمين الرعاية المتكاملة", "Integrated Care insurance") },
      "n-a11": { skipped: 1, note: Q("اتأجل مرة: كان بيعمل تحليل سكر", "Skipped once: was having a glucose test") },
      "n-a18": { late: 25 },
      "n-a36": { visitType: "procedure", note: Q("جلسة علاج طبيعي للركبة من الباقة", "Knee physiotherapy session from his package") },
      "n-a13": { note: Q("عايز يتكلم مع الدكتور عن نتيجة التحليل", "Wants to discuss his test result") }
    };
    var VMIN = {}; D.doctors.forEach(function (d) { VMIN[d.id] = {}; D.visitTypesFor(d.id).forEach(function (v) { VMIN[d.id][v.id] = v.min; }); });
    D.appointments.forEach(function (a) {
      var s = svc(a.service), x = EXTRA_A[a.id] || {};
      a.visitType = x.visitType || (s ? VT[s.kind] || "new" : "new");
      var sh = D.shiftsOn(a.doctor, a.date, [a.branch]).filter(function (z) { return a.from >= z.from && a.from < z.to; })[0];
      a.session = sh ? sh.session : a.from < 13 ? "am" : "pm";
      a.priority = x.priority || "normal"; a.note = x.note || null; a.deposit = x.deposit || null;
      a.late = x.late || 0; a.skipped = x.skipped || 0; a.transferredFrom = x.transferredFrom || null;
    });
    /* timings (decimal hours): arrived, called, in room, done; filled for every finished or live visit */
    var byQueue = {};
    D.appointments.forEach(function (a) {
      if (!a.queueNo) return;
      var k = a.branch + "|" + a.date + "|" + a.doctor; (byQueue[k] = byQueue[k] || []).push(a);
    });
    Object.keys(byQueue).forEach(function (k) {
      var list = byQueue[k].sort(function (a, b) { return a.queueNo - b.queueNo; }), free = null;
      list.forEach(function (a) {
        var h = hash(a.id), walk = a.source === "walkin";
        var arrived = walk ? a.from : a.from - 0.05 - (h % 10) / 60;
        if (a.late) arrived = a.from + a.late / 60;
        var mins = (VMIN[a.doctor] || {})[a.visitType] || a.dur || 15;
        var start = Math.max(arrived + 0.05 + (h % 7) / 60, free == null ? arrived : free);
        var t = { arrived: r2(arrived), called: null, inroom: null, done: null };
        if (a.status === "done" || a.status === "inroom" || a.status === "called" || a.status === "left") {
          if (a.date === T0 && a.status !== "done") start = Math.min(start, D.now - 0.08);
          t.called = r2(start - 0.03); t.inroom = a.status === "called" ? null : r2(start);
          if (a.status === "called") t.called = r2(D.now - 0.04);
          if (a.status === "done") { t.done = r2(start + mins / 60 + ((h % 5) - 2) / 60); free = t.done; }
          else if (a.status === "inroom") free = start + mins / 60;
          if (a.status === "left") { t.called = null; t.inroom = null; t.left = r2(arrived + 0.6); }
        }
        if (a.date === T0 && (a.status === "waiting" || a.status === "arrived") && arrived > D.now) t.arrived = r2(D.now - 0.05);
        a.t = t;
      });
    });
    D.waitlist = [
      { id: "wl1", org: "nile", branch: "tor", doctor: "n-tarek", patient: "n-p21", date: "2026-11-16", session: "pm", note: Q("أي ميعاد بدري يفضى", "Any earlier slot that frees up"), added: "2026-11-13" },
      { id: "wl2", org: "nile", branch: "gam", doctor: "n-heba", patient: "n-p20", date: "2026-11-16", session: "pm", note: Q("مقدرتش تيجي النهارده", "Could not come today"), added: T0 },
      { id: "wl3", org: "nile", branch: "tor", doctor: "n-hossam", patient: "n-p32", date: "2026-11-17", session: "pm", note: Q("متابعة الكاحل", "Ankle follow-up"), added: T0 },
      { id: "wl4", org: "mona", branch: "msh", doctor: "m-mona", patient: "m-p7", date: "2026-11-15", session: "pm", note: Q("الأم عايزة بعد الساعة ٥", "Mother prefers after 5 pm"), added: "2026-11-13" },
      { id: "wl5", org: "selim", branch: "main", doctor: "s-noha", patient: "s-p14", date: "2026-11-15", session: "pm", note: { ar: "عايز بعد الشغل، بعد ٦", en: "After work, after 6 pm" }, added: "2026-11-12" }
    ];
    /* queue position among the doctor's live queue (called first, then waiting by ticket); 0 = already in the room */
    var LIVEQ = { called: 1, waiting: 1, arrived: 1 };
    function liveAhead(appt) {
      return D.queueOf(appt.doctor, appt.branch, appt.date).filter(function (a) { return LIVEQ[a.status] && a.queueNo; })
        .sort(function (a, b) { return (a.status === "called" ? -1 : 0) - (b.status === "called" ? -1 : 0) || (b.priority === "urgent") - (a.priority === "urgent") || a.queueNo - b.queueNo; });
    }
    D.queuePosition = function (appt) {
      if (typeof appt === "string") appt = by("appointments", appt);
      if (!appt) return null;
      if (appt.status === "inroom") return 0;
      var list = liveAhead(appt), i = list.indexOf(appt);
      return i < 0 ? null : i + 1;
    };
    /* minutes until this patient goes in: the people ahead x their visit-type minutes, plus what is left of the visit in the room */
    D.expectedWait = function (appt, now) {
      if (typeof appt === "string") appt = by("appointments", appt);
      if (!appt) return null;
      now = now == null ? D.now : now;
      if (appt.status === "inroom") return 0;
      var list = liveAhead(appt), i = list.indexOf(appt); if (i < 0) return null;
      var mins = 0;
      list.slice(0, i).forEach(function (a) { mins += (VMIN[a.doctor] || {})[a.visitType] || a.dur || 15; });
      D.queueOf(appt.doctor, appt.branch, appt.date).filter(function (a) { return a.status === "inroom"; }).forEach(function (a) {
        var m = (VMIN[a.doctor] || {})[a.visitType] || a.dur || 15, el = a.t && a.t.inroom != null ? (now - a.t.inroom) * 60 : 0;
        mins += Math.max(2, Math.round(m - el));
      });
      return Math.round(mins);
    };

    clearIdx();
  })();

  /* =====================================================================
     Households, booking-slot settings and the two weeks ahead
     - Household = one mobile number per org (id "hh-<org>-<mobile>"). The primary is the account
       holder (validated by date of birth); members carry their relation to the primary
       (self | spouse | son | daughter | father | mother | sibling | other). A member may also have
       an own mobile (patient.mobile); a child never does (contact goes to the primary).
     - patient: mobile, household, rel, source, provisional, dobApprox. phone stays the formatted
       contact number; family[] / noMobile / contactVia are derived by D.linkHouseholds().
     - Seed families: selim 0100 000 0101 (s-p1 + wife, son, daughter), selim 0100 000 0105 (father +
       s-p5), nile 0100 000 0218 (n-p18 + wife, son, daughter), n-p19 + husband, n-p23 under his son;
       every child gets a parent primary built from its guardian text.
     - D.slotSettings[org] = { defaultMin, doctors: { id: min } } (seed: the clinic default = the most common "new" visit length; a doctor is listed only when his own differs).
     - The two weeks ahead are filled to about 40-60 % of the slots with real g-b appointments, so every
       busy slot the website or reception shows is an appointment in the calendar.
     ===================================================================== */
  (function () {
    var T0 = D.today;
    function Q(ar, en) { return { ar: ar, en: en }; }
    function h32(s) { var x = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x >>> 0; }
    function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
    function digits(s) { return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).replace(/\D/g, ""); }
    function mob(s) {
      var d = digits(s);
      if (/^0020/.test(d)) d = "0" + d.slice(4); else if (/^20/.test(d) && d.length === 12) d = "0" + d.slice(2);
      return /^01[0125]\d{8}$/.test(d) ? d : null;
    }
    function fmtMob(m) { var x = mob(m); return x ? x.slice(0, 4) + " " + x.slice(4, 7) + " " + x.slice(7) : ""; }
    D.mobileOf = mob;
    D.formatMobile = fmtMob;

    /* ---------- relations ---------- */
    D.RELS = ["self", "spouse", "son", "daughter", "father", "mother", "sibling", "other"];
    D.relLabels = {
      self: Q("صاحب الرقم", "Account holder"), spouse: Q("زوج / زوجة", "Spouse"), son: Q("ابن", "Son"), daughter: Q("بنت", "Daughter"),
      father: Q("أب", "Father"), mother: Q("أم", "Mother"), sibling: Q("أخ / أخت", "Sibling"), other: Q("قريب", "Relative")
    };
    /* relation label that follows the person's sex (spouse -> wife / husband, sibling -> sister / brother) */
    D.relName = function (rel, sex) {
      if (rel === "spouse") return sex === "F" ? Q("زوجة", "Wife") : Q("زوج", "Husband");
      if (rel === "sibling") return sex === "F" ? Q("أخت", "Sister") : Q("أخ", "Brother");
      return D.relLabels[rel] || D.relLabels.other;
    };
    /* relation of B as seen from A (D.familyRels keys), from both relations to the primary */
    function mirror(ra, rb, sexB) {
      var kid = { son: 1, daughter: 1 };
      if (ra === "self") return { spouse: "spouse", son: "child", daughter: "child", father: "father", mother: "mother", sibling: "sibling" }[rb] || null;
      if (rb === "self") {
        if (ra === "spouse" || ra === "sibling") return ra;
        if (kid[ra]) return sexB === "F" ? "mother" : "father";
        if (ra === "father" || ra === "mother") return "child";
        return null;
      }
      if (kid[ra] && kid[rb]) return "sibling";
      if (kid[ra] && rb === "spouse") return sexB === "F" ? "mother" : "father";
      if (ra === "spouse" && kid[rb]) return "child";
      return null;
    }
    D.relMirror = mirror;
    /* ---------- customer accounts (D108) ----------
       A customer account is the responsible person (the business and communication side): name, mobile, email, address,
       preferred channel per message type. It holds 1..n patient files as members [{patient, rel, primary}]: rel = what the
       patient is to the customer (self when the customer is also that patient), primary = this account owns the medical-record
       consent and is billed by default. A patient has exactly one primary account and may have secondary ones (they can be
       contacted and can pay). Invoices belong to an account (invoice.account) and name the patient per line.
       D.households is the older family view of the same accounts ({id, org, mobile, primary, members:[{patient, rel}]});
       primary there is the customer's own patient file, or the account id when the customer is not a patient (D.patient()
       then returns a small read-only "holder" record so older screens keep a name, sex and date of birth to show). */
    var ACC = /^ca-[\w-]{1,60}$/;
    D.MSG_TYPES = ["lab", "rx", "invoice", "reminder"];
    D.MSG_CHANNELS = ["whatsapp", "sms", "email"];
    D.msgTypeLabels = { lab: Q("نتايج التحاليل", "Lab results"), rx: Q("الروشتات", "Prescriptions"), invoice: Q("الفواتير", "Invoices"), reminder: Q("التذكير بالمواعيد", "Appointment reminders") };
    D.msgChannelLabels = { whatsapp: Q("واتساب", "WhatsApp"), sms: Q("رسالة SMS", "SMS"), email: Q("إيميل", "Email") };
    D.defaultPrefs = function (email) { return { lab: ["whatsapp"], rx: ["whatsapp"], invoice: email ? ["email"] : ["whatsapp"], reminder: ["whatsapp"], patientCopy: true }; };
    D.accounts = [];
    D.account = function (id) { return by("accounts", id); };
    D.household = function (id) { return by("households", id); };
    D.householdOf = function (patientId) { var p = D.patient(patientId); return p && p.household ? D.household(p.household) : null; };
    D.accountOf = function (patientId) { var p = by("patients", patientId); return p && p.account ? D.account(p.account) : null; };
    /* [{account, rel, primary}] of a patient, primary first */
    D.accountsOfPatient = function (patientId) {
      var p = by("patients", patientId); if (!p) return [];
      return (p.accounts || []).map(function (x) { return { account: D.account(x.account), rel: x.rel, primary: x.primary }; }).filter(function (x) { return x.account; })
        .sort(function (a, b) { return (b.primary ? 1 : 0) - (a.primary ? 1 : 0); });
    };
    /* the customer as a read-only person record (for an account whose customer is not a patient) */
    var holderCache = {};
    D.accountHolder = function (id) {
      var a = D.account(id); if (!a) return null;
      var h = holderCache[id] || (holderCache[id] = {});
      h.id = a.id; h.org = a.org; h.ar = a.ar; h.en = a.en; h.sex = a.sex; h.dob = a.dob || null; h.mobile = a.mobile; h.phone = fmtMob(a.mobile);
      h.fileNo = ""; h.holder = true; h.account = a.id; h.household = a.id; h.rel = "self"; h.noMobile = false; h.contactVia = null;
      h.age = a.dob ? yearsOn(a.dob, T0) : 0; h.child = false; h.allergies = []; h.chronic = []; h.activeMeds = []; h.family = []; h.accounts = []; h.debt = 0; h.deposit = 0;
      return h;
    };
    var patientById = D.patient;
    D.patient = function (id) { return patientById(id) || (ACC.test(id || "") && D.account(id) ? D.accountHolder(id) : null); };
    /* what the account's patients owe / have on deposit (billing default = the patient's primary account) */
    D.accountBalance = function (id) {
      var out = { debt: 0, deposit: 0 };
      D.patients.forEach(function (p) { if (p.account === id) { out.debt += p.debt || 0; out.deposit += p.deposit || 0; } });
      return out;
    };
    D.accountInvoices = function (id) {
      return D.invoices.filter(function (i) { return (i.account || (by("patients", i.patient) || {}).account) === id; })
        .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.time || 0) - (a.time || 0); });
    };
    D.invoiceAccount = function (inv) { if (!inv) return null; return D.account(inv.account) || D.accountOf(inv.patient); };
    /* rebuild account, accounts[], household (= primary account), rel, phone, noMobile, contactVia and family[] of every
       patient from D.accounts; the household view; and the owner account of invoices that have none yet */
    D.linkAccounts = function () {
      for (var k0 in idx) delete idx[k0];
      var P = {}, A = {};
      D.patients.forEach(function (p) { P[p.id] = p; p.family = []; p.accounts = []; p.account = null; p.household = null; });
      D.accounts.forEach(function (a) {
        A[a.id] = a;
        var sp = a.self && P[a.self];
        if (a.self && !sp) a.self = null;
        if (sp) { a.ar = sp.ar; a.en = sp.en; a.sex = sp.sex; a.dob = sp.dob; }
        a.members.forEach(function (m) {
          var p = P[m.patient]; if (!p) return;
          if (p.accounts.some(function (x) { return x.account === a.id; })) return;
          var prim = !!m.primary && !p.account;
          m.primary = prim;
          p.accounts.push({ account: a.id, rel: m.rel, primary: prim });
          if (prim) { p.account = a.id; p.rel = m.rel; }
        });
      });
      D.patients.forEach(function (p) {
        if (!p.account && p.accounts.length) { var f = p.accounts[0]; f.primary = true; p.account = f.account; p.rel = f.rel; A[f.account].members.forEach(function (m) { if (m.patient === p.id) m.primary = true; }); }
        p.household = p.account;
        var a = p.account && A[p.account]; if (!a) return;
        if (a.self === p.id && !p.mobile) p.mobile = a.mobile;
        p.noMobile = !p.mobile; p.contactVia = p.mobile ? null : (a.self || a.id);
        p.phone = fmtMob(p.mobile || a.mobile);
      });
      D.accounts.forEach(function (a) {
        a.members.forEach(function (x) {
          var pa = P[x.patient]; if (!pa || pa.account !== a.id) return;
          a.members.forEach(function (y) {
            var pb = P[y.patient]; if (!pb || y === x) return;
            var r = mirror(x.rel, y.rel, pb.sex); if (r) pa.family.push({ patient: pb.id, rel: r });
          });
        });
      });
      D.households = D.accounts.map(function (a) {
        return { id: a.id, org: a.org, mobile: a.mobile, primary: a.self || a.id, account: a.id, createdAt: a.createdAt || 0, source: a.source || "seed",
          members: a.members.filter(function (m) { return P[m.patient]; }).map(function (m) { return { patient: m.patient, rel: m.rel, primary: !!m.primary }; }) };
      });
      (D.invoices || []).forEach(function (i) {
        if (!i.account || !A[i.account]) { var p = P[i.patient]; i.account = p && p.account ? p.account : null; }
        (i.lines || []).forEach(function (l) { if (l && !l.patient) l.patient = i.patient; });
      });
      for (var k in idx) delete idx[k];
    };
    D.linkHouseholds = D.linkAccounts;
    /* clear the id lookups after records are added or removed (used by TamargiStore) */
    D.reindex = function () { for (var k in idx) delete idx[k]; };

    /* ---------- seed accounts ---------- */
    var maxFile = {}, seq = { selim: 0, nile: 0, mona: 0 }, used = {};
    D.patients.forEach(function (p) {
      var n = parseInt(p.fileNo, 10); if (n > (maxFile[p.org] || 0)) maxFile[p.org] = n;
      p.mobile = mob(p.phone); p.source = "seed"; p.provisional = false; p.dobApprox = false;
      if (p.mobile) used[p.org + "|" + p.mobile] = (used[p.org + "|" + p.mobile] || 0) + 1;
    });
    var CREATED = Date.UTC(2025, 10, 1);
    function person(anchor, ar, en, sex, dob, extra) {
      var p = { id: anchor.org.charAt(0) + "-f" + (++seq[anchor.org]), org: anchor.org, fileNo: pad(++maxFile[anchor.org], 4), ar: ar, en: en, sex: sex, dob: dob,
        age: yearsOn(dob, T0), phone: "", regBranch: anchor.regBranch, allergies: [], chronic: [], debt: 0, deposit: 0, activeMeds: [], family: [],
        area: anchor.area || null, mobile: null, source: "seed", provisional: false, dobApprox: false };
      if (extra) for (var k in extra) p[k] = extra[k];
      if (p.mobile) used[p.org + "|" + p.mobile] = 1;
      D.patients.push(p);
      return p;
    }
    function kid(fatherName, wkg) { return { child: true, birth: { weight: wkg || 3.2, gaWeeks: 39, gaDays: 1 }, parents: { fatherHeight: 176, motherHeight: 161 }, guardian: Q(fatherName.ar + " (الأب)", fatherName.en + " (father)") }; }
    var HH = {};
    /* an account on a mobile: holder = a patient (self) or a customer who is not a patient ({ar, en, sex, dob}) */
    function account(org, mobile, holder, extra) {
      var self = holder && holder.id ? holder.id : null;
      var a = { id: "ca-" + org + "-" + mobile, org: org, mobile: mobile, ar: holder.ar, en: holder.en, sex: holder.sex, dob: holder.dob || null,
        email: null, address: null, prefs: D.defaultPrefs(null), self: self, members: self ? [{ patient: self, rel: "self", primary: true }] : [], createdAt: CREATED, source: "seed" };
      if (extra) for (var k in extra) a[k] = extra[k];
      if (extra && extra.email) a.prefs = D.defaultPrefs(extra.email);
      HH[org + "|" + mobile] = a; D.accounts.push(a); used[org + "|" + mobile] = 1;
      return a;
    }
    function house(org, mobile, primaryId) { return account(org, mobile, D.patients.filter(function (x) { return x.id === primaryId; })[0]); }
    function join(a, p, rel, secondary) { a.members.push({ patient: p.id, rel: rel, primary: !secondary }); }
    var done = {};
    function take(p) { done[p.id] = 1; return p; }
    function P_(id) { return D.patient(id); }

    /* selim 0100 000 0101: Mohamed Abdallah El-Ashry, his wife (own mobile), a school-age son, a teenage daughter and his
       mother (78, no mobile). His sister Hala (0100 000 0102) is a customer, not a patient: her account holds the same
       mother as a SECONDARY link (Hala can be contacted and can pay; Mohamed's account stays primary). */
    var sp1 = take(P_("s-p1"));
    if (sp1) {
      var h1 = house("selim", "01000000101", sp1.id);
      h1.email = "m.elashry@example.com"; h1.address = Q("١٢ ش الجلاء، طنطا", "12 El-Galaa St, Tanta"); h1.prefs = { lab: ["whatsapp", "email"], rx: ["whatsapp"], invoice: ["email"], reminder: ["whatsapp", "sms"], patientCopy: true };
      join(h1, take(person(sp1, "نجلاء سعيد عبد الحميد الدسوقي", "Naglaa Saeed Abdelhamid El-Desouky", "F", "1979-08-20", { mobile: "01000000161" })), "spouse");
      join(h1, take(person(sp1, "عمر محمد عبد الله العشري", "Omar Mohamed Abdallah El-Ashry", "M", "2017-02-09", kid({ ar: sp1.ar, en: sp1.en }, 3.3))), "son");
      join(h1, take(person(sp1, "سلمى محمد عبد الله العشري", "Salma Mohamed Abdallah El-Ashry", "F", "2010-11-03", kid({ ar: sp1.ar, en: sp1.en }, 3.0))), "daughter");
      var gm = take(person(sp1, "فاطمة حسن محمود الشناوي", "Fatma Hassan Mahmoud El-Shennawy", "F", "1948-04-22",
        { chronic: [Q("ضغط", "Hypertension")] }));
      join(h1, gm, "mother");
      var hala = account("selim", "01000000102", { ar: "هالة عبد الله العشري", en: "Hala Abdallah El-Ashry", sex: "F", dob: "1981-05-14" },
        { email: "hala.elashry@example.com", address: Q("٤ ش البحر، طنطا", "4 El-Bahr St, Tanta") });
      join(hala, gm, "mother", true);
    }
    /* nile 0100 000 0218: Adel El-Shamy, his wife, his son (own mobile) and his daughter */
    var np18 = take(P_("n-p18"));
    if (np18) {
      var h2 = house("nile", "01000000218", np18.id);
      join(h2, take(person(np18, "سهير محمود عبد الرازق", "Soheir Mahmoud Abdelrazek", "F", "1975-06-02")), "spouse");
      join(h2, take(person(np18, "كريم عادل منير الشامي", "Karim Adel Mounir El-Shamy", "M", "2003-09-15", { mobile: "01000000251" })), "son");
      join(h2, take(person(np18, "ندى عادل منير الشامي", "Nada Adel Mounir El-Shamy", "F", "2014-04-27", kid({ ar: np18.ar, en: np18.en }, 3.1))), "daughter");
    }
    /* Rehab Salah Eid (pregnant) and her husband (own mobile) */
    var np19 = take(P_("n-p19"));
    if (np19) join(house("nile", "01000000219", np19.id), take(person(np19, "أحمد مصطفى عبد الجواد", "Ahmed Moustafa Abdelgawad", "M", "1992-12-01", { mobile: "01000000252" })), "spouse");
    /* Saad El-Fayoumi (78, hard of hearing, no mobile) is on his son's account: the son is the customer and a patient too */
    var np23 = take(P_("n-p23"));
    if (np23) {
      var son = take(person(np23, "محمد سعد عبد المقصود الفيومي", "Mohamed Saad Abdelmaksoud El-Fayoumi", "M", "1977-01-14", { mobile: np23.mobile }));
      np23.mobile = null;
      join(house("nile", son.mobile, son.id), np23, "father");
    }
    /* children: the parent named in the guardian text is the customer (not a patient); the child's number becomes the account's */
    function guardianParent(c) {
      var g = c.guardian || {}, ar = String(g.ar || ""), en = String(g.en || "");
      var mother = /\(الأم\)|\(mother\)/.test(ar + en), name, nameEn;
      if (mother) { name = ar.replace(/\s*\(.*\)\s*$/, ""); nameEn = en.replace(/\s*\(.*\)\s*$/, ""); }
      else {
        /* the father = the child's name without the child's first name (a compound first name such as "عبد الله" is dropped whole) */
        var wa = c.ar.split(/\s+/), we = c.en.split(/\s+/);
        name = wa.slice(/^(عبد|أبو|ابو)$/.test(wa[0]) ? 2 : 1).join(" "); nameEn = we.slice(/^(Abd|Abdel|Abdul|Abu)$/i.test(we[0]) ? 2 : 1).join(" ");
      }
      if (!name || name.split(/\s+/).length < 2) { name = ar.replace(/\s*\(.*\)\s*$/, "") || name; nameEn = en.replace(/\s*\(.*\)\s*$/, "") || nameEn; }
      var h = h32(c.id), y = +c.dob.slice(0, 4) - 24 - (h % 11), m = 1 + (h >>> 4) % 12, d = 1 + (h >>> 8) % 28;
      return { ar: name, en: nameEn, sex: mother ? "F" : "M", dob: y + "-" + pad(m, 2) + "-" + pad(d, 2) };
    }
    D.patients.slice().forEach(function (c) {
      if (done[c.id] || !(c.child || (c.guardian && D.ageOf(c).years < 18))) return;
      var m = c.mobile, hh = m && HH[c.org + "|" + m];
      if (!hh) hh = account(c.org, m, guardianParent(c));
      c.mobile = null; take(c);
      join(hh, c, c.sex === "F" ? "daughter" : "son");
    });
    /* everyone else is the customer of his own account (a clash gets a fresh demo number) */
    var spare = 0;
    D.patients.forEach(function (p) {
      if (done[p.id]) return;
      if (!p.mobile || HH[p.org + "|" + p.mobile]) {
        do { p.mobile = "0100900" + pad(++spare, 4); } while (used[p.org + "|" + p.mobile]);
        used[p.org + "|" + p.mobile] = 1;
      }
      house(p.org, p.mobile, p.id); take(p);
    });
    D.linkAccounts();

    /* ---------- booking slot length (minutes per slot) ---------- */
    D.SLOT_CHOICES = [10, 15, 20, 30, 45, 60];
    D.slotSettings = {};
    D.orgs.forEach(function (o) {
      var docs = {}, count = {}, best = 20, bestN = 0;
      D.doctors.filter(function (d) { return d.org === o.id; }).forEach(function (d) {
        var m = D.visitTypesFor(d.id)[0].min; docs[d.id] = m; count[m] = (count[m] || 0) + 1;
        if (count[m] > bestN) { bestN = count[m]; best = m; }
      });
      /* a doctor keeps his own length only when it differs from the clinic's: the others follow the clinic setting */
      Object.keys(docs).forEach(function (id) { if (docs[id] === best) delete docs[id]; });
      D.slotSettings[o.id] = { defaultMin: best, doctors: docs };
    });
    /* minutes per booking slot for a doctor (the store overlays the clinic's saved setting) */
    D.slotMinOf = function (doctorId) {
      var d = D.doctor(doctorId), s = d && D.slotSettings[d.org];
      return (s && (s.doctors[doctorId] || s.defaultMin)) || 20;
    };

    /* ---------- the two weeks ahead: about 40-60 % of every doctor's slots are real appointments ---------- */
    function svcOf(org, sp, kind) { return D.services.filter(function (s) { return s.org === org && s.sp === sp && s.kind === kind; })[0] || null; }
    var OPEN = { booked: 1, confirmed: 1 }, openP = {}, openH = {}, onDay = {};
    function hhOf(pid) { var p = D.patient(pid); return p ? p.household : null; }
    D.appointments.forEach(function (a) {
      if (a.date >= T0 && OPEN[a.status]) { openP[a.patient] = (openP[a.patient] || 0) + 1; var h = hhOf(a.patient); if (h) openH[h] = (openH[h] || 0) + 1; }
      if (a.date > T0) onDay[a.patient + "|" + a.date] = 1;
    });
    var seenBy = {};
    D.appointments.forEach(function (a) { if (a.date < T0) (seenBy[a.doctor] = seenBy[a.doctor] || {})[a.patient] = 1; });
    var GEN = /^[snm]-g\d+$/;
    function fits(p, sp) {
      var y = D.ageOf(p).years;
      if (sp === "peds") return y < 16;
      if (sp === "gyn") return p.sex === "F" && y >= 16 && y <= 55;
      return y >= 12;
    }
    var POOL = {};
    function poolOf(doc, sp) {
      var k = doc + "|" + sp; if (POOL[k]) return POOL[k];
      var org = D.doctor(doc).org, seen = seenBy[doc] || {};
      var list = D.patients.filter(function (p) { return p.org === org && GEN.test(p.id) && fits(p, sp); });
      list.sort(function (a, b) { return (seen[b.id] ? 1 : 0) - (seen[a.id] ? 1 : 0) || (h32(doc + a.id) - h32(doc + b.id)); });
      return (POOL[k] = list);
    }
    function overlaps(list, h, dur) { var e = h + dur / 60; return list.some(function (b) { return b.from < e - 1e-6 && b.from + (b.dur || 15) / 60 > h + 1e-6; }); }
    var gB = 0, VT = { consult: "new", followup: "followup", procedure: "procedure", test: "procedure", session: "procedure" };
    for (var ahead = 1; ahead <= 14; ahead++) {
      var date = D.addDays(T0, ahead);
      D.doctors.map(function (d) { return d.id; }).sort().forEach(function (doc) {
        var lv = D.leaveAt(doc, date); if (lv && !lv.hours) return;
        var slot = D.slotMinOf(doc), dr = D.doctor(doc);
        D.shiftsOn(doc, date).forEach(function (sh) {
          if (sh.id === "sh11") return;           /* Thursday evening overlaps his University shift */
          var busy = D.appointments.filter(function (a) { return a.doctor === doc && a.date === date && a.status !== "cancelled" && a.status !== "noshow"; });
          var starts = [], booked = 0;
          for (var m = Math.round(sh.from * 60); m + slot <= Math.round(sh.to * 60); m += slot) {
            var h = m / 60;
            if (lv && lv.hours && h >= lv.hours.from && h < lv.hours.to) continue;
            if (overlaps(busy, h, slot)) booked++; else starts.push(h);
          }
          var total = booked + starts.length; if (!total) return;
          var want = Math.round(total * (0.40 + (h32(doc + date + sh.id) % 21) / 100)) - booked;
          starts.sort(function (a, b) { return h32(doc + date + a) - h32(doc + date + b); });
          var pool = poolOf(doc, sh.sp), tries = 0;
          for (var i = 0; i < starts.length && want > 0; i++) {
            var st = starts[i], pick = null;
            for (var j = 0; j < pool.length && !pick; j++) {
              var p = pool[(h32(doc + date + st) + j) % pool.length];
              if ((openP[p.id] || 0) >= 2 || (openH[p.household] || 0) >= 6 || onDay[p.id + "|" + date]) continue;
              pick = p;
            }
            if (!pick) break;
            var follow = (seenBy[doc] || {})[pick.id] && sh.sp !== "laser" && h32(pick.id + date) % 10 < 4;
            var svc = sh.sp === "laser" ? svcOf(dr.org, "laser", "session") : (follow && svcOf(dr.org, sh.sp, "followup")) || svcOf(dr.org, sh.sp, "consult");
            if (!svc) break;
            if (st + svc.minutes / 60 > sh.to + 1e-6 || overlaps(busy, st, svc.minutes)) { if (++tries > 40) break; continue; }
            var hk = h32(doc + date + st + "s");
            var a = A("g-b" + (++gB), dr.org, sh.branch, null, doc, pick.id, date, st, svc.id,
              hk % 100 < (ahead <= 2 ? 50 : 30) ? "confirmed" : "booked", ["phone", "phone", "whatsapp", "whatsapp", "online"][hk % 5]);
            a.visitType = VT[svc.kind] || "new"; a.session = sh.session; a.priority = "normal"; a.note = null; a.deposit = null;
            a.late = 0; a.skipped = 0; a.transferredFrom = null;
            D.appointments.push(a); busy.push(a);
            openP[pick.id] = (openP[pick.id] || 0) + 1; openH[pick.household] = (openH[pick.household] || 0) + 1; onDay[pick.id + "|" + date] = 1;
            want--;
          }
        });
      });
    }
    for (var k in idx) delete idx[k];
  })();

  var root = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this);

  /* ---------------- small key/value storage for screen hand-offs ----------------
     D.kv.get / D.kv.set: TamargiStore.kv when the store is loaded (localStorage, shared by every tab, with a
     read-through from the older per-tab sessionStorage copy); otherwise this tab's sessionStorage. */
  function kvLocal() { try { return root.sessionStorage || null; } catch (e) { return null; } }
  D.kv = {
    get: function (key) {
      var S = root.TamargiStore; if (S && S.kv) return S.kv.get(key);
      try { var s = kvLocal(), v = s && s.getItem(key); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
    },
    set: function (key, val) {
      var S = root.TamargiStore; if (S && S.kv) return S.kv.set(key, val);
      try { var s = kvLocal(); if (!s) return false; s.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
    }
  };

  /* ---------------- cash handed to doctors from the drawer (cash-close), shared by every tab ----------------
     "tamargi.handovers": [{id: "ho-new-…", org, branch, doctor, date, amount, method, by, no, period:{from,to}}], validated on read. */
  D.HANDOVER_KEY = "tamargi.handovers";
  var ISO_D = /^\d{4}-\d{2}-\d{2}$/;
  function validHo(p) {
    return !!p && typeof p === "object" && /^ho-new-\d{1,16}$/.test(p.id) && !!D.org(p.org) && !!D.branch(p.branch) && !!D.doctor(p.doctor) && ISO_D.test(p.date || "") &&
      typeof p.amount === "number" && p.amount > 0 && p.amount < 1e6 && typeof p.no === "string" && p.no.length < 40 && !!p.period && ISO_D.test(p.period.from || "") && ISO_D.test(p.period.to || "");
  }
  D.sessionPayouts = function () { var a = D.kv.get(D.HANDOVER_KEY); return a instanceof Array ? a.filter(validHo) : []; };
  D.addPayout = function (p) {
    if (!validHo(p)) return null;
    var list = D.sessionPayouts().filter(function (x) { return x.id !== p.id; }); list.push(p); D.kv.set(D.HANDOVER_KEY, list.slice(-50)); return p;
  };
  /* every handover: the seeded ones plus those made in this browser */
  D.allPayouts = function () { var seen = {}; D.doctorPayouts.forEach(function (x) { seen[x.id] = 1; }); return D.doctorPayouts.concat(D.sessionPayouts().filter(function (x) { return !seen[x.id]; })); };
  /* a closed cash drawer (per branch and day): who closed it, when, the count, the difference and its note */
  D.CASHCLOSE_KEY = "tamargi.cashClose";
  D.cashCloses = function () {
    var o = D.kv.get(D.CASHCLOSE_KEY), out = {};
    if (o && typeof o === "object" && !(o instanceof Array)) Object.keys(o).forEach(function (k) {
      var r = o[k]; if (!/^[\w-]+\|\d{4}-\d{2}-\d{2}$/.test(k) || !r || typeof r !== "object") return;
      if (typeof r.at !== "number" || typeof r.diff !== "number" || typeof r.counted !== "number" || typeof r.expected !== "number") return;
      out[k] = { by: typeof r.by === "string" && D.member(r.by) ? r.by : null, at: r.at, counted: r.counted, expected: r.expected, diff: r.diff, note: typeof r.note === "string" ? r.note.slice(0, 300) : "" };
    });
    return out;
  };
  D.cashCloseOf = function (branch, iso) { return D.cashCloses()[branch + "|" + (iso || D.today)] || null; };
  D.saveCashClose = function (branch, iso, rec) { var o = D.cashCloses(); if (rec) o[branch + "|" + iso] = rec; else delete o[branch + "|" + iso]; D.kv.set(D.CASHCLOSE_KEY, o); };

  /* ---------------- patient details edited on the patient file ----------------
     {patientId: {ar, en, phone, dob, area, mobile}}, checked on read and applied to the patient. TamargiStore keeps them
     (localStorage "tamargi.demo".patientEdits, imported once from the older sessionStorage "tamargi.patientEdits"). */
  D.PATIENT_EDIT_KEY = "tamargi.patientEdits";
  function cleanPatientEdit(e) {
    var o = {}; if (!e || typeof e !== "object") return o;
    /* names and area are plain text: markup characters are refused */
    function plain(s, max) { return typeof s === "string" && s.trim().length >= 2 && s.length <= max && !/[<>&"'`]/.test(s); }
    if (plain(e.ar, 120)) o.ar = e.ar.trim();
    if (plain(e.en, 120)) o.en = e.en.trim();
    if (typeof e.phone === "string" && /^[0-9 +]{8,20}$/.test(e.phone)) o.phone = e.phone.trim();
    if (typeof e.dob === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.dob) && e.dob <= D.today) o.dob = e.dob;
    if (plain(e.area, 80)) o.area = { ar: e.area.trim(), en: e.area.trim() };
    if (e.mobile === null || (typeof e.mobile === "string" && D.mobileOf(e.mobile))) o.mobile = e.mobile === null ? null : D.mobileOf(e.mobile);
    return o;
  }
  D.cleanPatientEdit = cleanPatientEdit;
  function patientEdits() { try { var a = JSON.parse(root.sessionStorage.getItem(D.PATIENT_EDIT_KEY) || "{}"); return a && typeof a === "object" ? a : {}; } catch (e) { return {}; } }
  function applyPatientEdit(p, e) {
    var c = cleanPatientEdit(e); for (var k in c) p[k] = c[k];
    if (c.dob) p.age = yearsOn(c.dob, D.today);
    if ("mobile" in c || c.phone) { var hh = D.household(p.household); if (c.phone && !("mobile" in c) && D.mobileOf(c.phone)) p.mobile = D.mobileOf(c.phone); if (hh || p.mobile) p.phone = D.formatMobile(p.mobile || (hh && hh.mobile)); }
    return c;
  }
  D.applyPatientEdit = applyPatientEdit;
  /* -> the patient, or null when the id is unknown; fields that fail the checks are ignored */
  D.savePatientEdit = function (id, fields) {
    var S = root.TamargiStore; if (S && S.editPatient) return S.editPatient(id, fields);
    var p = D.patient(id); if (!p) return null;
    var all = patientEdits(), c = cleanPatientEdit(fields), cur = all[id] && typeof all[id] === "object" ? all[id] : {};
    for (var k in c) cur[k] = k === "area" ? c.area.ar : c[k];
    all[id] = cur;
    try { root.sessionStorage.setItem(D.PATIENT_EDIT_KEY, JSON.stringify(all)); } catch (e) { /* private mode: this page only */ }
    applyPatientEdit(p, cur); return p;
  };
  (function () { var all = patientEdits(); Object.keys(all).forEach(function (id) { var p = D.patient(id); if (p) applyPatientEdit(p, all[id]); }); })();

  /* ---------------- invoices collected at the cashier ----------------
     Kept under "tamargi.collected" (D.kv: localStorage via TamargiStore, so every tab sees them), validated, and added
     to D.invoices so the receipt, the invoice screen and the queue all show the same invoice. Never trusted beyond this shape. */
  D.SESSION_INV_KEY = "tamargi.collected";
  function validSessionInv(i) {
    if (!i || typeof i !== "object" || !/^ses-[\w-]{1,40}$/.test(i.id) || typeof i.no !== "string" || i.no.length > 40) return false;
    if (!D.org(i.org) || !D.branch(i.branch) || !D.patient(i.patient) || !D.doctor(i.doctor)) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(i.date) || typeof i.time !== "number" || !D.payMethods[i.method] || !D.invoiceStatus[i.status]) return false;
    if (typeof i.total !== "number" || typeof i.paid !== "number" || !(i.lines instanceof Array) || i.lines.length > 30) return false;
    return i.lines.every(function (l) { return l && typeof l.ar === "string" && typeof l.en === "string" && typeof l.qty === "number" && typeof l.price === "number" && typeof l.discount === "number"; });
  }
  D.sessionInvoices = function () {
    var a = D.kv.get(D.SESSION_INV_KEY);
    return a instanceof Array ? a.filter(validSessionInv) : [];
  };
  D.addSessionInvoice = function (inv) {
    if (!validSessionInv(inv)) return null;
    var list = D.sessionInvoices().filter(function (x) { return x.id !== inv.id; }); list.push(inv);
    D.kv.set(D.SESSION_INV_KEY, list.slice(-20));
    var old = by("invoices", inv.id); if (old) D.invoices.splice(D.invoices.indexOf(old), 1);
    D.invoices.push(inv); for (var k in idx) delete idx[k];
    return inv;
  };
  /* add the collected invoices to D.invoices (again after TamargiStore adds this browser's patients) */
  D.syncSessionInvoices = function () {
    for (var i = D.invoices.length - 1; i >= 0; i--) if (/^ses-/.test(D.invoices[i].id)) D.invoices.splice(i, 1);
    for (var k0 in idx) delete idx[k0];
    D.sessionInvoices().forEach(function (x) { if (!by("invoices", x.id)) D.invoices.push(x); });
    for (var k in idx) delete idx[k];
  };
  D.syncSessionInvoices();
  /* what an appointment has already been billed and paid (every invoice of that visit, collected in any tab):
     {invoices, paid, services:{serviceId: true}, consult: true when the visit's main line is on a paid invoice} */
  D.billedFor = function (apptId, mainService) {
    var out = { invoices: [], paid: 0, services: {}, consult: false };
    if (!apptId) return out;
    D.invoices.forEach(function (i) {
      if (i.appointment !== apptId || i.status === "void" || i.status === "credit") return;
      if (!(i.paid > 0 || i.followup || i.package || i.status === "paid")) return;
      out.invoices.push(i); out.paid += i.paid || 0;
      (i.lines || []).forEach(function (l) { if (l && l.service) out.services[l.service] = true; });
    });
    out.consult = out.invoices.length > 0 && (!mainService || !!out.services[mainService] || out.invoices.some(function (i) { return !(i.lines || []).some(function (l) { return l && l.service; }); }));
    return out;
  };

  /* a person's first name: compound names stay whole ("عبد الله", "عبد الرحمن", "أبو بكر", "Abdel Rahman", "Abu Bakr") */
  D.nameParts = function (s) {
    var w = String(s == null ? "" : s).trim().split(/\s+/).filter(Boolean), out = [];
    for (var i = 0; i < w.length; i++) {
      if (i + 1 < w.length && /^(عبد|عبد|أبو|ابو|أبي|Abd|Abdel|Abdul|Abd-el|Abu|Abou)$/i.test(w[i])) { out.push(w[i] + " " + w[i + 1]); i++; }
      else out.push(w[i]);
    }
    return out;
  };
  D.firstName = function (s) { return D.nameParts(s)[0] || ""; };
  root.TamargiData = D;
  if (typeof module !== "undefined" && module.exports) module.exports = D;
})();
