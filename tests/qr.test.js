// QR encoder (assets/qr.js): structure, format/version bits, Reed-Solomon blocks and a full read-back.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window = globalThis;
await import("../assets/qr.js");
const Q = globalThis.TamargiQR;

/* independent GF(256) for the checks */
const EXP = [], LOG = [];
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
/* a valid RS codeword has every syndrome S_i = c(alpha^i), i < ecLen, equal to 0 */
function syndromesZero(cw, ecLen) {
  for (let i = 0; i < ecLen; i++) {
    let s = 0;
    for (const c of cw) s = mul(s, EXP[i]) ^ c;
    if (s) return false;
  }
  return true;
}
const hamming = (a, b) => { let x = a ^ b, n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };

function readFormat(q) {
  const m = q.modules, n = q.size;
  let a = 0, b = 0;
  const bitA = (i) => (i <= 5 ? m[i][8] : i === 6 ? m[7][8] : i === 7 ? m[8][8] : i === 8 ? m[8][7] : m[8][14 - i]);
  const bitB = (i) => (i < 8 ? m[8][n - 1 - i] : m[n - 15 + i][8]);
  for (let i = 14; i >= 0; i--) { a = (a << 1) | (bitA(i) ? 1 : 0); b = (b << 1) | (bitB(i) ? 1 : 0); }
  return [a, b];
}

/* read the codewords back in zig-zag order, unmasking data modules */
const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => (((x + y) % 2) + (x * y) % 3) % 2 === 0];
function readCodewords(q) {
  const n = q.size, bits = [];
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (q.functionModules[y][x]) continue;
      bits.push((q.modules[y][x] !== MASKS[q.mask](x, y)) ? 1 : 0);
    }
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((w, b) => (w << 1) | b, 0));
  return out;
}
function deinterleave(cw, v, ecc) {
  const spec = Q.BLOCKS[ecc][v], ec = spec[0], sizes = [];
  for (let g = 1; g < spec.length; g++) for (let c = 0; c < spec[g][0]; c++) sizes.push(spec[g][1]);
  const blocks = sizes.map(() => ({ d: [], e: [] })), maxD = Math.max(...sizes);
  let p = 0;
  for (let i = 0; i < maxD; i++) blocks.forEach((b, k) => { if (i < sizes[k]) b.d.push(cw[p++]); });
  for (let i = 0; i < ec; i++) blocks.forEach((b) => b.e.push(cw[p++]));
  return { blocks, ec };
}
function decodeBytes(data, v) {
  const bits = []; data.forEach((w) => { for (let i = 7; i >= 0; i--) bits.push((w >>> i) & 1); });
  const take = (n) => { let x = 0; for (let i = 0; i < n; i++) x = (x << 1) | bits.shift(); return x; };
  assert.equal(take(4), 4, "byte mode");
  const len = take(v < 10 ? 8 : 16), out = [];
  for (let i = 0; i < len; i++) out.push(take(8));
  return Buffer.from(out).toString("utf8");
}

const SAMPLES = [
  ["https://tamargi.vercel.app/screens/prescription-print.html?appt=n-a33&v=RX7Q2K", "M"],
  ["RC-NMC-TOR-2026-003127", "L"],
  ["إيصال ٢٧ — مجمع النيل الطبي", "M"],
  ["x".repeat(200), "M"],
  ["https://tamargi.vercel.app/screens/receipt-print.html?inv=inv-n-a9&v=8F3K2L", "L"]
];

test("size, finder patterns and timing patterns", () => {
  for (const [text, ecc] of SAMPLES) {
    const q = Q.matrix(text, { ecc });
    assert.ok(q.version >= 1 && q.version <= 10);
    assert.equal(q.size, 17 + 4 * q.version);
    const m = q.modules, n = q.size;
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) {
        const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        assert.equal(m[oy + dy][ox + dx], d !== 2, `finder ${ox},${oy} at ${dx},${dy}`);
      }
    }
    for (let i = 8; i < n - 8; i++) { assert.equal(m[6][i], i % 2 === 0, "row timing " + i); assert.equal(m[i][6], i % 2 === 0, "column timing " + i); }
    assert.equal(m[n - 8][8], true, "dark module");
  }
});

test("format information: valid BCH, both copies, matches ecc and mask", () => {
  for (const [text, ecc] of SAMPLES) {
    const q = Q.matrix(text, { ecc });
    const [a, b] = readFormat(q);
    assert.equal(a, b, "both copies agree");
    const raw = a ^ 0x5412, data = raw >>> 10;
    assert.equal(Q.bchFormat(ecc, q.mask), a);
    assert.equal(data & 7, q.mask); assert.equal(data >>> 3, ecc === "L" ? 1 : 0);
    let r = raw; for (let i = 14; i >= 10; i--) if ((r >>> i) & 1) r ^= 0x537 << (i - 10);
    assert.equal(r, 0, "BCH(15,5) remainder is zero");
    /* format codes are at least distance 7 apart, so a read with a few bad modules is still recoverable */
    for (const e of ["L", "M"]) for (let k = 0; k < 8; k++) if (e !== ecc || k !== q.mask) assert.ok(hamming(a, Q.bchFormat(e, k)) >= 7, "format distance");
  }
});

test("version information (v7+) is a valid BCH(18,6) code", () => {
  const q = Q.matrix("v".repeat(150), { ecc: "M" });
  assert.ok(q.version >= 7);
  const bits = Q.bchVersion(q.version);
  assert.equal(bits >>> 12, q.version);
  let r = bits; for (let i = 17; i >= 12; i--) if ((r >>> i) & 1) r ^= 0x1f25 << (i - 12);
  assert.equal(r, 0);
  const n = q.size;
  for (let i = 0; i < 18; i++) {
    const bit = ((bits >>> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3);
    assert.equal(q.modules[b][a], bit); assert.equal(q.modules[a][b], bit);
  }
});

test("every block is a valid Reed-Solomon codeword and the text reads back", () => {
  for (const [text, ecc] of SAMPLES) {
    const q = Q.matrix(text, { ecc });
    const cw = readCodewords(q);
    const { blocks, ec } = deinterleave(cw, q.version, ecc);
    for (const b of blocks) assert.ok(syndromesZero(b.d.concat(b.e), ec), "RS block");
    assert.equal(decodeBytes(blocks.flatMap((b) => b.d), q.version), text);
  }
});

test("too long text is refused; every mask gives a valid symbol", () => {
  assert.throws(() => Q.matrix("z".repeat(400), { ecc: "M" }), RangeError);
  for (let k = 0; k < 8; k++) {
    const q = Q.matrix("HELLO TAMARGI", { ecc: "M", mask: k });
    assert.equal(q.mask, k);
    const { blocks, ec } = deinterleave(readCodewords(q), q.version, "M");
    assert.ok(blocks.every((b) => syndromesZero(b.d.concat(b.e), ec)));
    assert.equal(decodeBytes(blocks.flatMap((b) => b.d), q.version), "HELLO TAMARGI");
  }
});
