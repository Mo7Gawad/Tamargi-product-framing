// assets/clinical-sync.js: "last" ids in the address, vitals shared through the visit draft, family contact lines.
import { test } from "node:test";
import assert from "node:assert/strict";

await import("../assets/clinical-sync.js");
const CS = globalThis.TamargiClinicalSync;

function fakeKv() {
  const m = {};
  return { m, get: (k) => (k in m ? JSON.parse(m[k]) : null), set: (k, v) => { m[k] = JSON.stringify(v); return true; }, del: (k) => { delete m[k]; return true; } };
}
const Q = (ar, en) => ({ ar, en });
function fakeD() {
  const patients = [
    { id: "p1", org: "o", ar: "محمد عبد الله العشري", en: "Mohamed Abdallah El-Ashry", sex: "M", mobile: "01000000101", phone: "0100 000 0101", household: "hh1", rel: "self" },
    { id: "p2", org: "o", ar: "عمر محمد عبد الله", en: "Omar Mohamed Abdallah", sex: "M", mobile: null, noMobile: true, contactVia: "p1", phone: "0100 000 0101", household: "hh1", rel: "son", child: true },
    { id: "p3", org: "o", ar: "نجلاء سعيد", en: "Naglaa Saeed", sex: "F", mobile: "01000000161", phone: "0100 000 0161", household: "hh1", rel: "spouse" },
    { id: "p4", org: "o", ar: "سلمى", en: "Salma", sex: "F", mobile: null, phone: "", child: true, guardian: Q("هالة (الأم)", "Hala (mother)") }
  ];
  const households = [{ id: "hh1", org: "o", mobile: "01000000101", primary: "p1", members: [{ patient: "p1", rel: "self" }, { patient: "p2", rel: "son" }, { patient: "p3", rel: "spouse" }] }];
  const D = {
    patients, households, vitals: [{ id: "v0", patient: "p1", appointment: "a0", date: "2026-11-30", bp: [120, 80], at: 9 }],
    patient: (id) => patients.find((p) => p.id === id) || null,
    household: (id) => households.find((h) => h.id === id) || null,
    formatMobile: (m) => m.slice(0, 4) + " " + m.slice(4, 7) + " " + m.slice(7),
    relName: (rel, sex) => ({ son: Q("ابن", "Son"), spouse: sex === "F" ? Q("زوجة", "Wife") : Q("زوج", "Husband") }[rel] || Q("قريب", "Relative"))
  };
  return D;
}

test("rewriteSearch replaces and removes parameters, keeps the rest", () => {
  assert.equal(CS.rewriteSearch("?org=nile&appt=last&role=nurse", { appt: "x-a-1" }), "?org=nile&appt=x-a-1&role=nurse");
  assert.equal(CS.rewriteSearch("?appt=last", { appt: null }), "");
  assert.equal(CS.rewriteSearch("", { appt: "x" }), "");
});

test("lastParams / resolveSearch use the store's last ids and fall back", () => {
  assert.deepEqual(CS.lastParams("?org=nile&appt=last&p=last"), { appt: "appt", p: "patient" });
  assert.deepEqual(CS.lastParams("?appt=lastx"), {});
  const store = { resolve: (param, kind, fb) => (kind === "appt" ? "x-a-9" : fb) };
  assert.equal(CS.resolveSearch("?org=nile&appt=last", store), "?org=nile&appt=x-a-9");
  assert.equal(CS.resolveSearch("?p=last", store, { p: "n-p4" }), "?p=n-p4");
  assert.equal(CS.resolveSearch("?p=last", store), "");
  assert.equal(CS.resolveSearch("?appt=n-a8", store), "?appt=n-a8");
});

test("cleanVitals keeps numbers, pairs, short codes and a note only", () => {
  const v = CS.cleanVitals({ patient: "p1", date: "2026-11-30", appointment: "a1", bp: [150, 95], pulse: 88, urineProt: "+", bad: "<img src=x>", fn: () => 1, note: { ar: "تمام", en: "ok" }, __proto__x: 1, deep: { a: 1 } });
  assert.deepEqual(v, { patient: "p1", date: "2026-11-30", appointment: "a1", note: { ar: "تمام", en: "ok" }, bp: [150, 95], pulse: 88, urineProt: "+" });
  assert.equal(CS.cleanVitals({ patient: "p1" }), null);
  assert.equal(CS.cleanVitals(null), null);
  assert.equal(CS.cleanVitals({ patient: "<x>", date: "2026-11-30" }), null);
});

