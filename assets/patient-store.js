/* =====================================================================
   Tamargi prototype — patient-store.js  (window.TamargiStore)
   The ONE shared store of the demo: patient files, customer accounts (D108: the responsible person who
   books, is contacted and pays; one mobile = one account per org; 1..n patient files per account; a
   patient has one PRIMARY account and may have secondary ones), bookings and their changes,
   booking-slot settings and working hours. Everything a screen creates or changes lives in
   localStorage "tamargi.demo" (v3; v2 "households" are read and migrated to accounts), so every tab
   and every screen of the browser sees the same data. No DOM, no innerHTML.

   Load order: demo-data.js -> patient-store.js (applies the overlay to window.TamargiData at
   load) -> page data modules (queue-logic.js, webchat.js, ...) -> shell.js -> page script.

   API (all validated; nothing read back is trusted beyond its shape; nothing throws):
     KEY, VERSION, create(opts)               create(opts) = a separate instance (tests: two "tabs")
     attach(D) / load() / save() / reload() / reset() / on(fn) / off(fn) / state()
     findAccount(org, mobile)                 -> {account, household, holder, primary, person, members:[{patient, rel, primary}], via} | null
                                                 via "account" (the account's number) | "member" (a patient's own number)
     verifyDob(accountId, input, now, personId) -> {ok, tries, left, locked, lockUntil, code, person}  (3 tries, then 15 min)
                                                 checks the patient on his own number, else the customer (own patient file or account DOB)
     parseDob(input, today)                   -> "YYYY-MM-DD" | null  (Arabic digits, d/m/yyyy, yyyy-mm-dd)
     createAccount(org, mobile, fields, meta) -> {ok, account, household, patient|null}   meta.patient: the customer is also a patient
     addMember(accountId, fields, meta)       -> patient | null    a new patient file under the account {ar, en, sex, dob, rel, mobile?}
     linkPatient(accountId, patientId, rel, by) / unlinkPatient(accountId, patientId, by) / setPrimaryAccount(patientId, accountId, by)
     transferPatient(patientId, {mobile, email?}, by, {keepOld}) -> {ok, account}   (a child grows up: own account, history kept)
     moveMember(patientId, toAccountId, rel, by) -> {ok, code}   (reception only, logged)
     editAccount(accountId, fields) / accountsOf(patientId) / projectAccount(account, role) / log(filter)
     findHousehold / createHousehold: the same calls under their older names (household = the account's family view)
     listMembers(accountId, role) / project(patient, role) / nextFileNo(org) / editPatient(id, fields)
     slotMin(doctor) / setSlotMin(org, doctor|null, min) / hoursOf(doctor) / setHours(doctor, week)
     slotsFor({doctor, branch, date, visitType, now}) -> [{h, free, reason, appt, branch, session}]
     periodFor({doctor, branch, date, session, now}) -> {n, eta, full, closed, from, to, limit, booked}
     bookings(filter) / book(o) / cancel(id, o) / reschedule(id, o) / patch(id, fields)
     openBookingsOf(patient) / canBook(patient, doctor, date)
     last(kind) / setLast(kind, id) / resolve(param, kind, fallback)   ("last" -> the last one created)
     kv.get(key) / kv.set(key, value) / kv.del(key)   localStorage, read-through from sessionStorage
     setIdDoc(patientOrAccountId, doc, by) -> {ok, doc, stored} | {ok:false, code}   ID card / passport / birth certificate ("tamargi.iddocs")
     idDocOf(id, role, userId) -> doc | null   D109: reception, cashier, owner, manager, and a doctor only when he is the
                                               tenant owner; never a nurse, an assistant or another doctor
     canSeeIdDoc(role, userId) / removeIdDoc(id)
     addPatient / addAppt / link / addWait / removeWait / clear   (used by TamargiQueue.store)
     parseV1 / applyV1 / cleanPatch / bookingRef / mobile / formatMobile / norm  (pure helpers)
   ===================================================================== */
