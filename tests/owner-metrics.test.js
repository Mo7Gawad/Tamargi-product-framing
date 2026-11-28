// Pure owner maths (assets/owner-metrics.js) checked against the shared demo dataset.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/demo-data.js");
await import("../assets/owner-metrics.js");
const D = globalThis.TamargiData;
const M = globalThis.TamargiMetrics;
const ORGS = ["selim", "nile", "mona"];
const scopes = () => ORGS.flatMap((org) => ["all"].concat(D.branchesOf(org).map((b) => b.id)).map((branch) => ({ org, branch })));
const todayInv = (ctx) => D.scoped("invoices", ctx, (i) => i.date === D.today && i.status !== "void");

test("no-show card = sum of the per-doctor table in every org and branch", () => {
  for (const ctx of scopes()) {
    const ap = D.appointmentsOn(ctx, D.today), c = M.dayCounts(ap);
    for (const f of ["noshow", "cancelled", "done", "live", "booked", "total"]) {
      assert.equal(c.totals[f], c.rows.reduce((s, r) => s + r[f], 0), `${ctx.org}/${ctx.branch} ${f}`);
    }
    assert.equal(c.totals.noshow, ap.filter((a) => a.status === "noshow").length);
  }
});

test("a cancelled booking is not counted as a no-show (Dr. Hossam today)", () => {
  const ap = D.appointmentsOn({ org: "nile", branch: "all" }, D.today).filter((a) => a.doctor === "n-hossam");
  const r = M.dayCounts(ap).byKey["n-hossam"];
  assert.equal(r.noshow, ap.filter((a) => a.status === "noshow").length);
  assert.equal(r.cancelled, ap.filter((a) => a.status === "cancelled").length);
});

test("doctor + clinic shares equal the sum of D.doctorShare for today's invoices", () => {
  for (const ctx of scopes()) {
    const inv = todayInv(ctx), s = M.shares(D, inv);
    const d = inv.reduce((t, i) => t + D.doctorShare(i).doctor, 0), c = inv.reduce((t, i) => t + D.doctorShare(i).clinic, 0);
    assert.equal(s.doctor, d); assert.equal(s.clinic, c);
    assert.equal(s.rows.reduce((t, r) => t + r.doctorShare, 0), d);
  }
  const own = M.shares(D, todayInv({ org: "mona", branch: "all" }));
  assert.equal(own.doctor, 0, "the owner-doctor keeps everything");
});

test("wait and visit times come from the appointment timings", () => {
  const ap = [
    { doctor: "x", t: { arrived: 10, inroom: 10.25, done: 10.5 } },
    { doctor: "x", t: { arrived: 11, inroom: 11.5 } },
    { doctor: "y", t: { arrived: 12 } }
  ];
  const w = M.waitTimes(ap);
  const x = w.rows.find((r) => r.key === "x");
  assert.equal(x.avgWait, 23); assert.equal(x.maxWait, 30);
  assert.equal(x.avgVisit, 15); assert.equal(x.visits, 1);
  assert.equal(w.rows.some((r) => r.key === "y"), false, "no in-room time = no wait figure");
  const real = M.waitTimes(D.appointmentsOn({ org: "nile", branch: "all" }, D.today)).totals;
  assert.ok(real.n > 5 && real.avgWait > 0 && real.maxWait >= real.avgWait);
});

test("service profit = revenue - consumables - doctor share, best first", () => {
  const inv = D.scoped("invoices", { org: "nile", branch: "all" }, (i) => i.date >= "2026-11-01");
  const list = M.serviceProfit(D, inv);
  for (const r of list) assert.equal(r.profit, r.revenue - r.materials - r.doctor);
  for (let k = 1; k < list.length; k++) assert.ok(list[k - 1].profit >= list[k].profit);
  assert.equal(M.serviceProfit(D, inv, 5).length, 5);
  const laser = list.find((r) => r.service === "n-lz-s");
  assert.ok(laser && laser.materials > 0, "laser gel is a consumable");
});

