/* Tamargi prototype — children's doses by weight for the sample syrups and drops (window.TamargiDosing).
   mg/kg -> mg -> ml (syrups rounded to 0.5 ml, drops to 0.1 ml, never above the single-dose cap)
   -> household spoons (5 ml teaspoon), with per-dose and per-day caps and an age / weight floor.
   Ranges: BNF for Children and the WHO Model Formulary for Children. A decision aid: the doctor
   checks and edits every dose. Pure logic, no DOM (browser: window.TamargiDosing; node tests). */
(function (root) {
  "use strict";

  var AID = { ar: "أداة مساعدة للقرار، والقرار للدكتور", en: "Decision aid, the doctor decides" };
  var WHO = { label: "WHO Model Formulary for Children 2010", url: "https://www.who.int/publications/i/item/9789241599320" };
  function bnfc(slug, name) { return { label: "BNF for Children — " + name, url: "https://bnfc.nice.org.uk/drugs/" + slug + "/" }; }
  var F = {
    q6: { ar: "كل ٦ ساعات", en: "every 6 hours", n: 4 },
    q8: { ar: "كل ٨ ساعات", en: "every 8 hours", n: 3 },
    q12: { ar: "كل ١٢ ساعة", en: "every 12 hours", n: 2 },
    od: { ar: "مرة يوميًا", en: "once daily", n: 1 },
    tds: { ar: "٣ مرات يوميًا", en: "3 times daily", n: 3 }
  };
  /* key: {ing, ar, en, mg, ml (concentration), kind syrup|drops, mgPerKg (per dose), every, maxDose mg, maxDayPerKg, maxDay mg,
           minMonths (blocked below), warnUnderMonths (allowed with a warning below), minKg (blocked below), days?, fixed?, note, sources} */
  var R = {
    "paracetamol-120": { ing: "paracetamol", ar: "باراسيتامول ١٢٠ مجم/٥ مل", en: "Paracetamol 120 mg/5 ml", mg: 120, ml: 5, kind: "syrup", mgPerKg: 15, every: "q6", maxDose: 1000, maxDayPerKg: 60, maxDay: 4000, minMonths: 1, warnUnderMonths: 3, sources: [bnfc("paracetamol", "paracetamol"), WHO] },
    "paracetamol-250": { ing: "paracetamol", ar: "باراسيتامول ٢٥٠ مجم/٥ مل", en: "Paracetamol 250 mg/5 ml", mg: 250, ml: 5, kind: "syrup", mgPerKg: 15, every: "q6", maxDose: 1000, maxDayPerKg: 60, maxDay: 4000, minMonths: 1, warnUnderMonths: 3, sources: [bnfc("paracetamol", "paracetamol"), WHO] },
    "paracetamol-drops": { ing: "paracetamol", ar: "باراسيتامول نقط ١٠٠ مجم/مل", en: "Paracetamol drops 100 mg/ml", mg: 100, ml: 1, kind: "drops", mgPerKg: 15, every: "q6", maxDose: 1000, maxDayPerKg: 60, maxDay: 4000, minMonths: 1, warnUnderMonths: 3, sources: [bnfc("paracetamol", "paracetamol"), WHO] },
    "ibuprofen-100": { ing: "ibuprofen", ar: "إيبوبروفين ١٠٠ مجم/٥ مل", en: "Ibuprofen 100 mg/5 ml", mg: 100, ml: 5, kind: "syrup", mgPerKg: 10, every: "q8", maxDose: 400, maxDayPerKg: 30, maxDay: 1200, minMonths: 3, minKg: 5, sources: [bnfc("ibuprofen", "ibuprofen"), WHO],
      note: { ar: "بعد الأكل. بلاش لو في جفاف أو ترجيع كتير.", en: "After food. Avoid in dehydration or repeated vomiting." } },
    "amoxicillin-250": { ing: "amoxicillin", ar: "أموكسيسيلين ٢٥٠ مجم/٥ مل", en: "Amoxicillin 250 mg/5 ml", mg: 250, ml: 5, kind: "syrup", mgPerKg: 15, every: "q8", maxDose: 500, maxDayPerKg: 45, maxDay: 1500, minMonths: 1, days: 5, sources: [WHO, bnfc("amoxicillin", "amoxicillin")] },
    "amoxiclav-457": { ing: "amoxicillin", ar: "أموكسيسيلين + كلافيولانيك ٤٥٧ مجم/٥ مل (٤٠٠ أموكسيسيلين)", en: "Co-amoxiclav 457 mg/5 ml (400 mg amoxicillin)", mg: 400, ml: 5, kind: "syrup", mgPerKg: 22.5, every: "q12", maxDose: 875, maxDayPerKg: 45, maxDay: 1750, minMonths: 3, days: 7, sources: [bnfc("co-amoxiclav", "co-amoxiclav"), WHO],
      note: { ar: "الجرعة محسوبة على الأموكسيسيلين (٤٠٠ مجم في كل ٥ مل).", en: "Dose counted as amoxicillin (400 mg in each 5 ml)." } },
    "azithromycin-200": { ing: "azithromycin", ar: "أزيثرومايسين ٢٠٠ مجم/٥ مل", en: "Azithromycin 200 mg/5 ml", mg: 200, ml: 5, kind: "syrup", mgPerKg: 10, every: "od", maxDose: 500, maxDayPerKg: 10, maxDay: 500, minMonths: 6, days: 3, sources: [bnfc("azithromycin", "azithromycin"), WHO] },
    "cefixime-100": { ing: "cefixime", ar: "سيفيكسيم ١٠٠ مجم/٥ مل", en: "Cefixime 100 mg/5 ml", mg: 100, ml: 5, kind: "syrup", mgPerKg: 8, every: "od", maxDose: 400, maxDayPerKg: 8, maxDay: 400, minMonths: 6, days: 7, sources: [bnfc("cefixime", "cefixime")] },
    "nifuroxazide-220": { ing: "nifuroxazide", ar: "نيفوروكسازيد ٢٢٠ مجم/٥ مل", en: "Nifuroxazide 220 mg/5 ml", mg: 220, ml: 5, kind: "syrup", fixed: { ml: 5, minMonths: 24 }, every: "tds", maxDose: 220, maxDay: 660, minMonths: 24, days: 3,
      /* the dose comes from the Egyptian product leaflet; the WHO guideline backs only the "ORS and zinc first" note */
      sources: [{ label: "Antinal 220 mg/5 ml suspension — product leaflet (Amoun), registered with the Egyptian Drug Authority", url: "https://www.edaegypt.gov.eg/" },
        { label: "WHO 2005 — the treatment of diarrhoea (ORS and zinc first; the note only)", url: "https://www.who.int/publications/i/item/9241593180" }],
      note: { ar: "جرعة ثابتة بالسن مش بالوزن. محلول الجفاف والزنك هما الأساس في الإسهال.", en: "Fixed dose by age, not weight. ORS and zinc come first in diarrhoea." } }
  };

  var AD = "٠١٢٣٤٥٦٧٨٩";
  /* 7.5 -> "٧٫٥" (ar) / "7.5" (en) */
  function num(n, lang) {
    var s = String(Math.round(n * 100) / 100);
    return lang === "en" ? s : s.replace(/\./, "٫").replace(/\d/g, function (d) { return AD[d]; });
  }
  function round(ml, kind) { var step = kind === "drops" ? 0.1 : 0.5; return Math.round(Math.round(ml / step) * step * 100) / 100; }
  function floorStep(ml, kind) { var step = kind === "drops" ? 0.1 : 0.5; return Math.round(Math.floor(ml / step + 1e-9) * step * 100) / 100; }
  /* household 5 ml teaspoons; null when the volume is not a quarter-spoon step (use the oral syringe) */
  function spoons(ml) {
    var q = ml / 1.25;
    if (Math.abs(q - Math.round(q)) > 1e-9 || ml <= 0 || ml > 20) return null;
    var t = { 1.25: ["ربع معلقة صغيرة", "¼ teaspoon"], 2.5: ["نص معلقة صغيرة", "½ teaspoon"], 3.75: ["تلات أرباع معلقة صغيرة", "¾ teaspoon"], 5: ["معلقة صغيرة", "1 teaspoon"],
      6.25: ["معلقة وربع صغيرة", "1¼ teaspoons"], 7.5: ["معلقة ونص صغيرة", "1½ teaspoons"], 8.75: ["معلقة وتلات أرباع صغيرة", "1¾ teaspoons"], 10: ["معلقتين صغيرين", "2 teaspoons"],
      12.5: ["معلقتين ونص صغيرين", "2½ teaspoons"], 15: ["٣ معالق صغيرة (معلقة كبيرة)", "3 teaspoons (1 tablespoon)"], 17.5: ["٣ معالق ونص صغيرة", "3½ teaspoons"], 20: ["٤ معالق صغيرة", "4 teaspoons"] }[ml];
    return t ? { ar: t[0], en: t[1] } : null;
  }

  /* calc(key, {weightKg, ageMonths}) */
  function calc(key, o) {
    o = o || {};
    var r = R[key];
    if (!r) return { ok: false, error: "unknown" };
    var w = +o.weightKg, age = o.ageMonths == null ? null : +o.ageMonths, fq = F[r.every], warnings = [];
    var res = { ok: true, key: key, rule: r, freq: { ar: fq.ar, en: fq.en }, perDay: fq.n, source: r.sources, aid: AID, note: r.note || null, warnings: warnings, blocked: null };
    if (age != null && age < r.minMonths) {
      res.ok = false;
      var yrs = r.minMonths >= 24;
      res.blocked = { ar: "مش مناسب تحت سن " + (yrs ? num(r.minMonths / 12, "ar") + " سنين" : num(r.minMonths, "ar") + " شهور") + ". الدكتور يقرر.", en: "Not for children under " + (yrs ? r.minMonths / 12 + " years" : r.minMonths + " months") + ". The doctor decides." };
      return res;
    }
    if (r.minKg && w && w < r.minKg) { res.ok = false; res.blocked = { ar: "الوزن لازم يكون " + num(r.minKg, "ar") + " كجم أو أكتر.", en: "Weight must be " + r.minKg + " kg or more." }; return res; }
    /* paracetamol under 3 months (BNFc doses it from 1 month): a warning, not a block */
    if (r.warnUnderMonths && age != null && age < r.warnUnderMonths) warnings.push({ ar: "تحت ٣ شهور: السخونة محتاجة كشف الدكتور الأول. ١٠–١٥ مجم/كجم للجرعة، بحد أقصى ٦٠ مجم/كجم في اليوم.", en: "Under 3 months: a fever needs the doctor's assessment first. 10–15 mg/kg per dose, max 60 mg/kg a day." });
    var mlExact, mg;
    if (r.fixed) { mlExact = r.fixed.ml; mg = mlExact * r.mg / r.ml; }
    else {
      if (!(w > 0) || w > 150) { res.ok = false; res.error = "weight"; res.blocked = { ar: "اكتب الوزن بالكيلو.", en: "Enter the weight in kg." }; return res; }
      mg = r.mgPerKg * w;
      mlExact = mg * r.ml / r.mg;
    }
    res.mgExact = Math.round(mg * 10) / 10;
    var capDose = r.maxDose, capDay = Math.min(r.maxDay, r.maxDayPerKg && w ? r.maxDayPerKg * w : r.maxDay);
    /* caps are checked on the exact dose, then again on the rounded dose (see below) */
    var ml = round(mlExact, r.kind), capped = null;
    if (mg > capDose + 1e-9) { ml = floorStep(capDose * r.ml / r.mg, r.kind); capped = "dose"; }
    if (mg * fq.n > capDay + 1e-9) { var mlDay = floorStep(capDay / fq.n * r.ml / r.mg, r.kind); if (mlDay < ml) { ml = mlDay; capped = "day"; } }
    if (ml <= 0) { ml = r.kind === "drops" ? 0.1 : 0.5; }
    /* rounding up to a measurable step must not push the dose over a cap: then round down instead */
    var roundedDown = false;
    if (!capped && (ml * r.mg / r.ml > capDose + 1e-9 || ml * r.mg / r.ml * fq.n > capDay + 1e-9)) {
      var down = floorStep(mlExact, r.kind);
      if (down > 0) { ml = down; roundedDown = true; }
    }
    res.mlExact = Math.round(mlExact * 100) / 100;
    res.ml = ml;
    res.mg = Math.round(ml * r.mg / r.ml * 10) / 10;
    res.mgDay = Math.round(res.mg * fq.n * 10) / 10;
    res.capped = !!capped;
    res.roundedDown = roundedDown;
    if (capped === "dose") warnings.push({ ar: "الجرعة اتقفلت على الحد الأقصى (" + num(capDose, "ar") + " مجم للجرعة).", en: "Dose capped at the maximum (" + capDose + " mg per dose)." });
    if (capped === "day") warnings.push({ ar: "الجرعة اتقفلت على الحد الأقصى في اليوم (" + num(Math.round(capDay), "ar") + " مجم).", en: "Dose capped at the daily maximum (" + Math.round(capDay) + " mg)." });
    res.spoons = r.kind === "drops" ? null : spoons(ml);
    var how = res.spoons ? { ar: " (" + res.spoons.ar + ")", en: " (" + res.spoons.en + ")" } : { ar: r.kind === "drops" ? " بالقطارة المدرجة" : " بالسرنجة", en: r.kind === "drops" ? " with the marked dropper" : " with the oral syringe" };
    var maxAr = fq.n > 1 && r.every !== "tds" ? "، بحد أقصى " + (fq.n === 4 ? "٤ مرات" : fq.n === 3 ? "٣ مرات" : "مرتين") + " في اليوم" : "";
    var maxEn = fq.n > 1 && r.every !== "tds" ? ", max " + fq.n + " times a day" : "";
    var daysAr = r.days ? " لمدة " + (r.days === 3 ? "٣ أيام" : r.days === 5 ? "٥ أيام" : r.days === 7 ? "٧ أيام" : num(r.days, "ar") + " أيام") : "";
    var daysEn = r.days ? " for " + r.days + " days" : "";
    res.text = { ar: num(ml, "ar") + " مل" + how.ar + " " + fq.ar + maxAr + daysAr, en: num(ml, "en") + " ml" + how.en + " " + fq.en + maxEn + daysEn };
    res.doseText = { ar: num(ml, "ar") + " مل", en: num(ml, "en") + " ml" };
    return res;
  }
  function forIngredient(inn) { return Object.keys(R).filter(function (k) { return R[k].ing === inn; }); }

  var API = { rules: R, rule: function (k) { return R[k] || null; }, keys: function () { return Object.keys(R); }, calc: calc, spoons: spoons, round: round, num: num, forIngredient: forIngredient, AID: AID };
  root.TamargiDosing = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
