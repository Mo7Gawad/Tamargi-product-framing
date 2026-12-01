// Formal Arabic layer (assets/i18n-msa.js + assets/i18n/msa-*.js): the translate engine (exact, patterns, phrases,
// rules), that it never corrupts formal or unrelated words, that it is idempotent, that every source file belongs to one
// translator group, and coverage: 0 Egyptian strings in every file; one value per key across groups.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { report, GROUPS, allFiles, keyCheck } from "../tools/i18n-extract.mjs";

const M = globalThis.TamargiMsa;
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const DICT = globalThis.TamargiMsaDict;

/* a private dictionary for the engine tests, removed at the end */
function withDict(entries, fn) {
  DICT.__test = entries; M.refresh();
  try { fn(); } finally { delete DICT.__test; M.refresh(); }
}

test("exact: the whole string, trimmed and with spaces collapsed, keeps the outer spaces", () => {
  withDict({ "الحجز ده اتأكد": "تم تأكيد هذا الحجز" }, () => {
    assert.equal(M.translate("الحجز ده اتأكد"), "تم تأكيد هذا الحجز");
    assert.equal(M.translate("  الحجز   ده اتأكد "), "  تم تأكيد هذا الحجز ");
  });
});

test("patterns: {placeholders} reorder a dynamic line; the captured parts are translated too", () => {
  withDict({ "{who} عنده {n} حجوزات": "لدى {who} {n} حجوزات" }, () => {
    assert.equal(M.translate("سارة عنده ٣ حجوزات"), "لدى سارة ٣ حجوزات");
  });
  withDict({ "{doc} سمع{a} مني": "استمع{a} {doc} إليّ" }, () => {
    assert.equal(M.translate("د. منى سمعت مني"), "استمعت د. منى إليّ");
    assert.equal(M.translate("د. أحمد سمع مني"), "استمع د. أحمد إليّ", "an empty placeholder (male form)");
  });
});

test("phrases: a key of two words or more replaces inside a longer string, on word boundaries only", () => {
  withDict({ "تجربة مجانية: باقي": "الفترة التجريبية: يتبقى", "اتنقلت لـ": "انتقلت إلى ", "). مش هنحجز مرتين": "). لن نحجز مرتين" }, () => {
    assert.equal(M.translate("تجربة مجانية: باقي ١٢ يوم"), "الفترة التجريبية: يتبقى ١٢ يومًا");
    assert.equal(M.translate("اتنقلت لـعيادة سليم"), "انتقلت إلى عيادة سليم", "a key ending in tatweel joins the next word");
    assert.equal(M.translate("عنده حجز (٥ م). مش هنحجز مرتين"), "عنده حجز (٥ م). لن نحجز مرتين", "a key may start with punctuation");
    assert.equal(M.translate("وتجربة مجانية: باقيات"), "وتجربة مجانية: باقيات", "no match inside other words");
  });
});

test("rules: colloquial words become formal, numbers agree", () => {
  const cases = [
    ["مفيش وقت دلوقتي", "لا يوجد وقت الآن"],
    ["الحجز ده اتأكد إزاي؟", "هذا الحجز اتأكد كيف؟"],
    ["العيادة فين؟", "العيادة أين؟"],
    ["مش متاح النهارده", "غير متاح اليوم"],
    ["لو عايز تحجز", "إذا أردت تحجز"],
    ["ومفيش حاجة مستنية", "ولا يوجد شيء مستنية"],
    ["مجانًا خلال ١٤ يوم", "مجانًا خلال ١٤ يومًا"],
    ["كل ٣ أيام", "كل ٣ أيام"],
    ["الاتنين والتلات", "الاثنين والثلاثاء"],
    ["ادفع كاش أو امسح الكود", "ادفع نقدًا أو امسح الرمز"]
  ];
  for (const [eg, msa] of cases) assert.equal(M.translate(eg), msa, eg);
});

test("no corruption: formal and unrelated words that look like colloquial ones stay as they are", () => {
  const keep = ["بيانات المريض", "بتاريخ اليوم", "عليه", "يمين الصفحة", "زيت الزيتون", "الحديث", "بنك مصر", "بنود الفاتورة",
    "اتصل بالعيادة", "اتضح أن", "لا حاجة إلى رمز جديد", "تذكير ودّي", "هذه الرسالة", "هيئة التأمين", "فاتورة رقم ٣", "مستشفى المنصورة",
    "ليهم", "عشانهم", "مسكن", "كدمة", "دينا", "ديسمبر", "حديد", "Amlodipine 5 mg", "PIN ١٢٣٤", "د. أحمد سليم عبد الحميد", "أم يوسف"];
  for (const s of keep) assert.equal(M.translate(s), s, s);
  assert.equal(M.translate("Hello, Dr. Ahmed"), "Hello, Dr. Ahmed");
  assert.equal(M.translate(""), "");
  assert.equal(M.translate(null), null);
});

test("idempotent: translating twice changes nothing (engine cases and every dictionary value)", () => {
  for (const s of ["مفيش مواعيد دلوقتي", "الحجز ده اتلغى", "تم ✓ د. أحمد سليم، غدًا الأحد", "لو عايز ساعة محددة اختارها"]) {
    const once = M.translate(s);
    assert.equal(M.translate(once), once, s);
  }
  const bad = [];
  for (const g of Object.keys(DICT)) for (const [k, v] of Object.entries(DICT[g])) {
    if (/\{[A-Za-z0-9_]+\}/.test(k)) continue;
    if (M.translate(v) !== v) bad.push(g + ": " + v + "  ->  " + M.translate(v));
  }
  assert.deepEqual(bad, [], "a dictionary value is changed again by the rules or by another entry");
});

