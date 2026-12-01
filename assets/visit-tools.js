/* =====================================================================
   Tamargi prototype — visit-tools.js  (window.TamargiVisitTools)
   Pure helpers for the visit note, lab tracking and the doctor's day (no DOM):
     parseDictation(text)          Egyptian Arabic (or English) dictation -> {S, O, A, P, vitals, segments}
     demoDictation(pack, lang)     a sample dictation for the demo when the browser has no speech recognition
     repeatLast(draft, last)       copies complaint, diagnoses, plan and medicines of the last visit (never vitals)
     searchTests / bundlesFor / addTests / orderSummary / makeOrder / nextLetterSeq   lab and imaging orders
     labStore(storage)             session lab orders + status/result patches over the shared demo orders
     REF / flag(key, value, sex)   adult reference ranges (with sources) used on the results entry
     demoRead(testId, catalog)     the demo "read the numbers" values for a photographed paper result
     waPhone / waLink              wa.me links for Egyptian mobile numbers
   ===================================================================== */
(function (root) {
  "use strict";

  /* ---------------- text helpers ---------------- */
  var AR_DIG = "٠١٢٣٤٥٦٧٨٩", FA_DIG = "۰۱۲۳۴۵۶۷۸۹";
  function latinDigits(s) {
    return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(AR_DIG.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String(FA_DIG.indexOf(d)); }).replace(/٫/g, ".");
  }
  function norm(s) {
    return latinDigits(s).toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  }
  function copy(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  /* ---------------- dictation parser ---------------- */
  var CUES = {
    A: /^(التشخيص|تشخيص|الانطباع|غالبا|اغلب الظن|assessment|diagnosis|impression)/,
    S: /^(بيشتكي|بتشتكي|بيشتكى|بتشتكى|الشكوي|شكوي|شكواه|شكواها|بيقول|بتقول|عنده من|عندها من|complain|history|c\/o)/,
    P: /^(يكمل|تكمل|نكمل|الخطه|نكتب|هنكتب|يعمل|تعمل|يرجع|ترجع|المتابعه|متابعه|نوقف|نزود|نقلل|نبدا|يبدا|تبدا|plan|continue|follow|start|stop|review)/,
    O: /^(الضغط|ضغط|النبض|نبض|الحراره|حراره|السكر|الوزن|الاكسجين|الفحص|بالكشف|بالفحص|الصدر|القلب|البطن|الرجلين|exam|on exam|bp|pulse|temp|chest|heart|abdomen)/
  };
  var ANYWHERE = { A: /(التشخيص|diagnosis)/, P: /(يكمل علي|تكمل علي|يرجع بعد|ترجع بعد|يعمل تحليل|تعمل تحليل|follow up|follow-up)/, O: /(الضغط\s*\d|النبض\s*\d|bp\s*\d|pulse\s*\d)/ };

  function vitalsFrom(t) {
    var v = {}, m;
    if ((m = /(?:الضغط|ضغط|bp)\s*:?\s*(\d{2,3})\s*(?:\/|علي|over)\s*(\d{2,3})/.exec(t))) v.bp = [+m[1], +m[2]];
    if ((m = /(?:النبض|نبض|pulse|hr)\s*:?\s*(\d{2,3})/.exec(t))) v.pulse = +m[1];
    if ((m = /(?:الحراره|حراره|temp(?:erature)?)\s*:?\s*(\d{2}(?:\.\d)?)(\s*و\s*نص)?/.exec(t))) v.temp = +m[1] + (m[2] ? 0.5 : 0);
    if ((m = /(?:السكر|سكر|glucose|sugar)(?!\s*(?:تراكمي|التراكمي))\s*:?\s*(?:العشوائي|الفاطر|الصايم|random|fasting)?\s*(\d{2,3})/.exec(t))) v.glucose = +m[1];
    if ((m = /(?:الوزن|وزن|weight)\s*:?\s*(\d{2,3}(?:\.\d)?)/.exec(t))) v.weight = +m[1];
    if ((m = /(?:الاكسجين|اكسجين|spo2|o2)\s*:?\s*(\d{2,3})/.exec(t))) v.spo2 = +m[1];
    return v;
  }
  function classify(clauseNorm) {
    var c = clauseNorm.replace(/^و\s*/, "").replace(/^and\s+/, "");
    var order = ["A", "S", "P", "O"];
    for (var i = 0; i < order.length; i++) if (CUES[order[i]].test(c)) return order[i];
    if (ANYWHERE.A.test(c)) return "A";
    if (ANYWHERE.P.test(c)) return "P";
    if (ANYWHERE.O.test(c)) return "O";
    return null;
  }
  function parseDictation(text) {
    var out = { S: "", O: "", A: "", P: "", vitals: {}, segments: [] };
    var src = String(text || "").replace(/\s+/g, " ").trim();
    if (!src) return out;
    var clauses = src.split(/[.\n؛;!؟?]+|،\s*(?=و?(?:التشخيص|الضغط|النبض|يكمل|تكمل|يرجع|ترجع|الفحص|يعمل|تعمل)|and )/).map(function (x) { return x.trim(); }).filter(Boolean);
    var cur = "S";
    clauses.forEach(function (raw) {
      var n = norm(raw), f = classify(n) || cur;
      var txt = raw.replace(/^و\s*/, "");
      if (f === "A") txt = txt.replace(/^(التشخيص|تشخيص|diagnosis|assessment|impression)\s*[:：]?\s*/i, "");
      var vt = vitalsFrom(n); for (var k in vt) out.vitals[k] = vt[k];
      out[f] = out[f] ? out[f] + (/[؀-ۿ]/.test(txt) ? "، " : "; ") + txt : txt;
      out.segments.push({ field: f, text: txt });
      cur = f;
    });
    ["S", "O", "A", "P"].forEach(function (k) { if (out[k] && !/[.!?؟]$/.test(out[k])) out[k] += "."; });
    return out;
  }

  /* sample dictations (Egyptian Arabic as a doctor speaks it), by specialty pack */
  var DEMO = {
    cardio: ["بيشتكي من نهجان مع طلوع السلم من أسبوعين وتورم في الرجلين بالليل، والنوم على مخدتين",
      "الضغط ١٣٢ على ٧٨ والنبض ٧٤ منتظم",
      "الصدر فيه خراخر خفيفة في القاعدتين، وتورم في الرجلين درجة اتنين",
      "التشخيص هبوط في القلب مع رجفان أذيني مستقر على مسيل الدم",
      "يكمل على نفس العلاج، ويعمل سكر تراكمي ووظائف كلى، ويرجع بعد أسبوعين"],
    im: ["بيشتكي من صداع من تلات أيام وزور ملتهب وسخونية خفيفة من امبارح",
      "الحرارة ٣٨ و نص والضغط ١٢٠ على ٨٠",
      "الزور أحمر من غير صديد والصدر سليم",
      "التشخيص التهاب حلق فيروسي غالبًا",
      "يكمل على خافض حرارة وسوائل كتير، ويرجع لو السخونية فضلت أكتر من تلات أيام"],
    gyn: ["بتشتكي من صداع خفيف وتورم في الرجلين من يومين، والجنين بيتحرك كويس",
      "الضغط ١٤٦ على ٩٤ والنبض ٩٢",
      "ارتفاع الرحم مناسب لعمر الحمل ونبض الجنين ١٤٢",
      "التشخيص ارتفاع ضغط مع الحمل، محتاج نستبعد تسمم الحمل",
      "تعمل تحليل بول كامل وصورة دم النهارده، وترجع بعد أسبوع أو قبل كده لو الصداع زاد"],
    peds: ["الأم بتقول عنده سخونية ورشح من يومين والأكل قليل ومفيش إسهال",
      "الحرارة ٣٨ والنبض ١٢٠",
      "الأذن والزور سليمين والصدر نضيف",
      "التشخيص دور برد فيروسي",
      "يكمل على خافض حرارة بالجرعة حسب الوزن وسوائل، ويرجع لو السخونية فضلت أكتر من تلات أيام"]
  };
  var DEMO_EN = {
    cardio: ["Complains of breathlessness on stairs for two weeks and ankle swelling at night", "BP 132 over 78, pulse 74 regular", "Chest has fine basal crackles, ankle oedema grade 2", "Diagnosis heart failure with stable atrial fibrillation on anticoagulation", "Continue the same treatment, HbA1c and kidney function, follow up in two weeks"],
    im: ["Complains of headache for three days, sore throat and mild fever since yesterday", "Temp 38.5, BP 120 over 80", "Throat red without exudate, chest clear", "Diagnosis probably viral pharyngitis", "Continue antipyretic and plenty of fluids, review if fever lasts more than three days"]
  };
  function demoDictation(pack, lang) {
    var set = lang === "en" ? (DEMO_EN[pack] || DEMO_EN.im) : (DEMO[pack] || DEMO.im);
    return set.join(lang === "en" ? ". " : ". ") + ".";
  }

  /* ---------------- repeat last visit ----------------
     draft: {S, O, A, P, dx: [codes], rx: [{k|line}]}; last: {date, complaint, dxText, dx: [codes], plan, rx: [...]} */
  function rxKey(x) { return x.k || (x.line && (x.line.id || x.line.drug)) || ""; }
  function repeatLast(draft, last) {
    var snap = copy(draft), next = copy(draft) || {}, changed = [];
    if (!last) return { draft: next, snapshot: snap, changed: changed };
    if (last.complaint) { next.S = last.complaint; changed.push("S"); }
    if (last.dxText && !String(next.A || "").trim()) { next.A = last.dxText; changed.push("A"); }
    next.dx = (next.dx || []).slice();
    (last.dx || []).forEach(function (c) { if (next.dx.indexOf(c) === -1) { next.dx.push(c); if (changed.indexOf("dx") === -1) changed.push("dx"); } });
    if (last.plan) { next.P = last.plan; changed.push("P"); }
    next.rx = (next.rx || []).slice();
    var have = next.rx.map(rxKey);
    (last.rx || []).forEach(function (x) { var k = rxKey(x); if (k && have.indexOf(k) === -1) { next.rx.push(copy(x)); have.push(k); if (changed.indexOf("rx") === -1) changed.push("rx"); } });
    next.repeatedFrom = last.date || null;
    return { draft: next, snapshot: snap, changed: changed };
  }
  /* ICD-10 codes written in a visit's free text, e.g. "CKD stage 3b (N18.32)" */
  function codesIn(text) { var out = [], re = /\(([A-Z]\d{2}(?:\.\d{1,2})?)\)/g, m; while ((m = re.exec(text || ""))) out.push(m[1]); return out; }

  /* ---------------- lab and imaging orders ---------------- */
  function searchTests(catalog, q, limit) {
    var n = norm(q || "").trim(); if (!n) return [];
    return catalog.filter(function (t) { return norm(t.id + " " + t.ar + " " + t.en).indexOf(n) > -1; }).slice(0, limit || 8);
  }
  function bundlesFor(bundles, sps) { sps = sps || []; return bundles.filter(function (b) { return (b.sp || []).some(function (s) { return sps.indexOf(s) > -1; }); }); }
  function addTests(list, ids) {
    var out = (list || []).slice(), added = 0;
    (ids || []).forEach(function (id) { if (out.indexOf(id) === -1) { out.push(id); added++; } });
    return { list: out, added: added };
  }
  function orderSummary(ids, catalog) {
    var by = {}; catalog.forEach(function (t) { by[t.id] = t; });
    var s = { lab: [], imaging: [], fasting: 0, tat: 0, unknown: [] };
    (ids || []).forEach(function (id) {
      var t = by[id]; if (!t) { s.unknown.push(id); return; }
      s[t.kind === "imaging" ? "imaging" : "lab"].push(id);
      s.fasting = Math.max(s.fasting, t.fasting || 0); s.tat = Math.max(s.tat, t.tatHours || 0);
    });
    return s;
  }
  function nextLetterSeq(orders, branch) {
    var max = 0;
    (orders || []).forEach(function (o) { if (o.branch !== branch || !o.letterNo) return; var m = /(\d+)$/.exec(o.letterNo); if (m) max = Math.max(max, +m[1]); });
    return max + 1;
  }
  function makeOrder(o) {
    return { id: o.id, org: o.org, branch: o.branch, patient: o.patient, doctor: o.doctor, appointment: o.appointment || null, date: o.date,
      lab: { kind: o.labKind === "external" ? "external" : "in-house", name: o.labName || null },
      tests: (o.tests || []).map(function (t) { return { test: t, status: "ordered", result: null, readyAt: null }; }),
      note: o.note ? { ar: o.note, en: o.note } : null, letterNo: o.letterNo || null, urgent: !!o.urgent, fasting: o.fasting || 0, onRx: !!o.onRx, session: true,
      at: typeof o.at === "number" && o.at >= 0 && o.at < 24 ? o.at : null };   /* hour on the demo clock, so a fresh order is never overdue */
  }

  /* ---------------- session store: new orders + patches over the demo orders ---------------- */
  var K_ORDERS = "tamargi.labOrders", K_PATCH = "tamargi.labPatch";
  function labStore(storage) {
    function get(key, dflt) { try { var v = JSON.parse(storage.getItem(key) || "null"); return v == null ? dflt : v; } catch (e) { return dflt; } }
    function put(key, v) { try { storage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
    var api = {
      orders: function () { var a = get(K_ORDERS, []); return a instanceof Array ? a : []; },
      byAppt: function (apptId) { return api.orders().filter(function (o) { return o.appointment === apptId; })[0] || null; },
      upsert: function (order) {
        var a = api.orders(), i = -1;
        a.forEach(function (o, k) { if (o.id === order.id) i = k; });
        if (i > -1) a[i] = order; else a.push(order);
        put(K_ORDERS, a); return order;
      },
      remove: function (id) { put(K_ORDERS, api.orders().filter(function (o) { return o.id !== id; })); },
      patches: function () { var p = get(K_PATCH, {}); return p && typeof p === "object" ? p : {}; },
      patch: function (orderId, testId, fields) {
        var p = api.patches(); p[orderId] = p[orderId] || {}; var cur = p[orderId][testId] || {};
        for (var k in fields) if (Object.prototype.hasOwnProperty.call(fields, k)) cur[k] = fields[k];
        p[orderId][testId] = cur; put(K_PATCH, p); return cur;
      },
      merged: function (base) {
        var p = api.patches(), all = copy(base || []).concat(api.orders().map(copy));
        all.forEach(function (o) {
          var po = p[o.id]; if (!po) return;
          o.tests.forEach(function (t) { var x = po[t.test]; if (!x) return; for (var k in x) t[k] = x[k]; });
        });
        return all;
      }
    };
    return api;
  }

  /* ---------------- adult reference ranges (typical; each lab prints its own) ---------------- */
  var SRC = {
    ada: { label: "ADA Standards of Care in Diabetes 2025", url: "https://diabetesjournals.org/care/issue/48/Supplement_1" },
    kdigo: { label: "KDIGO 2024 CKD guideline", url: "https://kdigo.org/guidelines/ckd-evaluation-and-management/" },
    mlp: { label: "MedlinePlus (U.S. National Library of Medicine)", url: "https://medlineplus.gov/lab-tests/" }
  };
  var REF = {
    hba1c: { lo: 4, hi: 5.6, unit: "%", src: SRC.ada, noteAr: "سكر: ٦٫٥٪ أو أكتر · الهدف لأغلب مرضى السكر أقل من ٧٪", noteEn: "Diabetes ≥ 6.5% · target for most people with diabetes < 7%" },
    fbs: { lo: 70, hi: 99, unit: "mg/dL", src: SRC.ada, noteAr: "سكر: ١٢٦ أو أكتر", noteEn: "Diabetes ≥ 126" },
    creatinine: { lo: 0.7, hi: 1.3, loF: 0.6, hiF: 1.1, unit: "mg/dL", src: SRC.mlp },
    uacr: { lo: 0, hi: 29, unit: "mg/g", src: SRC.kdigo, noteAr: "٣٠–٣٠٠ زيادة متوسطة · أكتر من ٣٠٠ زيادة شديدة", noteEn: "30–300 moderately increased · > 300 severely increased" },
    tc: { lo: 0, hi: 199, unit: "mg/dL", src: SRC.mlp }, ldl: { lo: 0, hi: 99, unit: "mg/dL", src: SRC.mlp },
    hdl: { lo: 40, hi: 999, loF: 50, unit: "mg/dL", src: SRC.mlp }, tg: { lo: 0, hi: 149, unit: "mg/dL", src: SRC.mlp },
    hb: { lo: 13.8, hi: 17.2, loF: 12.1, hiF: 15.1, unit: "g/dL", src: SRC.mlp }, plt: { lo: 150, hi: 450, unit: "×10³/µL", src: SRC.mlp },
    alt: { lo: 4, hi: 36, unit: "U/L", src: SRC.mlp }, ast: { lo: 8, hi: 33, unit: "U/L", src: SRC.mlp },
    albumin: { lo: 3.4, hi: 5.4, unit: "g/dL", src: SRC.mlp }, ca: { lo: 8.5, hi: 10.2, unit: "mg/dL", src: SRC.mlp }
  };
  var LABEL = {
    hba1c: ["السكر التراكمي", "HbA1c"], fbs: ["السكر الصايم", "Fasting glucose"], creatinine: ["الكرياتينين", "Creatinine"],
    uacr: ["الزلال في البول (ACR)", "Urine ACR"], tc: ["الكوليسترول الكلي", "Total cholesterol"], ldl: ["الكوليسترول الضار LDL", "LDL"],
    hdl: ["الكوليسترول النافع HDL", "HDL"], tg: ["الدهون الثلاثية", "Triglycerides"], hb: ["الهيموجلوبين", "Haemoglobin"],
    plt: ["الصفايح الدموية", "Platelets"], alt: ["إنزيم ALT", "ALT"], ast: ["إنزيم AST", "AST"], albumin: ["الألبومين", "Albumin"], ca: ["الكالسيوم", "Calcium"]
  };
  function labelOf(key, lang) { var l = LABEL[key]; return l ? l[lang === "en" ? 1 : 0] : key; }
  function rangeOf(key, sex) {
    var r = REF[key]; if (!r) return null;
    var f = sex === "F";
    return { lo: f && r.loF != null ? r.loF : r.lo, hi: f && r.hiF != null ? r.hiF : r.hi, unit: r.unit, src: r.src, noteAr: r.noteAr, noteEn: r.noteEn };
  }
  function flag(key, value, sex) {
    var r = rangeOf(key, sex), v = parseFloat(latinDigits(value));
    if (!r || !isFinite(v)) return null;
    return v < r.lo ? "low" : v > r.hi ? "high" : "ok";
  }
  /* demo values the "read the numbers" button pre-fills from a photographed paper result (the doctor confirms them) */
  var DEMO_READ = { hba1c: 7.1, fbs: 132, creatinine: 2.2, uacr: 290, tc: 182, hdl: 41, ldl: 98, tg: 168, hb: 11.0, plt: 228, alt: 28, ast: 31, albumin: 3.6, ca: 8.7 };
  function demoRead(testId, catalog) {
    var t = (catalog || []).filter(function (x) { return x.id === testId; })[0], out = {};
    (t ? t.labKeys : []).forEach(function (k) { if (DEMO_READ[k] != null) out[k] = DEMO_READ[k]; });
    return out;
  }

  /* ---------------- WhatsApp ---------------- */
  function waPhone(phone) {
    var d = latinDigits(phone).replace(/\D/g, "");
    if (/^01\d{9}$/.test(d)) return "2" + d;
    if (/^1\d{9}$/.test(d)) return "20" + d;
    return d;
  }
  function waLink(phone, text) { return "https://wa.me/" + waPhone(phone) + "?text=" + encodeURIComponent(typeof window !== "undefined" && window.TamargiMsa ? window.TamargiMsa.patient(text || "") : text || ""); }

  var API = { latinDigits: latinDigits, norm: norm, parseDictation: parseDictation, vitalsFrom: function (t) { return vitalsFrom(norm(t)); }, demoDictation: demoDictation,
    repeatLast: repeatLast, codesIn: codesIn, searchTests: searchTests, bundlesFor: bundlesFor, addTests: addTests, orderSummary: orderSummary,
    makeOrder: makeOrder, nextLetterSeq: nextLetterSeq, labStore: labStore, REF: REF, SRC: SRC, LABEL: LABEL, labelOf: labelOf, rangeOf: rangeOf, flag: flag, demoRead: demoRead,
    waPhone: waPhone, waLink: waLink, KEYS: { orders: K_ORDERS, patch: K_PATCH } };
  root.TamargiVisitTools = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
