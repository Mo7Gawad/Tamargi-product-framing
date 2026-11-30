/* =====================================================================
   Tamargi prototype — schedule-rules.js  (window.TamargiSchedule)
   The clinic's booking rules that sit next to the slot length and the hours kept by TamargiStore:
     - booking window (how many days ahead a patient may book),
     - evening mode per doctor ("queue" = a number in the evening queue, "time" = an exact time),
     - the deposit asked after repeat no-shows (count + amount).
   Kept in localStorage "tamargi.bookingRules" through TamargiStore.kv (shared by every tab):
     { v:1, orgs: { <org>: { windowDays, noShowDeposit, depositAmount, evening: { <doctorId>: "queue"|"time" } } } }
   Plus small pure helpers used by settings-clinic, doctor-schedule and the setup wizard:
     weekFromRows(rows)  -> TamargiStore.setHours() week (+ the days clamped at midnight)
     minusHours(windows, cut) -> what is left of a day's windows after a part-day leave
     countSlots(windows, slotMin) -> slot starts that fit
     slotDefault(sp)     -> a sensible slot length for a specialty (setup wizard default)
   Pure core: no DOM. Tests in tests/schedule-rules.test.js.
   ===================================================================== */
(function (root) {
  "use strict";
  var R = {};
  R.KEY = "tamargi.bookingRules";
  R.SLOT_CHOICES = [10, 15, 20, 30, 45, 60];
  R.WINDOW_CHOICES = [7, 14, 21, 30, 60];
  R.NOSHOW_CHOICES = [0, 1, 2, 3];          /* 0 = never ask a deposit */
  R.DEFAULTS = { windowDays: 14, noShowDeposit: 2, depositAmount: 100 };
  var ID = /^[a-z0-9][\w-]{0,40}$/i;

  function int(v) { return typeof v === "number" && isFinite(v) && Math.round(v) === v; }
  R.cleanOrg = function (x) {
    var out = { evening: {} };
    if (!x || typeof x !== "object") return out;
    if (R.WINDOW_CHOICES.indexOf(x.windowDays) > -1) out.windowDays = x.windowDays;
    if (R.NOSHOW_CHOICES.indexOf(x.noShowDeposit) > -1) out.noShowDeposit = x.noShowDeposit;
    if (int(x.depositAmount) && x.depositAmount >= 0 && x.depositAmount <= 5000) out.depositAmount = x.depositAmount;
    if (x.evening && typeof x.evening === "object") Object.keys(x.evening).slice(0, 60).forEach(function (d) {
      if (ID.test(d) && (x.evening[d] === "queue" || x.evening[d] === "time")) out.evening[d] = x.evening[d];
    });
    return out;
  };
  /* anything unreadable -> empty rules (never throws) */
  R.clean = function (raw) {
    var out = { v: 1, orgs: {} };
    if (!raw || typeof raw !== "object" || raw.v !== 1 || !raw.orgs || typeof raw.orgs !== "object") return out;
    Object.keys(raw.orgs).slice(0, 20).forEach(function (o) { if (ID.test(o)) out.orgs[o] = R.cleanOrg(raw.orgs[o]); });
    return out;
  };
  /* the rules of one org with the defaults filled in (deposit amount defaults to the org's setting) */
  R.rulesFor = function (all, org, D) {
    var x = (R.clean(all).orgs[org]) || { evening: {} };
    var amt = D && D.settings && D.settings[org] && int(D.settings[org].depositAmount) ? D.settings[org].depositAmount : R.DEFAULTS.depositAmount;
    return {
      windowDays: x.windowDays || R.DEFAULTS.windowDays,
      noShowDeposit: x.noShowDeposit != null ? x.noShowDeposit : R.DEFAULTS.noShowDeposit,
      depositAmount: x.depositAmount != null ? x.depositAmount : amt,
      evening: x.evening
    };
  };
  R.eveningMode = function (all, org, doctorId) { var r = R.rulesFor(all, org); return r.evening[doctorId] === "time" ? "time" : "queue"; };
  /* does a patient with n no-shows have to pay a deposit? */
  R.depositNeeded = function (rules, noShows) { return !!rules && rules.noShowDeposit > 0 && (noShows || 0) >= rules.noShowDeposit; };
  /* last bookable date (inclusive) from today */
  R.lastDay = function (rules, today, addDays) { return addDays(today, Math.max(1, (rules && rules.windowDays) || R.DEFAULTS.windowDays) - 1); };
  R.setOrg = function (all, org, rules) {
    var c = R.clean(all); if (!ID.test(org || "")) return c;
    c.orgs[org] = R.cleanOrg(rules); return c;
  };

  /* ---------- browser glue (TamargiStore.kv: localStorage, shared by every tab) ---------- */
  function kv() { return root.TamargiStore && root.TamargiStore.kv ? root.TamargiStore.kv : null; }
  R.load = function () { var k = kv(); var raw = null; try { raw = k ? k.get(R.KEY) : null; } catch (e) { raw = null; } return R.clean(raw); };
  R.forOrg = function (org) { return R.rulesFor(R.load(), org, root.TamargiData); };
  R.save = function (org, rules) { var k = kv(); if (!k) return false; return k.set(R.KEY, R.setOrg(R.load(), org, rules)); };

  /* ---------- hours helpers ---------- */
  function hm(v) { if (typeof v === "number") return v; var m = /^(\d{1,2}):(\d{2})$/.exec(String(v || "")); return m ? +m[1] + +m[2] / 60 : NaN; }
  R.hm = hm;
  R.hhmm = function (h) { var t = Math.round(h * 60), hh = Math.floor(t / 60) % 24, mm = t % 60; return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm; };
  /* rows: 7 x (null | [{from:"HH:MM", to:"HH:MM", branch}]) from the weekly table.
     A period that ends at 00:00 means midnight (24); one that runs past midnight is kept up to midnight
     (the day is reported in `clamped`). Bad periods (end before start) are reported in `bad`. */
  R.weekFromRows = function (rows) {
    var week = [], clamped = [], bad = [];
    for (var i = 0; i < 7; i++) {
      var day = rows && rows[i];
      if (!day) { week.push(null); continue; }
      var list = [];
      day.forEach(function (p) {
        if (!p) return;
        var f = hm(p.from), t = hm(p.to);
        if (!(f >= 0)) { bad.push(i); return; }
        if (t === 0) t = 24;
        else if (t <= f) { t = 24; if (clamped.indexOf(i) < 0) clamped.push(i); }
        if (!(t > f)) { bad.push(i); return; }
        list.push({ from: R.hhmm(f), to: t >= 24 ? "24:00" : R.hhmm(t), branch: p.branch || null });
      });
      list.sort(function (a, b) { return hm(a.from) - hm(b.from); });
      for (var k = 1; k < list.length; k++) if (hm(list[k].from) < hm(list[k - 1].to)) { if (bad.indexOf(i) < 0) bad.push(i); }
      week.push(list.length ? list : null);
    }
    return { week: week, clamped: clamped, bad: bad };
  };
  /* windows [{from, to, ...}] (hours as numbers) minus a cut {from, to}: what stays open */
  R.minusHours = function (windows, cut) {
    var out = [];
    (windows || []).forEach(function (w) {
      if (!cut || cut.to <= w.from || cut.from >= w.to) { out.push(copy(w)); return; }
      if (cut.from > w.from) { var a = copy(w); a.to = cut.from; out.push(a); }
      if (cut.to < w.to) { var b = copy(w); b.from = cut.to; out.push(b); }
    });
    return out;
  };
  function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
  R.countSlots = function (windows, slotMin) {
    var n = 0, s = slotMin > 0 ? slotMin : 20;
    (windows || []).forEach(function (w) { var a = Math.round(hm(w.from) * 60), b = Math.round(hm(w.to) * 60); for (var m = a; m + s <= b; m += s) n++; });
    return n;
  };
  /* setup wizard: a first slot length from the specialty (the doctor can change it any time) */
  var SP_SLOT = { peds: 15, gp: 15, derma: 15, ent: 15, ophtha: 15, dent: 30, physio: 30, psych: 45, nutrition: 30, laser: 30, gyn: 20, cardio: 20, onco: 30 };
  R.slotDefault = function (sp) { return SP_SLOT[sp] || 20; };

  root.TamargiSchedule = R;
  if (typeof module !== "undefined" && module.exports) module.exports = R;
})(typeof window !== "undefined" ? window : globalThis);