test("dictionary values are formal (no Egyptian words left in a translation)", () => {
  const bad = [];
  for (const g of Object.keys(DICT)) for (const [k, v] of Object.entries(DICT[g])) if (M.isColloquial(v)) bad.push(g + ": " + k + " -> " + v + "  [" + M.colloquialWords(v).join(" ") + "]");
  assert.deepEqual(bad, []);
});

test("dictionaries agree across groups: one value per key; short keys never rewrite a longer source string", () => {
  const { conflicts, inside } = keyCheck();
  assert.deepEqual(conflicts.map((c) => c.key + "  =>  " + c.values.join(" | ")), [],
    "the same Egyptian key has different formal values in two group files: pick one (node tools/i18n-extract.mjs --keys)");
  assert.deepEqual(inside.map((x) => x.file + ":" + x.line + "  [" + x.key + "]  " + x.text + "  ->  " + x.now), [],
    "a one- or two-word key also rewrites these longer strings: give each its own exact entry in its group (node tools/i18n-extract.mjs --keys)");
});

test("engine: avatar initials, textarea values and formal drug names stay; textarea placeholders are not skipped", () => {
  for (const s of ["هيالورونيك أسيد", "بيسوبرولول ٥ مجم", "بيريندوبريل", "هيدروكسيزين", "فاتورتين", "حساسية بنسلين"]) assert.ok(!M.isColloquial(s), s);
  const src = read("assets/i18n-msa.js");
  assert.ok(/KEEP_TEXT = \{ TEXTAREA: 1 \}/.test(src) && !/SKIP_TAGS = \{[^}]*TEXTAREA/.test(src), "textarea: attributes translated, value never");
  assert.ok(/contains\("t-avatar"\)/.test(src), "initials in .t-avatar are never translated");
  assert.ok(!/<script>[^<]/.test(src.replace(/\/\*[\s\S]*?\*\//g, "")), "no inline script (CSP): the ready signal is assets/i18n/msa-ready.js");
});

test("every source file with Arabic text belongs to exactly one translator group", () => {
  const files = readdirSync(new URL("screens/", root)).filter((f) => f.endsWith(".html")).map((f) => "screens/" + f)
    .concat(readdirSync(new URL("assets/", root)).filter((f) => f.endsWith(".js") && f !== "i18n-msa.js").map((f) => "assets/" + f))
    .concat(["index.html", "_screen-template.html", "feedback-admin.html", "gate.html"])
    .filter((f) => /[ء-ي]/.test(read(f)));
  const owners = new Map();
  for (const [g, list] of Object.entries(GROUPS)) for (const f of list) { assert.ok(!owners.has(f), f + " is in " + owners.get(f) + " and " + g); owners.set(f, g); }
  const orphan = files.filter((f) => !owners.has(f));
  assert.deepEqual(orphan, [], "add these files to a group in assets/i18n-msa.js (GROUPS)");
  for (const g of Object.keys(GROUPS)) assert.ok(read("assets/i18n/msa-" + g + ".js").includes('["' + g + '"]'), "assets/i18n/msa-" + g + ".js registers its group");
});

test("the patient-facing screens (shell meta patient: true) are the patient group's screens", () => {
  const shell = read("assets/shell.js");
  const flagged = [...shell.matchAll(/\{ f: "([\w-]+)",[^\n]*?patient: true/g)].map((m) => "screens/" + m[1] + ".html").sort();
  const group = GROUPS.patient.filter((f) => f.startsWith("screens/")).sort();
  assert.deepEqual(flagged, group);
  /* every page that runs the shell loads the formal layer before it */
  for (const f of readdirSync(new URL("screens/", root)).filter((x) => x.endsWith(".html")).map((x) => "screens/" + x).concat(["index.html"])) {
    const src = read(f), a = src.indexOf("i18n-msa.js"), b = src.indexOf("assets/shell.js");
    if (b > -1) assert.ok(a > -1 && a < b, f + ": load assets/i18n-msa.js right before shell.js");
  }
});

test("text sent to patients from the inbox (messages-data out messages and doctor replies) is formal", async () => {
  await import("../assets/demo-data.js");
  await import("../assets/messages-data.js");
  const T = globalThis.TamargiMessages, bad = [];
  const check = (s) => { const o = M.translate(s); if (M.isColloquial(o)) bad.push(s + "  ->  " + o); };
  for (const c of T.convs) {
    c.msgs.filter((m) => m[0] === "out").forEach((m) => check(m[1]));
    if (c.escalated && c.escalated.reply) check(c.escalated.reply.ar);
  }
  check(T.doctorReply.ar);
  assert.deepEqual(bad, []);
});

test("coverage: every file of every group has 0 Egyptian strings left (formal output)", (t) => {
  const rep = report(allFiles());
  const rows = rep.map((r) => (r.group + "/" + r.file).padEnd(52) + " strings " + String(r.strings).padStart(4) + "  missing " + String(r.missing.length).padStart(4));
  t.diagnostic("Egyptian strings left per file (node tools/i18n-extract.mjs --group <g> lists them):\n" + rows.join("\n"));
  const byGroup = {};
  for (const r of rep) byGroup[r.group] = (byGroup[r.group] || 0) + r.missing.length;
  t.diagnostic("per group: " + JSON.stringify(byGroup));
  const left = rep.filter((r) => r.missing.length);
  assert.deepEqual(left.map((r) => r.group + "/" + r.file + ": " + r.missing.map((m) => "L" + m.line + " " + m.text).join(" | ")), []);
});
