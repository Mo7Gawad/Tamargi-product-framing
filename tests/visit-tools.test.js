// Visit tools (assets/visit-tools.js): dictation parser, repeat last visit, lab orders, session lab store, ranges, WhatsApp.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/visit-tools.js");
await import("../assets/demo-data.js");
const V = globalThis.TamargiVisitTools;
const D = globalThis.TamargiData;

test("Egyptian Arabic dictation maps phrases to S / O / A / P", () => {
  const r = V.parseDictation("بيشتكي من صداع من يومين. الضغط ١٤٠ على ٩٠ والنبض ٨٨. التشخيص ضغط عالي. يكمل على نفس العلاج ويرجع بعد أسبوع.");
  assert.match(r.S, /صداع/);
  assert.match(r.O, /١٤٠ على ٩٠/);
  assert.equal(r.A, "ضغط عالي.");
  assert.match(r.P, /^يكمل على نفس العلاج/);
  assert.deepEqual(r.vitals.bp, [140, 90]);
  assert.equal(r.vitals.pulse, 88);
});

test("dictation: vitals in words, fever with 'و نص', HbA1c is not read as glucose", () => {
  const r = V.parseDictation("الحرارة ٣٨ و نص والسكر ٢١٠. يعمل سكر تراكمي ٧ بعد شهر");
  assert.equal(r.vitals.temp, 38.5);
  assert.equal(r.vitals.glucose, 210);
  assert.match(r.P, /سكر تراكمي/);
  assert.equal(r.S, "");
});

test("dictation: unmarked sentences stay in the section before them; empty text gives empty fields", () => {
  const r = V.parseDictation("بتشتكي من كحة. وبلغم أصفر من أسبوع");
  assert.match(r.S, /كحة/); assert.match(r.S, /بلغم/);
  assert.deepEqual(V.parseDictation(""), { S: "", O: "", A: "", P: "", vitals: {}, segments: [] });
});

test("demo dictations fill all four SOAP fields (Arabic and English)", () => {
  ["cardio", "im", "gyn", "peds"].forEach((pack) => {
    const r = V.parseDictation(V.demoDictation(pack, "ar"));
    ["S", "O", "A", "P"].forEach((f) => assert.ok(r[f].length > 5, pack + " " + f));
  });
  const en = V.parseDictation(V.demoDictation("cardio", "en"));
  assert.deepEqual(en.vitals.bp, [132, 78]);
  ["S", "O", "A", "P"].forEach((f) => assert.ok(en[f].length > 5, "en " + f));
});

test("repeat last visit copies complaint, diagnoses, plan and medicines, never vitals; undo snapshot restores", () => {
  const draft = { S: "", O: "BP 132/78", A: "", P: "", dx: ["I48"], rx: [{ k: "concor5" }] };
  const last = { date: "2026-11-07", complaint: "متابعة", dxText: "قصور كلى", dx: ["N18.32", "I48"], plan: "نفس العلاج", rx: [{ k: "concor5" }, { k: null, line: { drug: "Lasix 40 mg" } }] };
  const r = V.repeatLast(draft, last);
  assert.equal(r.draft.S, "متابعة"); assert.equal(r.draft.O, "BP 132/78");
  assert.equal(r.draft.A, "قصور كلى"); assert.deepEqual(r.draft.dx, ["I48", "N18.32"]);
  assert.equal(r.draft.P, "نفس العلاج"); assert.equal(r.draft.rx.length, 2);
  assert.equal(r.draft.repeatedFrom, "2026-11-07");
  assert.deepEqual(r.snapshot, draft); assert.deepEqual(draft.dx, ["I48"], "input unchanged");
  assert.deepEqual(V.codesIn("CKD stage 3b (N18.32) + AF (I48)"), ["N18.32", "I48"]);
});

