// Contrast checks for the design tokens in assets/tamargi.css (light + both dark blocks).
// Resolves var() chains from the :root block, then the dark overrides on top of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "..", "assets", "tamargi.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function blockAfter(selectorRe) {
  const m = selectorRe.exec(css);
  if (!m) return null;
  let i = css.indexOf("{", m.index + m[0].length - 1), depth = 0, start = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") { depth--; if (depth === 0) break; }
  }
  return css.slice(start, i);
}
function decls(body) {
  const out = {};
  const re = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(body))) out[m[1]] = m[2].trim();
  return out;
}

const lightBody = blockAfter(/(^|\n):root\s*\{/);
const mediaBody = blockAfter(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/);
const mediaInner = mediaBody && blockAfter(/:root:not\(\[data-theme="light"\]\)\s*\{/);
const themeBody = blockAfter(/(^|\n):root\[data-theme="dark"\]\s*\{/);

const LIGHT = decls(lightBody);
const DARK_MEDIA = Object.assign({}, LIGHT, decls(mediaInner || ""));
const DARK_THEME = Object.assign({}, LIGHT, decls(themeBody || ""));

function resolve(map, name, seen = new Set()) {
  if (seen.has(name)) throw new Error("var() cycle at " + name);
  seen.add(name);
  const v = map[name];
  if (v == null) throw new Error("undefined token " + name);
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  return m ? resolve(map, m[1], seen) : v;
}
function hex(map, name) {
  const v = resolve(map, name);
  assert.match(v, /^#[0-9A-Fa-f]{6}$/, name + " must resolve to a 6-digit hex, got " + v);
  return v;
}
function lum(h) {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const SURFACES = ["--bg", "--surface", "--surface-sunk"];
const TEXTS = ["--text", "--text-2", "--text-3", "--primary", "--accent"];
const STATUS = ["success", "warning", "danger", "info"];
const QUEUE = ["waiting", "called", "inroom", "done", "left"];
const TAGS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => "tag-" + n);
const MODES = [["light", LIGHT], ["dark (prefers-color-scheme)", DARK_MEDIA], ["dark (data-theme)", DARK_THEME]];

test("token blocks exist and both dark blocks are identical", () => {
  assert.ok(lightBody && mediaInner && themeBody, "light, media-dark and data-theme-dark blocks found");
  assert.deepEqual(decls(mediaInner), decls(themeBody));
});

for (const [mode, map] of MODES) {
  test(mode + ": text roles reach 4.5:1 on bg, surface and sunk", () => {
    for (const t of TEXTS) for (const s of SURFACES) {
      const r = ratio(hex(map, t), hex(map, s));
      assert.ok(r >= 4.5, `${t} on ${s} = ${r.toFixed(2)} (${mode})`);
    }
  });
  test(mode + ": status, queue and tag fg reach 4.5:1 on surfaces and own bg", () => {
    const sets = STATUS.concat(QUEUE, TAGS);
    for (const k of sets) {
      const fg = hex(map, "--" + k + "-fg");
      for (const s of SURFACES.concat(["--" + k + "-bg"])) {
        const r = ratio(fg, hex(map, s));
        assert.ok(r >= 4.5, `--${k}-fg on ${s} = ${r.toFixed(2)} (${mode})`);
      }
    }
  });
  test(mode + ": on-colour text and non-text contrast", () => {
    const pairs = [["--text-on-primary", "--primary", 4.5], ["--text-on-danger", "--danger", 4.5], ["--allergy-fg", "--allergy-bg", 4.5],
      ["--toast-fg", "--toast-bg", 4.5], ["--line-strong", "--surface", 3], ["--focus", "--surface", 3], ["--focus", "--bg", 3]];
    for (const [a, b, min] of pairs) {
      const r = ratio(hex(map, a), hex(map, b));
      assert.ok(r >= min, `${a} on ${b} = ${r.toFixed(2)} < ${min} (${mode})`);
    }
  });
  test(mode + ": chart series are visible on the surface (3:1)", () => {
    for (const c of ["--chart-1", "--chart-2", "--chart-3", "--chart-4"]) {
      const r = ratio(hex(map, c), hex(map, "--surface"));
      assert.ok(r >= 3, `${c} on --surface = ${r.toFixed(2)} (${mode})`);
    }
  });
}

test("brand anchors keep the Care Cradle, simplified values (ink + saffron)", () => {
  assert.equal(hex(LIGHT, "--primary").toUpperCase(), "#2944A8");
  assert.equal(hex(LIGHT, "--accent-mark").toUpperCase(), "#B8720A");
  assert.equal(hex(LIGHT, "--accent").toUpperCase(), "#8F5806");
  assert.equal(hex(LIGHT, "--bg").toUpperCase(), "#F2F4F8");
  assert.equal(hex(DARK_THEME, "--bg").toUpperCase(), "#0E1424");
  assert.equal(hex(DARK_THEME, "--accent").toUpperCase(), "#F2A93B");
});
