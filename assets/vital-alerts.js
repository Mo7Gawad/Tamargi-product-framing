/* =====================================================================
   Tamargi prototype — vital-alerts.js  (globalThis.TamargiVitalAlerts)
   Critical (red) thresholds for the nurse station. A value here means "tell the doctor now",
   not "out of the normal range" (that is the normal flag next to each box).
   Pure, no DOM. ES5, UMD-style: window.TamargiVitalAlerts / module.exports.
   Contract
   - check(values, ctx) -> [{ key, level: "critical", ar, en, act: {ar, en}, source: {short, url} }]
       values: { bp: [sys, dia], pulse, spo2, temp, rr, glucose, urineProt, gcs }
       ctx:    { ageMonths, pregnant (bool), gaWeeks, copd (bool) }
   - THRESHOLDS: the numbers below, exported for the tests and the help text.
   Sources
   - Adults (16 y and over): RCP NEWS2 2017, single-parameter score of 3 (RR <= 8 or >= 25, SpO2 <= 91 % [scale 1]
     or <= 83 % [scale 2, target 88-92 % e.g. COPD], SBP <= 90, pulse <= 40 or >= 131, temperature <= 35.0) and
     temperature >= 39.1 (the top NEWS2 band); BTS 2017 oxygen guideline (target 94-98 %, 88-92 % with CO2 retention).
   - Severe hypertension: 2023 ESH guidelines, grade 3 = SBP >= 180 and/or DBP >= 110.
   - Pregnancy: ACOG Practice Bulletin 222 (2020): severe range >= 160 / >= 110; >= 140/90 with proteinuria = suspected pre-eclampsia.
   - Glucose: ADA Standards of Care, Section 6: level 1 hypoglycaemia < 70 mg/dL, level 2 < 54 mg/dL;
     >= 300 mg/dL: check ketones and symptoms (ADA/EASD/JBDS/AACE/DTS consensus on hyperglycaemic crises, Diabetes Care 2024).
   - Children (under 16): NICE NG51 Sepsis (2016, updated 2024) high-risk criteria by age (heart rate, respiratory rate,
     SpO2 < 90 % in air, temperature < 36 °C, 38 °C or more under 3 months, heart rate 60 or less at any age).
   - Consciousness: GCS 8 or less = severe (Teasdale & Jennett 1974; the 3-15 scale).
   ===================================================================== */
