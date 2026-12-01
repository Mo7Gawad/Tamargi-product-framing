/* =====================================================================
   Tamargi prototype — patient-store.js  (window.TamargiStore)
   The ONE shared store of the demo: patients, households (one mobile = one family per org),
   bookings and their changes, booking-slot settings and working hours. Everything a screen
   creates or changes lives in localStorage "tamargi.demo" (v2), so every tab and every screen
   of the browser sees the same patients and bookings. No DOM, no innerHTML.

   Load order: demo-data.js -> patient-store.js (applies the overlay to window.TamargiData at
   load) -> page data modules (queue-logic.js, webchat.js, ...) -> shell.js -> page script.

   API (all validated; nothing read back is trusted beyond its shape; nothing throws):
     KEY, VERSION, create(opts)               create(opts) = a separate instance (tests: two "tabs")
     attach(D) / load() / save() / reload() / reset() / on(fn) / off(fn) / state()
     findHousehold(org, mobile)               -> {household, primary, person, members:[{patient, rel}], via} | null
     verifyDob(householdId, input, now, personId) -> {ok, tries, left, locked, lockUntil, code}  (3 tries, then 15 min)
     parseDob(input, today)                   -> "YYYY-MM-DD" | null  (Arabic digits, d/m/yyyy, yyyy-mm-dd)
     createHousehold(org, mobile, fields, meta) -> {ok, household, patient} | {ok:false, code, field?, found?}
     addMember(householdId, fields, meta)     -> patient | null    fields {ar, en, sex, dob, rel, mobile?}
     moveMember(patientId, toHouseholdId, rel, by) -> {ok, code}   (reception only, logged)
     listMembers(householdId, role) / project(patient, role) / nextFileNo(org) / editPatient(id, fields)
     slotMin(doctor) / setSlotMin(org, doctor|null, min) / hoursOf(doctor) / setHours(doctor, week)
     slotsFor({doctor, branch, date, visitType, now}) -> [{h, free, reason, appt, branch, session}]
     periodFor({doctor, branch, date, session, now}) -> {n, eta, full, closed, from, to, limit, booked}
     bookings(filter) / book(o) / cancel(id, o) / reschedule(id, o) / patch(id, fields)
     openBookingsOf(patient) / canBook(patient, doctor, date)
     last(kind) / setLast(kind, id) / resolve(param, kind, fallback)   ("last" -> the last one created)
     kv.get(key) / kv.set(key, value) / kv.del(key)   localStorage, read-through from sessionStorage
     setIdDoc(patientId, doc, by) -> {ok, doc, stored} | {ok:false, code}   ID card photo / file (localStorage "tamargi.iddocs")
     idDocOf(patientId, role) -> doc | null   (role matrix column idDoc: never the cashier) / removeIdDoc(patientId)
     addPatient / addAppt / link / addWait / removeWait / clear   (used by TamargiQueue.store)
     parseV1 / applyV1 / cleanPatch / bookingRef / mobile / formatMobile / norm  (pure helpers)
   ===================================================================== */