test("period comparison gives direction, arrow and percent", () => {
  assert.deepEqual(M.compare(120, 100), { cur: 120, prev: 100, diff: 20, pct: 20, dir: "up", arrow: "▲" });
  assert.equal(M.compare(80, 100).dir, "down"); assert.equal(M.compare(80, 100).pct, -20);
  assert.equal(M.compare(5, 0).pct, null);
  assert.equal(M.compare(3, 3).arrow, "=");
  assert.deepEqual(M.lastMonthRange("2026-03-31"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(M.lastMonthRange("2026-01-14"), { from: "2025-12-01", to: "2025-12-14" });
  assert.equal(M.addDays("2026-11-14", -7), "2026-11-07");
});

test("doctor money visibility follows the permissions", () => {
  assert.equal(M.moneyScope(D.can("owner", "revenue.all"), D.can("owner", "revenue.own"), null), "all");
  assert.equal(M.moneyScope(D.can("reception", "revenue.all"), D.can("reception", "revenue.own"), null), "none");
  assert.equal(M.moneyScope(D.can("nurse", "revenue.all"), D.can("nurse", "revenue.own"), null), "none");
  assert.equal(M.moneyScope(D.can("doctor", "revenue.all"), D.can("doctor", "revenue.own"), "n-tarek"), "own");
  assert.equal(M.canSeeDoctor("own", "n-tarek", "n-tarek"), true);
  assert.equal(M.canSeeDoctor("own", "n-tarek", "n-ahmed"), false);
  assert.equal(M.canSeeDoctor("none", null, "n-ahmed"), false);
});

test("commission by service shows a different share per service (consult 60 %, procedure 50 %)", () => {
  const inv = D.scoped("invoices", { org: "nile", branch: "all" }, (i) => i.date >= "2026-10-01");
  const r = M.commissionReport(D, inv, "service");
  const consult = r.rows.find((x) => x.service === "n-im-c"), proc = r.rows.find((x) => D.service(x.service).kind === "procedure" && x.pct === 50);
  assert.ok(consult && consult.pct === 60);
  assert.ok(proc, "a procedure at 50 %");
  assert.equal(r.totals.doctorShare, r.rows.reduce((s, x) => s + x.doctorShare, 0));
  const byDoc = M.commissionReport(D, inv, "doctor"), byMonth = M.commissionReport(D, inv, "month");
  assert.equal(byDoc.totals.doctorShare, r.totals.doctorShare);
  assert.equal(byMonth.totals.doctorShare, r.totals.doctorShare);
});

test("editing a doctor's rule changes his share (session overrides)", () => {
  const saved = D.commissionRules;
  try {
    const inv = D.invoices.filter((i) => i.doctor === "n-tarek" && i.status !== "void");
    const before = M.commissionReport(D, inv, "doctor").totals.doctorShare;
    D.commissionRules = M.applyRuleOverrides(saved, [{ org: "nile", doctor: "n-tarek", defaultPct: 70, services: {} }]);
    const after = M.commissionReport(D, inv, "doctor").totals.doctorShare;
    assert.ok(after > before);
    assert.equal(D.ruleFor("n-tarek", "n-cd-c").pct, 70);
    D.commissionRules = M.applyRuleOverrides(saved, [{ org: "nile", doctor: "n-tarek", defaultPct: 60, services: { "n-echo": 30 } }]);
    assert.equal(D.ruleFor("n-tarek", "n-echo").pct, 30);
    assert.equal(M.validOverride({ org: "nile", doctor: "n-tarek", defaultPct: 140 }), false);
  } finally { D.commissionRules = saved; }
});

test("seat counter: doctors against the plan, staff unlimited, for every org", () => {
  for (const org of ORGS) {
    const s = D.seatsOf(org), line = M.seatLine(s);
    assert.equal(line.used, D.doctorsOf(org).length);
    assert.ok(line.limit >= line.used);
    assert.equal(s.staffUnlimited, true);
    assert.equal(line.staff, D.staff.filter((m) => m.org === org && !m.doctor && m.status !== "inactive").length);
  }
});

test("PIN policy: 4-6 digits, no repeats or runs", () => {
  assert.equal(M.pinCheck("2580").ok, true);
  assert.equal(M.pinCheck("123").reason, "length");
  assert.equal(M.pinCheck("1234567").reason, "length");
  assert.equal(M.pinCheck("1111").reason, "repeat");
  assert.equal(M.pinCheck("4567").reason, "sequence");
  assert.equal(M.pinCheck("12a4").reason, "digits");
});

test("follow-up timeline matches D.followupFee for real patients", () => {
  for (const [p, doc] of [["n-p4", "n-ahmed"], ["n-p12", "n-ahmed"]]) {
    const fee = D.followupFee(p, doc, D.today), pol = D.followupPolicy[D.doctor(doc).org];
    const segs = M.followupTimeline(pol, fee.consultOn, fee.full);
    const seg = segs.find((s) => s.kind === fee.kind);
    assert.ok(seg, fee.kind);
    assert.equal(seg.fee, fee.fee);
    assert.equal(seg.to, fee.until);
    assert.ok(D.today >= seg.from && (!seg.to || D.today <= seg.to));
  }
  assert.deepEqual(M.validPolicy({ freeDays: 30, reducedDays: 10, reducedPct: 50 }), ["order"]);
});

test("price lists, payer lists and bundles", () => {
  assert.equal(M.listPrice(300, 50), 450);
  assert.equal(M.listPrice(300, -15), 255);
  const rows = M.payerList([{ service: "a", normal: 400 }, { service: "b", normal: 200, override: 150 }], -10);
  assert.deepEqual(rows.map((r) => r.price), [360, 150]);
  assert.equal(rows[1].overridden, true);
  const b = M.bundle([400, 150], 450);
  assert.deepEqual([b.full, b.saving, b.pct, b.valid], [550, 100, 18, true]);
  assert.equal(M.bundle([400], 300).valid, false);
  assert.equal(M.bundle([400, 150], 600).valid, false);
});

test("weekly hours, session limits and one doctor in two branches", () => {
  assert.equal(M.validDay([{ from: "10:00", to: "14:00" }, { from: "17:00", to: "22:00" }]).ok, true);
  assert.equal(M.validDay([{ from: "10:00", to: "18:00" }, { from: "17:00", to: "22:00" }]).reason, "overlap");
  assert.equal(M.validDay([{ from: "18:00", to: "17:00" }]).reason, "order");
  assert.equal(M.validDay([]).closed, true);
  const week = [{ closed: false, periods: [{ from: "10:00", to: "14:00" }] }, { closed: true, periods: [] }, { closed: false, periods: [] }];
  const c = M.copyDay(week, 0);
  assert.deepEqual(c[2].periods, [{ from: "10:00", to: "14:00" }]);
  assert.equal(c[1].closed, true, "closed days stay closed");
  assert.equal(M.sessionLimit("16:00", "21:00", 20), 15);
  const clash = M.shiftClashes([{ branch: "tor", day: 0, from: "16:00", to: "20:00" }, { branch: "gam", day: 0, from: "19:00", to: "23:00" }, { branch: "gam", day: 1, from: "16:00", to: "20:00" }]);
  assert.deepEqual(clash, [[0, 1]]);
  assert.deepEqual(M.shiftClashes([{ branch: "tor", day: 0, from: "10:00", to: "14:00" }, { branch: "gam", day: 0, from: "16:00", to: "22:00" }]), []);
});

test("smart tools step groups ten doctors by specialty", () => {
  const docs = D.doctorsOf("nile").map((d) => ({ sp: d.sp }));
  const g = M.groupBySpecialty(docs);
  assert.equal(g.reduce((s, x) => s + x.doctors.length, 0), docs.length);
  assert.equal(new Set(g.map((x) => x.sp)).size, g.length);
});
