/* =====================================================================
   Tamargi prototype — qr.js  (window.TamargiQR)
   A small, real QR Code encoder (ISO/IEC 18004): byte mode (UTF-8), versions 1-10,
   error correction L or M, Reed-Solomon over GF(256), all 8 masks scored with the
   standard penalty rules, format and version information with their BCH codes.
   Pure core (`matrix`) for tests; `svg` draws it with the current text colour.
     TamargiQR.matrix("https://…", { ecc: "M" }) -> { version, ecc, mask, size, modules: [[bool]] }
     TamargiQR.svg("https://…", { ecc: "M", size: 120, label: "…" }) -> <svg> element
   No DOM is needed for `matrix`; `svg` needs document.
   ===================================================================== */
(function (root) {
  "use strict";

  /* data codewords per block group and EC codewords per block, [ecPerBlock, [count, dataPerBlock], ...] */
  var BLOCKS = {
    L: [null, [7, [1, 19]], [10, [1, 34]], [15, [1, 55]], [20, [1, 80]], [26, [1, 108]], [18, [2, 68]], [20, [2, 78]], [24, [2, 97]], [30, [2, 116]], [18, [2, 68], [2, 69]]],
    M: [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]]
  };
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  var ECC_BITS = { L: 1, M: 0 };
  var MAX_VERSION = 10;

  /* ---------- GF(256), primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D) ---------- */
  var EXP = new Array(512), LOG = new Array(256);
  (function () { var x = 1; for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; } for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255]; })();
  function mul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function rsGenerator(n) {
    var g = [1];
    for (var i = 0; i < n; i++) {
      var next = new Array(g.length + 1).fill(0);
      for (var j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); }
      g = next;
    }
    return g;   /* highest degree first, g[0] = 1 */
  }
  function rsRemainder(data, n) {
    var g = rsGenerator(n), r = data.concat(new Array(n).fill(0));
    for (var i = 0; i < data.length; i++) {
      var c = r[i]; if (!c) continue;
      for (var j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c);
    }
    return r.slice(data.length);
  }

  /* ---------- UTF-8 bytes ---------- */
  function utf8(text) {
    var out = [], s = String(text);
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { var d = s.charCodeAt(i + 1); if (d >= 0xDC00 && d <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; } }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | c >> 6, 0x80 | c & 63);
      else if (c < 0x10000) out.push(0xE0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
      else out.push(0xF0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    return out;
  }

  function dataCapacity(v, ecc) { var b = BLOCKS[ecc][v], n = 0; for (var i = 1; i < b.length; i++) n += b[i][0] * b[i][1]; return n; }
  function countBits(v) { return v < 10 ? 8 : 16; }

  /* ---------- data codewords: mode, count, bytes, terminator, padding ---------- */
  function encodeData(bytes, v, ecc) {
    var bits = [], cap = dataCapacity(v, ecc) * 8;
    function put(val, n) { for (var i = n - 1; i >= 0; i--) bits.push(val >>> i & 1); }
    put(4, 4); put(bytes.length, countBits(v)); bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    var words = [];
    for (var i = 0; i < bits.length; i += 8) { var w = 0; for (var k = 0; k < 8; k++) w = w << 1 | bits[i + k]; words.push(w); }
    for (var p = 0; words.length < cap / 8; p++) words.push(p % 2 ? 0x11 : 0xEC);
    return words;
  }
  /* split into blocks, add EC to each, interleave */
  function addEc(words, v, ecc) {
    var spec = BLOCKS[ecc][v], ecn = spec[0], blocks = [], pos = 0;
    for (var g = 1; g < spec.length; g++) for (var c = 0; c < spec[g][0]; c++) { var d = words.slice(pos, pos + spec[g][1]); pos += spec[g][1]; blocks.push({ d: d, e: rsRemainder(d, ecn) }); }
    var out = [], maxD = 0; blocks.forEach(function (b) { maxD = Math.max(maxD, b.d.length); });
    for (var i = 0; i < maxD; i++) blocks.forEach(function (b) { if (i < b.d.length) out.push(b.d[i]); });
    for (var j = 0; j < ecn; j++) blocks.forEach(function (b) { out.push(b.e[j]); });
    return out;
  }

  /* ---------- BCH codes ---------- */
  function bchFormat(ecc, mask) {
    var data = ECC_BITS[ecc] << 3 | mask, r = data << 10;
    for (var i = 14; i >= 10; i--) if (r >>> i & 1) r ^= 0x537 << (i - 10);
    return (data << 10 | r) ^ 0x5412;
  }
  function bchVersion(v) {
    var r = v << 12;
    for (var i = 17; i >= 12; i--) if (r >>> i & 1) r ^= 0x1F25 << (i - 12);
    return v << 12 | r;
  }

  /* ---------- module grid with function patterns ---------- */
  function grid(v) {
    var n = 17 + 4 * v, m = [], fn = [];
    for (var y = 0; y < n; y++) { m.push(new Array(n).fill(false)); fn.push(new Array(n).fill(false)); }
    function set(x, y, dark) { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y][x] = !!dark; fn[y][x] = true; }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    for (var i = 0; i < n; i++) { if (!fn[6][i]) set(i, 6, i % 2 === 0); if (!fn[i][6]) set(6, i, i % 2 === 0); }
    var al = ALIGN[v];
    al.forEach(function (ay) { al.forEach(function (ax) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }); });
    /* reserve format areas (filled later) and the dark module */
    for (var k = 0; k < 9; k++) { if (!fn[8][k]) set(k, 8, false); if (!fn[k][8]) set(8, k, false); }
    for (var q = 0; q < 8; q++) { set(n - 1 - q, 8, false); set(8, n - 1 - q, false); }
    set(8, n - 8, true);
    if (v >= 7) { var vb = bchVersion(v); for (var b = 0; b < 18; b++) { var bit = vb >>> b & 1, a = n - 11 + b % 3, c = Math.floor(b / 3); set(a, c, bit); set(c, a, bit); } }
    return { n: n, m: m, fn: fn };
  }
  function drawFormat(g, ecc, mask) {
    var f = bchFormat(ecc, mask), n = g.n;
    function bit(i) { return (f >>> i & 1) === 1; }
    for (var i = 0; i <= 5; i++) g.m[i][8] = bit(i);
    g.m[7][8] = bit(6); g.m[8][8] = bit(7); g.m[8][7] = bit(8);
    for (var j = 9; j < 15; j++) g.m[8][14 - j] = bit(j);
    for (var k = 0; k < 8; k++) g.m[8][n - 1 - k] = bit(k);
    for (var q = 8; q < 15; q++) g.m[n - 15 + q][8] = bit(q);
    g.m[n - 8][8] = true;
  }
  /* zig-zag placement of the codeword bits, right to left in column pairs */
  function placeData(g, codewords) {
    var n = g.n, bits = [], idx = 0;
    codewords.forEach(function (w) { for (var i = 7; i >= 0; i--) bits.push(w >>> i & 1); });
    for (var right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) for (var j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
        if (g.fn[y][x]) continue;
        g.m[y][x] = idx < bits.length ? bits[idx] === 1 : false; idx++;
      }
    }
  }
  var MASKS = [
    function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; }, function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
  ];
  function applyMask(g, k) { for (var y = 0; y < g.n; y++) for (var x = 0; x < g.n; x++) if (!g.fn[y][x] && MASKS[k](x, y)) g.m[y][x] = !g.m[y][x]; }
  /* ISO 18004 penalty rules N1-N4 */
  function penalty(m) {
    var n = m.length, score = 0, x, y, run, dark = 0;
    function lineScore(get) {
      var s = 0;
      for (var a = 0; a < n; a++) {
        run = 1;
        for (var b = 1; b <= n; b++) {
          if (b < n && get(a, b) === get(a, b - 1)) run++;
          else { if (run >= 5) s += 3 + run - 5; run = 1; }
        }
        for (var c = 0; c + 10 < n; c++) {
          var p = [true, false, true, true, true, false, true];
          var ok1 = true, ok2 = true;
          for (var k = 0; k < 7; k++) { if (get(a, c + k) !== p[k]) ok1 = false; if (get(a, c + 4 + k) !== p[k]) ok2 = false; }
          if (ok1 && !get(a, c + 7) && !get(a, c + 8) && !get(a, c + 9) && !get(a, c + 10)) s += 40;
          if (ok2 && !get(a, c) && !get(a, c + 1) && !get(a, c + 2) && !get(a, c + 3)) s += 40;
        }
      }
      return s;
    }
    score += lineScore(function (r, c) { return m[r][c]; });
    score += lineScore(function (c, r) { return m[r][c]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) { var v0 = m[y][x]; if (v0 === m[y][x + 1] && v0 === m[y + 1][x] && v0 === m[y + 1][x + 1]) score += 3; }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (m[y][x]) dark++;
    score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    return score;
  }

  function matrix(text, opts) {
    opts = opts || {};
    var ecc = opts.ecc === "L" ? "L" : "M", bytes = utf8(text), v = 0;
    for (var t = 1; t <= MAX_VERSION; t++) if (4 + countBits(t) + bytes.length * 8 <= dataCapacity(t, ecc) * 8) { v = t; break; }
    if (!v) throw new RangeError("TamargiQR: text too long for version 10 (" + bytes.length + " bytes)");
    if (opts.minVersion && opts.minVersion > v && opts.minVersion <= MAX_VERSION) v = opts.minVersion;
    var codewords = addEc(encodeData(bytes, v, ecc), v, ecc);
    var best = null;
    var masks = opts.mask != null ? [opts.mask] : [0, 1, 2, 3, 4, 5, 6, 7];
    masks.forEach(function (k) {
      var g = grid(v); placeData(g, codewords); applyMask(g, k); drawFormat(g, ecc, k);
      var s = penalty(g.m);
      if (!best || s < best.score) best = { score: s, g: g, mask: k };
    });
    return { version: v, ecc: ecc, mask: best.mask, size: best.g.n, modules: best.g.m, functionModules: best.g.fn, codewords: codewords };
  }

  /* <svg> with a 4-module quiet zone; dark modules use currentColor on a light square (prints on white paper) */
  function svg(text, opts) {
    opts = opts || {};
    var q = matrix(text, opts), quiet = 4, n = q.size + quiet * 2, NS = "http://www.w3.org/2000/svg";
    var el = document.createElementNS(NS, "svg");
    el.setAttribute("viewBox", "0 0 " + n + " " + n);
    el.setAttribute("width", String(opts.size || 120)); el.setAttribute("height", String(opts.size || 120));
    el.setAttribute("shape-rendering", "crispEdges");
    el.setAttribute("class", "t-qr-svg");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", opts.label || "QR");
    var bg = document.createElementNS(NS, "rect");
    bg.setAttribute("width", String(n)); bg.setAttribute("height", String(n)); bg.setAttribute("class", "t-qr-bg");
    el.appendChild(bg);
    var d = [];
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.modules[y][x]) d.push("M" + (x + quiet) + " " + (y + quiet) + "h1v1h-1z");
    var path = document.createElementNS(NS, "path");
    path.setAttribute("d", d.join("")); path.setAttribute("class", "t-qr-fg");
    el.appendChild(path);
    return el;
  }

  var API = { matrix: matrix, svg: svg, utf8: utf8, bchFormat: bchFormat, bchVersion: bchVersion, rsRemainder: rsRemainder, BLOCKS: BLOCKS, MAX_VERSION: MAX_VERSION };
  root.TamargiQR = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
