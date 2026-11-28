/* =====================================================================
   Tamargi sign-up + checkout helpers  ->  globalThis.TamargiSignup
   Pure functions (no DOM): digit + mobile normalisation, email, password
   rules, card checks (Luhn, brand from BIN, expiry), plan totals, the
   email-code (OTP) state machine, and the sessionStorage hand-off between
   the sign-up pages and the onboarding wizard.

   Hand-off key "tamargi.signup" (JSON):
     { owner:    { name, role: "owner"|"manager"|"other", mobile, email },
       business: { type: "solo"|"clinic"|"medical_center", name, nameIsMine, specialty, gov, repCode },
       plan:     { doctors, period: "monthly"|"quarterly"|"annual", total },
       payment:  { method, status, ref } }
   Every page works with defaults when the key is empty or storage throws.
   ===================================================================== */
(function (root, factory) {
  var api = factory(root);
  root.TamargiSignup = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var S = {};

  /* ---------- Digits ---------- */
  var AR = "٠١٢٣٤٥٦٧٨٩", FA = "۰۱۲۳۴۵۶۷۸۹";
  S.normDigits = function (s) {
    return String(s == null ? "" : s).replace(/[٠-٩۰-۹]/g, function (c) {
      var i = AR.indexOf(c); return String(i > -1 ? i : FA.indexOf(c));
    });
  };
  S.toArDigits = function (s) { return String(s).replace(/\d/g, function (d) { return AR[+d]; }); };

  /* ---------- Egyptian mobile ---------- */
  /* "+20 101 234 5678", "00201012345678", "201012345678", "٠١٠١٢٣٤٥٦٧٨" -> "01012345678" */
  S.normMobile = function (s) {
    var d = S.normDigits(s).replace(/[\s\-().]/g, "");
    if (d.charAt(0) === "+") d = d.slice(1);
    if (/^0020\d{10}$/.test(d)) d = "0" + d.slice(4);
    else if (/^20\d{10}$/.test(d)) d = "0" + d.slice(2);
    else if (/^1\d{9}$/.test(d)) d = "0" + d;
    return d;
  };
  S.MOBILE_RE = /^01[0125][0-9]{8}$/;
  S.isMobile = function (s) { return S.MOBILE_RE.test(S.normMobile(s)); };
  S.formatMobile = function (s) { var m = S.normMobile(s); return S.MOBILE_RE.test(m) ? m.slice(0, 4) + " " + m.slice(4, 7) + " " + m.slice(7) : m; };
  S.maskMobile = function (s) { var m = S.normMobile(s); return m.length >= 4 ? m.slice(0, 2) + "•••••••" + m.slice(-2) : m; };
  S.walletOf = function (s) {
    var m = S.normMobile(s).slice(0, 3);
    return { "010": "vodafone", "011": "etisalat", "012": "orange", "015": "we" }[m] || "";
  };

  /* ---------- Email ---------- */
  S.EMAIL_RE = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}$/;
  S.isEmail = function (s) {
    s = String(s || "").trim();
    return s.length <= 254 && S.EMAIL_RE.test(s) && s.indexOf("..") === -1;
  };
  var TYPOS = { "gmial.com": "gmail.com", "gamil.com": "gmail.com", "gmal.com": "gmail.com", "gmail.co": "gmail.com", "gmai.com": "gmail.com", "gnail.com": "gmail.com",
    "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmail.co": "hotmail.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "outlok.com": "outlook.com" };
  S.emailSuggest = function (s) {
    s = String(s || "").trim(); var at = s.lastIndexOf("@"); if (at < 1) return "";
    var dom = s.slice(at + 1).toLowerCase(); return TYPOS[dom] ? s.slice(0, at + 1) + TYPOS[dom] : "";
  };
  S.maskEmail = function (s) {
    s = String(s || ""); var at = s.indexOf("@"); if (at < 1) return s;
    return s.charAt(0) + "***" + s.slice(at);
  };

  /* ---------- Name ---------- */
  /* at least 2 words, letters (Arabic or Latin) and spaces, 3–80 characters */
  S.isFullName = function (s) {
    s = String(s || "").trim().replace(/\s+/g, " ");
    if (s.length < 3 || s.length > 80) return false;
    if (!/^[A-Za-z؀-ۿ.'\- ]+$/.test(s) || /[0-9٠-٩]/.test(s)) return false;
    return s.split(" ").filter(function (w) { return w.replace(/[.'\-]/g, "").length > 0; }).length >= 2;
  };
  S.firstName = function (s) {
    var w = String(s || "").trim().split(/\s+/);
    if (/^(د|د\.|دكتور|دكتورة|Dr\.?)$/i.test(w[0]) && w[1]) w.shift();
    return w[0] || "";
  };
  /* "عيادة د. <first two words>" for the "the clinic name is my name" shortcut */
  S.clinicNameFor = function (name) {
    var parts = String(name || "").trim().replace(/^(د\.?|دكتور|دكتورة|Dr\.?)\s+/i, "").split(/\s+/).filter(Boolean), words = [];
    /* compound names count as one word: "عبد الرحمن", "أبو بكر", "Abdel Rahman", "Abu Bakr" */
    for (var i = 0; i < parts.length; i++) {
      if (/^(عبد|عبدال|أبو|ابو|Abd|Abdel|Abdul|Abu|Abou)$/i.test(parts[i]) && parts[i + 1]) { words.push(parts[i] + " " + parts[i + 1]); i++; }
      else words.push(parts[i]);
    }
    var w = words.slice(0, 2).join(" ");
    if (!w) return "";
    /* follow the script the name is written in, so an Arabic name never gets an English frame */
    return /[؀-ۿ]/.test(w) ? "عيادة د. " + w : "Dr. " + w + " Clinic";
  };

  /* ---------- Password ---------- */
  S.COMMON = ["12345678", "123456789", "1234567890", "password", "password1", "passw0rd", "qwerty123", "qwertyuiop", "11111111", "00000000",
    "87654321", "12341234", "11223344", "123123123", "01234567", "iloveyou", "asdf1234", "abc12345", "a1b2c3d4", "1q2w3e4r", "zaq12wsx",
    "admin123", "welcome1", "egypt123", "doctor123", "clinic123", "tamargi123", "mohamed123", "ahmed123", "aaaaaaaa"];
  /* codes: short (<8), long (>64), common (on the list), email (contains the email name), repeat (one repeated character) */
  S.passwordIssues = function (pw, email) {
    pw = String(pw || ""); var out = [], low = pw.toLowerCase();
    if (pw.length < 8) out.push("short");
    if (pw.length > 64) out.push("long");
    if (S.COMMON.indexOf(low) > -1) out.push("common");
    else if (pw.length && /^(.)\1+$/.test(pw)) out.push("repeat");
    var local = String(email || "").split("@")[0].toLowerCase().replace(/[^a-z0-9]/g, "");
    if (local.length >= 3 && low.replace(/[^a-z0-9]/g, "").indexOf(local) > -1) out.push("email");
    return out;
  };
  /* 0 empty · 1 weak · 2 fair · 3 good · 4 strong (no composition rules; length counts most) */
  S.passwordScore = function (pw, email) {
    pw = String(pw || ""); if (!pw) return 0;
    if (S.passwordIssues(pw, email).length) return 1;
    var classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(function (r) { return r.test(pw); }).length;
    if (pw.length >= 14 || (pw.length >= 12 && classes >= 3)) return 4;
    if (pw.length >= 11 || classes >= 3) return 3;
    return 2;
  };

  /* ---------- Cards ---------- */
  S.digits = function (s) { return S.normDigits(s).replace(/\D/g, ""); };
  S.luhn = function (num) {
    var d = S.digits(num); if (d.length < 12 || d.length > 19) return false;
    var sum = 0, alt = false;
    for (var i = d.length - 1; i >= 0; i--) {
      var n = +d.charAt(i);
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n; alt = !alt;
    }
    return sum % 10 === 0;
  };
  /* Meeza BIN range 507803–507810; Visa 4; Mastercard 51–55 and 2221–2720 */
  S.cardBrand = function (num) {
    var d = S.digits(num);
    if (/^5078(0[3-9]|10)/.test(d)) return "meeza";
    if (/^4/.test(d)) return "visa";
    if (/^5[1-5]/.test(d)) return "mastercard";
    var p4 = +d.slice(0, 4);
    if (d.length >= 4 && p4 >= 2221 && p4 <= 2720) return "mastercard";
    return "";
  };
  S.BRAND_LABEL = { visa: "Visa", mastercard: "Mastercard", meeza: "Meeza" };
  S.formatCard = function (num) { return S.digits(num).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 "); };
  S.cardLast4 = function (num) { var d = S.digits(num); return d.slice(-4); };
  /* expiry: valid through the last day of its month; now = Date (defaults to today) */
  S.expiryOk = function (mm, yy, now) {
    mm = +S.digits(mm); var y = S.digits(yy); if (!y || !mm || mm < 1 || mm > 12) return false;
    var year = y.length <= 2 ? 2000 + +y : +y;
    now = now || new Date();
    var ny = now.getFullYear(), nm = now.getMonth() + 1;
    if (year < ny || (year === ny && mm < nm)) return false;
    return year <= ny + 20;
  };
  S.parseExpiry = function (s) {
    var d = S.digits(s); return { mm: d.slice(0, 2), yy: d.slice(2, 4) };
  };
  S.formatExpiry = function (s) {
    var d = S.digits(s).slice(0, 4); return d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d;
  };
  S.cvvOk = function (s) { return /^\d{3}$/.test(S.digits(s)) && S.digits(s).length === String(s).trim().length; };

  /* ---------- Plan ---------- */
  var FALLBACK = { monthly: [1, 299, 99], quarterly: [3, 850, 280], annual: [12, 2990, 990] };
  function D() { return root.TamargiData; }
  S.MAX_DOCTORS = 3;
  S.PERIODS = ["monthly", "quarterly", "annual"];
  S.periodMonths = function (period) {
    var d = D(); if (d && d.launchPlan && d.launchPlan.periods[period]) return d.launchPlan.periods[period].months;
    return (FALLBACK[period] || FALLBACK.monthly)[0];
  };
  /* total for a number of doctors and a period; null = more than 3 doctors (centers plan, contact us) */
  S.planTotal = function (doctors, period) {
    var d = D(); if (d && typeof d.planPrice === "function") return d.planPrice(doctors, period);
    var p = FALLBACK[period || "monthly"], n = Math.max(1, Math.round(+doctors || 1));
    if (!p || n > S.MAX_DOCTORS) return null;
    return p[1] + (n - 1) * p[2];
  };
  S.effectiveMonthly = function (doctors, period) {
    var t = S.planTotal(doctors, period); return t == null ? null : Math.round(t / S.periodMonths(period));
  };
  /* saving against paying monthly for the same months */
  S.planSaving = function (doctors, period) {
    var t = S.planTotal(doctors, period), m = S.planTotal(doctors, "monthly");
    return t == null || m == null ? 0 : Math.max(0, m * S.periodMonths(period) - t);
  };
  /* VAT share of a VAT-inclusive total (14%) */
  S.vatOf = function (total) { return Math.round((total - total / 1.14) * 100) / 100; };
  /* dates as "YYYY-MM-DD" */
  S.addMonths = function (iso, n) {
    var p = String(iso).split("-"), d = new Date(+p[0], +p[1] - 1 + n, +p[2]);
    var m = d.getMonth() + 1, x = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x;
  };
  S.addDaysIso = function (iso, n) {
    var p = String(iso).split("-"), d = new Date(+p[0], +p[1] - 1, +p[2] + n);
    var m = d.getMonth() + 1, x = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x;
  };
  var MONTHS = [["يناير", "Jan"], ["فبراير", "Feb"], ["مارس", "Mar"], ["أبريل", "Apr"], ["مايو", "May"], ["يونيو", "Jun"], ["يوليو", "Jul"], ["أغسطس", "Aug"], ["سبتمبر", "Sep"], ["أكتوبر", "Oct"], ["نوفمبر", "Nov"], ["ديسمبر", "Dec"]];
  S.fmtDate = function (iso, lang) {
    var p = String(iso).split("-"), m = MONTHS[+p[1] - 1] || ["", ""];
    return lang === "en" ? +p[2] + " " + m[1] + " " + p[0] : S.toArDigits(+p[2]) + " " + m[0] + " " + S.toArDigits(p[0]);
  };
  S.money = function (n) { return Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };
  S.money2 = function (n) { return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  /* ---------- Email code (OTP) state machine ----------
     6 digits, valid 10 minutes, resend after 60 s, max 5 sends; 5 wrong entries lock it for 15 minutes.
     Resending never resets the wrong-entry counter. */
  S.OTP = { length: 6, ttl: 600000, cooldown: 60000, maxTries: 5, maxSends: 5, lockMs: 900000 };
  S.createOtp = function (opts) {
    opts = opts || {};
    var t0 = opts.now != null ? opts.now : Date.now();
    var st = { code: opts.code || "123456", tries: 0, sentAt: t0, expiresAt: t0 + S.OTP.ttl, sends: 1, lockedUntil: 0, verified: false };
    function now(x) { return x != null ? x : Date.now(); }
    /* the 15-minute lock has passed: a new window starts (wrong entries and the send count reset) */
    function unlock(x) { if (st.tries >= S.OTP.maxTries && st.lockedUntil && x >= st.lockedUntil) { st.tries = 0; st.sends = 0; st.lockedUntil = 0; } }
    var m = {
      state: st,
      left: function () { return Math.max(0, S.OTP.maxTries - st.tries); },
      isLocked: function (x) { return st.tries >= S.OTP.maxTries && now(x) < st.lockedUntil; },
      lockLeft: function (x) { return Math.max(0, Math.ceil((st.lockedUntil - now(x)) / 1000)); },
      expiresIn: function (x) { return Math.max(0, Math.ceil((st.expiresAt - now(x)) / 1000)); },
      resendIn: function (x) { return Math.max(0, Math.ceil((st.sentAt + S.OTP.cooldown - now(x)) / 1000)); },
      submit: function (code, x) {
        x = now(x); code = S.digits(code); unlock(x);
        if (st.tries >= S.OTP.maxTries) return { ok: false, reason: "locked", left: 0 };
        if (code.length !== S.OTP.length) return { ok: false, reason: "format", left: m.left() };
        if (x > st.expiresAt) return { ok: false, reason: "expired", left: m.left() };
        if (code === st.code) { st.verified = true; return { ok: true, reason: "ok", left: m.left() }; }
        st.tries++;
        if (st.tries >= S.OTP.maxTries) { st.lockedUntil = x + S.OTP.lockMs; return { ok: false, reason: "locked", left: 0 }; }
        return { ok: false, reason: "wrong", left: m.left() };
      },
      resend: function (x) {
        x = now(x); unlock(x);
        if (m.isLocked(x)) return { ok: false, reason: "locked", wait: m.lockLeft(x), tries: st.tries };
        if (m.resendIn(x) > 0) return { ok: false, reason: "cooldown", wait: m.resendIn(x), tries: st.tries };
        if (st.sends >= S.OTP.maxSends) return { ok: false, reason: "limit", tries: st.tries };
        st.sentAt = x; st.expiresAt = x + S.OTP.ttl; st.sends++;
        return { ok: true, reason: "sent", tries: st.tries };
      }
    };
    return m;
  };
  /* the code goes by WhatsApp (default) or SMS to the mobile; email is optional */
  S.CHANNELS = ["whatsapp", "sms"];
  S.channelOf = function (v) { return v === "sms" ? "sms" : "whatsapp"; };
  S.clock = function (sec) { sec = Math.max(0, sec | 0); var m = Math.floor(sec / 60), s = sec % 60; return m + ":" + (s < 10 ? "0" : "") + s; };

  /* ---------- Centers price (more than 3 doctors) ----------
     Same per-doctor rate as the basic plan for every period (base includes 1 doctor, + extraDoctor each),
     VAT included, any number of branches. Up to CENTER_MAX doctors online; bigger = contact. */
  S.CENTER_MAX = 40;
  function periodRow(period) {
    var d = D(); if (d && d.launchPlan && d.launchPlan.periods[period]) { var p = d.launchPlan.periods[period]; return [p.months, p.base, p.extraDoctor]; }
    return FALLBACK[period] || null;
  }
  S.centerTotal = function (doctors, period) {
    var p = periodRow(period || "monthly"), n = Math.max(1, Math.round(+doctors || 1));
    if (!p || n > S.CENTER_MAX) return null;
    return p[1] + (n - 1) * p[2];
  };
  S.isCenters = function (doctors) { return Math.round(+doctors || 1) > S.MAX_DOCTORS; };
  /* the price for any size: the basic plan up to 3 doctors, the centers price above */
  S.priceFor = function (doctors, period) {
    var t = S.planTotal(doctors, period); return t != null ? t : S.centerTotal(doctors, period);
  };
  /* months the annual plan gives for free against 12 monthly payments (10 x monthly -> 2) */
  S.annualGiftMonths = function () {
    var m = periodRow("monthly"), a = periodRow("annual"); if (!m || !a) return 0;
    return Math.round(12 - a[1] / m[1]);
  };
  /* amount of the saved order (sessionStorage hand-off), any size */
  S.amountOf = function (d) {
    d = d || S.load(); var n = (d.plan && d.plan.doctors) || 1, per = (d.plan && d.plan.period) || "monthly";
    return S.priceFor(n, per) || S.planTotal(1, "monthly");
  };

  /* ---------- Online booking protection (clinic web page) ----------
     A booking from the public page needs the mobile confirmed by a code, then:
       blocked number            -> refused (reception keeps the list)
       more than rateMax tries in rateWindow -> "wait" (rate limit)
       maxPending open bookings for this mobile -> refused
       noShowDeposit no-shows or more -> allowed, but a deposit is asked
     ctx: { bookings: [{mobile, status}], blocked: [mobile], noShows: {mobile: n}, attempts: [ms], now: ms } */
  S.BOOK_RULES = { maxPending: 2, noShowDeposit: 2, rateMax: 5, rateWindow: 600000 };
  S.OPEN_STATUSES = ["pending", "confirmed", "booked"];
  S.bookingGuard = function (mobile, ctx) {
    ctx = ctx || {}; var R = S.BOOK_RULES, m = S.normMobile(mobile), now = ctx.now != null ? ctx.now : Date.now();
    if (!S.MOBILE_RE.test(m)) return { ok: false, reason: "invalid", deposit: false, pending: 0 };
    var blocked = (ctx.blocked || []).map(S.normMobile);
    var pending = (ctx.bookings || []).filter(function (b) { return S.normMobile(b.mobile) === m && S.OPEN_STATUSES.indexOf(b.status) > -1; }).length;
    var noShows = (ctx.noShows || {})[m] || 0;
    if (blocked.indexOf(m) > -1) return { ok: false, reason: "blocked", deposit: false, pending: pending };
    var recent = (ctx.attempts || []).filter(function (t) { return now - t < R.rateWindow; }).sort(function (a, b) { return a - b; });
    if (recent.length >= R.rateMax) return { ok: false, reason: "rate", deposit: false, pending: pending, wait: Math.ceil((recent[0] + R.rateWindow - now) / 1000) };
    if (pending >= R.maxPending) return { ok: false, reason: "pending-limit", deposit: false, pending: pending };
    return { ok: true, reason: "ok", deposit: noShows >= R.noShowDeposit, noShows: noShows, pending: pending };
  };
  /* bookings made on the public page in this browser session (shown in the inbox as WhatsApp confirmations) */
  S.BOOK_KEY = "tamargi.webbookings";
  var bookMem = null;
  S.loadBookings = function () {
    try { var a = JSON.parse(root.sessionStorage.getItem(S.BOOK_KEY) || "null"); if (Array.isArray(a)) return a.filter(function (b) { return b && typeof b === "object" && typeof b.mobile === "string"; }); } catch (e) { /* blocked */ }
    return bookMem || [];
  };
  S.saveBookings = function (list) {
    list = (list || []).slice(-20); bookMem = list;
    try { root.sessionStorage.setItem(S.BOOK_KEY, JSON.stringify(list)); } catch (e) { /* private mode: memory only */ }
    return list;
  };
  S.addBooking = function (b) { var l = S.loadBookings(); l.push(b); return S.saveBookings(l); };

  /* ---------- Governorates (27) ---------- */
  S.GOVS = [
    ["cairo", "القاهرة", "Cairo"], ["giza", "الجيزة", "Giza"], ["alex", "الإسكندرية", "Alexandria"], ["dakahlia", "الدقهلية", "Dakahlia"],
    ["sharqia", "الشرقية", "Sharqia"], ["qalyubia", "القليوبية", "Qalyubia"], ["gharbia", "الغربية", "Gharbia"], ["menofia", "المنوفية", "Monufia"],
    ["beheira", "البحيرة", "Beheira"], ["kafrelsheikh", "كفر الشيخ", "Kafr El-Sheikh"], ["damietta", "دمياط", "Damietta"], ["portsaid", "بورسعيد", "Port Said"],
    ["ismailia", "الإسماعيلية", "Ismailia"], ["suez", "السويس", "Suez"], ["fayoum", "الفيوم", "Faiyum"], ["benisuef", "بني سويف", "Beni Suef"],
    ["minya", "المنيا", "Minya"], ["assiut", "أسيوط", "Asyut"], ["sohag", "سوهاج", "Sohag"], ["qena", "قنا", "Qena"],
    ["luxor", "الأقصر", "Luxor"], ["aswan", "أسوان", "Aswan"], ["redsea", "البحر الأحمر", "Red Sea"], ["newvalley", "الوادي الجديد", "New Valley"],
    ["matrouh", "مطروح", "Matrouh"], ["northsinai", "شمال سيناء", "North Sinai"], ["southsinai", "جنوب سيناء", "South Sinai"]
  ].map(function (g) { return { id: g[0], ar: g[1], en: g[2] }; });
  S.gov = function (id) { return S.GOVS.filter(function (g) { return g.id === id; })[0] || null; };

  /* ---------- Hand-off (sessionStorage) ---------- */
  S.KEY = "tamargi.signup";
  S.defaults = function () {
    return {
      owner: { name: "", role: "owner", mobile: "", email: "", channel: "whatsapp" },
      business: { type: "solo", name: "", nameIsMine: false, specialty: "", gov: "", repCode: "" },
      plan: { doctors: 1, period: "monthly", total: S.planTotal(1, "monthly") },
      payment: { method: "", status: "", ref: "" }
    };
  };
  /* where a checkout started: "signup" (new account) or "account" (renewing from the subscription page) */
  S.PAYFROM_KEY = "tamargi.payfrom";
  S.payFrom = function (v) {
    try {
      if (v) root.sessionStorage.setItem(S.PAYFROM_KEY, v === "account" ? "account" : "signup");
      return root.sessionStorage.getItem(S.PAYFROM_KEY) === "account" ? "account" : "signup";
    } catch (e) { return v === "account" ? "account" : "signup"; }
  };
  /* demo values used for display when the visitor jumped straight to a later page */
  S.DEMO = {
    owner: { name: "سارة محمود عبد الحميد الجندي", nameEn: "Sara Mahmoud Abdel-Hamid El-Gendy", role: "owner", mobile: "01012345689", email: "sara.elgendy@gmail.com", channel: "whatsapp" },
    business: { type: "solo", name: "عيادة د. سارة محمود", nameEn: "Dr. Sara Mahmoud Clinic", nameIsMine: true, specialty: "derma", gov: "dakahlia", repCode: "" }
  };
  var memory = null;
  function merge(base, patch) {
    var out = {}, k, j;
    for (k in base) out[k] = base[k] && typeof base[k] === "object" ? Object.assign({}, base[k]) : base[k];
    if (patch && typeof patch === "object") for (k in patch) {
      if (!Object.prototype.hasOwnProperty.call(out, k)) continue;   /* keep the exact shape */
      var v = patch[k];
      if (v && typeof v === "object" && out[k] && typeof out[k] === "object") { for (j in v) if (Object.prototype.hasOwnProperty.call(out[k], j)) out[k][j] = v[j]; }
    }
    return out;
  }
  S.load = function () {
    var raw = null;
    try { var ss = root.sessionStorage; if (ss) raw = JSON.parse(ss.getItem(S.KEY) || "null"); } catch (e) { raw = null; }
    return merge(S.defaults(), raw || memory);
  };
  S.save = function (patch) {
    var next = merge(S.load(), patch);
    memory = next;
    try { var ss = root.sessionStorage; if (ss) ss.setItem(S.KEY, JSON.stringify(next)); } catch (e) { /* private mode: keep in memory */ }
    return next;
  };
  /* the saved data with demo fallbacks for anything still empty (display only) */
  S.view = function (lang) {
    var d = S.load(), o = d.owner, b = d.business, demoO = S.DEMO.owner, demoB = S.DEMO.business;
    var empty = !o.name && !o.email && !o.mobile;
    return {
      demo: empty,
      name: o.name || (lang === "en" ? demoO.nameEn : demoO.name),
      email: o.email || (empty ? demoO.email : ""),
      channel: S.channelOf(o.channel),
      mobile: o.mobile || demoO.mobile,
      role: o.role || "owner",
      business: b.name || (empty ? (lang === "en" ? demoB.nameEn : demoB.name) : ""),
      type: b.type || "solo",
      specialty: b.specialty || (empty ? demoB.specialty : ""),
      gov: b.gov || (empty ? demoB.gov : ""),
      plan: d.plan, payment: d.payment, raw: d
    };
  };

  /* ---------- Tiny DOM builders for the sign-up pages (createElement + textContent only) ---------- */
  S.h = function (tag, attrs, kids) {
    var n = document.createElement(tag), k, v;
    if (attrs) for (k in attrs) {
      v = attrs[k]; if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.slice(0, 2) === "on" && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : String(v));
    }
    S.append(n, kids);
    return n;
  };
  S.append = function (n, kids) {
    (kids == null ? [] : [].concat(kids)).forEach(function (c) {
      if (c == null || c === false) return;
      n.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
    });
    return n;
  };
  S.fill = function (n, kids) { if (!n) return n; while (n.firstChild) n.removeChild(n.firstChild); return S.append(n, kids); };
  S.icon = function (name, cls) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
    s.setAttribute("class", "t-icon" + (cls ? " " + cls : "")); s.setAttribute("aria-hidden", "true");
    u.setAttribute("href", "#i-" + name); s.appendChild(u); return s;
  };
  /* sign-up progress: 1 account · 2 verify · 3 plan · 4 payment · 5 set-up */
  S.STEPS = [["الحساب", "Account"], ["التأكيد", "Verify"], ["الباقة", "Plan"], ["الدفع", "Payment"], ["الإعداد", "Set-up"]];
  S.renderSteps = function (host, current, lang) {
    S.fill(host, S.STEPS.map(function (s, i) {
      var st = i + 1 < current ? "done" : i + 1 === current ? "current" : "";
      return S.h("li", { "class": st, "aria-current": st === "current" ? "step" : null }, S.h("span", { text: lang === "en" ? s[1] : s[0] }));
    }));
    host.setAttribute("aria-label", lang === "en" ? "Sign-up steps" : "خطوات التسجيل");
  };

  /* the price facts every price block states (VAT, tax invoice, annual = 10 months) */
  S.priceFacts = function (lang) {
    var en = lang === "en", g = S.annualGiftMonths();
    return [
      en ? "Prices include 14% VAT" : "الأسعار شاملة ضريبة القيمة المضافة ١٤٪",
      en ? "An electronic tax invoice in the clinic's name" : "فاتورة ضريبية إلكترونية باسم العيادة",
      en ? "Annual = " + (12 - g) + " × monthly (" + g + " months free)" : "السنوي = " + S.toArDigits(12 - g) + " × الشهري (" + (g === 2 ? "شهرين" : S.toArDigits(g) + " شهور") + " هدية)"
    ];
  };

  /* Centers price calculator (doctors x period). st = {doctors, period}; onChange(st) after every change.
     Classes (page CSS): .t-cc, .t-cc-row, .t-cc-step, .t-cc-price, .t-cc-eff, .t-cc-facts */
  S.centerCalc = function (st, lang, onChange, opts) {
    opts = opts || {};
    var en = lang === "en", min = opts.min || S.MAX_DOCTORS + 1, P = (D() || {}).launchPlan;
    function tx(a, e) { return en ? e : a; }
    function num(x) { return en ? String(x) : S.toArDigits(x); }
    st.doctors = Math.max(min, Math.min(S.CENTER_MAX, Math.round(+st.doctors || min)));
    if (S.PERIODS.indexOf(st.period) === -1) st.period = "monthly";
    var idp = opts.id || "cc";
    var input = S.h("input", { "class": "t-input ltr", id: idp + "-n", inputmode: "numeric", value: num(st.doctors), "aria-label": tx("عدد الدكاترة", "Number of doctors"), maxlength: 3 });
    var minus = S.h("button", { "class": "t-btn icon", type: "button", "aria-label": tx("دكتور أقل", "One doctor fewer"), disabled: st.doctors <= min || null }, S.h("span", { "aria-hidden": "true", text: "−" }));
    var plus = S.h("button", { "class": "t-btn icon", type: "button", "aria-label": tx("دكتور زيادة", "One more doctor"), disabled: st.doctors >= S.CENTER_MAX || null }, S.icon("plus"));
    var PER = { monthly: ["/ شهر", "/ month"], quarterly: ["/ ٣ شهور", "/ 3 months"], annual: ["/ سنة", "/ year"] };
    var seg = S.h("div", { "class": "t-seg t-cc-seg", role: "group", "aria-label": tx("مدة الاشتراك", "Billing period") }, S.PERIODS.map(function (k) {
      var lbl = P && P.periods[k] ? (en ? P.periods[k].en : P.periods[k].ar) : k;
      return S.h("button", { type: "button", "data-cc-period": k, "aria-pressed": String(k === st.period), text: lbl });
    }));
    var total = S.centerTotal(st.doctors, st.period), months = S.periodMonths(st.period);
    var perDoc = Math.round(total / months / st.doctors);
    var save = Math.max(0, S.centerTotal(st.doctors, "monthly") * months - total);
    var node = S.h("div", { "class": "t-cc" }, [
      S.h("div", { "class": "t-cc-row" }, [
        S.h("label", { "for": idp + "-n", text: tx("عدد الدكاترة", "Doctors") }),
        S.h("div", { "class": "t-cc-step" }, [minus, input, plus])
      ]),
      seg,
      S.h("div", { "class": "t-cc-price", "aria-live": "polite" }, [S.h("b", { text: S.money(total) }), S.h("span", { text: tx(" ج.م ", " EGP ") + (en ? PER[st.period][1] : PER[st.period][0]) })]),
      S.h("div", { "class": "t-cc-eff", text: tx("يعني حوالي " + S.money(perDoc) + " ج.م للدكتور في الشهر · فروع ومستخدمين من غير زيادة", "About " + S.money(perDoc) + " EGP per doctor a month · branches and staff users at no extra cost") }),
      save ? S.h("div", { "class": "t-cc-save", text: tx("وفّرت " + S.money(save) + " ج.م عن الشهري", "Saves " + S.money(save) + " EGP against monthly") }) : null,
      S.h("ul", { "class": "t-cc-facts" }, S.priceFacts(lang).map(function (f) { return S.h("li", null, [S.icon("check", "sm"), S.h("span", { text: f })]); }))
    ]);
    function set(n) { st.doctors = Math.max(min, Math.min(S.CENTER_MAX, n)); if (onChange) onChange(st); }
    minus.addEventListener("click", function () { set(st.doctors - 1); });
    plus.addEventListener("click", function () { set(st.doctors + 1); });
    input.addEventListener("change", function () { var v = +S.digits(input.value); set(v || min); });
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var v = +S.digits(input.value); set(v || min); } });
    seg.addEventListener("click", function (e) { var b = e.target.closest("[data-cc-period]"); if (b) { st.period = b.getAttribute("data-cc-period"); if (onChange) onChange(st); } });
    return node;
  };
  /* page CSS for the calculator (tokens only), shared by the pages that show it */
  S.CC_CSS = ".t-cc{display:flex;flex-direction:column;gap:var(--s-3)}.t-cc-row{display:flex;align-items:center;justify-content:space-between;gap:var(--s-3);flex-wrap:wrap}.t-cc-row label{font-weight:var(--fw-sb)}" +
    ".t-cc-step{display:inline-flex;align-items:center;gap:var(--s-2)}.t-cc-step .t-input{width:64px;text-align:center;font:var(--fw-b) var(--fs-lg)/1 var(--font-en)}.t-cc-step .t-btn{min-width:44px;min-height:44px;font-size:20px}" +
    ".t-cc-seg{flex-wrap:wrap}.t-cc-seg button{min-height:36px}.t-cc-price{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap}.t-cc-price b{font:var(--fw-b) var(--fs-3xl)/1 var(--font-en);font-variant-numeric:tabular-nums;color:var(--text)}" +
    ".t-cc-price span{color:var(--text-2);font-size:var(--fs-sm)}.t-cc-eff{font-size:var(--fs-sm);color:var(--text-2)}.t-cc-save{font-size:var(--fs-sm);color:var(--success-fg);font-weight:var(--fw-sb)}" +
    ".t-cc-facts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;font-size:var(--fs-xs);color:var(--text-2)}.t-cc-facts li{display:flex;gap:6px;align-items:flex-start}.t-cc-facts .t-icon{color:var(--success-fg);flex:none;margin-block-start:2px}";
  S.injectCss = function () {
    if (typeof document === "undefined" || document.getElementById("t-cc-css")) return;
    var st = document.createElement("style"); st.id = "t-cc-css"; st.textContent = S.CC_CSS; document.head.appendChild(st);
  };

  /* fixed demo references */
  S.REF = "TMG-48213";
  S.ORDER = "TMG-2026-000123";
  S.IPA = "tamargi@instapay";
  return S;
});
