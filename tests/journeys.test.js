// The hub's journeys (index.html J) and the test guide's copy (guide.html DATA) are the same list:
// same steps, screens, links, titles and fallbacks. Every in-app step opens as its role (&role=);
// public screens carry no role. A "last" link always has a sample record to fall back on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const hub = readFileSync(new URL("index.html", root), "utf8");
const guide = readFileSync(new URL("guide.html", root), "utf8");
const shell = readFileSync(new URL("assets/shell.js", root), "utf8");

const s0 = hub.indexOf("var J = ["), e0 = hub.indexOf("\n  ];", s0);
const J = new Function("return " + hub.slice(s0 + 8, e0 + 4))();
const DATA = JSON.parse(guide.match(/var DATA = (\{.*?\});\n/s)[1]);
const screens = new Map([...shell.matchAll(/\{ f: "([\w-]+)",[^\n]*?roles: \[([^\]]*)\]/g)].map((m) => [m[1], m[2].replace(/"/g, "").split(/,\s*/)]));
const ROLE = { reception: "Reception", cashier: "Cashier", nurse: "Nurse", doctor: "Doctor", owner: "Owner", public: "Visitor / patient" };

test("the guide lists the same journeys and steps as the hub", () => {
  assert.equal(DATA.journeys.length, J.length);
  J.forEach((j, i) => {
    const g = DATA.journeys[i];
    assert.equal(g.id, "j" + (i + 1));
    assert.equal(g.n, i + 1);
    assert.equal(g.en, j.en, "J" + (i + 1) + " title");
    assert.equal(g.ar, j.ar, "J" + (i + 1) + " Arabic title");
    assert.equal(g.steps.length, j.steps.length, "J" + (i + 1) + " step count");
    j.steps.forEach((s, k) => {
      const x = g.steps[k], at = "J" + (i + 1) + "." + (k + 1);
      assert.equal(x.f, s[1], at + " screen");
      assert.equal(x.q, s[2], at + " query");
      assert.equal(x.url, "/screens/" + s[1] + ".html" + s[2], at + " url");
      assert.equal(x.title, s[4], at + " title");
      assert.equal(x.tar, s[3], at + " Arabic title");
      assert.equal(x.role, ROLE[s[0]], at + " role");
      assert.deepEqual(x.fb || null, s[5] || null, at + " fallback");
      assert.ok(x.doo && x.check, at + " has what to do and what to check");
    });
  });
});

test("every step opens an existing screen, in-app steps as their role, public screens without one", () => {
  J.forEach((j, i) => j.steps.forEach((s, k) => {
    const at = "J" + (i + 1) + "." + (k + 1), roles = screens.get(s[1]);
    assert.ok(roles, at + " unknown screen " + s[1]);
    const pub = s[0] === "public" || roles.includes("public"), m = /[?&]role=([a-z]+)/.exec(s[2].split("#")[0]);
    if (pub) assert.equal(m, null, at + " public step has no role");
    else assert.equal(m && m[1], s[0], at + " role in the link");
  }));
});

test("a step that continues an earlier record says which sample record it falls back to", () => {
  J.forEach((j, i) => j.steps.forEach((s, k) => {
    const at = "J" + (i + 1) + "." + (k + 1), q = s[2], fb = s[5] || {};
    if (/[?&]appt=last\b/.test(q)) assert.match(fb.appt || "", /^[a-z]-a\d+$/, at + " appt fallback");
    if (/[?&]p=last\b/.test(q)) assert.match(fb.p || "", /^[a-z]-[pf]\d+$/, at + " patient fallback");
    if (/[?&]date=last\b/.test(q)) assert.equal(fb.date, "last", at + " date fallback (drop the date)");
  }));
});

test("J1 continues the new patient, J20 is the family booking on one mobile", () => {
  const j1 = J[0].steps;
  for (let k = 2; k < 9; k++) if (j1[k][1] !== "doctor-home") assert.match(j1[k][2], /appt=last/, "J1." + (k + 1));
  assert.deepEqual(J[0].steps[2][5], { appt: "n-a8" });
  assert.equal(J[19].en, "Family booking on one mobile");
  assert.deepEqual(J[19].steps.map((s) => s[1]), ["clinic-web-page", "clinic-web-page", "chat-inbox", "appointments-calendar", "patient-file", "reception-queue"]);
  assert.match(J[19].steps[0][4], /0100 000 0101/);
  assert.match(J[20].steps[5][2], /date=last/);
});
