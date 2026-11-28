/* =====================================================================
   Tamargi prototype — widgets.js  (globalThis.TamargiWidgets)
   Specialty widgets on the doctor's pages. A doctor's specialties (D.doctors[].sp) pick the
   widgets from D.specialties[sp].widgets[placement]; the doctor can switch some off
   (localStorage "tamargi.widgets.off.<doctorId>" = JSON array of widget ids, try/catch).
   Every card: title, smart pre-fill chips ("من قياس الممرضة ١٤ نوفمبر"), editable inputs, live
   result + band chip, details, source link(s) and the decision-aid line (TamargiCalc.AID).
   ES5, UMD-style. DOM built with createElement / createElementNS / textContent only.
   Load order: demo-data.js -> (demo-clinical.js) -> clinical/growth-lms.js -> calculators.js
               -> vitals-chart.js -> widgets.js -> shell.js
   Contract
   - idsFor(doctorId, placement) -> [widget ids]: the doctor's own list for that page ("أدواتي", localStorage
       "tamargi.widgets.mine.<doctorId>"), else the union over the doctor's specialties minus switched-off ones
   - mineOf / setMine(doctorId, placement, ids) / resetMine(doctorId, placement?) / defaultsFor(doctorId, placement)
   - idsForSp(spIds, placement, offIds) -> same, pure (placement "tools" = home + visit + file)
   - mount(el, { placement: "home"|"visit"|"file"|"tools", doctor, patient, lang, sp?, queue?, next?, ids? }) -> el
   - card(id, ctx) -> element
   - growthChart(el, { patient, indicator, lang, corrected?, compact? }) -> element
   Pure helpers (also used by node tests): chipText, resolvePath, prefillFor, indicatorsFor,
   growthPoints, growthDomain, plotMap, lmsAt, lmsValue, growthStatus, offList.
   ===================================================================== */
