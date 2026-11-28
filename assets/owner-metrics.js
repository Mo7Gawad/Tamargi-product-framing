/* =====================================================================
   Tamargi owner metrics  ->  window.TamargiMetrics (module.exports in node)
   Pure maths for the owner dashboard, reports, users & roles, clinic
   settings, services & prices and the setup wizard. No DOM. Every function
   takes plain data (or the shared dataset D) and returns plain objects.
   ===================================================================== */
(function (root, factory) {
  var api = factory();
  root.TamargiMetrics = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var M = {};
  function sum(a, f) { return a.reduce(function (s, x) { return s + f(x); }, 0); }
  function round5(x) { return Math.round(x / 5) * 5; }
  M.round5 = round5;

  /* ---------- Appointment counts: ONE computation for cards and tables ----------
     status buckets: live (arrived/waiting/called/inroom), done, noshow, cancelled, left, upcoming (booked/confirmed).
     rows per doctor (or per key fn), totals = exact sum of rows. */
  var LIVE = { arrived: 1, waiting: 1, called: 1, inroom: 1 };
  M.bucketOf = function (status) {
    if (LIVE[status]) return "live";
    if (status === "done" || status === "noshow" || status === "cancelled" || status === "left") return status;
    return "upcoming";
  };
  M.dayCounts = function (appts, keyFn) {
    keyFn = keyFn || function (a) { return a.doctor; };
    var rows = {}, order = [];
    function blank(k) { return { key: k, total: 0, booked: 0, live: 0, done: 0, noshow: 0, cancelled: 0, left: 0, upcoming: 0 }; }
    appts.forEach(function (a) {
      var k = keyFn(a); if (k == null) return;
      if (!rows[k]) { rows[k] = blank(k); order.push(k); }
      var r = rows[k], b = M.bucketOf(a.status);
      r.total++; r[b]++;
      if (a.source !== "walkin" && a.status !== "cancelled") r.booked++;
    });
    var list = order.map(function (k) { return rows[k]; });
    var totals = blank("total");
    list.forEach(function (r) { Object.keys(totals).forEach(function (f) { if (f !== "key") totals[f] += r[f]; }); });
    totals.noshowRate = totals.booked ? Math.round(totals.noshow / totals.booked * 100) : 0;
    return { rows: list, byKey: rows, totals: totals };
  };

  /* ---------- Doctor share vs clinic share (from D.doctorShare) ---------- */
  M.shares = function (D, invoices) {
    var out = { doctor: 0, clinic: 0, payerPending: 0, revenue: 0, byDoctor: {} };
    invoices.forEach(function (i) {
      if (i.status === "void") return;
      var s = D.doctorShare(i), r = out.byDoctor[i.doctor] = out.byDoctor[i.doctor] || { doctor: i.doctor, visits: 0, doctorShare: 0, clinicShare: 0, revenue: 0, owner: false };
      r.visits++; r.doctorShare += s.doctor; r.clinicShare += s.clinic; r.revenue += s.doctor + s.clinic; if (s.owner) r.owner = true;
      out.doctor += s.doctor; out.clinic += s.clinic; out.payerPending += s.payerPending;
    });
    out.revenue = out.doctor + out.clinic;
    out.rows = Object.keys(out.byDoctor).map(function (k) { return out.byDoctor[k]; }).sort(function (a, b) { return b.revenue - a.revenue; });
    return out;
  };

  /* ---------- Wait (arrived -> in room) and visit length (in room -> done), minutes ---------- */
  M.waitTimes = function (appts, keyFn) {
    keyFn = keyFn || function (a) { return a.doctor; };
    var rows = {}, all = { waits: [], visits: [] };
    appts.forEach(function (a) {
      var t = a.t; if (!t) return;
      var k = keyFn(a), r = rows[k] = rows[k] || { key: k, waits: [], visits: [] };
      if (t.arrived != null && t.inroom != null && t.inroom >= t.arrived) { var w = Math.round((t.inroom - t.arrived) * 60); r.waits.push(w); all.waits.push(w); }
      if (t.inroom != null && t.done != null && t.done >= t.inroom) { var v = Math.round((t.done - t.inroom) * 60); r.visits.push(v); all.visits.push(v); }
    });
    function stat(r) {
      return { key: r.key, n: r.waits.length, avgWait: r.waits.length ? Math.round(sum(r.waits, function (x) { return x; }) / r.waits.length) : null, maxWait: r.waits.length ? Math.max.apply(null, r.waits) : null,
        visits: r.visits.length, avgVisit: r.visits.length ? Math.round(sum(r.visits, function (x) { return x; }) / r.visits.length) : null, maxVisit: r.visits.length ? Math.max.apply(null, r.visits) : null };
    }
    return { rows: Object.keys(rows).map(function (k) { return stat(rows[k]); }).filter(function (r) { return r.n || r.visits; }), totals: stat({ key: "total", waits: all.waits, visits: all.visits }) };
  };

  /* ---------- Most profitable services: revenue - consumables - doctor share ---------- */
  M.serviceProfit = function (D, invoices, top) {
    var rows = {};
    invoices.forEach(function (i) {
      if (i.status === "void") return;
      D.doctorShare(i).lines.forEach(function (l) {
        var r = rows[l.service] = rows[l.service] || { service: l.service, ar: l.ar, en: l.en, count: 0, revenue: 0, materials: 0, doctor: 0, profit: 0 };
        r.count++; r.revenue += l.doctor + l.clinic; r.materials += l.materials; r.doctor += l.doctor;
      });
    });
    var list = Object.keys(rows).map(function (k) { var r = rows[k]; r.profit = r.revenue - r.materials - r.doctor; r.margin = r.revenue ? Math.round(r.profit / r.revenue * 100) : 0; return r; })
      .filter(function (r) { return r.revenue > 0; })
      .sort(function (a, b) { return b.profit - a.profit || b.revenue - a.revenue; });
    return top ? list.slice(0, top) : list;
  };

  /* ---------- Period comparison: arrow + % as text ---------- */
  M.compare = function (cur, prev) {
    var diff = cur - prev, pct = prev ? Math.round(diff / prev * 100) : null;
    return { cur: cur, prev: prev, diff: diff, pct: pct, dir: diff > 0 ? "up" : diff < 0 ? "down" : "same", arrow: diff > 0 ? "▲" : diff < 0 ? "▼" : "=" };
  };
  M.addDays = function (iso, n) { var p = iso.split("-"), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
  /* same day-of-month range in the month before (1..d of last month) */
  M.lastMonthRange = function (iso) {
    var p = iso.split("-"), y = +p[0], m = +p[1] - 1, d = +p[2];
    var py = m === 0 ? y - 1 : y, pm = m === 0 ? 12 : m, last = new Date(py, pm, 0).getDate();
    function f(dd) { return py + "-" + ("0" + pm).slice(-2) + "-" + ("0" + Math.min(dd, last)).slice(-2); }
    return { from: f(1), to: f(d) };
  };
  M.periodTotals = function (invoices, appts, from, to) {
    var inv = invoices.filter(function (i) { return i.status !== "void" && i.date >= from && i.date <= to; });
    var ap = appts.filter(function (a) { return a.date >= from && a.date <= to; });
    return { collected: sum(inv, function (i) { return i.paid || 0; }), invoices: inv.length, visits: ap.filter(function (a) { return a.status === "done"; }).length,
      noshow: ap.filter(function (a) { return a.status === "noshow"; }).length };
  };

  /* ---------- Who may see doctor money ----------
     -> "all" (every doctor), "own" (only viewerDoctor), "none" */
  M.moneyScope = function (canAll, canOwn, viewerDoctor) { return canAll ? "all" : canOwn && viewerDoctor ? "own" : "none"; };
  M.canSeeDoctor = function (scope, viewerDoctor, doctorId) { return scope === "all" || (scope === "own" && doctorId === viewerDoctor); };

  /* ---------- Commission report: by doctor | service | month ---------- */
  M.commissionReport = function (D, invoices, by) {
    var rows = {}, order = [];
    invoices.forEach(function (i) {
      if (i.status === "void") return;
      var s = D.doctorShare(i);
      s.lines.forEach(function (l) {
        var k = by === "service" ? l.service + "|" + l.pct : by === "month" ? i.date.slice(0, 7) : i.doctor;
        if (!rows[k]) { rows[k] = { key: k, doctor: by === "doctor" ? i.doctor : null, service: by === "service" ? l.service : null, ar: l.ar, en: l.en, month: by === "month" ? i.date.slice(0, 7) : null,
          pct: l.pct, pcts: [], count: 0, gross: 0, discount: 0, materials: 0, base: 0, doctorShare: 0, clinicShare: 0, owner: s.owner }; order.push(k); }
        var r = rows[k];
        r.count++; r.gross += l.gross; r.discount += l.discount; r.materials += l.materials; r.base += l.base; r.doctorShare += l.doctor; r.clinicShare += l.clinic;
        if (r.pcts.indexOf(l.pct) < 0) r.pcts.push(l.pct);
      });
    });
    var list = order.map(function (k) { var r = rows[k]; r.pcts.sort(function (a, b) { return a - b; }); return r; });
    if (by === "month") list.sort(function (a, b) { return a.key < b.key ? 1 : -1; }); else list.sort(function (a, b) { return b.doctorShare - a.doctorShare || b.gross - a.gross; });
    var totals = { count: 0, gross: 0, discount: 0, materials: 0, base: 0, doctorShare: 0, clinicShare: 0 };
    list.forEach(function (r) { Object.keys(totals).forEach(function (f) { totals[f] += r[f]; }); });
    return { rows: list, totals: totals };
  };

  /* ---------- Commission rule overrides (users & roles editor -> session) ----------
     override: { org, doctor, defaultPct, services: { serviceId: pct } }. Returns a new rules array. */
  function okPct(p) { return typeof p === "number" && isFinite(p) && p >= 0 && p <= 100; }
  M.validOverride = function (o) {
    if (!o || typeof o.org !== "string" || typeof o.doctor !== "string" || !okPct(o.defaultPct)) return false;
    var s = o.services || {};
    return Object.keys(s).every(function (k) { return typeof k === "string" && okPct(s[k]); });
  };
  M.applyRuleOverrides = function (rules, overrides) {
    var out = rules.slice();
    (overrides || []).filter(M.validOverride).forEach(function (o) {
      out = out.filter(function (r) { return !(r.org === o.org && r.doctor === o.doctor && !r.owner); });
      out.push({ org: o.org, doctor: o.doctor, service: "*", pct: o.defaultPct, basis: "net" });
      Object.keys(o.services || {}).forEach(function (sid) { out.push({ org: o.org, doctor: o.doctor, service: sid, pct: o.services[sid], basis: "net" }); });
    });
    return out;
  };

  /* ---------- Seats: doctors vs plan, staff unlimited ---------- */
  M.seatLine = function (seats) {
    var pct = seats.doctorLimit ? Math.min(100, Math.round(seats.doctors / seats.doctorLimit * 100)) : 0;
    return { used: seats.doctors, limit: seats.doctorLimit, free: Math.max(0, seats.doctorLimit - seats.doctors), pct: pct, staff: seats.staff, full: seats.doctors >= seats.doctorLimit };
  };

  /* ---------- PIN policy ---------- */
  M.pinCheck = function (pin, opts) {
    opts = opts || {}; var min = opts.min || 4, max = opts.max || 6, s = String(pin == null ? "" : pin);
    if (!/^\d+$/.test(s)) return { ok: false, reason: "digits" };
    if (s.length < min || s.length > max) return { ok: false, reason: "length" };
    if (/^(\d)\1+$/.test(s)) return { ok: false, reason: "repeat" };
    var asc = "01234567890", desc = "09876543210";
    if (asc.indexOf(s) > -1 || desc.indexOf(s) > -1) return { ok: false, reason: "sequence" };
    return { ok: true, reason: null };
  };

  /* ---------- Follow-up policy timeline (matches D.followupFee day maths) ---------- */
  M.followupTimeline = function (policy, consultIso, fullFee) {
    var p = policy || { freeDays: 0, reducedDays: 0, reducedPct: 0 };
    var reduced = round5(fullFee * (100 - p.reducedPct) / 100);
    var segs = [];
    if (p.freeDays > 0) segs.push({ kind: "free", from: M.addDays(consultIso, 1), to: M.addDays(consultIso, p.freeDays), fee: 0, once: true });
    if (p.reducedDays > p.freeDays) segs.push({ kind: "reduced", from: M.addDays(consultIso, p.freeDays + 1), to: M.addDays(consultIso, p.reducedDays), fee: reduced });
    segs.push({ kind: "full", from: M.addDays(consultIso, Math.max(p.freeDays, p.reducedDays) + 1), to: null, fee: fullFee });
    return segs;
  };
  M.validPolicy = function (p) {
    var e = [];
    if (!(p.freeDays >= 0 && p.freeDays <= 60)) e.push("freeDays");
    if (!(p.reducedDays >= 0 && p.reducedDays <= 120)) e.push("reducedDays");
    if (p.reducedDays && p.reducedDays < p.freeDays) e.push("order");
    if (!(p.reducedPct >= 0 && p.reducedPct <= 100)) e.push("reducedPct");
    return e;
  };

  /* ---------- Price lists ---------- */
  M.listPrice = function (normal, pct) { return round5(normal * (100 + pct) / 100); };
  /* rows: [{service, normal, override}] -> [{service, normal, rule, price, overridden}] */
  M.payerList = function (rows, pct) {
    return rows.map(function (r) {
      var rule = M.listPrice(r.normal, pct), ov = r.override != null && r.override !== "" && isFinite(+r.override) ? +r.override : null;
      return { service: r.service, normal: r.normal, rule: rule, price: ov != null ? ov : rule, overridden: ov != null };
    });
  };

  /* ---------- Bundles ---------- */
  M.bundle = function (itemPrices, price) {
    var full = sum(itemPrices, function (x) { return +x || 0; }), p = +price || 0;
    return { full: full, price: p, saving: Math.max(0, full - p), pct: full ? Math.round(Math.max(0, full - p) / full * 100) : 0, valid: itemPrices.length >= 2 && p > 0 && p <= full };
  };

  /* ---------- Weekly hours (setup wizard): up to 2 periods a day ---------- */
  function toMin(hhmm) { var p = String(hhmm).split(":"); return +p[0] * 60 + (+p[1] || 0); }
  M.toMin = toMin;
  M.validDay = function (periods) {
    if (!periods || !periods.length) return { ok: true, closed: true };
    if (periods.length > 2) return { ok: false, reason: "too-many" };
    for (var i = 0; i < periods.length; i++) if (toMin(periods[i].to) <= toMin(periods[i].from)) return { ok: false, reason: "order", index: i };
    if (periods.length === 2) {
      var a = periods[0], b = periods[1];
      if (toMin(a.from) < toMin(b.to) && toMin(b.from) < toMin(a.to)) return { ok: false, reason: "overlap" };
    }
    return { ok: true, closed: false };
  };
  M.copyDay = function (week, src) { return week.map(function (d, i) { return i === src || d.closed ? d : { closed: false, periods: week[src].periods.map(function (p) { return { from: p.from, to: p.to }; }) }; }); };
  M.sessionLimit = function (from, to, minutes) { var len = toMin(to) - toMin(from); return minutes > 0 && len > 0 ? Math.floor(len / minutes) : 0; };
  /* one doctor in several branches: shifts [{branch, day, from, to}] -> overlapping pairs on the same day in different branches */
  M.shiftClashes = function (shifts) {
    var out = [];
    for (var i = 0; i < shifts.length; i++) for (var j = i + 1; j < shifts.length; j++) {
      var a = shifts[i], b = shifts[j];
      if (a.day !== b.day || a.branch === b.branch) continue;
      if (toMin(a.from) < toMin(b.to) && toMin(b.from) < toMin(a.to)) out.push([i, j]);
    }
    return out;
  };

  /* ---------- Smart-tools step: doctors grouped by specialty ---------- */
  M.groupBySpecialty = function (doctors) {
    var g = {}, order = [];
    doctors.forEach(function (d, i) { var sp = d.sp[0]; if (!g[sp]) { g[sp] = { sp: sp, doctors: [] }; order.push(sp); } g[sp].doctors.push(i); });
    return order.map(function (k) { return g[k]; });
  };

  return M;
});
