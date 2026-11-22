/* =====================================================================
   Tamargi prototype — vitals-chart.js  (globalThis.TamargiVitalsChart)
   Adaptive vitals visual: the picture follows the number of readings.
     0 readings  -> "empty":   one compact line (.t-empty-inline), never a big empty chart
     1 reading   -> "tiles":   the numbers (.t-vital-tiles) with the normal range and date
     2 readings  -> "compare": before / after with arrow, absolute and % change (.t-compare)
     3+ readings -> "chart":   line chart with the normal range shaded (.t-chart, inline SVG);
                               compact mode = sparkline + "كبّر" to open the full chart
   ES5, UMD-style (globalThis + module.exports). The pure core works in node; the DOM part
   builds nodes with createElement / createElementNS / textContent only.
   Contract
   - mode(n) -> "empty" | "tiles" | "compare" | "chart"
   - delta(prev, cur, def, range?) -> { abs, absDia, pct, dir: "up"|"down"|"flat", towardNormal: true|false|null }
   - scale(values, band) -> { min, max, ticks: [] } (3–6 nice ticks covering the values and the band)
   - bandLevel(value, def, range?) -> "low" | "ok" | "watch" | "high" | null  (watch = between hi and watchHi, e.g. BP high-normal)
   - rangeFor(patient, key, date?) -> { lo, hi, diaLo?, diaHi?, source? } | null (age / pregnancy aware)
   - render(el, { key, def, series: [{date, value}], series2?, labels?, range?, bandAt?, lang, compact?, recordHref?, title? })
   - panel(el, { patient, keys, lang, compact?, recordHref? }) -> one block per key from D.vitalSeries
   - sparkline(el|null, { series, range?, lang }) -> small inline trend (returned; appended when el given)
   ===================================================================== */
