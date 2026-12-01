/* =====================================================================
   Tamargi prototype — queue-logic.js  (window.TamargiQueue)
   Pure reception logic shared by the live queue, quick register, patient search,
   the appointments calendar and the booking screen. No DOM.
     order(items, {every, manual, priority, cats})
                                          live queue order: called, urgent, then (when the priority rule is on)
                                          one priority patient (elderly / pregnant / child) after every `every` normal;
                                          priority: false = plain arrival order after urgent
     handover(items, next, now)            one patient in a doctor's room at a time: who must be marked finished
     prefs                                 the reception user's own priority-order preference (off by default)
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
     store                                 adapter over TamargiStore (new patients, bookings, queue changes),
                                          shared by every screen and tab
   ===================================================================== */
(function (root) {
  "use strict";

  var LIVE = { waiting: 1, arrived: 1, called: 1 };
  var PRIORITY = { elderly: 1, pregnant: 1, child: 1 };
  var PRIORITY_IDS = ["normal", "urgent", "elderly", "pregnant", "child"];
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
    /* which categories count as priority: none when the rule is off, else the chosen ones (default all three) */
    var cats = {};
    if (opts.priority !== false) (opts.cats || ["elderly", "pregnant", "child"]).forEach(function (c) { if (PRIORITY[c]) cats[c] = 1; });
    function isPri(a) { return !!cats[a.priority]; }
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
    var pri = rest.filter(isPri).sort(byKey);
    var normal = rest.filter(function (a) { return a.priority !== "urgent" && !isPri(a); }).sort(byKey);
    out = out.concat(urgent);
    var since = every;   /* so the first waiting priority patient goes first */
    while (pri.length || normal.length) {
      if (pri.length && (since >= every || !normal.length)) { out.push(pri.shift()); since = 0; }
      else { out.push(normal.shift()); since++; }
    }
    return out;
  }
  /* why a patient sits where he is (for the small label on the card). opts: the same {priority, cats} as order() */
  function why(a, manualIds, opts) {
    if (a.status === "called") return "called";
    if (manualIds && manualIds.indexOf(a.id) > -1) return "manual";
    if (a.requeued) return "late";
    var k = klass(a);
    if (k === "priority" && opts && (opts.priority === false || (opts.cats && opts.cats.indexOf(a.priority) < 0))) return "normal";
    return k;
  }

  /* ---------- one patient in a doctor's room at a time ----------
     handover(items, next, now): calling (or sending in) `next` finishes whoever is still "in the room" with the same
     doctor on the same day. -> [{a, before: {status, t}, after: {status: "done", t}}]; apply `after`, undo with `before`.
     The finished visit then shows as "waiting to pay" when it still owes, else as done. */
  function copyT(t) { var o = {}; if (t) for (var k in t) o[k] = t[k]; return o; }
  function inRoom(items, doctor, date, exceptId) {
    return (items || []).filter(function (x) { return x.status === "inroom" && x.doctor === doctor && (!date || !x.date || x.date === date) && x.id !== exceptId; });
  }
  function finish(a, now) { var t = copyT(a.t); t.done = num(now) ? now : t.done; return { status: "done", t: t }; }
  function handover(items, next, now) {
    if (!next) return [];
    return inRoom(items, next.doctor, next.date, next.id).map(function (x) {
      return { a: x, before: { status: x.status, t: copyT(x.t) }, after: finish(x, now) };
    });
  }

  /* ---------- the reception user's priority-order preference ----------
     Saved per user (staff id, else role) through a key/value store with get/set (TamargiStore.kv: localStorage).
     Off by default. {on, every (1-4 normal patients between two priority ones), cats (elderly / pregnant / child)}.
     The rule in effect at a branch is also published (queueRule.<branch>) so the doctor's screen orders the same way. */
  var PREF_CATS = ["elderly", "pregnant", "child"];
  var PREF_DEFAULT = { on: false, every: 2, cats: PREF_CATS.slice() };
  function safeId(x) { return String(x == null ? "" : x).replace(/[^\w-]/g, "").slice(0, 40) || "anon"; }
  function cleanPref(p) {
    p = p && typeof p === "object" ? p : {};
    var every = Math.round(+p.every);
    var cats = p.cats instanceof Array ? PREF_CATS.filter(function (c) { return p.cats.indexOf(c) > -1; }) : PREF_CATS.slice();
    return { on: p.on === true, every: every >= 1 && every <= 4 ? every : PREF_DEFAULT.every, cats: cats };
  }
  function orderOpts(pref) { var c = cleanPref(pref); return { priority: c.on && c.cats.length > 0, every: c.every, cats: c.cats }; }
  var prefs = {
    CATS: PREF_CATS, DEFAULT: PREF_DEFAULT, clean: cleanPref, opts: orderOpts,
    key: function (user) { return "tamargi.queuePref." + safeId(user); },
    ruleKey: function (branch) { return "tamargi.queueRule." + safeId(branch); },
    load: function (kv, user) { var v = null; try { v = kv && kv.get ? kv.get(prefs.key(user)) : null; } catch (e) { v = null; } return cleanPref(v); },
    save: function (kv, user, pref, branch) {
      var c = cleanPref(pref);
      try { if (kv && kv.set) { kv.set(prefs.key(user), c); if (branch) kv.set(prefs.ruleKey(branch), c); } } catch (e) { /* private mode: kept for this visit only */ }
      return c;
    },
    publish: function (kv, branch, pref) { try { if (kv && kv.set && branch) kv.set(prefs.ruleKey(branch), cleanPref(pref)); } catch (e) { /* ignore */ } },
    /* the rule the doctor's screen follows at a branch (off until a reception user turns it on) */
    rule: function (kv, branch) { var v = null; try { v = kv && kv.get ? kv.get(prefs.ruleKey(branch)) : null; } catch (e) { v = null; } return cleanPref(v); }
  };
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
    return "https://wa.me/" + (m ? "2" + m : "") + (text ? "?text=" + encodeURIComponent(typeof window !== "undefined" && window.TamargiMsa ? window.TamargiMsa.patient(text) : text) : "");
  }

  /* ---------- the reception screens' store: a thin adapter over TamargiStore (assets/patient-store.js) ----------
     Same calls as before (load, state, patch, addAppt, addPatient, link, addWait, removeWait, clear), but every
     record now lives in the one shared store (localStorage "tamargi.demo"), so a patient or booking made here is
     in every screen and every tab. parse / apply / cleanPatch keep reading the older sessionStorage overlay (v1)
     that TamargiStore imports once. Without TamargiStore (a page or test that does not load it) the calls still
     work on this page's dataset in memory. */
  function TS() { return root.TamargiStore || null; }
  var memD = null, memState = { v: 1, patients: [], links: [], appts: [], patch: {}, waitAdd: [], waitDel: [] };
  function memHas(coll, id) { return !!memD && (memD[coll] || []).some(function (r) { return r.id === id; }); }
  function memIdx() { if (memD && memD.reindex) memD.reindex(); }
  var store = {
    KEY: "tamargi.demo",
    load: function (data) { var S = TS(); memD = data; if (S) { S.attach(data); return S.state(); } return memState; },
    state: function () { var S = TS(); return S ? S.state() : memState; },
    /* assign fields to an appointment (validated) and remember them */
    patch: function (a, fields) {
      var S = TS(), c = S ? S.cleanPatch(fields) : (fields || {});
      for (var k in c) a[k] = c[k];
      if (S && a && a.id) S.patch(a.id, c);
      return a;
    },
    addAppt: function (a) {
      var S = TS();
      if (S) return S.addAppt(a, a) ? a : null;
      if (!a || typeof a.id !== "string" || a.id.indexOf("x-") !== 0 || memHas("appointments", a.id)) return null;
      if (memD) { memD.appointments.push(a); memIdx(); } memState.appts.push(a); return a;
    },
    addPatient: function (p) {
      var S = TS();
      if (S) return S.addPatient(p, p) ? p : null;
      if (!p || typeof p.id !== "string" || p.id.indexOf("x-") !== 0 || memHas("patients", p.id)) return null;
      p.allergies = p.allergies || []; p.chronic = p.chronic || []; p.family = p.family || []; p.activeMeds = p.activeMeds || [];
      if (memD) { memD.patients.push(p); memIdx(); } memState.patients.push(p); return p;
    },
    link: function (a, b, relAB, relBA) { var S = TS(); if (S) return S.link(a, b, relAB, relBA); memState.links.push({ a: a, b: b, relAB: relAB, relBA: relBA }); return true; },
    addWait: function (w) { var S = TS(); if (S) return S.addWait(w); if (memD && memD.waitlist && w) memD.waitlist.push(w); return w || null; },
    removeWait: function (id) {
      var S = TS(); if (S) return S.removeWait(id);
      if (memD && memD.waitlist) for (var i = memD.waitlist.length - 1; i >= 0; i--) if (memD.waitlist[i].id === id) memD.waitlist.splice(i, 1);
    },
    clear: function () { var S = TS(); if (S) return S.clear(); memState = { v: 1, patients: [], links: [], appts: [], patch: {}, waitAdd: [], waitDel: [] }; }
  };
  function parse(text) { var S = TS(); return S ? S.parseV1(text) : { v: 1, patients: [], links: [], appts: [], patch: {}, waitAdd: [], waitDel: [] }; }
  function apply(D, s) { var S = TS(); return S ? S.applyV1(D, s) : D; }
  function cleanPatch(p) { var S = TS(); return S ? S.cleanPatch(p) : {}; }

  var API = {
    LIVE: LIVE, PRIORITY: PRIORITY, PRIORITY_IDS: PRIORITY_IDS, GOV: GOV, OVERBOOK_ROLES: OVERBOOK_ROLES,
    key: key, isLive: isLive, klass: klass, order: order, why: why, inRoom: inRoom, finish: finish, handover: handover, prefs: prefs, ids: ids, move: move, skip: skip, endKey: endKey,
    noShow: noShow, arrive: arrive, transfer: transfer, waits: waits, canOverbook: canOverbook, conflict: conflict,
    slots: slots, sessionTicket: sessionTicket, digits: digits, mobile: mobile, norm: norm, birthYear: birthYear,
    dupByName: dupByName, byMobile: byMobile, nid: nid, nidMatches: nidMatches, initials: initials, waLink: waLink,
    parse: parse, apply: apply, cleanPatch: cleanPatch, store: store
  };
  root.TamargiQueue = API;
  /* in the browser TamargiStore has already applied this browser's records (patient-store.js loads right after demo-data.js) */
  if (root.TamargiData && root.document && !root.TamargiStore) store.load(root.TamargiData);
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