(function (root) {
  "use strict";

  var KEY = "tamargi.demo", VERSION = 3;
  var CAPS = { patients: 300, accounts: 300, appts: 600, patch: 600, edits: 300, waitAdd: 60, waitDel: 60, moves: 50, dob: 100 };
  var ID = /^[\w-]{1,40}$/, XID = /^x-[\w-]{1,38}$/, HHID = /^(?:hh|ca)-[\w-]{1,60}$/, ACID = /^ca-[\w-]{1,60}$/, DATE = /^\d{4}-\d{2}-\d{2}$/, REF = /^[A-Z]{3}-\d{4}-\d{4}$/;
  var STATUSES = ["booked", "confirmed", "arrived", "waiting", "called", "inroom", "done", "left", "noshow", "cancelled"];
  var PRIORITY_IDS = ["normal", "urgent", "elderly", "pregnant", "child"];
  var VISIT_TYPES = ["new", "followup", "urgent", "home", "procedure"];
  var RELS = ["self", "spouse", "son", "daughter", "father", "mother", "sibling", "other"];
  var P_SOURCES = ["seed", "reception", "web", "whatsapp", "inbox"];
  var A_SOURCES = ["phone", "whatsapp", "walkin", "online"];
  var CHANNELS = ["web", "phone", "whatsapp", "walkin", "inbox", "visit"];
  var SLOT_CHOICES = [10, 15, 20, 30, 45, 60];
  var OPEN = { booked: 1, confirmed: 1 };
  var MSG_TYPES = ["lab", "rx", "invoice", "reminder"], MSG_CHANNELS = ["whatsapp", "sms", "email"];
  var LOG_KINDS = ["move", "link", "unlink", "primary", "transfer", "create"];
  var EMAIL = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,24}$/;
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

  /* ---------- v3 state (v2 is read and migrated: households -> accounts, "hh-" ids -> "ca-") ---------- */
  function emptyV2() {
    return { v: VERSION, savedAt: 0, patients: [], patientEdits: {}, accounts: [], appts: [], apptPatch: {}, waitAdd: [], waitDel: [],
      settings: { slot: {}, hours: {} }, last: {}, dob: {}, moves: [] };
  }
  function toAcc(id) { return String(id == null ? "" : id).replace(/^hh-/, "ca-"); }
  function cleanPatient(p) {
    if (!p || !XID.test(p.id) || !ID.test(p.org) || !cleanName(p.ar) || !(p.en == null || p.en === "" || cleanName(p.en)) || (p.sex !== "M" && p.sex !== "F")) return null;
    if (!str(p.fileNo, 10) || !ID.test(p.regBranch) || !(p.dob == null || DATE.test(p.dob))) return null;
    if (!(p.mobile == null || mobile(p.mobile) === p.mobile)) return null;
    /* memberships live on the accounts only (account.members); a patient record holds identity, never billing */
    return { id: p.id, org: p.org, fileNo: p.fileNo, ar: cleanName(p.ar), en: cleanName(p.en) || cleanName(p.ar), sex: p.sex, dob: p.dob || null, dobApprox: p.dobApprox === true,
      mobile: p.mobile || null, regBranch: p.regBranch,
      nationalId: /^\d{14}$/.test(p.nationalId || "") ? p.nationalId : null, payer: cleanPayer(p.payer),
      area: q2(p.area) && plainArea(p.area.ar) ? { ar: p.area.ar, en: plainArea(p.area.en) ? p.area.en : p.area.ar } : null,
      source: P_SOURCES.indexOf(p.source) > -1 ? p.source : "reception", provisional: p.provisional === true, child: p.child === true,
      createdAt: num(p.createdAt) ? p.createdAt : 0, by: ID.test(p.by || "") ? p.by : null };
  }
  /* message preferences: per message type the channels to use; patientCopy = also the patient's own mobile (adults) */
  function cleanPrefs(x) {
    var o = { patientCopy: !(x && x.patientCopy === false) };
    MSG_TYPES.forEach(function (t) {
      var v = x && Array.isArray(x[t]) ? x[t].filter(function (c, i, a) { return MSG_CHANNELS.indexOf(c) > -1 && a.indexOf(c) === i; }) : null;
      o[t] = v && v.length ? v : ["whatsapp"];
    });
    return o;
  }
  /* a customer account (v2 household: primary = the holder patient, every member primary) */
  function cleanAccount(a) {
    if (!a || !HHID.test(a.id || "") || !ID.test(a.org || "") || !mobile(a.mobile)) return null;
    var id = toAcc(a.id), selfId = a.self !== undefined ? a.self : a.primary;
    var self = ID.test(selfId || "") ? selfId : null, ar = cleanName(a.ar), en = cleanName(a.en) || ar;
    if (!ACID.test(id) || (!self && !ar)) return null;
    var members = [], seen = {};
    (Array.isArray(a.members) ? a.members : []).slice(0, 20).forEach(function (m) {
      if (!m || !ID.test(m.patient || "") || RELS.indexOf(m.rel) < 0 || seen[m.patient]) return; seen[m.patient] = 1;
      members.push({ patient: m.patient, rel: m.patient === self ? "self" : (m.rel === "self" ? "other" : m.rel), primary: m.primary !== false });
    });
    if (self && !seen[self]) members.unshift({ patient: self, rel: "self", primary: true });
    return { id: id, org: a.org, mobile: mobile(a.mobile), self: self, ar: ar || null, en: en || null, sex: a.sex === "M" || a.sex === "F" ? a.sex : null,
      dob: DATE.test(a.dob || "") ? a.dob : null, email: typeof a.email === "string" && EMAIL.test(a.email) ? a.email : null,
      address: q2(a.address) && plainArea(a.address.ar) ? { ar: a.address.ar, en: plainArea(a.address.en) ? a.address.en : a.address.ar } : null,
      prefs: cleanPrefs(a.prefs), members: members, createdAt: num(a.createdAt) ? a.createdAt : 0, source: P_SOURCES.indexOf(a.source) > -1 ? a.source : "reception" };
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
    var s = emptyV2(); if (!o || typeof o !== "object" || (o.v !== VERSION && o.v !== 2)) return s;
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
    var seenH = {}, accs = Array.isArray(o.accounts) ? o.accounts : Array.isArray(o.households) ? o.households : [];
    accs.slice(-CAPS.accounts).forEach(function (h) { var c = cleanAccount(h); if (c && !seenH[c.id]) { seenH[c.id] = 1; s.accounts.push(c); } });
    /* v2 files carried household + rel: a v2 household that lost a member record still gets it back */
    if (o.v === 2) (Array.isArray(o.patients) ? o.patients : []).forEach(function (p) {
      var hid = p && HHID.test(p.household || "") ? toAcc(p.household) : null, acc = hid ? s.accounts.filter(function (x) { return x.id === hid; })[0] : null;
      if (acc && ID.test(p.id || "") && !acc.members.some(function (m) { return m.patient === p.id; }) && RELS.indexOf(p.rel) > -1) acc.members.push({ patient: p.id, rel: p.rel, primary: true });
    });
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
    if (o.last && typeof o.last === "object") ["patient", "appt", "booking", "invoice", "account"].forEach(function (k) { if (ID.test(o.last[k] || "")) s.last[k] = o.last[k]; });
    if (o.dob && typeof o.dob === "object") Object.keys(o.dob).slice(0, CAPS.dob).forEach(function (h) { var r = o.dob[h]; if (HHID.test(h) && r && num(r.n) && num(r.until)) s.dob[toAcc(h)] = { n: Math.max(0, Math.min(9, r.n | 0)), until: r.until }; });
    /* the account log: moves, links, primary changes, transfers (v2 "moves" are kept as kind "move") */
    s.moves = (Array.isArray(o.moves) ? o.moves : []).filter(function (m) { return m && ID.test(m.patient) && (m.from == null || HHID.test(m.from)) && (m.to == null || HHID.test(m.to)) && num(m.at); }).slice(-CAPS.moves)
      .map(function (m) { return { patient: m.patient, kind: LOG_KINDS.indexOf(m.kind) > -1 ? m.kind : "move", from: m.from ? toAcc(m.from) : null, to: m.to ? toAcc(m.to) : null,
        rel: RELS.indexOf(m.rel) > -1 ? m.rel : "other", by: ID.test(m.by || "") ? m.by : null, at: m.at }; });
    return s;
  }

  /* ---------- role visibility (one matrix for every screen) ---------- */
  /* idDoc = the ID document (national ID, passport, birth certificate) taken at the desk; it is customer-account AND patient
     identity data (D109): reception, cashier, owner, manager; a doctor only when he is the tenant owner ("owner"); never a
     nurse, a doctor's assistant (secretary) or a doctor who is not the owner.
     account = what the role sees of the customer account: "full" (contact, preferences, invoices, balance), "contact"
     (name, mobile, patients), "name" (name and patients only) */
  var ROLE = {
    all:       { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 1, clinical: 1, account: "full" },
    owner:     { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 0, clinical: 0, account: "full" },
    manager:   { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: 1, payer: 1, money: "full", allergies: 0, clinical: 0, account: "full" },
    reception: { dob: 1, mobile: 1, family: 1, nid: "last4", idDoc: 1, payer: 1, money: "full", allergies: 1, clinical: 0, account: "full" },
    cashier:   { dob: 0, mobile: 1, family: 0, nid: 0, idDoc: 1, payer: 1, money: "full", allergies: 0, clinical: 0, account: "full" },
    nurse:     { dob: 1, mobile: 0, family: "guardian", nid: 0, idDoc: 0, payer: 0, money: 0, allergies: 1, clinical: 1, account: "name" },
    doctor:    { dob: 1, mobile: 1, family: 1, nid: "full", idDoc: "owner", payer: 1, money: "discreet", allergies: 1, clinical: 1, account: "contact" },
    secretary: { dob: 1, mobile: 1, family: 1, nid: 0, idDoc: 0, payer: 0, money: 0, allergies: 1, clinical: 1, account: "contact" }
  };
  var CLINICAL = ["chronic", "activeMeds", "history", "pregnancy", "pregnant", "bloodGroup", "birth", "parents", "nka", "allergyInfo", "note"];
  var BASE_FIELDS = ["id", "org", "fileNo", "ar", "en", "sex", "age", "child", "household", "account", "rel", "regBranch", "provisional", "source", "followupUntil", "area"];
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
    if (R.family === 1) { o.family = clone(p.family || []); o.guardian = clone(p.guardian || null); o.accounts = clone(p.accounts || []); }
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
  /* -> a copy of the customer account with only what that role may see; balance = {debt, deposit} (owner, reception, cashier) */
  function projectAccount(a, role, balance) {
    if (!a) return null;
    if (role === "web" || role === "patient") return { id: a.id, org: a.org, ar: firstName(a.ar), en: firstName(a.en), mobile: maskMobile(a.mobile), projected: "web" };
    var R = ROLE[role] || ROLE.reception, lvl = R.account || "name";
    var o = { id: a.id, org: a.org, ar: a.ar, en: a.en, sex: a.sex || null, self: a.self || null, projected: role, level: lvl,
      members: (a.members || []).map(function (m) { return { patient: m.patient, rel: m.rel, primary: !!m.primary }; }) };
    if (lvl === "full" || lvl === "contact") o.mobile = a.mobile;
    if (lvl === "full") {
      o.email = a.email || null; o.address = clone(a.address || null); o.prefs = clone(a.prefs || cleanPrefs(null)); o.source = a.source; o.createdAt = a.createdAt;
      if (R.dob) o.dob = a.dob || null;
      if (balance) { o.debt = balance.debt || 0; o.deposit = balance.deposit || 0; }
    } else if (R.money === "discreet" && balance) o.hasBalance = (balance.debt || 0) > 0;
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
      var s = { pids: {}, aids: {}, accounts: clone(D.accounts || []), waitlist: clone(D.waitlist || []), slot: clone(D.slotSettings || {}), pbase: {}, abase: {} };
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
      /* customer accounts: the seed, then this browser's created / changed accounts (D.households is rebuilt from them) */
      var exists = {}; D.patients.forEach(function (p) { exists[p.id] = 1; });
      var H = clone(seed.accounts || []), byId = {};
      H.forEach(function (h, i) { byId[h.id] = i; });
      st.accounts.forEach(function (h) {
        if (!D.org(h.org)) return;
        var c = clone(h); if (own(byId, c.id)) H[byId[c.id]] = c; else { byId[c.id] = H.length; H.push(c); }
      });
      H.forEach(function (h) { h.members = h.members.filter(function (m) { return exists[m.patient]; }); if (h.self && !exists[h.self]) h.self = null; });
      D.accounts = H.filter(function (h) { return h.self || h.ar; });
      if (D.linkAccounts) D.linkAccounts();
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
      st.patients = st.patients.slice(-CAPS.patients); st.accounts = st.accounts.slice(-CAPS.accounts); st.appts = st.appts.slice(-CAPS.appts);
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
    /* the stored copy of an account (a seeded one is copied in the first time it changes) */
    function accRec(id) {
      id = toAcc(id);
      var h = findIn(st.accounts, id); if (h) return h;
      var d = D.account ? D.account(id) : null; if (!d) return null;
      h = cleanAccount(d); if (!h) return null;
      st.accounts.push(h); return h;
    }
    function accIdOf(org, m) {
      var id = "ca-" + org + "-" + m;
      return findIn(st.accounts, id) || (D.account && D.account(id)) ? id + "-" + nowMs().toString(36) : id;
    }
    function newAccount(org, m, source) {
      return { id: accIdOf(org, m), org: org, mobile: m, self: null, ar: null, en: null, sex: null, dob: null, email: null, address: null, prefs: cleanPrefs(null),
        members: [], createdAt: nowMs(), source: P_SOURCES.indexOf(source) > -1 && source !== "seed" ? source : "reception" };
    }
    function logPush(kind, pid, from, to, rel, by) {
      st.moves.push({ patient: pid, kind: kind, from: from || null, to: to || null, rel: RELS.indexOf(rel) > -1 ? rel : "other", by: ID.test(by || "") ? by : null, at: nowMs() });
    }
    function newId(prefix) { return prefix + nowMs().toString(36) + "-" + Math.floor(Math.random() * 1296).toString(36); }
    function placePatient(rec, viaId, relHint) {
      /* put a new patient under an account: the contact person's account, else the account of the number, else a new one */
      var via = viaId ? D.patient(viaId) : null;
      if (via && via.account && via.org === rec.org) { var a1 = accRec(via.account); if (a1) { a1.members.push({ patient: rec.id, rel: relHint || "other", primary: true }); return; } }
      if (rec.mobile) {
        var f = findAccount(rec.org, rec.mobile);
        if (f) { var a2 = accRec(f.account.id); a2.members.push({ patient: rec.id, rel: relHint || "other", primary: true }); rec.mobile = null; return; }
        var acc = newAccount(rec.org, rec.mobile, rec.source); acc.self = rec.id; acc.members.push({ patient: rec.id, rel: "self", primary: true });
        st.accounts.push(acc);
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
    /* bookings made with the website assistant (localStorage "tamargi.webchat") -> appointments, attached to the account of the number */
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
        /* who is the booking for: a patient of the account with the same name, else a new (provisional) file on that account */
        var f = findAccount(c.org, m), pid = null, name = cleanName(c.name) || null;
        if (f && name) f.members.forEach(function (x) { if (!pid && (norm(x.patient.ar) === norm(name) || norm(firstName(x.patient.ar)) === norm(firstName(name)))) pid = x.patient.id; });
        if (!pid) {
          if (!name) return;
          var rec = cleanPatient({ id: "x-pw-" + c.id.slice(4), org: c.org, fileNo: nextFileNo(c.org), ar: name, en: name, sex: c.sex === "F" ? "F" : "M", dob: null,
            mobile: f ? null : m, regBranch: c.branch, source: "web", provisional: true, createdAt: num(c.created) ? c.created : nowMs() });
          if (!rec) return;
          if (findIn(st.patients, rec.id)) pid = rec.id;
          else {
            st.patients.push(rec); apply();
            if (f) accRec(f.account.id).members.push({ patient: rec.id, rel: "other", primary: true });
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

    /* ---------- customer accounts and recognition ---------- */
    /* the number of an account, else a patient's own number (that patient is then "the person on this number") */
    function findAccount(org, mob) {
      if (!D || !D.accounts) return null;
      var m = mobile(mob); if (!m) return null;
      var acc = D.accounts.filter(function (a) { return a.org === org && a.mobile === m; })[0] || null, via = "account", person = null;
      if (!acc) {
        person = D.patients.filter(function (p) { return p.org === org && p.mobile === m && p.account; })[0] || null;
        acc = person ? D.account(person.account) : null; via = "member";
      }
      if (!acc) return null;
      var holder = acc.self ? D.patient(acc.self) : D.accountHolder(acc.id);
      var members = acc.members.map(function (x) { return { patient: D.patient(x.patient), rel: x.rel, primary: !!x.primary }; }).filter(function (x) { return x.patient && !x.patient.holder; })
        .sort(function (a, b) { return (a.rel === "self" ? -1 : 0) - (b.rel === "self" ? -1 : 0) || (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || (a.patient.dob < b.patient.dob ? -1 : 1); });
      return { account: acc, household: D.household(acc.id), holder: holder, primary: holder, person: person || holder, members: members, via: via };
    }
    function dobMatch(who, iso) { return !!who && !!who.dob && (who.dob === iso || (who.dobApprox && String(who.dob).slice(0, 4) === iso.slice(0, 4))); }
    function verifyDob(accId, input, now, personId) {
      var none = { ok: false, code: "unknown", tries: 0, left: MAX_TRIES, locked: false, lockUntil: null };
      if (!D) return none;
      refresh();
      var id = toAcc(accId), acc = D.account(id); if (!acc) return none;
      var t = num(now) ? now : nowMs(), rec = st.dob[id] || { n: 0, until: 0 };
      if (rec.until > t) return { ok: false, code: "locked", tries: rec.n, left: 0, locked: true, lockUntil: rec.until };
      if (rec.until && rec.until <= t) rec = { n: 0, until: 0 };
      var iso = parseDob(input, D.today);
      if (!iso) return { ok: false, code: "format", tries: rec.n, left: MAX_TRIES - rec.n, locked: false, lockUntil: null };
      /* the patient on his own number, else the customer: his own patient file or the account's date of birth */
      var inAcc = personId && personId !== acc.id && acc.members.some(function (m) { return m.patient === personId; });
      var who = inAcc ? D.patient(personId) : (acc.self ? D.patient(acc.self) : D.accountHolder(acc.id));
      if (who && !who.dob && !inAcc) who = acc.members.map(function (m) { return D.patient(m.patient); }).filter(function (p) { return dobMatch(p, iso); })[0] || null;
      if (dobMatch(who, iso)) { if (st.dob[id]) { delete st.dob[id]; save(); } return { ok: true, code: "ok", tries: 0, left: MAX_TRIES, locked: false, lockUntil: null, person: who.id }; }
      rec.n++; if (rec.n >= MAX_TRIES) rec.until = t + LOCK_MS;
      st.dob[id] = rec; save();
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
    function addressOf(v) { var s = typeof v === "string" ? v.trim() : q2(v) ? v.ar : ""; return plainArea(s) ? { ar: s, en: q2(v) && plainArea(v.en) ? v.en : s } : null; }
    /* a new customer account on a mobile. asPatient: the customer is also a patient (own patient file, relation "self") */
    function createAccountIn(org, mob, fields, meta, asPatient) {
      if (!D || !D.org(org)) return { ok: false, code: "invalid", field: "org" };
      refresh();
      fields = fields || {}; meta = meta || {};
      var m = mobile(mob); if (!m) return { ok: false, code: "invalid", field: "mobile" };
      var f = findAccount(org, m); if (f) return { ok: false, code: "exists", account: f.account, household: f.household, found: f };
      if (fields.email && !EMAIL.test(String(fields.email).trim())) return { ok: false, code: "invalid", field: "email" };
      var acc = newAccount(org, m, meta.source), rec = null;
      acc.email = fields.email ? String(fields.email).trim() : null; acc.address = addressOf(fields.address); acc.prefs = cleanPrefs(fields.prefs);
      if (asPatient) {
        var r = person(org, fields, meta); if (!r.rec) return { ok: false, code: "invalid", field: r.field || "name" };
        rec = r.rec; rec.mobile = m; st.patients.push(rec);
        acc.self = rec.id; acc.members.push({ patient: rec.id, rel: "self", primary: true });
        st.last.patient = rec.id;
      } else {
        var ar = cleanName(fields.ar || fields.name); if (!ar) return { ok: false, code: "invalid", field: "name" };
        var dob = fields.dob ? parseDob(fields.dob, D.today) : null; if (fields.dob && !dob) return { ok: false, code: "invalid", field: "dob" };
        acc.ar = ar; acc.en = cleanName(fields.en) || ar; acc.sex = fields.sex === "M" || fields.sex === "F" ? fields.sex : null; acc.dob = dob;
      }
      st.accounts.push(acc); st.last.account = acc.id;
      logPush("create", rec ? rec.id : acc.id, null, acc.id, "self", meta.by);
      commit("data");
      return { ok: true, account: D.account(acc.id), household: D.household(acc.id), patient: rec ? D.patient(rec.id) : null };
    }
    function createAccount(org, mob, fields, meta) { return createAccountIn(org, mob, fields, meta, !!(meta && meta.patient)); }
    function createHousehold(org, mob, fields, meta) { return createAccountIn(org, mob, fields, meta, true); }
    /* a new patient file under the account. rel "self" = the customer himself becomes a patient */
    function addMember(accId, fields, meta) {
      if (!D) return null;
      refresh();
      var acc = D.account(toAcc(accId)); if (!acc) return null;
      fields = fields || {};
      var r = person(acc.org, fields, meta); if (!r.rec) return null;
      var rec = r.rec, rel = RELS.indexOf(fields.rel) > -1 ? fields.rel : "other";
      if (rel === "self" && acc.self) rel = "other";
      /* the same person typed twice (same name and birth date) is not a new file */
      var dup = acc.members.map(function (x) { return D.patient(x.patient); }).filter(function (p) { return p && norm(p.ar) === norm(rec.ar) && p.dob === rec.dob; })[0];
      if (dup) return dup;
      var m = fields.mobile ? mobile(fields.mobile) : null;
      if (fields.mobile && !m) return null;
      if (m && m !== acc.mobile && findAccount(acc.org, m)) return null;      /* that number already belongs to another account or patient */
      rec.mobile = m && m !== acc.mobile ? m : (rel === "self" ? acc.mobile : null);
      st.patients.push(rec);
      var a = accRec(acc.id); a.members.push({ patient: rec.id, rel: rel, primary: true }); if (rel === "self") a.self = rec.id;
      st.last.patient = rec.id;
      commit("data");
      return D.patient(rec.id);
    }
    /* an existing patient file joins another account: secondary (can be contacted and pay), or primary when he has none */
    function linkPatient(accId, pid, rel, by) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var acc = D.account(toAcc(accId)), p = D.patient(pid);
      if (!acc || !p || p.holder || p.org !== acc.org) return { ok: false, code: "invalid" };
      if (acc.members.some(function (m) { return m.patient === pid; })) return { ok: true, code: "same" };
      var r = RELS.indexOf(rel) > 0 ? rel : "other", prim = !p.account;
      accRec(acc.id).members.push({ patient: pid, rel: r, primary: prim });
      logPush("link", pid, null, acc.id, r, by);
      commit("data");
      return { ok: true, code: "linked", primary: prim };
    }
    function unlinkPatient(accId, pid, by) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var acc = D.account(toAcc(accId)), m = acc ? acc.members.filter(function (x) { return x.patient === pid; })[0] : null;
      if (!m) return { ok: false, code: "invalid" };
      if (acc.self === pid) return { ok: false, code: "self" };
      if (m.primary) return { ok: false, code: "primary" };
      var a = accRec(acc.id); a.members = a.members.filter(function (x) { return x.patient !== pid; });
      logPush("unlink", pid, acc.id, null, m.rel, by);
      commit("data");
      return { ok: true, code: "unlinked" };
    }
    /* which account owns the patient's medical-record consent and is billed by default */
    function setPrimaryAccount(pid, accId, by) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var p = D.patient(pid), id = toAcc(accId);
      if (!p || p.holder || !(p.accounts || []).some(function (x) { return x.account === id; })) return { ok: false, code: "invalid" };
      if (p.account === id) return { ok: true, code: "same" };
      var old = p.account;
      p.accounts.forEach(function (x) { var a = accRec(x.account); if (a) a.members.forEach(function (m) { if (m.patient === pid) m.primary = x.account === id; }); });
      logPush("primary", pid, old, id, null, by);
      commit("data");
      return { ok: true, code: "primary" };
    }
    /* the patient gets his own account (a child grows up): same patient file and history; the old account stays as a
       secondary link unless keepOld is false */
    function transferPatient(pid, fields, by, o) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      fields = fields || {}; o = o || {};
      var p = D.patient(pid); if (!p || p.holder) return { ok: false, code: "invalid" };
      var m = mobile(fields.mobile); if (!m) return { ok: false, code: "invalid", field: "mobile" };
      if (fields.email && !EMAIL.test(String(fields.email).trim())) return { ok: false, code: "invalid", field: "email" };
      var old = p.account ? D.account(p.account) : null;
      if (old && old.self === pid) return { ok: false, code: "self" };
      var found = findAccount(p.org, m);
      if (found && !(found.via === "member" && found.person && found.person.id === pid)) return { ok: false, code: "exists", found: found };
      var acc = newAccount(p.org, m, "reception");
      acc.self = pid; acc.members.push({ patient: pid, rel: "self", primary: true });
      acc.email = fields.email ? String(fields.email).trim() : null; acc.prefs = cleanPrefs(fields.prefs);
      (p.accounts || []).forEach(function (x) {
        var a = accRec(x.account); if (!a) return;
        if (old && x.account === old.id && o.keepOld === false) a.members = a.members.filter(function (mm) { return mm.patient !== pid; });
        else a.members.forEach(function (mm) { if (mm.patient === pid) mm.primary = false; });
      });
      st.accounts.push(acc);
      var xr = findIn(st.patients, pid);
      if (xr) xr.mobile = m; else { var cur = st.patientEdits[pid] || {}; cur.mobile = m; st.patientEdits[pid] = cur; }
      st.last.account = acc.id;
      logPush("transfer", pid, old ? old.id : null, acc.id, "self", by);
      commit("data");
      return { ok: true, code: "transferred", account: D.account(acc.id) };
    }
    /* the patient's primary account changes to another one (reception, logged) */
    function moveMember(pid, toId, rel, by) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var p = D.patient(pid), to = D.account(toAcc(toId));
      if (!p || p.holder || !to || p.org !== to.org) return { ok: false, code: "invalid" };
      if (p.account === to.id) return { ok: true, code: "same" };
      var from = p.account ? D.account(p.account) : null;
      if (from && from.self === pid) return { ok: false, code: "primary" };
      var r = RELS.indexOf(rel) > 0 ? rel : "other";
      if (from) { var hf = accRec(from.id); hf.members = hf.members.filter(function (x) { return x.patient !== pid; }); }
      var ht = accRec(to.id), have = ht.members.filter(function (x) { return x.patient === pid; })[0];
      if (have) { have.primary = true; have.rel = r; } else ht.members.push({ patient: pid, rel: r, primary: true });
      (p.accounts || []).forEach(function (x) { if (x.account === to.id || (from && x.account === from.id)) return; var a = accRec(x.account); if (a) a.members.forEach(function (mm) { if (mm.patient === pid) mm.primary = false; }); });
      logPush("move", pid, from ? from.id : null, to.id, r, by);
      commit("data");
      return { ok: true, code: "moved" };
    }
    /* contact details and preferences of the account; name / sex / date of birth only when the customer is not a patient
       (otherwise they follow his patient file) -> {ok, account} | {ok:false, code, field} */
    function editAccount(accId, fields) {
      if (!D) return { ok: false, code: "invalid" };
      refresh();
      var acc = D.account(toAcc(accId)); if (!acc) return { ok: false, code: "invalid" };
      fields = fields || {};
      var a = accRec(acc.id);
      if (fields.mobile != null) {
        var m = mobile(fields.mobile); if (!m) return { ok: false, code: "invalid", field: "mobile" };
        var other = m !== acc.mobile ? findAccount(acc.org, m) : null;
        if (other && other.account.id !== acc.id) return { ok: false, code: "exists", field: "mobile" };
        a.mobile = m;
        if (a.self) { var xr = findIn(st.patients, a.self); if (xr) xr.mobile = m; else { var cur = st.patientEdits[a.self] || {}; cur.mobile = m; st.patientEdits[a.self] = cur; } }
      }
      if (fields.email !== undefined) {
        var e = fields.email == null ? "" : String(fields.email).trim();
        if (e && !EMAIL.test(e)) return { ok: false, code: "invalid", field: "email" };
        a.email = e || null;
      }
      if (fields.address !== undefined) a.address = addressOf(fields.address);
      if (fields.prefs) a.prefs = cleanPrefs(fields.prefs);
      if (!a.self) {
        if (fields.ar !== undefined) { var ar = cleanName(fields.ar); if (!ar) return { ok: false, code: "invalid", field: "name" }; a.en = cleanName(fields.en) || (ar !== a.ar ? ar : a.en); a.ar = ar; }
        else if (fields.en !== undefined && cleanName(fields.en)) a.en = cleanName(fields.en);
        if (fields.sex === "M" || fields.sex === "F") a.sex = fields.sex;
        if (fields.dob) { var d = parseDob(fields.dob, D.today); if (!d) return { ok: false, code: "invalid", field: "dob" }; a.dob = d; }
      }
      commit("data");
      return { ok: true, code: "ok", account: D.account(acc.id) };
    }
    function accountsOf(pid) { return D && D.accountsOfPatient ? D.accountsOfPatient(pid) : []; }
    function logOf(f) {
      f = f || {};
      return st.moves.filter(function (m) { return (!f.patient || m.patient === f.patient) && (!f.account || m.from === toAcc(f.account) || m.to === toAcc(f.account)); }).map(clone);
    }
    function linkInternal(a, b, relAB) {
      var pa = findIn(D.patients, a), pb = findIn(D.patients, b); if (!pa || !pb || pa.org !== pb.org) return false;
      if (pa.account && pa.account === pb.account) return false;
      var ha = pa.account ? D.account(pa.account) : null; if (!ha) return false;
      var rel = ha.self === pa.id ? relFromFamily(relAB, pb.sex) : "other";
      var hb = pb.account ? D.account(pb.account) : null;
      if (hb && hb.self === pb.id && hb.members.length > 1) return false;
      if (hb) {
        var x = accRec(hb.id); x.members = x.members.filter(function (m) { return m.patient !== pb.id; });
        if (x.self === pb.id) x.self = null;
        if (!x.members.length && !x.ar) st.accounts = st.accounts.filter(function (h) { return h.id !== x.id; });
      }
      accRec(ha.id).members.push({ patient: pb.id, rel: rel, primary: true });
      var xr = findIn(st.patients, pb.id); if (xr && xr.mobile === ha.mobile) xr.mobile = null;
      return true;
    }
    function listMembers(accId, role) {
      var acc = D && D.account(toAcc(accId)); if (!acc) return [];
      return acc.members.slice().sort(function (a, b) { return (a.rel === "self" ? -1 : 0) - (b.rel === "self" ? -1 : 0); })
        .map(function (m) { var p = D.patient(m.patient); if (!p) return null; var o = project(p, role); o.rel = m.rel; o.primary = !!m.primary; return o; }).filter(Boolean);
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
      if (f.household || f.account) { var hh = D.account(toAcc(f.account || f.household)); hhP = {}; (hh ? hh.members : []).forEach(function (m) { hhP[m.patient] = 1; }); }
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
      var p = D.patient(pid), hh = p && p.account ? D.account(p.account) : null;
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
      if (!doc || !br || !p || p.holder || doc.org !== br.org || p.org !== doc.org || (o.org && o.org !== doc.org) || !DATE.test(o.date || "") || (mode === "slot" && !num(o.from))) return { ok: false, code: "invalid" };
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
    var LAST_KINDS = { patient: "patients", appt: "appointments", booking: "appointments", invoice: "invoices", account: "accounts" };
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
    /* D109: a doctor sees ID documents only when he is the tenant owner (his staff membership has the owner grant) */
    function isOwnerUser(userId) {
      var m = D && D.member && ID.test(userId || "") ? D.member(userId) : null;
      return !!m && (m.grants || []).some(function (g) { return g && g.role === "owner"; });
    }
    function canSeeIdDoc(role, userId) {
      var R = ROLE[role] || ROLE.reception;
      return R.idDoc === 1 || (R.idDoc === "owner" && isOwnerUser(userId));
    }
    function idDocOf(pid, role, userId) {
      if (!canSeeIdDoc(role, userId) || !ID.test(pid || "")) return null;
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
      findAccount: findAccount, findHousehold: findAccount, verifyDob: verifyDob, parseDob: parseDob, createAccount: createAccount, createHousehold: createHousehold, addMember: addMember,
      linkPatient: linkPatient, unlinkPatient: unlinkPatient, setPrimaryAccount: setPrimaryAccount, transferPatient: transferPatient, editAccount: editAccount,
      accountsOf: accountsOf, log: logOf, projectAccount: function (a, role) { return projectAccount(a, role, a && D && D.accountBalance ? D.accountBalance(a.id) : null); },
      canSeeIdDoc: canSeeIdDoc, isOwnerUser: isOwnerUser, MSG_TYPES: MSG_TYPES, MSG_CHANNELS: MSG_CHANNELS, cleanPrefs: cleanPrefs, cleanAccount: cleanAccount,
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
