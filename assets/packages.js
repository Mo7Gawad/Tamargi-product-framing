/* =====================================================================
   Tamargi prototype — packages.js  (window.TamargiPackages)
   Pure rules for prepaid session packages (no DOM). Every function returns new
   objects; the inputs are never changed.
     left(pp, def)                         sessions still available
     status(pp, def, iso, warnDays)        {kind: active|expiring|frozen|expired|used-up|transferred|refunded, days}
     attend(pp, def, {date, appt, attended}) -> {ok, pp, deducted, before, after, reason}
                                           a session is deducted only when the patient attended;
                                           a no-show is logged and deducts nothing
     freeze(pp, def, {from, days, reason}) -> {ok, pp, newExpiry, reason}   expiry moves by the frozen days
     transfer(pp, def, {to, family, date}) -> {ok, from, to, reason}        only transferable packages, only to family
     refund(pp, def, {singlePrice})        -> {paid, used, usedValue, refundable, feePct, fee, net}
     sell(def, {id, patient, org, branch, date, instalments}) -> {pp, schedule}
     instalments(total, n, iso)            -> [{no, due, amount}]
   Dates are "YYYY-MM-DD"; date maths are in UTC so they never drift with time zones.
   ===================================================================== */
(function (root) {
  "use strict";

  function parse(iso) { var p = String(iso).split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fmt(ms) { var d = new Date(ms), m = d.getUTCMonth() + 1, x = d.getUTCDate(); return d.getUTCFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x; }
  function addDays(iso, n) { return fmt(parse(iso) + n * 864e5); }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function total(pp, def) { return pp && pp.sessions != null ? pp.sessions : (def ? def.sessions : 0); }
  function attendedCount(pp) { return (pp.used || []).filter(function (u) { return u.attended; }).length; }
  function left(pp, def) { if (!pp) return 0; if (pp.status === "transferred" || pp.status === "refunded") return 0; return Math.max(0, total(pp, def) - attendedCount(pp)); }
  function isFrozenOn(pp, iso) { return !!(pp.frozen && iso >= pp.frozen.from && iso <= pp.frozen.to); }

  function status(pp, def, iso, warnDays) {
    warnDays = warnDays == null ? 7 : warnDays;
    if (pp.status === "transferred") return { kind: "transferred", days: null };
    if (pp.status === "refunded") return { kind: "refunded", days: null };
    var days = daysBetween(iso, pp.expires);
    if (days < 0) return { kind: "expired", days: days };
    if (left(pp, def) <= 0) return { kind: "used-up", days: days };
    if (isFrozenOn(pp, iso)) return { kind: "frozen", days: days, until: pp.frozen.to };
    if (days <= warnDays) return { kind: "expiring", days: days };
    return { kind: "active", days: days };
  }

  function attend(pp, def, o) {
    o = o || {};
    var date = o.date, before = left(pp, def), st = status(pp, def, date, 0);
    if (st.kind === "expired") return { ok: false, reason: "expired", before: before, after: before, pp: pp, deducted: false };
    if (st.kind === "frozen") return { ok: false, reason: "frozen", before: before, after: before, pp: pp, deducted: false };
    if (st.kind === "transferred" || st.kind === "refunded") return { ok: false, reason: st.kind, before: before, after: before, pp: pp, deducted: false };
    if (o.attended && before <= 0) return { ok: false, reason: "used-up", before: 0, after: 0, pp: pp, deducted: false };
    var next = copy(pp);
    next.used = (next.used || []).concat([{ date: date, appt: o.appt || null, attended: !!o.attended }]);
    var after = left(next, def);
    return { ok: true, pp: next, deducted: !!o.attended, before: before, after: after };
  }

  function freeze(pp, def, o) {
    o = o || {};
    var days = Math.round(+o.days || 0), max = def ? def.freezeMaxDays || 0 : 0;
    if (!max) return { ok: false, reason: "not-allowed", pp: pp };
    if (days < 1) return { ok: false, reason: "days", pp: pp };
    if (days > max) return { ok: false, reason: "too-long", max: max, pp: pp };
    if (pp.frozen && pp.frozen.to >= o.from) return { ok: false, reason: "already-frozen", pp: pp };
    if (o.from > pp.expires) return { ok: false, reason: "expired", pp: pp };
    var next = copy(pp);
    next.frozen = { from: o.from, to: addDays(o.from, days - 1), days: days, reason: o.reason || null };
    next.expires = addDays(pp.expires, days);
    next.status = "frozen";
    return { ok: true, pp: next, newExpiry: next.expires, days: days };
  }

  function transfer(pp, def, o) {
    o = o || {};
    if (!def || !def.transferable) return { ok: false, reason: "not-transferable" };
    var fam = (o.family || []).map(function (f) { return typeof f === "string" ? f : f.patient; });
    if (!o.to || fam.indexOf(o.to) === -1) return { ok: false, reason: "not-family" };
    var n = left(pp, def);
    if (n <= 0) return { ok: false, reason: "used-up" };
    var src = copy(pp); src.status = "transferred"; src.transferredTo = o.to; src.transferredOn = o.date; src.transferredSessions = n;
    var dst = { id: o.id || pp.id + "-t", org: pp.org, branch: pp.branch, patient: o.to, def: pp.def, bought: o.date, paid: 0, sessions: n,
      used: [], frozen: null, expires: pp.expires, status: "active", transferredFrom: pp.id };
    return { ok: true, from: src, to: dst, sessions: n };
  }

  /* pro-rata: attended sessions are charged at the single-session price, the rest of what was paid comes back minus the fee */
  function refund(pp, def, o) {
    o = o || {};
    var paid = +pp.paid || 0, used = attendedCount(pp), single = +o.singlePrice || 0;
    var usedValue = used * single, refundable = Math.max(0, paid - usedValue);
    var feePct = def && def.refund ? def.refund.feePct || 0 : 0, fee = Math.round(refundable * feePct / 100);
    return { paid: paid, used: used, single: single, usedValue: usedValue, refundable: refundable, feePct: feePct, fee: fee, net: refundable - fee };
  }

  function instalments(totalPrice, n, iso) {
    n = Math.max(1, Math.round(+n || 1));
    var base = Math.floor(totalPrice / n), rest = totalPrice - base * n, out = [];
    for (var i = 0; i < n; i++) out.push({ no: i + 1, due: addDays(iso, 30 * i), amount: base + (i === 0 ? rest : 0) });
    return out;
  }

  function sell(def, o) {
    o = o || {};
    var sched = instalments(def.price, o.instalments || 1, o.date);
    var pp = { id: o.id || "pp-new", org: o.org || def.org, branch: o.branch || null, patient: o.patient, def: def.id, bought: o.date,
      paid: 0, price: def.price, used: [], frozen: null, expires: addDays(o.date, def.validityDays), status: "active", transferredFrom: null, instalments: sched };
    return { pp: pp, schedule: sched };
  }

  var API = { left: left, total: total, status: status, attend: attend, freeze: freeze, transfer: transfer, refund: refund, sell: sell,
    instalments: instalments, addDays: addDays, daysBetween: daysBetween, isFrozenOn: isFrozenOn };
  root.TamargiPackages = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
