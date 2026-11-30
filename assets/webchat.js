/* =====================================================================
   Tamargi prototype — webchat.js  (window.TamargiWebChat)
   The clinic website's chat assistant: pure helpers plus the shared store that
   hands its conversations to the reception inbox. No DOM.
     mobile / formatMobile / validName / cleanText   input checks (Egyptian mobile, names, free text)
     bookingRef(code, iso, seed, taken)              "SLM-1611-4821": branch code, day+month, 4 digits
     daySlots({windows, booked, dur, now, step})     free start times inside working windows
     periodTicket(session, avgMin)                   evening period: approximate queue number + time
     intent(text)                                    keyword router for free text (not AI)
     store: KEY, parse, load, save, upsert, addMessage, markRead, findBooking
     toQueue(conv, ctx) / syncQueue(D, QS)           a bot booking as a calendar appointment
   Store = localStorage "tamargi.webchat" (shared by every tab of the browser, so the
   inbox sees a new chat at once and the website sees reception's reply through the
   storage event). Everything read back is validated; nothing is trusted beyond the shape.
   ===================================================================== */
(function (root) {
  "use strict";
  var W = {};
  W.KEY = "tamargi.webchat";
  W.LIMITS = { convs: 40, msgs: 80, text: 600, name: 60, by: 60 };

  var ID = /^[\w-]{1,40}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, REF = /^[A-Z]{3}-\d{4}-\d{4}$/;
  function num(x) { return typeof x === "number" && isFinite(x); }
  function str(x, max) { return typeof x === "string" && x.length <= max; }

  /* ---------- text and people ---------- */
  W.digits = function (s) { return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); }).replace(/\D/g, ""); };
  /* Egyptian mobile 010/011/012/015 + 8 digits (accepts +20 / 0020 / Arabic digits) -> "01xxxxxxxxx" or null */
  W.mobile = function (s) {
    var d = W.digits(s);
    if (/^0020/.test(d)) d = "0" + d.slice(4); else if (/^20/.test(d) && d.length === 12) d = "0" + d.slice(2);
    return /^01[0125]\d{8}$/.test(d) ? d : null;
  };
  W.formatMobile = function (m) { var x = W.mobile(m); return x ? x.slice(0, 4) + " " + x.slice(4, 7) + " " + x.slice(7) : String(m || ""); };
  /* free text from a visitor: no control characters, single spaces per line, capped */
  W.cleanText = function (s, max) {
    return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
      .split("\n").map(function (l) { return l.replace(/\s+/g, " ").trim(); }).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || W.LIMITS.text);
  };
  /* a person's name: 2-60 characters, at least two letters (Arabic or Latin), no digits or markup */
  W.validName = function (s) {
    var t = W.cleanText(s, 80);
    if (t.length < 2 || t.length > W.LIMITS.name || /[\d<>{}\[\]@#$%^*=|\\/]/.test(t) || /[٠-٩]/.test(t)) return false;
    return (t.match(/[A-Za-zء-ي]/g) || []).length >= 2;
  };

  /* ---------- booking reference ---------- */
  W.hash = function (s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
  /* code = branch code (3 letters), iso = visit date, seed = anything unique to the booking; taken = refs already used */
  W.bookingRef = function (code, iso, seed, taken) {
    var c = String(code || "TMG").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3); while (c.length < 3) c += "X";
    var p = DATE.test(iso) ? iso.split("-") : ["0000", "01", "01"], dm = p[2] + p[1];
    var n = W.hash(seed) % 9000 + 1000, ref, guard = 0, used = taken || [];
    do { ref = c + "-" + dm + "-" + n; n = n >= 9999 ? 1000 : n + 1; } while (used.indexOf(ref) > -1 && ++guard < 9000);
    return ref;
  };
  W.isRef = function (s) { return REF.test(s); };
  /* what a visitor types for a reference: Arabic digits, spaces, lower case, missing dashes */
  W.normRef = function (s) {
    var t = String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).toUpperCase().replace(/[^A-Z0-9]/g, "");
    var m = t.match(/^([A-Z]{3})(\d{4})(\d{4})$/);
    return m ? m[1] + "-" + m[2] + "-" + m[3] : t;
  };

  /* ---------- slots and evening periods ---------- */
  /* windows [{from, to}] in hours; booked [{id, from, min}]; dur minutes; now (hours) hides past starts; step minutes (default dur).
     -> [{h, free}] (taken starts are kept with free:false so the visitor sees the day is busy) */
  W.daySlots = function (o) {
    o = o || {}; var dur = o.dur || 15, step = o.step || dur, out = [];
    (o.windows || []).forEach(function (w) {
      var m0 = Math.round(w.from * 60), m1 = Math.round(w.to * 60);
      for (var m = m0; m + dur <= m1; m += step) {
        var h = m / 60, end = h + dur / 60;
        if (num(o.now) && h < o.now - 1e-6) continue;
        var hit = (o.booked || []).some(function (b) { var bs = b.from, be = b.from + (b.min || 15) / 60; return bs < end - 1e-6 && be > h + 1e-6; });
        out.push({ h: Math.round(h * 1e4) / 1e4, free: !hit });
      }
    });
    return out;
  };
  W.firstFree = function (o) { return W.daySlots(o).filter(function (s) { return s.free; })[0] || null; };
  /* booking by number in an evening period: session {from, to, limit, booked} -> {n, eta, full}.
     eta is rounded to the quarter hour and never after the last start. */
  W.periodTicket = function (session, avgMin) {
    var m = avgMin || 15, n = (session.booked || 0) + 1;
    var eta = Math.min(session.to - m / 60, session.from + (n - 1) * m / 60);
    return { n: n, eta: Math.round(Math.max(session.from, eta) * 4) / 4, full: num(session.limit) ? n > session.limit : false };
  };

  /* ---------- free text -> intent (keywords, Egyptian Arabic + English; NOT an AI) ---------- */
  function norm(s) {
    return String(s == null ? "" : s).replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/[ىئ]/g, "ي").replace(/ؤ/g, "و")
      .replace(/[ً-ْـ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  }
  W.norm = norm;
  var INTENTS = [
    ["emergency", ["طوارئ", "طوارى", "نزيف", "بينزف", "اغما", "مغمي", "مش قادر اتنفس", "مش عارف اتنفس", "ضيق تنفس", "نهجان شديد", "الم في الصدر", "وجع في صدري", "وجع في الصدر", "جلطه", "تشنج", "حادثه", "تسمم", "emergency", "bleeding", "chest pain", "can't breathe", "cant breathe", "unconscious", "fainted", "stroke", "seizure", "poison"]],
    ["manage", ["الغي", "الغاء", "اكنسل", "كانسل", "ااجل", "تاجيل", "اغير الميعاد", "اغير ميعاد", "غير ميعاد", "تغيير الميعاد", "حجزي", "استعلام", "رقم الحجز", "cancel", "reschedule", "my booking", "change my", "check my"]],
    ["agent", ["موظف", "الاستقبال", "استقبال", "حد يكلمني", "حد يرد", "بني ادم", "كلم حد", "اكلم حد", "انسان", "agent", "human", "reception", "real person", "talk to someone", "speak to"]],
    ["insurance", ["تامين", "شركه", "نقابه", "تعاقد", "كارنيه", "insurance", "insurer", "company", "syndicate", "contract"]],
    ["prices", ["سعر", "اسعار", "بكام", "تمن", "التكلفه", "فلوس", "price", "cost", "fee", "how much", "charge"]],
    ["prepare", ["اجهز", "تحضير", "اجيب معايا", "اجيب ايه", "احضر ايه", "اجيب ايه معايا", "صايم", "صيام", "prepare", "bring", "fasting"]],
    ["book", ["احجز", "حجز", "ميعاد", "موعد", "كشف", "book", "appointment", "slot", "visit"]],
    ["hours", ["مواعيد", "امتي", "الساعه كام", "فاتحين", "فاتح", "مفتوح", "عنوان", "فين", "مكان", "خريطه", "لوكيشن", "اوصل", "hours", "open", "address", "where", "location", "map", "directions"]],
    ["medical", ["دوا", "دواء", "علاج", "جرعه", "اعراض", "تشخيص", "حبوب", "مضاد", "تحاليلي", "نتيجه التحليل", "medicine", "medication", "dose", "treatment", "symptom", "diagnos", "pill", "antibiotic"]],
    ["menu", ["السلام", "اهلا", "مرحبا", "صباح", "مساء", "hi", "hello", "hey", "menu", "القائمه", "مساعده", "help"]]
  ];
  W.intent = function (text) {
    var t = " " + norm(text) + " ";
    if (t.trim().length < 2) return null;
    for (var i = 0; i < INTENTS.length; i++) {
      var ws = INTENTS[i][1];
      for (var k = 0; k < ws.length; k++) {
        var w = norm(ws[k]);
        /* Latin words match from a word start (short ones as whole words); Arabic matches anywhere (prefixes like و/ب/ال) */
        if (/^[a-z' ]+$/.test(w) ? new RegExp("(^|[^a-z])" + w.replace(/'/g, "'?") + (w.length <= 4 ? "([^a-z]|$)" : "")).test(t) : t.indexOf(w) > -1) return INTENTS[i][0];
      }
    }
    return null;
  };

  /* ---------- the shared store ---------- */
  var KINDS = ["booking", "handoff"], STS = ["new", "answered", "booked", "cancelled"], DIRS = ["in", "bot", "out", "sys"];
  function cleanMsg(m) {
    if (!m || typeof m !== "object" || DIRS.indexOf(m.d) === -1 || !str(m.ar, W.LIMITS.text * 2) || !str(m.en, W.LIMITS.text * 2) || !num(m.at)) return null;
    var o = { d: m.d, ar: m.ar, en: m.en, at: Math.max(0, Math.min(24, m.at)) };
    if (str(m.by, W.LIMITS.by) && m.by) o.by = m.by;
    return o;
  }
  function cleanBooking(b) {
    if (!b || typeof b !== "object") return null;
    if (!REF.test(b.ref) || !DATE.test(b.date) || !num(b.from) || b.from < 0 || b.from >= 24) return null;
    if (["slot", "period"].indexOf(b.mode) === -1 || ["am", "pm"].indexOf(b.session) === -1 || ["new", "followup"].indexOf(b.visitType) === -1) return null;
    if (["confirmed", "cancelled"].indexOf(b.status) === -1) return null;
    return { ref: b.ref, date: b.date, from: b.from, mode: b.mode, session: b.session, queueNo: num(b.queueNo) ? b.queueNo : null,
      visitType: b.visitType, service: ID.test(b.service || "") ? b.service : null, dur: num(b.dur) ? b.dur : 15, fee: num(b.fee) ? b.fee : null,
      deposit: num(b.deposit) ? b.deposit : 0, status: b.status, moved: b.moved === true };
  }
  W.validConv = function (c) {
    return !!(c && typeof c === "object" && ID.test(c.id) && /^bot-/.test(c.id) && ID.test(c.org) && ID.test(c.branch) && (c.doctor == null || ID.test(c.doctor)) &&
      KINDS.indexOf(c.kind) > -1 && STS.indexOf(c.st) > -1 && str(c.name, W.LIMITS.name) && W.mobile(c.mobile) && Array.isArray(c.msgs));
  };
  W.clean = function (c) {
    if (!W.validConv(c)) return null;
    var o = { v: 1, id: c.id, org: c.org, branch: c.branch, doctor: c.doctor || null, kind: c.kind, st: c.st, name: c.name, mobile: W.mobile(c.mobile),
      sex: c.sex === "M" || c.sex === "F" ? c.sex : null, unread: num(c.unread) ? Math.max(0, Math.min(99, c.unread | 0)) : 0,
      created: num(c.created) ? c.created : 0, updated: num(c.updated) ? c.updated : 0,
      booking: cleanBooking(c.booking), msgs: c.msgs.slice(-W.LIMITS.msgs).map(cleanMsg).filter(Boolean) };
    if (o.kind === "booking" && !o.booking) return null;
    return o;
  };
  W.parse = function (text) {
    var a; try { a = JSON.parse(text || "[]"); } catch (e) { return []; }
    if (!Array.isArray(a)) return [];
    var seen = {}, out = [];
    a.slice(0, W.LIMITS.convs).forEach(function (c) { var x = W.clean(c); if (x && !seen[x.id]) { seen[x.id] = 1; out.push(x); } });
    return out;
  };
  function ls(storage) { if (storage) return storage; try { return root.localStorage || null; } catch (e) { return null; } }
  var memory = [];   /* when storage is blocked (private mode), this page keeps its own copy */
  W.load = function (storage) {
    var s = ls(storage); if (!s) return memory.slice();
    try { return W.parse(s.getItem(W.KEY)); } catch (e) { return memory.slice(); }
  };
  W.save = function (storage, list) {
    var clean = (list || []).map(W.clean).filter(Boolean).sort(function (a, b) { return b.updated - a.updated; }).slice(0, W.LIMITS.convs);
    memory = clean.slice();
    var s = ls(storage); if (s) { try { s.setItem(W.KEY, JSON.stringify(clean)); } catch (e) { /* full or blocked: memory only */ } }
    return clean;
  };
  W.get = function (storage, id) { return W.load(storage).filter(function (c) { return c.id === id; })[0] || null; };
  /* insert or replace one conversation (validated); returns the stored copy or null */
  W.upsert = function (storage, conv) {
    var c = W.clean(conv); if (!c) return null;
    var list = W.load(storage).filter(function (x) { return x.id !== c.id; }); list.unshift(c);
    W.save(storage, list);
    return c;
  };
  /* append a message. Visitor messages ("in") count as unread for reception; reception replies ("out") mark it answered. */
  W.addMessage = function (storage, id, msg, now) {
    var list = W.load(storage), c = list.filter(function (x) { return x.id === id; })[0], m = cleanMsg(msg);
    if (!c || !m) return null;
    c.msgs.push(m); c.msgs = c.msgs.slice(-W.LIMITS.msgs); c.updated = num(now) ? now : Date.now();
    if (m.d === "in") { c.unread = Math.min(99, (c.unread || 0) + 1); if (c.st === "answered" && c.kind === "handoff") c.st = "new"; }
    if (m.d === "out") { c.unread = 0; if (c.st === "new") c.st = "answered"; }
    W.save(storage, list);
    return W.clean(c);
  };
  W.markRead = function (storage, id) {
    var list = W.load(storage), c = list.filter(function (x) { return x.id === id; })[0];
    if (!c || !c.unread) return c || null;
    c.unread = 0; W.save(storage, list); return c;
  };
  W.newId = function (now) { return "bot-" + (num(now) ? now : Date.now()).toString(36) + "-" + Math.floor(Math.random() * 1296).toString(36); };
  /* the booking a visitor asks about: same mobile and reference (and org) */
  W.findBooking = function (list, org, mobile, ref) {
    var m = W.mobile(mobile), r = W.normRef(ref);
    return (list || []).filter(function (c) { return c.org === org && c.booking && c.mobile === m && c.booking.ref === r; })[0] || null;
  };

  /* ---------- a bot booking as a calendar appointment (TamargiQueue overlay) ---------- */
  /* ctx: { patients: [...org patients], fileNo: next file number (string), room: room id | null }
     -> { patient: new provisional patient | null, patientId, appt } */
  W.toQueue = function (conv, ctx) {
    var c = W.clean(conv); if (!c || !c.booking || !c.doctor) return null;
    ctx = ctx || {};
    var b = c.booking, m = c.mobile;
    var match = (ctx.patients || []).filter(function (p) { return p && p.org === c.org && !p.noMobile && W.digits(p.phone) === m; })[0] || null;
    var pid = match ? match.id : "x-pw-" + c.id.slice(4);
    var patient = match ? null : { id: pid, org: c.org, fileNo: String(ctx.fileNo || "1").slice(0, 10), ar: c.name, en: c.name, sex: c.sex || "M", age: 0,
      phone: W.formatMobile(m), regBranch: c.branch, provisional: true };
    var appt = { id: "x-bw-" + c.id.slice(4), org: c.org, branch: c.branch, room: ctx.room || null, doctor: c.doctor, patient: pid, date: b.date, from: b.from,
      dur: b.dur, service: b.service, status: b.status === "cancelled" ? "cancelled" : "confirmed", source: "online", visitType: b.visitType, session: b.session,
      sessionNo: b.mode === "period" ? b.queueNo : null, priority: "normal", deposit: null,
      note: { ar: "حجز من مساعد صفحة العيادة · " + b.ref, en: "Booked with the clinic page assistant · " + b.ref } };
    return { patient: patient, patientId: pid, appt: appt };
  };
  /* make every bot booking of the store an appointment in this tab's reception overlay (idempotent) */
  W.syncQueue = function (D, QS, storage) {
    if (!D || !QS) return 0;
    var n = 0;
    W.load(storage).forEach(function (c) {
      if (c.kind !== "booking" || !c.booking || !c.doctor || !D.doctor(c.doctor) || !D.branch(c.branch)) return;
      var have = D.appointments.filter(function (a) { return a.id === "x-bw-" + c.id.slice(4); })[0];
      if (have) {
        var want = { date: c.booking.date, from: c.booking.from, status: c.booking.status === "cancelled" ? "cancelled" : have.status === "cancelled" ? "confirmed" : have.status };
        if (have.date !== want.date || have.from !== want.from || have.status !== want.status) { QS.patch(have, want); n++; }
        return;
      }
      var pts = D.patients.filter(function (p) { return p.org === c.org; }), mx = 0;
      pts.forEach(function (p) { var f = parseInt(p.fileNo, 10); if (f > mx) mx = f; });
      var room = D.roomOf ? D.roomOf(c.doctor, c.branch) : null;
      var q = W.toQueue(c, { patients: pts, fileNo: String(mx + 1), room: room ? room.id : null });
      if (!q) return;
      if (q.patient && !D.patients.some(function (p) { return p.id === q.patient.id; })) QS.addPatient(q.patient);
      if (QS.addAppt(q.appt)) n++;
    });
    return n;
  };

  root.TamargiWebChat = W;
  /* in the browser: bring this browser's bot bookings into the calendar / queue before the shell indexes ids */
  if (root.document && root.TamargiData && root.TamargiQueue && root.TamargiQueue.store) {
    try { W.syncQueue(root.TamargiData, root.TamargiQueue.store); } catch (e) { /* the screens still work without them */ }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);