test("orders: search in Arabic and English, specialty bundles, one tap adds the whole bundle", () => {
  assert.ok(V.searchTests(D.testCatalog, "تراكمي").some((t) => t.id === "hba1c"));
  assert.ok(V.searchTests(D.testCatalog, "lipid").some((t) => t.id === "lipid"));
  assert.ok(V.searchTests(D.testCatalog, "سونار").length >= 2);
  const b = V.bundlesFor(D.testBundles, ["cardio"]);
  assert.ok(b.some((x) => x.id === "b-dm")); assert.ok(!b.some((x) => x.id === "b-anc1"));
  const dm = D.testBundles.find((x) => x.id === "b-dm");
  const r = V.addTests(["hba1c"], dm.tests);
  assert.equal(r.list.length, dm.tests.length); assert.equal(r.added, dm.tests.length - 1);
  const s = V.orderSummary(r.list.concat(["echo"]), D.testCatalog);
  assert.equal(s.fasting, 10); assert.deepEqual(s.imaging, ["echo"]); assert.equal(s.lab.length, 5);
});

test("order record and letter number follow the demo orders of the branch", () => {
  assert.equal(V.nextLetterSeq(D.labOrders, "tor"), Math.max(...D.labOrders.filter((o) => o.branch === "tor").map((o) => +/(\d+)$/.exec(o.letterNo)[1])) + 1);
  const o = V.makeOrder({ id: "so1", org: "nile", branch: "tor", patient: "n-p23", doctor: "n-tarek", appointment: "n-a33", date: D.today, tests: ["hba1c", "creat"], labKind: "in-house" });
  assert.equal(o.tests.length, 2); assert.equal(o.tests[0].status, "ordered"); assert.equal(o.lab.kind, "in-house"); assert.equal(o.session, true);
});

test("session lab store: new orders, patches over demo orders, bad storage is survived", () => {
  const mem = {}; const storage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const S = V.labStore(storage);
  S.upsert(V.makeOrder({ id: "so1", org: "nile", branch: "tor", patient: "n-p23", appointment: "n-a33", date: D.today, tests: ["hba1c"] }));
  assert.equal(S.byAppt("n-a33").id, "so1");
  S.patch("lo1", "hba1c", { status: "reviewed", values: { hba1c: 7.1 } });
  const all = S.merged(D.labOrders);
  assert.equal(all.length, D.labOrders.length + 1);
  const t = all.find((o) => o.id === "lo1").tests.find((x) => x.test === "hba1c");
  assert.equal(t.status, "reviewed"); assert.equal(t.values.hba1c, 7.1);
  assert.equal(D.labOrders.find((o) => o.id === "lo1").tests.find((x) => x.test === "hba1c").status, "ready", "demo data unchanged");
  mem["tamargi.labOrders"] = "{broken"; assert.deepEqual(V.labStore(storage).orders(), []);
});

test("reference ranges flag high and low, by sex where it differs", () => {
  assert.equal(V.flag("hba1c", "7.1"), "high");
  assert.equal(V.flag("hba1c", "٥٫٢"), "ok");
  assert.equal(V.flag("creatinine", 1.2, "F"), "high");
  assert.equal(V.flag("creatinine", 1.2, "M"), "ok");
  assert.equal(V.flag("hb", 11, "M"), "low");
  assert.equal(V.flag("unknown", 1), null);
  Object.values(V.REF).forEach((r) => assert.match(r.src.url, /^https:\/\//));
  assert.deepEqual(V.demoRead("hba1c", D.testCatalog), { hba1c: 7.1 });
  assert.deepEqual(Object.keys(V.demoRead("lipid", D.testCatalog)).sort(), ["hdl", "ldl", "tc", "tg"]);
});

test("WhatsApp links use the Egyptian international number", () => {
  assert.equal(V.waPhone("0100 000 0223"), "201000000223");
  assert.equal(V.waPhone("٠١٠٠٠٠٠٠٢٢٣"), "201000000223");
  assert.equal(V.waLink("01000000223", "أهلًا"), "https://wa.me/201000000223?text=" + encodeURIComponent("أهلًا"));
});
