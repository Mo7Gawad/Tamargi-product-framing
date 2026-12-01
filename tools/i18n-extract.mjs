#!/usr/bin/env node
/* Arabic string extractor and formal-Arabic (فصحى) coverage report.
   Lists the Arabic strings written in the prototype's source (HTML text and attributes, JS string literals,
   split on HTML tags) and checks each against assets/i18n-msa.js and the dictionaries in assets/i18n/.

   Usage (from 06_Design/prototype):
     node tools/i18n-extract.mjs                       per-group and per-file counts
     node tools/i18n-extract.mjs --group front         one group's files, with the strings still missing
     node tools/i18n-extract.mjs --missing screens/cash-close.html assets/money.js
     node tools/i18n-extract.mjs --group front --stub  missing strings as ready-to-fill dictionary lines
     node tools/i18n-extract.mjs --json                machine-readable report
   A string is "missing" when its formal translation (dictionary + rules) still reads as Egyptian
   (TamargiMsa.isColloquial). Strings without Egyptian markers count as "ok"; check them by eye too. */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis;
await import(pathToFileURL(path.join(ROOT, "assets/i18n-msa.js")).href);
const M = globalThis.TamargiMsa;
for (const g of Object.keys(M.GROUPS)) {
  const f = path.join(ROOT, "assets/i18n/msa-" + g + ".js");
  if (existsSync(f)) await import(pathToFileURL(f).href);
}
M.refresh();

const AR = /[ء-ي]/;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rlm: "", lrm: "", middot: "·", hellip: "…", mdash: "—", ndash: "–", times: "×", larr: "←", rarr: "→" };
function decode(s) { return s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m)); }
/* a literal or a markup chunk -> the Arabic pieces between tags */
function pieces(s, out, line) {
  s.split(/<[^>]*>/).forEach((p) => {
    const t = M.norm(decode(p));
    if (t && AR.test(t)) out.push({ text: t, line });
  });
}
function lineAt(src, i) { let n = 1; for (let k = 0; k < i; k++) if (src.charCodeAt(k) === 10) n++; return n; }