(function (root) {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var DAY_PER_MONTH = 30.4375;   /* WHO: age in months = age in days / 30.4375 */

  function D() { return root.TamargiData || null; }
  /* units written in Arabic on Arabic screens; clinical and lab units (mmHg, mg/dL, cm, kg, %) stay as written */
  var UNIT_AR = { days: "يوم", day: "يوم", d: "يوم", y: "سنة", yr: "سنة", yrs: "سنة", years: "سنة", w: "أسبوع", wk: "أسبوع", weeks: "أسبوع", mo: "شهر", months: "شهر",
    teeth: "سن", palms: "كف", ratio: "نسبة", min: "دقيقة", s: "ثانية", sec: "ثانية", h: "ساعة", hours: "ساعة", times: "مرة", points: "نقطة", score: "نقطة" };
  function unitText(u, lang) { return lang === "en" ? u : (UNIT_AR[u] || u); }
  var MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  function arDigits(s) { return String(s).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; }); }
  /* "2026-03-21" -> "٢١ مارس ٢٠٢٦" */
  function arDate(iso) { var m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(String(iso || "")); return m ? arDigits(+m[3]) + " " + MONTHS_AR[+m[2] - 1] + " " + arDigits(m[1]) : ""; }
  function C() { return root.TamargiCalc || null; }
  function G() { return root.TamargiGrowth || null; }
  function tx(o, lang) { return o ? (lang === "en" ? (o.en != null ? o.en : o.ar) : (o.ar != null ? o.ar : o.en)) : ""; }
  function L(lang, ar, en) { return lang === "en" ? en : ar; }
  function num(v) { var n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : null; }
  function nAr(v, lang) { var d = D(); return d && d.fmt ? d.fmt.num(v, lang) : String(v); }
  /* Arabic text from the calculators: Arabic-Indic digits (and the Arabic decimal sign) for numbers in the
     sentence; Latin words with digits (FIB-4, HbA1c, P50, CRB-65, G3a) stay as they are */
  var AD = "٠١٢٣٤٥٦٧٨٩";
  function arDigits(s) { return String(s).replace(/(\d)\.(\d)/g, "$1٫$2").replace(/\d/g, function (d) { return AD[+d]; }); }
  function arText(s, lang) {
    if (lang === "en" || s == null) return s == null ? "" : String(s);
    return String(s).replace(/[A-Za-z][A-Za-z0-9₂²³µ]*(?:-[A-Za-z0-9]+)*|\d+(?:\.\d+)?/g, function (m) { return /^[A-Za-z]/.test(m) ? m : arDigits(m); });
  }
  /* text with numeric tokens (34+0, 2026-12-26, +1 d, 120/80) isolated left-to-right, so they never flip in RTL */
  var LTR_TOK = /((?<![A-Za-z0-9٠-٩])[+−-]?[0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?(?:\s?[+/–-]\s?[0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?)+(?:\s?(?:d|w|cm|mm|kg|mmHg))?|(?<![A-Za-z0-9٠-٩])[+−-][0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?(?:\s?(?:d|w|cm|mm|kg|%))?)/;
  function richText(el, str, lang) {
    var s = arText(str, lang), parts = s.split(LTR_TOK);
    parts.forEach(function (p, i) {
      if (!p) return;
      if (i % 2) { var b = document.createElement("bdi"); b.dir = "ltr"; b.textContent = p; el.appendChild(b); }
      else el.appendChild(document.createTextNode(p));
    });
    return el;
  }
  function parse(iso) { var p = String(iso || "").split("-"); return new Date(+p[0], +p[1] - 1, +(p[2] || 1)); }
  function today() { var d = D(); return d && d.today ? d.today : new Date().toISOString().slice(0, 10); }
  function dayMonth(iso, lang) {
    var d = D();
    if (d && d.fmt && d.fmt.dayMonth && d.months) return d.fmt.dayMonth(iso, lang);
    return iso || "";
  }
  function round(v, dp) { var m = Math.pow(10, dp || 0); return Math.round(v * m) / m; }
  function fmt(v, dp) {
    if (v == null) return "";
    if (v instanceof Array) return v.map(function (x) { return fmt(x, dp); }).join("/");
    var n = num(v); if (n == null) return String(v);
    return String(round(n, dp == null ? 2 : dp));
  }
  function signed(z) { var s = fmt(z, 1); return z > 0 ? "+" + s : z < 0 ? "−" + s.replace("-", "") : s; }
  function patientOf(p) { var d = D(); return typeof p === "string" ? (d ? d.patient(p) : null) : (p || null); }
  function ageMonths(p, date) {
    var a = parse(p.dob), b = parse(date || today());
    return (b - a) / 864e5 / DAY_PER_MONTH;
  }

  /* ---------- widget ids ---------- */
  function offList(doctorId) {
    if (!doctorId) return [];
    try {
      var v = root.localStorage && root.localStorage.getItem("tamargi.widgets.off." + doctorId);
      var a = v ? JSON.parse(v) : [];
      return a instanceof Array ? a.filter(function (x) { return typeof x === "string"; }) : [];
    } catch (e) { return []; }
  }
  /* tools that join a specialty's own list (they live in the calculator catalogue) */
  var EXTRA = { gyn: { visit: ["anc_schedule"], file: ["anc_schedule"] } };
  var PLACES = ["home", "visit", "file"];
  function known(id) { var c = C(); return !!(c && c.catalog && c.catalog[id]); }
  /* a specialty's tools for one page: the full planned set when the registry has one, plus EXTRA; unknown ids are skipped */
  function spList(s, sp, placement) {
    var w = s.widgetsPlanned || s.widgets || {}, ex = EXTRA[sp] || {};
    var pages = placement === "tools" ? PLACES : [placement], out = [];
    pages.forEach(function (pg) { (w[pg] || []).concat(ex[pg] || []).forEach(function (id) { if (out.indexOf(id) === -1) out.push(id); }); });
    return out;
  }
  function idsForSp(spIds, placement, off) {
    var data = D(), out = [];
    off = off || [];
    if (!data || !data.specialties) return out;
    (spIds || []).forEach(function (sp) {
      var s = data.specialties[sp]; if (!s || !s.widgets) return;
      spList(s, sp, placement).forEach(function (id) { if (out.indexOf(id) === -1 && off.indexOf(id) === -1 && (known(id) || !C())) out.push(id); });
    });
    return out;
  }
  /* ---------- the doctor's own tools ("أدواتي"): localStorage "tamargi.widgets.mine.<doctorId>" = { home: [ids], visit: [ids], file: [ids] } ----------
     A page with its own list replaces the specialty default for that doctor (order kept); reset removes it. */
  function mineKey(doctorId) { return "tamargi.widgets.mine." + doctorId; }
  function mineOf(doctorId) {
    if (!doctorId) return {};
    try {
      var v = root.localStorage && root.localStorage.getItem(mineKey(doctorId)), o = v ? JSON.parse(v) : {};
      if (!o || typeof o !== "object" || o instanceof Array) return {};
      var out = {};
      PLACES.forEach(function (pg) { if (o[pg] instanceof Array) out[pg] = o[pg].filter(function (x) { return typeof x === "string" && known(x); }).slice(0, 30); });
      return out;
    } catch (e) { return {}; }
  }
  function saveMine(doctorId, mine) {
    try { if (root.localStorage) { if (Object.keys(mine).length) root.localStorage.setItem(mineKey(doctorId), JSON.stringify(mine)); else root.localStorage.removeItem(mineKey(doctorId)); } return true; } catch (e) { return false; }
  }
  function setMine(doctorId, placement, ids) {
    if (!doctorId || PLACES.indexOf(placement) === -1) return false;
    var mine = mineOf(doctorId), seen = {};
    mine[placement] = (ids || []).filter(function (x) { if (typeof x !== "string" || !known(x) || seen[x]) return false; seen[x] = 1; return true; });
    return saveMine(doctorId, mine);
  }
  function resetMine(doctorId, placement) {
    if (!doctorId) return false;
    var mine = mineOf(doctorId);
    if (placement) delete mine[placement]; else mine = {};
    return saveMine(doctorId, mine);
  }
  function defaultsFor(doctorId, placement) {
    var data = D(), doc = data && data.doctor ? data.doctor(doctorId) : null;
    return doc ? idsForSp(doc.sp, placement, offList(doctorId)) : [];
  }
  function idsFor(doctorId, placement) {
    var data = D(), doc = data && data.doctor ? data.doctor(doctorId) : null;
    if (!doc) return [];
    var mine = mineOf(doctorId);
    if (placement === "tools" && Object.keys(mine).length) {
      var out = [];
      PLACES.forEach(function (pg) { (mine[pg] || defaultsFor(doctorId, pg)).forEach(function (id) { if (out.indexOf(id) === -1) out.push(id); }); });
      return out;
    }
    if (mine[placement]) return mine[placement].slice();
    return defaultsFor(doctorId, placement);
  }

  /* ---------- pre-fill ---------- */
  /* text of the chip next to an input: where the value came from */
  function chipText(src, lang) {
    if (!src) return "";
    if (src.kind === "manual") return L(lang, "اتعدّل يدوي", "Edited by hand");
    var hasDigits = function (s) { return /[0-9٠-٩]/.test(s || ""); };
    var base = "";
    if (src.ar || src.en) base = lang === "en" ? tx(src, lang) : nAr(tx(src, lang), "ar");
    else if (src.kind === "vitals") base = src.byDoctor ? L(lang, "من قياس الدكتور", "from doctor's reading") : L(lang, "من قياس الممرضة", "from nurse reading");
    else if (src.kind === "labs") base = L(lang, "من التحليل", "from lab result") + (src.test ? " " + src.test : "");
    else if (src.kind === "patient") base = L(lang, "من ملف المريض", "from patient file");
    else if (src.kind === "calc") base = L(lang, "محسوب", "calculated");
    else base = L(lang, "متعبّي تلقائي", "pre-filled");
    if (src.date && !hasDigits(base)) base += " " + dayMonth(src.date, lang);
    return base;
  }
  function byDoctor(id) { var d = D(); return !!(d && d.doctor && id && d.doctor(id)); }
  /* resolve a catalog prefill path ("vitals.weight", "vitals.bp.0", "labs.creatinine", "patient.sex",
     "patient.age", "patient.ageMonths", "patient.pregnancy.lmp") -> { value, from } | null */
  function resolvePath(path, ctx) {
    if (!path || !ctx) return null;
    var parts = String(path).split("."), head = parts[0], p = ctx.patient;
    if (head === "vitals") {
      var key = parts[1], idx = parts[2];
      var rows = ctx.vitals || [];
      for (var i = 0; i < rows.length; i++) {
        var v = rows[i][key];
        if (v == null) continue;
        if (v instanceof Array) {
          if (idx === "sys" || idx === "0") v = v[0];
          else if (idx === "dia" || idx === "1") v = v[1];
        }
        return { value: v, from: { kind: "vitals", date: rows[i].date, byDoctor: byDoctor(rows[i].by) } };
      }
      return null;
    }
    if (head === "labs") {
      var labs = ctx.labs || [];
      for (var j = 0; j < labs.length; j++) if (labs[j].test === parts[1] && labs[j].value != null) return { value: labs[j].value, from: { kind: "labs", date: labs[j].date } };
      return null;
    }
    if (head === "patient" && p) {
      var data = D(), age = data && data.ageOf && p.dob ? data.ageOf(p, ctx.date) : null;
      if (parts[1] === "age") return age ? { value: age.years, from: { kind: "patient" } } : (p.age != null ? { value: p.age, from: { kind: "patient" } } : null);
      if (parts[1] === "ageMonths") return age ? { value: round(age.totalDays / DAY_PER_MONTH, 1), from: { kind: "patient" } } : null;
      var cur = p;
      for (var k = 1; k < parts.length; k++) { if (cur == null) return null; cur = cur[parts[k]]; }
      return cur == null || typeof cur === "object" ? null : { value: cur, from: { kind: "patient" } };
    }
    return null;
  }
  function ctxFor(patient, date) {
    var data = D(), p = patientOf(patient);
    return { patient: p, vitals: p && data ? data.vitalsOf(p.id) : [], labs: p && data && data.labsOf ? data.labsOf(p) : [], date: date || today() };
  }
  /* calculator source labels -> one phrasing everywhere ("من قياس الممرضة ١٤ نوفمبر") */
  function normFrom(f, ctx) {
    if (!f || f.kind) return f;
    var ar = f.ar || "", en = f.en || "";
    if (f.date && (/^من قياس /.test(ar) || /^From vitals/i.test(en))) {
      var row = (ctx.vitals || []).filter(function (v) { return v.date === f.date; })[0];
      return { kind: "vitals", date: f.date, byDoctor: !!(row && byDoctor(row.by)) };
    }
    if (f.date && (/^من تحليل/.test(ar) || /^From lab/i.test(en))) return { kind: "labs", date: f.date };
    if (ar === "من ملف المريض") return { kind: "patient" };
    return f;
  }
  /* calculator pre-fill first, then the catalog paths for anything still empty */
  function prefillFor(id, ctx) {
    var calc = C(), c = calc && calc.catalog ? calc.catalog[id] : null, out = { inputs: {}, from: {} };
    if (!ctx || !ctx.patient) return out;
    if (calc && typeof calc.prefill === "function") {
      try {
        var r = calc.prefill(id, ctx) || {};
        (r.locked || []).forEach(function (k) { out.locked = out.locked || {}; out.locked[k] = 1; });
        Object.keys(r.inputs || {}).forEach(function (k) {
          if (r.inputs[k] == null || r.inputs[k] === "") return;
          out.inputs[k] = r.inputs[k];
          if (r.from && r.from[k]) out.from[k] = normFrom(r.from[k], ctx);
        });
      } catch (e) { /* keep path pre-fill */ }
    }
    ((c && c.inputs) || []).forEach(function (inp) {
      if (out.inputs[inp.key] != null || !inp.prefill || (out.locked && out.locked[inp.key])) return;
      var hit = resolvePath(inp.prefill, ctx);
      if (hit) { out.inputs[inp.key] = hit.value; out.from[inp.key] = hit.from; }
    });
    return out;
  }

  /* ---------- WHO growth (LMS) ---------- */
  var IND = {
    wfa:  { ar: "الوزن للسن", en: "Weight-for-age", y: "weight", x: "age", unit: "kg", dp: 2 },
    lhfa: { ar: "الطول للسن", en: "Length/height-for-age", y: "height", x: "age", unit: "cm", dp: 1 },
    wfl:  { ar: "الوزن للطول", en: "Weight-for-length", y: "weight", x: "length", unit: "kg", dp: 2 },
    wfh:  { ar: "الوزن للطول", en: "Weight-for-height", y: "weight", x: "length", unit: "kg", dp: 2 },
    bmi:  { ar: "مؤشر كتلة الجسم للسن", en: "BMI-for-age", y: "bmi", x: "age", unit: "kg/m²", dp: 1 },
    hcfa: { ar: "محيط الراس", en: "Head circumference-for-age", y: "hc", x: "age", unit: "cm", dp: 1 }
  };
  /* indicators whose WHO tables cover this age (months) */
  function indicatorsFor(m) {
    var out = [];
    if (m == null || m < 0) m = 0;
    if (m <= 120) out.push("wfa");
    if (m <= 228) out.push("lhfa");
    if (m < 24) out.push("wfl"); else if (m <= 60) out.push("wfh");
    if (m <= 228) out.push("bmi");
    if (m <= 60) out.push("hcfa");
    return out;
  }
  function segsOf(ind, sex) {
    var g = G(); if (!g || !g.tables || !g.tables[ind]) return [];
    return g.tables[ind][sex === "F" ? "girls" : "boys"] || [];
  }
  function tableRange(ind, sex) {
    var segs = segsOf(ind, sex); if (!segs.length) return null;
    return [segs[0].rows[0][0], segs[segs.length - 1].rows[segs[segs.length - 1].rows.length - 1][0]];
  }
  /* L, M, S at x (linear interpolation between table rows); measure picks the length vs height row at 24 m */
  function lmsAt(ind, sex, x, measure) {
    var segs = segsOf(ind, sex), seg = null;
    for (var i = 0; i < segs.length; i++) {
      var r = segs[i].rows, lo = r[0][0], hi = r[r.length - 1][0];
      if (x >= lo && x <= hi) {
        if (!seg) seg = segs[i];
        else if (measure && segs[i].measure === measure) seg = segs[i];
      }
    }
    if (!seg) return null;
    var rows = seg.rows;
    for (var j = 0; j < rows.length - 1; j++) {
      var a = rows[j], b = rows[j + 1];
      if (a[0] <= x && b[0] >= x) {
        var t = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
        return { L: a[1] + t * (b[1] - a[1]), M: a[2] + t * (b[2] - a[2]), S: a[3] + t * (b[3] - a[3]) };
      }
    }
    var last = rows[rows.length - 1];
    return { L: last[1], M: last[2], S: last[3] };
  }
  /* measurement value at a z-score (WHO LMS: y = M (1 + L S z)^(1/L)) */
  function lmsValue(lms, z) { return lms.L === 0 ? lms.M * Math.exp(lms.S * z) : lms.M * Math.pow(1 + lms.L * lms.S * z, 1 / lms.L); }
  function phi(z) {
    var t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }
  function zFor(ind, sex, x, y, measure) {
    var calc = C();
    if (calc && calc.growth && typeof calc.growth.z === "function") {
      try { var r = calc.growth.z(ind, sex, x, y, { measure: measure }); if (r && isFinite(r.z)) return { z: r.z, pct: r.pct }; } catch (e) { /* fall back */ }
    }
    var lms = lmsAt(ind, sex, x, measure), v = num(y);
    if (!lms || v == null || v <= 0) return null;
    var z = lms.L === 0 ? Math.log(v / lms.M) / lms.S : (Math.pow(v / lms.M, lms.L) - 1) / (lms.L * lms.S);
    return { z: round(z, 2), pct: round(phi(z) * 100, 1) };
  }
  function pretermCorrection(p) {
    var b = p && p.birth;
    if (!b || b.gaWeeks == null || b.gaWeeks >= 37) return 0;
    return Math.max(0, 280 - (b.gaWeeks * 7 + (b.gaDays || 0)));   /* days short of 40 weeks */
  }
  var CORR_MAX_DAYS = 731;   /* same rule as TamargiCalc growth: correct for prematurity until 24 months chronological */
  function canCorrectNow(p, date) { return pretermCorrection(p) > 0 && p.dob && (parse(date || today()) - parse(p.dob)) / 864e5 < CORR_MAX_DAYS; }
  /* every past measurement of the patient on one indicator: [{ x, y, date, z, pct, row }] (oldest first) */
  function growthPoints(patient, ind, opts) {
    var p = patientOf(patient), data = D(), def = IND[ind];
    if (!p || !data || !def || !p.dob) return [];
    opts = opts || {};
    var corr = opts.corrected ? pretermCorrection(p) : 0, range = tableRange(ind, p.sex), out = [];
    data.vitalSeries(p, def.y).forEach(function (s) {
      var row = s.row || {}, y = num(s.value), days = (parse(s.date) - parse(p.dob)) / 864e5, x;
      if (y == null) return;
      var am = days / DAY_PER_MONTH, seg = am < 24 ? "length" : "height";
      /* WHO: standing height reads about 0.7 cm less than lying length (same rule as the calculator) */
      var adj = row.lenMethod && row.lenMethod !== seg ? (seg === "length" ? 0.7 : -0.7) : 0;
      if (def.x === "length") {
        x = num(row.height); if (x == null) return;
        x = round(x + adj, 1);
        if (ind === "wfl" && am >= 24) return;
        if (ind === "wfh" && (am < 24 || am > 60)) return;
      } else {
        x = (days - (days < CORR_MAX_DAYS ? corr : 0)) / DAY_PER_MONTH;
        if (x < 0) return;
        if (ind === "lhfa" && adj) y = round(y + adj, 1);
      }
      if (range && (x < range[0] || x > range[1])) return;
      var z = zFor(ind, p.sex, x, y, def.x === "length" ? null : seg);
      out.push({ x: round(x, 2), y: y, date: s.date, z: z ? z.z : null, pct: z ? z.pct : null, row: row });
    });
    return out;
  }
  var AGE_STOPS = [3, 6, 12, 24, 36, 48, 60, 84, 120, 156, 192, 228];
  /* x domain of the chart: covers the points and the child's current age, snapped to readable stops */
  function growthDomain(ind, points, nowX, sex) {
    var def = IND[ind], range = tableRange(ind, sex || "M") || [0, 228], xs = (points || []).map(function (q) { return q.x; });
    if (nowX != null && def && def.x === "age") xs.push(nowX);
    if (!xs.length) xs.push(range[0]);
    var lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs), x0, x1;
    if (def && def.x === "length") {
      x0 = Math.floor((lo - 4) / 5) * 5; x1 = Math.ceil((hi + 4) / 5) * 5;
      if (x1 - x0 < 20) x1 = x0 + 20;
    } else {
      var want = hi + Math.max(1, hi * 0.08);
      x1 = AGE_STOPS.filter(function (s) { return s >= want; })[0] || 228;
      x0 = x1 <= 60 ? 0 : Math.max(0, Math.floor(lo / 12) * 12 - 12);
    }
    x0 = Math.max(range[0], x0); x1 = Math.min(range[1], x1);
    if (x1 <= x0) x1 = Math.min(range[1], x0 + 1);
    return { x0: x0, x1: x1 };
  }
  /* data -> SVG coordinates. box = { w, h, l, r, t, b } (paddings in px) */
  function plotMap(dom, box) {
    var iw = box.w - box.l - box.r, ih = box.h - box.t - box.b;
    return {
      x: function (v) { return round(box.l + (v - dom.x0) / ((dom.x1 - dom.x0) || 1) * iw, 2); },
      y: function (v) { return round(box.t + ih - (v - dom.y0) / ((dom.y1 - dom.y0) || 1) * ih, 2); }
    };
  }
  function curve(ind, sex, z, x0, x1, n) {
    var out = [], steps = n || 48;
    for (var i = 0; i <= steps; i++) {
      var x = x0 + (x1 - x0) * i / steps, lms = lmsAt(ind, sex, x);
      if (lms) out.push([x, lmsValue(lms, z)]);
    }
    return out;
  }
  function niceStep(span, target) {
    var raw = span / (target || 5), p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  /* WHO cut-offs (z-scores) per indicator -> band */
  function bandFor(ind, z, ageM) {
    if (z == null) return null;
    var B = function (level, ar, en) { return { level: level, ar: ar, en: en }; };
    if (ind === "wfa") {
      if (z < -3) return B("critical", "وزن أقل من سنه بكتير", "Severely underweight");
      if (z < -2) return B("high", "وزن أقل من سنه", "Underweight");
      if (z > 2) return ageM > 60 ? B("watch", "وزن أعلى من سنه، راجع مؤشر كتلة الجسم للسن", "Above +2: check BMI-for-age")
        : B("watch", "وزن أعلى من سنه، راجع الوزن للطول", "Above +2: check weight-for-length");
    } else if (ind === "lhfa") {
      if (z < -3) return B("critical", "قِصر شديد", "Severely stunted");
      if (z < -2) return B("high", "قِصر (الطول أقل من سنه)", "Stunted");
      if (z > 3) return B("watch", "طويل جدًا لسنه", "Very tall for age");
    } else if (ind === "wfl" || ind === "wfh" || ind === "bmi") {
      var school = ind === "bmi" && ageM > 60;
      if (z < -3) return B("critical", "نحافة شديدة", "Severely wasted");
      if (z < -2) return B("high", "نحافة", "Wasted / thin");
      if (school ? z > 2 : z > 3) return B("high", "سمنة", "Obese");
      if (school ? z > 1 : z > 2) return B("watch", "وزن زيادة", "Overweight");
    } else if (ind === "hcfa") {
      if (z < -3 || z > 3) return B("critical", z < 0 ? "محيط راس صغير جدًا" : "محيط راس كبير جدًا", z < 0 ? "Head very small" : "Head very large");
      if (z < -2 || z > 2) return B("high", z < 0 ? "محيط راس صغير" : "محيط راس كبير", z < 0 ? "Small head" : "Large head");
    }
    return B("ok", "في المعدل", "Within range");
  }
  var RANK = { ok: 0, watch: 1, high: 2, critical: 3 };
  /* the child's growth picture today: latest z per indicator, the worst band, and a fall in weight z */
  function growthStatus(patient, opts) {
    var p = patientOf(patient); if (!p || !p.dob) return null;
    var nowM = ageMonths(p), corr = canCorrectNow(p);
    var rows = [], worst = null, drop = null, wfaLast = null;
    indicatorsFor(nowM).forEach(function (ind) {
      var pts = growthPoints(p, ind, { corrected: corr && IND[ind].x === "age" });
      if (!pts.length) return;
      var last = pts[pts.length - 1], band = bandFor(ind, last.z, nowM);
      var r = { ind: ind, point: last, band: band, n: pts.length };
      rows.push(r);
      if (ind === "wfa") wfaLast = last;
      if (band && (!worst || RANK[band.level] > RANK[worst.band.level])) worst = r;
    });
    /* centile crossing: the growth_alert calculator (NICE NG75 thresholds by baseline centile, newborn weight loss) */
    var calc = C();
    if (wfaLast && calc && typeof calc.run === "function") {
      var ga = null;
      try { ga = calc.run("growth_alert", prefillFor("growth_alert", ctxFor(p)).inputs, { date: today() }); } catch (e) { ga = null; }
      if (ga && ga.ok && ga.fall != null && ga.fall >= 1) drop = { ind: "wfa", dz: round(ga.fall * 0.67, 2), spaces: ga.fall, to: wfaLast };
      if (ga && ga.ok && ga.band && (!worst || RANK[ga.band.level] > RANK[worst.band.level])) worst = { ind: "wfa", point: wfaLast, band: ga.band, n: 2 };
    }
    return { rows: rows, worst: worst, drop: drop, corrected: corr };
  }

  /* ===================== DOM ===================== */
  function hasDom() { return typeof document !== "undefined" && !!document.createElement; }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function s(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name, cls) {
    var sv = s("svg", { "class": "t-icon " + (cls || "sm"), "aria-hidden": "true" });
    sv.appendChild(s("use", { href: "#i-" + name }));
    return sv;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function ltr(text, cls) { var n = h("span", "t-ltr" + (cls ? " " + cls : ""), text); return n; }
  function link(href, text, cls) { var a = h("a", cls || null, text); a.href = href; return a; }
  var uid = 0;
  function nid(p) { uid += 1; return (p || "w") + "-" + uid; }
  function aidText(lang) { var c = C(); return tx(c && c.AID ? c.AID : { ar: "أداة مساعدة للقرار، والقرار للدكتور", en: "Decision aid, the doctor decides" }, lang); }
  function sourcesEl(list, lang) {
    if (!list || !list.length) return null;
    var src = h("div", "t-widget-src");
    src.appendChild(document.createTextNode(L(lang, "المصدر: ", "Source: ")));
    list.forEach(function (x, i) {
      if (i) src.appendChild(document.createTextNode(" · "));
      if (x.url) { var a = h("a", null, x.short || x.url); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.dir = "ltr"; src.appendChild(a); }
      else { var bd = h("bdi", null, x.short || ""); bd.dir = "ltr"; src.appendChild(bd); }
    });
    return src;
  }
  function footer(box, c, lang, extra) {
    var list = ((c && c.sources) || []).slice();
    (extra || []).forEach(function (x) { if (!list.some(function (y) { return y.url === x.url; })) list.push(x); });
    var se = sourcesEl(list, lang); if (se) box.appendChild(se);
    var aid = h("div", "t-aid"); aid.appendChild(icon("info")); aid.appendChild(h("span", null, aidText(lang)));
    box.appendChild(aid);
  }
  function bandChip(band, lang) { var b = h("span", "t-widget-band " + (band.level || ""), tx(band, lang)); return b; }
  function head(box, c, id, lang, extra) {
    var hd = h("div", "t-widget-head");
    hd.appendChild(h("h3", null, c ? tx(c, lang) : id));
    if (extra) { var act = h("div", "t-actions"); act.appendChild(extra); hd.appendChild(act); }
    box.appendChild(hd);
    return hd;
  }
  function patientName(p, lang) { return lang === "en" ? p.en : p.ar; }
  function ageLabel(p, lang) { var d = D(), a = d && d.ageOf ? d.ageOf(p) : null; return a ? tx(a.label, lang) : ""; }
  var GROWTH_SRC = [{ short: "WHO Child Growth Standards", url: "https://www.who.int/tools/child-growth-standards/standards" }];

  /* ---------- calculator card ---------- */
  var STATE = {};   /* per patient + widget: values the doctor typed, kept across re-renders */
  function optList(inp) {
    return (inp.options || []).map(function (o) {
      if (o instanceof Array) return { v: o[0], ar: o[1] != null ? o[1] : String(o[0]), en: o[2] != null ? o[2] : String(o[0]) };
      if (o && typeof o === "object") { var v = o.v != null ? o.v : o.value != null ? o.value : o.id; return { v: v, ar: o.ar != null ? o.ar : String(v), en: o.en != null ? o.en : String(v) }; }
      return { v: o, ar: String(o), en: String(o) };
    });
  }
  function castOpt(inp, raw) {
    var opts = optList(inp);
    for (var i = 0; i < opts.length; i++) if (String(opts[i].v) === raw) return opts[i].v;
    return raw === "" ? null : raw;
  }
  function calcCard(id, ctx) {
    var lang = ctx.lang || "ar", calc = C(), c = calc && calc.catalog ? calc.catalog[id] : null, p = patientOf(ctx.patient);
    var box = h("section", "t-widget"); box.setAttribute("data-widget", id);
    head(box, c, id, lang);
    var inputs = (c && c.inputs) || [];
    var key = (p ? p.id : "-") + "|" + id;
    var st = STATE[key] || (STATE[key] = { values: {}, manual: {} });
    var pre = prefillFor(id, p ? ctxFor(p, ctx.date) : null);
    var values = {}; inputs.forEach(function (inp) { values[inp.key] = st.manual[inp.key] ? st.values[inp.key] : pre.inputs[inp.key] != null ? pre.inputs[inp.key] : st.values[inp.key]; });
    var out = h("div", "t-widget-out"); out.setAttribute("aria-live", "polite");
    var fields = {};

    if (!inputs.length) {
      out.appendChild(h("p", "t-widget-missing", L(lang, "النتيجة هتظهر هنا.", "The result shows here.")));
    } else {
      var grid = h("div", "t-widget-inputs");
      inputs.forEach(function (inp) {
        var f = h("div", "t-field"), fid = nid("wi"), lab = h("label", "t-label", tx(inp, lang) + (inp.unit ? " (" + unitText(inp.unit, lang) + ")" : ""));
        lab.htmlFor = fid; f.appendChild(lab);
        var el, v = values[inp.key];
        if (inp.type === "select" || (inp.options && inp.options.length && inp.type !== "bool")) {
          el = h("select", "t-select");
          var o0 = h("option", null, L(lang, "اختار…", "Choose…")); o0.value = ""; el.appendChild(o0);
          optList(inp).forEach(function (o) { var op = h("option", null, tx(o, lang)); op.value = String(o.v); if (v != null && String(v) === String(o.v)) op.selected = true; el.appendChild(op); });
        } else if (inp.type === "bool") {
          var wrap = h("label", "t-check"); el = h("input"); el.type = "checkbox"; el.checked = v === true || v === "true" || v === 1;
          wrap.appendChild(el); wrap.appendChild(h("span", null, v ? L(lang, "أيوه", "Yes") : L(lang, "لأ", "No")));
          lab.removeAttribute("for"); f.appendChild(wrap);
        } else {
          el = h("input", "t-input ltr"); el.type = inp.type === "date" ? "date" : "number";
          if (el.type === "number") { el.step = "any"; el.inputMode = "decimal"; if (inp.min != null) el.min = inp.min; if (inp.max != null) el.max = inp.max; }
          if (v != null) el.value = String(v);
        }
        /* the browser shows a date in its own locale (e.g. 03/21/2026): an Arabic label under it says the date the Arabic way */
        var dateLbl = null;
        if (el.type === "date" && lang !== "en") {
          dateLbl = h("span", "t-hint"); dateLbl.setAttribute("aria-live", "polite");
          var showDate = function () { dateLbl.textContent = arDate(el.value); };
          showDate(); el.addEventListener("input", showDate); el.addEventListener("change", showDate);
        }
        el.id = fid; el.setAttribute("data-key", inp.key);
        if (inp.type !== "bool") f.appendChild(el);
        if (dateLbl) f.appendChild(dateLbl);
        var chip = h("span", "t-widget-prefill"); chip.hidden = true; f.appendChild(chip);
        grid.appendChild(f);
        fields[inp.key] = { inp: inp, el: el, chip: chip, field: f };
      });
      var prefilledAll = inputs.every(function (i) { return values[i.key] != null && values[i.key] !== ""; });
      if (inputs.length > 6) {
        var det = h("details", "t-widget-more"); det.open = !prefilledAll || !p;
        var sum = h("summary", "t-small", L(lang, "القيم المستخدمة (" + nAr(inputs.length, lang) + ")", "Values used (" + inputs.length + ")"));
        det.appendChild(sum); det.appendChild(grid); box.appendChild(det);
      } else box.appendChild(grid);
    }
    box.appendChild(out);

    function chipFor(k) {
      var f = fields[k]; if (!f) return;
      var v = values[k], src = st.manual[k] ? { kind: "manual" } : pre.from[k];
      f.chip.className = "t-widget-prefill" + (st.manual[k] ? " manual" : "");
      if ((v == null || v === "") && f.inp.type === "bool") { f.chip.hidden = true; return; }
      if (v == null || v === "") { f.chip.hidden = false; f.chip.className = "t-chip unpaid plain"; f.chip.textContent = L(lang, "ناقص: دخّل القيمة", "Missing: enter it"); return; }
      if (!src) { f.chip.hidden = true; return; }
      f.chip.hidden = false; f.chip.textContent = chipText(src, lang);
    }
    function compute() {
      clear(out);
      if (!inputs.length) { out.appendChild(h("p", "t-widget-missing", L(lang, "النتيجة هتظهر هنا.", "The result shows here."))); return; }
      var r = null;
      try { r = calc && typeof calc.run === "function" ? calc.run(id, values, { patient: p, date: ctx.date || today(), lang: lang }) : null; } catch (e) { r = null; }
      if (!r) { out.appendChild(h("p", "t-widget-missing", L(lang, "النتيجة هتظهر هنا.", "The result shows here."))); return; }
      if (!r.ok) {
        var miss = (r.missing || []).filter(function (k) { return k !== "*"; }).map(function (k) { return fields[k] ? tx(fields[k].inp, lang) : k; });
        var msg = miss.length ? L(lang, "محتاج: ", "Needed: ") + miss.join(L(lang, "، ", ", ")) : (r.text && tx(r.text, lang)) || L(lang, "النتيجة هتظهر هنا.", "The result shows here.");
        out.appendChild(richText(h("p", "t-widget-missing"), msg, lang));
        return;
      }
      var res = h("div", "t-widget-result");
      if (r.value != null && r.value !== "") {
        var isNum = typeof r.value === "number" || /^-?\d+(\.\d+)?$/.test(String(r.value));
        var isDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r.value));
        res.appendChild(h("span", "value", isNum ? arText(fmt(r.value, 2), lang) : isDate ? dayMonth(r.value, lang) + " " + nAr(String(r.value).slice(0, 4), lang) : typeof r.value === "object" ? tx(r.value, lang) : arText(String(r.value), lang)));
        if (r.unit && !isDate) res.appendChild(h("span", "unit", r.unit));
      }
      if (r.band) res.appendChild(bandChip(r.band, lang));
      out.appendChild(res);
      var t = r.text ? tx(r.text, lang) : "";
      if (t) out.appendChild(richText(h("p", "t-small mb-0"), t, lang));
      if (r.details && r.details.length) {
        var ul = h("ul", "t-widget-details t-small");
        ul.style.margin = "0"; ul.style.paddingInlineStart = "var(--s-4)"; ul.style.color = "var(--text-2)";
        r.details.forEach(function (d) {
          var li = richText(h("li"), tx(d, lang) + (d.value != null && d.value !== "" ? ": " : ""), lang);
          if (d.value != null && d.value !== "") li.appendChild(ltr(typeof d.value === "object" ? tx(d.value, lang) : String(d.value)));
          ul.appendChild(li);
        });
        out.appendChild(ul);
      }
    }
    Object.keys(fields).forEach(function (k) {
      var f = fields[k];
      chipFor(k);
      var on = function () {
        var raw;
        if (f.inp.type === "bool") { raw = f.el.checked; var lbl = f.el.nextSibling; if (lbl) lbl.textContent = raw ? L(lang, "أيوه", "Yes") : L(lang, "لأ", "No"); }
        else if (f.el.tagName === "SELECT") raw = castOpt(f.inp, f.el.value);
        else if (f.el.type === "number") raw = f.el.value === "" ? null : num(f.el.value);
        else raw = f.el.value || null;
        values[k] = raw; st.values[k] = raw; st.manual[k] = true;
        chipFor(k); compute();
      };
      f.el.addEventListener(f.el.tagName === "SELECT" || f.inp.type === "bool" ? "change" : "input", on);
    });
    compute();
    footer(box, c, lang);
    return box;
  }

  /* ---------- growth chart ---------- */
  var GSTATE = {};
  function indLabel(ind, lang) { return tx(IND[ind], lang); }
  function growthChart(el, o) {
    if (!el || !hasDom()) return null;
    o = o || {};
    var lang = o.lang || "ar", p = patientOf(o.patient);
    clear(el);
    if (!el.clientWidth && !o.sized && typeof root.requestAnimationFrame === "function") {
      /* not in the page yet: draw again once it has a width */
      root.requestAnimationFrame(function () { if (el.isConnected && el.clientWidth) { o.sized = true; growthChart(el, o); } });
    }
    var box = h("div", "t-growth-box t-stack");
    el.appendChild(box);
    if (!p || !p.dob) { box.appendChild(h("div", "t-empty-inline", L(lang, "اختار طفل عشان يظهر منحنى النمو.", "Pick a child to see the growth chart."))); return box; }
    var nowM = ageMonths(p), inds = indicatorsFor(nowM);
    var corrNowM = nowM - pretermCorrection(p) / DAY_PER_MONTH, canCorrect = canCorrectNow(p);
    var gs = GSTATE[p.id] || (GSTATE[p.id] = { ind: null, corrected: canCorrect });
    if (o.indicator && inds.indexOf(o.indicator) > -1 && !gs.touched) gs.ind = o.indicator;
    if (!gs.ind || inds.indexOf(gs.ind) === -1) {
      gs.ind = inds.filter(function (i) { return growthPoints(p, i, {}).length; })[0] || inds[0];
    }
    if (!inds.length) { box.appendChild(h("div", "t-empty-inline", L(lang, "منحنيات منظمة الصحة العالمية لحد ١٩ سنة بس.", "WHO growth charts cover 0 to 19 years only."))); return box; }

    var bar = h("div", "t-row tight");
    var seg = h("div", "t-seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", L(lang, "المؤشر", "Indicator"));
    seg.style.flexWrap = "wrap";
    inds.forEach(function (ind) {
      var b = h("button", null, indLabel(ind, lang)); b.type = "button"; b.setAttribute("aria-pressed", String(ind === gs.ind));
      b.addEventListener("click", function () { gs.ind = ind; gs.touched = true; growthChart(el, o); var nb = el.querySelector('[data-ind="' + ind + '"]'); if (nb) nb.focus(); });
      b.setAttribute("data-ind", ind);
      seg.appendChild(b);
    });
    bar.appendChild(seg);
    var useCorr = canCorrect && gs.corrected && IND[gs.ind].x === "age";
    if (canCorrect) {
      var sw = h("label", "t-switch"), cb = h("input"); cb.type = "checkbox"; cb.checked = !!gs.corrected;
      cb.addEventListener("change", function () { gs.corrected = cb.checked; growthChart(el, o); var n2 = el.querySelector(".t-switch input"); if (n2) n2.focus(); });
      sw.appendChild(cb);
      var swt = h("span", null, L(lang, "السن المصحح (مولود ", "Corrected age (born at "));
      swt.appendChild(ltr(p.birth.gaWeeks + "+" + (p.birth.gaDays || 0)));
      swt.appendChild(document.createTextNode(L(lang, " أسبوع)", " weeks)")));
      sw.appendChild(swt);
      bar.appendChild(sw);
    }
    box.appendChild(bar);

    var ind = gs.ind, def = IND[ind], pts = growthPoints(p, ind, { corrected: useCorr });
    var nowX = def.x === "age" ? (useCorr ? Math.max(0, corrNowM) : nowM) : null;
    if (!pts.length) {
      var em = h("div", "t-empty-inline");
      em.appendChild(icon("ruler"));
      em.appendChild(h("span", null, L(lang, "لسه مفيش قياس لـ" + indLabel(ind, "ar") + ".", "No " + indLabel(ind, "en").toLowerCase() + " measurement yet.")));
      var a = link("nurse-vitals.html", L(lang, "سجّل أول قياس", "Record the first measurement"), "t-btn sm soft"); em.appendChild(a);
      box.appendChild(em);
      return box;
    }
    var last = pts[pts.length - 1];
    if (pts.length === 1) {
      var tiles = h("div", "t-vital-tiles"), band = bandFor(ind, last.z, nowM);
      var t1 = h("div", "t-vital-tile" + (band && band.level !== "ok" ? (band.level === "watch" ? " watch" : " high") : ""));
      t1.appendChild(h("span", "k", indLabel(ind, lang) + " · " + dayMonth(last.date, lang)));
      var v1 = h("span", "value", fmt(last.y, def.dp)); v1.appendChild(h("span", "unit", def.unit)); t1.appendChild(v1);
      tiles.appendChild(t1);
      var t2 = h("div", "t-vital-tile"); t2.appendChild(h("span", "k", L(lang, "المئوي · z", "Percentile · z")));
      t2.appendChild(h("span", "value", last.pct != null ? "P" + fmt(last.pct, 0) + " · " + signed(last.z) : "—"));
      if (band) t2.appendChild(h("span", "range", tx(band, lang)));
      tiles.appendChild(t2);
      box.appendChild(tiles);
    }
    box.appendChild(drawGrowth(p, ind, pts, nowX, lang, pts.length === 1 || o.compact, useCorr, el.clientWidth));
    var lg = h("div", "t-growth-legend");
    [["z0", L(lang, "الوسط", "Median"), "z 0"], ["z2", "", "z ±2"], ["z3", "", "z ±3"], ["pt", L(lang, "قياسات الطفل (" + nAr(pts.length, lang) + ")", "Child's measurements (" + pts.length + ")"), ""]].forEach(function (x) {
      var sp = h("span"); sp.appendChild(h("i", x[0] === "z0" ? null : x[0]));
      if (x[1]) sp.appendChild(document.createTextNode(x[1] + (x[2] ? " " : "")));
      if (x[2]) sp.appendChild(ltr(x[2]));
      lg.appendChild(sp);
    });
    box.appendChild(lg);
    if (pts.length > 1) {
      var lb = bandFor(ind, last.z, nowM), line = h("div", "t-row tight t-small");
      line.appendChild(h("span", null, L(lang, "آخر قياس ", "Latest ") + dayMonth(last.date, lang) + ": "));
      line.appendChild(ltr(fmt(last.y, def.dp) + " " + def.unit + (last.pct != null ? " · P" + fmt(last.pct, 0) + " · z " + signed(last.z) : "")));
      if (lb) line.appendChild(bandChip(lb, lang));
      box.appendChild(line);
    }
    if (useCorr) box.appendChild(h("p", "t-hint mb-0", L(lang, "النقط على السن المصحح (السن ناقص الأسابيع اللي اتولد بدري بيها).", "Points use corrected age (age minus the weeks born early).")));
    var src = h("div", "t-widget-src", L(lang, "معايير النمو - منظمة الصحة العالمية", "WHO Child Growth Standards"));
    box.appendChild(src);
    return box;
  }
  function drawGrowth(p, ind, pts, nowX, lang, compact, corrected, avail) {
    /* the drawing width follows the space it gets, so labels stay readable on a phone */
    var W = avail > 0 ? Math.max(320, Math.min(640, Math.round(avail))) : 640;
    var def = IND[ind], H = Math.round((compact ? 210 : 300) * (W < 480 ? 0.85 : 1)), box = { w: W, h: H, l: 40, r: W < 480 ? 44 : 50, t: 14, b: 34 };
    var dom = growthDomain(ind, pts, nowX, p.sex), zs = [-3, -2, 0, 2, 3], curves = {};
    zs.forEach(function (z) { curves[z] = curve(ind, p.sex, z, dom.x0, dom.x1); });
    var ys = pts.map(function (q) { return q.y; });
    curves[-3].concat(curves[3]).forEach(function (c) { ys.push(c[1]); });
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), pad = (y1 - y0) * 0.04;
    dom.y0 = Math.max(0, y0 - pad); dom.y1 = y1 + pad;
    var m = plotMap(dom, box);
    var wrap = h("div", "t-chart t-growth"); wrap.dir = "ltr";
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": indLabel(ind, lang) + " — " + patientName(p, lang) });
    /* grid + axes */
    var ystep = niceStep(dom.y1 - dom.y0, compact ? 4 : 6), ax = s("g", { "class": "axis" });
    for (var yv = Math.ceil(dom.y0 / ystep) * ystep; yv <= dom.y1 + 1e-9; yv += ystep) {
      svg.appendChild(s("line", { "class": "grid", x1: box.l, x2: W - box.r, y1: m.y(yv), y2: m.y(yv) }));
      ax.appendChild(s("text", { x: box.l - 6, y: m.y(yv) + 4, "text-anchor": "end" }, fmt(yv, ystep < 1 ? 1 : 0)));
    }
    var span = dom.x1 - dom.x0, years = def.x === "age" && span > 60;
    var xstep = def.x === "length" ? (span > 40 ? 10 : 5) : years ? 12 : span > 24 ? 6 : span > 12 ? 3 : span > 6 ? 2 : 1;
    for (var xv = Math.ceil(dom.x0 / xstep) * xstep; xv <= dom.x1 + 1e-9; xv += xstep) {
      svg.appendChild(s("line", { "class": "grid", x1: m.x(xv), x2: m.x(xv), y1: box.t, y2: H - box.b }));
      ax.appendChild(s("text", { x: m.x(xv), y: H - box.b + 15, "text-anchor": "middle" }, years ? fmt(xv / 12, 0) : fmt(xv, 0)));
    }
    ax.appendChild(s("line", { x1: box.l, x2: W - box.r, y1: H - box.b, y2: H - box.b }));
    var xt = def.x === "length" ? L(lang, "الطول (سم)", "Length (cm)") : years ? L(lang, "السن بالسنين", "Age (years)") : L(lang, "السن بالشهور", "Age (months)");
    if (corrected) xt += L(lang, " — مصحح", " — corrected");
    ax.appendChild(s("text", { x: (box.l + W - box.r) / 2, y: H - 4, "text-anchor": "middle", "class": "label" }, xt));
    ax.appendChild(s("text", { x: 4, y: box.t - 2, "text-anchor": "start", "class": "label" }, def.unit));
    svg.appendChild(ax);
    /* shaded -2..+2 band */
    var poly = curves[-2].map(function (c) { return m.x(c[0]) + "," + m.y(c[1]); }).concat(curves[2].slice().reverse().map(function (c) { return m.x(c[0]) + "," + m.y(c[1]); }));
    svg.appendChild(s("polygon", { "class": "band", points: poly.join(" ") }));
    var LBL = { "-3": "-3", "-2": "-2", "0": L(lang, "الوسط", "Median"), "2": "+2", "3": "+3" };
    zs.forEach(function (z) {
      var cl = z === 0 ? "z0" : Math.abs(z) === 2 ? "z2" : "z3", c = curves[z];
      if (!c.length) return;
      svg.appendChild(s("polyline", { "class": cl, points: c.map(function (q) { return m.x(q[0]) + "," + m.y(q[1]); }).join(" ") }));
      var e = c[c.length - 1];
      svg.appendChild(s("text", { "class": "label", x: m.x(e[0]) + 4, y: m.y(e[1]) + 4, "text-anchor": "start" }, LBL[String(z)]));
    });
    /* the child's points */
    if (pts.length > 1) svg.appendChild(s("polyline", { "class": "series-1", points: pts.map(function (q) { return m.x(q.x) + "," + m.y(q.y); }).join(" ") }));
    pts.forEach(function (q, i) {
      var out = q.z != null && Math.abs(q.z) > 2;
      var c = s("circle", { "class": "point" + (out ? " is-out" : ""), cx: m.x(q.x), cy: m.y(q.y), r: i === pts.length - 1 ? 4.5 : 3.2 });
      c.appendChild(s("title", null, dayMonth(q.date, lang) + " · " + fmt(q.y, def.dp) + " " + def.unit + (q.pct != null ? " · P" + fmt(q.pct, 0) + " · z " + signed(q.z) : "")));
      svg.appendChild(c);
    });
    var last = pts[pts.length - 1], lx = m.x(last.x), ly = m.y(last.y);
    var label = fmt(last.y, def.dp) + " " + def.unit + (last.pct != null ? " · P" + fmt(last.pct, 0) + " · z " + signed(last.z) : "");
    var anchor = lx > W - box.r - 150 ? "end" : "start", ty = ly - 10 < box.t + 10 ? ly + 18 : ly - 10;
    svg.appendChild(s("text", { "class": "label", x: anchor === "end" ? lx - 6 : lx + 6, y: ty, "text-anchor": anchor, "font-weight": "600" }, label));
    if (nowX != null && nowX >= dom.x0 && nowX <= dom.x1) svg.appendChild(s("line", { "class": "band-line", x1: m.x(nowX), x2: m.x(nowX), y1: box.t, y2: H - box.b }));
    wrap.appendChild(svg);
    return wrap;
  }
  function growthCard(id, ctx) {
    var lang = ctx.lang || "ar", calc = C(), c = calc && calc.catalog ? calc.catalog[id] : null, p = patientOf(ctx.patient);
    var box = h("section", "t-widget"); box.setAttribute("data-widget", id); box.style.gridColumn = "1 / -1";
    head(box, c || { ar: "منحنيات النمو", en: "Growth charts" }, id, lang, p ? h("span", "t-small t-muted", ageLabel(p, lang)) : null);
    var holder = h("div"); box.appendChild(holder);
    growthChart(holder, { patient: p, lang: lang, indicator: ctx.indicator });
    footer(box, c, lang, GROWTH_SRC);
    return box;
  }

  /* ---------- home-page lists (today's patients) ---------- */
  function queuePatients(ctx) {
    var data = D(), seen = {}, out = [];
    (ctx.queue || []).forEach(function (a) {
      if (!a || seen[a.patient] || a.status === "cancelled") return;
      var p = data.patient(a.patient); if (!p) return;
      seen[a.patient] = 1; out.push({ p: p, a: a });
    });
    if (ctx.next) out.sort(function (x, y) { return (y.p.id === ctx.next) - (x.p.id === ctx.next); });
    return out;
  }
  function listRow(p, a, lang, isNext) {
    var li = h("li", "t-row tight");
    li.style.padding = "var(--s-2) 0"; li.style.borderBlockEnd = "1px solid var(--line)"; li.style.flexWrap = "nowrap"; li.style.alignItems = "flex-start";
    var main = h("div", "t-grow"); main.style.minWidth = "0";
    var nm = link("patient-file.html?p=" + encodeURIComponent(p.id), patientName(p, lang), "t-small");
    nm.style.fontWeight = "var(--fw-m)"; nm.style.color = "var(--text)";
    main.appendChild(nm);
    if (isNext) { var nx = h("span", "t-chip called plain", L(lang, "التالي", "Next")); nx.style.marginInlineStart = "var(--s-1)"; nx.style.height = "20px"; main.appendChild(nx); }
    var meta = h("div", "t-hint"); main.appendChild(meta);
    li.appendChild(main);
    /* band chip under the facts: long guideline labels never squeeze the name */
    var band = h("div"); band.style.marginBlockStart = "var(--s-1)"; main.appendChild(band);
    return { li: li, meta: meta, band: band };
  }
  function homeList(id, ctx) {
    var lang = ctx.lang || "ar", calc = C(), c = calc && calc.catalog ? calc.catalog[id] : null;
    var box = h("section", "t-widget"); box.setAttribute("data-widget", id);
    head(box, c, id, lang);
    var ul = h("ul"); ul.style.listStyle = "none"; ul.style.margin = "0"; ul.style.padding = "0";
    var rows = queuePatients(ctx), shown = 0, extraSrc = [];
    if (id === "growth_alert") {
      /* the next child first, then the most worrying ones */
      var rk = function (x) { if (x.p.id === ctx.next) return 9; var g = growthStatus(x.p); return g && g.worst ? RANK[g.worst.band.level] : -1; };
      rows.sort(function (a, b) { return rk(b) - rk(a); });
    }
    rows.forEach(function (x) {
      var p = x.p, r = null, row = null;
      if (id === "growth_alert") {
        var am = p.dob ? ageMonths(p) : 999; if (am > 228) return;
        var gs = growthStatus(p); row = listRow(p, x.a, lang, p.id === ctx.next);
        row.meta.textContent = ageLabel(p, lang);
        if (gs && gs.worst) {
          var w = gs.worst, pt = w.point;
          row.meta.appendChild(document.createTextNode(" · " + indLabel(w.ind, lang) + " "));
          row.meta.appendChild(ltr("z " + signed(pt.z) + " · P" + fmt(pt.pct, 0) + (gs.drop ? " · ↓" + fmt(gs.drop.dz, 1) + " z" : "")));
          row.band.appendChild(bandChip(w.band, lang));
        } else {
          row.meta.appendChild(document.createTextNode(" · " + L(lang, "مفيش قياس نمو", "No growth measurement")));
        }
        extraSrc = GROWTH_SRC;
      } else if (id === "preg_today") {
        var pg = p.pregnancy; if (!pg || !pg.lmp) return;
        var ga = calc && calc.preg ? calc.preg.fromLmp(pg.lmp, today(), pg.cycle) : null;
        row = listRow(p, x.a, lang, p.id === ctx.next);
        if (ga) {
          var tri = [null, L(lang, "الثلث الأول", "1st trimester"), L(lang, "الثلث التاني", "2nd trimester"), L(lang, "الثلث التالت", "3rd trimester")][ga.trimester] || "";
          row.meta.textContent = L(lang, arWeeksDays(ga.gaWeeks, ga.gaDays) + " · " + tri + " · الولادة " + dayMonth(ga.edd, lang),
            ga.gaWeeks + "w" + (ga.gaDays ? " " + ga.gaDays + "d" : "") + " · " + tri + " · due " + dayMonth(ga.edd, lang));
        }
        var flag = pregBp(p, lang);
        if (flag) row.band.appendChild(bandChip(flag, lang));
      } else {
        var pre = prefillFor(id, ctxFor(p));
        /* defaults (e.g. the guideline choice) are not readings: list the patient only when a value came from vitals or labs */
        var real = Object.keys(pre.from).some(function (k) { var f0 = pre.from[k]; return f0 && (f0.kind === "vitals" || f0.kind === "labs" || f0.kind === "vfirst" || f0.kind === "vmax"); });
        if (!real) return;
        try { r = calc && calc.run ? calc.run(id, pre.inputs, { patient: p, date: today(), lang: lang }) : null; } catch (e) { r = null; }
        row = listRow(p, x.a, lang, p.id === ctx.next);
        var parts = [];
        Object.keys(pre.from).slice(0, 3).forEach(function (k) {
          var inp = ((c && c.inputs) || []).filter(function (i) { return i.key === k; })[0], v0 = pre.inputs[k];
          var opt = inp && inp.options ? optList(inp).filter(function (o) { return String(o.v) === String(v0); })[0] : null;
          parts.push((inp ? tx(inp, lang) + " " : "") + (opt ? tx(opt, lang) : fmt(v0, 1)));
        });
        if (r && r.ok && r.text && tx(r.text, lang)) richText(row.meta, tx(r.text, lang), lang);
        else {
          var need = r && r.missing ? r.missing.map(function (k) { var i2 = ((c && c.inputs) || []).filter(function (i) { return i.key === k; })[0]; return i2 ? tx(i2, lang) : null; }).filter(Boolean) : [];
          richText(row.meta, parts.join(" · ") + (need.length ? L(lang, " · ناقص: ", " · Missing: ") + need.join(L(lang, "، ", ", ")) : ""), lang);
        }
        if (r && r.ok && r.band) row.band.appendChild(bandChip(r.band, lang));
      }
      if (row) { ul.appendChild(row.li); shown++; }
    });
    if (shown) { ul.lastChild.style.borderBlockEnd = "0"; box.appendChild(ul); }
    else {
      var em = h("div", "t-empty-inline", id === "growth_alert" ? L(lang, "مفيش أطفال في دور النهارده.", "No children in today's queue.") :
        id === "preg_today" ? L(lang, "مفيش حوامل في دور النهارده.", "No pregnant patients in today's queue.") : L(lang, "مفيش قياسات للمرضى النهارده لسه.", "No readings for today's patients yet."));
      box.appendChild(em);
    }
    footer(box, c, lang, extraSrc);
    return box;
  }
  /* "٣٤ أسبوع و٥ أيام" with Arabic number agreement; no "و٠ يوم" */
  function arCount(n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : nAr(n, "ar") + " " + (n >= 3 && n <= 10 ? few : many); }
  function arWeeksDays(w, d) {
    var s = arCount(w, "أسبوع", "أسبوعين", "أسابيع", "أسبوع");
    return d ? s + " و" + arCount(d, "يوم", "يومين", "أيام", "يوم") : s;
  }
  /* antenatal BP band: the calculator when it answers, otherwise the guideline thresholds it cites */
  function pregBp(p, lang) {
    var calc = C(), ctx = ctxFor(p), pre = prefillFor("preg_bp_flag", ctx), r = null;
    try { r = calc && calc.run && Object.keys(pre.inputs).length ? calc.run("preg_bp_flag", pre.inputs, { patient: p, date: today() }) : null; } catch (e) { r = null; }
    if (r && r.ok && r.band) return r.band;
    var bp = resolvePath("vitals.bp", ctx); if (!bp) return null;
    var sy = bp.value[0], di = bp.value[1], txt = sy + "/" + di;
    if (sy >= 160 || di >= 110) return { level: "critical", ar: "ضغط " + txt + " عالي جدًا", en: "BP " + txt + " severe range" };
    if (sy >= 140 || di >= 90) return { level: "high", ar: "ضغط " + txt + " عالي", en: "BP " + txt + " high" };
    return { level: "ok", ar: "ضغط " + txt, en: "BP " + txt };
  }
  /* single-patient view of a home widget (patient file / tools page without a queue) */
  function homeSingle(id, ctx) {
    return homeList(id, { lang: ctx.lang, queue: [{ patient: patientOf(ctx.patient).id, status: "waiting" }], next: null });
  }

  var HOME_LIST = { growth_alert: 1, preg_today: 1, bp_category: 1, glucose_dx: 1 };
  function card(id, ctx) {
    if (!hasDom()) return null;
    ctx = ctx || {};
    try {
      if (id === "growth_who") return growthCard(id, ctx);
      if ((id === "growth_alert" || id === "preg_today") && !ctx.queue) return ctx.patient ? homeSingle(id, ctx) : calcCard(id, ctx);
      if (ctx.placement === "home" && HOME_LIST[id] && ctx.queue) return homeList(id, ctx);
      return calcCard(id, ctx);
    } catch (e) {
      var box = h("section", "t-widget"); box.setAttribute("data-widget", id);
      var calc = C(), c = calc && calc.catalog ? calc.catalog[id] : null;
      head(box, c, id, ctx.lang); box.appendChild(h("p", "t-widget-missing", L(ctx.lang, "النتيجة هتظهر هنا.", "The result shows here."))); footer(box, c, ctx.lang);
      return box;
    }
  }

  function mount(el, o) {
    if (!el || !hasDom()) return null;
    o = o || {};
    clear(el);
    var placement = o.placement || "visit";
    var ids = (o.ids || (o.sp ? idsForSp(o.sp, placement, offList(o.doctor)) : idsFor(o.doctor, placement))).filter(function (id) { return known(id); });
    if (!ids.length) { el.appendChild(h("div", "t-empty-inline", L(o.lang, "مفيش أدوات تخصص للصفحة دي.", "No specialty tools for this page."))); return el; }
    var grid = h("div", "t-widget-grid");
    ids.forEach(function (id) {
      var n = card(id, { patient: o.patient, doctor: o.doctor, lang: o.lang, placement: placement, queue: o.queue, next: o.next, date: o.date });
      if (n) grid.appendChild(n);
    });
    el.appendChild(grid);
    return el;
  }

  var API = {
    idsFor: idsFor, idsForSp: idsForSp, offList: offList, mount: mount, card: card, growthChart: growthChart,
    mineOf: mineOf, setMine: setMine, resetMine: resetMine, defaultsFor: defaultsFor, known: known, places: PLACES,
    chipText: chipText, resolvePath: resolvePath, prefillFor: prefillFor, ctxFor: ctxFor,
    indicatorsFor: indicatorsFor, growthPoints: growthPoints, growthDomain: growthDomain, plotMap: plotMap,
    lmsAt: lmsAt, lmsValue: lmsValue, growthStatus: growthStatus, bandFor: bandFor, indicators: IND, arText: arText
  };
  root.TamargiWidgets = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
