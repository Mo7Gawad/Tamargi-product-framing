// Money rules (assets/money.js) checked against the shared demo dataset where they meet it.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/money.js");
const D = globalThis.TamargiData;
const M = globalThis.TamargiMoney;
const canOf = (role) => (perm) => role === "all" || D.can(role, perm);

test("split: 150 cash + 150 InstaPay closes a 300 invoice", () => {
  const r = M.allocate(300, [{ method: "cash", amount: 150 }, { method: "instapay", amount: 150, ref: "IPN000603725" }], { instapayRefRequired: true });
  assert.equal(r.ok, true);
  assert.equal(r.paid, 300);
  assert.equal(r.remaining, 0);
  assert.equal(r.status, "paid");
  assert.deepEqual(M.mainMethod([{ method: "cash", amount: 150 }, { method: "instapay", amount: 150 }]).split, true);
});

test("split: InstaPay without its reference is refused", () => {
  const r = M.allocate(300, [{ method: "cash", amount: 150 }, { method: "instapay", amount: 150, ref: "" }], { instapayRefRequired: true });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, "ref");
  assert.equal(M.validatePay({ method: "instapay", amount: 150, ref: "12" }, {}), "ref");
  assert.equal(M.validatePay({ method: "instapay", amount: 150, ref: "IPN 4471209" }, {}), null);
});

test("partial: paying 200 of 300 leaves 100 as debt", () => {
  const r = M.allocate(300, [{ method: "cash", amount: 200 }]);
  assert.equal(r.status, "partial");
  assert.equal(r.remaining, 100);
  assert.equal(M.sessionDebtDelta([{ patient: "x", total: 300, paid: 200 }], "x"), 100);
  assert.equal(M.sessionDebtDelta([{ patient: "x", total: 300, paid: 300, oldDebtPaid: 100 }], "x"), -100);
  assert.equal(M.sessionDebtDelta([{ patient: "x", total: 300, payerShare: 240, paid: 60 }], "x"), 0);
});

test("change comes only from cash; a card can never be over-paid", () => {
  const r = M.allocate(180, [{ method: "cash", amount: 200 }]);
  assert.equal(r.change, 20);
  assert.equal(r.paid, 180);
  assert.equal(M.changeDue(180, 500), 320);
  const bad = M.allocate(100, [{ method: "card", amount: 150 }]);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === "over"));
  assert.deepEqual(M.noteSuggestions(180), [200, 500, 1000]);
});

test("deposit can't go below zero", () => {
  assert.equal(M.validatePay({ method: "deposit", amount: 200 }, { deposit: 150 }), "deposit");
  assert.equal(M.validatePay({ method: "deposit", amount: 150 }, { deposit: 150 }), null);
});

test("discount tiers follow the role's permissions", () => {
  const T = D.discountTiers, t = (id) => T.find((x) => x.id === id);
  assert.equal(M.tierAllowed(t("d10"), canOf("reception")), true);
  assert.equal(M.tierAllowed(t("d25"), canOf("reception")), false);
  assert.equal(M.tierAllowed(t("free"), canOf("reception")), false);
  assert.equal(M.tierAllowed(t("d25"), canOf("manager")), true);
  assert.equal(M.tierAllowed(t("free"), canOf("manager")), false);
  assert.equal(M.tierAllowed(t("free"), canOf("owner")), true);
  assert.equal(M.tierAllowed(t("free"), canOf("doctor"), true), true, "doctor, own patient");
  assert.equal(M.tierAllowed(t("d5"), canOf("doctor"), false), false, "doctor, another doctor's patient");
});

test("discount above 10% needs a reason; above the role's tier needs approval", () => {
  const base = { tiers: D.discountTiers, can: canOf("reception") };
  assert.deepEqual(M.checkDiscount({ ...base, pct: 10 }).ok, true);
  assert.equal(M.checkDiscount({ ...base, pct: 25 }).code, "perm");
  const mgr = { tiers: D.discountTiers, can: canOf("manager") };
  assert.equal(M.checkDiscount({ ...mgr, pct: 25, reason: "" }).code, "reason");
  assert.equal(M.checkDiscount({ ...mgr, pct: 25, reason: "ظروف مادية" }).ok, true);
  assert.equal(M.reasonNeeded(10), false);
  assert.equal(M.reasonNeeded(10.5), true);
  assert.equal(M.discountAmount(300, 25), 75);
});

test("payer terms: syndicate 20% off, company covers 80%", () => {
  const eng = D.payer("pay-n-eng"), delta = D.payer("pay-n-delta");
  assert.deepEqual(M.payerTerms(300, eng), { gross: 300, discount: 60, net: 240, payerShare: 0, patientShare: 240 });
  const c = M.payerTerms(270, delta);
  assert.equal(c.payerShare, D.splitPayer(270, delta.id).payer);
  assert.equal(c.patientShare, D.splitPayer(270, delta.id).patient);
});