test("saveVitals merges into the visit draft; hydrateVitals puts the reading on D.vitals once", () => {
  const kv = fakeKv(), D = fakeD();
  kv.set("tamargi.visit.a1", { rx: [{ id: "x" }] });
  assert.equal(CS.saveVitals(kv, "a1", { patient: "p2", date: "2026-11-30", bp: [100, 60], at: 10 }), true);
  assert.deepEqual(kv.get("tamargi.visit.a1").rx, [{ id: "x" }], "other draft fields survive");
  const appts = [{ id: "a1", patient: "p2", org: "o" }, { id: "a0", patient: "p1", org: "o" }];
  assert.equal(CS.hydrateVitals(D, kv, appts), 1);
  assert.equal(CS.hydrateVitals(D, kv, appts), 0, "same reading is not added twice");
  const row = D.vitals.find((x) => x.appointment === "a1");
  assert.deepEqual(row.bp, [100, 60]);
  assert.equal(row.synced, true);
  /* a newer reading replaces the synced row */
  CS.saveVitals(kv, "a1", { patient: "p2", date: "2026-11-30", bp: [110, 70], at: 11 });
  assert.equal(CS.hydrateVitals(D, kv, appts), 1);
  assert.equal(D.vitals.filter((x) => x.appointment === "a1").length, 1);
  assert.deepEqual(D.vitals.find((x) => x.appointment === "a1").bp, [110, 70]);
  /* a stored reading for another patient is ignored */
  kv.set("tamargi.visit.a0", { vitals: { patient: "p9", date: "2026-11-30", bp: [1, 1] } });
  CS.hydrateVitals(D, kv, appts);
  assert.deepEqual(D.vitals.find((x) => x.appointment === "a0").bp, [120, 80]);
});

test("household, relPhrase, guardianOf and contactLine follow the family", () => {
  const D = fakeD();
  const h = CS.household(D, "p2");
  assert.equal(h.primary.id, "p1");
  assert.equal(h.members.length, 3);
  assert.equal(h.contact.via, true);
  assert.equal(h.contact.phone, "0100 000 0101");
  assert.equal(CS.relPhrase(D, "p2", "ar"), "ابن محمد عبد الله");
  assert.equal(CS.relPhrase(D, "p3", "en"), "Wife of Mohamed Abdallah");
  assert.equal(CS.relPhrase(D, "p1", "ar"), null, "the holder has no relation chip");
  const g = CS.guardianOf(D, "p2", "ar");
  assert.equal(g.patient.id, "p1");
  assert.equal(g.mother, false);
  const cl = CS.contactLine(D, "p2", "ar");
  assert.equal(cl.who, "الأب");
  assert.equal(cl.text, "محمد عبد الله العشري (الأب) 0100 000 0101");
  assert.equal(CS.contactLine(D, "p3", "ar"), null, "a wife with her own mobile needs no contact line");
  assert.equal(CS.contactLine(D, "p1", "ar"), null);
  /* a child with no family record falls back to the guardian text */
  const g4 = CS.guardianOf(D, "p4", "ar");
  assert.equal(g4.name, "هالة");
  assert.equal(g4.mother, true);
  assert.equal(CS.household(D, "nope"), null);
});

test("kvStorage looks like Storage over the store's kv", () => {
  const kv = fakeKv(), st = CS.kvStorage(kv);
  assert.equal(st.getItem("tamargi.labOrders"), null);
  st.setItem("tamargi.labOrders", JSON.stringify([{ id: "o1" }]));
  assert.deepEqual(kv.get("tamargi.labOrders"), [{ id: "o1" }]);
  assert.equal(st.getItem("tamargi.labOrders"), '[{"id":"o1"}]');
  st.setItem("tamargi.labOrders", "not json");
  assert.deepEqual(kv.get("tamargi.labOrders"), [{ id: "o1" }]);
  st.removeItem("tamargi.labOrders");
  assert.equal(st.getItem("tamargi.labOrders"), null);
});
