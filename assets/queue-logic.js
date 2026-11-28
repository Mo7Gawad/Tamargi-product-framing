/* =====================================================================
   Tamargi prototype — queue-logic.js  (window.TamargiQueue)
   Pure reception logic shared by the live queue, quick register, patient search,
   the appointments calendar and the booking screen. No DOM.
     order(items, {every, manual})        live queue order: called, urgent, then one priority
                                          patient (elderly / pregnant / child) after every `every` normal
     move / skip / noShow / arrive         manual moves with a reason, "not ready" skip, no-show to the end,
                                          late arrival re-queued at the end
     transfer(a, to)                       move to another doctor, keeping the arrival time
     waits(ordered, opts)                  expected minutes per patient
     canOverbook(session, {reason, role})  booking over the session limit needs a reason + permission
     slots(windows, booked, dur, opts)     free start times for a visit type's duration
     conflict(booked, h, dur, ignoreId)    first booking that overlaps a time range
     sessionTicket(session, avgMin)        "number 5 in the evening session" + expected time
     nid(text, todayIso)                   Egyptian 14-digit national ID check -> birth date, sex, governorate
     mobile / norm / dupByName / byMobile  phone and Arabic-name helpers for duplicate checks
     waLink(phone, text)                   wa.me link with prefilled text
     store                                 validated sessionStorage overlay (new patients, bookings,
                                          queue changes) shared by the reception screens
   ===================================================================== */