test("refunds need the permission, a reason and stay within what was paid", () => {
  assert.equal(M.refundCheck({ amount: 100, paid: 300, refunded: 0, can: canOf("reception"), reason: "x" }).code, "perm");
  assert.equal(M.refundCheck({ amount: 100, paid: 300, refunded: 0, can: canOf("owner"), reason: "" }).code, "reason");
  assert.equal(M.refundCheck({ amount: 250, paid: 300, refunded: 100, can: canOf("owner"), reason: "x" }).code, "over");
  const ok = M.refundCheck({ amount: 200, paid: 300, refunded: 100, can: canOf("manager"), reason: "خدمة متعملتش" });
  assert.equal(ok.ok, true);
  assert.equal(ok.left, 0);
});

test("price edit in one step while the shift is open, credit note after", () => {
  assert.equal(M.priceEditMode({ date: D.today, today: D.today, closed: false }), "edit");
  assert.equal(M.priceEditMode({ date: D.today, today: D.today, closed: true }), "credit");
  assert.equal(M.priceEditMode({ date: "2026-11-01", today: D.today, closed: false }), "credit");
  assert.equal(M.repriced([{ qty: 1, price: 300, discount: 0 }, { qty: 1, price: 150, discount: 0 }], 0, 250), 400);
});

test("card net of the machine fee matches the dataset helper", () => {
  const r = M.cardNet(1000, D.settings.nile.cardFeePct);
  assert.deepEqual(r, { gross: 1000, feePct: 2, fee: 20, net: 980 });
  assert.equal(M.cardNet(150, 2).net, D.cardNet(150, "nile").net);
});

test("expected drawer = float + cash in - refunds - expenses - advances - handovers", () => {
  const tor = { float: 500, cashIn: 2850, refunds: [], expenses: D.expenses.filter((e) => e.branch === "tor" && e.date === D.today && e.method === "cash"),
    advances: D.advances.filter((a) => a.branch === "tor" && a.date === D.today), handovers: [{ amount: 400 }] };
  const r = M.expectedDrawer(tor);
  assert.equal(r.expenses, 295);
  assert.equal(r.advances, 500);
  assert.equal(r.expected, 500 + 2850 - 295 - 500 - 400);
  assert.equal(M.drawerDiff(r.expected - 10, r.expected).kind, "short");
  assert.equal(M.denomTotal({ 200: 3, 100: 2, 50: 1, 1: 7.5 }), 857.5);
  assert.equal(M.netSalary(4500, [{ amount: 500 }]), 4000);
});

test("owner WhatsApp summary carries the same totals as the screen", () => {
  const s = { org: "مجمع النيل", branch: "طريل", date: "14/11/2026", cashier: "محمود", cash: 2850, card: M.cardNet(150, 2), instapay: 150, wallet: 0,
    expenses: 295, advances: 500, handovers: 400, expected: 2155, counted: 2145, diff: -10, doctors: [{ name: "د. أحمد", share: 270, paid: 0, due: 270 }] };
  const ar = M.ownerSummary(s, "ar"), en = M.ownerSummary(s, "en");
  for (const v of ["2,850", "147", "295", "500", "2,155", "2,145", "عجز 10", "270"]) assert.ok(ar.includes(v), v + " in Arabic summary");
  assert.ok(en.includes("short 10"));
  assert.match(M.waLink("0100 000 2001", ar), /^https:\/\/wa\.me\/201000002001\?text=/);
});

test("debt reminders run every N days and never in the past", () => {
  assert.equal(M.nextReminder("2026-11-01", 7, "2026-11-14"), "2026-11-15");
  assert.equal(M.nextReminder(null, 7, "2026-11-14"), "2026-11-21");
  assert.equal(M.addDays("2026-11-28", 7), "2026-12-05");
});

test("claim totals and CSV export", () => {
  const cl = D.claim("CL-DELTA-202610"), invs = cl.invoices.map((id) => D.by("invoices", id));
  const t = M.claimTotals(invs, cl);
  assert.equal(t.count, invs.length);
  assert.equal(t.payer, cl.total);
  assert.equal(t.rejected, cl.rejected[0].amount);
  assert.equal(t.paid, cl.paidAmount);
  assert.equal(t.outstanding, 0);
  const csv = M.csv([["رقم", "ملاحظة"], ["=1+1", 'قال "لا", خلاص']]);
  assert.ok(csv.startsWith("﻿"));
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes('"قال ""لا"", خلاص"'));
});

test("receipt verification code is stable and short", () => {
  const a = M.verifyCode("NMC-TOR-2026-003127", 450, "2026-11-14");
  assert.equal(a, M.verifyCode("NMC-TOR-2026-003127", 450, "2026-11-14"));
  assert.match(a, /^[A-Z2-9]{6}$/);
  assert.notEqual(a, M.verifyCode("NMC-TOR-2026-003127", 451, "2026-11-14"));
});

test("doctor commission statement lines add up to D.commissionFor", () => {
  const c = D.commissionFor("n-ahmed", "2026-11-01", "2026-11-30");
  const lines = Object.values(c.byService);
  assert.equal(lines.reduce((t, l) => t + l.doctor, 0), c.doctorShare);
  assert.equal(c.due, c.doctorShare - c.paidOut);
});
