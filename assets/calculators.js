/* =====================================================================
   Tamargi prototype — calculators.js  (globalThis.TamargiCalc)
   Pure clinical maths for the specialty widgets. No DOM, no network. ES5, UMD-style:
   attaches to globalThis/window, and to module.exports when loaded by node.
   Load after clinical/growth-lms.js (WHO LMS tables, globalThis.TamargiGrowth):
     demo-data.js -> demo-clinical.js -> clinical/growth-lms.js -> calculators.js -> vitals-chart.js -> widgets.js -> shell.js
   Contract
   - catalog[id] = { ar, en, sp: [specialty ids], inputs: [{ key, ar, en, unit, type: "number"|"select"|"bool"|"date",
       options?, min?, max?, step?, prefill?, optional?, default? }], output: { ar, en, unit }, sources: [{ short, url }],
       chart?: "growth"|"series"|null, note? }
     prefill paths: "vitals.<key>" (latest non-null), "vitals.<key>.<i>" (index into a pair, e.g. bp.0 = systolic),
       "vitals.<key>[first]" (oldest), "@date" suffix (date of that reading), "max(vitals.<key>)", "labs.<test>",
       "patient.age|ageMonths|sex|dob|birth.*|parents.*|pregnancy.*", "calc.<id>", "ctx.date";
       "a|b" = first that resolves; "path>=7" = boolean comparison.
   - run(id, inputs, opts?) -> { ok, missing: [keys], value, unit, text: {ar, en},
       band: { level: "ok"|"watch"|"high"|"critical", ar, en } | null, details: [{ ar, en, value }] }  (never throws)
   - prefill(id, ctx) with ctx = { patient, vitals: [newest first], labs: [], date } -> { inputs, from: { key: { ar, en, date } } }
   - growth.z(ind, sex, x, y, opts{ measure }) -> { z, pct, restricted, row } | null
     growth.curve(ind, sex, z, from, to, measure?) -> [[x, y]]; growth.indicatorFor(ageMonths) -> indicator ids
   - ageParts(dob, date) -> { years, months, days, totalMonths, totalDays }
   - vitalRange(key, { ageMonths, sex, pregnant, gaWeeks }) -> { lo, hi, source, dia?, note? } | null
   - preg.fromLmp(lmp, date, cycle) -> { edd, gaWeeks, gaDays, trimester }
   - AID = { ar, en }: the decision-aid line shown on every widget.
   Every formula comes from the cited primary source; the source travels with the catalog entry.
   ===================================================================== */
