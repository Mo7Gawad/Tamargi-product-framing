/* =====================================================================
   Tamargi prototype — dob-input.js  (window.TamargiDob)
   The one date-of-birth field: typing helper + date picker + exact age.

   Pure helpers (no DOM, covered by tests/dob-input.test.js):
     western(s)              Arabic / Persian digits -> 0-9
     mask(raw, deleting)     what was typed -> "dd/mm/yyyy" so far ("12" -> "12/", "4" -> "04/", "1989-11-05" -> "05/11/1989")
     parse(text, today)      -> { iso, code }  code: ok | empty | incomplete | invalid | future | old
     fromIso(iso)            "1989-11-05" -> "05/11/1989"
     ageParts(iso, on)       -> { years, months, days, totalMonths, totalDays } | null
     ageLabel(iso, on)       -> { ar, en }   "٣٤ سنة و٥ شهور" / "34 y 5 m"; under a year months, under a month days
     message(code)           -> { ar, en }   what to tell the desk for a code

   DOM:
     attach(input, { today, lang, onChange }) wraps the text input with a calendar button. Typing
     and picking stay in step: the picker writes the text (and fires "input"), the text sets the picker.
     today: "YYYY-MM-DD" or a function returning it (the demo date). lang(): "ar" | "en".
   ===================================================================== */