(function (root) {
  "use strict";

  var SRC = {
    news2: { short: "RCP NEWS2 (2017)", url: "https://www.rcp.ac.uk/improving-care/resources/national-early-warning-score-news-2/" },
    bts: { short: "BTS guideline for oxygen use in adults (2017)", url: "https://www.brit-thoracic.org.uk/quality-improvement/guidelines/emergency-oxygen/" },
    esh: { short: "2023 ESH Guidelines (grade 3 hypertension)", url: "https://journals.lww.com/jhypertension/fulltext/2023/12000/2023_esh_guidelines_for_the_management_of_arterial.2.aspx" },
    acog: { short: "ACOG Practice Bulletin 222 (2020)", url: "https://pubmed.ncbi.nlm.nih.gov/32443079/" },
    adaHypo: { short: "ADA Standards of Care, Section 6 (hypoglycaemia levels)", url: "https://diabetesjournals.org/care/issue/48/Supplement_1" },
    adaCrisis: { short: "Hyperglycaemic crises consensus, Diabetes Care 2024", url: "https://doi.org/10.2337/dci24-0032" },
    ng51: { short: "NICE NG51 Sepsis (high-risk criteria by age)", url: "https://www.nice.org.uk/guidance/ng51" },
    gcs: { short: "Glasgow Coma Scale (Teasdale & Jennett 1974)", url: "https://www.glasgowcomascale.org/" }
  };

  /* NICE NG51 high-risk thresholds for children: [maxAgeMonthsExclusive, rr >=, hr >=] */
  var CHILD = [
    [12, 60, 160],    /* under 1 year */
    [36, 50, 150],    /* 1-2 years */
    [60, 40, 140],    /* 3-4 years */
    [72, 29, 130],    /* 5 years */
    [96, 27, 120],    /* 6-7 years */
    [144, 25, 115],   /* 8-11 years */
    [192, 25, 130]    /* 12-15 years: adult values */
  ];
  var THRESHOLDS = {
    adult: { sbpHigh: 180, dbpHigh: 110, sbpLow: 90, pulseHigh: 131, pulseLow: 40, spo2Low: 91, spo2LowScale2: 83, tempHigh: 39.1, tempLow: 35.0, rrHigh: 25, rrLow: 8 },
    pregnancy: { sbpSevere: 160, dbpSevere: 110, sbp: 140, dbp: 90 },
    glucose: { level1: 70, level2: 54, high: 300 },
    child: CHILD, childSpo2Low: 90, childTempLow: 36, infantFever: 38, childHrLow: 60,
    gcsSevere: 8
  };

  function num(v) { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; var n = +v; return isFinite(n) ? n : null; }
  var AD = "٠١٢٣٤٥٦٧٨٩";
  function ar(n) { return String(n).replace(/\./g, "٫").replace(/\d/g, function (d) { return AD[+d]; }); }
  function A(key, arT, enT, actAr, actEn, src) { return { key: key, level: "critical", ar: arT, en: enT, act: { ar: actAr, en: actEn }, source: src }; }
  var TELL = ["بلّغ الدكتور دلوقتي وخلّي المريض يدخل الأول", "Tell the doctor now and send the patient in first"];
  var RECHECK = ["اقيس تاني بعد ٥ دقايق وهو مرتاح، وبلّغ الدكتور", "Re-measure after 5 minutes at rest, and tell the doctor"];
  function childRow(m) { for (var i = 0; i < CHILD.length; i++) if (m < CHILD[i][0]) return CHILD[i]; return null; }
  function proteinuria(v) { return v === "+" || v === "++" || v === "+++" || v === "++++"; }

  function check(values, ctx) {
    values = values || {}; ctx = ctx || {};
    var out = [], age = num(ctx.ageMonths), child = age != null && age < 192, T = THRESHOLDS;
    var bp = values.bp instanceof Array ? values.bp : null, s = bp ? num(bp[0]) : null, d = bp ? num(bp[1]) : null;
    var pulse = num(values.pulse), spo2 = num(values.spo2), temp = num(values.temp), rr = num(values.rr), glu = num(values.glucose), gcs = num(values.gcs);

    /* blood pressure */
    if (s != null && d != null && s > d) {
      if (ctx.pregnant) {
        if (s >= T.pregnancy.sbpSevere || d >= T.pregnancy.dbpSevere)
          out.push(A("bp", "ضغط " + ar(s) + "/" + ar(d) + " في الحمل: في المدى الخطير (١٦٠/١١٠ أو أكتر)", "BP " + s + "/" + d + " in pregnancy: severe range (160/110 or more)",
            "بلّغي الدكتورة دلوقتي، وخلّيها تقيس تاني خلال ١٥ دقيقة", "Tell the doctor now; re-check within 15 minutes", SRC.acog));
        else if ((s >= T.pregnancy.sbp || d >= T.pregnancy.dbp) && proteinuria(values.urineProt))
          out.push(A("bp", "ضغط " + ar(s) + "/" + ar(d) + " مع زلال في البول: احتمال تسمم حمل", "BP " + s + "/" + d + " with urine protein: possible pre-eclampsia",
            TELL[0], TELL[1], SRC.acog));
      } else if (!child || age >= 192) {
        if (s >= T.adult.sbpHigh || d >= T.adult.dbpHigh)
          out.push(A("bp", "ضغط " + ar(s) + "/" + ar(d) + ": عالي جدًا (١٨٠/١١٠ أو أكتر)", "BP " + s + "/" + d + ": very high (180/110 or more)",
            RECHECK[0] + "، واسأله عن صداع شديد أو ألم صدر أو زغللة", RECHECK[1] + "; ask about severe headache, chest pain or blurred vision", SRC.esh));
      }
      if ((!child || age >= 192) && s <= T.adult.sbpLow)
        out.push(A("bp", "ضغط واطي " + ar(s) + "/" + ar(d) + " (٩٠ أو أقل)", "Low BP " + s + "/" + d + " (90 or less)", "خلّيه ينام على ضهره ورجليه لفوق، وبلّغ الدكتور دلوقتي", "Lay the patient flat, legs raised, and tell the doctor now", SRC.news2));
    }

    if (child) {
      var row = childRow(age);
      if (row && rr != null && rr >= row[1]) out.push(A("rr", "تنفس سريع جدًا لسنه: " + ar(rr) + " في الدقيقة (" + ar(row[1]) + " أو أكتر)", "Very fast breathing for age: " + rr + "/min (" + row[1] + " or more)", TELL[0], TELL[1], SRC.ng51));
      if (row && pulse != null && pulse >= row[2]) out.push(A("pulse", "نبض سريع جدًا لسنه: " + ar(pulse) + " (" + ar(row[2]) + " أو أكتر)", "Very fast pulse for age: " + pulse + " (" + row[2] + " or more)", TELL[0], TELL[1], SRC.ng51));
      if (pulse != null && pulse <= T.childHrLow) out.push(A("pulse", "نبض بطيء جدًا: " + ar(pulse) + " (٦٠ أو أقل)", "Very slow pulse: " + pulse + " (60 or less)", TELL[0], TELL[1], SRC.ng51));
      if (spo2 != null && spo2 < T.childSpo2Low) out.push(A("spo2", "الأكسجين " + ar(spo2) + "٪ (أقل من ٩٠٪)", "Oxygen " + spo2 + "% (under 90%)", TELL[0], TELL[1], SRC.ng51));
      if (temp != null && temp < T.childTempLow) out.push(A("temp", "حرارة واطية " + ar(temp) + "° (أقل من ٣٦)", "Low temperature " + temp + "° (under 36)", "دفّي الطفل وبلّغ الدكتور دلوقتي", "Keep the child warm and tell the doctor now", SRC.ng51));
      if (temp != null && age < 3 && temp >= T.infantFever) out.push(A("temp", "سخونية " + ar(temp) + "° في رضيع أقل من ٣ شهور", "Fever " + temp + "° in a baby under 3 months", TELL[0], TELL[1], SRC.ng51));
    } else {
      if (rr != null && (rr >= T.adult.rrHigh || rr <= T.adult.rrLow)) out.push(A("rr", "التنفس " + ar(rr) + " في الدقيقة (" + (rr <= T.adult.rrLow ? "٨ أو أقل" : "٢٥ أو أكتر") + ")", "Respiratory rate " + rr + "/min (" + (rr <= T.adult.rrLow ? "8 or less" : "25 or more") + ")", TELL[0], TELL[1], SRC.news2));
      if (pulse != null && (pulse >= T.adult.pulseHigh || pulse <= T.adult.pulseLow)) out.push(A("pulse", "النبض " + ar(pulse) + " (" + (pulse <= T.adult.pulseLow ? "٤٠ أو أقل" : "١٣١ أو أكتر") + ")", "Pulse " + pulse + " (" + (pulse <= T.adult.pulseLow ? "40 or less" : "131 or more") + ")", "عدّ النبض دقيقة كاملة، وبلّغ الدكتور دلوقتي", "Count a full minute and tell the doctor now", SRC.news2));
      var lim = ctx.copd ? T.adult.spo2LowScale2 : T.adult.spo2Low;
      if (spo2 != null && spo2 <= lim) out.push(A("spo2", "الأكسجين " + ar(spo2) + "٪ (" + ar(lim) + "٪ أو أقل)", "Oxygen " + spo2 + "% (" + lim + "% or less)", "قعّده مسنود وبلّغ الدكتور دلوقتي", "Sit the patient up and tell the doctor now", ctx.copd ? SRC.bts : SRC.news2));
      if (temp != null && (temp >= T.adult.tempHigh || temp <= T.adult.tempLow)) out.push(A("temp", "الحرارة " + ar(temp) + "° (" + (temp <= T.adult.tempLow ? "٣٥ أو أقل" : "٣٩٫١ أو أكتر") + ")", "Temperature " + temp + "° (" + (temp <= T.adult.tempLow ? "35 or less" : "39.1 or more") + ")", TELL[0], TELL[1], SRC.news2));
    }

    /* glucose (any age) */
    if (glu != null) {
      if (glu < T.glucose.level2) out.push(A("glucose", "هبوط سكر شديد: " + ar(glu) + " (أقل من ٥٤)", "Severe low glucose: " + glu + " (under 54)", "لو واعي: ١٥ جرام سكر بالفم (نص كوباية عصير) دلوقتي، وبلّغ الدكتور", "If awake: 15 g sugar by mouth now (half a glass of juice), and tell the doctor", SRC.adaHypo));
      else if (glu < T.glucose.level1) out.push(A("glucose", "هبوط سكر: " + ar(glu) + " (أقل من ٧٠)", "Low glucose: " + glu + " (under 70)", "١٥ جرام سكر بالفم وقيس تاني بعد ١٥ دقيقة، وبلّغ الدكتور", "15 g sugar by mouth, re-check in 15 minutes, tell the doctor", SRC.adaHypo));
      else if (glu >= T.glucose.high) out.push(A("glucose", "سكر عالي جدًا: " + ar(glu) + " (٣٠٠ أو أكتر)", "Very high glucose: " + glu + " (300 or more)", "اسأله عن ترجيع أو ألم بطن أو نهجان، واعمل تحليل كيتون لو متاح، وبلّغ الدكتور", "Ask about vomiting, abdominal pain or fast breathing, test ketones if available, tell the doctor", SRC.adaCrisis));
    }
    if (gcs != null && gcs <= T.gcsSevere) out.push(A("gcs", "مستوى الوعي " + ar(gcs) + " من ١٥ (٨ أو أقل)", "Consciousness GCS " + gcs + "/15 (8 or less)", "ده طوارئ: نيّمه على جنبه، وبلّغ الدكتور فورًا", "Emergency: recovery position, tell the doctor immediately", SRC.gcs));
    return out;
  }

  var API = { check: check, THRESHOLDS: THRESHOLDS, SOURCES: SRC };
  root.TamargiVitalAlerts = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