(function (root) {
  "use strict";
  var SVGNS = "http://www.w3.org/2000/svg";
  var MON = { ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
              en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
  var AD = "٠١٢٣٤٥٦٧٨٩";
  var W = {
    ar: { none: "مفيش قراءات لسه", record: "سجّل قياس", better: "أحسن", worse: "أسوأ", same: "زي ما هو", changed: "اتغيّر",
          lower: "الأقل أحسن", normal: "الطبيعي", band: "المعدل الطبيعي", expand: "كبّر", collapse: "صغّر", last: "آخر قراءة",
          right: "يمين", left: "شمال", sys: "الانقباضي", dia: "الانبساطي", high: "عالي", low: "واطي", ok: "طبيعي", watch: "طبيعي مرتفع", date: "التاريخ",
          value: "القراءة", from: "من", to: "لـ", lastIs: "آخر قراءة", max: "أعلى", min: "أقل", readings: "قراءات", src: "المرجع: ", upTo: "لحد ", orMore: " أو أكتر" },
    en: { none: "No readings yet", record: "Record a reading", better: "Better", worse: "Worse", same: "No change", changed: "Changed",
          lower: "lower is better", normal: "Normal", band: "Normal range", expand: "Expand", collapse: "Collapse", last: "Last reading",
          right: "Right", left: "Left", sys: "Systolic", dia: "Diastolic", high: "High", low: "Low", ok: "Normal", watch: "High-normal", date: "Date",
          value: "Reading", from: "from", to: "to", lastIs: "Last reading", max: "Highest", min: "Lowest", readings: "readings", src: "Source: ", upTo: "up to ", orMore: " or more" }
  };
  function w(lang) { return lang === "en" ? W.en : W.ar; }

  /* ------------------------------------------------------------------ pure core */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function first(v) { return v instanceof Array ? v[0] : v; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function mode(n) { n = +n || 0; return n <= 0 ? "empty" : n === 1 ? "tiles" : n === 2 ? "compare" : "chart"; }

  /* the catalogue range of a vital: [lo, hi] or {M, F}; bp adds the diastolic range */
  function rangeOf(def, sex) {
    if (!def || def.normal == null || typeof def.normal === "string") return null;
    var n = def.normal instanceof Array ? def.normal : (def.normal[sex === "F" ? "F" : "M"] || null);
    if (!n) return null;
    var r = { lo: n[0], hi: n[1] };
    if (def.normalDia) { r.diaLo = def.normalDia[0]; r.diaHi = def.normalDia[1]; }
    if (def.watchHi != null) { r.watchHi = def.watchHi; r.watchDiaHi = def.watchDiaHi; }
    return r;
  }
  function dist(v, lo, hi) { return isNum(lo) && v < lo ? lo - v : isNum(hi) && v > hi ? v - hi : 0; }

  function bandLevel(value, def, range) {
    if (value == null) return null;
    if (def && def.input === "select" && typeof def.normal === "string") return value === def.normal ? "ok" : "high";
    var r = range || rangeOf(def);
    if (!r) return null;
    var hasW = r.watchHi != null;
    if (value instanceof Array) {
      var s = value[0], d = value[1], dl = r.diaLo, dh = r.diaHi, dd = isNum(d);
      if (!isNum(s)) return null;
      var sHi = isNum(r.hi) && s > r.hi, dHi = dd && isNum(dh) && d > dh;
      if (hasW && (s > r.watchHi || (dd && r.watchDiaHi != null && d > r.watchDiaHi))) return "high";
      if (sHi || dHi) return hasW ? "watch" : "high";
      if ((isNum(r.lo) && s < r.lo) || (dd && isNum(dl) && d < dl)) return "low";
      return "ok";
    }
    if (!isNum(value)) return null;
    if (isNum(r.lo) && value < r.lo) return "low";
    if (isNum(r.hi) && value > r.hi) return hasW && value <= r.watchHi ? "watch" : "high";
    return "ok";
  }

  function delta(prev, cur, def, range) {
    var a = first(prev), b = first(cur);
    if (!isNum(a) || !isNum(b)) return { abs: null, absDia: null, pct: null, dir: "flat", towardNormal: null };
    var abs = r2(b - a), pct = a ? Math.round((b - a) / Math.abs(a) * 1000) / 10 : null;
    var dir = abs > 0 ? "up" : abs < 0 ? "down" : "flat", absDia = null;
    if (prev instanceof Array && cur instanceof Array && isNum(prev[1]) && isNum(cur[1])) absDia = r2(cur[1] - prev[1]);
    var r = range || rangeOf(def), toward = null;
    if (r) {
      var da = dist(a, r.lo, r.hi), db = dist(b, r.lo, r.hi);
      if (absDia != null && r.diaLo != null) { da += dist(prev[1], r.diaLo, r.diaHi); db += dist(cur[1], r.diaLo, r.diaHi); }
      if (db < da) toward = true;
      else if (db > da) toward = false;
      else if (def && def.lowerBetter && dir !== "flat" && (pct == null || Math.abs(pct) >= 10)) toward = dir === "down";
    } else if (def && def.lowerBetter && dir !== "flat") toward = dir === "down";
    return { abs: abs, absDia: absDia, pct: pct, dir: dir, towardNormal: toward };
  }

  /* nice axis: 3–6 ticks on a 1 / 2 / 2.5 / 5 × 10^k step, always covering values + band */
  function scale(values, band, minStep) {
    var vs = [];
    (values || []).forEach(function (v) { (v instanceof Array ? v : [v]).forEach(function (x) { if (isNum(x)) vs.push(x); }); });
    (band instanceof Array ? band : band ? [band] : []).forEach(function (b) {
      ["lo", "hi", "diaLo", "diaHi"].forEach(function (k) { if (b && isNum(b[k])) vs.push(b[k]); });
    });
    if (!vs.length) return { min: 0, max: 1, ticks: [0, 0.5, 1] };
    var min = Math.min.apply(null, vs), max = Math.max.apply(null, vs);
    if (min === max) { var pad = Math.max(Math.abs(min) * 0.05, 0.5); min -= pad; max += pad; }
    var span = max - min, e0 = Math.floor(Math.log(span) / Math.LN10) - 2, best = null;
    for (var e = e0; e <= e0 + 4 && !best; e++) {
      [1, 2, 2.5, 5].some(function (m) {
        var step = m * Math.pow(10, e);
        if (minStep && step < minStep) return false;
        var lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
        var n = Math.round((hi - lo) / step) + 1;
        if (n <= 6) { best = { step: step, lo: lo, hi: hi, n: n }; return true; }
        return false;
      });
    }
    while (best.n < 3) { best.hi += best.step; best.n++; }
    var ticks = [];
    for (var i = 0; i < best.n; i++) ticks.push(Math.round((best.lo + i * best.step) * 1e6) / 1e6);
    return { min: ticks[0], max: ticks[ticks.length - 1], ticks: ticks };
  }

  /* ------------------------------------------------------------------ data-aware ranges */
  function data() { return root.TamargiData || null; }
  function pat(p) { var D = data(); return typeof p === "string" ? (D && D.patient ? D.patient(p) : null) : p; }
  function isoDays(iso) { var p = String(iso).split("-"); return Date.UTC(+p[0], +p[1] - 1, +(p[2] || 1)) / 864e5; }
  function ageMonths(p, date) {
    var D = data();
    if (D && D.ageOf) { var a = D.ageOf(p, date); if (a) return a.totalMonths; }
    return p && p.age != null ? p.age * 12 : null;
  }
  function gaWeeks(p, date) {
    var C = root.TamargiCalc;
    if (!p || !p.pregnancy || !p.pregnancy.lmp || date < p.pregnancy.lmp) return null;
    if (C && C.preg && C.preg.fromLmp) { var g = C.preg.fromLmp(p.pregnancy.lmp, date, p.pregnancy.cycle); return g ? g.gaWeeks + g.gaDays / 7 : null; }
    return (isoDays(date) - isoDays(p.pregnancy.lmp)) / 7;
  }
  function latestHeight(p) {
    var D = data(); if (!D || !D.vitalSeries) return null;
    var s = D.vitalSeries(p, "height"); return s.length ? s[s.length - 1].value : null;
  }
  /* normal range for one patient on a date: age-based for children, pregnancy-aware, else the catalogue */
  function rangeFor(p, key, date) {
    var D = data(), def = D && D.vitalDefs ? D.vitalDefs[key] : null;
    p = pat(p); if (!def) return null;
    date = date || (D ? D.today : null);
    if (def.normal === "ga") {
      var ga = gaWeeks(p, date), Cg = root.TamargiCalc;
      if (ga == null) return null;
      if (Cg && Cg.vitalRange && !Cg.stub) {
        var rg = Cg.vitalRange(key, { gaWeeks: Math.round(ga) });
        return rg ? { lo: rg.lo, hi: rg.hi, source: rg.source, kind: "ga" } : null;
      }
      return ga >= 24 ? { lo: Math.round(ga) - 2, hi: Math.round(ga) + 2, source: "NICE NG201 / RCOG GTG 31", kind: "ga" } : null;
    }
    var months = p ? ageMonths(p, date) : null;
    if (key === "weight") {
      var h = p ? latestHeight(p) : null;
      if (h && months != null && months >= 216 && !(p.pregnancy && gaWeeks(p, date) != null)) {
        var m2 = Math.pow(h / 100, 2);
        return { lo: Math.round(18.5 * m2 * 10) / 10, hi: Math.round(24.9 * m2 * 10) / 10, source: "WHO BMI 18.5-24.9", kind: "bmi" };
      }
      return null;
    }
    var C = root.TamargiCalc;
    if (def.byAge && months != null && months < 216 && (!C || !C.vitalRange || C.stub)) return null;
    if (C && C.vitalRange) {
      var r = C.vitalRange(key, { ageMonths: months, sex: p ? p.sex : null, pregnant: !!(p && p.pregnancy && gaWeeks(p, date) != null) });
      if (r) {
        var out = { lo: r.lo, hi: r.hi, source: r.source || null };
        if (r.dia instanceof Array) { out.diaLo = r.dia[0]; out.diaHi = r.dia[1]; }
        else if (r.dia && typeof r.dia === "object") { out.diaLo = r.dia.lo; out.diaHi = r.dia.hi; }
        else if (r.diaLo != null) { out.diaLo = r.diaLo; out.diaHi = r.diaHi; }
        else if (def.normalDia) { out.diaLo = def.normalDia[0]; out.diaHi = def.normalDia[1]; }
        if (r.watchHi != null) { out.watchHi = r.watchHi; out.watchDiaHi = r.watchDiaHi; }
        return out;
      }
      if (def.byAge && months != null && months < 216) return null;
    }
    return rangeOf(def, p ? p.sex : null);
  }

  /* ------------------------------------------------------------------ formatting */
  function arDigits(s) { return String(s).replace(/\d/g, function (d) { return AD[+d]; }).replace(/\./g, "٫"); }
  function fmtNum(v, def, lang) {
    if (v instanceof Array) return v.map(function (x) { return fmtNum(x, def, lang); }).join("/");
    if (!isNum(v)) {
      var o = def && def.options ? def.options.filter(function (x) { return x.v === v; })[0] : null;
      return o ? (lang === "en" ? o.en : o.ar) : String(v == null ? "—" : v);
    }
    var dg = def && def.digits != null ? def.digits : 1, s = String(+v.toFixed(dg));
    return lang === "en" ? s : arDigits(s);
  }
  function fmtSigned(v, def, lang) { return (v > 0 ? "+" : v < 0 ? "−" : "") + fmtNum(Math.abs(v), def, lang); }
  function fmtDate(iso, lang, year) {
    var p = String(iso).split("-"), m = MON[lang === "en" ? "en" : "ar"][+p[1] - 1];
    if (lang === "en") return +p[2] + " " + m + (year ? " " + p[0] : "");
    return arDigits(+p[2]) + " " + m + (year ? " " + arDigits(p[0]) : "");
  }
  function fmtMonth(iso, lang) {
    var p = String(iso).split("-"), m = MON[lang === "en" ? "en" : "ar"][+p[1] - 1];
    return lang === "en" ? m + " " + p[0].slice(2) : m + " " + arDigits(p[0]);
  }
  function unitOf(def, lang) {
    if (!def || !def.unit) return "";
    if (lang !== "en") { var u = { kg: "كجم", cm: "سم", bpm: "/د", "/min": "/د", h: "ساعة", teeth: "سنة" }[def.unit]; if (u) return u; }
    return def.unit;
  }
  function nameOf(def, lang, pairBase) {
    if (!def) return "";
    var s = lang === "en" ? def.en : def.ar;
    return pairBase ? s.replace(/\s*-\s*(اليمين|الشمال|الودن اليمين|الودن الشمال)$/, "").replace(/\s+[RL]$/, "").replace(/\s*-\s*الودن$/, "") : s;
  }
  function countText(n, lang) {
    if (lang === "en") return n + (n === 1 ? " reading" : " readings");
    return n === 1 ? "قراءة واحدة" : n === 2 ? "قراءتين" : arDigits(n) + (n <= 10 ? " قراءات" : " قراءة");
  }
  function rangeText(r, def, lang) {
    if (!r) return "";
    var t = w(lang).normal + " ", a = fmtNum(r.lo, def, lang), b = fmtNum(r.hi, def, lang);
    if (!isNum(r.hi)) t += a + w(lang).orMore;
    else if (isNum(r.lo) && r.lo === r.hi) t += a;
    else if (!isNum(r.lo) || (def && def.lowerBetter && r.lo <= 0 && r.hi > 0)) t += w(lang).upTo + b;
    else t += a + "–" + b;
    if (isNum(r.diaHi)) t += " / " + (isNum(r.diaLo) ? fmtNum(r.diaLo, def, lang) + "–" + fmtNum(r.diaHi, def, lang) : w(lang).upTo + fmtNum(r.diaHi, def, lang));
    return t;
  }
  /* the guideline behind a band, isolated left-to-right (English references) */
  function srcLine(r, lang) {
    if (!r || !r.source || !hasDoc) return null;
    var el = h("span", "tvc-src", w(lang).src), b = document.createElement("bdi");
    b.dir = "ltr"; b.textContent = r.source; el.appendChild(b);
    return el;
  }

  /* ------------------------------------------------------------------ DOM helpers */
  var hasDoc = typeof document !== "undefined";
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function s(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name) { var sv = s("svg", { "class": "t-icon sm", "aria-hidden": "true" }); sv.appendChild(s("use", { href: "#i-" + name })); return sv; }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  var uid = 0;
  function ensureStyle() {
    if (!hasDoc || document.getElementById("tvc-style")) return;
    var st = document.createElement("style");
    st.id = "tvc-style";
    st.textContent = [
      ".tvc-panel{display:grid;gap:var(--s-3);grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}",
      ".tvc-panel.compact{grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:var(--s-2)}",
      ".tvc-block{min-width:0;padding:var(--s-3);border:1px solid var(--line);border-radius:var(--r-md);background:var(--surface)}",
      ".tvc-panel.compact .tvc-block{padding:var(--s-2) var(--s-3)}",
      ".tvc-wide{grid-column:1/-1}",
      ".tvc-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px var(--s-2);margin-block-end:var(--s-2)}",
      ".tvc-title{font-weight:var(--fw-sb);font-size:var(--fs-sm);color:var(--text)}",
      ".tvc-sub{font-size:var(--fs-xs);color:var(--text-3)}",
      ".tvc-count{margin-inline-start:auto;font-size:var(--fs-xs);color:var(--text-3)}",
      ".tvc-empty{font-size:var(--fs-sm);padding:6px var(--s-3);min-height:0}",
      ".tvc-empty .tvc-rec{margin-inline-start:auto;font-size:var(--fs-xs);font-weight:var(--fw-sb)}",
      ".tvc-tile-date{font-size:11px;color:var(--text-3)}",
      ".tvc-cmp + .tvc-cmp{margin-block-start:var(--s-2)}",
      ".tvc-cmp-k{display:block;font-size:var(--fs-xs);color:var(--text-2);margin-block-end:2px}",
      ".tvc-cmp .t-compare{padding:var(--s-2) var(--s-3)}",
      ".tvc-cmp .t-compare .side.new{text-align:end;align-items:flex-end}",
      ".tvc-cmp .t-delta .w{font-weight:var(--fw-b)}",
      ".tvc-cmp .unit{font-size:var(--fs-xs);color:var(--text-3);font-weight:var(--fw-r);margin-inline-start:3px}",
      ".tvc-compact{display:flex;align-items:center;gap:var(--s-2) var(--s-3);flex-wrap:wrap}",
      ".tvc-compact .t-spark{width:112px;height:30px}",
      ".tvc-last{font-weight:var(--fw-sb);font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}",
      ".tvc-last.is-out{color:var(--danger-fg)} .tvc-last.is-watch{color:var(--warning-fg)}",
      ".tvc-chg{font-size:var(--fs-xs);font-weight:var(--fw-sb);direction:ltr;unicode-bidi:isolate}",
      ".tvc-chg.better{color:var(--success-fg)} .tvc-chg.worse{color:var(--danger-fg)} .tvc-chg.same{color:var(--text-3)}",
      ".tvc-expand{margin-inline-start:auto}",
      ".tvc-full{margin-block-start:var(--s-2)}",
      ".tvc svg{direction:ltr}",
      ".tvc svg text{font-family:var(--font)}",
      ".t-chart .label.strong{fill:var(--text);font-weight:600;font-size:12px}",
      ".t-chart .label.axis-t{font-size:10px}",
      ".t-chart .series-1.area{stroke:none}",
      ".t-chart .point{cursor:pointer}",
      ".t-chart .point:focus{outline:none}",
      ".t-chart .point:focus-visible,.t-chart .point.is-hot{stroke:var(--focus);stroke-width:3}",
      ".t-chart .tip[hidden]{display:none}",
      ".tvc-src{display:block;font-size:11px;color:var(--text-3);margin-block-start:4px}",
      ".t-chart .point.is-watch{fill:var(--warning-fg)}"
    ].join("\n");
    (document.head || document.documentElement).appendChild(st);
  }

  /* ------------------------------------------------------------------ renderers */
  function clean(series) { return (series || []).filter(function (p) { return p && p.value != null && p.value !== ""; }); }
  function rangeAt(o, date) { return o.bandAt ? o.bandAt(date) : (o.range || rangeOf(o.def)); }
  function head(o, n) {
    var lang = o.lang, hd = h("div", "tvc-head"), def = o.def || {};
    hd.appendChild(h("span", "tvc-title", o.title || nameOf(def, lang)));
    var sub = [];
    if (unitOf(def, lang)) sub.push(unitOf(def, lang));
    if (def.lowerBetter) sub.push(w(lang).lower);
    if (sub.length) hd.appendChild(h("span", "tvc-sub", sub.join(lang === "en" ? " · " : " · ")));
    hd.appendChild(h("span", "tvc-count", countText(n, lang)));
    return hd;
  }
  function emptyLine(names, o) {
    var lang = o.lang, line = h("div", "t-empty-inline tvc-empty");
    line.appendChild(icon("chart"));
    line.appendChild(h("span", null, (names ? names + ": " : "") + w(lang).none));
    if (o.recordHref !== false) {
      var a = h("a", "tvc-rec", w(lang).record); a.href = o.recordHref || "nurse-vitals.html"; line.appendChild(a);
    }
    return line;
  }
  function tiles(o, lists) {
    var lang = o.lang, def = o.def || {}, box = h("div", "t-vital-tiles");
    lists.forEach(function (L) {
      var pt = L.series[L.series.length - 1]; if (!pt) return;
      var r = rangeAt(o, pt.date), lv = bandLevel(pt.value, def, r);
      var t = h("div", "t-vital-tile" + (lv === "high" || lv === "low" || lv === "watch" ? " " + lv : ""));
      t.appendChild(h("span", "k", L.label || w(lang).last));
      var v = h("span", "value", fmtNum(pt.value, def, lang));
      if (unitOf(def, lang)) v.appendChild(h("span", "unit", unitOf(def, lang)));
      t.appendChild(v);
      var rt = rangeText(r, def, lang);
      if (lv === "high" || lv === "low" || lv === "watch") rt = w(lang)[lv] + (rt ? " · " + rt : "");
      if (rt) t.appendChild(h("span", "range", rt));
      t.appendChild(h("span", "tvc-tile-date", fmtDate(pt.date, lang, true)));
      box.appendChild(t);
    });
    var last0 = lists[0].series[lists[0].series.length - 1], sl = last0 ? srcLine(rangeAt(o, last0.date), lang) : null;
    if (sl) { var wrap = h("div"); wrap.appendChild(box); wrap.appendChild(sl); return wrap; }
    return box;
  }
  function word(d, lang) {
    return d.dir === "flat" ? w(lang).same : d.towardNormal === true ? w(lang).better : d.towardNormal === false ? w(lang).worse : w(lang).changed;
  }
  function cls(d) { return d.dir === "flat" ? "same" : d.towardNormal === true ? "better" : d.towardNormal === false ? "worse" : "same"; }
  function compare(o, lists) {
    var lang = o.lang, def = o.def || {}, wrap = h("div");
    lists.forEach(function (L) {
      var sr = L.series; if (sr.length < 2) return;
      var a = sr[sr.length - 2], b = sr[sr.length - 1], d = delta(a.value, b.value, def, rangeAt(o, b.date));
      var row = h("div", "tvc-cmp");
      if (L.label) row.appendChild(h("span", "tvc-cmp-k", L.label));
      var g = h("div", "t-compare");
      [[a, "old"], [null], [b, "new"]].forEach(function (x) {
        if (!x[0]) {
          var dl = h("span", "t-delta " + cls(d));
          dl.setAttribute("aria-label", word(d, lang));
          dl.appendChild(h("span", "arrow", d.dir === "up" ? "↑" : d.dir === "down" ? "↓" : "→"));
          var absT = d.abs == null ? "" : fmtSigned(d.abs, def, lang) + (d.absDia != null ? "/" + fmtSigned(d.absDia, def, lang) : "");
          if (absT && d.dir !== "flat") {
            dl.appendChild(h("span", null, absT));
            if (d.pct != null) dl.appendChild(h("span", null, lang === "en" ? (d.pct > 0 ? "+" : "") + d.pct + "%" : arDigits(Math.abs(d.pct)) + "٪"));
          }
          dl.appendChild(h("span", "w", word(d, lang)));
          g.appendChild(dl); return;
        }
        var lv = bandLevel(x[0].value, def, rangeAt(o, x[0].date));
        var side = h("div", "side " + x[1]);
        side.appendChild(h("span", "when", fmtDate(x[0].date, lang, true)));
        var v = h("span", "value", fmtNum(x[0].value, def, lang));
        if (lv === "high" || lv === "low") v.style.color = "var(--danger-fg)";
        else if (lv === "watch") v.style.color = "var(--warning-fg)";
        if (unitOf(def, lang)) v.appendChild(h("span", "unit", unitOf(def, lang)));
        side.appendChild(v);
        if (lv === "high" || lv === "low" || lv === "watch") side.appendChild(h("span", "when", w(lang)[lv]));
        g.appendChild(side);
      });
      row.appendChild(g);
      wrap.appendChild(row);
    });
    var lr = rangeAt(o, (lists[0].series[lists[0].series.length - 1] || {}).date), rt = rangeText(lr, def, lang);
    if (rt) wrap.appendChild(h("span", "tvc-src", rt));
    var sl = srcLine(lr, lang); if (sl) wrap.appendChild(sl);
    return wrap;
  }

  /* lines to draw: bp -> systolic + diastolic; R/L -> two eyes / ears; else one */
  function linesOf(o, lists) {
    var def = o.def || {}, lang = o.lang;
    if (def.pair === "sys/dia") {
      var sr = lists[0].series;
      return [
        { cls: "series-1", lg: "", label: w(lang).sys, pts: sr.map(function (p) { return { date: p.date, value: first(p.value), raw: p.value }; }) },
        { cls: "series-3", lg: "s3", label: w(lang).dia, pts: sr.filter(function (p) { return p.value instanceof Array; }).map(function (p) { return { date: p.date, value: p.value[1], raw: p.value }; }) }
      ];
    }
    return lists.map(function (L, i) {
      return { cls: "series-" + (i + 1), lg: i ? "s2" : "", label: L.label || "", pts: L.series.map(function (p) { return { date: p.date, value: p.value, raw: p.value }; }) };
    });
  }

  var MIN_SPAN = { pulse: 30, fhr: 50, rr: 12, temp: 1.5, spo2: 8, bp: 50, glucose: 60, fbs: 40, ppbs: 60, sfh: 8 };
  var live = [];
  function buildChart(holder, o, lists) {
    clear(holder);
    var lang = o.lang, def = o.def || {}, T = w(lang), id = "tvc" + (++uid);
    var lines = linesOf(o, lists).filter(function (l) { return l.pts.length; });
    var all = [];
    lines.forEach(function (l) { l.pts.forEach(function (p) { all.push(p); }); });
    var dates = all.map(function (p) { return isoDays(p.date); });
    var t0 = Math.min.apply(null, dates), t1 = Math.max.apply(null, dates);
    if (t0 === t1) { t0 -= 1; t1 += 1; }
    var lastDate = all.reduce(function (m, p) { return p.date > m ? p.date : m; }, "");
    /* bands: per date when they change with age / pregnancy, else one static band */
    var bandPts = [];
    lines[0].pts.forEach(function (p) { var r = rangeAt(o, p.date); if (r) bandPts.push({ date: p.date, r: r }); });
    var staticBand = !o.bandAt ? rangeAt(o, lastDate) : null;
    var vals = all.map(function (p) { return p.value; }), vmin = Math.min.apply(null, vals), vmax = Math.max.apply(null, vals);
    /* a minimum axis span, so small changes in a normal reading do not look dramatic and the band stays visible */
    var b0 = staticBand || (bandPts.length ? bandPts[bandPts.length - 1].r : null);
    var minSpan = MIN_SPAN[o.key || def.key] || (b0 && isNum(b0.lo) && isNum(b0.hi) ? (b0.hi - b0.lo) * 0.6 : 0);
    var extra = [];
    if (vmax - vmin < minSpan) { var mid = (vmax + vmin) / 2, lo0 = mid - minSpan / 2; if (vmin >= 0 && lo0 < 0) lo0 = 0; extra = [lo0, lo0 + minSpan]; }
    var dspan = Math.max(vmax - vmin, Math.abs(vmax) * 0.1, 1, minSpan);
    var bandsForScale = bandPts.map(function (b) {
      var x = {}; ["lo", "hi", "diaLo", "diaHi"].forEach(function (k) { if (isNum(b.r[k]) && Math.abs(b.r[k] - (b.r[k] < vmin ? vmin : vmax)) <= dspan * 1.5) x[k] = b.r[k]; });
      return x;
    });
    var sc = scale(vals.concat(extra), bandsForScale, def.digits === 0 ? 1 : 0);
    var width = Math.round(Math.max(280, Math.min(760, holder.clientWidth || (holder.parentNode && holder.parentNode.clientWidth) || 360)));
    var H = 176, ml = 40, mr = 18, mt = 26, mb = 26, iw = width - ml - mr, ih = H - mt - mb;
    function X(d) { return ml + (isoDays(d) - t0) / (t1 - t0) * iw; }
    function Y(v) { var c = Math.max(sc.min, Math.min(sc.max, v)); return mt + (1 - (c - sc.min) / (sc.max - sc.min || 1)) * ih; }

    var box = h("div", "t-chart");
    var svg = s("svg", { viewBox: "0 0 " + width + " " + H, width: "100%", role: "img", "aria-labelledby": id + "-t " + id + "-d", direction: "ltr" });
    var title = o.title || nameOf(def, lang, def.pair === "R/L");
    svg.appendChild(s("title", { id: id + "-t" }, title));
    var lastPt = lines[0].pts[lines[0].pts.length - 1];
    var desc = countText(lines[0].pts.length, lang) + " " + T.from + " " + fmtDate(lines[0].pts[0].date, lang, true) + " " + T.to + " " + fmtDate(lastPt.date, lang, true) +
      ". " + T.lastIs + ": " + fmtNum(lastPt.raw, def, lang) + " " + unitOf(def, lang) + (staticBand ? ". " + rangeText(staticBand, def, lang) : "") + ".";
    svg.appendChild(s("desc", { id: id + "-d" }, desc));

    /* grid + y labels */
    sc.ticks.forEach(function (t) {
      var y = Y(t);
      svg.appendChild(s("line", { "class": "grid", x1: ml, x2: width - mr, y1: y, y2: y }));
      svg.appendChild(s("text", { "class": "label", x: ml - 6, y: y + 4, "text-anchor": "end" }, fmtNum(t, { digits: def.digits != null ? Math.max(def.digits, String(t).split(".")[1] ? String(t).split(".")[1].length : 0) : 1 }, lang)));
    });
    /* axis caption: unit (+ lower is better) */
    var cap = [unitOf(def, lang)]; if (def.lowerBetter) cap.push(T.lower);
    svg.appendChild(s("text", { "class": "label axis-t", x: def.lowerBetter ? ml : ml - 6, y: 10, "text-anchor": def.lowerBetter ? "start" : "end" }, cap.filter(Boolean).join(" · ")));
    /* normal band(s) */
    function bandShape(loK, hiK) {
      var usable = bandPts.filter(function (b) { return isNum(b.r[loK]) && isNum(b.r[hiK]); });
      if (!usable.length) return;
      if (staticBand || usable.length === 1) {
        var r = staticBand || usable[0].r, yTop = Y(r[hiK]), yBot = Y(r[loK]);
        if (yBot - yTop < 0.5) { svg.appendChild(s("line", { "class": "band-line", x1: ml, x2: width - mr, y1: yTop, y2: yTop })); return; }
        svg.appendChild(s("rect", { "class": "band", x: ml, y: yTop, width: iw, height: yBot - yTop }));
        svg.appendChild(s("line", { "class": "band-line", x1: ml, x2: width - mr, y1: yTop, y2: yTop }));
        svg.appendChild(s("line", { "class": "band-line", x1: ml, x2: width - mr, y1: yBot, y2: yBot }));
        return;
      }
      var up = usable.map(function (b) { return X(b.date) + "," + Y(b.r[hiK]); });
      var dn = usable.slice().reverse().map(function (b) { return X(b.date) + "," + Y(b.r[loK]); });
      svg.appendChild(s("polygon", { "class": "band", points: up.concat(dn).join(" ") }));
      svg.appendChild(s("polyline", { "class": "band-line", points: up.join(" ") }));
      svg.appendChild(s("polyline", { "class": "band-line", points: usable.map(function (b) { return X(b.date) + "," + Y(b.r[loK]); }).join(" ") }));
    }
    bandShape("lo", "hi");
    if (def.pair === "sys/dia") bandShape("diaLo", "diaHi");
    /* x labels: first, last and up to two in between when there is room */
    var spanDays = isoDays(lastDate) - isoDays(lines[0].pts[0].date), withYear = spanDays > 330;
    var xd = []; all.forEach(function (p) { if (xd.indexOf(p.date) === -1) xd.push(p.date); }); xd.sort();
    var picks = [xd[0]];
    var room = Math.floor(iw / 92);
    if (room >= 3 && xd.length > 2) {
      var k = Math.min(room - 2, 2, xd.length - 2);
      for (var i = 1; i <= k; i++) picks.push(xd[Math.round(i * (xd.length - 1) / (k + 1))]);
    }
    if (xd.length > 1) picks.push(xd[xd.length - 1]);
    picks.forEach(function (d, i) {
      var anchor = i === 0 ? "start" : i === picks.length - 1 ? "end" : "middle";
      svg.appendChild(s("text", { "class": "label", x: X(d), y: H - 8, "text-anchor": anchor }, withYear ? fmtMonth(d, lang) : fmtDate(d, lang)));
    });
    svg.appendChild(s("line", { "class": "axis", x1: ml, x2: width - mr, y1: mt + ih, y2: mt + ih }));
    /* area + lines */
    if (lines.length === 1 && lines[0].pts.length > 1) {
      var ap = lines[0].pts.map(function (p) { return X(p.date) + "," + Y(p.value); });
      svg.appendChild(s("polygon", { "class": "area", points: X(lines[0].pts[0].date) + "," + (mt + ih) + " " + ap.join(" ") + " " + X(lastPt.date) + "," + (mt + ih) }));
    }
    lines.forEach(function (l) {
      if (l.pts.length > 1) svg.appendChild(s("polyline", { "class": l.cls, points: l.pts.map(function (p) { return X(p.date) + "," + Y(p.value); }).join(" "), "stroke-linejoin": "round", "stroke-linecap": "round" }));
    });
    /* min / max labels on the main line (when they are not the last point) */
    var main = lines[0].pts;
    if (main.length >= 4) {
      var iMax = 0, iMin = 0;
      main.forEach(function (p, i) { if (p.value > main[iMax].value) iMax = i; if (p.value < main[iMin].value) iMin = i; });
      [[iMax, -8, T.max], [iMin, 16, T.min]].forEach(function (m) {
        if (m[0] === main.length - 1 || main[iMax].value === main[iMin].value) return;
        var p = main[m[0]];
        svg.appendChild(s("text", { "class": "label", x: Math.max(ml + 14, Math.min(width - mr - 14, X(p.date))), y: Math.max(10, Math.min(H - mb - 2, Y(p.value) + m[1])), "text-anchor": "middle" }, fmtNum(p.value, def, lang)));
      });
    }
    /* tooltip + points */
    var tip = h("div", "tip"); tip.hidden = true; tip.setAttribute("role", "status");
    function show(pt, el, l) {
      var lv = bandLevel(pt.raw, def, rangeAt(o, pt.date));
      tip.textContent = fmtDate(pt.date, lang, true) + (l.label ? " · " + l.label : "") + ": " + fmtNum(def.pair === "sys/dia" ? pt.raw : pt.value, def, lang) + " " + unitOf(def, lang) + (lv && lv !== "ok" ? " · " + T[lv] : "");
      tip.hidden = false;
      var cx = +el.getAttribute("cx"), cy = +el.getAttribute("cy");
      tip.style.left = (cx / width * 100) + "%"; tip.style.top = (cy / H * 100) + "%";
      tip.style.transform = "translate(" + (cx > width * 0.75 ? "-100%" : cx < width * 0.25 ? "0" : "-50%") + ", -135%)";
      el.classList.add("is-hot");
    }
    function hide(el) { tip.hidden = true; el.classList.remove("is-hot"); }
    lines.forEach(function (l) {
      l.pts.forEach(function (p, i) {
        var lv = bandLevel(def.pair === "sys/dia" ? p.raw : p.value, def, rangeAt(o, p.date));
        var isLast = i === l.pts.length - 1;
        var c = s("circle", { "class": "point " + l.cls + (lv === "high" || lv === "low" ? " is-out" : lv === "watch" ? " is-watch" : ""), cx: X(p.date), cy: Y(p.value), r: isLast ? 4.5 : 3.5, tabindex: "0", role: "img" });
        c.setAttribute("aria-label", fmtDate(p.date, lang, true) + (l.label ? " " + l.label : "") + ": " + fmtNum(def.pair === "sys/dia" ? p.raw : p.value, def, lang) + " " + unitOf(def, lang) + (lv && lv !== "ok" ? " (" + T[lv] + ")" : ""));
        c.addEventListener("mouseenter", function () { show(p, c, l); });
        c.addEventListener("focus", function () { show(p, c, l); });
        c.addEventListener("mouseleave", function () { hide(c); });
        c.addEventListener("blur", function () { hide(c); });
        svg.appendChild(c);
      });
    });
    /* latest value label */
    lines.forEach(function (l, li) {
      var p = l.pts[l.pts.length - 1], x = X(p.date), y = Y(p.value);
      var above = li === 0 ? (y - mt > 16) : !(y - mt > 16) && false;
      if (def.pair === "sys/dia" && li === 1) above = false;
      var ty = above ? y - 9 : y + 17;
      svg.appendChild(s("text", { "class": "label strong", x: Math.min(x, width - mr), y: Math.min(H - mb - 2, Math.max(12, ty)), "text-anchor": "end" }, fmtNum(p.value, def, lang)));
    });
    box.appendChild(svg);
    box.appendChild(tip);
    /* legend */
    var lg = h("div", "t-chart-legend");
    if (lines.length > 1) lines.forEach(function (l) { var it = h("span"); var i = h("i", l.lg || null); it.appendChild(i); it.appendChild(document.createTextNode(l.label)); lg.appendChild(it); });
    if (bandPts.length) {
      var bi = h("span"), b = h("i", "band"); bi.appendChild(b);
      var rt = staticBand ? rangeText(staticBand, def, lang) : T.band;
      if (staticBand && staticBand.kind === "bmi") rt += lang === "en" ? " (healthy weight for height)" : " (الوزن المناسب للطول)";
      if (!staticBand && def.normal === "ga") rt = lang === "en" ? "Expected for weeks of pregnancy (from 24 weeks)" : "المتوقع لأسابيع الحمل (من ٢٤ أسبوع)";
      bi.appendChild(document.createTextNode(rt)); lg.appendChild(bi);
    }
    if (lg.firstChild) box.appendChild(lg);
    var slc = srcLine(staticBand || (bandPts.length ? bandPts[bandPts.length - 1].r : null), lang); if (slc) box.appendChild(slc);
    /* screen-reader table */
    var srw = h("div", "t-sr"), tb = h("table"), cp = h("caption", null, title + " — " + desc); tb.appendChild(cp);
    var trh = h("tr"); trh.appendChild(h("th", null, T.date)); lines.forEach(function (l) { trh.appendChild(h("th", null, l.label || T.value)); });
    var th = h("thead"); th.appendChild(trh); tb.appendChild(th);
    var tbody = h("tbody");
    xd.forEach(function (d) {
      var tr = h("tr"); tr.appendChild(h("td", null, fmtDate(d, lang, true)));
      lines.forEach(function (l) { var p = l.pts.filter(function (x) { return x.date === d; })[0]; tr.appendChild(h("td", null, p ? fmtNum(p.value, def, lang) : "—")); });
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody); srw.appendChild(tb); box.appendChild(srw);
    holder.appendChild(box);
    holder._tvc = { o: o, lists: lists, w: width };
    if (live.indexOf(holder) === -1) live.push(holder);
    return box;
  }
  var rsT = null;
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("resize", function () {
      clearTimeout(rsT);
      rsT = setTimeout(function () {
        live = live.filter(function (hd) { return hd.isConnected; });
        live.forEach(function (hd) {
          var cw = hd.clientWidth; if (!cw || !hd._tvc || Math.abs(Math.min(760, Math.max(280, cw)) - hd._tvc.w) < 24) return;
          buildChart(hd, hd._tvc.o, hd._tvc.lists);
        });
      }, 160);
    });
  }

  function sparkline(el, o) {
    if (!hasDoc) return null;
    o = o || {};
    var series = clean(o.series), Wd = 112, Hd = 30, vals = series.map(function (p) { return first(p.value); });
    var r = o.range || null, sc = scale(vals, r ? [r] : []);
    var wrap = h("span", "t-spark"), svg = s("svg", { viewBox: "0 0 " + Wd + " " + Hd, "aria-hidden": "true", preserveAspectRatio: "none" });
    function Y(v) { return Hd - 3 - (v - sc.min) / (sc.max - sc.min || 1) * (Hd - 6); }
    function Xi(i) { return series.length > 1 ? 3 + i * (Wd - 6) / (series.length - 1) : Wd / 2; }
    if (r && isNum(r.lo) && isNum(r.hi)) svg.appendChild(s("rect", { "class": "band", x: 0, y: Y(r.hi), width: Wd, height: Math.max(1, Y(r.lo) - Y(r.hi)) }));
    if (series.length > 1) svg.appendChild(s("polyline", { "class": "line", points: series.map(function (p, i) { return Xi(i) + "," + Y(first(p.value)); }).join(" "), "vector-effect": "non-scaling-stroke" }));
    if (series.length) svg.appendChild(s("circle", { "class": "last", cx: Xi(series.length - 1), cy: Y(vals[vals.length - 1]), r: 2.6 }));
    wrap.appendChild(svg);
    if (el) { clear(el); el.appendChild(wrap); }
    return wrap;
  }

  function compactChart(o, lists) {
    var lang = o.lang, def = o.def || {}, wrap = h("div");
    var row = h("div", "tvc-compact");
    var L0 = lists[0], sr = L0.series, last = sr[sr.length - 1], prev = sr[sr.length - 2];
    lists.forEach(function (L) {
      var lp = L.series[L.series.length - 1], lr = rangeAt(o, lp.date);
      sparkline(row.appendChild(h("span")), { series: L.series, range: lr, lang: lang });
      var lv = bandLevel(lp.value, def, lr);
      var lb = h("span", "tvc-last" + (lv === "high" || lv === "low" ? " is-out" : lv === "watch" ? " is-watch" : ""), (L.label ? L.label + " " : "") + fmtNum(lp.value, def, lang) + " " + unitOf(def, lang));
      row.appendChild(lb);
    });
    var d = delta(prev.value, last.value, def, rangeAt(o, last.date));
    if (lists.length === 1) row.appendChild(h("span", "tvc-chg " + cls(d), (d.dir === "up" ? "↑ " : d.dir === "down" ? "↓ " : "→ ") + word(d, lang)));
    var btn = h("button", "t-btn sm ghost tvc-expand", w(lang).expand);
    btn.type = "button"; btn.setAttribute("aria-expanded", "false");
    var full = h("div", "tvc-full"); full.hidden = true; full.id = "tvc-full-" + (++uid);
    btn.setAttribute("aria-controls", full.id);
    btn.addEventListener("click", function () {
      var open = full.hidden;
      full.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.textContent = open ? w(lang).collapse : w(lang).expand;
      if (open && !full.firstChild) buildChart(full, o, lists);
    });
    row.appendChild(btn);
    wrap.appendChild(row); wrap.appendChild(full);
    return wrap;
  }

  function render(el, o) {
    if (!el || !hasDoc) return null;
    ensureStyle();
    o = o || {};
    o.lang = o.lang || "ar";
    var def = o.def || (data() && data().vitalDefs ? data().vitalDefs[o.key] : null) || {};
    o.def = def;
    var lists = [{ series: clean(o.series), label: o.labels ? (o.lang === "en" ? o.labels[0].en : o.labels[0].ar) : "" }];
    if (o.series2) lists.push({ series: clean(o.series2), label: o.labels ? (o.lang === "en" ? o.labels[1].en : o.labels[1].ar) : "" });
    lists = lists.filter(function (L, i) { return i === 0 || L.series.length; });
    if (!lists[0].series.length && lists[1]) lists = [lists[1]];
    var n = Math.max.apply(null, lists.map(function (L) { return L.series.length; }));
    var m = mode(n), categorical = def.input === "select" && (typeof def.normal === "string" || (def.options && !def.options.every(function (x) { return typeof x.v === "number"; })));
    if (categorical && m !== "empty") m = "tiles";
    clear(el);
    var box = h("div", "tvc");
    box.setAttribute("data-mode", m);
    if (m === "empty") { box.appendChild(emptyLine(o.title || nameOf(def, o.lang, def.pair === "R/L"), o)); el.appendChild(box); return box; }
    var hdo = { lang: o.lang, def: def, title: o.title || nameOf(def, o.lang, def.pair === "R/L" && lists.length > 1) };
    box.appendChild(head(hdo, n));
    if (m === "tiles") box.appendChild(tiles(o, lists));
    else if (m === "compare") box.appendChild(compare(o, lists));
    else if (o.compact) box.appendChild(compactChart(o, lists));
    else { var holder = h("div"); box.appendChild(holder); el.appendChild(box); buildChart(holder, o, lists); return box; }
    el.appendChild(box);
    return box;
  }

  function panel(el, o) {
    if (!el || !hasDoc) return null;
    ensureStyle();
    o = o || {};
    var D = data(), lang = o.lang || "ar", p = pat(o.patient);
    clear(el);
    var grid = h("div", "tvc-panel" + (o.compact ? " compact" : ""));
    el.appendChild(grid);
    if (!D || !p) { grid.appendChild(emptyLine("", { lang: lang, recordHref: o.recordHref })); return el; }
    var done = {}, empties = [], blocks = [];
    var child = (ageMonths(p, D.today) || 999) < 216;
    (o.keys || []).forEach(function (k) {
      var def = D.vitalDefs[k]; if (!def || def.modifierOf || done[k]) return;
      done[k] = true;
      var ro = { key: k, def: def, lang: lang, compact: o.compact, recordHref: o.recordHref, series: D.vitalSeries(p, k) };
      if (def.pair === "R/L" && def.other) {
        done[def.other] = true;
        var right = /R$/.test(k) ? k : def.other, leftK = right === k ? def.other : k;
        ro.key = right; ro.def = D.vitalDefs[right];
        ro.series = D.vitalSeries(p, right); ro.series2 = D.vitalSeries(p, leftK);
        ro.labels = [{ ar: W.ar.right, en: W.en.right }, { ar: W.ar.left, en: W.en.left }];
      }
      if ((def.byAge && child) || def.normal === "ga") ro.bandAt = function (date) { return rangeFor(p, ro.key, date); };
      else ro.range = rangeFor(p, ro.key, D.today);
      var n = ro.series.length + (ro.series2 ? ro.series2.length : 0);
      if (!n) { empties.push(nameOf(ro.def, lang, !!ro.series2)); return; }
      blocks.push(ro);
    });
    blocks.forEach(function (ro) {
      var b = h("div", "tvc-block");
      var n = Math.max(ro.series.length, ro.series2 ? ro.series2.length : 0);
      if (n >= 3 && !o.compact && blocks.length > 1) b.classList.add("is-chart");
      grid.appendChild(b); render(b, ro);
    });
    if (empties.length) {
      var e = h("div", "tvc-wide");
      e.appendChild(emptyLine(empties.join(lang === "en" ? ", " : "، "), { lang: lang, recordHref: o.recordHref }));
      grid.appendChild(e);
    }
    return el;
  }

  var API = { mode: mode, delta: delta, scale: scale, bandLevel: bandLevel, rangeOf: rangeOf, rangeFor: rangeFor,
              fmtNum: fmtNum, fmtDate: fmtDate, render: render, panel: panel, sparkline: sparkline };
  root.TamargiVitalsChart = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