/* JS: string literals ('', "", `` split on ${}); comments skipped */
function fromJs(src, out, offset = 0, whole = src) {
  /* a region between the comments "i18n-ignore-start" and "i18n-ignore-end" holds strings never shown (keywords visitors type) */
  src = src.replace(/i18n-ignore-start[\s\S]*?i18n-ignore-end/g, (x) => x.replace(/[^\n]/g, " "));
  let i = 0; const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { const e = src.indexOf("\n", i); i = e < 0 ? n : e; continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1, buf = "", parts = [];
      while (j < n && src[j] !== c) {
        if (src[j] === "\\") { const x = src[j + 1]; buf += x === "n" ? "\n" : x === "u" ? String.fromCharCode(parseInt(src.substr(j + 2, 4), 16)) : x; j += x === "u" ? 6 : 2; continue; }
        if (c !== "`" && src[j] === "\n") break;
        if (c === "`" && src[j] === "$" && src[j + 1] === "{") { parts.push(buf); buf = ""; let depth = 1; j += 2; while (j < n && depth) { if (src[j] === "{") depth++; else if (src[j] === "}") depth--; j++; } continue; }
        buf += src[j]; j++;
      }
      parts.push(buf);
      /* initials (an org's or doctor's `ini: "مش"`) are letters of a name, not words */
      const initials = /(?:^|[^\w$])ini\s*:\s*$/.test(src.slice(Math.max(0, i - 12), i));
      if (!initials && parts.some((p) => AR.test(p))) { const line = lineAt(whole, offset + i); parts.forEach((p) => pieces(p, out, line)); }
      i = j + 1; continue;
    }
    i++;
  }
}
/* HTML: text and the attributes people see; inline scripts as JS */
const SEEN_ATTRS = /\s(placeholder|title|aria-label|alt|value|data-toast|data-note-ar|content|label)\s*=\s*("([^"]*)"|'([^']*)')/gi;
function fromHtml(src, out) {
  const re = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let last = 0, m;
  const markup = [];
  while ((m = re.exec(src))) {
    markup.push([last, src.slice(last, m.index)]);
    if (m[1].toLowerCase() === "script") fromJs(m[2], out, m.index + m[0].indexOf(">") + 1, src);
    last = m.index + m[0].length;
  }
  markup.push([last, src.slice(last)]);
  for (const [off, chunk] of markup) {
    const noComments = chunk.replace(/<!--[\s\S]*?-->/g, (x) => x.replace(/[^\n]/g, " "));
    /* tags blanked first (quote-aware: a data-en="… <b>…</b> …" value is part of its tag), so only text between tags is read */
    const textOnly = noComments.replace(/<[a-zA-Z\/!](?:[^>"']|"[^"]*"|'[^']*')*>/g, (x) => "<" + x.slice(1, -1).replace(/[^\n]/g, " ") + ">");
    const tre = />([^<]+)</g; let t;
    while ((t = tre.exec(textOnly))) if (AR.test(t[1])) pieces(t[1], out, lineAt(src, off + t.index));
    let a; SEEN_ATTRS.lastIndex = 0;
    while ((a = SEEN_ATTRS.exec(noComments))) { const v = a[3] ?? a[4] ?? ""; if (AR.test(v)) pieces(v, out, lineAt(src, off + a.index)); }
  }
}

export function extract(file) {
  const src = readFileSync(path.join(ROOT, file), "utf8"), out = [];
  if (/\.html?$/.test(file)) fromHtml(src, out); else fromJs(src, out);
  const map = new Map();
  for (const p of out) if (!map.has(p.text)) map.set(p.text, p.line);
  return [...map].map(([text, line]) => ({ text, line }));
}
export function check(text) {
  const out = M.translate(text), entry = M.hasEntry(text);
  return { text, out, entry, missing: M.isColloquial(out), words: M.colloquialWords(out) };
}
export function groupOf(file) { return Object.keys(M.GROUPS).find((g) => M.GROUPS[g].includes(file)) || null; }
export function report(files) {
  return files.map((file) => {
    const rows = extract(file).map((s) => Object.assign(check(s.text), { line: s.line }));
    return { file, group: groupOf(file), strings: rows.length, entries: rows.filter((r) => r.entry).length, missing: rows.filter((r) => r.missing) };
  });
}
export const GROUPS = M.GROUPS;
export const allFiles = () => Object.values(M.GROUPS).flat();

/* Dictionary consistency across the group files (all groups load together, so they are one dictionary):
   - conflicts: the same Egyptian key with different formal values in two files (the later group would silently win);
   - inside: a short key (one or two words) that also rewrites a longer source string from inside, where that longer
     string has no exact entry of its own. Short keys are the risky ones ("في اليوم" -> "يوميًا" broke "في اليوم ده"):
     every source string they touch must get its own exact entry, so the short key only meets whole strings and the
     runtime fragments it was written for. */
const LET = /[ء-غـ-ٟ٠-٩ٰ-ۓ]/;
function foundInside(s, k) {
  const last = k.charAt(k.length - 1);
  for (let i = s.indexOf(k); i > -1; i = s.indexOf(k, i + 1)) {
    if (LET.test(k.charAt(0)) && i > 0 && LET.test(s.charAt(i - 1))) continue;
    if (last !== "ـ" && LET.test(last) && LET.test(s.charAt(i + k.length))) continue;
    return true;
  }
  return false;
}
export function keyCheck(files = allFiles()) {
  const D = globalThis.TamargiMsaDict, by = new Map();
  for (const g of Object.keys(M.GROUPS)) for (const [k, v] of Object.entries(D[g] || {})) {
    const n = M.norm(k); if (!by.has(n)) by.set(n, []); by.get(n).push({ group: g, value: String(v) });
  }
  const conflicts = [];
  for (const [key, list] of by) if (new Set(list.map((x) => x.value)).size > 1) conflicts.push({ key, values: list.map((x) => x.group + ": " + x.value) });
  const short = [];
  for (const [key, list] of by) {
    if (/\{[A-Za-z0-9_]+\}/.test(key) || key.split(" ").length > 2) continue;
    const value = list[list.length - 1].value;
    if (value === key || !(key.includes(" ") || M.isColloquial(key))) continue;   /* the engine's fragment keys only */
    short.push({ key, value, groups: list.map((x) => x.group) });
  }
  const inside = [], seen = new Set();
  for (const file of files) for (const s of extract(file)) {
    if (M.hasEntry(s.text) || seen.has(s.text)) continue;
    for (const k of short) if (s.text !== k.key && foundInside(s.text, k.key)) {
      seen.add(s.text);
      inside.push({ key: k.key, value: k.value, file, line: s.line, text: s.text, now: M.translate(s.text) });
    }
  }
  return { conflicts, inside };
}

/* ---------- CLI ---------- */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), flag = (f) => args.includes(f);
  const gi = args.indexOf("--group"), group = gi > -1 ? args[gi + 1] : null;
  let files = args.filter((a, i) => !a.startsWith("--") && !(gi > -1 && i === gi + 1));
  if (group) { if (!M.GROUPS[group]) { console.error("Unknown group " + group + ". Groups: " + Object.keys(M.GROUPS).join(", ")); process.exit(2); } files = M.GROUPS[group]; }
  const listMissing = flag("--missing") || !!group || files.length > 0;
  if (!files.length) files = allFiles();
  const rep = report(files.filter((f) => existsSync(path.join(ROOT, f))));
  if (flag("--keys")) {
    const kc = keyCheck(files);
    console.log("Conflicting keys (same Egyptian key, different values): " + kc.conflicts.length);
    for (const c of kc.conflicts) console.log("  " + c.key + "\n      " + c.values.join("\n      "));
    console.log("Short keys (1-2 words) rewriting a longer source string that has no exact entry: " + kc.inside.length);
    for (const x of kc.inside) console.log("  [" + x.key + " -> " + x.value + "]  " + x.file + ":" + x.line + "\n      " + x.text + "\n   -> " + x.now);
    process.exit(kc.conflicts.length || kc.inside.length ? 1 : 0);
  }
  if (flag("--json")) { console.log(JSON.stringify(rep.map((r) => ({ file: r.file, group: r.group, strings: r.strings, entries: r.entries, missing: r.missing.map((m) => ({ line: m.line, text: m.text, now: m.out, words: m.words })) })), null, 1)); process.exit(0); }
  if (flag("--stub")) {
    const done = new Set();
    for (const r of rep) {
      const todo = r.missing.filter((m) => !done.has(m.text)); if (!todo.length) continue;
      console.log("  /* " + r.file + " */");
      for (const m of todo) { done.add(m.text); console.log("  " + JSON.stringify(m.text) + ": " + JSON.stringify(m.out) + ","); }
    }
    process.exit(0);
  }
  const byGroup = {};
  for (const r of rep) {
    const g = byGroup[r.group || "-"] = byGroup[r.group || "-"] || { files: 0, strings: 0, entries: 0, missing: 0 };
    g.files++; g.strings += r.strings; g.entries += r.entries; g.missing += r.missing.length;
  }
  console.log("group".padEnd(11) + "files  strings  entries  missing");
  for (const [g, v] of Object.entries(byGroup)) console.log(g.padEnd(11) + String(v.files).padStart(5) + String(v.strings).padStart(9) + String(v.entries).padStart(9) + String(v.missing).padStart(9));
  console.log("");
  for (const r of rep) {
    console.log((r.missing.length ? "  " : "✓ ") + r.file.padEnd(42) + " strings " + String(r.strings).padStart(4) + "  missing " + String(r.missing.length).padStart(4));
    if (listMissing) for (const m of r.missing) console.log("      L" + m.line + "  " + m.text + "   [" + m.words.join(" ") + "]");
  }
}