(function (root) {
  "use strict";

  var MIN_YEAR = 1900, MAX_AGE = 120;

  function western(s) {
    return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }
  function arNum(n) { return String(n).replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; }); }
  function pad2(n) { n = String(n); return n.length < 2 ? "0" + n : n; }
  function validDate(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    return y >= MIN_YEAR && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  /* typed text -> the masked "dd/mm/yyyy" so far. A slash is added after the day and after the month;
     a single digit that cannot start a day (4-9) or a month (2-9) gets its leading zero. */
  function mask(raw, deleting) {
    var s = western(raw).replace(/[\-.\s،,\\]/g, "/").replace(/[^\d\/]/g, "");
    var iso = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (iso) return pad2(iso[3]) + "/" + pad2(iso[2]) + "/" + iso[1];
    var buf = ["", "", ""], f = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === "/") { if (f < 2 && buf[f].length) { buf[f] = pad2(buf[f]); f++; } continue; }
      if (f === 2) { if (buf[2].length < 4) buf[2] += ch; continue; }
      buf[f] += ch;
      if (buf[f].length === 1 && ((f === 0 && ch > "3") || (f === 1 && ch > "1"))) buf[f] = "0" + ch;
      if (buf[f].length === 2) f++;
    }
    var out = buf[0] + (f >= 1 ? "/" + buf[1] : "") + (f >= 2 ? "/" + buf[2] : "");
    if (deleting) out = out.replace(/\/$/, "");
    return out;
  }

  function parse(text, today) {
    var t = western(text).trim();
    if (!t) return { iso: null, code: "empty" };
    var m = /^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})$/.exec(t) || /^(\d{2})(\d{2})(\d{4})$/.exec(t), y, mo, d;
    if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else return { iso: null, code: /^[\d\/\-.\s]*$/.test(t) && t.replace(/\D/g, "").length < 8 ? "incomplete" : "invalid" };
    if (!validDate(y, mo, d)) return { iso: null, code: "invalid" };
    var iso = y + "-" + pad2(mo) + "-" + pad2(d);
    if (today && iso > today) return { iso: null, code: "future" };
    if (today && +today.slice(0, 4) - y > MAX_AGE) return { iso: null, code: "old" };
    return { iso: iso, code: "ok" };
  }

  function fromIso(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? m[3] + "/" + m[2] + "/" + m[1] : "";
  }

  function ageParts(iso, on) {
    var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(on || "");
    if (!a || !b || iso > on) return null;
    /* whole months, then the days since the last monthly birthday (31 Jan + 1 month = end of February) */
    var tm = (+b[1] - +a[1]) * 12 + (+b[2] - +a[2]);
    function anchor(k) {
      var y0 = +a[1] + Math.floor((+a[2] - 1 + k) / 12), m0 = (+a[2] - 1 + k) % 12;
      return Date.UTC(y0, m0, Math.min(+a[3], new Date(Date.UTC(y0, m0 + 1, 0)).getUTCDate()));
    }
    var end = Date.UTC(+b[1], +b[2] - 1, +b[3]);
    if (anchor(tm) > end) tm--;
    var d = Math.round((end - anchor(tm)) / 864e5);
    var totalDays = Math.round((end - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 864e5);
    return { years: Math.floor(tm / 12), months: tm % 12, days: d, totalMonths: tm, totalDays: totalDays };
  }
  /* Egyptian Arabic counting: سنة / سنتين / ٣ سنين / ١١ سنة */
  function arCount(n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : arNum(n) + " " + (n >= 3 && n <= 10 ? few : many); }
  function yAr(n) { return arCount(n, "سنة", "سنتين", "سنين", "سنة"); }
  function mAr(n) { return arCount(n, "شهر", "شهرين", "شهور", "شهر"); }
  function dAr(n) { return arCount(n, "يوم", "يومين", "أيام", "يوم"); }
  function ageLabel(iso, on) {
    var g = ageParts(iso, on); if (!g) return null;
    if (g.totalMonths < 1) {
      if (g.totalDays === 0) return { ar: "اتولد النهارده", en: "born today" };
      return { ar: dAr(g.totalDays), en: g.totalDays + (g.totalDays === 1 ? " day" : " days") };
    }
    if (g.years === 0) return { ar: mAr(g.months), en: g.months + (g.months === 1 ? " month" : " months") };
    return { ar: yAr(g.years) + (g.months ? " و" + mAr(g.months) : ""), en: g.years + " y" + (g.months ? " " + g.months + " m" : "") };
  }

  var MSG = {
    empty: { ar: "اكتب يوم/شهر/سنة أو اختار من النتيجة.", en: "Type day/month/year or pick from the calendar." },
    incomplete: { ar: "كمّل التاريخ: يوم/شهر/سنة (السنة ٤ أرقام).", en: "Finish the date: day/month/year (4-digit year)." },
    invalid: { ar: "التاريخ ده مش موجود. راجع اليوم والشهر.", en: "That date does not exist. Check the day and month." },
    future: { ar: "التاريخ ده لسه مجاش.", en: "That date is in the future." },
    old: { ar: "أكبر من ١٢٠ سنة؟ راجع السنة.", en: "Older than 120? Check the year." },
    ok: { ar: "", en: "" }
  };
  function message(code) { return MSG[code] || MSG.invalid; }

  /* ---------- DOM widget ---------- */
  var CSS = ".tdob{display:flex;gap:var(--s-2,8px);align-items:stretch;min-width:0;position:relative}" +
    ".tdob>.t-input{flex:1 1 auto;min-width:0}.tdob>.tdob-btn{flex:0 0 auto}" +
    ".tdob-native{position:absolute;inset-inline-end:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;border:0;padding:0;margin:0}";
  function injectCss(doc) {
    if (doc.getElementById("tdob-css")) return;
    var s = doc.createElement("style"); s.id = "tdob-css"; s.textContent = CSS; (doc.head || doc.documentElement).appendChild(s);
  }
  function icon(doc, name) {
    var NS = "http://www.w3.org/2000/svg", s = doc.createElementNS(NS, "svg"), u = doc.createElementNS(NS, "use");
    s.setAttribute("class", "t-icon"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.appendChild(u); return s;
  }

  function attach(input, opts) {
    if (!input || input.__tdob) return input && input.__tdob;
    opts = opts || {};
    var doc = input.ownerDocument;
    var today = function () { return typeof opts.today === "function" ? opts.today() : opts.today || null; };
    injectCss(doc);
    var wrap = doc.createElement("span"); wrap.className = "tdob";
    input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
    input.setAttribute("inputmode", "numeric"); input.setAttribute("maxlength", "10"); input.setAttribute("autocomplete", "off");
    if (!input.getAttribute("placeholder")) { input.setAttribute("placeholder", "يوم/شهر/سنة"); input.setAttribute("data-en-placeholder", "dd/mm/yyyy"); }
    var btn = doc.createElement("button");
    btn.type = "button"; btn.className = "t-btn icon tdob-btn";
    btn.setAttribute("aria-label", "اختار من النتيجة"); btn.setAttribute("data-en-aria-label", "Pick from the calendar");
    btn.setAttribute("title", "اختار من النتيجة"); btn.setAttribute("data-en-title", "Pick from the calendar");
    if (opts.lang && opts.lang() === "en") { btn.setAttribute("data-ar-aria-label", "اختار من النتيجة"); btn.setAttribute("data-ar-title", "اختار من النتيجة"); btn.setAttribute("aria-label", "Pick from the calendar"); btn.setAttribute("title", "Pick from the calendar"); }
    btn.appendChild(icon(doc, "calendar"));
    var nat = doc.createElement("input");
    nat.type = "date"; nat.className = "tdob-native"; nat.tabIndex = -1; nat.setAttribute("aria-hidden", "true"); nat.min = MIN_YEAR + "-01-01";
    wrap.appendChild(btn); wrap.appendChild(nat);

    function state() { return parse(input.value, today()); }
    function sync() {
      var r = state();
      nat.value = r.iso || "";
      if (today()) nat.max = today();
      input.setAttribute("aria-invalid", String(r.code === "invalid" || r.code === "future" || r.code === "old"));
      if (typeof opts.onChange === "function") opts.onChange(r);
      return r;
    }
    input.addEventListener("input", function (e) {
      var raw = input.value, deleting = !!(e && e.inputType && e.inputType.indexOf("delete") === 0);
      var caret = input.selectionStart, atEnd = caret == null || caret >= raw.length;
      var v = mask(raw, deleting);
      if (v !== raw) {
        var before = western(raw.slice(0, caret || 0)).replace(/\D/g, "").length;
        input.value = v;
        if (!atEnd && input.setSelectionRange) {
          var pos = 0, seen = 0; while (pos < v.length && seen < before) { if (/\d/.test(v[pos])) seen++; pos++; }
          try { input.setSelectionRange(pos, pos); } catch (er) { /* not focusable */ }
        }
      }
      sync();
    });
    nat.addEventListener("change", function () {
      if (!nat.value) return;
      input.value = fromIso(nat.value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    });
    btn.addEventListener("click", function () {
      var r = state(); nat.value = r.iso || ""; if (today()) nat.max = today();
      try { if (nat.showPicker) { nat.showPicker(); return; } } catch (er) { /* not allowed here: fall back */ }
      nat.focus(); nat.click();
    });
    var api = {
      wrap: wrap, button: btn, native: nat,
      value: function () { return state().iso; },
      state: state,
      set: function (iso) { input.value = fromIso(iso); return sync(); },
      refresh: sync
    };
    input.__tdob = api;
    return api;
  }

  var API = { MIN_YEAR: MIN_YEAR, MAX_AGE: MAX_AGE, western: western, mask: mask, parse: parse, fromIso: fromIso,
    ageParts: ageParts, ageLabel: ageLabel, message: message, attach: attach };
  root.TamargiDob = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