(function (root) {
  "use strict";

  var KEY = "tamargi.demo", VERSION = 2;
  var CAPS = { patients: 300, households: 300, appts: 600, patch: 600, edits: 300, waitAdd: 60, waitDel: 60, moves: 50, dob: 100 };
  var ID = /^[\w-]{1,40}$/, XID = /^x-[\w-]{1,38}$/, HHID = /^hh-[\w-]{1,60}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, REF = /^[A-Z]{3}-\d{4}-\d{4}$/;
  var STATUSES = ["booked", "confirmed", "arrived", "waiting", "called", "inroom", "done", "left", "noshow", "cancelled"];
  var PRIORITY_IDS = ["normal", "urgent", "elderly", "pregnant", "child"];
  var VISIT_TYPES = ["new", "followup", "urgent", "home", "procedure"];
  var RELS = ["self", "spouse", "son", "daughter", "father", "mother", "sibling", "other"];
  var P_SOURCES = ["seed", "reception", "web", "whatsapp", "inbox"];
  var A_SOURCES = ["phone", "whatsapp", "walkin", "online"];
  var CHANNELS = ["web", "phone", "whatsapp", "walkin", "inbox", "visit"];
  var SLOT_CHOICES = [10, 15, 20, 30, 45, 60];
  var OPEN = { booked: 1, confirmed: 1 };
  var MAX_TRIES = 3, LOCK_MS = 15 * 60000, MAX_OPEN = 2, MAX_HH_OPEN = 6, EPS = 1e-6;

  /* ---------- small pure helpers ---------- */
  function num(x) { return typeof x === "number" && isFinite(x); }
  function str(x, max) { return typeof x === "string" && x.length <= (max || 120); }
  function q2(x) { return !!x && typeof x === "object" && str(x.ar, 240) && str(x.en, 240); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
  function digits(s) {
    return String(s == null ? "" : s).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); }).replace(/\D/g, "");
  }
  /* Egyptian mobile 010/011/012/015 + 8 digits (+20 / 0020 / Arabic digits) -> "01xxxxxxxxx" | null */
  function mobile(s) {
    var d = digits(s);
    if (/^0020/.test(d)) d = "0" + d.slice(4); else if (/^20/.test(d) && d.length === 12) d = "0" + d.slice(2);
    return /^01[0125]\d{8}$/.test(d) ? d : null;
  }
  function formatMobile(m) { var x = mobile(m); return x ? x.slice(0, 4) + " " + x.slice(4, 7) + " " + x.slice(7) : ""; }
  function maskMobile(m) { var x = mobile(m); return x ? x.slice(0, 3) + "•••••" + x.slice(8) : ""; }
  function norm(s) {
    return String(s == null ? "" : s).replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/[ىئ]/g, "ي").replace(/ؤ/g, "و")
      .replace(/[ً-ْـ]/g, "").replace(/عبد\s+/g, "عبد").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  /* "SLM-1611-4821": branch code, day + month, 4 digits (same rule as TamargiWebChat.bookingRef) */
  function bookingRef(code, iso, seed, taken) {
    var c = String(code || "TMG").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3); while (c.length < 3) c += "X";
    var p = DATE.test(iso) ? iso.split("-") : ["0000", "01", "01"], dm = p[2] + p[1];
    var n = hash(seed) % 9000 + 1000, ref, guard = 0, used = taken || [];
    do { ref = c + "-" + dm + "-" + n; n = n >= 9999 ? 1000 : n + 1; } while (used.indexOf(ref) > -1 && ++guard < 9000);
    return ref;
  }
  function validDate(y, m, d) { var dt = new Date(Date.UTC(y, m - 1, d)); return y >= 1900 && y <= 2200 && dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; }
  /* typed date of birth -> "YYYY-MM-DD" | null. Accepts Arabic digits, d/m/yyyy, d-m-yyyy, d.m.yyyy, yyyy-mm-dd, ddmmyyyy. */
  function parseDob(input, today) {
    var t = String(input == null ? "" : input).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); }).replace(/[،٫٬]/g, "/").trim();
    var m, y, mo, d;
    if ((m = /^(\d{4})\s*[\/\-.\s]\s*(\d{1,2})\s*[\/\-.\s]\s*(\d{1,2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})\s*[\/\-.\s]\s*(\d{1,2})\s*[\/\-.\s]\s*(\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = /^(\d{2})(\d{2})(\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else return null;
    if (!validDate(y, mo, d)) return null;
    var iso = y + "-" + pad(mo, 2) + "-" + pad(d, 2);
    return today && iso > today ? null : iso;
  }
  /* a person's name typed by staff or a visitor: 2-60 characters, 2+ letters, no digits or markup */
  function cleanName(s) {
    var t = String(s == null ? "" : s).replace(/[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim();
    if (t.length < 2 || t.length > 60 || /[\d<>{}\[\]@#$%^*=|\\\/`"]/.test(t) || /[٠-٩]/.test(t)) return null;
    return (t.match(/[A-Za-zء-ي]/g) || []).length >= 2 ? t : null;
  }
  function yearsOn(dob, on) {
    var a = dob.split("-"), b = on.split("-"), y = +b[0] - +a[0];
    if (+b[1] < +a[1] || (+b[1] === +a[1] && +b[2] < +a[2])) y--;
    return y;
  }
  function plainArea(s) { return typeof s === "string" && s.trim().length >= 2 && s.length <= 80 && !/[<>&"'`]/.test(s); }

  /* ---------- appointment fields: the same validators the reception screens always used ---------- */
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
    t: function (v) { return v === null || (v && typeof v === "object" && ["arrived", "called", "inroom", "done"].every(function (k) { return v[k] == null || num(v[k]); })); },
    /* v2 */
    ref: function (v) { return v === null || REF.test(v); }, mode: function (v) { return v === "slot" || v === "period"; },
    by: function (v) { return v === null || ID.test(v); }, moved: function (v) { return typeof v === "boolean"; },
    channel: function (v) { return CHANNELS.indexOf(v) > -1; }, conv: function (v) { return v === null || ID.test(v); }
  };
  function cleanPatch(p) {
    var o = {}; if (!p || typeof p !== "object") return o;
    Object.keys(p).forEach(function (k) { if (PATCH[k] && PATCH[k](p[k])) o[k] = k === "t" && p[k] ? clone(p[k]) : p[k]; });
    return o;
  }
  function validAppt(a) {
    return !!(a && XID.test(a.id) && ID.test(a.org) && ID.test(a.branch) && ID.test(a.doctor) && ID.test(a.patient) &&
      DATE.test(a.date) && num(a.from) && STATUSES.indexOf(a.status) > -1 && (a.service == null || ID.test(a.service)));
  }
  function cleanAppt(a) {
    if (!validAppt(a)) return null;
    var r = { id: a.id, org: a.org, branch: a.branch, doctor: a.doctor, patient: a.patient, date: a.date, from: a.from, status: a.status, service: a.service || null,
      room: ID.test(a.room || "") ? a.room : null, dur: num(a.dur) ? a.dur : 15, source: A_SOURCES.indexOf(a.source) > -1 ? a.source : "phone",
      createdAt: num(a.createdAt) ? a.createdAt : 0 };
    var pt = cleanPatch(a); for (var k in pt) r[k] = pt[k];
    return r;
  }

  /* ---------- v1 overlay (sessionStorage "tamargi.reception"): parsed only to import it once ---------- */
  function validPatientV1(p) {
    return !!(p && ID.test(p.id) && /^x-/.test(p.id) && ID.test(p.org) && str(p.ar, 120) && str(p.en, 120) && (p.sex === "M" || p.sex === "F") &&
      (p.phone === "" || str(p.phone, 20)) && str(p.fileNo, 10) && ID.test(p.regBranch) && (p.dob == null || DATE.test(p.dob)) &&
      (p.nationalId == null || /^\d{14}$/.test(p.nationalId)) && (p.contactVia == null || ID.test(p.contactVia)));
  }
  function validLink(l) { return !!(l && ID.test(l.a) && ID.test(l.b) && ID.test(l.relAB) && ID.test(l.relBA)); }
  function validWait(w) { return !!(w && ID.test(w.id) && ID.test(w.org) && ID.test(w.branch) && ID.test(w.doctor) && ID.test(w.patient) && DATE.test(w.date) && (w.session === "am" || w.session === "pm")); }
  function cleanWait(w) { return { id: w.id, org: w.org, branch: w.branch, doctor: w.doctor, patient: w.patient, date: w.date, session: w.session, note: q2(w.note) ? { ar: w.note.ar, en: w.note.en } : null, added: DATE.test(w.added) ? w.added : w.date }; }
  function cleanPayer(x) {
    return x && ID.test(x.id) && str(x.memberNo || "", 30) ? { id: x.id, memberNo: x.memberNo || "", validTo: DATE.test(x.validTo) ? x.validTo : null, relation: ID.test(x.relation || "") ? x.relation : "self" } : null;
  }
  function emptyV1() { return { v: 1, patients: [], links: [], appts: [], patch: {}, waitAdd: [], waitDel: [] }; }
  function parseV1(text) {
    var o; try { o = JSON.parse(text || "null"); } catch (e) { return emptyV1(); }
    var s = emptyV1(); if (!o || typeof o !== "object" || o.v !== 1) return s;
    var seen = {};
    (Array.isArray(o.patients) ? o.patients : []).slice(0, 50).forEach(function (p) {
      if (!validPatientV1(p) || seen[p.id]) return; seen[p.id] = 1;
      s.patients.push({ id: p.id, org: p.org, fileNo: p.fileNo, ar: p.ar, en: p.en, sex: p.sex, dob: p.dob || null, age: num(p.age) ? p.age : 0, phone: p.phone, regBranch: p.regBranch,
        allergies: [], chronic: [], debt: 0, deposit: 0, child: !!p.child, noMobile: !!p.noMobile, contactVia: p.contactVia || null, nationalId: p.nationalId || null,
        payer: cleanPayer(p.payer), activeMeds: [], family: [], area: q2(p.area) ? { ar: p.area.ar, en: p.area.en } : null, x: true });
    });
    s.links = (Array.isArray(o.links) ? o.links : []).filter(validLink).slice(0, 50).map(function (l) { return { a: l.a, b: l.b, relAB: l.relAB, relBA: l.relBA }; });
    var seenA = {};
    (Array.isArray(o.appts) ? o.appts : []).slice(0, 80).forEach(function (a) {
      if (!validAppt(a) || seenA[a.id]) return; seenA[a.id] = 1;
      var r = cleanAppt(a); delete r.createdAt; r.x = true; s.appts.push(r);
    });
    if (o.patch && typeof o.patch === "object") Object.keys(o.patch).slice(0, 200).forEach(function (id) { if (ID.test(id)) { var c = cleanPatch(o.patch[id]); if (Object.keys(c).length) s.patch[id] = c; } });
    s.waitAdd = (Array.isArray(o.waitAdd) ? o.waitAdd : []).filter(validWait).slice(0, 30).map(cleanWait);
    s.waitDel = (Array.isArray(o.waitDel) ? o.waitDel : []).filter(function (x) { return ID.test(x); }).slice(0, 30);
    return s;
  }
  /* apply a v1 overlay straight onto a dataset (kept for TamargiQueue.apply) */
  function applyV1(D, s) {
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
    if (D.reindex) D.reindex();
    return D;
  }

  /* ---------- v2 state ---------- */
  function emptyV2() {
    return { v: VERSION, savedAt: 0, patients: [], patientEdits: {}, households: [], appts: [], apptPatch: {}, waitAdd: [], waitDel: [],
      settings: { slot: {}, hours: {} }, last: {}, dob: {}, moves: [] };
  }
  function cleanPatient(p) {
    if (!p || !XID.test(p.id) || !ID.test(p.org) || !cleanName(p.ar) || !(p.en == null || p.en === "" || cleanName(p.en)) || (p.sex !== "M" && p.sex !== "F")) return null;
    if (!str(p.fileNo, 10) || !ID.test(p.regBranch) || !(p.dob == null || DATE.test(p.dob))) return null;
    if (!(p.mobile == null || mobile(p.mobile) === p.mobile) || !(p.household == null || HHID.test(p.household)) || !(p.rel == null || RELS.indexOf(p.rel) > -1)) return null;
    return { id: p.id, org: p.org, fileNo: p.fileNo, ar: cleanName(p.ar), en: cleanName(p.en) || cleanName(p.ar), sex: p.sex, dob: p.dob || null, dobApprox: p.dobApprox === true,
      mobile: p.mobile || null, household: p.household || null, rel: p.rel || null, regBranch: p.regBranch,
      nationalId: /^\d{14}$/.test(p.nationalId || "") ? p.nationalId : null, payer: cleanPayer(p.payer),
      area: q2(p.area) && plainArea(p.area.ar) ? { ar: p.area.ar, en: plainArea(p.area.en) ? p.area.en : p.area.ar } : null,
      source: P_SOURCES.indexOf(p.source) > -1 ? p.source : "reception", provisional: p.provisional === true, child: p.child === true,
      createdAt: num(p.createdAt) ? p.createdAt : 0, by: ID.test(p.by || "") ? p.by : null };
  }
  function cleanHousehold(h) {
    if (!h || !HHID.test(h.id) || !ID.test(h.org) || !mobile(h.mobile) || !ID.test(h.primary) || !Array.isArray(h.members) || !h.members.length || h.members.length > 20) return null;
    var seen = {}, members = [];
    h.members.forEach(function (m) { if (m && ID.test(m.patient) && RELS.indexOf(m.rel) > -1 && !seen[m.patient]) { seen[m.patient] = 1; members.push({ patient: m.patient, rel: m.patient === h.primary ? "self" : (m.rel === "self" ? "other" : m.rel) }); } });
    if (!seen[h.primary]) return null;
    return { id: h.id, org: h.org, mobile: mobile(h.mobile), primary: h.primary, members: members, createdAt: num(h.createdAt) ? h.createdAt : 0,
      source: P_SOURCES.indexOf(h.source) > -1 ? h.source : "reception" };
  }
  function hm(v) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(v)); return num(v) ? v : m ? +m[1] + +m[2] / 60 : NaN; }
  function cleanWeek(week) {
    if (!Array.isArray(week) || week.length !== 7) return null;
    var out = [];
    for (var i = 0; i < 7; i++) {
      var day = week[i];
      if (day == null) { out.push(null); continue; }
      if (!Array.isArray(day)) return null;
      var list = [];
      day.slice(0, 3).forEach(function (w) {
        if (!w) return;
        var f = hm(w.from), t = hm(w.to);
        if (!(f >= 0 && t <= 24 && t > f)) return;
        list.push({ from: Math.round(f * 60) / 60, to: Math.round(t * 60) / 60, branch: ID.test(w.branch || "") ? w.branch : null });
      });
      out.push(list.length ? list : null);
    }
    return out;
  }
  function parse(text) {
    var o; try { o = JSON.parse(text || "null"); } catch (e) { return emptyV2(); }
    var s = emptyV2(); if (!o || typeof o !== "object" || o.v !== VERSION) return s;
    s.savedAt = num(o.savedAt) ? o.savedAt : 0;
    var seen = {};
    (Array.isArray(o.patients) ? o.patients : []).slice(-CAPS.patients).forEach(function (p) { var c = cleanPatient(p); if (c && !seen[c.id]) { seen[c.id] = 1; s.patients.push(c); } });
    if (o.patientEdits && typeof o.patientEdits === "object") Object.keys(o.patientEdits).slice(0, CAPS.edits).forEach(function (id) {
      var e = o.patientEdits[id]; if (!ID.test(id) || !e || typeof e !== "object") return;
      var c = {}; ["ar", "en"].forEach(function (k) { if (cleanName(e[k])) c[k] = cleanName(e[k]); });
      if (typeof e.phone === "string" && /^[0-9 +]{8,20}$/.test(e.phone)) c.phone = e.phone.trim();
      if (DATE.test(e.dob || "")) c.dob = e.dob;
      if (plainArea(e.area)) c.area = e.area.trim();
      if (e.mobile === null || mobile(e.mobile)) c.mobile = e.mobile === null ? null : mobile(e.mobile);
      if (Object.keys(c).length) s.patientEdits[id] = c;
    });
    var seenH = {};
    (Array.isArray(o.households) ? o.households : []).slice(-CAPS.households).forEach(function (h) { var c = cleanHousehold(h); if (c && !seenH[c.id]) { seenH[c.id] = 1; s.households.push(c); } });
    var seenA = {};
    (Array.isArray(o.appts) ? o.appts : []).slice(-CAPS.appts).forEach(function (a) { var c = cleanAppt(a); if (c && !seenA[c.id]) { seenA[c.id] = 1; s.appts.push(c); } });
    if (o.apptPatch && typeof o.apptPatch === "object") Object.keys(o.apptPatch).slice(0, CAPS.patch).forEach(function (id) { if (ID.test(id)) { var c = cleanPatch(o.apptPatch[id]); if (Object.keys(c).length) s.apptPatch[id] = c; } });
    s.waitAdd = (Array.isArray(o.waitAdd) ? o.waitAdd : []).filter(validWait).slice(-CAPS.waitAdd).map(cleanWait);
    s.waitDel = (Array.isArray(o.waitDel) ? o.waitDel : []).filter(function (x) { return ID.test(x); }).slice(-CAPS.waitDel);
    var st = o.settings && typeof o.settings === "object" ? o.settings : {};
    if (st.slot && typeof st.slot === "object") Object.keys(st.slot).slice(0, 20).forEach(function (org) {
      var x = st.slot[org]; if (!ID.test(org) || !x || typeof x !== "object") return;
      var c = { doctors: {} };
      if (SLOT_CHOICES.indexOf(x.defaultMin) > -1) c.defaultMin = x.defaultMin;
      if (x.doctors && typeof x.doctors === "object") Object.keys(x.doctors).slice(0, 40).forEach(function (d) { if (ID.test(d) && (x.doctors[d] === 0 || SLOT_CHOICES.indexOf(x.doctors[d]) > -1)) c.doctors[d] = x.doctors[d]; });
      s.settings.slot[org] = c;
    });
    if (st.hours && typeof st.hours === "object") Object.keys(st.hours).slice(0, 40).forEach(function (d) {
      var w = st.hours[d] && cleanWeek(st.hours[d].week); if (ID.test(d) && w) s.settings.hours[d] = { week: w };
    });
    if (o.last && typeof o.last === "object") ["patient", "appt", "booking", "invoice"].forEach(function (k) { if (ID.test(o.last[k] || "")) s.last[k] = o.last[k]; });
    if (o.dob && typeof o.dob === "object") Object.keys(o.dob).slice(0, CAPS.dob).forEach(function (h) { var r = o.dob[h]; if (HHID.test(h) && r && num(r.n) && num(r.until)) s.dob[h] = { n: Math.max(0, Math.min(9, r.n | 0)), until: r.until }; });
    s.moves = (Array.isArray(o.moves) ? o.moves : []).filter(function (m) { return m && ID.test(m.patient) && HHID.test(m.from) && HHID.test(m.to) && num(m.at); }).slice(-CAPS.moves)
      .map(function (m) { return { patient: m.patient, from: m.from, to: m.to, rel: RELS.indexOf(m.rel) > -1 ? m.rel : "other", by: ID.test(m.by || "") ? m.by : null, at: m.at }; });
    return s;
  }

  /* ---------- role visibility (one matrix for every screen) ---------- */
  /* idDoc = the ID card photo / file taken at the desk: whoever may see the national ID (never the cashier) */
  var ROLE = {
    all:       { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 1, clinical: 1 },
    owner:     { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 0, clinical: 0 },
    manager:   { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 0, clinical: 0 },
    reception: { dob: 1, mobile: 1, family: 1, nid: "last4", idDoc: 1, payer: 1, money: "full", allergies: 1, clinical: 0 },
    cashier:   { dob: 0, mobile: 1, family: 0, nid: 0, idDoc: 0, payer: 1, money: "full", allergies: 0, clinical: 0 },
    nurse:     { dob: 1, mobile: 0, family: "guardian", nid: 0, idDoc: 0, payer: 0, money: 0, allergies: 1, clinical: 1 },
    doctor:    { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "discreet", allergies: 1, clinical: 1 },
    secretary: { dob: 1, mobile: 1, family: 1, nid: 0, idDoc: 0, payer: 0, money: 0, allergies: 1, clinical: 1 }
  };
  var CLINICAL = ["chronic", "activeMeds", "history", "pregnancy", "pregnant", "bloodGroup", "birth", "parents", "nka", "allergyInfo", "note"];
  var BASE_FIELDS = ["id", "org", "fileNo", "ar", "en", "sex", "age", "child", "household", "rel", "regBranch", "provisional", "source", "followupUntil", "area"];
  /* compound first names stay whole: "عبد الله", "أبو بكر" */
  /* ---------- ID documents (localStorage "tamargi.iddocs", kept apart from the main record so it stays small) ---------- */
  var IDDOC_KEY = "tamargi.iddocs", IDDOC = { max: 40, withData: 8, dataChars: 200000 };
  var IDDOC_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  var IDDOC_DATA = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+\/]+=*$/;
  function cleanIdDoc(d) {
    if (!d || typeof d !== "object" || IDDOC_TYPES.indexOf(d.type) < 0) return null;
    var name = String(d.name == null ? "" : d.name).replace(/[\u0000-\u001F\u007F<>"'`&]/g, "").trim().slice(0, 80) || (d.type === "application/pdf" ? "id.pdf" : "id.jpg");
    var data = typeof d.data === "string" && d.data.length <= IDDOC.dataChars && IDDOC_DATA.test(d.data) && d.data.indexOf("data:" + d.type + ";") === 0 ? d.data : null;
    return { kind: d.type === "application/pdf" ? "pdf" : "image", type: d.type, name: name, size: num(d.size) && d.size >= 0 ? Math.round(d.size) : 0,
      w: num(d.w) && d.w > 0 ? Math.round(d.w) : null, h: num(d.h) && d.h > 0 ? Math.round(d.h) : null,
      data: data, via: d.via === "camera" ? "camera" : "file", at: num(d.at) ? d.at : 0, by: ID.test(d.by || "") ? d.by : null };
  }
  /* -> {patientId: doc}; only the newest IDDOC.withData keep their picture (the rest keep name and size) */
  function parseIdDocs(text) {
    var o; try { o = JSON.parse(text || "null"); } catch (e) { o = null; }
    var out = {}; if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    var list = [];
    Object.keys(o).forEach(function (pid) { if (!ID.test(pid)) return; var c = cleanIdDoc(o[pid]); if (c) list.push([pid, c]); });
    list.sort(function (a, b) { return b[1].at - a[1].at; });
    list.slice(0, IDDOC.max).forEach(function (x, i) { if (i >= IDDOC.withData) x[1].data = null; out[x[0]] = x[1]; });
    return out;
  }
  function firstName(s) { var w = String(s || "").trim().split(/\s+/); return (w[1] && /^(عبد|أبو|ابو|أبي|Abd|Abdel|Abdul|Abu|Abou)$/i.test(w[0]) ? w[0] + " " + w[1] : w[0]) || ""; }
  /* -> a copy of the patient with only what that role may see (matrix in the README) */
  function project(p, role) {
    if (!p) return null;
    if (role === "web" || role === "patient") {
      return { id: p.id, org: p.org, ar: firstName(p.ar), en: firstName(p.en), sex: p.sex, rel: p.rel || null, child: !!p.child,
        mobile: p.mobile ? maskMobile(p.mobile) : null, projected: "web" };
    }
    var R = ROLE[role] || ROLE.reception, o = { projected: role };
    BASE_FIELDS.forEach(function (k) { if (own(p, k)) o[k] = clone(p[k]); });
    if (R.dob) { o.dob = p.dob; o.dobApprox = !!p.dobApprox; }
    if (R.mobile) { o.mobile = p.mobile || null; o.phone = p.phone; o.noMobile = !!p.noMobile; o.contactVia = p.contactVia || null; }
    if (R.family === 1) { o.family = clone(p.family || []); o.guardian = clone(p.guardian || null); }
    else if (R.family === "guardian" && p.child) { o.family = (p.family || []).filter(function (f) { return f.rel === "father" || f.rel === "mother"; }).map(clone); o.guardian = clone(p.guardian || null); }
    if (R.nid === "full") o.nationalId = p.nationalId || null;
    else if (R.nid === "last4" && p.nationalId) o.nationalId = "••••••••••" + String(p.nationalId).slice(-4);
    if (R.payer) o.payer = clone(p.payer || null);
    if (R.money === "full") { o.debt = p.debt || 0; o.deposit = p.deposit || 0; }
    else if (R.money === "discreet") o.hasBalance = (p.debt || 0) > 0;
    if (R.allergies) o.allergies = clone(p.allergies || []);
    if (R.clinical) CLINICAL.forEach(function (k) { if (own(p, k)) o[k] = clone(p[k]); });
    return o;
  }

  /* ---------- storage access (never required) ---------- */
  function lsOf() { try { return root.localStorage || null; } catch (e) { return null; } }
  /* a screen shown inside another page (the hub's live thumbnails) only reads: it never changes the demo */
  function isPreview() { try { return !!(root.top && root.self && root.top !== root.self); } catch (e) { return true; } }
  function ssOf() { try { return root.sessionStorage || null; } catch (e) { return null; } }

  /* =====================================================================
     A store instance. opts: { storage (local), session, now(): ms }
     ===================================================================== */
  function create(opts) {
    opts = opts || {};
    var local = own(opts, "storage") ? opts.storage : lsOf();
    var session = own(opts, "session") ? opts.session : ssOf();
    var mem = {}, smem = {};
    var D = null, st = emptyV2(), lastRaw = null, listeners = [];
    var live = { p: {}, a: {} }, touchedP = {}, touchedA = {};
    function nowMs() { return opts.now ? opts.now() : Date.now(); }

    function rawGet(k) { try { if (local) { var v = local.getItem(k); return v; } } catch (e) { /* blocked */ } return own(mem, k) ? mem[k] : null; }
    var readOnly = own(opts, "readOnly") ? !!opts.readOnly : (!own(opts, "storage") && isPreview());
    function rawSet(k, v) { mem[k] = v; if (readOnly) return; try { if (local) local.setItem(k, v); } catch (e) { /* full or blocked: this page keeps it */ } }
    function rawDel(k) { delete mem[k]; if (readOnly) return; try { if (local) local.removeItem(k); } catch (e) { /* ignore */ } }
    function sGet(k) { try { if (session) return session.getItem(k); } catch (e) { /* blocked */ } return own(smem, k) ? smem[k] : null; }
    function sSet(k, v) { smem[k] = v; if (readOnly) return; try { if (session) session.setItem(k, v); } catch (e) { /* ignore */ } }
    function sDel(k) { delete smem[k]; try { if (session) session.removeItem(k); } catch (e) { /* ignore */ } }
    function keysOf(s, m) {
      var out = []; try { if (s) for (var i = 0; i < s.length; i++) out.push(s.key(i)); } catch (e) { /* ignore */ }
      Object.keys(m).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
      return out;
    }

    /* ---------- seed snapshot (once per dataset, shared by every instance on it) ---------- */
    function seedOf() {
      if (D.__seed) return D.__seed;
      var s = { pids: {}, aids: {}, households: clone(D.households || []), waitlist: clone(D.waitlist || []), slot: clone(D.slotSettings || {}), pbase: {}, abase: {} };
      D.patients.forEach(function (p) { s.pids[p.id] = 1; s.pbase[p.id] = { ar: p.ar, en: p.en, phone: p.phone, dob: p.dob, age: p.age, area: p.area, mobile: p.mobile || null }; });
      D.appointments.forEach(function (a) { s.aids[a.id] = 1; var c = {}; for (var k in a) c[k] = k === "t" && a.t ? clone(a.t) : a[k]; s.abase[a.id] = c; });
      try { Object.defineProperty(D, "__seed", { value: s, enumerable: false, configurable: true }); } catch (e) { D.__seed = s; }
      return s;
    }
    function findIn(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    function removeIn(list, keep) { for (var i = list.length - 1; i >= 0; i--) if (!keep(list[i])) list.splice(i, 1); }

    /* ---------- overlay -> dataset ---------- */
    var P_OWNED = ["org", "fileNo", "ar", "en", "sex", "dob", "dobApprox", "mobile", "regBranch", "nationalId", "payer", "area", "source", "provisional", "child", "createdAt", "by"];
    function patientObj(rec, o) {
      var fresh = !o; o = o || {};
      o.id = rec.id;
      P_OWNED.forEach(function (k) { o[k] = clone(rec[k]); });
      o.age = rec.dob ? yearsOn(rec.dob, D.today) : (num(o.age) ? o.age : 0);
      if (!o.child) o.child = o.age < 16;
      if (!o.area) o.area = { ar: "", en: "" };
      if (o.payer && D.payer) { var pr = D.payer(o.payer.id); if (pr) { o.payer.ar = pr.ar; o.payer.en = pr.en; o.payer.cover = pr.coverPct; o.payer.pct = pr.discountPct; } }
      o.x = true;
      if (fresh || !Array.isArray(o.allergies)) o.allergies = [];
      if (fresh || !Array.isArray(o.chronic)) o.chronic = [];
      if (fresh || !Array.isArray(o.activeMeds)) o.activeMeds = [];
      if (!Array.isArray(o.family)) o.family = [];
      if (fresh) { o.debt = 0; o.deposit = 0; }
      return o;
    }
    function apptObj(rec, o) {
      o = o || {};
      for (var k in rec) o[k] = k === "t" && rec.t ? clone(rec.t) : clone(rec[k]);
      o.priority = o.priority || "normal"; o.visitType = o.visitType || "new"; if (o.note === undefined) o.note = null; if (o.deposit === undefined) o.deposit = null;
      o.late = o.late || 0; o.skipped = o.skipped || 0; if (o.transferredFrom === undefined) o.transferredFrom = null;
      if (!o.session) o.session = o.from < 13 ? "am" : "pm";
      if (!o.room && D.roomOf) { var r = D.roomOf(o.doctor, o.branch); o.room = r ? r.id : null; }
      o.x = true;
      return o;
    }
    function apply() {
      if (!D) return;
      var seed = seedOf();
      /* patients created in the demo */
      var wantP = {}; st.patients.forEach(function (p) { if (D.org(p.org) && !seed.pids[p.id]) wantP[p.id] = p; });
      removeIn(D.patients, function (p) { return !live.p[p.id] || wantP[p.id]; });
      Object.keys(live.p).forEach(function (id) { if (!wantP[id]) delete live.p[id]; });
      st.patients.forEach(function (rec) {
        if (!wantP[rec.id]) return;
        var o = live.p[rec.id] || findIn(D.patients, rec.id), isNew = !o || D.patients.indexOf(o) < 0;
        o = patientObj(rec, o); live.p[rec.id] = o;
        if (isNew) D.patients.push(o);
      });
      /* edits of seeded files */
      /* a file whose edits are gone (reset, or another tab reset) goes back to the seed */
      Object.keys(touchedP).forEach(function (id) { if (own(st.patientEdits, id)) return; var p = findIn(D.patients, id), b = seed.pbase[id]; if (p && b) for (var k in b) p[k] = clone(b[k]); });
      touchedP = {};
      Object.keys(st.patientEdits).forEach(function (id) {
        if (!seed.pids[id]) return;
        var p = findIn(D.patients, id); if (!p) return;
        var e = st.patientEdits[id];
        if (e.ar) p.ar = e.ar; if (e.en) p.en = e.en; if (e.dob) { p.dob = e.dob; p.age = yearsOn(e.dob, D.today); }
        if (e.area) p.area = { ar: e.area, en: e.area };
        if (own(e, "mobile")) p.mobile = e.mobile; else if (e.phone && mobile(e.phone)) p.mobile = mobile(e.phone);
        touchedP[id] = 1;
      });
      /* households: the seed, then this browser's created / changed families */
      var exists = {}; D.patients.forEach(function (p) { exists[p.id] = 1; });
      var H = clone(seed.households), byId = {};
      H.forEach(function (h, i) { byId[h.id] = i; });
      st.households.forEach(function (h) {
        if (!D.org(h.org)) return;
        var c = clone(h); if (own(byId, c.id)) H[byId[c.id]] = c; else { byId[c.id] = H.length; H.push(c); }
      });
      H.forEach(function (h) { h.members = h.members.filter(function (m) { return exists[m.patient]; }); });
      D.households = H.filter(function (h) { return exists[h.primary] && h.members.length; });
      if (D.linkHouseholds) D.linkHouseholds();
      /* appointments: restore what the last apply changed, then this browser's bookings and changes */
      /* only a booking whose stored change is gone (reset, or another tab reset) goes back to the seed; otherwise the
         stored change is laid on top, so what a screen holds in memory (e.g. a._why) survives */
      Object.keys(touchedA).forEach(function (id) {
        if (own(st.apptPatch, id)) return;
        var a = findIn(D.appointments, id), b = seed.abase[id]; if (!a || !b) return;
        Object.keys(a).forEach(function (k) { if (!own(b, k)) delete a[k]; });
        for (var k in b) a[k] = k === "t" && b.t ? clone(b.t) : b[k];
      });
      touchedA = {};
      var wantA = {}; st.appts.forEach(function (a) { if (!seed.aids[a.id] && exists[a.patient] && D.doctor(a.doctor) && D.branch(a.branch)) wantA[a.id] = a; });
      removeIn(D.appointments, function (a) { return !live.a[a.id] || wantA[a.id]; });
      Object.keys(live.a).forEach(function (id) { if (!wantA[id]) delete live.a[id]; });
      st.appts.forEach(function (rec) {
        if (!wantA[rec.id]) return;
        var o = live.a[rec.id] || findIn(D.appointments, rec.id), isNew = !o || D.appointments.indexOf(o) < 0;
        o = apptObj(rec, o); live.a[rec.id] = o;
        if (isNew) D.appointments.push(o);
      });
      Object.keys(st.apptPatch).forEach(function (id) {
        if (!seed.aids[id]) return;
        var a = findIn(D.appointments, id); if (!a) return;
        var p = st.apptPatch[id]; for (var k in p) a[k] = k === "t" && p.t ? clone(p.t) : clone(p[k]);
        touchedA[id] = 1;
      });
      /* waitlist */
      if (D.waitlist) {
        var W = clone(seed.waitlist);
        st.waitAdd.forEach(function (w) { if (!W.some(function (x) { return x.id === w.id; })) W.push(clone(w)); });
        W = W.filter(function (w) { return st.waitDel.indexOf(w.id) < 0; });
        D.waitlist.length = 0; W.forEach(function (w) { D.waitlist.push(w); });
      }
      /* settings */
      var S = clone(seed.slot);
      Object.keys(st.settings.slot).forEach(function (org) {
        var x = st.settings.slot[org]; S[org] = S[org] || { defaultMin: 20, doctors: {} };
        if (x.defaultMin) S[org].defaultMin = x.defaultMin;
        Object.keys(x.doctors).forEach(function (d) { if (x.doctors[d]) S[org].doctors[d] = x.doctors[d]; else delete S[org].doctors[d]; });
      });
      D.slotSettings = S;
      D.savedHours = clone(st.settings.hours);
      if (D.reindex) D.reindex();
      if (D.syncSessionInvoices) { try { D.syncSessionInvoices(); } catch (e) { /* best effort */ } }
    }

    /* ---------- persistence ---------- */
    function capState() {
      st.patients = st.patients.slice(-CAPS.patients); st.households = st.households.slice(-CAPS.households); st.appts = st.appts.slice(-CAPS.appts);
      var ks = Object.keys(st.apptPatch); if (ks.length > CAPS.patch) ks.slice(0, ks.length - CAPS.patch).forEach(function (k) { delete st.apptPatch[k]; });
      st.waitAdd = st.waitAdd.slice(-CAPS.waitAdd); st.waitDel = st.waitDel.slice(-CAPS.waitDel); st.moves = st.moves.slice(-CAPS.moves);
    }
    function save() {
      capState(); st.v = VERSION; st.savedAt = nowMs();
      var raw = JSON.stringify(st); rawSet(KEY, raw); lastRaw = raw;
      return st;
    }
    function emit(reason) { listeners.slice().forEach(function (fn) { try { fn(reason || "data", API); } catch (e) { if (root.console) root.console.error(e); } }); }
    /* read what another tab wrote (if anything changed) and re-apply it */
    function refresh() {
      var raw = rawGet(KEY);
      if (raw === lastRaw) return false;
      st = parse(raw); lastRaw = raw; apply();
      return true;
    }
    function commit(reason) { save(); apply(); emit(reason || "data"); }

    /* ---------- migration of the older keys ---------- */
    function inverseRel(relAB, sexA) {   /* relAB = what B is to A  ->  what A is to B */
      if (relAB === "father" || relAB === "mother") return sexA === "F" ? "daughter" : "son";
      if (relAB === "child") return sexA === "F" ? "mother" : "father";
      if (relAB === "spouse" || relAB === "sibling") return relAB;
      return "other";
    }
    function relFromFamily(relAB, sexB) {   /* B as seen from the primary A, in household terms */
      if (relAB === "child") return sexB === "F" ? "daughter" : "son";
      return RELS.indexOf(relAB) > -1 && relAB !== "self" ? relAB : "other";
    }
    function hhRec(id) { var h = findIn(st.households, id); if (h) return h; var d = D.household ? D.household(id) : null; if (!d) return null; h = { id: d.id, org: d.org, mobile: d.mobile, primary: d.primary, members: clone(d.members), createdAt: d.createdAt || 0, source: d.source || "seed" }; st.households.push(h); return h; }
    function hhIdOf(org, m) { return "hh-" + org + "-" + m; }
    function newId(prefix) { return prefix + nowMs().toString(36) + "-" + Math.floor(Math.random() * 1296).toString(36); }
    function placePatient(rec, viaId, relHint) {
      /* put a new patient in a household: the contact person's family, else the family of the number, else a new one */
      var via = viaId ? findIn(D.patients, viaId) : null;
      if (via && via.household && via.org === rec.org) { var h1 = hhRec(via.household); if (h1) { rec.household = h1.id; rec.rel = relHint || "other"; h1.members.push({ patient: rec.id, rel: rec.rel }); return; } }
      if (rec.mobile) {
        var f = findHousehold(rec.org, rec.mobile);
        if (f) { var h2 = hhRec(f.household.id); rec.household = h2.id; rec.rel = relHint || "other"; h2.members.push({ patient: rec.id, rel: rec.rel }); if (f.via === "household" || f.person.mobile === rec.mobile) rec.mobile = rec.rel === "self" ? rec.mobile : null; return; }
        var hh = { id: hhIdOf(rec.org, rec.mobile), org: rec.org, mobile: rec.mobile, primary: rec.id, members: [{ patient: rec.id, rel: "self" }], createdAt: nowMs(), source: rec.source };
        st.households.push(hh); rec.household = hh.id; rec.rel = "self";
      }
    }
    function fromV1Patient(p) {
      var m = p.noMobile ? null : mobile(p.phone);
      return cleanPatient({ id: p.id, org: p.org, fileNo: p.fileNo, ar: p.ar, en: p.en, sex: p.sex, dob: p.dob || (num(p.age) && p.age > 0 && D ? (+D.today.slice(0, 4) - p.age) + "-07-01" : null),
        dobApprox: !p.dob && num(p.age) && p.age > 0, mobile: m, regBranch: p.regBranch, nationalId: p.nationalId, payer: p.payer, area: p.area,
        source: P_SOURCES.indexOf(p.source) > -1 ? p.source : (p.provisional ? "web" : "reception"), provisional: !!p.provisional, child: !!p.child, createdAt: nowMs() });
    }
    function importV1(s) {
      var changed = false;
      s.patients.forEach(function (p) {
        if (findIn(st.patients, p.id) || (D && findIn(D.patients, p.id) && !live.p[p.id])) return;
        var rec = fromV1Patient(p); if (!rec) return;
        st.patients.push(rec); apply(); placePatient(rec, p.contactVia, null); changed = true;
      });
      apply();
      s.links.forEach(function (l) { if (linkInternal(l.a, l.b, l.relAB)) changed = true; });
      s.appts.forEach(function (a) { if (!findIn(st.appts, a.id)) { var c = cleanAppt(a); if (c) { st.appts.push(c); changed = true; } } });
      Object.keys(s.patch).forEach(function (id) { var cur = st.apptPatch[id] || {}; for (var k in s.patch[id]) cur[k] = s.patch[id][k]; st.apptPatch[id] = cur; changed = true; });
      s.waitAdd.forEach(function (w) { if (!st.waitAdd.some(function (x) { return x.id === w.id; })) { st.waitAdd.push(w); changed = true; } });
      s.waitDel.forEach(function (id) { if (st.waitDel.indexOf(id) < 0) { st.waitDel.push(id); changed = true; } });
      return changed;
    }
    /* bookings made with the website assistant (localStorage "tamargi.webchat") -> appointments, attached to the family of the number */
    function importWebchat() {
      var list; try { list = JSON.parse(rawGet("tamargi.webchat") || "[]"); } catch (e) { list = []; }
      if (!Array.isArray(list)) return false;
      var changed = false;
      list.slice(0, 40).forEach(function (c) {
        if (!c || typeof c !== "object" || !/^bot-[\w-]{1,36}$/.test(c.id) || c.kind !== "booking" || !ID.test(c.org) || !ID.test(c.branch) || !ID.test(c.doctor || "")) return;
        var b = c.booking, m = mobile(c.mobile);
        if (!b || typeof b !== "object" || !m || !DATE.test(b.date) || !num(b.from) || !D.doctor(c.doctor) || !D.branch(c.branch)) return;
        var aid = "x-bw-" + c.id.slice(4), cancelled = b.status === "cancelled";
        var have = findIn(st.appts, aid);
        if (have) {
          if (have.date !== b.date || have.from !== b.from) { have.date = b.date; have.from = b.from; have.moved = true; changed = true; }
          if (cancelled && have.status !== "cancelled") { have.status = "cancelled"; changed = true; }
          return;
        }
        if (findIn(D.appointments, aid)) return;
        /* who is the booking for: a family member with the same name, else a new (provisional) file on that number */
        var f = findHousehold(c.org, m), pid = null, name = cleanName(c.name) || null;
        if (f && name) f.members.forEach(function (x) { if (!pid && (norm(x.patient.ar) === norm(name) || norm(firstName(x.patient.ar)) === norm(firstName(name)))) pid = x.patient.id; });
        if (!pid) {
          if (!name) return;
          var rec = cleanPatient({ id: "x-pw-" + c.id.slice(4), org: c.org, fileNo: nextFileNo(c.org), ar: name, en: name, sex: c.sex === "F" ? "F" : "M", dob: null,
            mobile: f ? null : m, regBranch: c.branch, source: "web", provisional: true, createdAt: num(c.created) ? c.created : nowMs() });
          if (!rec) return;
          if (findIn(st.patients, rec.id)) pid = rec.id;
          else {
            st.patients.push(rec); apply();
            if (f) { var h = hhRec(f.household.id); rec.household = h.id; rec.rel = "other"; h.members.push({ patient: rec.id, rel: "other" }); }
            else placePatient(rec, null, null);
            pid = rec.id;
          }
        }
        var room = D.roomOf ? D.roomOf(c.doctor, c.branch) : null;
        var appt = cleanAppt({ id: aid, org: c.org, branch: c.branch, room: room ? room.id : null, doctor: c.doctor, patient: pid, date: b.date, from: b.from,
          dur: num(b.dur) ? b.dur : 15, service: ID.test(b.service || "") ? b.service : null, status: cancelled ? "cancelled" : "confirmed", source: "online", channel: "web",
          visitType: VISIT_TYPES.indexOf(b.visitType) > -1 ? b.visitType : "new", session: b.session === "pm" ? "pm" : "am", mode: b.mode === "period" ? "period" : "slot",
          sessionNo: b.mode === "period" && num(b.queueNo) ? b.queueNo : null, priority: "normal", deposit: null, ref: REF.test(b.ref) ? b.ref : null, conv: ID.test(c.id) ? c.id : null,
          note: { ar: "حجز من مساعد صفحة العيادة" + (REF.test(b.ref) ? " · " + b.ref : ""), en: "Booked with the clinic page assistant" + (REF.test(b.ref) ? " · " + b.ref : "") }, createdAt: num(c.created) ? c.created : nowMs() });
        if (appt) { st.appts.push(appt); changed = true; }
      });
      return changed;
    }
    function migrate() {
      if (!D) return false;
      var changed = false;
      var v1 = sGet("tamargi.reception");
      if (v1) { if (importV1(parseV1(v1))) changed = true; sDel("tamargi.reception"); }
      var pe = sGet("tamargi.patientEdits");
      if (pe) {
        var all; try { all = JSON.parse(pe); } catch (e) { all = null; }
        if (all && typeof all === "object") Object.keys(all).forEach(function (id) {
          var c = D.cleanPatientEdit ? D.cleanPatientEdit(all[id]) : {}; if (!ID.test(id) || !Object.keys(c).length) return;
          var cur = st.patientEdits[id] || {}; for (var k in c) cur[k] = k === "area" ? c.area.ar : c[k]; st.patientEdits[id] = cur; changed = true;
        });
        sDel("tamargi.patientEdits");
      }
      if (importWebchat()) changed = true;
      return changed;
    }

    /* ---------- households and recognition ---------- */
    function findHousehold(org, mob) {
      if (!D) return null;
      var m = mobile(mob); if (!m) return null;
      var hh = (D.households || []).filter(function (h) { return h.org === org && h.mobile === m; })[0] || null, via = "household", person = null;
      if (!hh) {
        person = D.patients.filter(function (p) { return p.org === org && p.mobile === m && p.household; })[0] || null;
        hh = person ? D.household(person.household) : null; via = "member";
      }
      if (!hh) return null;
      var primary = D.patient(hh.primary);
      var members = hh.members.map(function (x) { return { patient: D.patient(x.patient), rel: x.rel }; }).filter(function (x) { return x.patient; })
        .sort(function (a, b) { return (a.rel === "self" ? -1 : 0) - (b.rel === "self" ? -1 : 0) || (a.patient.dob < b.patient.dob ? -1 : 1); });
      return { household: hh, primary: primary, person: person || primary, members: members, via: via };
    }
    function verifyDob(hhId, input, now, personId) {
      if (!D) return { ok: false, code: "unknown", tries: 0, left: MAX_TRIES, locked: false, lockUntil: null };
      refresh();
      var hh = D.household(hhId); if (!hh) return { ok: false, code: "unknown", tries: 0, left: MAX_TRIES, locked: false, lockUntil: null };
      var t = num(now) ? now : nowMs(), rec = st.dob[hhId] || { n: 0, until: 0 };
      if (rec.until > t) return { ok: false, code: "locked", tries: rec.n, left: 0, locked: true, lockUntil: rec.until };
      if (rec.until && rec.until <= t) rec = { n: 0, until: 0 };
      var iso = parseDob(input, D.today);
      if (!iso) return { ok: false, code: "format", tries: rec.n, left: MAX_TRIES - rec.n, locked: false, lockUntil: null };
      var inHh = personId && hh.members.some(function (m) { return m.patient === personId; });
      var who = D.patient(inHh ? personId : hh.primary);
      var match = !!who && (who.dob === iso || (who.dobApprox && String(who.dob).slice(0, 4) === iso.slice(0, 4)));
      if (match) { if (st.dob[hhId]) { delete st.dob[hhId]; save(); } return { ok: true, code: "ok", tries: 0, left: MAX_TRIES, locked: false, lockUntil: null, person: who.id }; }
      rec.n++; if (rec.n >= MAX_TRIES) rec.until = t + LOCK_MS;
      st.dob[hhId] = rec; save();
      return { ok: false, code: rec.n >= MAX_TRIES ? "locked" : "wrong", tries: rec.n, left: Math.max(0, MAX_TRIES - rec.n), locked: rec.n >= MAX_TRIES, lockUntil: rec.until || null };
    }
    function nextFileNo(org) {
      var mx = 0, w = 4;
      (D ? D.patients : []).forEach(function (p) { if (p.org !== org) return; var n = parseInt(p.fileNo, 10); if (n > mx) mx = n; });
      st.patients.forEach(function (p) { if (p.org !== org) return; var n = parseInt(p.fileNo, 10); if (n > mx) mx = n; });
      return pad(mx + 1, w);
    }
    /* fields typed at the desk or on the website -> a patient record (or {field} for the first bad one) */
    function person(org, fields, meta) {
      fields = fields || {}; meta = meta || {};
      var ar = cleanName(fields.ar || fields.name), en = cleanName(fields.en) || ar;
      if (!ar) return { field: "name" };
      if (fields.sex !== "M" && fields.sex !== "F") return { field: "sex" };
      var dob = parseDob(fields.dob, D.today), approx = false;
      if (!dob && fields.dobApprox && num(fields.age) && fields.age >= 0 && fields.age < 120) { dob = (+D.today.slice(0, 4) - Math.round(fields.age)) + "-07-01"; approx = true; }
      if (!dob) return { field: "dob" };
      var br = ID.test(meta.branch || "") && D.branch(meta.branch) && D.branch(meta.branch).org === org ? meta.branch : (D.branchesOf(org)[0] || {}).id;
      var id = XID.test(meta.id || "") && !findIn(D.patients, meta.id) && !findIn(st.patients, meta.id) ? meta.id : newId("x-p-");
      var src = P_SOURCES.indexOf(meta.source) > -1 && meta.source !== "seed" ? meta.source : "reception";
      return { rec: cleanPatient({ id: id, org: org, fileNo: nextFileNo(org), ar: ar, en: en, sex: fields.sex, dob: dob, dobApprox: approx || fields.dobApprox === true,
        mobile: null, regBranch: br, nationalId: fields.nationalId, payer: fields.payer, area: fields.area, source: src,
        provisional: meta.provisional != null ? !!meta.provisional : src !== "reception", child: yearsOn(dob, D.today) < 16, createdAt: nowMs(), by: meta.by }) };
    }
    function createHousehold(org, mob, fields, meta) {
      if (!D || !D.org(org)) return { ok: false, code: "invalid", field: "org" };
      refresh();
      var m = mobile(mob); if (!m) return { ok: false, code: "invalid", field: "mobile" };
      var f = findHousehold(org, m); if (f) return { ok: false, code: "exists", household: f.household, found: f };
      var r = person(org, fields, meta); if (!r.rec) return { ok: false, code: "invalid", field: r.field || "name" };
      var rec = r.rec; rec.mobile = m; rec.household = hhIdOf(org, m); rec.rel = "self";
      st.patients.push(rec);
      st.households.push({ id: rec.household, org: org, mobile: m, primary: rec.id, members: [{ patient: rec.id, rel: "self" }], createdAt: nowMs(), source: rec.source });
      st.last.patient = rec.id;
      commit("data");
      return { ok: true, household: D.household(rec.household), patient: D.patient(rec.id) };
    }
    function addMember(hhId, fields, meta) {
      if (!D) return null;
      refresh();
      var hh = D.household(hhId); if (!hh) return null;
      fields = fields || {};
      var r = person(hh.org, fields, meta); if (!r.rec) return null;
      var rec = r.rec, rel = RELS.indexOf(fields.rel) > 0 ? fields.rel : "other";
      /* the same person typed twice (same name and birth date) is not a new file */
      var dup = hh.members.map(function (x) { return D.patient(x.patient); }).filter(function (p) { return p && norm(p.ar) === norm(rec.ar) && p.dob === rec.dob; })[0];
      if (dup) return dup;
      var m = fields.mobile ? mobile(fields.mobile) : null;
      if (fields.mobile && !m) return null;
      if (m && findHousehold(hh.org, m)) return null;      /* that number already belongs to a family */
      rec.mobile = m; rec.household = hh.id; rec.rel = rel;
      st.patients.push(rec);
      hhRec(hh.id).members.push({ patient: rec.id, rel: rel });
      st.last.patient = rec.id;
      commit("data");
      return D.patient(rec.id);
    }
    function moveMember(pid, toId, rel, by) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var p = D.patient(pid), to = D.household(toId);
      if (!p || !to || p.org !== to.org) return { ok: false, code: "invalid" };
      if (p.household === to.id) return { ok: true, code: "same" };
      var from = p.household ? D.household(p.household) : null;
      if (from && from.primary === pid) return { ok: false, code: "primary" };
      var r = RELS.indexOf(rel) > 0 ? rel : "other";
      if (from) { var hf = hhRec(from.id); hf.members = hf.members.filter(function (x) { return x.patient !== pid; }); }
      hhRec(to.id).members.push({ patient: pid, rel: r });
      var xr = findIn(st.patients, pid); if (xr) { xr.household = to.id; xr.rel = r; }
      st.moves.push({ patient: pid, from: from ? from.id : to.id, to: to.id, rel: r, by: ID.test(by || "") ? by : null, at: nowMs() });
      commit("data");
      return { ok: true, code: "moved" };
    }
    function linkInternal(a, b, relAB) {
      var pa = findIn(D.patients, a), pb = findIn(D.patients, b); if (!pa || !pb || pa.org !== pb.org) return false;
      if (pa.household && pa.household === pb.household) return false;
      var ha = pa.household ? D.household(pa.household) : null; if (!ha) return false;
      var rel = ha.primary === pa.id ? relFromFamily(relAB, pb.sex) : "other";
      var hb = pb.household ? D.household(pb.household) : null;
      if (hb && hb.primary === pb.id && hb.members.length > 1) return false;
      if (hb) { var x = hhRec(hb.id); x.members = x.members.filter(function (m) { return m.patient !== pb.id; }); if (!x.members.length) st.households = st.households.filter(function (h) { return h.id !== x.id; }); }
      hhRec(ha.id).members.push({ patient: pb.id, rel: rel });
      var xr = findIn(st.patients, pb.id); if (xr) { xr.household = ha.id; xr.rel = rel; if (xr.mobile === ha.mobile) xr.mobile = null; }
      return true;
    }
    function listMembers(hhId, role) {
      var hh = D && D.household(hhId); if (!hh) return [];
      return hh.members.slice().sort(function (a, b) { return (a.rel === "self" ? -1 : 0) - (b.rel === "self" ? -1 : 0); })
        .map(function (m) { var p = D.patient(m.patient); if (!p) return null; var o = project(p, role); o.rel = m.rel; return o; }).filter(Boolean);
    }
    function editPatient(id, fields) {
      if (!D) return null;
      refresh();
      var p = D.patient(id); if (!p) return null;
      var c = D.cleanPatientEdit ? D.cleanPatientEdit(fields) : {};
      if (!Object.keys(c).length) return p;
      var xr = findIn(st.patients, id);
      if (xr) {
        if (c.ar && cleanName(c.ar)) xr.ar = cleanName(c.ar); if (c.en && cleanName(c.en)) xr.en = cleanName(c.en);
        if (c.dob) xr.dob = c.dob; if (c.area) xr.area = c.area;
        if (own(c, "mobile")) xr.mobile = c.mobile; else if (c.phone && mobile(c.phone)) xr.mobile = mobile(c.phone);
      } else {
        var cur = st.patientEdits[id] || {}; for (var k in c) cur[k] = k === "area" ? c.area.ar : c[k]; st.patientEdits[id] = cur;
      }
      commit("data");
      return D.patient(id);
    }

    /* reception checked the identity (name and date of birth) of a file the website or the inbox opened: it is no longer provisional */
    function confirmPatient(id, fields) {
      if (!D) return null;
      refresh();
      var xr = findIn(st.patients, id); if (!xr) return D.patient(id);
      if (fields && fields.dob && /^\d{4}-\d{2}-\d{2}$/.test(fields.dob)) { xr.dob = fields.dob; xr.dobApprox = false; }
      xr.provisional = false; xr.confirmedAt = nowMs();
      commit("data");
      return D.patient(id);
    }

    /* ---------- slots, hours and bookings ---------- */
    function slotMin(doctorId) { return D && D.slotMinOf ? D.slotMinOf(doctorId) : 20; }
    function setSlotMin(org, doctorId, min) {
      if (!D || !D.org(org)) return false;
      if (doctorId && (!D.doctor(doctorId) || D.doctor(doctorId).org !== org)) return false;
      if (!(SLOT_CHOICES.indexOf(min) > -1 || (doctorId && (min === null || min === 0)))) return false;
      refresh();
      var s = st.settings.slot[org] = st.settings.slot[org] || { doctors: {} };
      if (doctorId) s.doctors[doctorId] = min || 0; else s.defaultMin = min;
      commit("settings");
      return true;
    }
    function visitMin(doctorId, vt) {
      var list = D.visitTypesFor ? D.visitTypesFor(doctorId) : [];
      var v = list.filter(function (x) { return x.id === (vt || "new"); })[0] || list[0];
      return v ? v.min : 20;
    }
    function shiftLimit(doctorId, branch, from, to) {
      var s = D.shifts.filter(function (x) { return x.doctor === doctorId && x.branch === branch && Math.abs(x.from - from) < EPS && Math.abs(x.to - to) < EPS; })[0];
      return s && s.limit ? s.limit : Math.max(6, Math.min(24, Math.floor((to - from) * 60 / visitMin(doctorId, "new"))));
    }
    /* the doctor's week: saved hours if any, else the seeded shifts. -> {saved, week: [7 x [{branch, from, to, session, limit}]]} */
    function hoursOf(doctorId) {
      var d = D && D.doctor(doctorId); if (!d) return { saved: false, week: [[], [], [], [], [], [], []] };
      var saved = D.savedHours && D.savedHours[doctorId], week = [[], [], [], [], [], [], []];
      var home = (D.doctorBranches ? D.doctorBranches(doctorId) : []).map(function (b) { return b.id || b; })[0] || null;
      if (saved && saved.week) {
        saved.week.forEach(function (day, i) { (day || []).forEach(function (w) { var br = w.branch || home; week[i].push({ branch: br, from: w.from, to: w.to, session: w.from < 13 ? "am" : "pm", limit: shiftLimit(doctorId, br, w.from, w.to) }); }); });
      } else {
        D.shiftsOf(doctorId).forEach(function (s) { s.days.forEach(function (i) { week[i].push({ branch: s.branch, from: s.from, to: s.to, session: s.session || (s.from < 13 ? "am" : "pm"), limit: s.limit || shiftLimit(doctorId, s.branch, s.from, s.to), shift: s.id }); }); });
      }
      week.forEach(function (day) { day.sort(function (a, b) { return a.from - b.from; }); });
      return { saved: !!saved, week: week };
    }
    function setHours(doctorId, week) {
      if (!D || !D.doctor(doctorId)) return false;
      var w = cleanWeek(week); if (!w) return false;
      refresh();
      st.settings.hours[doctorId] = { week: w };
      commit("settings");
      return true;
    }
    function exceptionsOn(doctorId, date) {
      var a = API_KV_GET("tamargi.schedExc");
      return (Array.isArray(a) ? a : []).filter(function (x) { return x && x.doctor === doctorId && DATE.test(x.from) && DATE.test(x.to || x.from) && date >= x.from && date <= (x.to || x.from); });
    }
    function windowsFor(doctorId, branch, date) {
      var di = D.dayIndex(date), wins = (hoursOf(doctorId).week[di] || []).slice();
      if (branch && branch !== "all") wins = wins.filter(function (w) { return w.branch === branch; });
      exceptionsOn(doctorId, date).forEach(function (x) {
        if (x.closed) { wins = []; return; }
        if (Array.isArray(x.periods) && x.periods.length) {
          var br = wins[0] ? wins[0].branch : branch;
          wins = x.periods.map(function (p) { var f = hm(p && p.from), t = hm(p && p.to); return f >= 0 && t > f ? { branch: (p && p.branch) || br, from: f, to: t, session: f < 13 ? "am" : "pm", limit: shiftLimit(doctorId, br, f, t) } : null; })
            .filter(function (w) { return w && (!branch || branch === "all" || w.branch === branch); });
        }
      });
      return wins;
    }
    function busyOf(doctorId, date, ignore) {
      return D.appointments.filter(function (a) { return a.doctor === doctorId && a.date === date && a.status !== "cancelled" && a.status !== "noshow" && a.id !== ignore && a.mode !== "period"; });
    }
    /* every start of the day for that visit type; taken ones stay in the list (free:false, reason "booked") */
    function slotsFor(o) {
      o = o || {}; var out = [];
      if (!D || !D.doctor(o.doctor) || !DATE.test(o.date || "")) return out;
      var date = o.date, today = D.today; if (date < today && !o.showPast) return out;
      var sm = slotMin(o.doctor), vm = visitMin(o.doctor, o.visitType), span = Math.ceil(vm / sm) * sm;
      var nowH = num(o.now) ? o.now : (date === today ? D.now : null);
      var lv = D.leaveAt ? D.leaveAt(o.doctor, date) : null, busy = busyOf(o.doctor, date, o.ignore);
      windowsFor(o.doctor, o.branch, date).forEach(function (w) {
        var count = D.appointments.filter(function (a) { return a.doctor === o.doctor && a.date === date && a.branch === w.branch && a.status !== "cancelled" && a.status !== "noshow" && a.id !== o.ignore && a.from >= w.from - EPS && a.from < w.to - EPS; }).length;
        for (var m = Math.round(w.from * 60); m + sm <= Math.round(w.to * 60); m += sm) {
          var h = m / 60, end = h + span / 60, reason = null, hit = null;
          var past = date < today || (nowH != null && date === today && h < nowH - EPS);
          if (past && !o.showPast) continue;
          busy.forEach(function (b) { if (!hit && b.from < end - EPS && b.from + (b.dur || sm) / 60 > h + EPS) hit = b; });
          if (past) reason = "past";
          else if (lv && (!lv.hours || (h >= lv.hours.from && h < lv.hours.to))) reason = "leave";
          else if (hit) reason = "booked";
          else if (end > w.to + EPS) continue;          /* the visit would not end before the shift does */
          else if (w.limit && count >= w.limit) reason = "limit";
          out.push({ h: h, free: !reason, reason: reason, appt: hit, branch: w.branch, session: w.session });
        }
      });
      return out.sort(function (a, b) { return a.h - b.h; });
    }
    /* evening queue-number booking: next number and its expected time, from real bookings only */
    function periodFor(o) {
      o = o || {};
      var none = { n: 0, eta: null, full: false, closed: true, from: null, to: null, limit: 0, booked: 0, branch: o.branch || null };
      if (!D || !D.doctor(o.doctor) || !DATE.test(o.date || "") || o.date < D.today) return none;
      var w = windowsFor(o.doctor, o.branch, o.date).filter(function (x) { return !o.session || x.session === o.session; })[0];
      if (!w) return none;
      var lv = D.leaveAt ? D.leaveAt(o.doctor, o.date) : null, avg = visitMin(o.doctor, "new");
      var ahead = D.appointments.filter(function (a) { return a.doctor === o.doctor && a.date === o.date && a.branch === w.branch && a.status !== "cancelled" && a.status !== "noshow" && a.from >= w.from - EPS && a.from < w.to - EPS; })
        .sort(function (a, b) { return a.from - b.from; });
      var booked = ahead.length;
      /* the new number goes in after everyone already booked that evening: walk their times and visit lengths */
      var tEnd = w.from; ahead.forEach(function (a) { tEnd = Math.max(tEnd, a.from) + (num(a.dur) ? a.dur : avg) / 60; });
      var n = booked + 1, eta = Math.min(w.to - avg / 60, Math.max(tEnd, w.from + (n - 1) * avg / 60));
      var nowH = num(o.now) ? o.now : (o.date === D.today ? D.now : null);
      var closed = (lv && !lv.hours) || (nowH != null && nowH >= w.to - avg / 60);
      return { n: n, eta: Math.round(Math.max(w.from, eta) * 4) / 4, full: n > w.limit, closed: !!closed, from: w.from, to: w.to, limit: w.limit, booked: booked, branch: w.branch, session: w.session };
    }
    function bookings(f) {
      f = f || {}; if (!D) return [];
      var hhP = null;
      if (f.household) { var hh = D.household(f.household); hhP = {}; (hh ? hh.members : []).forEach(function (m) { hhP[m.patient] = 1; }); }
      var sts = f.status ? [].concat(f.status) : null;
      return D.appointments.filter(function (a) {
        return (!f.org || a.org === f.org) && (!f.branch || f.branch === "all" || a.branch === f.branch) && (!f.doctor || a.doctor === f.doctor) &&
          (!f.date || a.date === f.date) && (!f.patient || a.patient === f.patient) && (!hhP || hhP[a.patient]) && (!sts || sts.indexOf(a.status) > -1);
      }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.from - b.from; });
    }
    function openBookingsOf(pid) {
      if (!D) return [];
      return D.appointments.filter(function (a) { return a.patient === pid && OPEN[a.status] && a.date >= D.today; })
        .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.from - b.from; });
    }
    function canBook(pid, doctorId, date, ignore) {
      var open = openBookingsOf(pid).filter(function (a) { return a.id !== ignore; });
      var same = open.filter(function (a) { return a.doctor === doctorId && a.date === date; })[0];
      if (same) return { ok: false, code: "patient-open", reason: "same-day", appt: same, open: open };
      if (open.length >= MAX_OPEN) return { ok: false, code: "patient-open", reason: "max", appt: open[0], open: open };
      var p = D.patient(pid), hh = p && p.household ? D.household(p.household) : null;
      if (hh) {
        var ids = {}; hh.members.forEach(function (m) { ids[m.patient] = 1; });
        var n = D.appointments.filter(function (a) { return ids[a.patient] && OPEN[a.status] && a.date >= D.today && a.id !== ignore; }).length;
        if (n >= MAX_HH_OPEN) return { ok: false, code: "limit", reason: "household", open: open };
      }
      return { ok: true, code: "ok", open: open };
    }
    function serviceFor(doctorId, branch, vt, date, from) {
      var d = D.doctor(doctorId), sh = D.shiftsOn ? D.shiftsOn(doctorId, date, [branch]).filter(function (s) { return from >= s.from - EPS && from < s.to; })[0] : null;
      var sp = sh ? sh.sp : d.sp[0], kind = vt === "followup" ? "followup" : vt === "procedure" ? "procedure" : "consult";
      if (sp === "laser") kind = "session";
      var s = D.services.filter(function (x) { return x.org === d.org && x.sp === sp && x.kind === kind; })[0] ||
        D.services.filter(function (x) { return x.org === d.org && x.sp === sp && x.kind === "consult"; })[0];
      return s ? s.id : null;
    }
    function book(o) {
      o = o || {};
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var doc = D.doctor(o.doctor), br = D.branch(o.branch), p = D.patient(o.patient);
      var vt = VISIT_TYPES.indexOf(o.visitType) > -1 ? o.visitType : "new", mode = o.mode === "period" ? "period" : "slot";
      if (!doc || !br || !p || doc.org !== br.org || p.org !== doc.org || (o.org && o.org !== doc.org) || !DATE.test(o.date || "") || (mode === "slot" && !num(o.from))) return { ok: false, code: "invalid" };
      if (o.date < D.today || (o.date === D.today && mode === "slot" && o.from < D.now - EPS)) return { ok: false, code: "past" };
      var cb = canBook(p.id, doc.id, o.date);
      if (!cb.ok) return { ok: false, code: cb.code, reason: cb.reason, appt: cb.appt || null };
      var from, queueNo = null, session;
      if (mode === "period") {
        var pf = periodFor({ doctor: doc.id, branch: br.id, date: o.date, session: o.session });
        if (pf.closed) return { ok: false, code: pf.from == null ? "closed" : "closed" };
        if (pf.full && !o.over) return { ok: false, code: "limit" };
        from = pf.eta; queueNo = pf.n; session = pf.session;
      } else {
        var slot = slotsFor({ doctor: doc.id, branch: br.id, date: o.date, visitType: vt, showPast: true }).filter(function (s) { return Math.abs(s.h - o.from) < 1 / 120; })[0];
        if (!slot) {
          /* not a slot start: still refused when it overlaps a booking or sits outside the hours */
          var hit = busyOf(doc.id, o.date).filter(function (b) { return b.from < o.from + visitMin(doc.id, vt) / 60 - EPS && b.from + (b.dur || 15) / 60 > o.from + EPS; })[0];
          if (hit) return { ok: false, code: "taken", appt: hit };
          if (!windowsFor(doc.id, br.id, o.date).some(function (w) { return o.from >= w.from - EPS && o.from < w.to - EPS; })) return { ok: false, code: "closed" };
          from = o.from;
        } else {
          if (slot.reason === "booked") return { ok: false, code: "taken", appt: slot.appt };
          if (slot.reason === "leave") return { ok: false, code: "leave" };
          if (slot.reason === "past") return { ok: false, code: "past" };
          if (slot.reason === "limit" && !o.over) return { ok: false, code: "limit" };
          from = slot.h;
        }
        session = from < 13 ? "am" : "pm";
        var w = windowsFor(doc.id, br.id, o.date).filter(function (x) { return from >= x.from - EPS && from < x.to; })[0]; if (w) session = w.session;
      }
      var id = XID.test(o.id || "") && !findIn(D.appointments, o.id) && !findIn(st.appts, o.id) ? o.id : newId("x-a-");
      var refs = D.appointments.map(function (a) { return a.ref; }).filter(Boolean);
      var channel = CHANNELS.indexOf(o.source) > -1 ? o.source : "phone";
      var source = channel === "web" ? "online" : channel === "inbox" ? "whatsapp" : channel === "visit" ? "phone" : channel;
      var room = D.roomOf ? D.roomOf(doc.id, br.id) : null;
      var rec = cleanAppt({ id: id, org: doc.org, branch: br.id, room: room ? room.id : null, doctor: doc.id, patient: p.id, date: o.date, from: from,
        dur: visitMin(doc.id, vt), service: ID.test(o.service || "") && D.service(o.service) ? o.service : serviceFor(doc.id, br.id, vt, o.date, from),
        status: channel === "web" ? "confirmed" : "booked", source: source, channel: channel, visitType: vt, session: session, mode: mode,
        queueNo: queueNo, sessionNo: queueNo, priority: PRIORITY_IDS.indexOf(o.priority) > -1 ? o.priority : "normal",
        deposit: PATCH.deposit(o.deposit) ? o.deposit : null, note: q2(o.note) ? o.note : null, by: ID.test(o.by || "") ? o.by : null,
        conv: ID.test(o.conv || "") ? o.conv : null, over: o.over === true, ref: bookingRef(br.code, o.date, id, refs), t: {}, createdAt: nowMs() });
      if (!rec) return { ok: false, code: "invalid" };
      st.appts.push(rec);
      /* keepLast: a booking made on the side (the doctor's follow-up at the end of a visit) does not become "the last one" of the journey */
      if (!o.keepLast) { st.last.appt = id; st.last.booking = id; st.last.patient = p.id; }
      commit("data");
      return { ok: true, code: "ok", appt: D.by("appointments", id) };
    }
    function patchInternal(id, fields) {
      var rec = findIn(st.appts, id), c = cleanPatch(fields);
      if (!Object.keys(c).length) return false;
      if (rec) for (var k in c) rec[k] = c[k];
      else { var cur = st.apptPatch[id] || {}; for (var k2 in c) cur[k2] = c[k2]; st.apptPatch[id] = cur; }
      return true;
    }
    function patch(id, fields) {
      if (!D) return null;
      refresh();
      var a = D.by("appointments", id); if (!a) return null;
      if (patchInternal(id, fields)) commit("data");
      return D.by("appointments", id);
    }
    function cancel(id, o) {
      o = o || {};
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var a = D.by("appointments", id); if (!a) return { ok: false, code: "invalid" };
      if (a.status === "cancelled") return { ok: true, code: "ok", appt: a };
      var reason = q2(o.reason) ? o.reason : typeof o.reason === "string" && o.reason.trim() ? { ar: o.reason.trim().slice(0, 200), en: o.reason.trim().slice(0, 200) } : null;
      patchInternal(id, { status: "cancelled", reason: reason, by: ID.test(o.by || "") ? o.by : null });
      commit("data");
      return { ok: true, code: "ok", appt: D.by("appointments", id) };
    }
    function reschedule(id, o) {
      o = o || {};
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var a = D.by("appointments", id); if (!a) return { ok: false, code: "invalid" };
      var br = o.branch && D.branch(o.branch) ? o.branch : a.branch, mode = o.mode === "period" ? "period" : "slot", date = o.date;
      if (!DATE.test(date || "") || (mode === "slot" && !num(o.from))) return { ok: false, code: "invalid" };
      if (date < D.today || (date === D.today && mode === "slot" && o.from < D.now - EPS)) return { ok: false, code: "past" };
      var cb = canBook(a.patient, a.doctor, date, id); if (!cb.ok && cb.reason !== "max") return { ok: false, code: cb.code, reason: cb.reason, appt: cb.appt || null };
      var from, session, queueNo = null;
      if (mode === "period") {
        var pf = periodFor({ doctor: a.doctor, branch: br, date: date, session: o.session });
        if (pf.closed) return { ok: false, code: "closed" };
        from = pf.eta; session = pf.session; queueNo = pf.n;
      } else {
        var slot = slotsFor({ doctor: a.doctor, branch: br, date: date, visitType: a.visitType, ignore: id, showPast: true }).filter(function (s) { return Math.abs(s.h - o.from) < 1 / 120; })[0];
        if (!slot) return { ok: false, code: "closed" };
        if (slot.reason === "booked") return { ok: false, code: "taken", appt: slot.appt };
        if (slot.reason && slot.reason !== "limit") return { ok: false, code: slot.reason };
        from = slot.h; session = slot.session;
      }
      var room = D.roomOf ? D.roomOf(a.doctor, br) : null;
      patchInternal(id, { date: date, from: from, branch: br, room: room ? room.id : null, session: session, mode: mode, sessionNo: queueNo, moved: true,
        status: a.status === "cancelled" || a.status === "noshow" ? "booked" : a.status });
      st.last.appt = id; st.last.booking = id;
      commit("data");
      return { ok: true, code: "ok", appt: D.by("appointments", id) };
    }

    /* ---------- continuity: "the last one created" ---------- */
    var LAST_KINDS = { patient: "patients", appt: "appointments", booking: "appointments", invoice: "invoices" };
    function last(kind) { refresh(); var id = st.last[kind]; return id && D && LAST_KINDS[kind] && D.by(LAST_KINDS[kind], id) ? id : null; }
    function setLast(kind, id) { if (!LAST_KINDS[kind] || !ID.test(id || "")) return false; refresh(); st.last[kind] = id; save(); return true; }
    function resolve(param, kind, fallback) {
      var coll = LAST_KINDS[kind] || "appointments";
      if (param === "last") return last(kind) || fallback || null;
      if (ID.test(param || "") && D && D.by(coll, param)) return param;
      return fallback || null;
    }

    /* ---------- key/value hand-offs (visit drafts, collected invoices, packages) ----------
       localStorage is the shared copy; this tab's sessionStorage copy is kept in step for older readers.
       A tab copy changed by an older writer (hash differs from the last sync) wins once and is copied up. */
    var KV = /^tamargi\.[\w.-]{1,80}$/, META = "tamargi.kv.meta";
    function metaGet() { try { var m = JSON.parse(sGet(META) || "{}"); return m && typeof m === "object" ? m : {}; } catch (e) { return {}; } }
    function metaSet(m) { sSet(META, JSON.stringify(m)); }
    function jparse(t) { try { return JSON.parse(t); } catch (e) { return null; } }
    function kvGet(key) {
      if (!KV.test(key || "")) return null;
      var s = sGet(key), l = rawGet(key), meta = metaGet();
      if (s != null && (l == null || meta[key] !== hash(s))) { rawSet(key, s); meta[key] = hash(s); metaSet(meta); return jparse(s); }
      if (l != null) { if (s !== l) { sSet(key, l); meta[key] = hash(l); metaSet(meta); } return jparse(l); }
      return null;
    }
    function kvSet(key, val) {
      if (!KV.test(key || "")) return false;
      var t; try { t = JSON.stringify(val); } catch (e) { return false; }
      if (t === undefined) return false;
      rawSet(key, t); sSet(key, t); var meta = metaGet(); meta[key] = hash(t); metaSet(meta);
      return true;
    }
    function kvDel(key) { if (!KV.test(key || "")) return false; rawDel(key); sDel(key); var meta = metaGet(); delete meta[key]; metaSet(meta); return true; }
    var API_KV_GET = kvGet;

    /* ---------- ID document of a patient (photo or file from the desk) ---------- */
    function idDocsAll() { return parseIdDocs(rawGet(IDDOC_KEY)); }
    function writeIdDocs(all) {
      var t = JSON.stringify(all); mem[IDDOC_KEY] = t;
      if (readOnly || !local) return true;
      try { local.setItem(IDDOC_KEY, t); return true; } catch (e) { return false; }
    }
    function setIdDoc(pid, doc, by) {
      if (!D || !ID.test(pid || "") || !D.patient(pid)) return { ok: false, code: "patient" };
      var c = cleanIdDoc(doc && typeof doc === "object" ? Object.assign({}, doc, { at: nowMs(), by: by || doc.by }) : null);
      if (!c) return { ok: false, code: "invalid" };
      var all = idDocsAll(); all[pid] = c;
      all = parseIdDocs(JSON.stringify(all));
      if (!writeIdDocs(all)) {
        /* the browser is full: older pictures go first, then this one keeps its name only */
        Object.keys(all).forEach(function (k) { if (k !== pid) all[k].data = null; });
        if (!writeIdDocs(all)) { all[pid].data = null; writeIdDocs(all); }
      }
      emit("data");
      return { ok: true, doc: clone(all[pid]), stored: !!all[pid].data };
    }
    function idDocOf(pid, role) {
      var R = ROLE[role] || ROLE.reception;
      if (!R.idDoc || !ID.test(pid || "")) return null;
      var d = idDocsAll()[pid]; return d ? clone(d) : null;
    }
    function removeIdDoc(pid) { var all = idDocsAll(); if (!all[pid]) return false; delete all[pid]; writeIdDocs(all); emit("data"); return true; }

    /* ---------- reset ---------- */
    var RESET_EXACT = [KEY, "tamargi.webchat", "tamargi.webchat.session", "tamargi.outbox", "tamargi.collected", "tamargi.packages", "tamargi.reception",
      "tamargi.patientEdits", "tamargi.schedExc", "tamargi.urgent", "tamargi.vax", "tamargi.cold", "tamargi.labOrders", "tamargi.labPatch",
      "tamargi.bookingRules", "tamargi.clinicRules", "tamargi.letterhead", "tamargi.services.edits", "tamargi.prices.overrides", "tamargi.closed",
      "tamargi.cashClose", "tamargi.handovers", "tamargi.invites", "tamargi.rxPrints", "tamargi.dobVerified", IDDOC_KEY, META];
    var RESET_PREFIX = /^tamargi\.(visit|patient)\.[\w-]+$/;
    function reset() {
      keysOf(local, mem).forEach(function (k) { if (RESET_EXACT.indexOf(k) > -1 || RESET_PREFIX.test(k || "")) rawDel(k); });
      keysOf(session, smem).forEach(function (k) { if (RESET_EXACT.indexOf(k) > -1 || RESET_PREFIX.test(k || "")) sDel(k); });
      st = emptyV2(); lastRaw = null;
      apply(); emit("reset");
      return st;
    }

    /* ---------- legacy adapter calls (TamargiQueue.store) ---------- */
    function addPatient(p, adopt) {
      if (!D || !validPatientV1(p) || !D.org(p.org) || findIn(D.patients, p.id)) return null;
      refresh();
      var rec = fromV1Patient(p); if (!rec) return null;
      rec.fileNo = p.fileNo; rec.by = ID.test(p.by || "") ? p.by : null;
      if (p.provisional) { rec.provisional = true; rec.source = "web"; }
      st.patients.push(rec);
      if (adopt && typeof adopt === "object") live.p[rec.id] = adopt;
      apply(); placePatient(rec, p.contactVia, null);
      st.last.patient = rec.id;
      commit("data");
      return D.patient(rec.id);
    }
    function addAppt(a, adopt) {
      if (!D) return null;
      var rec = cleanAppt(a); if (!rec || findIn(D.appointments, rec.id)) return null;
      refresh();
      rec.createdAt = rec.createdAt || nowMs();
      if (!rec.ref && D.branch(rec.branch)) rec.ref = bookingRef(D.branch(rec.branch).code, rec.date, rec.id, D.appointments.map(function (x) { return x.ref; }).filter(Boolean));
      st.appts.push(rec);
      if (adopt && typeof adopt === "object") live.a[rec.id] = adopt;
      st.last.appt = rec.id;
      commit("data");
      return D.by("appointments", rec.id);
    }
    function link(a, b, relAB) { if (!D) return false; refresh(); var ok = linkInternal(a, b, relAB); if (ok) commit("data"); return ok; }
    function addWait(w) { if (!validWait(w)) return null; refresh(); var c = cleanWait(w); st.waitAdd.push(c); st.waitDel = st.waitDel.filter(function (x) { return x !== c.id; }); commit("data"); return c; }
    function removeWait(id) { if (!ID.test(id || "")) return; refresh(); st.waitDel.push(id); st.waitAdd = st.waitAdd.filter(function (w) { return w.id !== id; }); commit("data"); }
    function clear() { st = emptyV2(); save(); apply(); emit("data"); }

    /* ---------- life cycle ---------- */
    function load() { var raw = rawGet(KEY); st = parse(raw); lastRaw = raw; return st; }
    function attach(data) {
      if (!data || !data.patients || !data.appointments) return st;
      D = data; seedOf(); load(); apply();
      if (migrate()) { save(); apply(); }
      return st;
    }
    function reload() { if (refresh()) emit("data"); return st; }
    /* another tab saved: re-apply and tell the page (and pick up new website bookings) */
    function onStorage(e) {
      if (!D || !e) return;
      if (e.key === KEY || e.key === null) { if (refresh()) emit("data"); }
      else if (e.key === "tamargi.webchat") { refresh(); if (importWebchat()) commit("data"); }
      else if (e.key === IDDOC_KEY) emit("data");
    }

    var API = {
      KEY: KEY, VERSION: VERSION, CAPS: CAPS, SLOT_CHOICES: SLOT_CHOICES, RELS: RELS, MAX_TRIES: MAX_TRIES, LOCK_MS: LOCK_MS, MAX_OPEN: MAX_OPEN, MAX_HH_OPEN: MAX_HH_OPEN,
      create: create, attach: attach, load: load, save: save, reload: reload, reset: reset, apply: apply, onStorage: onStorage,
      on: function (fn) { if (typeof fn === "function" && listeners.indexOf(fn) < 0) listeners.push(fn); return fn; },
      off: function (fn) { var i = listeners.indexOf(fn); if (i > -1) listeners.splice(i, 1); },
      state: function () { return st; }, data: function () { return D; },
      findHousehold: findHousehold, verifyDob: verifyDob, parseDob: parseDob, createHousehold: createHousehold, addMember: addMember,
      moveMember: moveMember, listMembers: listMembers, project: project, nextFileNo: nextFileNo, editPatient: editPatient, confirmPatient: confirmPatient,
      slotMin: slotMin, setSlotMin: setSlotMin, hoursOf: hoursOf, setHours: setHours, slotsFor: slotsFor, periodFor: periodFor, windowsFor: function (d, b, iso) { return D ? windowsFor(d, b, iso) : []; },
      bookings: bookings, book: book, cancel: cancel, reschedule: reschedule, patch: patch, openBookingsOf: openBookingsOf, canBook: canBook,
      last: last, setLast: setLast, resolve: resolve,
      kv: { get: kvGet, set: kvSet, del: kvDel },
      setIdDoc: setIdDoc, idDocOf: idDocOf, removeIdDoc: removeIdDoc, cleanIdDoc: cleanIdDoc, IDDOC: IDDOC, IDDOC_KEY: IDDOC_KEY,
      addPatient: addPatient, addAppt: addAppt, link: link, addWait: addWait, removeWait: removeWait, clear: clear,
      parse: parse, parseV1: parseV1, applyV1: applyV1, cleanPatch: cleanPatch, cleanAppt: cleanAppt, bookingRef: bookingRef,
      mobile: mobile, formatMobile: formatMobile, maskMobile: maskMobile, norm: norm, digits: digits, cleanName: cleanName
    };
    return API;
  }

  var Store = create();
  root.TamargiStore = Store;
  /* in the browser: apply this browser's records right after demo-data.js (before any screen indexes ids) */
  if (root.TamargiData && root.document) {
    try { Store.attach(root.TamargiData); } catch (e) { if (root.console) root.console.error(e); }
    if (root.addEventListener) root.addEventListener("storage", function (e) { try { Store.onStorage(e); } catch (err) { if (root.console) root.console.error(err); } });
  }
  if (typeof module !== "undefined" && module.exports) module.exports = Store;
})(typeof window !== "undefined" ? window : globalThis);