(function (root) {
  "use strict";

  var AID = { ar: "أداة مساعدة للقرار، والقرار للدكتور", en: "Decision aid, the doctor decides" };
  var LV = { ok: 0, watch: 1, high: 2, critical: 3 };

  /* ---------------- small helpers ---------------- */
  var AR_DIG = "٠١٢٣٤٥٦٧٨٩";
  function num(v) {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = String(v).replace(/[٠-٩]/g, function (c) { return String(AR_DIG.indexOf(c)); }).replace("٫", ".").replace(",", ".");
    s = s.replace(/^\s+|\s+$/g, "");
    if (s === "") return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function r(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }
  function fx(v, d) { return String(r(v, d)); }
  function fixed(v, d) { return r(v, d).toFixed(d); }
  function signed(v, d) { var s = fixed(v, d); return v > 0 ? "+" + s : s; }
  function log10(x) { return Math.log(x) / Math.LN10; }
  function T(ar, en) { return { ar: ar, en: en }; }
  function det(ar, en, value) { return { ar: ar, en: en, value: value === undefined ? "" : value }; }
  function band(level, ar, en) { return { level: level, ar: ar, en: en }; }
  function worse(a, b) { if (!a) return b; if (!b) return a; return LV[b.level] > LV[a.level] ? b : a; }
  /* bands as [[upperExclusive|null, level, ar, en], ...] ascending */
  function pick(v, list) {
    for (var i = 0; i < list.length; i++) if (list[i][0] === null || v < list[i][0]) return band(list[i][1], list[i][2], list[i][3]);
    return null;
  }
  function extend(a, b) { for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) a[k] = b[k]; return a; }
  function arCount(n, one, two, few, many) {
    if (n === 1) return one; if (n === 2) return two;
    return n + " " + (n >= 3 && n <= 10 ? few : many);
  }
  function arWeeks(n) { return arCount(n, "أسبوع", "أسبوعين", "أسابيع", "أسبوع"); }
  function arDays(n) { return arCount(n, "يوم", "يومين", "أيام", "يوم"); }
  function arMonths(n) { return arCount(n, "شهر", "شهرين", "شهور", "شهر"); }
  function gaText(w, d) {
    return T(arWeeks(w) + (d ? " و" + arDays(d) : ""), w + "+" + d + " weeks");
  }

  /* ---------------- dates (UTC maths, ISO yyyy-mm-dd) ---------------- */
  function isIso(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(utc(s)); }
  function utc(s) { var p = String(s).split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function isoOf(ms) {
    var d = new Date(ms), m = d.getUTCMonth() + 1, x = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x;
  }
  function addDays(s, n) { return isoOf(utc(s) + n * 864e5); }
  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / 864e5); }
  /* the demo runs on a fixed clock (TamargiData.today); widgets normally pass ctx.date / inputs.date */
  function today() {
    if (API.today && isIso(API.today)) return API.today;
    if (root.TamargiData && isIso(root.TamargiData.today)) return root.TamargiData.today;
    var d = new Date(); return isoOf(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  }
  var MON_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dateText(s) {
    if (!isIso(s)) return T("", "");
    var p = s.split("-");
    return T(+p[2] + " " + MON_AR[+p[1] - 1] + " " + p[0], +p[2] + " " + MON_EN[+p[1] - 1] + " " + p[0]);
  }

  function ageParts(dob, date) {
    if (!isIso(dob)) return null;
    date = isIso(date) ? date : today();
    var a = dob.split("-"), b = date.split("-");
    var y = +b[0] - +a[0], m = +b[1] - +a[1], d = +b[2] - +a[2];
    if (d < 0) { m--; d += new Date(Date.UTC(+b[0], +b[1] - 1, 0)).getUTCDate(); }
    if (m < 0) { y--; m += 12; }
    return { years: y, months: m, days: d, totalMonths: y * 12 + m, totalDays: daysBetween(dob, date) };
  }

  /* ---------------- pregnancy dating ---------------- */
  /* Naegele: EDD = LMP + 280 d, shifted by (cycle - 28) d for longer/shorter cycles (ACOG CO 700 dating, cycle adjustment). */
  function fromLmp(lmp, date, cycle) {
    if (!isIso(lmp)) return null;
    date = isIso(date) ? date : today();
    var adj = (num(cycle) || 28) - 28;
    var ga = daysBetween(lmp, date) - adj;
    return fromGaDays(ga, addDays(lmp, 280 + adj));
  }
  function fromGaDays(ga, edd) {
    var w = Math.floor(ga / 7);
    return { edd: edd, gaWeeks: w, gaDays: ga - w * 7, gaTotalDays: ga, trimester: w < 14 ? 1 : w < 28 ? 2 : 3 };
  }
  /* Robinson & Fleming 1975: GA (days) = 8.052 * sqrt(CRL mm) + 23.73, valid for CRL up to 84 mm */
  function crlGaDays(mm) { return 8.052 * Math.sqrt(mm) + 23.73; }
  /* ACOG CO 700: redate to ultrasound when the LMP-US difference exceeds these limits (by GA at the scan) */
  function redateLimit(gaDaysUs) {
    if (gaDaysUs <= 62) return 5;    /* <= 8+6 */
    if (gaDaysUs <= 97) return 7;    /* 9+0 - 13+6 */
    if (gaDaysUs <= 111) return 7;   /* 14+0 - 15+6 */
    if (gaDaysUs <= 153) return 10;  /* 16+0 - 21+6 */
    if (gaDaysUs <= 195) return 14;  /* 22+0 - 27+6 */
    return 21;                       /* >= 28+0 */
  }
  /* best dating: LMP, CRL, or CRL overriding LMP per ACOG CO 700 */
  function dating(v, date) {
    var out = { method: null, lmp: null, us: null, diff: null, limit: null };
    if (v.lmp) out.lmp = fromLmp(v.lmp, date, v.cycle);
    if (v.crl != null && v.scanDate && v.crl <= 84) {
      var gaUs = crlGaDays(v.crl);
      var eddUs = addDays(v.scanDate, Math.round(280 - gaUs));
      out.us = fromGaDays(daysBetween(eddUs, date) + 280, eddUs);
      out.usAtScan = gaUs;
      if (out.lmp) {
        var lmpAtScan = fromLmp(v.lmp, v.scanDate, v.cycle).gaTotalDays;
        out.diff = Math.round(gaUs - lmpAtScan);
        out.limit = redateLimit(gaUs);
      }
    }
    if (out.lmp && (!out.us || Math.abs(out.diff) <= out.limit)) { out.method = "lmp"; out.best = out.lmp; }
    else if (out.us) { out.method = out.lmp ? "redated" : "us"; out.best = out.us; }
    return out;
  }
  function gaOf(v, date) { var d = dating(v, date); return d.best || null; }

  /* ---------------- WHO growth (LMS) ---------------- */
  function tables() { var G = root.TamargiGrowth; return G && G.tables ? G.tables : null; }
  function segsOf(ind, sex) {
    var t = tables(); if (!t || !t[ind]) return null;
    return t[ind][sex === "F" ? "girls" : "boys"] || null;
  }
  function interpRows(rows, x) {
    var lo = 0, hi = rows.length - 1;
    if (x < rows[0][0] || x > rows[hi][0]) return null;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (rows[mid][0] <= x) lo = mid; else hi = mid; }
    var a = rows[lo], b = rows[hi];
    if (a[0] === x || hi === lo) return a.slice();
    if (b[0] === x) return b.slice();
    var t = (x - a[0]) / (b[0] - a[0]);
    return [x, a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]), a[3] + t * (b[3] - a[3])];
  }
  /* LMS row at x. Where two segments meet on the same x (24 months: length vs height) the measure picks the row;
     default is standing height from 24 months (WHO convention). Gaps between segments (60 -> 61 m) are bridged linearly. */
  function lmsAt(ind, sex, x, measure) {
    var segs = segsOf(ind, sex); if (!segs || x == null) return null;
    var hits = [], i;
    for (i = 0; i < segs.length; i++) if (x >= segs[i].from && x <= segs[i].to) hits.push(segs[i]);
    if (hits.length > 1) {
      var want = measure || "height", chosen = hits[0];
      for (i = 0; i < hits.length; i++) if (hits[i].measure === want) chosen = hits[i];
      hits = [chosen];
    }
    if (hits.length === 1) return interpRows(hits[0].rows, x);
    for (i = 0; i < segs.length - 1; i++) {
      var ra = segs[i].rows, rb = segs[i + 1].rows, a = ra[ra.length - 1], b = rb[0];
      if (x > a[0] && x < b[0]) return interpRows([a, b], x);
    }
    return null;
  }
  function sdAt(row, k) { var L = row[1], M = row[2], S = row[3]; return Math.abs(L) < 1e-12 ? M * Math.exp(S * k) : M * Math.pow(1 + L * S * k, 1 / L); }
  /* standard normal CDF, Abramowitz & Stegun 26.2.17 (|error| < 7.5e-8) */
  function phi(z) {
    var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804014327 * Math.exp(-z * z / 2);
    var p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }
  function restrictedInd(ind) {
    var t = tables(); if (t && t[ind] && t[ind].meta && typeof t[ind].meta.restricted === "boolean") return t[ind].meta.restricted;
    return ind === "wfa" || ind === "wfl" || ind === "wfh" || ind === "bmi";
  }
  function zOf(ind, sex, x, y, opts) {
    x = num(x); y = num(y);
    if (x == null || y == null || y <= 0) return null;
    var row = lmsAt(ind, sex, x, opts && opts.measure); if (!row) return null;
    var L = row[1], M = row[2], S = row[3];
    var z = Math.abs(L) < 1e-12 ? Math.log(y / M) / S : (Math.pow(y / M, L) - 1) / (L * S), restricted = false;
    /* WHO restricted z-score for wfa / wfl / wfh / bmi beyond +-3 SD */
    if (restrictedInd(ind) && (z > 3 || z < -3)) {
      restricted = true;
      if (z > 3) { var s3 = sdAt(row, 3), s2 = sdAt(row, 2); z = 3 + (y - s3) / (s3 - s2); }
      else { var n3 = sdAt(row, -3), n2 = sdAt(row, -2); z = -3 - (n3 - y) / (n2 - n3); }
    }
    return { z: r(z, 2), zExact: z, pct: r(phi(z) * 100, 1), restricted: restricted, row: row };
  }
  function curve(ind, sex, z, from, to, measure) {
    var segs = segsOf(ind, sex) || [], out = [];
    z = num(z) || 0; from = num(from); to = num(to);
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      for (var j = 0; j < s.rows.length; j++) {
        var row = s.rows[j];
        if ((from != null && row[0] < from) || (to != null && row[0] > to)) continue;
        /* at a shared x (24 m) keep only the requested measure, or both when none is asked for */
        if (measure && s.measure && s.measure !== measure && shared(segs, i, row[0])) continue;
        out.push([row[0], r(sdAt(row, z), 4)]);
      }
    }
    return out;
  }
  function shared(segs, i, x) {
    for (var k = 0; k < segs.length; k++) if (k !== i && x >= segs[k].from && x <= segs[k].to) return true;
    return false;
  }
  function indicatorFor(ageMonths) {
    var m = num(ageMonths) || 0;
    if (m < 24) return ["wfa", "lhfa", "wfl", "hcfa", "bmi"];
    if (m <= 60) return ["wfa", "lhfa", "wfh", "hcfa", "bmi"];
    return m <= 120 ? ["wfa", "lhfa", "bmi"] : ["lhfa", "bmi"];
  }
  var IND = {
    wfa: T("الوزن بالنسبة للسن", "Weight-for-age"),
    lhfa: T("الطول بالنسبة للسن", "Length/height-for-age"),
    wfl: T("الوزن بالنسبة للطول", "Weight-for-length"),
    wfh: T("الوزن بالنسبة للطول", "Weight-for-height"),
    bmi: T("مؤشر الكتلة بالنسبة للسن", "BMI-for-age"),
    hcfa: T("محيط الراس بالنسبة للسن", "Head circumference-for-age")
  };
  /* WHO interpretation of z-scores: under 5 (Child Growth Standards) and 5-19 y (2007 reference, BMI cut-offs) */
  function growthBand(ind, z, ageMonths) {
    var u5 = ageMonths <= 60;
    if (ind === "wfa") {
      if (z < -3) return band("critical", "نقص وزن شديد", "Severely underweight");
      if (z < -2) return band("high", "نقص وزن", "Underweight");
      if (z > 2) return band("watch", "الوزن عالي للسن، قيّمه بالوزن للطول أو BMI", "High for age, assess with weight-for-length or BMI");
      return band("ok", "في المعدل", "Within normal range");
    }
    if (ind === "lhfa") {
      if (z < -3) return band("critical", "قِصر شديد (تقزّم شديد)", "Severely stunted");
      if (z < -2) return band("high", "قِصر (تقزّم)", "Stunted");
      if (z > 3) return band("watch", "طويل جدًا للسن", "Very tall for age");
      return band("ok", "في المعدل", "Within normal range");
    }
    if (ind === "hcfa") {
      if (z < -2) return band("high", "محيط الراس صغير، محتاج تقييم", "Small head (microcephaly range), assess");
      if (z > 2) return band("high", "محيط الراس كبير، محتاج تقييم", "Large head (macrocephaly range), assess");
      return band("ok", "في المعدل", "Within normal range");
    }
    if (ind === "bmi" && !u5) {
      if (z < -3) return band("critical", "نحافة شديدة", "Severe thinness");
      if (z < -2) return band("high", "نحافة", "Thinness");
      if (z > 2) return band("high", "سمنة", "Obesity");
      if (z > 1) return band("watch", "زيادة وزن", "Overweight");
      return band("ok", "في المعدل", "Within normal range");
    }
    /* wfl, wfh, bmi under 5 */
    if (z < -3) return band("critical", "هزال شديد", "Severely wasted");
    if (z < -2) return band("high", "هزال", "Wasted");
    if (z > 3) return band("high", "سمنة", "Obese");
    if (z > 2) return band("watch", "زيادة وزن", "Overweight");
    if (z > 1) return band("watch", "معرض لزيادة الوزن", "Possible risk of overweight");
    return band("ok", "في المعدل", "Within normal range");
  }

  /* ---------------- age- and pregnancy-aware vital ranges ---------------- */
  /* Fleming S et al. Lancet 2011;377:1011, heart-rate and respiratory-rate centile tables by age;
     band = 10th-90th centile. Checked row by row against the published tables and locked by tests/calculators.test.js. */
  var FLEMING = [
    /* upper age (months, exclusive), HR 10th, HR 90th, RR 10th, RR 90th */
    [3, 123, 164, 34, 57], [6, 120, 159, 33, 55], [9, 114, 152, 31, 52], [12, 109, 145, 30, 50],
    [18, 103, 140, 28, 46], [24, 98, 135, 25, 40], [36, 92, 128, 22, 34], [48, 86, 123, 21, 29],
    [72, 81, 117, 20, 27], [96, 74, 111, 18, 24], [144, 67, 103, 16, 22], [180, 62, 96, 15, 21], [216, 58, 92, 13, 19]
  ];
  /* AAP 2017 (Flynn JT et al. Pediatrics 2017;140:e20171904) Table 6: screening BP values that need further evaluation,
     by age (years) — [boys sys, dia, girls sys, dia]. Locked by tests; the full height-percentile tables are needed for a diagnosis. */
  var AAP_SCREEN = { 1: [98, 52, 98, 54], 2: [100, 55, 101, 58], 3: [101, 58, 102, 60], 4: [102, 60, 103, 62], 5: [103, 63, 104, 64],
    6: [105, 66, 105, 67], 7: [106, 68, 106, 68], 8: [107, 69, 107, 69], 9: [107, 70, 108, 71], 10: [108, 72, 109, 72],
    11: [110, 74, 111, 74], 12: [113, 75, 114, 75] };
  var ADULT = {
    bmi: [18.5, 24.9], pulse: [60, 100], temp: [36.1, 38.0], spo2: [94, 100], rr: [12, 20], glucose: [70, 139], fbs: [70, 99], ppbs: [70, 139],
    edema: [0, 0], urineMl: [800, 2000], fhr: [110, 160], mmrc: [0, 1], pain: [0, 4], pasi: [0, 2.9], bsaPct: [0, 2.9],
    itch: [0, 3], vaR: [-0.3, 0.2], vaL: [-0.3, 0.2], iopR: [10, 21], iopL: [10, 21], cdrR: [0, 0.5], cdrL: [0, 0.5], ptaR: [0, 19], ptaL: [0, 19],
    phq9: [0, 4], gad7: [0, 4], sleep: [7, 9], waist: { M: [0, 93], F: [0, 79] }, bodyFat: { M: [8, 24], F: [21, 35] }, neck: { M: [0, 42.9], F: [0, 40.9] }
  };
  /* the guideline behind each adult band (shown next to the shaded range) */
  var ADULT_SRC = {
    bmi: "WHO BMI classification (18.5-24.9)", pulse: "AHA: resting heart rate 60-100 bpm",
    temp: "RCP NEWS2 2017 (36.1-38.0 °C scores 0)", spo2: "BTS 2017 oxygen guideline (healthy adults 94-98%)",
    rr: "RCP NEWS2 2017 (12-20 /min scores 0)", glucose: "ADA Standards of Care, Sec. 2 and 6 (< 140 mg/dL; low < 70)",
    fbs: "ADA Standards of Care, Sec. 2 (fasting < 100 mg/dL)", ppbs: "ADA Standards of Care, Sec. 2 (2-h < 140 mg/dL)",
    edema: "Pitting oedema grade 0 = none", urineMl: "MedlinePlus: 24-hour urine volume 800-2,000 mL",
    fhr: "FIGO 2015 intrapartum monitoring (baseline 110-160 bpm)", mmrc: "GOLD 2025 (mMRC 0-1 = less breathless)",
    pain: "Serlin RC et al. Pain 1995;61:277 (NRS 1-4 mild)", pasi: "Fredriksson 1978 / NICE CG153", bsaPct: "AAD-NPF 2019 psoriasis guideline (BSA < 3% mild)",
    itch: "Reich A et al. Acta Derm Venereol 2012;92:497 (itch NRS < 4 mild)", vaR: "WHO ICD-11 vision categories", vaL: "WHO ICD-11 vision categories",
    iopR: "AAO POAG Suspect PPP 2020 (10-21 mmHg)", iopL: "AAO POAG Suspect PPP 2020 (10-21 mmHg)", cdrR: "AAO POAG Suspect PPP 2020", cdrL: "AAO POAG Suspect PPP 2020",
    ptaR: "WHO World Report on Hearing 2021 (< 20 dB)", ptaL: "WHO World Report on Hearing 2021 (< 20 dB)",
    phq9: "Kroenke K et al. J Gen Intern Med 2001 (0-4 minimal)", gad7: "Spitzer RL et al. Arch Intern Med 2006 (0-4 minimal)",
    sleep: "Hirshkowitz M et al. Sleep Health 2015;1:40 (adults 7-9 h)", waist: "IDF 2006 (Middle East cut-offs)",
    bodyFat: "Gallagher D et al. Am J Clin Nutr 2000;72:694", neck: "STOP-Bang (neck 43 cm men / 41 cm women)"
  };
  function vitalRange(key, opts) {
    opts = opts || {};
    var age = num(opts.ageMonths), sex = opts.sex === "F" ? "F" : "M", child = age != null && age < 216, i;
    if (key === "pulse" || key === "rr") {
      if (child) for (i = 0; i < FLEMING.length; i++) if (age < FLEMING[i][0]) {
        var f = FLEMING[i];
        return key === "pulse" ? { lo: f[1], hi: f[2], source: "Fleming 2011 (10th-90th centile)" } : { lo: f[3], hi: f[4], source: "Fleming 2011 (10th-90th centile)" };
      }
      return { lo: ADULT[key][0], hi: ADULT[key][1], source: ADULT_SRC[key] };
    }
    if (key === "bp") {
      if (opts.pregnant) return { lo: 90, hi: 139, dia: { lo: 60, hi: 89 }, source: "ACOG PB 222 (140/90)" };
      if (child) {
        if (age < 12) return null;
        var y = Math.floor(age / 12);
        if (y >= 13) return { lo: 90, hi: 119, dia: { lo: 50, hi: 79 }, source: "AAP 2017 (13 y and older)" };
        var s = AAP_SCREEN[y], o = sex === "F" ? 2 : 0;
        return { lo: null, hi: s[o] - 1, dia: { lo: null, hi: s[o + 1] - 1 }, source: "AAP 2017 screening table", note: T("للتشخيص استخدم جداول المئين حسب الطول", "Use the height-percentile tables for diagnosis") };
      }
      /* ESH 2023: optimal/normal < 130/85, high-normal 130-139/85-89 (watch), hypertension >= 140/90 */
      return { lo: 90, hi: 129, dia: { lo: 60, hi: 84 }, watchHi: 139, watchDiaHi: 89, source: "ESH 2023 (normal < 130/85, hypertension >= 140/90)" };
    }
    if (key === "muac") {
      /* WHO/UNICEF 2009: MUAC is used from 6 to 59 months; SAM < 11.5 cm, MAM 11.5 to < 12.5 cm */
      return age != null && age >= 6 && age < 60 ? { lo: 12.5, hi: null, source: "WHO/UNICEF 2009 (SAM < 11.5, MAM < 12.5 cm, 6-59 months)" } : null;
    }
    if (key === "temp" && child) return { lo: 36.5, hi: 37.5, source: "NICE NG143 (fever from 38 °C)" };
    if (key === "sfh") {
      var ga = num(opts.gaWeeks);
      /* measured from 24 weeks (NG201); +-2 cm is the usual convention for serial plotting, +-3 cm from 36 weeks */
      var tol = ga != null && ga >= 36 ? 3 : 2;
      return ga != null && ga >= 24 ? { lo: ga - tol, hi: ga + tol, source: "NICE NG201 / RCOG GTG 31 (from 24 weeks, ±" + tol + " cm convention)" } : null;
    }
    if (key === "bmi" && child) return null;  /* children: BMI-for-age z-score instead */
    if (key === "weight" || key === "height" || key === "hc") return null; /* growth charts */
    var n = ADULT[key]; if (!n) return null;
    if (!(n instanceof Array)) n = n[sex];
    return { lo: n[0], hi: n[1], source: ADULT_SRC[key] || null };
  }

  /* ---------------- sources ---------------- */
  function S(short, url) { return { short: short, url: url }; }
  var SRC = {
    who_std: S("WHO Child Growth Standards (2006), 0-5 years", "https://www.who.int/tools/child-growth-standards/standards"),
    who_ref: S("WHO Growth Reference 2007, 5-19 years", "https://www.who.int/tools/growth-reference-data-for-5to19-years/indicators"),
    nice_ng75: S("NICE NG75 Faltering growth (2017)", "https://www.nice.org.uk/guidance/ng75"),
    bnfc: S("BNF for Children (NICE) - weight-based dosing", "https://bnfc.nice.org.uk/"),
    who_mfc: S("WHO Model Formulary for Children 2010", "https://www.who.int/publications/i/item/9789241599320"),
    holliday: S("Holliday MA, Segar WE. Pediatrics 1957;19:823", "https://pubmed.ncbi.nlm.nih.gov/13431307/"),
    feld: S("Feld LG et al. AAP Clinical Practice Guideline: Maintenance IV fluids in children. Pediatrics 2018", "https://pubmed.ncbi.nlm.nih.gov/30478247/"),
    who_diar: S("WHO. The treatment of diarrhoea: a manual for physicians (2005)", "https://apo.who.int/publications/i/item/the-treatment-of-diarrhoea"),
    engle: S("Engle WA, AAP. Age terminology during the perinatal period. Pediatrics 2004;114:1362", "https://pubmed.ncbi.nlm.nih.gov/15520122/"),
    tanner: S("Tanner JM, Goldstein H, Whitehouse RH. Arch Dis Child 1970;45:755", "https://adc.bmj.com/content/45/244/755"),
    acog700: S("ACOG Committee Opinion 700: Methods for estimating the due date (2017)", "https://pubmed.ncbi.nlm.nih.gov/28426621/"),
    robinson: S("Robinson HP, Fleming JE. Br J Obstet Gynaecol 1975;82:702 (CRL)", "https://pubmed.ncbi.nlm.nih.gov/1182090/"),
    iom: S("IOM/NRC. Weight Gain During Pregnancy: Reexamining the Guidelines (2009), Table S-1", "https://www.nationalacademies.org/read/12584/chapter/2"),
    ng201: S("NICE NG201 Antenatal care (2021)", "https://www.nice.org.uk/guidance/ng201"),
    rcog31: S("RCOG Green-top Guideline 31: Small-for-gestational-age fetus", "https://www.rcog.org.uk/guidance/browse-all-guidance/green-top-guidelines/small-for-gestational-age-fetus-investigation-and-management-green-top-guideline-no-31/"),
    acog222: S("ACOG Practice Bulletin 222: Gestational hypertension and preeclampsia (2020)", "https://pubmed.ncbi.nlm.nih.gov/32443079/"),
    who_gdm: S("WHO. Diagnostic criteria for hyperglycaemia first detected in pregnancy, WHO/NMH/MND/13.2 (2013)", "https://www.who.int/publications/i/item/WHO-NMH-MND-13.2"),
    bishop: S("Bishop EH. Pelvic scoring for elective induction. Obstet Gynecol 1964;24:266", "https://pubmed.ncbi.nlm.nih.gov/14199536/"),
    bishop_sp: S("StatPearls - Bishop score", "https://www.ncbi.nlm.nih.gov/books/NBK470368/"),
    wilcox: S("Wilcox AJ, Weinberg CR, Baird DD. N Engl J Med 1995;333:1517", "https://pubmed.ncbi.nlm.nih.gov/7477165/"),
    teede: S("Teede HJ et al. 2023 International Evidence-based Guideline for PCOS. Hum Reprod 2023;38:1655", "https://pubmed.ncbi.nlm.nih.gov/37580037/"),
    who_bmi: S("WHO - Body mass index classification", "https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index"),
    mosteller: S("Mosteller RD. Simplified calculation of body-surface area. NEJM 1987;317:1098", "https://pubmed.ncbi.nlm.nih.gov/3657876/"),
    accaha_bp: S("2017 ACC/AHA High Blood Pressure Guideline (Whelton et al., Hypertension 2018)", "https://www.ahajournals.org/doi/10.1161/HYP.0000000000000065"),
    esh2023: S("2023 ESH Guidelines for the management of arterial hypertension (J Hypertens 2023)", "https://journals.lww.com/jhypertension/fulltext/2023/12000/2023_esh_guidelines_for_the_management_of_arterial.2.aspx"),
    ckdepi: S("Inker LA et al. CKD-EPI 2021 race-free equation. NEJM 2021;385:1737 / NKF", "https://www.kidney.org/ckd-epi-creatinine-equation-2021-0"),
    kdigo: S("KDIGO 2024 Clinical Practice Guideline for CKD evaluation and management", "https://kdigo.org/guidelines/ckd-evaluation-and-management/"),
    fib4: S("Sterling RK et al. FIB-4. Hepatology 2006;43:1317", "https://pubmed.ncbi.nlm.nih.gov/16729309/"),
    shah: S("Shah AG et al. FIB-4 cut-offs 1.3 / 2.67 in NAFLD. Clin Gastroenterol Hepatol 2009;7:1104", "https://pubmed.ncbi.nlm.nih.gov/19523535/"),
    mcpherson: S("McPherson S et al. Age and FIB-4 (2.0 over 65). Am J Gastroenterol 2017;112:740", "https://pubmed.ncbi.nlm.nih.gov/27725647/"),
    ncep: S("NCEP ATP III Final Report. Circulation 2002;106:3143 (LDL categories)", "https://www.ahajournals.org/doi/10.1161/circ.106.25.3143"),
    kunz: S("Kunz B et al. SCORAD severity bands (25 / 50). Dermatology 1997;195:10", "https://pubmed.ncbi.nlm.nih.gov/9267730/"),
    naepp: S("NAEPP Expert Panel Report 3 (2007): peak-flow zones 80% / 50%", "https://www.nhlbi.nih.gov/health-topics/guidelines-for-diagnosis-management-of-asthma"),
    uspstf_lung: S("USPSTF 2021: Lung cancer screening (50-80 y, 20 pack-years)", "https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/lung-cancer-screening"),
    friedewald: S("Friedewald WT et al. Clin Chem 1972;18:499", "https://pubmed.ncbi.nlm.nih.gov/4337382/"),
    payne: S("Payne RB et al. Interpretation of serum calcium in patients with abnormal serum proteins. BMJ 1973;4:643", "https://pubmed.ncbi.nlm.nih.gov/4758544/"),
    goff: S("2013 ACC/AHA Pooled Cohort Equations (Goff et al., Circulation 2014;129:S49)", "https://www.ahajournals.org/doi/10.1161/01.cir.0000437741.48606.98"),
    esc_af: S("2024 ESC Guidelines for atrial fibrillation (Eur Heart J 2024) - CHA2DS2-VA", "https://academic.oup.com/eurheartj/article/45/36/3314/7738779"),
    lip: S("Lip GYH et al. CHA2DS2-VASc. Chest 2010;137:263", "https://pubmed.ncbi.nlm.nih.gov/19762550/"),
    pisters: S("Pisters R et al. HAS-BLED. Chest 2010;138:1093", "https://pubmed.ncbi.nlm.nih.gov/20299623/"),
    qtc: S("AHA/ACCF/HRS Recommendations for ECG interpretation, Part IV: QT (Rautaharju 2009)", "https://www.ahajournals.org/doi/10.1161/CIRCULATIONAHA.108.191096"),
    adag: S("Nathan DM et al. ADAG study. Diabetes Care 2008;31:1473", "https://pubmed.ncbi.nlm.nih.gov/18540046/"),
    ada: S("ADA Standards of Care in Diabetes - Section 2 Diagnosis and Classification", "https://diabetesjournals.org/care/issue/48/Supplement_1"),
    homa: S("Matthews DR et al. HOMA. Diabetologia 1985;28:412", "https://pubmed.ncbi.nlm.nih.gov/3899825/"),
    findrisc: S("Lindström J, Tuomilehto J. FINDRISC. Diabetes Care 2003;26:725", "https://pubmed.ncbi.nlm.nih.gov/12610029/"),
    nice_whtr: S("NICE NG246 Overweight and obesity management (waist-to-height ratio)", "https://www.nice.org.uk/guidance/ng246"),
    cg: S("Cockcroft DW, Gault MH. Nephron 1976;16:31", "https://pubmed.ncbi.nlm.nih.gov/1244564/"),
    pasi: S("Fredriksson T, Pettersson U. Dermatologica 1978;157:238; NICE CG153 psoriasis", "https://www.nice.org.uk/guidance/cg153"),
    scorad: S("European Task Force on Atopic Dermatitis. SCORAD. Dermatology 1993;186:23", "https://pubmed.ncbi.nlm.nih.gov/8435513/"),
    aapd: S("AAPD Best Practices: Use of local anesthesia for pediatric dental patients (maximum dosage table)", "https://www.aapd.org/research/oral-health-policies--recommendations/use-of-local-anesthesia-for-pediatric-dental-patients/"),
    who_oral: S("WHO Oral Health Surveys: Basic Methods, 5th ed. 2013", "https://www.who.int/publications/i/item/9789241548649"),
    perio: S("Tonetti MS, Greenwell H, Kornman KS. Staging and grading of periodontitis. J Periodontol 2018;89 Suppl 1:S159", "https://pubmed.ncbi.nlm.nih.gov/29926952/"),
    loe: S("Löe H. The Gingival Index, the Plaque Index and the Retention Index Systems. J Periodontol 1967;38:610", "https://pubmed.ncbi.nlm.nih.gov/5237684/"),
    va: S("StatPearls - Visual acuity (logMAR)", "https://www.ncbi.nlm.nih.gov/books/NBK563298/"),
    who_vi: S("WHO fact sheet: Blindness and vision impairment (ICD-11 categories)", "https://www.who.int/news-room/fact-sheets/detail/blindness-and-visual-impairment"),
    aao: S("AAO Primary Open-Angle Glaucoma Suspect Preferred Practice Pattern", "https://www.aao.org/education/preferred-practice-pattern/primary-open-angle-glaucoma-suspect-ppp-2020"),
    icdr: S("Wilkinson CP et al. International Clinical Diabetic Retinopathy scale. Ophthalmology 2003;110:1677", "https://pubmed.ncbi.nlm.nih.gov/13129861/"),
    ottawa_a: S("Stiell IG et al. Ottawa ankle rules, JAMA 1993;269:1127", "https://www.ohri.ca/emerg/cdr/ankle.html"),
    ottawa_k: S("Stiell IG et al. Ottawa knee rule, JAMA 1996;275:611", "https://www.ohri.ca/emerg/cdr/knee.html"),
    wells: S("Wells PS et al. NEJM 2003;349:1227; NICE NG158 (two-level DVT Wells)", "https://www.nice.org.uk/guidance/ng158"),
    beighton: S("Malfait F et al. 2017 international classification of the Ehlers-Danlos syndromes (Beighton cut-offs)", "https://pubmed.ncbi.nlm.nih.gov/28306229/"),
    who_hear: S("WHO World Report on Hearing 2021 - grades of hearing loss", "https://www.who.int/publications/i/item/9789240020481"),
    mcisaac: S("McIsaac WJ et al. Modified Centor score. CMAJ 1998;158:75", "https://pubmed.ncbi.nlm.nih.gov/9475915/"),
    ng84: S("NICE NG84 Sore throat (acute): antimicrobial prescribing", "https://www.nice.org.uk/guidance/ng84"),
    fitz: S("Fitzpatrick TB. Sun-reactive skin types I through VI. Arch Dermatol 1988;124:869", "https://pubmed.ncbi.nlm.nih.gov/3377516/"),
    stopbang: S("Chung F et al. STOP-Bang questionnaire, Anesthesiology 2008;108:812", "https://www.stopbang.ca/osa/screening.php"),
    curb: S("Lim WS et al. CURB-65. Thorax 2003;58:377; NICE CG191 (CRB-65 in primary care)", "https://www.nice.org.uk/guidance/cg191"),
    gina: S("GINA Global Strategy for Asthma Management and Prevention", "https://ginasthma.org/reports/"),
    gold: S("GOLD Global Strategy for COPD (2025 report)", "https://goldcopd.org/2025-gold-report/"),
    phq9: S("Kroenke K, Spitzer RL, Williams JB. PHQ-9. J Gen Intern Med 2001;16:606", "https://www.phqscreeners.com/"),
    cssrs: S("Columbia Suicide Severity Rating Scale - screener", "https://cssrs.columbia.edu/"),
    gad7: S("Spitzer RL et al. GAD-7. Arch Intern Med 2006;166:1092", "https://www.phqscreeners.com/"),
    mifflin: S("Mifflin MD, St Jeor ST et al. Am J Clin Nutr 1990;51:241", "https://pubmed.ncbi.nlm.nih.gov/2305711/"),
    devine: S("Pai MP, Paloucek FP. The origin of the \"ideal\" body weight equations (Devine 1974). Ann Pharmacother 2000;34:1066", "https://pubmed.ncbi.nlm.nih.gov/10981254/"),
    idf: S("IDF Worldwide definition of the metabolic syndrome (2006)", "https://idf.org/media/uploads/2023/05/attachments-30.pdf")
  };

  /* ---------------- input builders ---------------- */
  function O(v, ar, en) { return { v: v, ar: ar, en: en }; }
  function IN(key, ar, en, unit, type, more) { return extend({ key: key, ar: ar, en: en, unit: unit || "", type: type }, more || {}); }
  function N(key, ar, en, unit, min, max, prefill, opt, more) {
    return IN(key, ar, en, unit, "number", extend({ min: min, max: max, prefill: prefill || undefined, optional: !!opt }, more || {}));
  }
  function SEL(key, ar, en, options, prefill, opt, def) {
    var o = IN(key, ar, en, "", "select", { options: options, optional: !!opt });
    if (prefill) o.prefill = prefill; if (def !== undefined) o["default"] = def; return o;
  }
  function BOOL(key, ar, en, prefill) { var o = IN(key, ar, en, "", "bool", { optional: true }); if (prefill) o.prefill = prefill; return o; }
  function DT(key, ar, en, prefill, opt) { var o = IN(key, ar, en, "", "date", { optional: !!opt }); if (prefill) o.prefill = prefill; return o; }
  function SEX() { return SEL("sex", "النوع", "Sex", [O("M", "ذكر", "Male"), O("F", "أنثى", "Female")], "patient.sex"); }
  function AGE(min, max) { return N("age", "السن", "Age", "y", min == null ? 0 : min, max == null ? 120 : max, "patient.age"); }
  function WT(opt) { return N("weight", "الوزن", "Weight", "kg", 0.4, 300, "vitals.weight", opt, { step: 0.1 }); }
  function HT(opt) { return N("height", "الطول", "Height", "cm", 25, 230, "vitals.height", opt, { step: 0.1 }); }
  function SBP() { return N("sbp", "الضغط الانقباضي (العالي)", "Systolic BP", "mmHg", 50, 300, "vitals.bp.0"); }
  function DBP() { return N("dbp", "الضغط الانبساطي (الواطي)", "Diastolic BP", "mmHg", 20, 200, "vitals.bp.1"); }
  function DOB() { return DT("dob", "تاريخ الميلاد", "Date of birth", "patient.dob"); }
  function MDATE() { return DT("date", "تاريخ القياس", "Measurement date", "vitals.weight@date|vitals.height@date|ctx.date", true); }
  function TODAY() { return DT("date", "تاريخ النهارده", "Date", "ctx.date", true); }
  function LMP(opt) { return DT("lmp", "أول يوم في آخر دورة", "First day of last period (LMP)", "patient.pregnancy.lmp|patient.lmp", opt); }
  function CYCLE() { var o = N("cycle", "طول الدورة", "Cycle length", "days", 20, 45, "patient.pregnancy.cycle|patient.cycle", true); o["default"] = 28; return o; }
  var LEN_OPTS = [O("length", "نايم (طول)", "Lying (length)"), O("height", "واقف (طول)", "Standing (height)")];
  var URINE_OPTS = [O("neg", "سلبي", "Negative"), O("trace", "أثر", "Trace"), O("+", "+", "+"), O("++", "++", "++"), O("+++", "+++", "+++")];
  var ITEM_OPTS = [O(0, "خالص", "Not at all"), O(1, "كام يوم", "Several days"), O(2, "أكتر من نص الأيام", "More than half the days"), O(3, "تقريبًا كل يوم", "Nearly every day")];

  /* ---------------- result builders ---------------- */
  function OK(value, unit, text, b, details, extra) {
    return extend({ ok: true, missing: [], value: value, unit: unit || "", text: text || T("", ""), band: b || null, details: details || [] }, extra || {});
  }
  function FAIL(missing, text) { return { ok: false, missing: missing || [], value: null, unit: "", text: text || T("", ""), band: null, details: [] }; }

  /* ---------------- calculators ---------------- */
  var CATALOG = {}, FN = {};
  function C(id, ar, en, sp, inputs, output, sources, chart, fn, note) {
    CATALOG[id] = { ar: ar, en: en, sp: sp, inputs: inputs, output: output, sources: sources, chart: chart || null };
    if (note) CATALOG[id].note = note;
    FN[id] = fn;
  }
  function out(ar, en, unit) { return { ar: ar, en: en, unit: unit || "" }; }

  /* ===== Pediatrics ===== */
  function growthInputs() {
    return [SEX(), DOB(), MDATE(), WT(true), HT(true),
      SEL("lenMethod", "طريقة قياس الطول", "Length measured", LEN_OPTS, "vitals.lenMethod", true),
      N("hc", "محيط الراس", "Head circumference", "cm", 25, 60, "vitals.hc", true, { step: 0.1 }),
      N("gaWeeks", "عمر الحمل عند الولادة (أسابيع)", "Gestational age at birth (weeks)", "w", 22, 44, "patient.birth.gaWeeks", true),
      N("gaDays", "و أيام", "+ days", "d", 0, 6, "patient.birth.gaDays", true)];
  }
  /* shared growth engine: returns {ageMonths, corrected, list:[{ind,z,pct,restricted,band,y,x}], notes} */
  function growthAll(v) {
    var days = daysBetween(v.dob, v.date);
    if (days < 0) return { error: ["date"] };
    var corrected = false, ageDays = days, preDays = 0;
    if (v.gaWeeks != null && v.gaWeeks < 37 && days < 731) {
      preDays = 280 - (v.gaWeeks * 7 + (v.gaDays || 0));
      ageDays = Math.max(0, days - preDays); corrected = true;
    }
    var m = ageDays / 30.4375;
    if (m > 228) return { error: ["dob"], over: true };
    var segM = m < 24 ? "length" : "height", meas = v.lenMethod || segM, h = v.height;
    /* WHO: standing height reads about 0.7 cm less than recumbent length */
    if (h != null && meas !== segM) h = segM === "length" ? h + 0.7 : h - 0.7;
    var list = [];
    function add(ind, x, y, o) { var g = zOf(ind, v.sex, x, y, o); if (g) list.push({ ind: ind, z: g.z, pct: g.pct, restricted: g.restricted, band: growthBand(ind, g.z, m), x: x, y: y }); }
    if (v.weight != null && m <= 120) add("wfa", m, v.weight);
    if (h != null) add("lhfa", m, h, { measure: segM });
    if (v.weight != null && h != null) {
      if (m < 24 && h >= 45 && h <= 110) add("wfl", h, v.weight);
      if (m >= 24 && m <= 60 && h >= 65 && h <= 120) add("wfh", h, v.weight);
      add("bmi", m, v.weight / Math.pow(h / 100, 2), { measure: segM });
    }
    if (v.hc != null && m <= 60) add("hcfa", m, v.hc);
    return { ageMonths: m, ageDays: ageDays, chronoDays: days, corrected: corrected, preDays: preDays, list: list, adjusted: h !== v.height };
  }
  function worstOf(list) {
    var w = null;
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (!w || LV[g.band.level] > LV[w.band.level] || (LV[g.band.level] === LV[w.band.level] && Math.abs(g.z) > Math.abs(w.z))) w = g;
    }
    return w;
  }
  function growthDetail(g) {
    return det(IND[g.ind].ar + ": " + g.band.ar, IND[g.ind].en + ": " + g.band.en, "z " + fixed(g.z, 2) + " · P" + fx(g.pct, 1) + (g.restricted ? "*" : ""));
  }
  function ageText(days) {
    var mo = Math.floor(days / 30.4375), d = Math.round(days - mo * 30.4375);
    if (mo === 0) return T(arDays(days), days + " days");
    if (mo < 24) return T(arMonths(mo) + (d ? " و" + arDays(d) : ""), mo + " months" + (d ? " " + d + " days" : ""));
    var y = Math.floor(mo / 12), mm = mo - y * 12;
    return T(arCount(y, "سنة", "سنتين", "سنين", "سنة") + (mm ? " و" + arMonths(mm) : ""), y + " y" + (mm ? " " + mm + " m" : ""));
  }
  function growthRun(v) {
    if (!tables()) return FAIL([], T("جداول النمو مش متحملة", "Growth tables not loaded"));
    if (v.weight == null && v.height == null && v.hc == null) return FAIL(["weight", "height", "hc"]);
    var g = growthAll(v);
    if (g.error) return FAIL(g.error, g.over ? T("المنحنيات لحد 19 سنة", "Growth curves cover 0-19 years") : T("", ""));
    if (!g.list.length) return FAIL(["weight", "height", "hc"], T("القياسات برّه نطاق جداول منظمة الصحة العالمية", "Measurements are outside the WHO table range"));
    var w = worstOf(g.list), details = [], ind = {};
    for (var i = 0; i < g.list.length; i++) { details.push(growthDetail(g.list[i])); ind[g.list[i].ind] = g.list[i]; }
    var at = ageText(g.ageDays);
    details.push(det(g.corrected ? "السن المصحح المستخدم في الرسم" : "السن", g.corrected ? "Corrected age used for plotting" : "Age", fx(g.ageDays / 30.4375, 1) + " m"));
    if (g.adjusted) details.push(det("الطول اتعدّل 0.7 سم حسب طريقة القياس (قاعدة منظمة الصحة)", "Length/height adjusted by 0.7 cm for the measuring position (WHO rule)", "0.7 cm"));
    return OK(w.z, "z", T(IND[w.ind].ar + ": " + w.band.ar + " (z " + fixed(w.z, 2) + "، المئين " + fx(w.pct, 1) + ")",
      IND[w.ind].en + ": " + w.band.en + " (z " + fixed(w.z, 2) + ", P" + fx(w.pct, 1) + ")"), w.band, details,
      { indicators: ind, ageMonths: r(g.ageMonths, 2), corrected: g.corrected });
  }
  C("growth_who", "منحنيات النمو (منظمة الصحة العالمية)", "WHO growth charts", ["peds"], growthInputs(),
    out("الانحراف المعياري (z) والمئين", "z-score and percentile", "z"), [SRC.who_std, SRC.who_ref], "growth", growthRun,
    T("المبتسر يترسم بالسن المصحح لحد سنتين", "Preterm babies are plotted by corrected age until 24 months"));

  /* NICE NG75: a fall across >= 1 centile space (birth/baseline weight < 9th centile), >= 2 (9th-91st) or >= 3 (> 91st),
     or current weight below the 2nd centile. One centile space on the UK-WHO chart = 0.67 SD. */
  C("growth_alert", "تنبيه النمو (نزول على المنحنى)", "Growth alert (centile crossing)", ["peds"],
    growthInputs().concat([N("baseWeight", "أول وزن مسجل", "First recorded weight", "kg", 0.4, 300, "patient.birth.weight|vitals.weight[first]", true),
      DT("baseDate", "تاريخ أول وزن", "Date of first weight", "patient.dob|vitals.weight[first]@date", true)]),
    out("أسوأ مؤشر نمو", "Worst growth indicator", "z"), [SRC.who_std, SRC.nice_ng75], "growth",
    function (v) {
      var res = growthRun(v); if (!res.ok) return res;
      var fall = null, b = res.band, details = res.details.slice(), chrono = daysBetween(v.dob, v.date);
      var fromBirth = v.baseDate && v.baseDate === v.dob;
      if (v.weight != null && v.baseWeight != null && fromBirth && chrono <= 21) {
        /* NICE NG75 1.1: in the early days, judge weight loss from birth weight (concern at 10% or more;
           not back to birth weight by 3 weeks) — centile spaces are not used yet */
        var loss = (v.baseWeight - v.weight) / v.baseWeight * 100;
        details.push(det("النزول من وزن الولادة", "Loss from birth weight", fx(Math.max(0, loss), 1) + "%"));
        if (loss >= 10) b = worse(b, band("high", "نزل ١٠٪ أو أكتر من وزن الولادة: قيّم الرضاعة", "Lost 10% or more of birth weight: assess feeding"));
        else if (chrono >= 21 && v.weight < v.baseWeight) b = worse(b, band("watch", "لسه مرجعش لوزن الولادة عند ٣ أسابيع", "Not back to birth weight by 3 weeks"));
      } else if (v.weight != null && v.baseWeight != null && v.baseDate && v.baseDate < v.date) {
        var base = growthAll(extend(extend({}, v), { date: v.baseDate, weight: v.baseWeight, height: null, hc: null }));
        var now = res.indicators.wfa;
        var bz = base.list && base.list.length && base.list[0].ind === "wfa" ? base.list[0] : null;
        if (bz && now) {
          fall = (bz.z - now.z) / 0.67;
          var need = bz.z < -1.34 ? 1 : bz.z > 1.34 ? 3 : 2;
          details.push(det("نزول الوزن على المنحنى (مسافات مئينية)", "Weight fall (centile spaces)", fx(Math.max(0, fall), 1) + " / " + need));
          if (fall >= need) b = worse(b, band("high", "الوزن نازل على المنحنى، قيّم تأخر النمو", "Weight crossing down centiles: assess faltering growth"));
          else if (fall >= 1) b = worse(b, band("watch", "الوزن بدأ ينزل على المنحنى، تابع", "Weight drifting down: monitor"));
        }
      }
      var wfa = res.indicators.wfa;
      if (wfa && wfa.z < -2.05) b = worse(b, band("high", "الوزن تحت المئين التاني", "Weight below the 2nd centile"));
      res.band = b; res.details = details; res.fall = fall == null ? null : r(fall, 2);
      res.text = T(b.ar, b.en);
      return res;
    });

  C("dose_weight", "الجرعة بالوزن", "Dose by weight", ["peds"],
    [WT(), N("mgPerKg", "الجرعة لكل كيلو", "Dose per kg", "mg/kg", 0.001, 1000),
      N("dosesPerDay", "عدد الجرعات في اليوم", "Doses per day", "/day", 1, 12, null, true),
      N("maxDose", "أقصى جرعة للمرة", "Maximum single dose", "mg", 0.001, 100000, null, true),
      N("maxDaily", "أقصى جرعة في اليوم", "Maximum daily dose", "mg/day", 0.001, 100000, null, true),
      N("conc", "التركيز (مجم في 5 مل)", "Concentration (mg per 5 mL)", "mg/5 mL", 0.001, 100000, null, true)],
    out("الجرعة للمرة", "Dose per administration", "mg"), [SRC.bnfc, SRC.who_mfc], null,
    function (v) {
      var dose = v.weight * v.mgPerKg, capped = false, details = [], b = null;
      if (v.maxDose != null && dose > v.maxDose) { dose = v.maxDose; capped = true; }
      var perDay = v.dosesPerDay ? dose * v.dosesPerDay : null;
      if (perDay != null && v.maxDaily != null && perDay > v.maxDaily) { dose = v.maxDaily / v.dosesPerDay; perDay = v.maxDaily; capped = true; }
      details.push(det("الحساب", "Calculation", fx(v.weight, 2) + " kg × " + fx(v.mgPerKg, 3) + " mg/kg"));
      if (perDay != null) details.push(det("إجمالي اليوم", "Total per day", fx(perDay, 1) + " mg (" + fx(perDay / v.weight, 1) + " mg/kg/day)"));
      if (v.conc) details.push(det("الكمية للمرة", "Volume per dose", fx(dose / v.conc * 5, 1) + " mL"));
      if (capped) b = band("watch", "الجرعة اتحددت بالحد الأقصى اللي اتكتب", "Capped at the maximum entered");
      return OK(r(dose, 1), "mg", T(fx(dose, 1) + " مجم للمرة" + (v.conc ? " = " + fx(dose / v.conc * 5, 1) + " مل" : ""),
        fx(dose, 1) + " mg per dose" + (v.conc ? " = " + fx(dose / v.conc * 5, 1) + " mL" : "")), b, details);
    }, T("الحاسبة بتعمل الحساب بس، الجرعة لكل كيلو من الدكتور حسب المرجع", "Arithmetic only: the mg/kg dose comes from the doctor and the formulary"));

  C("fluids_hs", "السوائل اليومية (هوليداي-سيجار)", "Maintenance fluids (Holliday-Segar)", ["peds"], [WT()],
    out("معدل السوائل", "Maintenance rate", "mL/h"), [SRC.holliday, SRC.feld], null,
    function (v) {
      var w = v.weight;
      var day = Math.min(w, 10) * 100 + Math.max(0, Math.min(w, 20) - 10) * 50 + Math.max(0, w - 20) * 20;
      var hr = Math.min(w, 10) * 4 + Math.max(0, Math.min(w, 20) - 10) * 2 + Math.max(0, w - 20) * 1;
      return OK(r(hr, 1), "mL/h", T(fx(hr, 1) + " مل في الساعة (" + fx(day, 0) + " مل في اليوم)", fx(hr, 1) + " mL/h (" + fx(day, 0) + " mL/day)"), null,
        [det("في اليوم (100/50/20 مل لكل كيلو)", "Per day (100/50/20 mL/kg)", fx(day, 0) + " mL"),
          det("في الساعة (4-2-1)", "Per hour (4-2-1)", fx(hr, 1) + " mL/h"),
          det("محلول متعادل التركيز مع بوتاسيوم وجلوكوز (AAP 2018)", "Isotonic fluid with KCl and dextrose (AAP 2018)", "28 d - 18 y")]);
    }, T("سوائل صيانة بس، من غير العجز أو الفقد المستمر", "Maintenance only, excludes deficit and ongoing losses"));

  C("dehydration_who", "تقييم الجفاف وخطة المحلول", "Dehydration and ORS plan (WHO)", ["peds"],
    [SEL("condition", "الحالة العامة", "General condition", [O("well", "كويس ومنتبه", "Well, alert"), O("restless", "متضايق وعصبي", "Restless, irritable"), O("lethargic", "خامل أو مش واعي", "Lethargic or unconscious")]),
      SEL("eyes", "العينين", "Eyes", [O("normal", "طبيعية", "Normal"), O("sunken", "غايرة", "Sunken")]),
      SEL("thirst", "الشرب", "Thirst", [O("normal", "بيشرب عادي", "Drinks normally"), O("eager", "عطشان وبيشرب بلهفة", "Thirsty, drinks eagerly"), O("poor", "مش قادر يشرب أو بيشرب بالعافية", "Drinks poorly or not able")]),
      SEL("pinch", "قرصة الجلد", "Skin pinch", [O("quick", "بترجع بسرعة", "Goes back quickly"), O("slow", "بترجع ببطء", "Goes back slowly"), O("veryslow", "بترجع ببطء شديد (أكتر من ثانيتين)", "Very slowly (> 2 s)")]),
      WT(true), DOB()].map(function (x) { if (x.key === "dob") x.optional = true; return x; }).concat([TODAY()]),
    out("درجة الجفاف والخطة", "Dehydration class and plan", ""), [SRC.who_diar], null,
    function (v) {
      var sev = (v.condition === "lethargic") + (v.eyes === "sunken") + (v.thirst === "poor") + (v.pinch === "veryslow");
      var some = (v.condition === "restless") + (v.eyes === "sunken") + (v.thirst === "eager") + (v.pinch === "slow");
      var details = [], b, text, cls;
      if (sev >= 2) {
        cls = "C"; b = band("critical", "جفاف شديد - خطة ج", "Severe dehydration - Plan C");
        var infant = v.dob ? daysBetween(v.dob, v.date) < 365 : null;
        details.push(det("رينجر لاكتات في الوريد 100 مل لكل كيلو", "IV Ringer's lactate 100 mL/kg", v.weight ? fx(v.weight * 100, 0) + " mL" : "100 mL/kg"));
        if (infant !== false) details.push(det("أقل من سنة: 30 مل/كجم في ساعة، بعدها 70 مل/كجم في 5 ساعات", "Under 12 months: 30 mL/kg in 1 h, then 70 mL/kg in 5 h", v.weight ? fx(v.weight * 30, 0) + " + " + fx(v.weight * 70, 0) + " mL" : ""));
        if (infant !== true) details.push(det("سنة وأكبر: 30 مل/كجم في نص ساعة، بعدها 70 مل/كجم في ساعتين ونص", "12 months and older: 30 mL/kg in 30 min, then 70 mL/kg in 2.5 h", v.weight ? fx(v.weight * 30, 0) + " + " + fx(v.weight * 70, 0) + " mL" : ""));
        text = T("جفاف شديد: محلول في الوريد فورًا", "Severe dehydration: IV fluids now");
      } else if (some >= 2) {
        cls = "B"; b = band("high", "جفاف متوسط - خطة ب", "Some dehydration - Plan B");
        details.push(det("محلول الجفاف بالفم 75 مل لكل كيلو على 4 ساعات، وبعدها إعادة تقييم", "ORS 75 mL/kg over 4 h, then reassess", v.weight ? fx(v.weight * 75, 0) + " mL" : "75 mL/kg"));
        text = v.weight ? T("محلول جفاف " + fx(v.weight * 75, 0) + " مل على 4 ساعات", "ORS " + fx(v.weight * 75, 0) + " mL over 4 h") : T("محلول جفاف 75 مل لكل كيلو على 4 ساعات", "ORS 75 mL/kg over 4 h");
      } else {
        cls = "A"; b = band("ok", "مفيش جفاف واضح - خطة أ", "No dehydration - Plan A");
        details.push(det("محلول في البيت بعد كل مرة إسهال", "Home ORS after each loose stool", "Plan A"));
        text = T("مفيش جفاف واضح: خطة أ في البيت", "No dehydration: Plan A at home");
      }
      details.push(det("علامات شديدة / متوسطة", "Severe / some signs", sev + " / " + some));
      return OK(cls, "", text, b, details, { plan: cls });
    });

  C("corrected_age", "السن المصحح للمبتسرين", "Corrected age (prematurity)", ["peds"],
    [DOB(), N("gaWeeks", "عمر الحمل عند الولادة (أسابيع)", "Gestational age at birth (weeks)", "w", 22, 44, "patient.birth.gaWeeks"),
      N("gaDays", "و أيام", "+ days", "d", 0, 6, "patient.birth.gaDays", true), TODAY()],
    out("السن المصحح", "Corrected age", "weeks"), [SRC.engle], null,
    function (v) {
      var chrono = daysBetween(v.dob, v.date); if (chrono < 0) return FAIL(["date"]);
      var gaBirth = v.gaWeeks * 7 + (v.gaDays || 0), pre = 280 - gaBirth;
      var pma = gaBirth + chrono, pw = Math.floor(pma / 7);
      var details = [det("السن الفعلي", "Chronological age", ageText(chrono).en),
        det("عمر ما بعد الحمل (PMA)", "Postmenstrual age", pw + "+" + (pma - pw * 7) + " w")];
      if (gaBirth >= 259) return OK(r(chrono / 7, 1), "weeks", T("اتولد في ميعاده، مفيش تصحيح", "Born at term, no correction needed"), band("ok", "مش محتاج تصحيح", "No correction"), details);
      var corr = chrono - pre;
      if (chrono >= 731) return OK(r(chrono / 7, 1), "weeks", T("عدّى سنتين: استخدم السن الفعلي", "Past 24 months: use chronological age"), band("ok", "السن الفعلي", "Chronological age"), details);
      if (corr < 0) {
        var cw = Math.floor(-corr / 7);
        return OK(r(corr / 7, 1), "weeks", T("لسه قبل ميعاد الولادة الأصلي بـ " + arWeeks(cw) + (-corr - cw * 7 ? " و" + arDays(-corr - cw * 7) : ""), "Still " + cw + "+" + (-corr - cw * 7) + " weeks before term-equivalent age"),
          band("watch", "قبل ميعاد الولادة الأصلي", "Before term-equivalent age"), details);
      }
      var at = ageText(corr);
      details.unshift(det("السن المصحح", "Corrected age", at.en));
      return OK(r(corr / 7, 1), "weeks", T("السن المصحح " + at.ar + " (الفعلي " + ageText(chrono).ar + ")", "Corrected age " + at.en + " (chronological " + ageText(chrono).en + ")"),
        band("watch", "استخدم السن المصحح للنمو والتطور لحد سنتين", "Use corrected age for growth and milestones until 24 months"), details, { correctedDays: corr, chronoDays: chrono });
    });

  C("midparental_height", "الطول المتوقع من طول الأب والأم", "Mid-parental target height", ["peds"],
    [SEX(), N("fatherHeight", "طول الأب", "Father's height", "cm", 120, 230, "patient.parents.fatherHeight"),
      N("motherHeight", "طول الأم", "Mother's height", "cm", 110, 220, "patient.parents.motherHeight")],
    out("الطول المتوقع", "Target height", "cm"), [SRC.tanner], null,
    function (v) {
      var t = (v.fatherHeight + v.motherHeight + (v.sex === "F" ? -13 : 13)) / 2;
      return OK(r(t, 1), "cm", T("الطول المتوقع " + fx(t, 1) + " سم (من " + fx(t - 8.5, 1) + " لـ " + fx(t + 8.5, 1) + ")", "Target " + fx(t, 1) + " cm (" + fx(t - 8.5, 1) + "-" + fx(t + 8.5, 1) + ")"), null,
        [det("المدى المتوقع (±8.5 سم)", "Target range (±8.5 cm)", fx(t - 8.5, 1) + " - " + fx(t + 8.5, 1) + " cm"),
          det(v.sex === "F" ? "البنت: (الأب + الأم − 13) ÷ 2" : "الولد: (الأب + الأم + 13) ÷ 2", v.sex === "F" ? "Girls: (father + mother − 13) / 2" : "Boys: (father + mother + 13) / 2", "")],
        { lo: r(t - 8.5, 1), hi: r(t + 8.5, 1) });
    });

  /* ===== OB/GYN ===== */
  function pregInputs(withCrl) {
    var a = [LMP(withCrl), CYCLE()];
    if (withCrl) a.push(N("crl", "طول الجنين CRL", "Crown-rump length (CRL)", "mm", 1, 100, "patient.pregnancy.crl.mm", true),
      DT("scanDate", "تاريخ السونار", "Scan date", "patient.pregnancy.crl.date", true));
    a.push(TODAY());
    return a;
  }
  function needDating(v) { return !v.lmp && !(v.crl != null && v.scanDate); }
  C("preg_dating", "عمر الحمل وميعاد الولادة", "Gestational age and due date", ["gyn"], pregInputs(true),
    out("ميعاد الولادة المتوقع", "Estimated due date", ""), [SRC.acog700, SRC.robinson], null,
    function (v) {
      if (needDating(v)) return FAIL(["lmp"]);
      if (v.crl != null && v.crl > 84 && !v.lmp) return FAIL(["crl"], T("CRL أكبر من 84 مم، استخدم مقاسات تانية", "CRL above 84 mm: date by other biometry"));
      var d = dating(v, v.date), best = d.best, details = [], b = null;
      if (!best) return FAIL(["lmp"]);
      if (d.lmp) details.push(det("بآخر دورة: عمر الحمل / الولادة", "By LMP: GA / EDD", d.lmp.gaWeeks + "+" + d.lmp.gaDays + " · " + d.lmp.edd));
      if (d.us) {
        var uw = Math.floor(d.usAtScan / 7), ud = Math.floor(d.usAtScan - uw * 7);
        details.push(det("بالسونار (CRL " + fx(v.crl, 1) + " مم) يوم السونار", "By ultrasound (CRL " + fx(v.crl, 1) + " mm) at scan", uw + "+" + ud + " · " + d.us.edd));
      }
      if (v.crl != null && v.crl > 84) details.push(det("CRL أكبر من 84 مم: مش مستخدم في التأريخ", "CRL above 84 mm: not used for dating", fx(v.crl, 0) + " mm"));
      if (d.diff != null) details.push(det("الفرق بين السونار وآخر دورة (الحد " + d.limit + " أيام)", "US vs LMP difference (limit " + d.limit + " days)", (d.diff > 0 ? "+" : "") + d.diff + " d"));
      if (d.method === "redated") b = band("watch", "الفرق كبير: اعتمد ميعاد السونار", "Difference above limit: use the ultrasound dates");
      else if (d.method === "lmp" && d.us) b = band("ok", "السونار متوافق مع آخر دورة", "Ultrasound agrees with LMP");
      var ga = gaText(best.gaWeeks, best.gaDays), dt = dateText(best.edd);
      return OK(best.edd, "", T(ga.ar + " - الولادة " + dt.ar, ga.en + " - due " + dt.en), b, details,
        { edd: best.edd, gaWeeks: best.gaWeeks, gaDays: best.gaDays, trimester: best.trimester, method: d.method });
    });

  var TRI = [null, T("التلت الأول", "1st trimester"), T("التلت التاني", "2nd trimester"), T("التلت التالت", "3rd trimester")];
  C("preg_today", "الحوامل النهارده", "Pregnancies today", ["gyn"], pregInputs(true),
    out("عمر الحمل", "Gestational age", "weeks"), [SRC.acog700], null,
    function (v) {
      if (needDating(v)) return FAIL(["lmp"]);
      var g = gaOf(v, v.date); if (!g) return FAIL(["lmp"]);
      var left = daysBetween(v.date, g.edd), tri = TRI[g.trimester], b = band("ok", tri.ar, tri.en), ga = gaText(g.gaWeeks, g.gaDays);
      /* ACOG CO 579 term definitions: late term 41+0 - 41+6, post-term from 42+0 */
      if (g.gaTotalDays >= 294) b = band("critical", "تعدّت 42 أسبوع", "Post-term (42 weeks or more)");
      else if (g.gaTotalDays >= 287) b = band("high", "تعدّت 41 أسبوع", "Late term (41 weeks or more)");
      else if (g.gaTotalDays < 0) return FAIL(["lmp"]);
      return OK(r(g.gaTotalDays / 7, 1), "weeks", T(ga.ar + " - " + tri.ar, ga.en + " - " + tri.en), b,
        [det("ميعاد الولادة", "Due date", g.edd), det("فاضل على الولادة", "Days to due date", left + " d")],
        { gaWeeks: g.gaWeeks, gaDays: g.gaDays, trimester: g.trimester, edd: g.edd });
    });

  /* IOM 2009 Table S-1 (singleton): total gain and 2nd/3rd-trimester weekly rate by pre-pregnancy BMI; twins: provisional totals */
  var IOM = [
    { max: 18.5, ar: "نحافة", en: "Underweight", total: [12.5, 18], rate: [0.44, 0.58], twins: null },
    { max: 25, ar: "وزن طبيعي", en: "Normal weight", total: [11.5, 16], rate: [0.35, 0.5], twins: [17, 25] },
    { max: 30, ar: "زيادة وزن", en: "Overweight", total: [7, 11.5], rate: [0.23, 0.33], twins: [14, 23] },
    { max: null, ar: "سمنة", en: "Obese", total: [5, 9], rate: [0.17, 0.27], twins: [11, 19] }
  ];
  function iomRow(bmi) { for (var i = 0; i < IOM.length; i++) if (IOM[i].max === null || bmi < IOM[i].max) return IOM[i]; return null; }
  C("preg_weight_gain_iom", "زيادة الوزن في الحمل", "Pregnancy weight gain (IOM 2009)", ["gyn"],
    [N("prePregWeight", "الوزن قبل الحمل", "Pre-pregnancy weight", "kg", 30, 250, "patient.pregnancy.prePregWeight"),
      N("height", "الطول", "Height", "cm", 120, 220, "patient.pregnancy.height|vitals.height"),
      WT(), LMP(), CYCLE(), BOOL("twins", "حمل توأم", "Twin pregnancy", "patient.pregnancy.twins"), TODAY()],
    out("الزيادة لحد دلوقتي", "Gain so far", "kg"), [SRC.iom], "series",
    function (v) {
      var bmi = v.prePregWeight / Math.pow(v.height / 100, 2), row = iomRow(bmi), gain = v.weight - v.prePregWeight;
      var g = fromLmp(v.lmp, v.date, v.cycle), wk = g.gaTotalDays / 7, details = [], b = null, lo = null, hi = null;
      details.push(det("مؤشر الكتلة قبل الحمل: " + row.ar, "Pre-pregnancy BMI: " + row.en, fx(bmi, 1)));
      var total = v.twins ? row.twins : row.total;
      if (total) details.push(det(v.twins ? "الزيادة الكلية (توأم، مبدئي)" : "الزيادة الكلية المستهدفة", v.twins ? "Total target (twins, provisional)" : "Total target", total[0] + " - " + total[1] + " kg"));
      else details.push(det("مفيش توصية لتوأم مع النحافة", "No twin guidance for underweight", "-"));
      if (!v.twins && wk > 0) {
        /* first trimester 0.5-2 kg (prorated linearly up to 13 w), then the weekly 2nd/3rd-trimester rate */
        if (wk <= 13) { lo = 0.5 * wk / 13; hi = 2 * wk / 13; }
        else { lo = 0.5 + row.rate[0] * (wk - 13); hi = 2 + row.rate[1] * (wk - 13); }
        lo = Math.min(lo, row.total[1]); hi = Math.min(hi, row.total[1]);
        details.push(det("المتوقع عند " + g.gaWeeks + " أسبوع", "Expected at " + g.gaWeeks + " weeks", fx(lo, 1) + " - " + fx(hi, 1) + " kg"));
        details.push(det("المعدل الأسبوعي في التلت التاني والتالت", "Weekly rate, 2nd and 3rd trimester", row.rate[0] + " - " + row.rate[1] + " kg/w"));
        if (gain < lo) b = band("watch", "أقل من المتوقع لعمر الحمل", "Below the expected range for GA");
        else if (gain > hi) b = band("watch", "أعلى من المتوقع لعمر الحمل", "Above the expected range for GA");
        else b = band("ok", "في المدى المتوقع", "Within the expected range");
      }
      return OK(r(gain, 1), "kg", T("زادت " + fx(gain, 1) + " كجم" + (lo != null ? " (المتوقع " + fx(lo, 1) + "-" + fx(hi, 1) + ")" : ""),
        "Gained " + fx(gain, 1) + " kg" + (lo != null ? " (expected " + fx(lo, 1) + "-" + fx(hi, 1) + ")" : "")), b, details,
        { bmi: r(bmi, 1), expected: lo != null ? [r(lo, 1), r(hi, 1)] : null, total: total, rate: v.twins ? null : row.rate });
    });

  /* From 24 w, SFH in cm ~ GA in weeks; a difference above 2 cm (or a static serial trend) prompts a growth scan.
     verify: the 2 cm limit is the clinical convention behind NICE NG201 / RCOG GTG 31 serial plotting, not a single published cut-off. */
  C("sfh_ga", "ارتفاع الرحم مقابل عمر الحمل", "Fundal height vs gestational age", ["gyn"],
    [N("sfh", "ارتفاع الرحم", "Fundal height (SFH)", "cm", 5, 50, "vitals.sfh"), LMP(), CYCLE(), TODAY()],
    out("الفرق عن عمر الحمل", "Difference from GA", "cm"), [SRC.ng201, SRC.rcog31], "series",
    function (v) {
      var g = fromLmp(v.lmp, v.date, v.cycle), wk = g.gaTotalDays / 7, diff = v.sfh - wk, b;
      var details = [det("عمر الحمل", "Gestational age", g.gaWeeks + "+" + g.gaDays), det("المدى المتوقع", "Expected range", fx(wk - 2, 1) + " - " + fx(wk + 2, 1) + " cm")];
      if (g.gaWeeks < 24) return OK(r(diff, 1), "cm", T("القياس بيبدأ من 24 أسبوع", "Measured from 24 weeks"), null, details);
      if (diff < -2) b = band("high", "أصغر من عمر الحمل، فكّر في سونار نمو", "Small for dates: consider a growth scan");
      else if (diff > 2) b = band("watch", "أكبر من عمر الحمل، فكّر في سونار", "Large for dates: consider a scan");
      else b = band("ok", "متوافق مع عمر الحمل", "Consistent with dates");
      return OK(r(diff, 1), "cm", T(fx(v.sfh, 1) + " سم عند " + g.gaWeeks + " أسبوع (" + signed(diff, 1) + ")", fx(v.sfh, 1) + " cm at " + g.gaWeeks + " weeks (" + signed(diff, 1) + ")"), b, details, { gaWeeks: g.gaWeeks });
    });

  C("preg_bp_flag", "الضغط في الحمل وإنذار التسمم", "Antenatal BP / pre-eclampsia flag", ["gyn"],
    [SBP(), DBP(), SEL("urineProt", "زلال في البول", "Urine protein (dipstick)", URINE_OPTS, "vitals.urineProt", true),
      BOOL("severeSx", "صداع شديد أو زغللة أو ألم أعلى البطن", "Severe headache, visual change or epigastric pain"), LMP(true), CYCLE(), TODAY()],
    out("تصنيف الضغط في الحمل", "Antenatal BP class", "mmHg"), [SRC.acog222], "series",
    function (v) {
      var g = v.lmp ? fromLmp(v.lmp, v.date, v.cycle) : null, after20 = g ? g.gaWeeks >= 20 : true;
      var high = v.sbp >= 140 || v.dbp >= 90, severe = v.sbp >= 160 || v.dbp >= 110;
      var p = v.urineProt, protein = p === "++" || p === "+++", someProt = p === "+" || p === "trace";
      var b, details = [];
      if (g) details.push(det("عمر الحمل", "Gestational age", g.gaWeeks + "+" + g.gaDays));
      if (severe) b = band("critical", "ضغط شديد (160/110 أو أعلى) - محتاج تدخل فوري", "Severe-range BP (160/110 or more) - act now");
      else if (high && (protein || v.severeSx) && after20) b = band("critical", "يشتبه في تسمم حمل", "Suspected pre-eclampsia");
      else if (high) b = band("high", after20 ? "ضغط حمل (140/90 أو أعلى) - أكّد بقياس تاني بعد 4 ساعات" : "ضغط قبل 20 أسبوع - غالبًا ضغط مزمن", after20 ? "Gestational hypertension range (140/90+) - confirm 4 h apart" : "Raised before 20 weeks - likely chronic hypertension");
      else if (v.severeSx) b = band("high", "أعراض خطيرة مع ضغط طبيعي - قيّم", "Warning symptoms with normal BP - assess");
      else b = band("ok", "الضغط أقل من 140/90", "BP below 140/90");
      if (someProt && high) details.push(det("زلال + أو أثر: أكّد بتحليل كمي", "Protein trace/+ : confirm with a quantitative test", p));
      if (protein) details.push(det("زلال ++ أو أكتر", "Proteinuria 2+ or more", p));
      return OK(v.sbp + "/" + v.dbp, "mmHg", T(v.sbp + "/" + v.dbp + " - " + b.ar, v.sbp + "/" + v.dbp + " - " + b.en), b, details);
    });

  C("ogtt_who2013", "منحنى السكر في الحمل (75 جم)", "75 g OGTT in pregnancy (WHO 2013)", ["gyn"],
    [N("fasting", "صايم", "Fasting", "mg/dL", 20, 600, "labs.ogtt0|labs.fbs", true), N("h1", "بعد ساعة", "1 hour", "mg/dL", 20, 800, "labs.ogtt1", true),
      N("h2", "بعد ساعتين", "2 hours", "mg/dL", 20, 800, "labs.ogtt2", true)],
    out("نتيجة المنحنى", "OGTT result", "mg/dL"), [SRC.who_gdm], null,
    function (v) {
      if (v.fasting == null && v.h1 == null && v.h2 == null) return FAIL(["fasting", "h1", "h2"]);
      var dip = (v.fasting != null && v.fasting >= 126) || (v.h2 != null && v.h2 >= 200);
      var hits = [], details = [];
      function chk(val, lim, ar, en) { if (val == null) return; var hit = val >= lim; if (hit) hits.push(en); details.push(det(ar + " (الحد " + lim + ")", en + " (limit " + lim + ")", val + " mg/dL = " + fx(val / 18, 1) + " mmol/L" + (hit ? " ▲" : ""))); }
      chk(v.fasting, 92, "صايم", "Fasting"); chk(v.h1, 180, "بعد ساعة", "1 h"); chk(v.h2, 153, "بعد ساعتين", "2 h");
      var b = dip ? band("critical", "سكر في الحمل بمستوى السكر العادي (Diabetes in pregnancy)", "Diabetes in pregnancy")
        : hits.length ? band("high", "سكر حمل", "Gestational diabetes") : band("ok", "طبيعي", "Normal");
      return OK(hits.length + (dip ? 1 : 0), "", T(b.ar, b.en), b, details);
    }, T("قيمة واحدة بس فوق الحد تكفي للتشخيص", "One value at or above the threshold is enough"));

  var BISHOP = [
    ["dilation", "الاتساع", "Dilation", [O(0, "مقفول", "Closed"), O(1, "1-2 سم", "1-2 cm"), O(2, "3-4 سم", "3-4 cm"), O(3, "5 سم أو أكتر", "5 cm or more")]],
    ["effacement", "الامّحاء", "Effacement", [O(0, "0-30%", "0-30%"), O(1, "40-50%", "40-50%"), O(2, "60-70%", "60-70%"), O(3, "80% أو أكتر", "80% or more")]],
    ["station", "مستوى الراس", "Station", [O(0, "-3", "-3"), O(1, "-2", "-2"), O(2, "-1 أو 0", "-1 or 0"), O(3, "+1 أو +2", "+1 or +2")]],
    ["consistency", "قوام عنق الرحم", "Consistency", [O(0, "جامد", "Firm"), O(1, "متوسط", "Medium"), O(2, "طري", "Soft")]],
    ["position", "اتجاه عنق الرحم", "Position", [O(0, "لورا", "Posterior"), O(1, "في النص", "Mid"), O(2, "لقدام", "Anterior")]]
  ];
  C("bishop", "مؤشر بيشوب", "Bishop score", ["gyn"],
    BISHOP.map(function (b) { return SEL(b[0], b[1], b[2], b[3]); }),
    out("مجموع النقط", "Total", "/13"), [SRC.bishop, SRC.bishop_sp], null,
    function (v) {
      var s = 0, details = [];
      for (var i = 0; i < BISHOP.length; i++) { s += +v[BISHOP[i][0]]; details.push(det(BISHOP[i][1], BISHOP[i][2], String(v[BISHOP[i][0]]))); }
      var b = s >= 8 ? band("ok", "عنق الرحم مهيأ للطلق الصناعي", "Favourable cervix for induction")
        : s <= 6 ? band("watch", "مش مهيأ - غالبًا محتاج تهيئة", "Unfavourable - ripening usually considered")
          : band("watch", "في المنطقة الوسط", "Intermediate");
      return OK(s, "/13", T("بيشوب " + s + " - " + b.ar, "Bishop " + s + " - " + b.en), b, details);
    });

  C("ovulation", "حاسبة التبويض وأيام الخصوبة", "Ovulation and fertile window", ["gyn"],
    [LMP(), CYCLE(), TODAY()],
    out("ميعاد التبويض المتوقع", "Estimated ovulation", ""), [SRC.wilcox], null,
    function (v) {
      var c = v.cycle || 28, start = v.lmp, n = 0;
      var gap = daysBetween(start, v.date);
      if (gap > c) { n = Math.floor(gap / c); start = addDays(v.lmp, n * c); }
      var ov = addDays(start, c - 14), from = addDays(ov, -5), next = addDays(start, c);
      var b = c < 21 || c > 35 ? band("watch", "الدورة مش منتظمة، التقدير مش دقيق - فكّر في تقييم تكيس", "Irregular cycle: estimate unreliable - consider PCOS check") : null;
      var t = dateText(ov), f = dateText(from);
      return OK(ov, "", T("التبويض حوالي " + t.ar + "، الخصوبة من " + f.ar, "Ovulation around " + t.en + ", fertile from " + f.en), b,
        [det("أيام الخصوبة", "Fertile window", from + " → " + ov), det("الدورة الجاية المتوقعة", "Next period expected", next),
          n ? det("محسوب للدورة الحالية (بعد " + n + " دورة)", "Projected to the current cycle (" + n + " cycles on)", start) : det("بداية الدورة", "Cycle start", start)],
        { ovulation: ov, fertileFrom: from, fertileTo: ov, nextPeriod: next });
    }, T("تقدير بس، ومش وسيلة منع حمل", "Estimate only, not a contraceptive method"));

  C("pcos_checklist", "قائمة تشخيص تكيس المبايض", "PCOS diagnostic checklist", ["gyn"],
    [BOOL("irregular", "الدورة مش منتظمة (حسب السنين من أول دورة)", "Irregular cycles (by years since menarche)"),
      N("cycle", "متوسط طول الدورة", "Average cycle length", "days", 10, 180, "patient.cycle", true),
      BOOL("hyperandrogenism", "علامات هرمون ذكورة (شعر زايد، حب شباب) أو تحليل عالي", "Clinical or biochemical hyperandrogenism"),
      BOOL("pcom", "شكل تكيس في السونار (20 حويصلة أو أكتر) أو AMH عالي", "Polycystic ovarian morphology on US (>= 20 follicles) or high AMH"),
      N("menarcheYears", "سنين من أول دورة", "Years since menarche", "y", 0, 50, null, true),
      BOOL("excluded", "استبعاد الأسباب التانية (غدة، برولاكتين...)", "Other causes excluded (thyroid, prolactin, ...)")],
    out("عدد المعايير", "Criteria met", "/3"), [SRC.teede], null,
    function (v) {
      /* Teede 2023: < 1 y after menarche = normal transition; 1 to < 3 y: < 21 or > 45 days; >= 3 y: < 21 or > 35 days;
         any single cycle > 90 days counts after the first year */
      var my = v.menarcheYears, early = my != null && my < 1, upper = my != null && my < 3 ? 45 : 35;
      var irr = !early && (v.irregular || (v.cycle != null && (v.cycle < 21 || v.cycle > upper)));
      var teen = my != null && my < 8, useUs = !teen;
      var n = (irr ? 1 : 0) + (v.hyperandrogenism ? 1 : 0) + (v.pcom && useUs ? 1 : 0), b, details = [];
      details.push(det("اضطراب التبويض", "Ovulatory dysfunction", irr ? "✓" : "—"));
      if (early) details.push(det("أول سنة بعد أول دورة: عدم الانتظام طبيعي ومش بيتقيّم", "First year after menarche: irregular cycles are normal and not assessed", ""));
      else if (my != null && my < 3) details.push(det("من سنة لـ3 سنين بعد أول دورة: غير منتظمة لو أقل من 21 أو أكتر من 45 يوم", "1 to < 3 years after menarche: irregular if < 21 or > 45 days", ""));
      details.push(det("زيادة هرمون الذكورة", "Hyperandrogenism", v.hyperandrogenism ? "✓" : "—"));
      details.push(det(useUs ? "تكيس في السونار / AMH" : "السونار وAMH مش بيستخدموا أول 8 سنين بعد أول دورة", useUs ? "PCOM / AMH" : "US/AMH not used within 8 years of menarche", v.pcom && useUs ? "✓" : "—"));
      if (irr && v.hyperandrogenism) details.push(det("دورة مش منتظمة + هرمون ذكورة: مش محتاج سونار أو AMH", "Irregular cycles + hyperandrogenism: no US/AMH needed", ""));
      if (teen) {
        b = irr && v.hyperandrogenism ? band("high", "مستوفية المعايير (مراهقة)", "Criteria met (adolescent)") : (irr || v.hyperandrogenism) ? band("watch", "معرضة للتكيس - تابع", "At risk - re-evaluate later") : band("ok", "مش مستوفية المعايير", "Criteria not met");
      } else b = n >= 2 ? band("high", "مستوفية معايير التكيس (2 من 3)", "Meets PCOS criteria (2 of 3)") : n === 1 ? band("watch", "معيار واحد بس", "One criterion only") : band("ok", "مش مستوفية المعايير", "Criteria not met");
      if (n >= 2 && !v.excluded) details.push(det("لازم استبعاد الأسباب التانية قبل التشخيص", "Exclude other causes before diagnosis", "!"));
      return OK(n, "/3", T(b.ar, b.en), b, details);
    });

  /* ===== Internal medicine / cardiology ===== */
  C("bmi_bsa", "مؤشر كتلة الجسم ومساحة سطح الجسم", "BMI and body surface area", ["im", "nutrition"], [WT(), HT()],
    out("مؤشر كتلة الجسم", "BMI", "kg/m²"), [SRC.who_bmi, SRC.mosteller], null,
    function (v) {
      var bmi = v.weight / Math.pow(v.height / 100, 2), bsa = Math.sqrt(v.height * v.weight / 3600);
      var b = pick(bmi, [[18.5, "watch", "نحافة", "Underweight"], [25, "ok", "طبيعي", "Normal"], [30, "watch", "زيادة وزن", "Overweight"],
        [35, "high", "سمنة درجة أولى", "Obesity class I"], [40, "high", "سمنة درجة تانية", "Obesity class II"], [null, "critical", "سمنة درجة تالتة", "Obesity class III"]]);
      return OK(r(bmi, 1), "kg/m²", T("BMI " + fx(bmi, 1) + " - " + b.ar, "BMI " + fx(bmi, 1) + " - " + b.en), b,
        [det("مساحة سطح الجسم (Mosteller)", "Body surface area (Mosteller)", fx(bsa, 2) + " m²")], { bsa: r(bsa, 2) });
    }, T("للأطفال استخدم مؤشر الكتلة بالنسبة للسن", "For children use BMI-for-age"));

  function bpEsh(s, d) {
    var cs = s >= 180 ? 5 : s >= 160 ? 4 : s >= 140 ? 3 : s >= 130 ? 2 : s >= 120 ? 1 : 0;
    var cd = d >= 110 ? 5 : d >= 100 ? 4 : d >= 90 ? 3 : d >= 85 ? 2 : d >= 80 ? 1 : 0;
    var c = Math.max(cs, cd);
    var L = [["ok", "مثالي", "Optimal"], ["ok", "طبيعي", "Normal"], ["watch", "طبيعي مرتفع", "High-normal"], ["high", "ضغط عالي درجة أولى", "Grade 1 hypertension"],
      ["high", "ضغط عالي درجة تانية", "Grade 2 hypertension"], ["critical", "ضغط عالي درجة تالتة", "Grade 3 hypertension"]][c];
    var b = band(L[0], L[1], L[2]);
    if (s >= 140 && d < 90) { b.ar += " (انقباضي فقط)"; b.en += " (isolated systolic)"; }
    return b;
  }
  function bpAcc(s, d) {
    if (s > 180 || d > 120) return band("critical", "ضغط عالي جدًا - محتاج تقييم فوري", "Severe - assess for hypertensive crisis");
    if (s >= 140 || d >= 90) return band("high", "ضغط عالي - مرحلة تانية", "Stage 2 hypertension");
    if (s >= 130 || d >= 80) return band("high", "ضغط عالي - مرحلة أولى", "Stage 1 hypertension");
    if (s >= 120) return band("watch", "مرتفع قليلًا", "Elevated");
    return band("ok", "طبيعي", "Normal");
  }
  C("bp_category", "تصنيف ضغط الدم", "Blood pressure category", ["im", "cardio"],
    [SBP(), DBP(), SEL("guideline", "المرجع", "Guideline", [O("esh", "الأوروبي ESH 2023", "ESH 2023"), O("acc", "الأمريكي ACC/AHA 2017", "ACC/AHA 2017")], null, true, "esh")],
    out("تصنيف الضغط", "BP category", "mmHg"), [SRC.esh2023, SRC.accaha_bp], null,
    function (v, opts) {
      var g = (opts && opts.guideline) || v.guideline || "esh"; if (g === "ACC/AHA 2017" || g === "accaha") g = "acc";
      var b = g === "acc" ? bpAcc(v.sbp, v.dbp) : bpEsh(v.sbp, v.dbp);
      return OK(v.sbp + "/" + v.dbp, "mmHg", T(v.sbp + "/" + v.dbp + " - " + b.ar, v.sbp + "/" + v.dbp + " - " + b.en), b,
        [det("المرجع", "Guideline", g === "acc" ? "ACC/AHA 2017" : "ESH 2023"), det("التشخيص بمتوسط قراءتين أو أكتر في أكتر من زيارة", "Diagnose on the mean of 2+ readings on 2+ visits", "")], { guideline: g });
    });

  function egfr(scr, age, sex) {
    var k = sex === "F" ? 0.7 : 0.9, a = sex === "F" ? -0.241 : -0.302;
    return 142 * Math.pow(Math.min(scr / k, 1), a) * Math.pow(Math.max(scr / k, 1), -1.2) * Math.pow(0.9938, age) * (sex === "F" ? 1.012 : 1);
  }
  function gStage(e) {
    return pick(e, [[15, "critical", "G5 فشل كلوي", "G5 kidney failure"], [30, "critical", "G4 نقص شديد", "G4 severely decreased"],
      [45, "high", "G3b نقص متوسط لشديد", "G3b moderately to severely decreased"], [60, "high", "G3a نقص بسيط لمتوسط", "G3a mildly to moderately decreased"],
      [90, "watch", "G2 نقص بسيط", "G2 mildly decreased"], [null, "ok", "G1 طبيعي أو عالي", "G1 normal or high"]]);
  }
  C("egfr_ckdepi2021", "معدل الترشيح الكلوي eGFR", "eGFR (CKD-EPI 2021, race-free)", ["im", "nephro"],
    [N("scr", "الكرياتينين", "Serum creatinine", "mg/dL", 0.1, 20, "labs.creatinine", false, { step: 0.01 }), AGE(18, 120), SEX()],
    out("معدل الترشيح", "eGFR", "mL/min/1.73m²"), [SRC.ckdepi, SRC.kdigo], "series",
    function (v) {
      var e = egfr(v.scr, v.age, v.sex), b = gStage(e);
      return OK(Math.round(e), "mL/min/1.73m²", T("eGFR " + Math.round(e) + " - " + b.ar, "eGFR " + Math.round(e) + " - " + b.en), b,
        [det("لازم يستمر أكتر من 3 شهور عشان يتشخص مرض كلى مزمن", "CKD needs abnormality for more than 3 months", "")]);
    }, T("مش مناسب في الفشل الكلوي الحاد أو الحمل", "Not valid in AKI or pregnancy"));

  C("fib4", "مؤشر تليف الكبد FIB-4", "FIB-4 liver fibrosis index", ["im"],
    [AGE(18, 120), N("ast", "AST", "AST", "U/L", 1, 5000, "labs.ast"), N("alt", "ALT", "ALT", "U/L", 1, 5000, "labs.alt"),
      N("plt", "الصفائح", "Platelets", "×10³/µL", 1, 2000, "labs.plt")],
    out("FIB-4", "FIB-4", ""), [SRC.fib4, SRC.shah, SRC.mcpherson], null,
    function (v) {
      var f = (v.age * v.ast) / (v.plt * Math.sqrt(v.alt)), low = v.age > 65 ? 2.0 : 1.3;
      var b = f < low ? band("ok", "احتمال تليف متقدم ضعيف", "Low risk of advanced fibrosis") : f < 2.67 ? band("watch", "غير حاسم - يُفضّل فيبروسكان", "Indeterminate - consider elastography") : band("high", "احتمال تليف متقدم عالي", "High risk of advanced fibrosis");
      return OK(r(f, 2), "", T("FIB-4 " + fixed(f, 2) + " - " + b.ar, "FIB-4 " + fixed(f, 2) + " - " + b.en), b,
        [det("الحد الأدنى المستخدم" + (v.age > 65 ? " (فوق 65 سنة)" : ""), "Lower cut-off used" + (v.age > 65 ? " (over 65)" : ""), String(low)), det("الحد الأعلى", "Upper cut-off", "2.67")]);
    }, T("أقل دقة تحت 35 سنة", "Less reliable under 35 years"));

  C("ldl_friedewald", "حساب الكوليسترول الضار LDL", "LDL cholesterol (Friedewald)", ["im"],
    [N("tc", "الكوليسترول الكلي", "Total cholesterol", "mg/dL", 50, 1000, "labs.tc"), N("hdl", "HDL", "HDL", "mg/dL", 5, 200, "labs.hdl"),
      N("tg", "الدهون الثلاثية", "Triglycerides", "mg/dL", 10, 5000, "labs.tg")],
    out("LDL المحسوب", "Calculated LDL", "mg/dL"), [SRC.friedewald, SRC.ncep], "series",
    function (v) {
      if (v.tg >= 400) return extend(FAIL(["tg"], T("الدهون الثلاثية 400 أو أكتر: اطلب LDL مباشر", "TG 400 mg/dL or more: measure direct LDL")), { invalid: true });
      var ldl = v.tc - v.hdl - v.tg / 5;
      var b = pick(ldl, [[100, "ok", "مناسب لمعظم المرضى", "Optimal for most"], [130, "watch", "قريب من المناسب", "Near optimal"], [160, "watch", "مرتفع حدّيًا", "Borderline high"],
        [190, "high", "مرتفع", "High"], [null, "critical", "مرتفع جدًا", "Very high"]]);
      return OK(Math.round(ldl), "mg/dL", T("LDL " + Math.round(ldl) + " - " + b.ar, "LDL " + Math.round(ldl) + " - " + b.en), b,
        [det("Non-HDL", "Non-HDL", Math.round(v.tc - v.hdl) + " mg/dL"), det("المعادلة: الكلي − HDL − الثلاثية ÷ 5", "TC − HDL − TG/5", "")]);
    }, T("الهدف بيتحدد حسب خطورة القلب", "Target depends on cardiovascular risk"));

  C("corrected_ca", "الكالسيوم المصحح بالألبومين", "Albumin-corrected calcium", ["im"],
    [N("ca", "الكالسيوم", "Calcium", "mg/dL", 2, 20, "labs.ca", false, { step: 0.1 }), N("albumin", "الألبومين", "Albumin", "g/dL", 0.5, 7, "labs.albumin", false, { step: 0.1 })],
    out("الكالسيوم المصحح", "Corrected calcium", "mg/dL"), [SRC.payne], null,
    function (v) {
      var c = v.ca + 0.8 * (4 - v.albumin);
      var b = pick(c, [[8.5, "high", "منخفض", "Low"], [10.5, "ok", "طبيعي", "Normal"], [null, "high", "مرتفع", "High"]]);
      return OK(r(c, 1), "mg/dL", T("الكالسيوم المصحح " + fx(c, 1) + " - " + b.ar, "Corrected Ca " + fx(c, 1) + " - " + b.en), b,
        [det("الكالسيوم + 0.8 × (4 − الألبومين)", "Ca + 0.8 × (4 − albumin)", "")]);
    }, T("الكالسيوم المتأين أدق لما الدقة مهمة", "Ionised calcium is preferred when accuracy matters"));

  /* Goff 2013 Pooled Cohort Equations. "white/other" is the default for Egyptian patients; "aa" kept for the published reference check. */
  var PCE = {
    wF: { lnAge: -29.799, lnAge2: 4.884, lnTC: 13.54, lnAgeTC: -3.114, lnHDL: -13.578, lnAgeHDL: 3.149, sbpT: 2.019, ageSbpT: 0, sbpU: 1.957, ageSbpU: 0, smoker: 7.574, ageSmoker: -1.665, dm: 0.661, s0: 0.9665, mean: -29.18 },
    wM: { lnAge: 12.344, lnAge2: 0, lnTC: 11.853, lnAgeTC: -2.664, lnHDL: -7.99, lnAgeHDL: 1.769, sbpT: 1.797, ageSbpT: 0, sbpU: 1.764, ageSbpU: 0, smoker: 7.837, ageSmoker: -1.795, dm: 0.658, s0: 0.9144, mean: 61.18 },
    aF: { lnAge: 17.114, lnAge2: 0, lnTC: 0.94, lnAgeTC: 0, lnHDL: -18.92, lnAgeHDL: 4.475, sbpT: 29.291, ageSbpT: -6.432, sbpU: 27.82, ageSbpU: -6.087, smoker: 0.691, ageSmoker: 0, dm: 0.874, s0: 0.9533, mean: 86.61 },
    aM: { lnAge: 2.469, lnAge2: 0, lnTC: 0.302, lnAgeTC: 0, lnHDL: -0.307, lnAgeHDL: 0, sbpT: 1.916, ageSbpT: 0, sbpU: 1.809, ageSbpU: 0, smoker: 0.549, ageSmoker: 0, dm: 0.645, s0: 0.8954, mean: 19.54 }
  };
  function pce(v, race) {
    var c = PCE[(race === "aa" ? "a" : "w") + (v.sex === "F" ? "F" : "M")];
    var la = Math.log(v.age), lt = Math.log(v.tc), lh = Math.log(v.hdl), ls = Math.log(v.sbp), sm = v.smoker ? 1 : 0;
    var sum = c.lnAge * la + c.lnAge2 * la * la + c.lnTC * lt + c.lnAgeTC * la * lt + c.lnHDL * lh + c.lnAgeHDL * la * lh +
      (v.bpTreated ? c.sbpT * ls + c.ageSbpT * la * ls : c.sbpU * ls + c.ageSbpU * la * ls) + c.smoker * sm + c.ageSmoker * la * sm + c.dm * (v.diabetes ? 1 : 0);
    return (1 - Math.pow(c.s0, Math.exp(sum - c.mean))) * 100;
  }
  C("ascvd_pce", "خطر أمراض القلب والشرايين خلال 10 سنين", "10-year ASCVD risk (Pooled Cohort Equations)", ["cardio"],
    [AGE(40, 79), SEX(), N("tc", "الكوليسترول الكلي", "Total cholesterol", "mg/dL", 130, 320, "labs.tc"), N("hdl", "HDL", "HDL", "mg/dL", 20, 100, "labs.hdl"),
      N("sbp", "الضغط الانقباضي", "Systolic BP", "mmHg", 90, 200, "vitals.bp.0"), BOOL("bpTreated", "بياخد علاج ضغط", "On BP treatment"),
      BOOL("smoker", "مدخن حاليًا", "Current smoker"), BOOL("diabetes", "عنده سكر", "Diabetes")],
    out("الخطر خلال 10 سنين", "10-year risk", "%"), [SRC.goff], null,
    function (v, opts) {
      var p = pce(v, opts && opts.race);
      var b = pick(p, [[5, "ok", "خطر منخفض", "Low risk"], [7.5, "watch", "خطر حدّي", "Borderline risk"], [20, "high", "خطر متوسط", "Intermediate risk"], [null, "critical", "خطر عالي", "High risk"]]);
      return OK(r(p, 1), "%", T(fx(p, 1) + "% خلال 10 سنين - " + b.ar, fx(p, 1) + "% at 10 years - " + b.en), b,
        [det("تقدير: المعادلة مش معايرة على المصريين", "Estimate: equation not calibrated for Egypt", ""), det("للسن 40-79 من غير مرض قلب معروف", "Ages 40-79 without known ASCVD", "")]);
    }, T("تقدير، المعادلة مش معايرة على المصريين", "Estimate, not calibrated for Egypt"));

  C("cha2ds2_va", "خطر الجلطة مع الرجفان الأذيني", "Stroke risk in AF (CHA2DS2-VA)", ["cardio"],
    [BOOL("chf", "ضعف عضلة القلب", "Heart failure / LV dysfunction"), BOOL("htn", "ضغط عالي", "Hypertension"), AGE(18, 120),
      BOOL("dm", "سكر", "Diabetes"), BOOL("stroke", "جلطة مخ أو جلطة سابقة", "Prior stroke / TIA / thromboembolism"),
      BOOL("vasc", "مرض شرايين (جلطة قلب سابقة، شرايين طرفية)", "Vascular disease (MI, PAD, aortic plaque)"),
      extend(SEX(), { optional: true })],
    out("مجموع النقط", "Score", "/8"), [SRC.esc_af, SRC.lip], null,
    function (v) {
      var s = (v.chf ? 1 : 0) + (v.htn ? 1 : 0) + (v.age >= 75 ? 2 : v.age >= 65 ? 1 : 0) + (v.dm ? 1 : 0) + (v.stroke ? 2 : 0) + (v.vasc ? 1 : 0);
      var b = s >= 2 ? band("high", "مضاد التجلط موصى به", "Oral anticoagulation recommended") : s === 1 ? band("watch", "يُنظر في مضاد التجلط", "Consider oral anticoagulation") : band("ok", "خطر منخفض", "Low risk");
      var det1 = [];
      if (v.sex) det1.push(det("CHA2DS2-VASc (بنقطة الأنثى)", "CHA2DS2-VASc (with female point)", String(s + (v.sex === "F" ? 1 : 0))));
      return OK(s, "/8", T("CHA2DS2-VA = " + s + " - " + b.ar, "CHA2DS2-VA = " + s + " - " + b.en), b, det1);
    });

  var HASBLED = [["h", "ضغط مش منضبط (انقباضي أكتر من 160)", "Uncontrolled hypertension (SBP > 160)", "vitals.bp.0>160"],
    ["renal", "وظائف كلى غير طبيعية (غسيل، زرع، كرياتينين 2.26 أو أكتر)", "Abnormal renal function (dialysis, transplant, Cr >= 2.26 mg/dL)", "labs.creatinine>=2.26"],
    ["liver", "وظائف كبد غير طبيعية", "Abnormal liver function"], ["stroke", "جلطة مخ سابقة", "Prior stroke"],
    ["bleed", "نزيف سابق أو قابلية للنزيف", "Prior major bleeding or predisposition"], ["inr", "سيولة غير مستقرة (INR)", "Labile INR"],
    ["elderly", "السن فوق 65", "Age > 65", "patient.age>65"], ["drugs", "أسبرين أو مسكنات", "Antiplatelets / NSAIDs"], ["alcohol", "كحول", "Alcohol (8+ drinks/week)"]];
  C("has_bled", "خطر النزيف مع مضاد التجلط", "Bleeding risk on anticoagulation (HAS-BLED)", ["cardio"],
    HASBLED.map(function (h) { return BOOL(h[0], h[1], h[2], h[3]); }),
    out("مجموع النقط", "Score", "/9"), [SRC.pisters], null,
    function (v) {
      var s = 0; for (var i = 0; i < HASBLED.length; i++) if (v[HASBLED[i][0]]) s++;
      var b = s >= 3 ? band("high", "خطر نزيف عالي - راجع العوامل اللي ممكن تتعدل", "High bleeding risk - review modifiable factors") : band("ok", "خطر نزيف منخفض لمتوسط", "Low to moderate bleeding risk");
      return OK(s, "/9", T("HAS-BLED = " + s + " - " + b.ar, "HAS-BLED = " + s + " - " + b.en), b, []);
    }, T("الرقم العالي مش سبب لوقف مضاد التجلط", "A high score is not a reason to withhold anticoagulation"));

  C("qtc", "حساب QT المصحح", "Corrected QT (Bazett / Fridericia)", ["cardio"],
    [N("qt", "QT", "QT interval", "ms", 150, 800), N("hr", "النبض", "Heart rate", "bpm", 20, 250, "vitals.pulse"), extend(SEX(), { optional: true })],
    out("QTc", "QTc", "ms"), [SRC.qtc], null,
    function (v) {
      var rr = 60 / v.hr, baz = v.qt / Math.sqrt(rr), fri = v.qt / Math.pow(rr, 1 / 3), useF = v.hr > 90 || v.hr < 60, q = useF ? fri : baz;
      var lim = v.sex === "F" ? 460 : 450;
      var b = q >= 500 ? band("critical", "مطوّل جدًا - خطر عدم انتظام", "Markedly prolonged - arrhythmia risk") : q >= lim ? band("high", "مطوّل", "Prolonged") : band("ok", "طبيعي", "Normal");
      return OK(Math.round(q), "ms", T("QTc " + Math.round(q) + " مللي ثانية (" + (useF ? "Fridericia" : "Bazett") + ") - " + b.ar, "QTc " + Math.round(q) + " ms (" + (useF ? "Fridericia" : "Bazett") + ") - " + b.en), b,
        [det("Bazett", "Bazett", Math.round(baz) + " ms"), det("Fridericia", "Fridericia", Math.round(fri) + " ms"),
          det("حد الطول", "Prolonged from", lim + " ms" + (v.sex ? "" : " (M)"))], { bazett: Math.round(baz), fridericia: Math.round(fri) });
    }, T("Fridericia أدق لو النبض أقل من 60 أو أكتر من 90", "Fridericia preferred when HR < 60 or > 90"));

  /* ===== Endocrine ===== */
  C("hba1c_eag", "السكر التراكمي ومتوسط السكر", "HbA1c and estimated average glucose", ["endo"],
    [N("hba1c", "السكر التراكمي", "HbA1c", "%", 3, 20, "labs.hba1c", false, { step: 0.1 })],
    out("متوسط السكر", "Estimated average glucose", "mg/dL"), [SRC.adag, SRC.ada], "series",
    function (v) {
      var e = 28.7 * v.hba1c - 46.7, mm = 1.59 * v.hba1c - 2.59;
      var b = pick(v.hba1c, [[5.7, "ok", "طبيعي", "Normal"], [6.5, "watch", "مرحلة ما قبل السكر", "Prediabetes range"], [7, "watch", "سكر - في الهدف المعتاد (أقل من 7%)", "Diabetes range - at usual target (< 7%)"],
        [9, "high", "أعلى من الهدف", "Above usual target"], [null, "critical", "سكر مش منضبط", "Poor control"]]);
      return OK(Math.round(e), "mg/dL", T("متوسط السكر " + Math.round(e) + " مجم/دل - " + b.ar, "eAG " + Math.round(e) + " mg/dL - " + b.en), b,
        [det("بالملي مول", "In mmol/L", fx(mm, 1) + " mmol/L"), det("المعادلة: 28.7 × التراكمي − 46.7", "28.7 × A1c − 46.7", "")]);
    }, T("الهدف بيحدده الدكتور لكل مريض", "Target is individualised by the doctor"));

  C("glucose_dx", "معايير تشخيص السكر", "Diabetes diagnostic thresholds (ADA)", ["endo"],
    [N("fpg", "سكر صايم", "Fasting glucose", "mg/dL", 20, 800, "vitals.fbs|labs.fbs", true), N("ogtt2h", "بعد ساعتين من محلول الجلوكوز", "2-h OGTT", "mg/dL", 20, 800, null, true),
      N("hba1c", "السكر التراكمي", "HbA1c", "%", 3, 20, "labs.hba1c", true, { step: 0.1 }), N("random", "سكر عشوائي", "Random glucose", "mg/dL", 20, 800, null, true),
      BOOL("symptoms", "أعراض سكر واضحة (عطش، تبول كتير)", "Classic hyperglycaemia symptoms")],
    out("حالة السكر", "Glycaemic status", ""), [SRC.ada], null,
    function (v) {
      if (v.fpg == null && v.ogtt2h == null && v.hba1c == null && v.random == null) return FAIL(["fpg", "ogtt2h", "hba1c"]);
      var lvl = 0, details = [];
      function chk(val, pre, dm, ar, en, unit) {
        if (val == null) return; var l = val >= dm ? 2 : val >= pre ? 1 : 0; lvl = Math.max(lvl, l);
        details.push(det(ar, en, val + " " + unit + (l === 2 ? " ▲▲" : l === 1 ? " ▲" : "")));
      }
      chk(v.fpg, 100, 126, "صايم (ما قبل 100، سكر 126)", "Fasting (pre 100, DM 126)", "mg/dL");
      chk(v.ogtt2h, 140, 200, "بعد ساعتين (ما قبل 140، سكر 200)", "2-h OGTT (pre 140, DM 200)", "mg/dL");
      chk(v.hba1c, 5.7, 6.5, "التراكمي (ما قبل 5.7، سكر 6.5)", "HbA1c (pre 5.7, DM 6.5)", "%");
      if (v.random != null) { details.push(det("عشوائي (200 مع أعراض)", "Random (200 with symptoms)", v.random + " mg/dL")); if (v.random >= 200 && v.symptoms) lvl = 2; }
      var b = lvl === 2 ? band("high", "في حدود السكر - محتاج تأكيد بتحليل تاني", "Meets a diabetes criterion - confirm") : lvl === 1 ? band("watch", "ما قبل السكر", "Prediabetes") : band("ok", "طبيعي", "Normal");
      return OK(lvl, "", T(b.ar, b.en), b, details);
    });

  C("homa_ir", "مقاومة الإنسولين HOMA-IR", "Insulin resistance (HOMA-IR)", ["endo"],
    [N("glu", "سكر صايم", "Fasting glucose", "mg/dL", 20, 600, "vitals.fbs|labs.fbs"), N("ins", "إنسولين صايم", "Fasting insulin", "µU/mL", 0.1, 500, "labs.insulin")],
    out("HOMA-IR", "HOMA-IR", ""), [SRC.homa], "series",
    function (v) {
      var h = v.glu * v.ins / 405;
      var b = h < 2.5 ? band("ok", "في الحدود المعتادة", "Within commonly used reference") : band("watch", "يرجّح مقاومة إنسولين", "Suggests insulin resistance");
      return OK(r(h, 2), "", T("HOMA-IR " + fixed(h, 2) + " - " + b.ar, "HOMA-IR " + fixed(h, 2) + " - " + b.en), b, [det("الحد 2.5 مرجعي بحثي ومش عالمي", "2.5 is a common research cut-off, not universal", "")]);
    }, T("مش للمرضى على إنسولين", "Not for patients on insulin"));

  C("findrisc", "خطر الإصابة بالسكر خلال 10 سنين", "Type 2 diabetes risk (FINDRISC)", ["endo"],
    [AGE(18, 120), N("bmi", "مؤشر الكتلة", "BMI", "kg/m²", 10, 80, "calc.bmi_bsa"), N("waist", "محيط الوسط", "Waist", "cm", 40, 200, "vitals.waist"), SEX(),
      BOOL("inactive", "نشاط أقل من نص ساعة في اليوم", "Less than 30 min activity daily"), BOOL("noVeg", "مش بياكل خضار وفاكهة كل يوم", "Not eating vegetables/fruit daily"),
      BOOL("bpMeds", "أخد علاج ضغط قبل كده", "Ever on BP medication"), BOOL("highGlu", "اتقاس له سكر عالي قبل كده", "Ever had high blood glucose"),
      SEL("family", "حد في العيلة عنده سكر", "Family history of diabetes", [O("none", "لأ", "No"), O("second", "جد أو عم أو خال أو ابن عم", "Grandparent, aunt, uncle or cousin"), O("first", "أب أو أم أو أخ أو ابن", "Parent, sibling or child")], null, true, "none")],
    out("مجموع النقط", "Score", "/26"), [SRC.findrisc], null,
    function (v) {
      var s = (v.age >= 65 ? 4 : v.age >= 55 ? 3 : v.age >= 45 ? 2 : 0) + (v.bmi > 30 ? 3 : v.bmi >= 25 ? 1 : 0);
      s += v.sex === "F" ? (v.waist > 88 ? 4 : v.waist >= 80 ? 3 : 0) : (v.waist > 102 ? 4 : v.waist >= 94 ? 3 : 0);
      s += (v.inactive ? 2 : 0) + (v.noVeg ? 1 : 0) + (v.bpMeds ? 2 : 0) + (v.highGlu ? 5 : 0) + (v.family === "first" ? 5 : v.family === "second" ? 3 : 0);
      var b = pick(s, [[7, "ok", "منخفض (حوالي 1%)", "Low (~1%)"], [12, "watch", "مرتفع قليلًا (حوالي 4%)", "Slightly elevated (~4%)"], [15, "watch", "متوسط (حوالي 17%)", "Moderate (~17%)"],
        [21, "high", "عالي (حوالي 33%) - اعمل تحليل سكر", "High (~33%) - test glucose/HbA1c"], [null, "critical", "عالي جدًا (حوالي 50%)", "Very high (~50%)"]]);
      return OK(s, "/26", T("FINDRISC " + s + " - " + b.ar, "FINDRISC " + s + " - " + b.en), b, []);
    }, T("للفحص في الناس اللي مش عندهم سكر معروف", "Screening for people without known diabetes"));

  C("whtr", "نسبة محيط الوسط للطول", "Waist-to-height ratio", ["endo", "nutrition"],
    [N("waist", "محيط الوسط", "Waist", "cm", 30, 250, "vitals.waist"), HT()],
    out("النسبة", "Ratio", ""), [SRC.nice_whtr], "series",
    function (v) {
      var w = v.waist / v.height;
      var b = pick(w, [[0.4, "watch", "أقل من الطبيعي", "Low - check nutrition"], [0.5, "ok", "طبيعي", "Healthy"], [0.6, "high", "خطر صحي زايد", "Increased health risk"], [null, "critical", "خطر صحي عالي", "High health risk"]]);
      return OK(r(w, 2), "", T(fixed(w, 2) + " - " + b.ar, fixed(w, 2) + " - " + b.en), b, [det("خلّي الوسط أقل من نص الطول", "Keep the waist to less than half the height", "< 0.5")]);
    });

  /* ===== Dermatology ===== */
  var PASI_R = [["h", "الراس", "Head", 0.1], ["u", "الدراعات", "Upper limbs", 0.2], ["t", "الجذع", "Trunk", 0.3], ["l", "الرجلين", "Lower limbs", 0.4]];
  var PASI_S = [["E", "احمرار", "erythema", 4], ["I", "سُمك", "induration", 4], ["S", "قشور", "scaling", 4], ["A", "المساحة (0-6)", "area score (0-6)", 6]];
  function pasiInputs() {
    var a = [N("total", "PASI الكلي (لو محسوب)", "PASI total (if known)", "/72", 0, 72, "vitals.pasi", true, { step: 0.1 })];
    for (var i = 0; i < PASI_R.length; i++) for (var j = 0; j < PASI_S.length; j++)
      a.push(N(PASI_R[i][0] + PASI_S[j][0], PASI_R[i][1] + ": " + PASI_S[j][1], PASI_R[i][2] + ": " + PASI_S[j][2], "0-" + PASI_S[j][3], 0, PASI_S[j][3], null, true, { step: 1 }));
    a.push(N("baseline", "PASI في أول زيارة", "Baseline PASI", "/72", 0, 72, "vitals.pasi[first]", true, { step: 0.1 }));
    return a;
  }
  C("pasi", "شدة الصدفية PASI", "Psoriasis severity (PASI)", ["derma", "laser"], pasiInputs(),
    out("PASI", "PASI", "/72"), [SRC.pasi], "series",
    function (v) {
      var any = false, sum = 0, details = [];
      for (var i = 0; i < PASI_R.length; i++) {
        var k = PASI_R[i][0], e = v[k + "E"], ind = v[k + "I"], s = v[k + "S"], a = v[k + "A"];
        if (e != null || ind != null || s != null || a != null) {
          any = true; var reg = PASI_R[i][3] * ((e || 0) + (ind || 0) + (s || 0)) * (a || 0); sum += reg;
          details.push(det(PASI_R[i][1], PASI_R[i][2], fx(reg, 1)));
        }
      }
      var p = any ? sum : v.total;
      if (p == null) return FAIL(["total"]);
      var b = pick(p, [[5, "ok", "بسيطة", "Mild"], [10, "watch", "متوسطة", "Moderate"], [null, "high", "شديدة", "Severe"]]);
      if (v.baseline != null && v.baseline > 0) {
        var red = (v.baseline - p) / v.baseline * 100;
        details.push(det("التحسن من أول زيارة", "Improvement from baseline", fx(red, 0) + "%" + (red >= 90 ? " (PASI 90)" : red >= 75 ? " (PASI 75)" : red >= 50 ? " (PASI 50)" : "")));
      }
      return OK(r(p, 1), "/72", T("PASI " + fx(p, 1) + " - " + b.ar, "PASI " + fx(p, 1) + " - " + b.en), b, details);
    });

  var NINES = [["head", "الراس والرقبة", "Head and neck", 9], ["armR", "الدراع اليمين", "Right arm", 9], ["armL", "الدراع الشمال", "Left arm", 9],
    ["trunkF", "الصدر والبطن", "Front of trunk", 18], ["trunkB", "الضهر", "Back of trunk", 18], ["legR", "الرجل اليمين", "Right leg", 18],
    ["legL", "الرجل الشمال", "Left leg", 18], ["perineum", "منطقة العانة", "Perineum", 1]];
  C("bsa_burden", "نسبة مساحة الجلد المصاب", "Affected body surface area", ["derma", "laser"],
    [N("palms", "عدد كفوف المريض", "Number of patient palms", "palms", 0, 100, null, true, { step: 0.5 }),
      N("pct", "النسبة لو متقاسة", "Percentage (if measured)", "%", 0, 100, "vitals.bsaPct", true)].concat(NINES.map(function (n) { return BOOL(n[0], n[1] + " (" + n[3] + "%)", n[2] + " (" + n[3] + "%)"); })),
    out("المساحة المصابة", "Affected area", "%"), [SRC.pasi], "series",
    function (v) {
      var p = null, how;
      if (v.palms != null) { p = v.palms; how = T("كف المريض = 1%", "Patient's palm = 1%"); }
      else {
        var s = 0, any = false; for (var i = 0; i < NINES.length; i++) if (v[NINES[i][0]]) { s += NINES[i][3]; any = true; }
        if (any) { p = s; how = T("قاعدة التسعات (للكبار)", "Rule of nines (adults)"); }
        else if (v.pct != null) { p = v.pct; how = T("قياس مسجل", "Recorded value"); }
      }
      if (p == null) return FAIL(["palms", "pct"]);
      p = Math.min(100, p);
      var b = pick(p, [[3, "ok", "بسيط (أقل من 3%)", "Mild (< 3%)"], [10, "watch", "متوسط (3-10%)", "Moderate (3-10%)"], [null, "high", "شديد (أكتر من 10%)", "Severe (> 10%)"]]);
      return OK(r(p, 1), "%", T(fx(p, 1) + "% - " + b.ar, fx(p, 1) + "% - " + b.en), b, [det(how.ar, how.en, "")]);
    });

  C("scorad", "شدة الإكزيما SCORAD", "Atopic dermatitis severity (SCORAD)", ["derma", "laser"],
    [N("extent", "نسبة المساحة (A)", "Extent % (A)", "%", 0, 100), N("intensity", "الشدة: 6 علامات من 0-3 (B)", "Intensity: 6 signs × 0-3 (B)", "0-18", 0, 18),
      N("itch", "الهرش (0-10)", "Itch (0-10)", "0-10", 0, 10, "vitals.itch"), N("sleepLoss", "قلة النوم (0-10)", "Sleeplessness (0-10)", "0-10", 0, 10)],
    out("SCORAD", "SCORAD", "/103"), [SRC.scorad, SRC.kunz], "series",
    function (v) {
      var s = v.extent / 5 + 7 * v.intensity / 2 + v.itch + v.sleepLoss;
      var b = pick(s, [[25, "ok", "بسيطة", "Mild"], [50, "watch", "متوسطة", "Moderate"], [null, "high", "شديدة", "Severe"]]);
      return OK(r(s, 1), "/103", T("SCORAD " + fx(s, 1) + " - " + b.ar, "SCORAD " + fx(s, 1) + " - " + b.en), b, [det("A/5 + 7B/2 + C", "A/5 + 7B/2 + C", "")]);
    });

  /* ===== Cosmetic laser ===== */
  /* Fitzpatrick TB. The validity and practicality of sun-reactive skin types I through VI. Arch Dermatol 1988;124:869 */
  var FITZ = [["I", "دايمًا بتتحرق وعمرها ما بتسمر", "Always burns, never tans"], ["II", "غالبًا بتتحرق وبتسمر قليل", "Usually burns, tans minimally"],
    ["III", "ساعات بتتحرق خفيف وبتسمر بالتدريج", "Sometimes burns mildly, tans gradually"], ["IV", "نادرًا بتتحرق وبتسمر بسهولة", "Burns minimally, always tans well"],
    ["V", "نادرًا جدًا بتتحرق وبتسمر بسرعة", "Very rarely burns, tans very easily"], ["VI", "عمرها ما بتتحرق", "Never burns"]];
  C("fitzpatrick", "نوع البشرة (فيتزباتريك)", "Skin phototype (Fitzpatrick)", ["laser", "derma"],
    [SEL("response", "البشرة بتعمل إيه في الشمس؟", "Skin response to sun", FITZ.map(function (f) { return O(f[0], f[0] + " - " + f[1], f[0] + " - " + f[2]); }), "vitals.fitz")],
    out("النوع", "Type", ""), [SRC.fitz], "series",
    function (v) {
      var i = ["I", "II", "III", "IV", "V", "VI"].indexOf(v.response); if (i < 0) return FAIL(["response"]);
      var b = i >= 3 ? band("watch", "النوع " + FITZ[i][0] + ": بشرة أغمق، خطر تغيّر اللون بعد الليزر أعلى", "Type " + FITZ[i][0] + ": darker skin, higher risk of pigment change after laser")
        : band("ok", "النوع " + FITZ[i][0], "Type " + FITZ[i][0]);
      return OK(FITZ[i][0], "", T("النوع " + FITZ[i][0] + ": " + FITZ[i][1], "Type " + FITZ[i][0] + ": " + FITZ[i][2]), b, []);
    });

  /* ===== Dentistry ===== */
  var LA = { lidocaine: [4.4, 300, 36, "ليدوكايين 2%", "Lidocaine 2%"], mepivacaine: [4.4, 300, 54, "ميبيفاكايين 3%", "Mepivacaine 3%"],
    articaine: [7, 500, 72, "أرتيكايين 4%", "Articaine 4%"], prilocaine: [6, 400, 72, "بريلوكايين 4%", "Prilocaine 4%"], bupivacaine: [1.3, 90, 9, "بوبيفاكايين 0.5%", "Bupivacaine 0.5%"] };
  C("la_max_dose", "أقصى جرعة للبنج الموضعي", "Local anaesthetic maximum dose", ["dent"],
    [WT(), SEL("agent", "نوع البنج", "Agent", ["lidocaine", "mepivacaine", "articaine", "prilocaine", "bupivacaine"].map(function (k) { return O(k, LA[k][3], LA[k][4]); }), null, false, "lidocaine")],
    out("أقصى جرعة", "Maximum dose", "mg"), [SRC.aapd], null,
    function (v) {
      var a = LA[v.agent], byKg = a[0] * v.weight, mx = Math.min(byKg, a[1]), carp = Math.floor(mx / a[2] * 10) / 10;
      return OK(Math.round(mx), "mg", T("أقصى جرعة " + Math.round(mx) + " مجم = " + fx(carp, 1) + " كارتريدج", "Max " + Math.round(mx) + " mg = " + fx(carp, 1) + " cartridges"),
        byKg > a[1] ? band("watch", "اتحددت بالحد المطلق " + a[1] + " مجم", "Limited by the absolute maximum " + a[1] + " mg") : null,
        [det("مجم لكل كيلو / الحد المطلق", "mg/kg / absolute max", a[0] + " mg/kg · " + a[1] + " mg"), det("الكارتريدج 1.8 مل فيه", "One 1.8 mL cartridge contains", a[2] + " mg")], { cartridges: carp });
    }, T("قلّل الجرعة مع كبار السن وأمراض الكبد والقلب", "Reduce in the elderly, liver and cardiovascular disease"));

  C("dmft", "مؤشر التسوس DMFT", "Caries experience (DMFT)", ["dent"],
    [N("d", "مسوّسة (D)", "Decayed (D)", "teeth", 0, 32, null, true), N("m", "مخلوعة بسبب التسوس (M)", "Missing due to caries (M)", "teeth", 0, 32, null, true),
      N("f", "محشوّة (F)", "Filled (F)", "teeth", 0, 32, null, true), N("total", "DMFT الكلي (لو متسجل)", "DMFT total (if recorded)", "teeth", 0, 32, "vitals.dmft", true),
      SEL("dentition", "الأسنان", "Dentition", [O("permanent", "دايمة (DMFT)", "Permanent (DMFT)"), O("primary", "لبنية (dmft)", "Primary (dmft)")], null, true, "permanent")],
    out("DMFT", "DMFT", "teeth"), [SRC.who_oral], "series",
    function (v) {
      var has = v.d != null || v.m != null || v.f != null, t = has ? (v.d || 0) + (v.m || 0) + (v.f || 0) : v.total;
      if (t == null) return FAIL(["d", "m", "f"]);
      var max = v.dentition === "primary" ? 20 : 32;
      if (t > max) return FAIL(["d", "m", "f"], T("المجموع أكبر من عدد الأسنان", "Total exceeds the number of teeth"));
      var details = has ? [det("D / M / F", "D / M / F", (v.d || 0) + " / " + (v.m || 0) + " / " + (v.f || 0))] : [];
      details.push(det("تصنيف منظمة الصحة للمجتمع (سن 12) مش للفرد", "WHO severity bands describe populations (age 12), not individuals", ""));
      return OK(t, "teeth", T((v.dentition === "primary" ? "dmft " : "DMFT ") + t, (v.dentition === "primary" ? "dmft " : "DMFT ") + t), null, details);
    });

  C("perio_stage", "مرحلة ودرجة التهاب دواعم الأسنان", "Periodontitis stage and grade (2017 AAP/EFP)", ["dent"],
    [N("cal", "أكبر فقد في الارتباط بين الأسنان", "Worst interdental CAL", "mm", 0, 20), N("boneLossPct", "نسبة فقد العظم (أسوأ موضع)", "Radiographic bone loss (worst site)", "% root", 0, 100, null, true),
      N("teethLost", "أسنان اتخلعت بسبب اللثة", "Teeth lost due to periodontitis", "", 0, 32, null, true), N("pd", "أعمق جيب", "Max probing depth", "mm", 0, 20, null, true),
      AGE(10, 120), BOOL("smoker10", "بيدخن 10 سجاير أو أكتر في اليوم", "Smokes 10+ cigarettes/day"), BOOL("dm", "سكر (تراكمي 7% أو أكتر)", "Diabetes with HbA1c >= 7%", "labs.hba1c>=7")],
    out("المرحلة والدرجة", "Stage and grade", ""), [SRC.perio], null,
    function (v) {
      if (v.cal < 1) return OK("—", "", T("مفيش فقد ارتباط: مش التهاب دواعم", "No interdental CAL: not periodontitis"), band("ok", "مفيش التهاب دواعم", "No periodontitis"), []);
      var st = v.cal >= 5 ? 3 : v.cal >= 3 ? 2 : 1;
      if (v.boneLossPct != null) st = Math.max(st, v.boneLossPct > 33 ? 3 : v.boneLossPct >= 15 ? 2 : 1);
      if (v.pd != null) st = Math.max(st, v.pd >= 6 ? 3 : v.pd >= 5 ? 2 : 1);
      if (v.teethLost != null && v.teethLost >= 5 && st >= 3) st = 4; else if (v.teethLost != null && v.teethLost >= 1) st = Math.max(st, 3);
      var gr = "B", ratio = v.boneLossPct != null ? v.boneLossPct / v.age : null;
      if (ratio != null) gr = ratio > 1 ? "C" : ratio >= 0.25 ? "B" : "A";
      if (v.smoker10 || v.dm) gr = "C";
      var R = ["", "I", "II", "III", "IV"], name = "Stage " + R[st] + " Grade " + gr;
      var b = st >= 4 ? band("critical", "متقدمة", "Advanced") : st === 3 ? band("high", "شديدة", "Severe") : band("watch", st === 2 ? "متوسطة" : "بداية", st === 2 ? "Moderate" : "Initial");
      var det1 = [det("المرحلة", "Stage", R[st]), det("الدرجة", "Grade", gr + (ratio == null && !v.smoker10 && !v.dm ? " (افتراضي)" : ""))];
      if (ratio != null) det1.push(det("فقد العظم ÷ السن", "% bone loss / age", fixed(ratio, 2)));
      return OK(name, "", T("المرحلة " + R[st] + " الدرجة " + gr + " - " + b.ar, name + " - " + b.en), b, det1);
    });

  var GI_T = ["16", "12", "24", "36", "32", "44"];
  C("gingival_index", "مؤشر التهاب اللثة", "Gingival index (Löe-Silness)", ["dent"],
    GI_T.map(function (t) { return N("t" + t, "سنة " + t + " (0-3)", "Tooth " + t + " (0-3)", "0-3", 0, 3, null, true, { step: 0.25 }); }),
    out("مؤشر اللثة", "Gingival index", "0-3"), [SRC.loe], "series",
    function (v) {
      var s = 0, n = 0; for (var i = 0; i < GI_T.length; i++) if (v["t" + GI_T[i]] != null) { s += v["t" + GI_T[i]]; n++; }
      if (!n) return FAIL(GI_T.map(function (t) { return "t" + t; }));
      var gi = s / n;
      var b = pick(gi, [[0.1, "ok", "لثة سليمة", "Healthy"], [1.1, "watch", "التهاب بسيط", "Mild gingivitis"], [2.1, "high", "التهاب متوسط", "Moderate gingivitis"], [null, "critical", "التهاب شديد", "Severe gingivitis"]]);
      return OK(r(gi, 2), "", T("GI " + fixed(gi, 2) + " - " + b.ar, "GI " + fixed(gi, 2) + " - " + b.en), b, [det("عدد الأسنان المقاسة", "Teeth scored", String(n))]);
    });

  /* ===== Ophthalmology ===== */
  function vaCat(lm) {
    var x = r(lm, 2);
    if (x <= 0.3) return band("ok", "مفيش ضعف نظر (6/12 أو أحسن)", "No impairment (6/12 or better)");
    if (x <= 0.48) return band("watch", "ضعف نظر بسيط", "Mild impairment");
    if (x <= 1) return band("high", "ضعف نظر متوسط", "Moderate impairment");
    if (x <= 1.3) return band("critical", "ضعف نظر شديد", "Severe impairment");
    return band("critical", "كف بصر", "Blindness");
  }
  function snellenOf(lm, base) { return base + "/" + fx(base * Math.pow(10, lm), 0); }
  C("va_logmar", "حدة الإبصار وتصنيف ضعف النظر", "Visual acuity conversion and WHO category", ["ophtha"],
    [SEL("base", "نظام سنلين", "Snellen system", [O(6, "متر (6/...)", "Metres (6/...)"), O(20, "قدم (20/...)", "Feet (20/...)")], null, true, 6),
      N("denR", "مقام سنلين - اليمين", "Snellen denominator - right", "", 1, 1000, null, true), N("denL", "مقام سنلين - الشمال", "Snellen denominator - left", "", 1, 1000, null, true),
      N("logmarR", "logMAR - اليمين", "logMAR - right", "logMAR", -0.3, 3, "vitals.vaR", true, { step: 0.1 }), N("logmarL", "logMAR - الشمال", "logMAR - left", "logMAR", -0.3, 3, "vitals.vaL", true, { step: 0.1 })],
    out("logMAR (العين الأحسن)", "logMAR (better eye)", "logMAR"), [SRC.va, SRC.who_vi], "series",
    function (v) {
      var base = +v.base || 6;
      var R = v.denR != null ? log10(v.denR / base) : v.logmarR, L = v.denL != null ? log10(v.denL / base) : v.logmarL;
      if (R == null && L == null) return FAIL(["denR", "denL"]);
      var better = R == null ? L : L == null ? R : Math.min(R, L), b = vaCat(better), details = [];
      if (R != null) details.push(det("اليمين", "Right", fixed(R, 2) + " logMAR · " + snellenOf(R, base)));
      if (L != null) details.push(det("الشمال", "Left", fixed(L, 2) + " logMAR · " + snellenOf(L, base)));
      return OK(r(better, 2), "logMAR", T("logMAR " + fixed(better, 2) + " - " + b.ar, "logMAR " + fixed(better, 2) + " - " + b.en), b, details, { right: R == null ? null : r(R, 2), left: L == null ? null : r(L, 2) });
    }, T("التصنيف بحدة الإبصار للعين الأحسن", "Category by presenting acuity of the better eye"));

  C("iop_assess", "تقييم ضغط العين وعصب الإبصار", "Eye pressure and optic disc check", ["ophtha"],
    [N("iopR", "ضغط العين اليمين", "IOP right", "mmHg", 1, 80, "vitals.iopR", true), N("iopL", "ضغط العين الشمال", "IOP left", "mmHg", 1, 80, "vitals.iopL", true),
      N("cdrR", "نسبة التجويف اليمين", "Cup-to-disc ratio right", "ratio", 0, 1, "vitals.cdrR", true, { step: 0.05 }), N("cdrL", "نسبة التجويف الشمال", "Cup-to-disc ratio left", "ratio", 0, 1, "vitals.cdrL", true, { step: 0.05 }),
      N("cct", "سُمك القرنية", "Central corneal thickness", "µm", 300, 800, null, true)],
    out("أعلى ضغط عين", "Highest IOP", "mmHg"), [SRC.aao], "series",
    function (v) {
      if (v.iopR == null && v.iopL == null) return FAIL(["iopR", "iopL"]);
      var mx = Math.max(v.iopR == null ? -1 : v.iopR, v.iopL == null ? -1 : v.iopL), details = [];
      var b = mx < 10 ? band("watch", "ضغط منخفض", "Low IOP") : mx <= 21 ? band("ok", "في الحدود الطبيعية (10-21)", "Within statistical normal (10-21)") : mx < 30 ? band("high", "مرتفع - محتاج فحص جلوكوما", "Raised - glaucoma suspect work-up") : band("critical", "مرتفع جدًا", "Markedly raised");
      if (v.iopR != null && v.iopL != null && Math.abs(v.iopR - v.iopL) >= 4) { details.push(det("فرق الضغط بين العينين 4 أو أكتر", "Inter-eye IOP difference 4+ mmHg", Math.abs(v.iopR - v.iopL) + " mmHg")); b = worse(b, band("watch", "فرق ضغط بين العينين", "IOP asymmetry")); }
      var cm = Math.max(v.cdrR == null ? 0 : v.cdrR, v.cdrL == null ? 0 : v.cdrL);
      if (cm >= 0.6) { details.push(det("نسبة التجويف 0.6 أو أكتر", "Vertical CDR 0.6 or more", fixed(cm, 2))); b = worse(b, band("high", "تجويف العصب كبير - قيّم", "Large cup - assess")); }
      if (v.cdrR != null && v.cdrL != null && Math.abs(v.cdrR - v.cdrL) >= 0.2) { details.push(det("فرق التجويف بين العينين 0.2 أو أكتر", "CDR asymmetry 0.2 or more", fixed(Math.abs(v.cdrR - v.cdrL), 2))); b = worse(b, band("high", "فرق تجويف بين العينين", "CDR asymmetry")); }
      if (v.cct != null && v.cct <= 555) details.push(det("قرنية رقيقة (555 أو أقل) - عامل خطورة", "Thin cornea (555 µm or less) - risk factor", v.cct + " µm"));
      return OK(mx, "mmHg", T("أعلى ضغط " + mx + " - " + b.ar, "Highest IOP " + mx + " - " + b.en), b, details);
    }, T("الضغط الطبيعي مش بينفي الجلوكوما", "Normal IOP does not exclude glaucoma"));

  C("spherical_eq", "المكافئ الكروي ودرجة قصر النظر", "Spherical equivalent and myopia grade", ["ophtha"],
    [N("sph", "Sphere", "Sphere", "D", -30, 30, null, false, { step: 0.25 }), N("cyl", "Cylinder", "Cylinder", "D", -15, 15, null, true, { step: 0.25 })],
    out("المكافئ الكروي", "Spherical equivalent", "D"), [SRC.va], "series",
    function (v) {
      var se = v.sph + (v.cyl || 0) / 2;
      var b = se <= -6 ? band("high", "قصر نظر شديد", "High myopia") : se <= -0.5 ? band("watch", "قصر نظر", "Myopia") : se < 0.5 ? band("ok", "طبيعي تقريبًا", "Emmetropia range") : band("watch", "طول نظر", "Hyperopia");
      return OK(r(se, 2), "D", T(signed(se, 2) + " D - " + b.ar, signed(se, 2) + " D - " + b.en), b, [det("Sphere + Cylinder ÷ 2", "Sphere + Cylinder / 2", "")]);
    });

  C("icdr", "درجة اعتلال الشبكية السكري", "Diabetic retinopathy grade (ICDR)", ["ophtha"],
    [SEL("grade", "الفحص", "Findings", [O("none", "مفيش اعتلال", "No apparent retinopathy"), O("mild", "بسيط (Microaneurysms بس)", "Mild NPDR (microaneurysms only)"),
      O("moderate", "متوسط", "Moderate NPDR"), O("severe", "شديد (قاعدة 4-2-1)", "Severe NPDR (4-2-1 rule)"), O("pdr", "تكاثري PDR", "Proliferative DR")]),
      BOOL("dme", "ارتشاح في مركز الإبصار", "Diabetic macular oedema")],
    out("الدرجة", "Grade", ""), [SRC.icdr], null,
    function (v) {
      var M = { none: ["ok", "متابعة كل سنة", "Annual screening"], mild: ["watch", "متابعة كل 6-12 شهر", "Re-examine in 6-12 months"],
        moderate: ["high", "متابعة كل 3-6 شهور", "Re-examine in 3-6 months"], severe: ["critical", "علاج أو تحويل سريع", "Refer / treat promptly"], pdr: ["critical", "علاج أو تحويل سريع", "Refer / treat promptly"] }[v.grade];
      var b = band(M[0], M[1], M[2]);
      if (v.dme) b = worse(b, band("critical", "ارتشاح بالمركز - علاج أو تحويل سريع", "Macular oedema - treat / refer promptly"));
      return OK(v.grade, "", T(b.ar, b.en), b, []);
    });

  /* ===== Orthopaedics ===== */
  C("ottawa_ankle", "قواعد أوتاوا للكاحل والقدم", "Ottawa ankle and foot rules", ["ortho"],
    [BOOL("malleolarPain", "ألم في منطقة الكاحل", "Pain in the malleolar zone"), BOOL("lateral", "ألم بالضغط على حافة العظمة الخارجية (آخر 6 سم)", "Bone tenderness, posterior edge/tip of lateral malleolus"),
      BOOL("medial", "ألم بالضغط على حافة العظمة الداخلية (آخر 6 سم)", "Bone tenderness, posterior edge/tip of medial malleolus"),
      BOOL("midfootPain", "ألم في نص القدم", "Pain in the midfoot zone"), BOOL("base5", "ألم على قاعدة المشط الخامس", "Tenderness at the base of the 5th metatarsal"),
      BOOL("navicular", "ألم على العظمة الزورقية", "Tenderness at the navicular"), BOOL("noWeight", "مش قادر يمشي 4 خطوات", "Unable to bear weight for 4 steps")],
    out("الأشعة", "X-ray", ""), [SRC.ottawa_a], null,
    function (v) {
      var ankle = v.malleolarPain && (v.lateral || v.medial || v.noWeight), foot = v.midfootPain && (v.base5 || v.navicular || v.noWeight), d = [];
      if (ankle) d.push(det("أشعة على الكاحل", "Ankle X-ray", "✓")); if (foot) d.push(det("أشعة على القدم", "Foot X-ray", "✓"));
      var b = ankle || foot ? band("high", "محتاج أشعة", "X-ray indicated") : band("ok", "الأشعة مش لازمة حسب القاعدة", "X-ray not indicated by the rule");
      return OK(ankle || foot, "", T(b.ar, b.en), b, d, { ankle: !!ankle, foot: !!foot });
    }, T("للكبار، ومش للمصاب بأكتر من إصابة", "Adults; not for multiple injuries or intoxication"));

  C("ottawa_knee", "قاعدة أوتاوا للركبة", "Ottawa knee rule", ["ortho"],
    [AGE(18, 120), BOOL("patella", "ألم على الرضفة بس", "Isolated patellar tenderness"), BOOL("fibula", "ألم على راس الشظية", "Tenderness at the fibular head"),
      BOOL("flex90", "مش قادر يثني الركبة 90 درجة", "Cannot flex to 90°"), BOOL("noWeight", "مش قادر يمشي 4 خطوات", "Unable to bear weight for 4 steps")],
    out("الأشعة", "X-ray", ""), [SRC.ottawa_k], null,
    function (v) {
      var hit = v.age >= 55 || v.patella || v.fibula || v.flex90 || v.noWeight;
      var b = hit ? band("high", "محتاج أشعة", "X-ray indicated") : band("ok", "الأشعة مش لازمة حسب القاعدة", "X-ray not indicated by the rule");
      return OK(!!hit, "", T(b.ar, b.en), b, v.age >= 55 ? [det("السن 55 أو أكتر", "Age 55 or more", String(v.age))] : []);
    });

  var WELLS = [["cancer", "ورم نشط", "Active cancer", 1], ["paralysis", "شلل أو جبس حديث في الرجل", "Paralysis, paresis or recent leg cast", 1],
    ["bedridden", "راقد أكتر من 3 أيام أو عملية كبيرة خلال 12 أسبوع", "Bedridden > 3 days or major surgery < 12 weeks", 1], ["tender", "ألم على مسار الأوردة العميقة", "Tenderness along the deep veins", 1],
    ["legSwollen", "الرجل كلها وارمة", "Entire leg swollen", 1], ["calf3", "السمانة أكبر من التانية بأكتر من 3 سم", "Calf swelling > 3 cm vs the other side", 1],
    ["pitting", "تورم بيعلّم في الرجل المصابة", "Pitting oedema in the symptomatic leg", 1], ["collateral", "أوردة سطحية بارزة", "Collateral superficial veins", 1],
    ["priorDvt", "جلطة ساق قبل كده", "Previous DVT", 1], ["altDx", "تشخيص تاني محتمل بنفس الدرجة", "Alternative diagnosis at least as likely", -2]];
  C("wells_dvt", "احتمال جلطة الساق (Wells)", "DVT probability (two-level Wells)", ["ortho"],
    WELLS.map(function (w) { return BOOL(w[0], w[1] + " (" + (w[3] > 0 ? "+" : "") + w[3] + ")", w[2] + " (" + (w[3] > 0 ? "+" : "") + w[3] + ")"); }),
    out("مجموع النقط", "Score", ""), [SRC.wells], null,
    function (v) {
      var s = 0; for (var i = 0; i < WELLS.length; i++) if (v[WELLS[i][0]]) s += WELLS[i][3];
      var b = s >= 2 ? band("high", "الجلطة محتملة - دوبلر خلال 4 ساعات", "DVT likely - ultrasound within 4 h") : band("watch", "الجلطة مستبعدة - اعمل D-dimer", "DVT unlikely - D-dimer");
      return OK(s, "", T("Wells " + s + " - " + b.ar, "Wells " + s + " - " + b.en), b, []);
    });

  var BEIGHTON = [["pinkyR", "الخنصر اليمين أكتر من 90°", "Right little finger > 90°"], ["pinkyL", "الخنصر الشمال أكتر من 90°", "Left little finger > 90°"],
    ["thumbR", "الإبهام اليمين يلمس الساعد", "Right thumb to forearm"], ["thumbL", "الإبهام الشمال يلمس الساعد", "Left thumb to forearm"],
    ["elbowR", "الكوع اليمين أكتر من 10°", "Right elbow > 10° hyperextension"], ["elbowL", "الكوع الشمال أكتر من 10°", "Left elbow > 10° hyperextension"],
    ["kneeR", "الركبة اليمين أكتر من 10°", "Right knee > 10° hyperextension"], ["kneeL", "الركبة الشمال أكتر من 10°", "Left knee > 10° hyperextension"],
    ["palms", "الكفوف على الأرض والركب مفرودة", "Palms flat on the floor, knees straight"]];
  C("beighton", "مرونة المفاصل الزايدة (Beighton)", "Joint hypermobility (Beighton score)", ["ortho"],
    BEIGHTON.map(function (b) { return BOOL(b[0], b[1], b[2]); }).concat([extend(AGE(3, 120), { optional: true })]),
    out("مجموع النقط", "Score", "/9"), [SRC.beighton], null,
    function (v) {
      var s = 0; for (var i = 0; i < BEIGHTON.length; i++) if (v[BEIGHTON[i][0]]) s++;
      var cut = v.age == null ? 5 : v.age > 50 ? 4 : v.age < 13 ? 6 : 5;
      var b = s >= cut ? band("watch", "مرونة مفاصل زايدة عامة", "Generalised joint hypermobility") : band("ok", "أقل من الحد", "Below the cut-off");
      return OK(s, "/9", T("Beighton " + s + " - " + b.ar, "Beighton " + s + " - " + b.en), b, [det("الحد المستخدم", "Cut-off used", "≥ " + cut)]);
    });

  /* ===== ENT ===== */
  function hearGrade(db) {
    return pick(db, [[20, "ok", "سمع طبيعي", "Normal hearing"], [35, "watch", "ضعف سمع بسيط", "Mild hearing loss"], [50, "high", "ضعف سمع متوسط", "Moderate hearing loss"],
      [65, "high", "ضعف سمع متوسط لشديد", "Moderately severe hearing loss"], [80, "critical", "ضعف سمع شديد", "Severe hearing loss"],
      [95, "critical", "ضعف سمع شديد جدًا", "Profound hearing loss"], [null, "critical", "فقدان سمع كامل", "Complete or total hearing loss"]]);
  }
  C("hearing_who", "درجة ضعف السمع (WHO)", "Hearing loss grade (WHO 2021)", ["ent"],
    [N("ptaR", "متوسط السمع - الودن اليمين", "Right ear PTA (0.5-4 kHz)", "dB HL", -10, 130, "vitals.ptaR", true), N("ptaL", "متوسط السمع - الودن الشمال", "Left ear PTA (0.5-4 kHz)", "dB HL", -10, 130, "vitals.ptaL", true)],
    out("الدرجة (الودن الأحسن)", "Grade (better ear)", "dB HL"), [SRC.who_hear], "series",
    function (v) {
      if (v.ptaR == null && v.ptaL == null) return FAIL(["ptaR", "ptaL"]);
      var better = v.ptaR == null ? v.ptaL : v.ptaL == null ? v.ptaR : Math.min(v.ptaR, v.ptaL), b = hearGrade(better), d = [];
      if (v.ptaR != null) d.push(det("اليمين: " + hearGrade(v.ptaR).ar, "Right: " + hearGrade(v.ptaR).en, v.ptaR + " dB"));
      if (v.ptaL != null) d.push(det("الشمال: " + hearGrade(v.ptaL).ar, "Left: " + hearGrade(v.ptaL).en, v.ptaL + " dB"));
      if (v.ptaR != null && v.ptaL != null && Math.abs(v.ptaR - v.ptaL) >= 15) { d.push(det("فرق 15 ديسيبل أو أكتر بين الودنين", "Asymmetry 15 dB or more", Math.abs(v.ptaR - v.ptaL) + " dB")); b = worse(b, band("watch", "فرق سمع بين الودنين", "Asymmetric hearing")); }
      return OK(better, "dB HL", T(b.ar + " (" + better + " dB)", b.en + " (" + better + " dB)"), b, d);
    });

  C("mcisaac", "احتمال التهاب الحلق البكتيري", "Sore throat - strep likelihood (McIsaac)", ["ent"],
    [N("temp", "الحرارة", "Temperature", "°C", 33, 43, "vitals.temp", false, { step: 0.1 }), BOOL("noCough", "مفيش كحة", "Absence of cough"),
      BOOL("nodes", "غدد رقبة أمامية وارمة ومؤلمة", "Tender anterior cervical nodes"), BOOL("exudate", "لوز وارمة أو عليها صديد", "Tonsillar swelling or exudate"), AGE(3, 120)],
    out("مجموع النقط", "Score", ""), [SRC.mcisaac, SRC.ng84], null,
    function (v) {
      var centor = (v.temp > 38 ? 1 : 0) + (v.noCough ? 1 : 0) + (v.nodes ? 1 : 0) + (v.exudate ? 1 : 0);
      var adj = v.age <= 14 ? 1 : v.age >= 45 ? -1 : 0, s = centor + adj;
      var b = s <= 1 ? band("ok", "غالبًا فيروسي - من غير مضاد حيوي", "No test, no antibiotic") : s <= 3 ? band("watch", "اعمل اختبار سريع أو مزرعة", "Rapid strep test / culture") : band("high", "احتمال بكتيري عالي", "High likelihood: test or treat per local policy");
      return OK(s, "", T("McIsaac " + s + " - " + b.ar, "McIsaac " + s + " - " + b.en), b,
        [det("Centor (من غير السن)", "Centor (without age)", String(centor)), det("تعديل السن", "Age adjustment", (adj > 0 ? "+" : "") + adj)]);
    });

  C("stop_bang", "فحص انقطاع النفس أثناء النوم", "Sleep apnoea screening (STOP-Bang)", ["ent"],
    [BOOL("snore", "شخير عالي", "Loud snoring"), BOOL("tired", "تعبان أو نعسان بالنهار", "Tired or sleepy in the daytime"), BOOL("observed", "حد لاحظ إن نفسه بيقف", "Observed stopped breathing"),
      BOOL("pressure", "ضغط عالي", "High blood pressure"), N("bmi", "مؤشر الكتلة", "BMI", "kg/m²", 10, 80, "calc.bmi_bsa"), AGE(10, 120),
      N("neck", "محيط الرقبة", "Neck circumference", "cm", 20, 70, "vitals.neck"), SEX()],
    out("مجموع النقط", "Score", "/8"), [SRC.stopbang], null,
    function (v) {
      var stop = (v.snore ? 1 : 0) + (v.tired ? 1 : 0) + (v.observed ? 1 : 0) + (v.pressure ? 1 : 0);
      var s = stop + (v.bmi > 35 ? 1 : 0) + (v.age > 50 ? 1 : 0) + (v.neck > 40 ? 1 : 0) + (v.sex === "M" ? 1 : 0);
      var hi = s >= 5 || (stop >= 2 && (v.sex === "M" || v.bmi > 35 || v.neck > 40));
      var b = hi ? band("high", "خطر عالي - يُفضّل دراسة نوم", "High risk - consider a sleep study") : s >= 3 ? band("watch", "خطر متوسط", "Intermediate risk") : band("ok", "خطر منخفض", "Low risk");
      return OK(s, "/8", T("STOP-Bang " + s + " - " + b.ar, "STOP-Bang " + s + " - " + b.en), b, []);
    });

  /* ===== Chest ===== */
  C("crb65", "شدة الالتهاب الرئوي", "Pneumonia severity (CRB-65 / CURB-65)", ["chest"],
    [BOOL("confusion", "تشوّش جديد", "New confusion"), N("rr", "معدل التنفس", "Respiratory rate", "/min", 4, 80, "vitals.rr"), SBP(), DBP(), AGE(18, 120),
      N("urea", "البولينا (Urea)", "Urea", "mg/dL", 1, 500, "labs.urea", true)],
    out("مجموع النقط", "Score", ""), [SRC.curb], null,
    function (v) {
      var crb = (v.confusion ? 1 : 0) + (v.rr >= 30 ? 1 : 0) + (v.sbp < 90 || v.dbp <= 60 ? 1 : 0) + (v.age >= 65 ? 1 : 0);
      /* urea > 7 mmol/L = urea > 42 mg/dL (BUN > 19 mg/dL) */
      var b = pick(crb, [[1, "ok", "خطر منخفض - علاج في البيت غالبًا", "Low risk - home treatment usually"], [3, "high", "متوسط - فكّر في تقييم بالمستشفى", "Intermediate - consider hospital assessment"], [null, "critical", "عالي - تحويل للمستشفى فورًا", "High - urgent hospital admission"]]);
      var d = [];
      if (v.urea != null) {
        var curb = crb + (v.urea > 42 ? 1 : 0);
        d.push(det("CURB-65 (بالبولينا)", "CURB-65 (with urea)", String(curb)));
      }
      return OK(crb, "/4", T("CRB-65 = " + crb + " - " + b.ar, "CRB-65 = " + crb + " - " + b.en), b, d);
    });

  C("peak_flow_zone", "منطقة قياس قوة النفخ", "Peak-flow zone (% personal best)", ["chest"],
    [N("pef", "قياس النهارده", "Today's PEF", "L/min", 30, 1000, "vitals.peakFlow"), N("best", "أحسن قياس للمريض", "Personal best PEF", "L/min", 30, 1000, "max(vitals.peakFlow)")],
    out("النسبة من أحسن قياس", "% of personal best", "%"), [SRC.naepp, SRC.gina], "series",
    function (v) {
      var p = v.pef / v.best * 100;
      var b = p >= 80 ? band("ok", "أخضر - مستقر", "Green - well controlled") : p >= 50 ? band("high", "أصفر - انتبه واتبع خطة العلاج", "Yellow - caution, follow the action plan") : band("critical", "أحمر - حالة طارئة", "Red - medical alert");
      return OK(Math.round(p), "%", T(Math.round(p) + "% - " + b.ar, Math.round(p) + "% - " + b.en), b, []);
    });

  C("pack_years", "حساب سنين التدخين (باكو-سنة)", "Smoking pack-years", ["chest"],
    [N("cigDay", "عدد السجاير في اليوم", "Cigarettes per day", "", 0, 200), N("years", "عدد سنين التدخين", "Years smoked", "y", 0, 90),
      N("shisha", "مرات الشيشة في اليوم", "Shisha sessions per day", "", 0, 50, null, true)],
    out("باكو-سنة", "Pack-years", "pack-years"), [SRC.uspstf_lung, SRC.gold], null,
    function (v) {
      var p = v.cigDay / 20 * v.years, d = [];
      if (v.shisha) d.push(det("الشيشة بتتسجل لوحدها (مفيش تحويل معتمد)", "Shisha recorded separately (no validated conversion)", fx(v.shisha * v.years, 0) + " session-years"));
      var b = p >= 20 ? band("high", "20 أو أكتر - يستحق فحص سرطان الرئة (50-80 سنة)", "20+ pack-years - lung cancer screening eligible (age 50-80)") : band("watch", "أقل من 20 باكو-سنة", "Under 20 pack-years");
      if (p === 0 && !v.shisha) b = band("ok", "مش مدخن", "Non-smoker");
      return OK(r(p, 1), "pack-years", T(fx(p, 1) + " باكو-سنة", fx(p, 1) + " pack-years"), b, d);
    });

  /* ===== Nephrology ===== */
  var KDIGO = { G1: ["green", "yellow", "orange"], G2: ["green", "yellow", "orange"], G3a: ["yellow", "orange", "red"], G3b: ["orange", "red", "red"], G4: ["red", "red", "red"], G5: ["red", "red", "red"] };
  var KCOL = { green: ["ok", "خطر منخفض", "Low risk"], yellow: ["watch", "خطر متوسط", "Moderately increased risk"], orange: ["high", "خطر عالي", "High risk"], red: ["critical", "خطر عالي جدًا", "Very high risk"] };
  C("kdigo_heatmap", "مرحلة مرض الكلى ودرجة الخطورة", "CKD stage and risk (KDIGO G × A)", ["nephro"],
    [N("egfr", "eGFR", "eGFR", "mL/min/1.73m²", 1, 200, "calc.egfr_ckdepi2021"), N("uacr", "نسبة الزلال للكرياتينين", "Urine albumin-creatinine ratio", "mg/g", 0, 10000, "labs.uacr")],
    out("المرحلة", "Stage", ""), [SRC.kdigo], null,
    function (v) {
      var G = v.egfr >= 90 ? "G1" : v.egfr >= 60 ? "G2" : v.egfr >= 45 ? "G3a" : v.egfr >= 30 ? "G3b" : v.egfr >= 15 ? "G4" : "G5";
      var ai = v.uacr < 30 ? 0 : v.uacr <= 300 ? 1 : 2, A = "A" + (ai + 1), col = KDIGO[G][ai], k = KCOL[col], b = band(k[0], k[1], k[2]);
      return OK(G + " " + A, "", T(G + " " + A + " - " + b.ar, G + " " + A + " - " + b.en), b, [det("eGFR / ACR", "eGFR / ACR", Math.round(v.egfr) + " · " + v.uacr + " mg/g")], { g: G, a: A, color: col });
    });

  C("cockcroft_gault", "تصفية الكرياتينين (لجرعات الأدوية)", "Creatinine clearance (Cockcroft-Gault)", ["nephro"],
    [AGE(18, 120), WT(), N("scr", "الكرياتينين", "Serum creatinine", "mg/dL", 0.1, 20, "labs.creatinine", false, { step: 0.01 }), SEX()],
    out("تصفية الكرياتينين", "Creatinine clearance", "mL/min"), [SRC.cg], null,
    function (v) {
      var c = (140 - v.age) * v.weight / (72 * v.scr) * (v.sex === "F" ? 0.85 : 1);
      var b = pick(c, [[15, "critical", "شديد - أدوية كتير ممنوعة", "Severe - many drugs contraindicated"], [30, "high", "غالبًا محتاج تعديل جرعة", "Dose adjustment usually needed"],
        [60, "watch", "راجع جرعات الكلى", "Check renal dosing"], [null, "ok", "غالبًا من غير تعديل جرعات", "No renal dose adjustment usually"]]);
      return OK(Math.round(c), "mL/min", T("CrCl " + Math.round(c) + " مل/دقيقة - " + b.ar, "CrCl " + Math.round(c) + " mL/min - " + b.en), b, [det("(140 − السن) × الوزن ÷ (72 × الكرياتينين)" + (v.sex === "F" ? " × 0.85" : ""), "(140 − age) × weight / (72 × Scr)" + (v.sex === "F" ? " × 0.85" : ""), "")]);
    }, T("مع السمنة استخدم الوزن المعدل", "Use adjusted body weight in obesity"));

  /* ===== Psychiatry ===== */
  function itemInputs(n, totalKey, max) {
    var a = [];
    for (var i = 1; i <= n; i++) a.push(SEL("q" + i, "سؤال " + i, "Item " + i, ITEM_OPTS, null, true));
    a.push(N("total", "المجموع (لو متسجل)", "Total (if recorded)", "0-" + max, 0, max, "vitals." + totalKey, true));
    return a;
  }
  function itemSum(v, n) { var s = 0, k = 0; for (var i = 1; i <= n; i++) if (v["q" + i] != null) { s += +v["q" + i]; k++; } return k ? { sum: s, count: k } : null; }
  C("phq9", "مقياس الاكتئاب PHQ-9", "Depression severity (PHQ-9)", ["psych"], itemInputs(9, "phq9", 27),
    out("المجموع", "Total", "/27"), [SRC.phq9, SRC.cssrs], "series",
    function (v) {
      var it = itemSum(v, 9), t = it ? it.sum : v.total, d = [];
      if (t == null) return FAIL(["q1", "total"]);
      if (it && it.count < 9) d.push(det("أسئلة ناقصة", "Items missing", String(9 - it.count)));
      var b = pick(t, [[5, "ok", "بسيط جدًا", "Minimal"], [10, "watch", "بسيط", "Mild"], [15, "high", "متوسط", "Moderate"], [20, "high", "متوسط لشديد", "Moderately severe"], [null, "critical", "شديد", "Severe"]]);
      var sev = b, flag = v.q9 != null && +v.q9 > 0;
      if (flag) {
        b = band("critical", "إجابة السؤال 9 (إيذاء النفس) مش صفر - قيّم الأمان فورًا", "Item 9 (self-harm) is positive - assess safety now");
        d.unshift(det("السؤال 9: أفكار إيذاء النفس", "Item 9: thoughts of self-harm", String(v.q9)));
      } else if (v.q9 == null) d.push(det("السؤال 9 مش متسجل", "Item 9 not recorded", "?"));
      d.push(det("الشدة", "Severity", sev.en));
      return OK(t, "/27", T("PHQ-9 = " + t + " - " + sev.ar, "PHQ-9 = " + t + " - " + sev.en), b, d, { item9Flag: flag });
    }, T("أي إجابة غير صفر في السؤال 9 محتاجة تقييم أمان", "Any non-zero answer to item 9 needs a safety assessment"));

  C("gad7", "مقياس القلق GAD-7", "Anxiety severity (GAD-7)", ["psych"], itemInputs(7, "gad7", 21),
    out("المجموع", "Total", "/21"), [SRC.gad7], "series",
    function (v) {
      var it = itemSum(v, 7), t = it ? it.sum : v.total;
      if (t == null) return FAIL(["q1", "total"]);
      var b = pick(t, [[5, "ok", "بسيط جدًا", "Minimal"], [10, "watch", "بسيط", "Mild"], [15, "high", "متوسط", "Moderate"], [null, "critical", "شديد", "Severe"]]);
      return OK(t, "/21", T("GAD-7 = " + t + " - " + b.ar, "GAD-7 = " + t + " - " + b.en), b, [det("حد الفحص 10 أو أكتر", "Screening cut-off 10 or more", t >= 10 ? "✓" : "—")]);
    });

  /* ===== Nutrition ===== */
  C("weight_change", "نسبة نزول/زيادة الوزن من البداية", "Weight change from baseline", ["nutrition"],
    [N("baseline", "الوزن في أول زيارة", "Baseline weight", "kg", 1, 400, "vitals.weight[first]"), N("current", "الوزن الحالي", "Current weight", "kg", 1, 400, "vitals.weight"),
      DT("baseDate", "تاريخ أول وزن", "Baseline date", "vitals.weight[first]@date", true), DT("date", "تاريخ الوزن الحالي", "Current date", "vitals.weight@date|ctx.date", true)],
    out("التغيير", "Change", "%"), [SRC.nice_whtr], "series",
    function (v) {
      var kg = v.current - v.baseline, p = kg / v.baseline * 100, d = [det("بالكيلو", "In kg", signed(kg, 1) + " kg")];
      if (v.baseDate && v.date && v.baseDate < v.date) { var mo = daysBetween(v.baseDate, v.date) / 30.4375; if (mo >= 0.5) d.push(det("المعدل في الشهر", "Rate per month", signed(kg / mo, 1) + " kg")); }
      var b = pick(p, [[-10, "ok", "نزول 10% أو أكتر", "10% or more loss"], [-5, "ok", "نزول مفيد طبيًا (5-10%)", "5-10% loss - clinically meaningful"], [5, "watch", "ثابت تقريبًا", "Stable (< 5%)"], [null, "high", "زيادة 5% أو أكتر", "Gain 5% or more"]]);
      return OK(r(p, 1), "%", T(signed(p, 1) + "% (" + signed(kg, 1) + " كجم)", signed(p, 1) + "% (" + signed(kg, 1) + " kg)"), b, d);
    }, T("النزول من غير قصد أكتر من 5% في 6-12 شهر محتاج تقييم", "Unintentional loss > 5% in 6-12 months needs assessment"));

  var ACT = [O(1.2, "مفيش رياضة", "Sedentary"), O(1.375, "نشاط خفيف", "Light"), O(1.55, "نشاط متوسط", "Moderate"), O(1.725, "نشيط", "Active"), O(1.9, "نشيط جدًا", "Very active")];
  C("mifflin_tdee", "احتياج السعرات اليومي", "Energy needs (Mifflin-St Jeor)", ["nutrition"],
    [WT(), HT(), AGE(18, 120), SEX(), SEL("activity", "مستوى النشاط", "Activity level", ACT, null, true, 1.2)],
    out("السعرات في اليوم", "Daily energy", "kcal/day"), [SRC.mifflin], null,
    function (v) {
      var ree = 10 * v.weight + 6.25 * v.height - 5 * v.age + (v.sex === "F" ? -161 : 5), t = ree * (+v.activity || 1.2);
      return OK(Math.round(t), "kcal/day", T(Math.round(t) + " سعر في اليوم", Math.round(t) + " kcal/day"), null,
        [det("الحرق وقت الراحة", "Resting energy", Math.round(ree) + " kcal"), det("لنزول الوزن (ناقص 500-750)", "For weight loss (minus 500-750)", Math.round(t - 750) + " - " + Math.round(t - 500) + " kcal"),
          det("معاملات النشاط تقريبية", "Activity factors are approximate", String(v.activity))], { ree: Math.round(ree) });
    });

  C("ibw_abw", "الوزن المثالي والوزن المعدل", "Ideal and adjusted body weight", ["nutrition"], [HT(), WT(), SEX()],
    out("الوزن المثالي", "Ideal body weight", "kg"), [SRC.devine], null,
    function (v) {
      var inch = v.height / 2.54, ibw = (v.sex === "F" ? 45.5 : 50) + 2.3 * (inch - 60), adj = ibw + 0.4 * (v.weight - ibw), pct = v.weight / ibw * 100;
      var b = pick(pct, [[90, "watch", "أقل من المثالي", "Below ideal"], [120, "ok", "قريب من المثالي", "Near ideal"], [null, "watch", "أكتر من 120% - استخدم الوزن المعدل للجرعات", "Above 120% of IBW - use adjusted weight for dosing"]]);
      var d = [det("الوزن المعدل", "Adjusted body weight", fx(adj, 1) + " kg"), det("نسبة الوزن الفعلي للمثالي", "Actual / ideal", fx(pct, 0) + "%")];
      if (v.height < 152) d.push(det("المعادلة مش دقيقة تحت 152 سم", "Equation less valid under 152 cm", "!"));
      return OK(r(ibw, 1), "kg", T("المثالي " + fx(ibw, 1) + " كجم، المعدل " + fx(adj, 1) + " كجم", "IBW " + fx(ibw, 1) + " kg, adjusted " + fx(adj, 1) + " kg"), b, d, { adjbw: r(adj, 1) });
    });

  C("metsyn_idf", "متلازمة الأيض (IDF)", "Metabolic syndrome (IDF)", ["nutrition"],
    [SEX(), N("waist", "محيط الوسط", "Waist", "cm", 40, 250, "vitals.waist", true), N("bmi", "مؤشر الكتلة", "BMI", "kg/m²", 10, 80, "calc.bmi_bsa", true),
      N("tg", "الدهون الثلاثية", "Triglycerides", "mg/dL", 10, 5000, "labs.tg", true), N("hdl", "HDL", "HDL", "mg/dL", 5, 200, "labs.hdl", true),
      N("sbp", "الضغط الانقباضي", "Systolic BP", "mmHg", 50, 300, "vitals.bp.0", true), N("dbp", "الضغط الانبساطي", "Diastolic BP", "mmHg", 20, 200, "vitals.bp.1", true),
      N("fpg", "سكر صايم", "Fasting glucose", "mg/dL", 20, 800, "vitals.fbs|labs.fbs", true),
      BOOL("tgTx", "بياخد علاج للدهون الثلاثية", "Treated for high TG"), BOOL("hdlTx", "بياخد علاج لـ HDL", "Treated for low HDL"),
      BOOL("bpTx", "بياخد علاج ضغط", "On BP treatment"), BOOL("dm", "عنده سكر", "Known diabetes")],
    out("عدد المعايير", "Criteria met", ""), [SRC.idf], null,
    function (v) {
      if (v.waist == null && v.bmi == null) return FAIL(["waist"]);
      var central = (v.waist != null && v.waist >= (v.sex === "F" ? 80 : 94)) || (v.bmi != null && v.bmi > 30);
      var c = [
        ["tg", v.tgTx || (v.tg != null && v.tg >= 150), "دهون ثلاثية 150 أو أكتر", "TG 150 or more"],
        ["hdl", v.hdlTx || (v.hdl != null && v.hdl < (v.sex === "F" ? 50 : 40)), "HDL واطي", "Low HDL"],
        ["bp", v.bpTx || (v.sbp != null && v.sbp >= 130) || (v.dbp != null && v.dbp >= 85), "ضغط 130/85 أو أكتر", "BP 130/85 or more"],
        ["fpg", v.dm || (v.fpg != null && v.fpg >= 100), "سكر صايم 100 أو أكتر", "Fasting glucose 100 or more"]];
      var n = 0, d = [det("سمنة البطن (94 للرجل، 80 للست)", "Central obesity (94 M / 80 F)", central ? "✓" : "—")];
      for (var i = 0; i < c.length; i++) { if (c[i][1]) n++; d.push(det(c[i][2], c[i][3], c[i][1] ? "✓" : "—")); }
      var met = central && n >= 2;
      var b = met ? band("high", "متلازمة الأيض موجودة", "Metabolic syndrome present") : band("ok", "المعايير مش مكتملة", "Criteria not met");
      return OK(n + (central ? 1 : 0), "/5", T(b.ar, b.en), b, d, { met: met });
    });

  /* ===== Neurology ===== */
  SRC.gcs = S("Teasdale G, Jennett B. Assessment of coma and impaired consciousness. Lancet 1974;2:81 / Glasgow Coma Scale", "https://www.glasgowcomascale.org/");
  SRC.abcd2 = S("Johnston SC et al. ABCD2 score. Lancet 2007;369:283", "https://pubmed.ncbi.nlm.nih.gov/17258668/");
  SRC.ng128 = S("NICE NG128 Stroke and TIA (2019, updated 2022): refer every suspected TIA within 24 h", "https://www.nice.org.uk/guidance/ng128");
  var GCS_E = [O(4, "4 - بيفتح لوحده", "4 - Spontaneous"), O(3, "3 - لما تكلّمه", "3 - To sound"), O(2, "2 - مع الضغط (الألم)", "2 - To pressure"), O(1, "1 - مبيفتحش", "1 - None")];
  var GCS_V = [O(5, "5 - عارف هو فين وإمتى", "5 - Oriented"), O(4, "4 - متلخبط", "4 - Confused"), O(3, "3 - كلمات بس", "3 - Words"), O(2, "2 - أصوات بس", "2 - Sounds"), O(1, "1 - مفيش", "1 - None")];
  var GCS_M = [O(6, "6 - بينفّذ الأوامر", "6 - Obeys commands"), O(5, "5 - بيحدد مكان الألم", "5 - Localising"), O(4, "4 - بيسحب إيده (ثني طبيعي)", "4 - Normal flexion"), O(3, "3 - ثني غير طبيعي", "3 - Abnormal flexion"), O(2, "2 - فرد", "2 - Extension"), O(1, "1 - مفيش", "1 - None")];
  C("gcs", "مقياس جلاسكو للوعي (GCS)", "Glasgow Coma Scale (GCS)", ["neuro", "surg"],
    [SEL("e", "فتح العين (E)", "Eye opening (E)", GCS_E, null, true), SEL("vb", "الكلام (V)", "Verbal response (V)", GCS_V, null, true), SEL("m", "الحركة (M)", "Motor response (M)", GCS_M, null, true),
      N("total", "المجموع (لو متسجل)", "Total (if recorded)", "3-15", 3, 15, "vitals.gcs", true)],
    out("المجموع", "Total", "/15"), [SRC.gcs], "series",
    function (v) {
      var parts = v.e != null && v.vb != null && v.m != null, t = parts ? v.e + v.vb + v.m : v.total, d = [];
      if (t == null) return FAIL(["e", "vb", "m"]);
      if (parts) d.push(det("E + V + M", "E + V + M", "E" + v.e + " V" + v.vb + " M" + v.m));
      else d.push(det("المجموع من قياس الممرضة، سجّل E و V و M للتفاصيل", "Total from the nurse reading; record E, V, M for detail", String(t)));
      var b = t === 15 ? band("ok", "واعي تمامًا", "Fully conscious") : t >= 13 ? band("watch", "إصابة بسيطة (13-14)", "Mild (13-14)") : t >= 9 ? band("high", "متوسط (9-12)", "Moderate (9-12)") : band("critical", "شديد (8 أو أقل) - تأمين مجرى الهوا", "Severe (8 or less) - protect the airway");
      return OK(t, "/15", T("GCS " + t + " - " + b.ar, "GCS " + t + " - " + b.en), b, d);
    }, T("قول المكوّنات (E V M) مش المجموع بس", "Report the components (E V M), not only the total"));

  C("abcd2", "خطورة الجلطة بعد نوبة نقص تروية عابرة (ABCD2)", "Stroke risk after TIA (ABCD2)", ["neuro"],
    [AGE(18, 120), SBP(), DBP(),
      SEL("clin", "الأعراض", "Clinical features", [O(2, "ضعف في ناحية واحدة", "Unilateral weakness"), O(1, "اضطراب في الكلام من غير ضعف", "Speech disturbance without weakness"), O(0, "غير كده", "Other")]),
      SEL("dur", "مدة الأعراض", "Duration", [O(2, "٦٠ دقيقة أو أكتر", "60 min or more"), O(1, "١٠-٥٩ دقيقة", "10-59 min"), O(0, "أقل من ١٠ دقايق", "Under 10 min")]),
      BOOL("dm", "عنده سكر", "Diabetes")],
    out("مجموع النقط", "Score", "/7"), [SRC.abcd2, SRC.ng128], null,
    function (v) {
      var s = (v.age >= 60 ? 1 : 0) + (v.sbp >= 140 || v.dbp >= 90 ? 1 : 0) + v.clin + v.dur + (v.dm ? 1 : 0);
      var b = s >= 6 ? band("critical", "خطورة عالية (خطر جلطة خلال يومين حوالي 8%)", "High (2-day stroke risk about 8%)") : s >= 4 ? band("high", "خطورة متوسطة (حوالي 4% خلال يومين)", "Moderate (about 4% at 2 days)") : band("watch", "خطورة أقل (حوالي 1% خلال يومين)", "Lower (about 1% at 2 days)");
      return OK(s, "/7", T("ABCD2 = " + s + " - " + b.ar, "ABCD2 = " + s + " - " + b.en), b,
        [det("أي اشتباه نقص تروية عابر يتحوّل لعيادة جلطات خلال 24 ساعة مهما كانت النتيجة", "Refer every suspected TIA for specialist assessment within 24 h, whatever the score", "NICE NG128")]);
    }, T("النتيجة للتوثيق ومش بتأخّر التحويل", "For documentation; it never delays referral"));

  /* ===== Urology ===== */
  SRC.ipss = S("Barry MJ et al. AUA symptom index for BPH. J Urol 1992;148:1549 (IPSS)", "https://pubmed.ncbi.nlm.nih.gov/1279218/");
  SRC.eau_luts = S("EAU Guidelines: Management of non-neurogenic male LUTS", "https://uroweb.org/guidelines/management-of-non-neurogenic-male-luts");
  SRC.eau_pca = S("EAU-EANM-ESTRO-ESUR-ISUP-SIOG Guidelines on Prostate Cancer (PSA density 0.15 ng/mL/cc)", "https://uroweb.org/guidelines/prostate-cancer");
  SRC.benson = S("Benson MC et al. Prostate specific antigen density. J Urol 1992;147:815", "https://pubmed.ncbi.nlm.nih.gov/1371554/");
  var IPSS_O = [O(0, "0 - خالص", "0 - Not at all"), O(1, "1 - أقل من مرة من 5", "1 - Less than 1 in 5"), O(2, "2 - أقل من النص", "2 - Less than half"), O(3, "3 - حوالي النص", "3 - About half"), O(4, "4 - أكتر من النص", "4 - More than half"), O(5, "5 - تقريبًا دايمًا", "5 - Almost always")];
  var IPSS_N = [O(0, "0 - ولا مرة", "0 - None"), O(1, "1 - مرة", "1 - Once"), O(2, "2 - مرتين", "2 - Twice"), O(3, "3 - 3 مرات", "3 - 3 times"), O(4, "4 - 4 مرات", "4 - 4 times"), O(5, "5 - 5 أو أكتر", "5 - 5 or more")];
  var IPSS_Q = [["q1", "إحساس إن المثانة مفضيتش", "Incomplete emptying"], ["q2", "بيدخل الحمام تاني قبل ساعتين", "Frequency (again within 2 h)"], ["q3", "البول بيقف ويرجع", "Intermittency"],
    ["q4", "مش قادر يستحمل لما يحس", "Urgency"], ["q5", "البول ضعيف", "Weak stream"], ["q6", "بيزق عشان يبدأ", "Straining"]];
  C("ipss", "أعراض البروستاتا (IPSS)", "Prostate symptom score (IPSS)", ["uro"],
    IPSS_Q.map(function (q) { return SEL(q[0], q[1], q[2], IPSS_O, null, true); }).concat([SEL("q7", "بيصحى بالليل يدخل الحمام", "Nocturia", IPSS_N, null, true),
      SEL("qol", "رضاه لو فضل كده", "Quality of life if it stays like this", [O(0, "0 - مبسوط جدًا", "0 - Delighted"), O(1, "1 - مبسوط", "1 - Pleased"), O(2, "2 - راضي غالبًا", "2 - Mostly satisfied"), O(3, "3 - نص ونص", "3 - Mixed"), O(4, "4 - مش راضي غالبًا", "4 - Mostly dissatisfied"), O(5, "5 - زعلان", "5 - Unhappy"), O(6, "6 - وحش جدًا", "6 - Terrible")], null, true),
      N("total", "المجموع (لو متسجل)", "Total (if recorded)", "0-35", 0, 35, null, true)]),
    out("المجموع", "Total", "/35"), [SRC.ipss, SRC.eau_luts], "series",
    function (v) {
      var s = 0, k = 0, d = [];
      for (var i = 1; i <= 7; i++) if (v["q" + i] != null) { s += +v["q" + i]; k++; }
      var t = k ? s : v.total;
      if (t == null) return FAIL(["q1", "total"]);
      if (k && k < 7) d.push(det("أسئلة ناقصة", "Items missing", String(7 - k)));
      if (v.qol != null) d.push(det("جودة الحياة (0-6)", "Quality of life (0-6)", String(v.qol)));
      var b = t <= 7 ? band("ok", "أعراض بسيطة (0-7)", "Mild (0-7)") : t <= 19 ? band("watch", "أعراض متوسطة (8-19)", "Moderate (8-19)") : band("high", "أعراض شديدة (20-35)", "Severe (20-35)");
      return OK(t, "/35", T("IPSS " + t + " - " + b.ar, "IPSS " + t + " - " + b.en), b, d);
    });

  C("psa_density", "كثافة PSA", "PSA density", ["uro"],
    [N("psa", "PSA الكلي", "Total PSA", "ng/mL", 0.01, 1000, "labs.psa", false, { step: 0.01 }),
      N("vol", "حجم البروستاتا (سونار أو رنين)", "Prostate volume (US or MRI)", "mL", 5, 400, null, true),
      N("l", "الطول", "Length", "cm", 1, 15, null, true, { step: 0.1 }), N("w", "العرض", "Width", "cm", 1, 15, null, true, { step: 0.1 }), N("h", "الارتفاع", "Height", "cm", 1, 15, null, true, { step: 0.1 })],
    out("كثافة PSA", "PSA density", "ng/mL/cc"), [SRC.eau_pca, SRC.benson], null,
    function (v) {
      var vol = v.vol, d = [];
      if (vol == null && v.l != null && v.w != null && v.h != null) { vol = v.l * v.w * v.h * 0.52; d.push(det("الحجم = الطول × العرض × الارتفاع × 0.52", "Volume = L × W × H × 0.52 (ellipsoid)", fx(vol, 0) + " mL")); }
      if (vol == null) return FAIL(["vol"]);
      var pd = v.psa / vol;
      var b = pd >= 0.15 ? band("high", "0.15 أو أكتر: احتمال أعلى لسرطان مهم، فكّر في رنين البروستاتا", "0.15 or more: higher risk of significant cancer, consider prostate MRI") : band("ok", "أقل من 0.15", "Under 0.15");
      return OK(r(pd, 2), "ng/mL/cc", T("كثافة PSA " + fixed(pd, 2) + " - " + b.ar, "PSA density " + fixed(pd, 2) + " - " + b.en), b, d.concat([det("PSA ÷ الحجم", "PSA / volume", v.psa + " / " + fx(vol, 0))]));
    });

  /* ===== Physiotherapy ===== */
  SRC.tug = S("Podsiadlo D, Richardson S. The timed Up & Go. J Am Geriatr Soc 1991;39:142", "https://pubmed.ncbi.nlm.nih.gov/1991946/");
  SRC.steadi = S("CDC STEADI - Timed Up & Go (12 seconds or more = fall risk)", "https://www.cdc.gov/steadi/media/pdfs/STEADI-Assessment-TUG-508.pdf");
  C("tug", "اختبار القيام والمشي (TUG)", "Timed Up and Go (TUG)", ["physio", "gp"],
    [N("sec", "الوقت (يقوم من الكرسي، يمشي ٣ متر، يرجع ويقعد)", "Time (stand up, walk 3 m, turn, walk back, sit)", "s", 3, 300, "vitals.tug", false, { step: 0.1 }),
      BOOL("aid", "بيستخدم عكاز أو مشاية", "Uses a walking aid")],
    out("الوقت", "Time", "s"), [SRC.tug, SRC.steadi], "series",
    function (v) {
      var b = v.sec >= 12 ? band("high", "12 ثانية أو أكتر: خطر وقوع أعلى", "12 s or more: higher fall risk") : band("ok", "أقل من 12 ثانية", "Under 12 s");
      var d = [det(v.sec >= 20 ? "20 ثانية أو أكتر: محتاج مساعدة في الحركة غالبًا" : "أقل من 20 ثانية: بيتحرك لوحده غالبًا", v.sec >= 20 ? "20 s or more: usually needs help with mobility" : "Under 20 s: usually independent", "")];
      if (v.aid) d.push(det("اتعمل بالعكاز أو المشاية", "Done with the walking aid", "✓"));
      return OK(r(v.sec, 1), "s", T("TUG " + fx(v.sec, 1) + " ث - " + b.ar, "TUG " + fx(v.sec, 1) + " s - " + b.en), b, d);
    });

  /* ===== General surgery ===== */
  SRC.alvarado = S("Alvarado A. A practical score for the early diagnosis of acute appendicitis. Ann Emerg Med 1986;15:557", "https://pubmed.ncbi.nlm.nih.gov/3963537/");
  var ALV = [["migr", "الألم نزل لتحت يمين", "Pain migrating to the right iliac fossa", 1], ["anorexia", "فقدان شهية", "Anorexia", 1], ["nv", "غثيان أو ترجيع", "Nausea or vomiting", 1],
    ["tender", "ألم عند الضغط تحت يمين", "Right iliac fossa tenderness", 2], ["rebound", "ألم لما تشيل إيدك (Rebound)", "Rebound tenderness", 1], ["shift", "نسبة النيوتروفيل أكتر من 75%", "Neutrophils over 75% (left shift)", 1]];
  C("alvarado", "احتمال الزايدة (Alvarado)", "Appendicitis likelihood (Alvarado)", ["surg"],
    ALV.map(function (a) { return BOOL(a[0], a[1] + " (+" + a[3] + ")", a[2] + " (+" + a[3] + ")"); }).concat([
      N("temp", "الحرارة", "Temperature", "°C", 33, 43, "vitals.temp", false, { step: 0.1 }), N("wbc", "كرات الدم البيضا", "White cells", "×10³/µL", 0.5, 100, "labs.wbc", true, { step: 0.1 })]),
    out("مجموع النقط", "Score", "/10"), [SRC.alvarado], null,
    function (v) {
      var s = 0, d = [];
      for (var i = 0; i < ALV.length; i++) if (v[ALV[i][0]]) s += ALV[i][3];
      if (v.temp >= 37.3) { s += 1; d.push(det("حرارة 37.3 أو أكتر (+1)", "Temperature 37.3 °C or more (+1)", fx(v.temp, 1))); }
      if (v.wbc != null && v.wbc > 10) { s += 2; d.push(det("كرات بيضا أكتر من 10 (+2)", "WBC over 10 (+2)", fx(v.wbc, 1))); }
      else if (v.wbc == null) d.push(det("كرات الدم البيضا مش متسجلة (ممكن تزوّد نقطتين)", "WBC not recorded (could add 2 points)", "?"));
      var b = s >= 9 ? band("critical", "زايدة غالبًا جدًا (9-10)", "Very probable (9-10)") : s >= 7 ? band("high", "زايدة محتملة (7-8)", "Probable (7-8)") : s >= 5 ? band("watch", "ممكن (5-6): متابعة أو أشعة", "Possible (5-6): observe or image") : band("ok", "مستبعدة غالبًا (0-4)", "Unlikely (0-4)");
      return OK(s, "/10", T("Alvarado " + s + " - " + b.ar, "Alvarado " + s + " - " + b.en), b, d);
    }, T("في الأطفال والحوامل الدقة أقل", "Less accurate in children and pregnancy"));

  /* ===== Vascular ===== */
  SRC.aha_pad = S("2016 AHA/ACC Guideline on lower extremity peripheral artery disease (Gerhard-Herman et al., Circulation 2017;135:e726)", "https://www.ahajournals.org/doi/10.1161/CIR.0000000000000471");
  function abiBand(x) {
    if (x > 1.4) return band("watch", "أكتر من 1.40: شرايين متكلسة، اعمل مؤشر الصباع", "Over 1.40: non-compressible, check toe-brachial index");
    if (x >= 1.0) return band("ok", "طبيعي (1.00-1.40)", "Normal (1.00-1.40)");
    if (x >= 0.91) return band("watch", "على الحدود (0.91-0.99)", "Borderline (0.91-0.99)");
    if (x > 0.4) return band("high", "قصور شرياني (0.90 أو أقل)", "Peripheral artery disease (0.90 or less)");
    return band("critical", "قصور شديد (0.40 أو أقل)", "Severe (0.40 or less)");
  }
  C("abi", "مؤشر الكاحل للذراع (ABI)", "Ankle-brachial index (ABI)", ["vasc"],
    [N("brach", "أعلى ضغط انقباضي في الدراعين", "Higher arm systolic pressure", "mmHg", 50, 300, "vitals.bp.0", true),
      N("ankR", "ضغط الكاحل اليمين (الأعلى)", "Right ankle pressure (higher of DP/PT)", "mmHg", 0, 350, null, true),
      N("ankL", "ضغط الكاحل الشمال (الأعلى)", "Left ankle pressure (higher of DP/PT)", "mmHg", 0, 350, null, true),
      N("abiR", "المؤشر اليمين (لو متسجل)", "Right ABI (if recorded)", "", 0.1, 2.5, "vitals.abiR", true, { step: 0.01 }),
      N("abiL", "المؤشر الشمال (لو متسجل)", "Left ABI (if recorded)", "", 0.1, 2.5, "vitals.abiL", true, { step: 0.01 })],
    out("المؤشر الأقل", "Lower ABI", ""), [SRC.aha_pad], "series",
    function (v) {
      var R = v.ankR != null && v.brach ? v.ankR / v.brach : v.abiR, Lf = v.ankL != null && v.brach ? v.ankL / v.brach : v.abiL;
      if (R == null && Lf == null) return FAIL(["ankR", "ankL"]);
      var d = [];
      if (R != null) d.push(det("اليمين: " + abiBand(R).ar, "Right: " + abiBand(R).en, fixed(R, 2)));
      if (Lf != null) d.push(det("الشمال: " + abiBand(Lf).ar, "Left: " + abiBand(Lf).en, fixed(Lf, 2)));
      var low = R == null ? Lf : Lf == null ? R : Math.min(R, Lf), b = abiBand(low);
      if (R != null && Lf != null && Math.max(R, Lf) > 1.4) b = worse(b, abiBand(Math.max(R, Lf)));
      return OK(r(low, 2), "", T("ABI " + fixed(low, 2) + " - " + b.ar, "ABI " + fixed(low, 2) + " - " + b.en), b, d);
    }, T("ABI = ضغط الكاحل ÷ أعلى ضغط في الدراعين", "ABI = ankle pressure / higher arm pressure"));

  /* ===== Oncology ===== */
  SRC.ecog = S("Oken MM et al. Toxicity and response criteria of the ECOG. Am J Clin Oncol 1982;5:649 / ECOG-ACRIN", "https://ecog-acrin.org/resources/ecog-performance-status/");
  SRC.khorana = S("Khorana AA et al. Development and validation of a predictive model for chemotherapy-associated thrombosis. Blood 2008;111:4902", "https://pubmed.ncbi.nlm.nih.gov/18216292/");
  SRC.asco_vte = S("ASCO guideline update: VTE prophylaxis and treatment in cancer (Key NS et al., J Clin Oncol 2023)", "https://ascopubs.org/doi/10.1200/JCO.23.00294");
  C("ecog", "الحالة الوظيفية لمريض الأورام (ECOG)", "Performance status (ECOG)", ["onco"],
    [SEL("ps", "الحالة", "Status", [O(0, "0 - نشيط تمامًا زي قبل المرض", "0 - Fully active"), O(1, "1 - شغل خفيف، مش بيقدر على المجهود", "1 - Light work only, restricted in strenuous activity"),
      O(2, "2 - بيخدم نفسه، في السرير أقل من نص اليوم", "2 - Self-care, up more than half the day"), O(3, "3 - خدمة نفسه محدودة، في السرير أكتر من نص اليوم", "3 - Limited self-care, in bed more than half the day"),
      O(4, "4 - في السرير تمامًا ومحتاج حد يخدمه", "4 - Completely disabled, bed-bound")], null)],
    out("الدرجة", "Grade", "/4"), [SRC.ecog], "series",
    function (v) {
      var b = v.ps <= 1 ? band("ok", "حالة كويسة للعلاج", "Good performance status") : v.ps === 2 ? band("watch", "متوسطة: العلاج بحذر", "Intermediate: treat with care") : band("high", "ضعيفة: راجع هدف العلاج", "Poor: review the aim of treatment");
      return OK(v.ps, "/4", T("ECOG " + v.ps + " - " + b.ar, "ECOG " + v.ps + " - " + b.en), b, []);
    });
  C("khorana", "خطر الجلطات مع العلاج الكيماوي (Khorana)", "Chemotherapy VTE risk (Khorana)", ["onco"],
    [SEL("site", "مكان الورم", "Cancer site", [O(2, "معدة أو بنكرياس (+2)", "Stomach or pancreas (+2)"), O(1, "رئة، ليمفوما، نسائي، مثانة، خصية (+1)", "Lung, lymphoma, gynaecological, bladder, testicular (+1)"), O(0, "غير كده (0)", "Other (0)")]),
      N("plt", "الصفايح قبل الكيماوي", "Pre-chemotherapy platelets", "×10³/µL", 1, 2000, "labs.plt"), N("hb", "الهيموجلوبين", "Haemoglobin", "g/dL", 2, 25, "labs.hb", false, { step: 0.1 }),
      BOOL("esa", "بياخد منشطات كرات الدم الحمرا", "On erythropoiesis-stimulating agents"), N("wbc", "كرات الدم البيضا", "White cells", "×10³/µL", 0.1, 200, "labs.wbc", false, { step: 0.1 }),
      N("bmi", "مؤشر الكتلة", "BMI", "kg/m²", 10, 80, "calc.bmi_bsa")],
    out("مجموع النقط", "Score", ""), [SRC.khorana, SRC.asco_vte], null,
    function (v) {
      var d = [], s = v.site;
      if (v.plt >= 350) { s++; d.push(det("صفايح 350 أو أكتر (+1)", "Platelets 350 or more (+1)", String(v.plt))); }
      if (v.hb < 10 || v.esa) { s++; d.push(det("هيموجلوبين أقل من 10 أو منشطات (+1)", "Hb under 10 or ESA (+1)", fx(v.hb, 1))); }
      if (v.wbc > 11) { s++; d.push(det("كرات بيضا أكتر من 11 (+1)", "WBC over 11 (+1)", fx(v.wbc, 1))); }
      if (v.bmi >= 35) { s++; d.push(det("مؤشر الكتلة 35 أو أكتر (+1)", "BMI 35 or more (+1)", fx(v.bmi, 1))); }
      var b = s >= 3 ? band("high", "خطر عالي (3 أو أكتر)", "High risk (3 or more)") : s >= 1 ? band("watch", "خطر متوسط (1-2)", "Intermediate risk (1-2)") : band("ok", "خطر منخفض (0)", "Low risk (0)");
      if (s >= 2) d.push(det("2 أو أكتر: ASCO بتقترح مناقشة الوقاية من الجلطات لو مفيش خطر نزيف عالي", "2 or more: ASCO suggests discussing thromboprophylaxis if bleeding risk is not high", "ASCO 2023"));
      return OK(s, "", T("Khorana " + s + " - " + b.ar, "Khorana " + s + " - " + b.en), b, d);
    });

  /* ===== OB/GYN: antenatal schedule (WHO 2016 eight contacts, anti-D at 28 weeks if Rh negative) ===== */
  SRC.who_anc = S("WHO recommendations on antenatal care for a positive pregnancy experience (2016): 8 contacts", "https://www.who.int/publications/i/item/9789241549912");
  var ANC_WEEKS = [12, 20, 26, 30, 34, 36, 38, 40];
  C("anc_schedule", "جدول متابعة الحمل وحقنة Anti-D", "Antenatal schedule and anti-D", ["gyn"],
    [LMP(), CYCLE(), SEL("rh", "Rh الأم", "Mother's Rh", [O("+", "موجب (+)", "Positive (+)"), O("-", "سالب (−)", "Negative (−)")], "patient.pregnancy.rh|patient.rh", true), TODAY()],
    out("عمر الحمل", "Gestational age", ""), [SRC.who_anc, SRC.ng201], null,
    function (v, opts) {
      var date = v.date || (opts && opts.date) || today(), cyc = v.cycle || 28, g = fromLmp(v.lmp, date, cyc);
      if (!g || g.gaWeeks < 0 || g.gaWeeks > 43) return FAIL(["lmp"], T("التاريخ مش مناسب لحمل حالي", "Date does not fit a current pregnancy"));
      var ga = g.gaWeeks + g.gaDays / 7, next = null, d = [];
      ANC_WEEKS.forEach(function (w) {
        var on = addDays(v.lmp, w * 7 + (cyc - 28)), st = ga >= w + 1 ? "done" : ga >= w - 1 ? "now" : "next";
        if (!next && st !== "done") next = { week: w, date: on, st: st };
        d.push(det("الزيارة " + w + " أسبوع" + (st === "done" ? " (فاتت)" : st === "now" ? " (دلوقتي)" : ""), "Contact at " + w + " weeks" + (st === "done" ? " (past)" : st === "now" ? " (now)" : ""), on));
      });
      var b = band("ok", next ? "الزيارة الجاية أسبوع " + next.week : "خلصت الزيارات - خطة بعد ميعاد الولادة", next ? "Next contact at week " + next.week : "All contacts done - plan past the due date"), antiD = null;
      if (v.rh === "-") {
        antiD = addDays(v.lmp, 28 * 7 + (cyc - 28));
        if (g.gaWeeks >= 28 && g.gaWeeks < 30) b = band("high", "Rh سالب: حقنة Anti-D مستحقة دلوقتي (أسبوع 28)", "Rh negative: anti-D due now (week 28)");
        else if (g.gaWeeks < 28) b = band("watch", "Rh سالب: Anti-D في أسبوع 28", "Rh negative: anti-D at week 28");
        d.unshift(det("ميعاد حقنة Anti-D", "Anti-D due date", antiD));
      }
      var dt = dateText(g.edd);
      return OK(g.gaWeeks + "+" + g.gaDays, "", T(arWeeks(g.gaWeeks) + (g.gaDays ? " و" + arDays(g.gaDays) : "") + " - الولادة " + dt.ar, g.gaWeeks + "+" + g.gaDays + " weeks - due " + dt.en), b, d,
        { edd: g.edd, next: next, antiD: antiD, weeks: ANC_WEEKS.slice() });
    });

  /* ---------------- run ---------------- */
  function isEmpty(x) { return x === undefined || x === null || x === ""; }
  function run(id, inputs, opts) {
    try {
      var c = CATALOG[id];
      if (!c) return extend(FAIL([]), { error: "unknown" });
      inputs = inputs || {}; opts = opts || {};
      var v = {}, missing = [];
      for (var i = 0; i < c.inputs.length; i++) {
        var d = c.inputs[i], x = inputs[d.key];
        if (isEmpty(x) && d.key === "date") x = opts.date || today();
        if (isEmpty(x) && d["default"] !== undefined) x = d["default"];
        if (d.type === "bool") { v[d.key] = x === true || x === "true" || x === 1 || x === "1" || x === "on" || x === "yes"; continue; }
        if (isEmpty(x)) { if (!d.optional) missing.push(d.key); v[d.key] = null; continue; }
        if (d.type === "number") {
          var n = num(x);
          if (n == null || (d.min != null && n < d.min) || (d.max != null && n > d.max)) { missing.push(d.key); v[d.key] = null; continue; }
          v[d.key] = n;
        } else if (d.type === "select") {
          var hit = null;
          for (var j = 0; j < d.options.length; j++) if (String(d.options[j].v) === String(x)) hit = d.options[j];
          if (!hit) { missing.push(d.key); v[d.key] = null; continue; }
          v[d.key] = hit.v;
        } else if (d.type === "date") {
          if (!isIso(String(x))) { missing.push(d.key); v[d.key] = null; continue; }
          v[d.key] = String(x);
        } else v[d.key] = x;
      }
      if (missing.length) return FAIL(missing);
      var res = FN[id](v, opts);
      if (!res) return FAIL([]);
      if (!res.text) res.text = T("", "");
      return res;
    } catch (e) {
      return extend(FAIL([]), { error: String(e && e.message || e) });
    }
  }

  /* ---------------- prefill ---------------- */
  function sortedVitals(ctx) {
    var a = (ctx && ctx.vitals) ? ctx.vitals.slice() : [];
    a.sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : 0; });
    return a;
  }
  function getPath(o, parts) { for (var i = 0; i < parts.length && o != null; i++) o = o[parts[i]]; return o; }
  function resolve(path, ctx, depth) {
    var alts = String(path).split("|");
    for (var i = 0; i < alts.length; i++) { var res = resolveOne(alts[i], ctx, depth); if (res && !isEmpty(res.value)) return res; }
    return null;
  }
  function resolveOne(p, ctx, depth) {
    var m = /^(.+?)(>=|<=|>|<)(-?\d+(?:\.\d+)?)$/.exec(p);
    if (m) {
      var base = resolveOne(m[1], ctx, depth); if (!base || num(base.value) == null) return null;
      var a = num(base.value), b = +m[3];
      return { value: m[2] === ">=" ? a >= b : m[2] === "<=" ? a <= b : m[2] === ">" ? a > b : a < b, src: base.src };
    }
    if (p === "ctx.date") return ctx && ctx.date ? { value: ctx.date, src: null } : null;
    var mx = /^max\(vitals\.([A-Za-z0-9]+)\)$/.exec(p);
    if (mx) {
      var rows = sortedVitals(ctx), best = null;
      for (var k = 0; k < rows.length; k++) { var val = num(rows[k][mx[1]]); if (val != null && (!best || val > best.v)) best = { v: val, date: rows[k].date }; }
      return best ? { value: best.v, src: { kind: "vmax", date: best.date } } : null;
    }
    var vm = /^vitals\.([A-Za-z0-9]+)(?:\.(\d+))?(?:\[(first|last)\])?(@date)?$/.exec(p);
    if (vm) {
      var vr = sortedVitals(ctx);
      if (vm[1] === "date") return vr.length ? { value: vr[0].date, src: null } : null;
      var order = vm[3] === "first" ? vr.slice().reverse() : vr;
      for (var q = 0; q < order.length; q++) {
        var x = order[q][vm[1]];
        if (vm[2] != null && x instanceof Array) x = x[+vm[2]];
        if (!isEmpty(x)) return vm[4] ? { value: order[q].date, src: null } : { value: x, src: { kind: vm[3] === "first" ? "vfirst" : "v", date: order[q].date } };
      }
      return null;
    }
    var lm = /^labs\.([A-Za-z0-9]+)(@date)?$/.exec(p);
    if (lm) {
      var labs = (ctx && ctx.labs) || [], hit = null;
      for (var L = 0; L < labs.length; L++) if (labs[L] && labs[L].test === lm[1] && !isEmpty(labs[L].value) && (!hit || labs[L].date > hit.date)) hit = labs[L];
      if (!hit) return null;
      return lm[2] ? { value: hit.date, src: null } : { value: hit.value, src: { kind: "lab", date: hit.date } };
    }
    var pm = /^patient\.(.+)$/.exec(p);
    if (pm) {
      var pt = ctx && ctx.patient; if (!pt) return null;
      var date = (ctx && ctx.date) || today();
      if (pm[1] === "age" || pm[1] === "ageMonths") {
        var ap = pt.dob ? ageParts(pt.dob, date) : null;
        var av = ap ? (pm[1] === "age" ? ap.years : ap.totalMonths) : (pm[1] === "age" ? pt.age : null);
        return av == null ? null : { value: av, src: { kind: "patient", date: null } };
      }
      var g = getPath(pt, pm[1].split("."));
      if (g !== null && typeof g === "object") return null;
      return isEmpty(g) ? null : { value: g, src: { kind: "patient", date: null } };
    }
    var cm = /^calc\.([a-z0-9_]+)$/.exec(p);
    if (cm && (depth || 0) < 2 && CATALOG[cm[1]]) {
      var sub = run(cm[1], pairInputs(cm[1], ctx || {}, prefillInner(cm[1], ctx, (depth || 0) + 1)).inputs, { date: ctx && ctx.date });
      return sub.ok && num(sub.value) != null ? { value: sub.value, src: { kind: "calc", id: cm[1], date: null } } : null;
    }
    return null;
  }
  function fromLabel(src) {
    var dt = src.date ? dateText(src.date) : T("", "");
    switch (src.kind) {
      case "v": return { ar: "من قياس " + dt.ar, en: "From vitals " + dt.en, date: src.date };
      case "vfirst": return { ar: "من أول قياس " + dt.ar, en: "From first reading " + dt.en, date: src.date };
      case "vmax": return { ar: "أعلى قياس (" + dt.ar + ")", en: "Best reading (" + dt.en + ")", date: src.date };
      case "lab": return { ar: "من تحليل " + dt.ar, en: "From lab " + dt.en, date: src.date };
      case "calc": return { ar: "محسوب: " + CATALOG[src.id].ar, en: "Calculated: " + CATALOG[src.id].en, date: null };
      default: return { ar: "من ملف المريض", en: "From patient file", date: null };
    }
  }
  function prefillInner(id, ctx, depth) {
    var c = CATALOG[id], out = { inputs: {}, from: {} };
    if (!c) return out;
    ctx = ctx || {};
    for (var i = 0; i < c.inputs.length; i++) {
      var d = c.inputs[i];
      if (d.prefill) {
        var res = resolve(d.prefill, ctx, depth);
        if (res) {
          var val = res.value;
          if (d.type === "number") val = num(val);
          if (d.type === "bool") val = !!val;
          if (val != null) { out.inputs[d.key] = val; if (res.src) out.from[d.key] = fromLabel(res.src); continue; }
        }
      }
      if (d["default"] !== undefined) out.inputs[d.key] = d["default"];
    }
    return out;
  }
  /* measurements that are combined must come from the same visit (a child's height from last spring does not
     belong with today's weight), and a baseline weight goes with its own date. */
  var PAIRED = { growth_who: "all", growth_alert: "all", bmi_bsa: "child", whtr: "child" };
  var ROW_KEYS = ["weight", "height", "hc", "lenMethod", "waist"];
  function pairInputs(id, ctx, out) {
    var mode = PAIRED[id], c = CATALOG[id]; if (!mode || !c) return out;
    var pt = ctx.patient, date = ctx.date || today();
    if (mode === "child") { var ap = pt && pt.dob ? ageParts(pt.dob, date) : null; if (!ap || ap.years >= 18) return out; }
    var has = {}; for (var i = 0; i < c.inputs.length; i++) has[c.inputs[i].key] = 1;
    var keys = ROW_KEYS.filter(function (k) { return has[k]; }), rows = sortedVitals(ctx), row = null;
    for (var q = 0; q < rows.length && !row; q++) for (var j = 0; j < keys.length; j++) if (keys[j] !== "lenMethod" && !isEmpty(rows[q][keys[j]])) { row = rows[q]; break; }
    out.locked = keys.slice();
    keys.forEach(function (k) {
      delete out.inputs[k]; delete out.from[k];
      if (row && !isEmpty(row[k])) { out.inputs[k] = k === "lenMethod" ? row[k] : num(row[k]); out.from[k] = fromLabel({ kind: "v", date: row.date }); }
    });
    if (has.date && row) { out.inputs.date = row.date; delete out.from.date; out.locked.push("date"); }
    if (id === "growth_alert") {
      delete out.inputs.baseWeight; delete out.inputs.baseDate; delete out.from.baseWeight; delete out.from.baseDate;
      out.locked.push("baseWeight", "baseDate");
      var bw = pt && pt.birth ? num(pt.birth.weight) : null;
      if (bw != null && pt.dob) {
        out.inputs.baseWeight = bw; out.inputs.baseDate = pt.dob;
        out.from.baseWeight = fromLabel({ kind: "patient" });
      } else {
        for (var k2 = rows.length - 1; k2 >= 0; k2--) {
          var w0 = num(rows[k2].weight);
          if (w0 != null) {
            if (!row || rows[k2].date < row.date) { out.inputs.baseWeight = w0; out.inputs.baseDate = rows[k2].date; out.from.baseWeight = fromLabel({ kind: "vfirst", date: rows[k2].date }); }
            break;
          }
        }
      }
    }
    return out;
  }
  function prefill(id, ctx) { try { return pairInputs(id, ctx || {}, prefillInner(id, ctx, 0)); } catch (e) { return { inputs: {}, from: {} }; } }

  var API = {
    catalog: CATALOG, run: run, prefill: prefill,
    growth: { z: zOf, curve: curve, indicatorFor: indicatorFor, band: growthBand, names: IND },
    ageParts: ageParts, vitalRange: vitalRange,
    preg: { fromLmp: fromLmp, crlGaDays: crlGaDays, redateLimit: redateLimit, dating: function (v, date) { return dating(v || {}, isIso(date) ? date : today()); } },
    AID: AID, levels: LV, today: null, stub: false
  };
  root.TamargiCalc = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