(function (root) {
  "use strict";

  var LIVE = { waiting: 1, arrived: 1, called: 1 };
  var PRIORITY = { elderly: 1, pregnant: 1, child: 1 };
  var PRIORITY_IDS = ["normal", "urgent", "elderly", "pregnant", "child"];
  var STATUSES = ["booked", "confirmed", "arrived", "waiting", "called", "inroom", "done", "left", "noshow", "cancelled"];
  var VISIT_TYPES = ["new", "followup", "urgent", "home", "procedure"];
  var OVERBOOK_ROLES = { all: 1, owner: 1, manager: 1, doctor: 1 };
  var EPS = 1e-6;

  function num(x) { return typeof x === "number" && isFinite(x); }
  /* arrival key used for ordering: explicit re-queue key, else arrival time, else booked time */
  function key(a) {
    if (num(a.qk)) return a.qk;
    if (a.t && num(a.t.arrived)) return a.t.arrived;
    if (num(a.at)) return a.at;
    return num(a.from) ? a.from : 0;
  }
  function byKey(x, y) { return key(x) - key(y) || (x.queueNo || 0) - (y.queueNo || 0) || (x.id < y.id ? -1 : 1); }
  function isLive(a) { return !!LIVE[a.status]; }
  function klass(a) { return a.status === "called" ? "called" : a.priority === "urgent" ? "urgent" : PRIORITY[a.priority] ? "priority" : "normal"; }

  /* Live order. items: any appointments (non-live are ignored).
     opts.every (default 2): one priority patient after every `every` normal patients; the first waiting
     priority patient goes first. opts.manual: ids in a hand-arranged order (kept for the ids still live). */
  function order(items, opts) {
    opts = opts || {};
    var every = opts.every == null ? 2 : Math.max(0, opts.every | 0);
    var live = (items || []).filter(isLive);
    var called = live.filter(function (a) { return a.status === "called"; }).sort(byKey);
    var rest = live.filter(function (a) { return a.status !== "called"; });
    var out = called.slice();
    if (opts.manual && opts.manual.length) {
      var ids = {}; rest.forEach(function (a) { ids[a.id] = a; });
      opts.manual.forEach(function (id) { if (ids[id]) { out.push(ids[id]); delete ids[id]; } });
      rest = rest.filter(function (a) { return ids[a.id]; });
    }
    var urgent = rest.filter(function (a) { return a.priority === "urgent"; }).sort(byKey);
    var pri = rest.filter(function (a) { return PRIORITY[a.priority]; }).sort(byKey);
    var normal = rest.filter(function (a) { return a.priority !== "urgent" && !PRIORITY[a.priority]; }).sort(byKey);
    out = out.concat(urgent);
    var since = every;   /* so the first waiting priority patient goes first */
    while (pri.length || normal.length) {
      if (pri.length && (since >= every || !normal.length)) { out.push(pri.shift()); since = 0; }
      else { out.push(normal.shift()); since++; }
    }
    return out;
  }
  /* why a patient sits where he is (for the small label on the card) */
  function why(a, manualIds) {
    if (a.status === "called") return "called";
    if (manualIds && manualIds.indexOf(a.id) > -1) return "manual";
    if (a.requeued) return "late";
    return klass(a);
  }
  function ids(list) { return list.map(function (a) { return a.id; }); }
  /* move one id up (-1) or down (+1) by `by` places; returns a new array */
  function move(list, id, dir, by) {
    var a = list.slice(), i = a.indexOf(id); if (i < 0) return a;
    var j = Math.max(0, Math.min(a.length - 1, i + (dir < 0 ? -1 : 1) * (by || 1)));
    a.splice(i, 1); a.splice(j, 0, id);
    return a;
  }
  /* "not ready" (e.g. still at the lab): goes back `n` places (default 2), skipped counter + 1 */
  function skip(list, id, n) { return move(list, id, 1, n == null ? 2 : n); }

  /* next re-queue key: after everyone who is live now */
  function endKey(items, now) {
    var m = num(now) ? now : 0;
    (items || []).forEach(function (a) { if (isLive(a)) m = Math.max(m, key(a) + 0.001); });
    return Math.round(m * 1000) / 1000;
  }
  /* called and did not answer: no-show, out of the line (kept in the day log) */
  function noShow(a) { a.status = "noshow"; a.skipped = (a.skipped || 0) + 1; delete a.qk; return a; }
  /* a no-show (or a patient who left) arrives later: back in the line, at the end, with a "late" chip */
  function arrive(a, items, now) {
    var late = num(a.from) && num(now) ? Math.max(0, Math.round((now - a.from) * 60)) : 0;
    a.qk = endKey((items || []).filter(function (x) { return x !== a; }), now);
    a.status = "waiting"; a.requeued = true;
    if (late > 10) a.late = late;
    return a;
  }
  /* move to another doctor in the same branch. Keeps the arrival time (so he keeps his place by time),
     takes a ticket in the new doctor's line and records the fee difference for the cashier. */
  function transfer(a, to) {
    var keep = key(a);
    var out = { transferredFrom: a.doctor, doctor: to.doctor, room: to.room || null, queueNo: to.queueNo || a.queueNo, qk: keep,
      feeDiff: num(to.feeTo) && num(to.feeFrom) ? to.feeTo - to.feeFrom : 0 };
    for (var k in out) a[k] = out[k];
    if (a.status === "called") a.status = "waiting";
    return a;
  }
  /* expected minutes for each ordered patient: what is left in the room, then everyone ahead.
     opts.minsOf(a) -> visit minutes; opts.inroom: [{min, elapsed}] */
  function waits(ordered, opts) {
    opts = opts || {};
    var minsOf = opts.minsOf || function (a) { return a.dur || 15; };
    var t = 0, out = {};
    (opts.inroom || []).forEach(function (r) { t += Math.max(2, Math.round((r.min || 0) - (r.elapsed || 0))); });
    (ordered || []).forEach(function (a) { out[a.id] = Math.round(t); t += minsOf(a); });
    return out;
  }

  /* booking over the session limit. session: {limit, booked}; o: {reason, role}.
     -> {ok, code: "free"|"needs-reason"|"needs-permission"|"over", over} */
  function canOverbook(session, o) {
    o = o || {};
    var lim = session && num(session.limit) ? session.limit : Infinity, booked = session && num(session.booked) ? session.booked : 0;
    if (booked < lim) return { ok: true, code: "free", over: 0 };
    var over = booked - lim + 1;
    if (!o.reason || !String(o.reason).trim()) return { ok: false, code: "needs-reason", over: over };
    if (!OVERBOOK_ROLES[o.role]) return { ok: false, code: "needs-permission", over: over };
    return { ok: true, code: "over", over: over };
  }

  /* first booking that overlaps [h, h + dur) (hours / minutes), ignoring one id */
  function conflict(booked, h, dur, ignoreId) {
    var end = h + dur / 60;
    var hit = (booked || []).filter(function (b) {
      if (b.id === ignoreId) return false;
      var bs = b.from, be = b.from + (b.min || 0) / 60;
      return bs < end - EPS && be > h + EPS;
    })[0];
    return hit ? hit.id : null;
  }
  /* start times for a visit of `dur` minutes inside working windows, `step` minutes apart (default dur).
     opts.now (hours) marks past starts. -> [{h, free, conflict, past, window}] */
  function slots(windows, booked, dur, opts) {
    opts = opts || {};
    var step = opts.step || dur, out = [];
    (windows || []).forEach(function (w, wi) {
      var m0 = Math.round(w.from * 60), m1 = Math.round(w.to * 60);
      for (var m = m0; m + dur <= m1; m += step) {
        var h = m / 60, c = conflict(booked, h, dur, opts.ignore);
        var past = num(opts.now) && h < opts.now - EPS;
        out.push({ h: h, free: !c && !past, conflict: c, past: past, window: wi });
      }
    });
    return out;
  }
  /* booking by session number: the next number and its expected time */
  function sessionTicket(session, avgMin) {
    var n = (session.booked || 0) + 1, m = avgMin || 15;
    var eta = Math.min(session.to - m / 60, session.from + (n - 1) * m / 60);
    return { n: n, eta: Math.round(Math.max(session.from, eta) * 4) / 4, over: num(session.limit) ? n > session.limit : false };
  }

  /* ---------- people: phones, names, national ID ---------- */
  function digits(s) { return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).replace(/\D/g, ""); }
  /* Egyptian mobile: 11 digits 010/011/012/015 (also accepts +20 / 0020) -> "01xxxxxxxxx" or null */
  function mobile(s) {
    var d = digits(s);
    if (/^0020/.test(d)) d = "0" + d.slice(4); else if (/^20/.test(d) && d.length === 12) d = "0" + d.slice(2);
    return /^01[0125]\d{8}$/.test(d) ? d : null;
  }
  function norm(s) {
    return String(s == null ? "" : s).replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/[ىئ]/g, "ي").replace(/ؤ/g, "و")
      .replace(/[ً-ْـ]/g, "").replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/عبد\s+/g, "عبد").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function birthYear(p, todayIso) {
    if (p.dob) return +String(p.dob).slice(0, 4);
    if (num(p.age) && todayIso) return +todayIso.slice(0, 4) - p.age;
    return null;
  }
  /* same name (first + last name or the full name) and the same birth year */
  function dupByName(patients, name, year, todayIso) {
    var q = norm(name).split(" "); if (q.length < 2) return [];
    var first = q[0], last = q[q.length - 1];
    return (patients || []).filter(function (p) {
      var w = norm(p.ar).split(" "), en = norm(p.en).split(" ");
      var hit = norm(p.ar) === q.join(" ") || (w[0] === first && w[w.length - 1] === last) || (en[0] === first && en[en.length - 1] === last);
      if (!hit) return false;
      var y = birthYear(p, todayIso);
      return !year || y == null || Math.abs(y - year) <= 1;
    });
  }
  function byMobile(patients, m) {
    var d = mobile(m); if (!d) return [];
    return (patients || []).filter(function (p) { return !p.noMobile && digits(p.phone) === d; });
  }

  /* governorate codes (digits 8-9) of the Egyptian national ID */
  var GOV = {
    "01": ["القاهرة", "Cairo"], "02": ["الإسكندرية", "Alexandria"], "03": ["بورسعيد", "Port Said"], "04": ["السويس", "Suez"],
    "11": ["دمياط", "Damietta"], "12": ["الدقهلية", "Dakahlia"], "13": ["الشرقية", "Sharqia"], "14": ["القليوبية", "Qalyubia"],
    "15": ["كفر الشيخ", "Kafr El-Sheikh"], "16": ["الغربية", "Gharbia"], "17": ["المنوفية", "Monufia"], "18": ["البحيرة", "Beheira"],
    "19": ["الإسماعيلية", "Ismailia"], "21": ["الجيزة", "Giza"], "22": ["بني سويف", "Beni Suef"], "23": ["الفيوم", "Fayoum"],
    "24": ["المنيا", "Minya"], "25": ["أسيوط", "Asyut"], "26": ["سوهاج", "Sohag"], "27": ["قنا", "Qena"], "28": ["أسوان", "Aswan"],
    "29": ["الأقصر", "Luxor"], "31": ["البحر الأحمر", "Red Sea"], "32": ["الوادي الجديد", "New Valley"], "33": ["مطروح", "Matrouh"],
    "34": ["شمال سيناء", "North Sinai"], "35": ["جنوب سيناء", "South Sinai"], "88": ["مولود خارج مصر", "Born abroad"]
  };
  function pad2(x) { return (x < 10 ? "0" : "") + x; }
  /* Egyptian national ID: C YYMMDD GG SSSS K (14 digits). C = 2 (1900s) or 3 (2000s), GG = governorate,
     digit 13 odd = male, even = female. -> {ok, code, partial, dob, sex, gov, govName} */
  function nid(text, todayIso) {
    var d = digits(text);
    if (!d) return { ok: true, code: "empty", empty: true };
    if (d.length < 14) return { ok: false, code: "short", partial: true, left: 14 - d.length };
    if (d.length > 14) return { ok: false, code: "long" };
    var c = d[0] === "2" ? 1900 : d[0] === "3" ? 2000 : 0;
    if (!c) return { ok: false, code: "century" };
    var y = c + +d.slice(1, 3), m = +d.slice(3, 5), day = +d.slice(5, 7);
    var dt = new Date(Date.UTC(y, m - 1, day));
    if (m < 1 || m > 12 || dt.getUTCDate() !== day || dt.getUTCMonth() !== m - 1) return { ok: false, code: "date" };
    var dob = y + "-" + pad2(m) + "-" + pad2(day);
    if (todayIso && dob > todayIso) return { ok: false, code: "future" };
    var g = d.slice(7, 9);
    if (!GOV[g]) return { ok: false, code: "gov" };
    return { ok: true, code: "ok", dob: dob, sex: +d[12] % 2 === 1 ? "M" : "F", gov: g, govName: GOV[g] };
  }
  /* does the NID agree with a typed birth date / sex? */
  function nidMatches(n, dob, sex) {
    if (!n || !n.ok || n.empty) return true;
    return (!dob || dob === n.dob) && (!sex || sex === n.sex);
  }
  /* "م. ع." style initials for the waiting-room screen (no names on a public screen) */
  function initials(name) {
    var w = String(name || "").replace(/^(د\.|Dr\.)\s*/, "").split(/\s+/).filter(Boolean);
    if (!w.length) return "";
    var a = w[0].charAt(0), b = w.length > 1 ? w[w.length - 1].charAt(0) : "";
    return a + "." + (b ? " " + b + "." : "");
  }
  /* wa.me link: Egyptian 01xxxxxxxxx -> 201xxxxxxxxx */
  function waLink(phone, text) {
    var m = mobile(phone);
    return "https://wa.me/" + (m ? "2" + m : "") + (text ? "?text=" + encodeURIComponent(text) : "");
  }

  /* ---------- session overlay (sessionStorage "tamargi.reception") ----------
     New patients, family links, bookings, waitlist changes and queue changes made on the reception screens,
     so the queue, calendar, booking and search show the same day. Validated on read; never trusted beyond
     this shape. */
  var KEY = "tamargi.reception";
  var ID = /^[\w-]{1,40}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
  function str(x, max) { return typeof x === "string" && x.length <= (max || 120); }
  function q2(x) { return x && str(x.ar, 240) && str(x.en, 240); }
  var PATCH = {
    status: function (v) { return STATUSES.indexOf(v) > -1; }, priority: function (v) { return PRIORITY_IDS.indexOf(v) > -1; },
    visitType: function (v) { return VISIT_TYPES.indexOf(v) > -1; }, session: function (v) { return v === "am" || v === "pm"; },
    doctor: function (v) { return ID.test(v); }, room: function (v) { return v === null || ID.test(v); }, branch: function (v) { return ID.test(v); },
    transferredFrom: function (v) { return v === null || ID.test(v); }, date: function (v) { return DATE.test(v); },
    from: num, dur: num, queueNo: function (v) { return v === null || num(v); }, qk: function (v) { return v === null || num(v); },
    late: num, skipped: num, feeDiff: num, sessionNo: function (v) { return v === null || num(v); },
    requeued: function (v) { return typeof v === "boolean"; }, unpaid: function (v) { return typeof v === "boolean"; }, confirmSent: function (v) { return typeof v === "boolean"; },
    note: function (v) { return v === null || q2(v); }, reason: function (v) { return v === null || q2(v); },
    deposit: function (v) { return v === null || (v && num(v.amount) && (v.method === "cash" || v.method === "instapay") && (v.ref == null || str(v.ref, 40))); },
    over: function (v) { return typeof v === "boolean"; }, provisional: function (v) { return typeof v === "boolean"; },
    t: function (v) { return v === null || (v && typeof v === "object" && ["arrived", "called", "inroom", "done"].every(function (k) { return v[k] == null || num(v[k]); })); }
  };
  function cleanPatch(p) {
    var o = {}; if (!p || typeof p !== "object") return o;
    Object.keys(p).forEach(function (k) { if (PATCH[k] && PATCH[k](p[k])) o[k] = p[k]; });
    return o;
  }
  function validAppt(a) {
    return a && ID.test(a.id) && /^x-/.test(a.id) && ID.test(a.org) && ID.test(a.branch) && ID.test(a.doctor) && ID.test(a.patient) &&
      DATE.test(a.date) && num(a.from) && STATUSES.indexOf(a.status) > -1 && (a.service == null || ID.test(a.service));
  }
  function validPatient(p) {
    return p && ID.test(p.id) && /^x-/.test(p.id) && ID.test(p.org) && str(p.ar, 120) && str(p.en, 120) && (p.sex === "M" || p.sex === "F") &&
      (p.phone === "" || str(p.phone, 20)) && str(p.fileNo, 10) && ID.test(p.regBranch) && (p.dob == null || DATE.test(p.dob)) &&
      (p.nationalId == null || /^\d{14}$/.test(p.nationalId)) && (p.contactVia == null || ID.test(p.contactVia));
  }
  function validLink(l) { return l && ID.test(l.a) && ID.test(l.b) && ID.test(l.relAB) && ID.test(l.relBA); }
  function validWait(w) { return w && ID.test(w.id) && ID.test(w.org) && ID.test(w.branch) && ID.test(w.doctor) && ID.test(w.patient) && DATE.test(w.date) && (w.session === "am" || w.session === "pm"); }
  function empty() { return { v: 1, patients: [], links: [], appts: [], patch: {}, waitAdd: [], waitDel: [] }; }
  /* parse + validate a stored overlay */
  function parse(text) {
    var o; try { o = JSON.parse(text || "null"); } catch (e) { return empty(); }
    var s = empty(); if (!o || typeof o !== "object" || o.v !== 1) return s;
    var P = [], seen = {};
    (Array.isArray(o.patients) ? o.patients : []).slice(0, 50).forEach(function (p) {
      if (!validPatient(p) || seen[p.id]) return; seen[p.id] = 1;
      P.push({ id: p.id, org: p.org, fileNo: p.fileNo, ar: p.ar, en: p.en, sex: p.sex, dob: p.dob || null, age: num(p.age) ? p.age : 0, phone: p.phone, regBranch: p.regBranch,
        allergies: [], chronic: [], debt: 0, deposit: 0, child: !!p.child, noMobile: !!p.noMobile, contactVia: p.contactVia || null, nationalId: p.nationalId || null,
        payer: p.payer && ID.test(p.payer.id) && str(p.payer.memberNo || "", 30) ? { id: p.payer.id, memberNo: p.payer.memberNo || "", validTo: DATE.test(p.payer.validTo) ? p.payer.validTo : null, relation: ID.test(p.payer.relation || "") ? p.payer.relation : "self" } : null,
        activeMeds: [], family: [], area: q2(p.area) ? { ar: p.area.ar, en: p.area.en } : null, x: true });
    });
    s.patients = P;
    s.links = (Array.isArray(o.links) ? o.links : []).filter(validLink).slice(0, 50).map(function (l) { return { a: l.a, b: l.b, relAB: l.relAB, relBA: l.relBA }; });
    var A = [], seenA = {};
    (Array.isArray(o.appts) ? o.appts : []).slice(0, 80).forEach(function (a) {
      if (!validAppt(a) || seenA[a.id]) return; seenA[a.id] = 1;
      var r = { id: a.id, org: a.org, branch: a.branch, doctor: a.doctor, patient: a.patient, date: a.date, from: a.from, status: a.status, service: a.service || null,
        room: ID.test(a.room || "") ? a.room : null, dur: num(a.dur) ? a.dur : 15, source: ["phone", "whatsapp", "walkin", "online"].indexOf(a.source) > -1 ? a.source : "phone", x: true };
      var pt = cleanPatch(a); for (var k in pt) r[k] = pt[k];
      A.push(r);
    });
    s.appts = A;
    if (o.patch && typeof o.patch === "object") Object.keys(o.patch).slice(0, 200).forEach(function (id) { if (ID.test(id)) { var c = cleanPatch(o.patch[id]); if (Object.keys(c).length) s.patch[id] = c; } });
    s.waitAdd = (Array.isArray(o.waitAdd) ? o.waitAdd : []).filter(validWait).slice(0, 30).map(function (w) { return { id: w.id, org: w.org, branch: w.branch, doctor: w.doctor, patient: w.patient, date: w.date, session: w.session, note: q2(w.note) ? w.note : null, added: DATE.test(w.added) ? w.added : w.date }; });
    s.waitDel = (Array.isArray(o.waitDel) ? o.waitDel : []).filter(function (x) { return ID.test(x); }).slice(0, 30);
    return s;
  }
  /* apply an overlay to the dataset (call before anything looks records up by id) */
  function apply(D, s) {
    if (!D || !s) return D;
    function has(coll, id) { return (D[coll] || []).some(function (r) { return r.id === id; }); }
    s.patients.forEach(function (p) { if (D.org && D.org(p.org) && !has("patients", p.id)) D.patients.push(p); });
    s.links.forEach(function (l) {
      var a = D.patients.filter(function (p) { return p.id === l.a; })[0], b = D.patients.filter(function (p) { return p.id === l.b; })[0];
      if (!a || !b || a.org !== b.org) return;
      a.family = a.family || []; b.family = b.family || [];
      if (!a.family.some(function (f) { return f.patient === b.id; })) a.family.push({ patient: b.id, rel: l.relAB });
      if (!b.family.some(function (f) { return f.patient === a.id; })) b.family.push({ patient: a.id, rel: l.relBA });
    });
    s.appts.forEach(function (a) {
      if (has("appointments", a.id) || !has("patients", a.patient) || !has("doctors", a.doctor)) return;
      a.priority = a.priority || "normal"; a.visitType = a.visitType || "new"; a.note = a.note || null; a.deposit = a.deposit || null;
      a.late = a.late || 0; a.skipped = a.skipped || 0; a.transferredFrom = a.transferredFrom || null;
      D.appointments.push(a);
    });
    Object.keys(s.patch).forEach(function (id) {
      var a = D.appointments.filter(function (x) { return x.id === id; })[0]; if (!a) return;
      var p = s.patch[id]; for (var k in p) a[k] = p[k];
    });
    if (D.waitlist) {
      s.waitAdd.forEach(function (w) { if (!D.waitlist.some(function (x) { return x.id === w.id; })) D.waitlist.push(w); });
      s.waitDel.forEach(function (id) { for (var i = D.waitlist.length - 1; i >= 0; i--) if (D.waitlist[i].id === id) D.waitlist.splice(i, 1); });
    }
    return D;
  }
  var store = (function () {
    var cur = empty(), D = null;
    function ss() { try { return root.sessionStorage || null; } catch (e) { return null; } }
    function read() { var s = ss(); if (!s) return cur; try { return parse(s.getItem(KEY)); } catch (e) { return cur; } }
    function write() { var s = ss(); if (!s) return; try { s.setItem(KEY, JSON.stringify(cur)); } catch (e) { /* private mode: this page only */ } }
    return {
      KEY: KEY,
      load: function (data) { D = data; cur = read(); apply(D, cur); return cur; },
      state: function () { return cur; },
      /* assign fields to an appointment and remember them */
      patch: function (a, fields) {
        var c = cleanPatch(fields); for (var k in c) a[k] = c[k];
        if (/^x-/.test(a.id)) { var n = cur.appts.filter(function (x) { return x.id === a.id; })[0]; if (n) for (var k2 in c) n[k2] = c[k2]; }
        else { var p = cur.patch[a.id] || {}; for (var k3 in c) p[k3] = c[k3]; cur.patch[a.id] = p; }
        write(); return a;
      },
      addAppt: function (a) { if (!validAppt(a)) return null; if (D) D.appointments.push(a); cur.appts.push(a); write(); return a; },
      addPatient: function (p) { if (!validPatient(p)) return null; if (D) D.patients.push(p); cur.patients.push(p); write(); return p; },
      link: function (a, b, relAB, relBA) { var l = { a: a, b: b, relAB: relAB, relBA: relBA }; if (!validLink(l)) return false; cur.links.push(l); if (D) apply(D, { patients: [], links: [l], appts: [], patch: {}, waitAdd: [], waitDel: [] }); write(); return true; },
      addWait: function (w) { if (!validWait(w)) return null; if (D && D.waitlist) D.waitlist.push(w); cur.waitAdd.push(w); write(); return w; },
      removeWait: function (id) { if (!ID.test(id)) return; cur.waitDel.push(id); cur.waitAdd = cur.waitAdd.filter(function (w) { return w.id !== id; }); if (D && D.waitlist) for (var i = D.waitlist.length - 1; i >= 0; i--) if (D.waitlist[i].id === id) D.waitlist.splice(i, 1); write(); },
      clear: function () { cur = empty(); var s = ss(); if (s) try { s.removeItem(KEY); } catch (e) { /* ignore */ } }
    };
  })();

  var API = {
    LIVE: LIVE, PRIORITY: PRIORITY, PRIORITY_IDS: PRIORITY_IDS, GOV: GOV, OVERBOOK_ROLES: OVERBOOK_ROLES,
    key: key, isLive: isLive, klass: klass, order: order, why: why, ids: ids, move: move, skip: skip, endKey: endKey,
    noShow: noShow, arrive: arrive, transfer: transfer, waits: waits, canOverbook: canOverbook, conflict: conflict,
    slots: slots, sessionTicket: sessionTicket, digits: digits, mobile: mobile, norm: norm, birthYear: birthYear,
    dupByName: dupByName, byMobile: byMobile, nid: nid, nidMatches: nidMatches, initials: initials, waLink: waLink,
    parse: parse, apply: apply, cleanPatch: cleanPatch, store: store
  };
  root.TamargiQueue = API;
  /* in the browser, apply this tab's reception changes right after demo-data.js (before the shell indexes ids) */
  if (root.TamargiData && root.document) store.load(root.TamargiData);
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
