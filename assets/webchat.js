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
     firstName / relFor / familyChips(found, D)      who is on this number, as the website may show it (first names + relation)
     slotChips(slots, max) / bookingPlan(...)        the chat's time chips (taken ones kept, dimmed) and the next question
     toQueue(conv, Store, who) / syncQueue(D, Store) a bot booking as a calendar appointment through TamargiStore
                                                     (family of the mobile -> the chosen member -> Store.book; never by phone alone)
   Store = localStorage "tamargi.webchat" (shared by every tab of the browser, so the
   inbox sees a new chat at once and the website sees reception's reply through the
   storage event). Everything read back is validated; nothing is trusted beyond the shape.
   ===================================================================== */
(function (root) {
  "use strict";
  var W = {};
  W.KEY = "tamargi.webchat";
  W.LIMITS = { convs: 40, msgs: 80, text: 600, name: 60, by: 60 };

  var ID = /^[\w-]{1,40}$/, XID = /^x-[\w-]{1,38}$/, HHID = /^(?:hh|ca)-[\w-]{1,60}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, REF = /^[A-Z]{3}-\d{4}-\d{4}$/;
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
  /* i18n-ignore-start: words visitors type (matched, never shown), not translated */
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
  /* i18n-ignore-end */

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
      deposit: num(b.deposit) ? b.deposit : 0, status: b.status, moved: b.moved === true, appt: XID.test(b.appt || "") ? b.appt : null };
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
      booking: cleanBooking(c.booking), msgs: c.msgs.slice(-W.LIMITS.msgs).map(cleanMsg).filter(Boolean),
      patient: ID.test(c.patient || "") ? c.patient : null, household: HHID.test(c.household || "") ? c.household.replace(/^hh-/, "ca-") : null, review: c.review === true };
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
  /* inside another page (the hub's live thumbnails): read only, never mark read or re-link */
  W.preview = function () { try { return !!(root.top && root.self && root.top !== root.self); } catch (e) { return true; } };
  var memory = [];   /* when storage is blocked (private mode), this page keeps its own copy */
  W.load = function (storage) {
    var s = ls(storage); if (!s) return memory.slice();
    try { return W.parse(s.getItem(W.KEY)); } catch (e) { return memory.slice(); }
  };
  W.save = function (storage, list) {
    var clean = (list || []).map(W.clean).filter(Boolean).sort(function (a, b) { return b.updated - a.updated; }).slice(0, W.LIMITS.convs);
    memory = clean.slice();
    var s = ls(storage); if (s && !(storage == null && W.preview())) { try { s.setItem(W.KEY, JSON.stringify(clean)); } catch (e) { /* full or blocked: memory only */ } }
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

  /* ---------- who is on this number (the website shows first names + relation only) ---------- */
  /* compound first names stay whole: "عبد الله", "عبد الرحمن", "أبو بكر" */
  W.firstName = function (s) { var w = String(s == null ? "" : s).trim().split(/\s+/); return (w[1] && /^(عبد|أبو|ابو|أبي|Abd|Abdel|Abdul|Abu|Abou)$/i.test(w[0]) ? w[0] + " " + w[1] : w[0]) || ""; };
  /* relation of a family member as the person on the number sees them ({ar, en}); D gives relName / relMirror */
  W.relFor = function (D, person, member, memberRel, personRel) {
    if (!D || !D.relName) return { ar: "", en: "" };
    if (person && member && person.id === member.id) return { ar: "انت", en: "You" };
    if (!personRel || personRel === "self") return D.relName(memberRel, member.sex);
    var m = D.relMirror ? D.relMirror(personRel, memberRel, member.sex) : null;      /* familyRels keys: spouse, child, father, mother, sibling */
    if (m === "child") return D.relName(member.sex === "F" ? "daughter" : "son", member.sex);
    if (m) return D.relName(m, member.sex);
    return D.relName(memberRel === "self" ? "self" : "other", member.sex);
  };
  /* found = TamargiStore.findHousehold(...) -> [{id, first:{ar,en}, rel:{ar,en}, sex, you}] the person on the number first.
     Only first names and relations: no file numbers, dates of birth or mobiles reach the public page. */
  W.familyChips = function (found, D) {
    if (!found || !found.members) return [];
    var person = found.person || found.primary, prel = null;
    found.members.forEach(function (m) { if (person && m.patient && m.patient.id === person.id) prel = m.rel; });
    var out = found.members.filter(function (m) { return m && m.patient; }).map(function (m) {
      var p = m.patient;
      return { id: p.id, first: { ar: W.firstName(p.ar), en: W.firstName(p.en || p.ar) }, rel: W.relFor(D, person, p, m.rel, prel), sex: p.sex === "F" ? "F" : "M", you: !!person && p.id === person.id };
    });
    return out.filter(function (x) { return x.you; }).concat(out.filter(function (x) { return !x.you; }));
  };

  /* ---------- the chat's time chips ----------
     slots = TamargiStore.slotsFor(...) -> up to max chips [{h, free, reason}]. Taken ones are KEPT (shown dimmed, not clickable);
     the whole day from its first start, so a booked morning is seen as booked, not hidden. */
  W.slotChips = function (slots, max) {
    /* the whole day from opening time (taken / leave slots stay in place, dimmed); max only guards against a broken list */
    var list = (slots || []).filter(function (s) { return s && num(s.h) && s.reason !== "past"; }), cap = max || 96;
    return list.slice(0, cap).map(function (s) { return { h: s.h, free: !!s.free, reason: s.free ? null : s.reason || "booked" }; });
  };
  /* leave inside a working window, for the day chip ("إجازة لحد ١٢"): the leave spans [{from, to, kind}] where kind is
     "all" (the whole window), "start" (from opening), "end" (to closing) or "mid". slots = slotsFor(...) of that window. */
  W.leaveSpans = function (slots, win, slotMin) {
    var step = num(slotMin) && slotMin > 0 ? slotMin / 60 : 0.25, eps = 1 / 120, out = [], cur = null;
    if (!win || !num(win.from) || !num(win.to)) return out;
    (slots || []).filter(function (s) { return s && num(s.h) && s.h >= win.from - eps && s.h < win.to - eps; })
      .sort(function (a, b) { return a.h - b.h; }).forEach(function (s) {
        if (s.reason === "leave") {
          if (cur && s.h <= cur.to + eps) cur.to = Math.min(win.to, s.h + step);
          else { cur = { from: s.h, to: Math.min(win.to, s.h + step) }; out.push(cur); }
        } else cur = null;
      });
    out.forEach(function (x) {
      var a = x.from <= win.from + eps, b = x.to >= win.to - eps;
      x.kind = a && b ? "all" : a ? "start" : b ? "end" : "mid";
    });
    return out;
  };
  /* the next question of the booking chat, from what is known so far (pure: the page renders it)
     d = {doctor, branch, vt, date, from|queueNo, mobile, otpOk, household (undefined = not looked up, null = new number),
          verified, patient, confirmed} */
  W.bookingPlan = function (d) {
    d = d || {};
    if (!d.doctor) return "doctor";
    if (!d.branch) return "branch";
    if (!d.vt) return "vt";
    if (!d.date) return "day";
    if (d.from == null && d.queueNo == null) return "time";
    if (!d.mobile) return "mobile";
    if (!d.otpOk) return "otp";
    if (d.household === undefined) return "lookup";
    if (d.household === null) return "owner";            /* a new number: the owner's family file first */
    if (!d.verified) return "dob";
    if (!d.patient) return "who";
    return d.confirmed ? "done" : "summary";
  };

  /* ---------- a bot booking as a calendar appointment (TamargiStore) ---------- */
  /* the patient a booking conversation is for. who = {patient} (already chosen in the chat) or {ar, sex, dob, rel} for a new file.
     Family of the mobile: a member with the same name (or the same first name, when only one has it) is that member; otherwise
     a new member (needs a date of birth). No family on the number: a new family with this person as the account holder.
     Never "the first patient with this phone". -> {ok, patient, household, created} | {ok:false, code:"need-dob"|"invalid"|"exists"} */
  W.pickPatient = function (conv, Store, who) {
    var c = W.clean(conv); if (!c || !Store || !Store.findHousehold) return { ok: false, code: "invalid" };
    who = who || {}; var D = Store.data ? Store.data() : null; if (!D) return { ok: false, code: "invalid" };
    function ok(p, created) { return { ok: true, patient: p.id, household: p.household || null, created: !!created }; }
    var want = who.patient || c.patient, p0 = want ? D.patient(want) : null;
    if (p0 && p0.org === c.org) return ok(p0);
    var f = Store.findHousehold(c.org, c.mobile), name = W.cleanText(who.ar || c.name, W.LIMITS.name), nn = norm(name);
    if (f && nn) {
      var same = f.members.filter(function (m) { return m.patient && norm(m.patient.ar) === nn; })[0];
      if (!same && !who.dob) {
        var byFirst = f.members.filter(function (m) { return m.patient && norm(W.firstName(m.patient.ar)) === norm(W.firstName(name)); });
        if (byFirst.length === 1) same = byFirst[0];
      }
      if (same) return ok(same.patient);
    }
    if (!who.dob) return { ok: false, code: "need-dob" };
    var meta = { source: who.source || "web", branch: c.branch, by: who.by || null };
    var fields = { ar: name, en: who.en || name, sex: who.sex || c.sex || "M", dob: who.dob };
    if (f) {
      fields.rel = who.rel || "other";
      var np = Store.addMember(f.household.id, fields, meta);
      return np ? ok(np, true) : { ok: false, code: "invalid" };
    }
    var r = Store.createHousehold(c.org, c.mobile, fields, meta);
    return r && r.ok ? ok(r.patient, true) : { ok: false, code: (r && r.code) || "invalid" };
  };
  W.apptIdOf = function (convId) { return "x-bw-" + String(convId).slice(4); };
  /* book the conversation's slot for its patient. Idempotent: the appointment id is "x-bw-<conv>".
     -> {ok, appt, patient, household} | {ok:false, code, reason?, appt?, patient?} (codes from Store.book, plus need-dob / invalid) */
  W.toQueue = function (conv, Store, who) {
    var c = W.clean(conv); if (!c || !c.booking || !c.doctor || !Store || !Store.book) return null;
    var D = Store.data ? Store.data() : null; if (!D) return null;
    var b = c.booking, have = D.by ? D.by("appointments", b.appt || W.apptIdOf(c.id)) : null;
    if (have) { var hp = D.patient(have.patient); return { ok: true, appt: have, patient: have.patient, household: hp ? hp.household || null : null, existing: true }; }
    var pk = W.pickPatient(c, Store, who); if (!pk.ok) return pk;
    who = who || {};
    var r = Store.book({ org: c.org, branch: c.branch, doctor: c.doctor, patient: pk.patient, date: b.date, from: b.from, visitType: b.visitType, mode: b.mode,
      session: b.session, service: b.service || undefined, source: who.source || "web", by: who.by || null, conv: c.id, id: W.apptIdOf(c.id), over: who.over === true,
      note: who.note || { ar: "حجز من مساعد صفحة العيادة", en: "Booked with the clinic page assistant" } });
    if (!r || !r.ok) return { ok: false, code: r ? r.code : "invalid", reason: r ? r.reason : null, appt: r ? r.appt || null : null, patient: pk.patient, household: pk.household };
    var a = r.appt;
    /* an evening number booked today: its approximate time is never before now (+ a quarter hour to get there) */
    if (a.mode === "period" && a.date === D.today && num(D.now) && a.from < D.now + 0.25 && Store.patch) {
      var eta = Math.ceil((D.now + 0.25) * 4) / 4; a = Store.patch(a.id, { from: eta }) || a;
    }
    return { ok: true, appt: a, patient: pk.patient, household: pk.household, created: pk.created };
  };
  /* the conversation after its booking: reference, appointment id, the exact time and the patient (validated copy) */
  W.withAppt = function (conv, appt, patient) {
    var c = JSON.parse(JSON.stringify(conv || {})); if (!c.booking || !appt) return W.clean(c);
    if (REF.test(appt.ref || "")) c.booking.ref = appt.ref;
    c.booking.appt = appt.id; c.booking.date = appt.date; c.booking.from = appt.from; c.booking.session = appt.session === "pm" ? "pm" : "am";
    if (appt.mode === "period") { c.booking.mode = "period"; c.booking.queueNo = appt.queueNo || appt.sessionNo || c.booking.queueNo; }
    if (num(appt.dur)) c.booking.dur = appt.dur;
    if (appt.status === "cancelled") c.booking.status = "cancelled";
    if (patient) { c.patient = patient.id; c.household = patient.household || null; if (patient.sex === "M" || patient.sex === "F") c.sex = patient.sex; }
    return W.clean(c);
  };
  /* keep every booking conversation of this browser and its appointment in step (idempotent):
     a conversation without its appointment is booked (family of the number, same name), a cancellation from the chat
     cancels it, and a change made at reception (moved / cancelled) reaches the conversation. -> number of changes */
  W.syncQueue = function (D, Store, storage) {
    if (!D || !Store || !Store.book) return 0;
    var list = W.load(storage), n = 0, dirty = false;
    list.forEach(function (c) {
      if (c.kind !== "booking" || !c.booking || !c.doctor || !D.doctor(c.doctor) || !D.branch(c.branch)) return;
      var b = c.booking, a = D.by("appointments", b.appt || W.apptIdOf(c.id));
      if (!a) {
        if (b.status === "cancelled") return;
        var q = W.toQueue(c, Store, {}); if (!q || !q.ok) return;
        a = q.appt; n++;
      }
      var p = D.patient(a.patient);
      if (b.appt !== a.id || c.patient !== a.patient) { b.appt = a.id; c.patient = a.patient; c.household = p ? p.household || null : null; dirty = true; }
      if (REF.test(a.ref || "") && b.ref !== a.ref) { b.ref = a.ref; dirty = true; }
      if (b.status === "cancelled" && a.status !== "cancelled") { Store.cancel(a.id, { reason: { ar: "العميل لغى من مساعد الصفحة", en: "Cancelled by the customer with the page assistant" } }); n++; }
      else if (a.status === "cancelled" && b.status !== "cancelled") { b.status = "cancelled"; c.st = "cancelled"; dirty = true; n++; }
      else if (a.date !== b.date || Math.abs(a.from - b.from) > 1e-6) { b.date = a.date; b.from = a.from; b.moved = true; dirty = true; n++; }
    });
    if (dirty) W.save(storage, list);
    return n;
  };

  root.TamargiWebChat = W;
  /* in the browser: link this browser's bot bookings and their appointments (TamargiStore) before the shell indexes ids */
  if (root.document && root.TamargiData && root.TamargiStore && root.TamargiStore.book) {
    if (!W.preview()) try { W.syncQueue(root.TamargiData, root.TamargiStore); } catch (e) { /* the screens still work without them */ }
  }
  if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);
