/* Tamargi money rules (window.TamargiMoney): pure functions, no DOM, no data access.
   Used by the cashier, receipt, invoice, patient account, cash close, commission and insurance screens,
   and covered by tests/money.test.js. Amounts are EGP; results are rounded to 2 decimals. */
(function (root) {
  "use strict";
  var M = {};
  var METHODS = ["cash", "card", "instapay", "wallet", "deposit"];
  M.METHODS = METHODS;

  function r2(n) { n = +n || 0; return Math.round(n * 100) / 100; }
  function pos(n) { n = +n; return isFinite(n) && n > 0 ? n : 0; }
  M.r2 = r2;

  /* ---------- payer terms: contract discount first, then the payer's cover share ----------
     payer = { coverPct, discountPct } (company / syndicate / insurance). The patient pays patientShare. */
  M.payerTerms = function (gross, payer) {
    var g = pos(gross), disc = payer && payer.discountPct ? Math.round(g * payer.discountPct / 100) : 0;
    var net = Math.max(0, g - disc), share = payer && payer.coverPct ? Math.round(net * payer.coverPct / 100) : 0;
    return { gross: g, discount: disc, net: net, payerShare: share, patientShare: r2(net - share) };
  };

  /* ---------- discount tiers ----------
     tiers = D.discountTiers [{id, pct, perm, reason}], can(perm) -> bool, own = the doctor's own patient.
     A tier is allowed when the user holds its perm or a higher one; the doctor may give any discount
     on his own patients only. */
  var RANK = { "discount.10": 1, "discount.25": 2, "discount.any": 3 };
  M.tierAllowed = function (tier, can, own) {
    if (!tier) return true;
    var need = RANK[tier.perm] || 3;
    var have = 0;
    Object.keys(RANK).forEach(function (p) { if (can(p) && RANK[p] > have) have = RANK[p]; });
    var doctorOnly = can("discount.any") && can("rx.sign") && !can("revenue.all");   /* the doctor: any discount, own patients only */
    if (doctorOnly && !own) have = can("discount.25") ? 2 : can("discount.10") ? 1 : 0;
    return have >= need;
  };
  M.reasonNeeded = function (pct) { return (+pct || 0) > 10; };
  /* the check the cashier runs before collecting */
  M.checkDiscount = function (o) {
    var pct = +o.pct || 0;
    if (pct <= 0) return { ok: true };
    if (pct > 100) return { ok: false, code: "range" };
    var tier = (o.tiers || []).filter(function (t) { return t.pct >= pct - 1e-9; }).sort(function (a, b) { return a.pct - b.pct; })[0];
    if (!M.tierAllowed(tier, o.can, o.own)) return { ok: false, code: "perm", tier: tier ? tier.id : null };
    if (M.reasonNeeded(pct) && !String(o.reason || "").trim()) return { ok: false, code: "reason" };
    return { ok: true, tier: tier ? tier.id : null };
  };
  M.discountAmount = function (base, pct) { return Math.round(pos(base) * Math.min(100, pos(pct)) / 100); };

  /* ---------- discount rules ----------
     The owner (settings) defines the rules; reception can only pick a rule that is valid right now for this patient.
     rule = { id, ar, en, kind: "pct"|"fixed", value, services: [serviceId] (empty = every service), active,
              minAge, maxAge (years, from the date of birth), from, to (ISO dates, inclusive), timeFrom, timeTo (hours 0-24,
              may cross midnight), category (patient category id), code: "voucher"|"referral", codes: [voucher codes] }
     ctx  = { dob, today, time (hours), services: [serviceId on the bill], categories: [ids], code, referralOk(code) -> bool } */
  var ISO = /^\d{4}-\d{2}-\d{2}$/;
  M.ageYears = function (dob, today) {
    if (!ISO.test(String(dob || "")) || !ISO.test(String(today || "")) || dob > today) return null;
    var a = dob.split("-").map(Number), b = today.split("-").map(Number), y = b[0] - a[0];
    if (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2])) y--;
    return y;
  };
  function inTime(t, from, to) { return from <= to ? t >= from && t < to : t >= from || t < to; }
  function normCode(s) { return String(s || "").trim().toUpperCase().replace(/\s+/g, ""); }
  M.normCode = normCode;
  /* -> {ok} or {ok:false, code, ...}: inactive | service | before | after | time | age-unknown | age-min | age-max | category | code-needed | code-bad */
  M.ruleStatus = function (rule, ctx) {
    ctx = ctx || {};
    if (!rule || !rule.active) return { ok: false, code: "inactive" };
    var svcs = rule.services || [];
    if (svcs.length && !(ctx.services || []).some(function (s) { return svcs.indexOf(s) > -1; })) return { ok: false, code: "service" };
    if (rule.from && ctx.today < rule.from) return { ok: false, code: "before", from: rule.from };
    if (rule.to && ctx.today > rule.to) return { ok: false, code: "after", to: rule.to };
    if (rule.timeFrom != null && rule.timeTo != null && !inTime(+ctx.time, +rule.timeFrom, +rule.timeTo)) return { ok: false, code: "time", timeFrom: rule.timeFrom, timeTo: rule.timeTo };
    if (rule.minAge != null || rule.maxAge != null) {
      var age = M.ageYears(ctx.dob, ctx.today);
      if (age == null) return { ok: false, code: "age-unknown" };
      if (rule.minAge != null && age < rule.minAge) return { ok: false, code: "age-min", age: age, need: rule.minAge };
      if (rule.maxAge != null && age > rule.maxAge) return { ok: false, code: "age-max", age: age, need: rule.maxAge };
    }
    if (rule.category && (ctx.categories || []).indexOf(rule.category) === -1) return { ok: false, code: "category", category: rule.category };
    if (rule.code) {
      var c = normCode(ctx.code);
      if (!c) return { ok: false, code: "code-needed", input: true };
      var good = rule.code === "voucher" ? (rule.codes || []).map(normCode).indexOf(c) > -1 : !!(ctx.referralOk && ctx.referralOk(c));
      if (!good) return { ok: false, code: "code-bad", input: true };
    }
    return { ok: true };
  };
  /* what the rule takes off: base = the net of the lines it applies to */
  M.ruleAmount = function (rule, base) {
    if (!rule) return 0;
    var b = pos(base);
    return rule.kind === "fixed" ? r2(Math.min(b, pos(rule.value))) : M.discountAmount(b, rule.value);
  };
  /* the part of the bill a rule applies to; lines = [{service, qty, price}], factor = net / gross after a contract discount */
  M.ruleBase = function (rule, lines, factor) {
    var f = factor == null ? 1 : +factor, svcs = (rule && rule.services) || [];
    return r2((lines || []).reduce(function (t, l) { return t + (!svcs.length || svcs.indexOf(l.service) > -1 ? pos(l.qty) * pos(l.price) : 0); }, 0) * f);
  };
  /* settings form check -> [error codes]; name, value, percent <= 100, date order, ages, hours, codes */
  function hour(v) { return v != null && isFinite(+v) && +v >= 0 && +v <= 24; }
  M.validRule = function (r) {
    var e = [];
    if (!r || typeof r !== "object") return ["shape"];
    if (!String(r.ar || "").trim() || !String(r.en || "").trim()) e.push("name");
    if (r.kind !== "pct" && r.kind !== "fixed") e.push("kind");
    if (!(+r.value > 0) || (r.kind === "pct" && +r.value > 100) || +r.value > 100000) e.push("value");
    if ((r.from && !ISO.test(r.from)) || (r.to && !ISO.test(r.to)) || (r.from && r.to && r.from > r.to)) e.push("dates");
    if ((r.timeFrom != null) !== (r.timeTo != null) || (r.timeFrom != null && (!hour(r.timeFrom) || !hour(r.timeTo) || +r.timeFrom === +r.timeTo))) e.push("time");
    var okAge = function (a) { return a == null || (Math.round(+a) === +a && a >= 0 && a <= 120); };
    if (!okAge(r.minAge) || !okAge(r.maxAge) || (r.minAge != null && r.maxAge != null && r.minAge > r.maxAge)) e.push("age");
    if (r.code && r.code !== "voucher" && r.code !== "referral") e.push("code");
    if (r.code === "voucher" && !((r.codes || []).filter(function (c) { return /^[A-Z0-9-]{3,20}$/.test(normCode(c)); }).length)) e.push("codes");
    if (r.services && !(r.services instanceof Array)) e.push("services");
    return e;
  };
  /* a stored rule (localStorage, any tab) is trusted only after this: known fields, checked values */
  M.cleanRule = function (r) {
    if (!r || typeof r !== "object" || !/^dr-[\w-]{1,30}$/.test(String(r.id || ""))) return null;
    var num = function (v) { return v == null || v === "" ? null : +v; };
    var o = { id: r.id, ar: String(r.ar || "").slice(0, 60), en: String(r.en || "").slice(0, 60), kind: r.kind, value: +r.value, active: !!r.active,
      services: r.services instanceof Array ? r.services.filter(function (s) { return typeof s === "string" && s.length < 40; }).slice(0, 50) : [],
      minAge: num(r.minAge), maxAge: num(r.maxAge), from: r.from || null, to: r.to || null, timeFrom: num(r.timeFrom), timeTo: num(r.timeTo),
      category: typeof r.category === "string" && /^[a-z-]{1,20}$/.test(r.category) ? r.category : null, code: r.code || null,
      codes: r.codes instanceof Array ? r.codes.map(normCode).filter(function (c) { return /^[A-Z0-9-]{3,20}$/.test(c); }).slice(0, 30) : [] };
    return M.validRule(o).length ? null : o;
  };
  M.RULES_KEY = "tamargi.discountRules";
  /* the org's rules: the saved list ({org: [rule]}) once it was saved, cleaned; otherwise the seed */
  M.rulesFrom = function (stored, org, seed) {
    var list = stored && typeof stored === "object" && stored[org] instanceof Array ? stored[org].slice(0, 40).map(M.cleanRule).filter(Boolean) : null;
    return list || (seed || []).slice();
  };

  /* ---------- receipt proof (photo or file of an InstaPay / card / wallet payment) ----------
     Only a downscaled image as a base64 data URL is ever drawn; anything else is shown as a file name. */
  M.proofSrc = function (proof) {
    var s = proof && typeof proof.data === "string" ? proof.data : "";
    return s.length < 400000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s) ? s : null;
  };
  M.proofNeeded = function (method) { return method === "instapay" || method === "card" || method === "wallet"; };

  /* ---------- payments: split, partial, change ----------
     due = what the patient pays now; pays = [{method, amount, ref}].
     Over-payment is only possible in cash (it becomes change); card / InstaPay / wallet / deposit
     can never be more than what is left. */
  M.validatePay = function (p, opts) {
    opts = opts || {};
    if (METHODS.indexOf(p.method) === -1) return "method";
    if (!(+p.amount >= 0)) return "amount";
    if (p.method === "instapay" && opts.instapayRefRequired !== false && pos(p.amount) > 0 && !/^[A-Za-z0-9 #-]{6,30}$/.test(String(p.ref || "").trim())) return "ref";
    if (p.method === "deposit" && pos(p.amount) > pos(opts.deposit)) return "deposit";
    return null;
  };
  M.allocate = function (due, pays, opts) {
    var d = pos(due), cash = 0, other = 0, errors = [];
    (pays || []).forEach(function (p, i) {
      var e = M.validatePay(p, opts); if (e) errors.push({ i: i, code: e });
      if (p.method === "cash") cash += pos(p.amount); else other += pos(p.amount);
    });
    if (other > d + 1e-9) errors.push({ i: -1, code: "over" });
    var paid = Math.min(d, cash + other), change = Math.max(0, cash + other - d);
    if (other > d) change = Math.max(0, cash);       /* nothing to give back from a card */
    var remaining = r2(Math.max(0, d - paid));
    return { due: r2(d), cash: r2(cash), other: r2(other), paid: r2(paid), remaining: remaining, change: r2(change),
      status: remaining <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid", errors: errors, ok: errors.length === 0 };
  };
  /* cash handed over by the patient -> change to give back */
  M.changeDue = function (cashDue, given) { return r2(Math.max(0, pos(given) - pos(cashDue))); };
  /* the cash a patient will hand over for one note: next 50 / 100 / 200 above the amount */
  M.noteSuggestions = function (amount) {
    var a = pos(amount), out = [];
    [50, 100, 200, 500, 1000].forEach(function (n) { var v = Math.ceil(a / n) * n; if (v > a && out.indexOf(v) === -1 && out.length < 3) out.push(v); });
    return out;
  };
  /* biggest part = the invoice's method; two or more parts = split */
  M.mainMethod = function (pays) {
    var by = {}; (pays || []).forEach(function (p) { if (pos(p.amount)) by[p.method] = (by[p.method] || 0) + pos(p.amount); });
    var k = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; });
    return { method: k[0] || "cash", split: k.length > 1 };
  };

  /* ---------- refunds ----------
     o = {amount, paid, refunded, can(perm), reason}. Needs the refund permission (else a manager PIN),
     a reason, and never more than was paid minus earlier refunds. */
  M.refundCheck = function (o) {
    var left = r2(pos(o.paid) - pos(o.refunded));
    if (!o.can("refund")) return { ok: false, code: "perm", left: left };
    if (!(pos(o.amount) > 0)) return { ok: false, code: "amount", left: left };
    if (pos(o.amount) > left + 1e-9) return { ok: false, code: "over", left: left };
    if (!String(o.reason || "").trim()) return { ok: false, code: "reason", left: left };
    return { ok: true, left: r2(left - pos(o.amount)) };
  };

  /* ---------- one-step price correction ----------
     While the invoice's shift is open (same day, drawer not closed) the price is corrected in place
     with a reason; after the close it must be a credit note. */
  M.priceEditMode = function (o) {
    if (o.closed || o.date !== o.today) return "credit";
    return "edit";
  };
  M.repriced = function (lines, index, newPrice) {
    var out = lines.map(function (l) { return { qty: l.qty, price: l.price, discount: l.discount || 0 }; });
    if (out[index]) out[index].price = pos(newPrice);
    var total = out.reduce(function (t, l) { return t + Math.max(0, l.qty * l.price - l.discount); }, 0);
    return r2(total);
  };

  /* ---------- card machine fee ---------- */
  M.cardNet = function (amount, feePct) { var g = pos(amount), fee = Math.round(g * pos(feePct)) / 100; return { gross: r2(g), feePct: pos(feePct), fee: r2(fee), net: r2(g - fee) }; };

  /* ---------- the drawer ----------
     expected cash = float + cash in - cash refunds - expenses - advances - handovers - salaries paid from the drawer */
  function sum(list) { return (list || []).reduce(function (t, x) { return t + pos(typeof x === "number" ? x : x.amount); }, 0); }
  M.sum = function (list) { return r2(sum(list)); };
  M.expectedDrawer = function (o) {
    var parts = { float: pos(o.float), cashIn: pos(o.cashIn), refunds: sum(o.refunds), expenses: sum(o.expenses), advances: sum(o.advances), handovers: sum(o.handovers), salaries: sum(o.salaries) };
    parts.expected = r2(parts.float + parts.cashIn - parts.refunds - parts.expenses - parts.advances - parts.handovers - parts.salaries);
    return parts;
  };
  M.denomTotal = function (counts) {
    var t = 0; Object.keys(counts || {}).forEach(function (k) { var d = +k, n = pos(counts[k]); t += d === 1 ? n : d * Math.floor(n); });
    return r2(t);
  };
  M.drawerDiff = function (counted, expected) { var d = r2(pos(counted) - pos(expected)); return { diff: d, kind: d === 0 ? "ok" : d < 0 ? "short" : "over" }; };
  /* salary due on pay day: monthly minus the advances taken for that month */
  M.netSalary = function (monthly, advances) { return r2(Math.max(0, pos(monthly) - sum(advances))); };

  /* ---------- WhatsApp summary for the owner ----------
     s = {org, branch, date, cashier, cash, card:{gross,fee,net}, instapay, wallet, expenses, advances, handovers,
          expected, counted, diff, doctors:[{name, share, paid, due}]} -> text (lang ar|en). */
  function m0(n) { return Number(r2(n)).toLocaleString("en-US"); }
  M.ownerSummary = function (s, lang) {
    var en = lang === "en", L = [];
    if (en) {
      L.push("Drawer close — " + s.org + (s.branch ? " (" + s.branch + ")" : "") + " — " + s.date);
      L.push("Cashier: " + s.cashier);
      L.push("Cash: " + m0(s.cash) + " EGP");
      L.push("Card: " + m0(s.card.gross) + " (net " + m0(s.card.net) + " after " + s.card.feePct + "% fee)");
      L.push("InstaPay: " + m0(s.instapay) + (s.wallet ? " · Wallet: " + m0(s.wallet) : ""));
      L.push("Expenses: " + m0(s.expenses) + " · Advances: " + m0(s.advances) + " · Paid to doctors: " + m0(s.handovers));
      L.push("Cash expected " + m0(s.expected) + " · counted " + m0(s.counted) + " · " + (s.diff === 0 ? "balanced" : s.diff < 0 ? "short " + m0(-s.diff) : "over " + m0(s.diff)));
      if (s.note && s.diff !== 0) L.push("Note on the difference: " + s.note);
      if (s.doctors && s.doctors.length) { L.push("Doctors:"); s.doctors.forEach(function (d) { L.push("- " + d.name + ": share " + m0(d.share) + ", paid " + m0(d.paid) + ", due " + m0(d.due)); }); }
    } else {
      L.push("تقفيل الخزنة — " + s.org + (s.branch ? " (" + s.branch + ")" : "") + " — " + s.date);
      L.push("الكاشير: " + s.cashier);
      L.push("كاش: " + m0(s.cash) + " ج.م");
      L.push("فيزا: " + m0(s.card.gross) + " (الصافي " + m0(s.card.net) + " بعد عمولة " + s.card.feePct + "٪)");
      L.push("إنستاباي: " + m0(s.instapay) + (s.wallet ? " · محفظة: " + m0(s.wallet) : ""));
      L.push("مصروفات: " + m0(s.expenses) + " · سلف: " + m0(s.advances) + " · اتسلّم للدكاترة: " + m0(s.handovers));
      L.push("الكاش المتوقع " + m0(s.expected) + " · الفعلي " + m0(s.counted) + " · " + (s.diff === 0 ? "مظبوط" : s.diff < 0 ? "عجز " + m0(-s.diff) : "زيادة " + m0(s.diff)));
      if (s.note && s.diff !== 0) L.push("ملاحظة الفرق: " + s.note);
      if (s.doctors && s.doctors.length) { L.push("الدكاترة:"); s.doctors.forEach(function (d) { L.push("- " + d.name + ": نصيبه " + m0(d.share) + "، استلم " + m0(d.paid) + "، باقي له " + m0(d.due)); }); }
    }
    return L.join("\n");
  };
  /* wa.me link; phone "0100 000 2001" -> 201000002001 */
  M.waLink = function (phone, text) {
    var p = String(phone || "").replace(/\D/g, "");
    if (/^0\d{10}$/.test(p)) p = "2" + p;
    /* patient-bound text is formal Arabic when the formal layer is loaded (assets/i18n-msa.js) */
    return "https://wa.me/" + p + "?text=" + encodeURIComponent(typeof window !== "undefined" && window.TamargiMsa ? window.TamargiMsa.patient(text || "") : text || "");
  };

  /* ---------- reminders ---------- */
  function addDays(iso, n) { var d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  M.addDays = addDays;
  /* next debt reminder: every `every` days from the last one (or from the oldest open invoice); never in the past */
  M.nextReminder = function (fromIso, every, todayIso) {
    var e = Math.max(1, Math.round(+every || 7)), d = fromIso;
    if (!d) return addDays(todayIso, e);
    while (d <= todayIso) d = addDays(d, e);
    return d;
  };

  /* ---------- claims ---------- */
  /* inv list (payer invoices) + claim -> totals */
  M.claimTotals = function (invs, claim) {
    var rej = {}; ((claim && claim.rejected) || []).forEach(function (r) { rej[r.invoice] = r; });
    var t = { count: 0, gross: 0, payer: 0, patient: 0, rejected: 0, approved: 0, paid: 0, outstanding: 0 };
    (invs || []).forEach(function (i) {
      t.count++; t.gross += pos(i.total); t.payer += pos(i.payerShare); t.patient += pos(i.patientShare);
      if (rej[i.id]) t.rejected += pos(rej[i.id].amount != null ? rej[i.id].amount : i.payerShare);
      if (i.approval) t.approved++;
    });
    t.paid = claim ? pos(claim.paidAmount) : 0;
    t.outstanding = claim && (claim.status === "paid" || claim.status === "rejected") ? 0 : r2(Math.max(0, t.payer - t.rejected - t.paid));
    Object.keys(t).forEach(function (k) { t[k] = r2(t[k]); });
    return t;
  };
  /* CSV with a BOM for Arabic in Excel; cells that start with = + - @ are prefixed so a spreadsheet never runs them */
  function cell(v) {
    var s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  M.csv = function (rows) { return "﻿" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n"); };

  /* ---------- receipt verification code (printed under the QR) ---------- */
  M.verifyCode = function (no, total, date) {
    var s = String(no) + "|" + r2(total) + "|" + date, h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    var A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    for (var k = 0; k < 6; k++) { out += A[h % A.length]; h = Math.floor(h / A.length) + (k + 1) * 7919; }
    return out;
  };

  /* ---------- debt from this session's invoices (the shared dataset holds the opening balances) ----------
     list = invoices collected in this browser session; returns how much the patient's debt changed. */
  M.sessionDebtDelta = function (list, patientId) {
    var d = 0;
    (list || []).forEach(function (i) {
      if (!i || i.patient !== patientId) return;
      var owe = pos(i.total) - pos(i.payerShare) - pos(i.paid);
      d += Math.max(0, owe) - pos(i.oldDebtPaid);
    });
    return r2(d);
  };

  if (typeof module !== "undefined" && module.exports) module.exports = M;
  else root.TamargiMoney = M;
})(typeof window !== "undefined" ? window : this);
