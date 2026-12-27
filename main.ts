// Last-Line Deduper: keep each distinct line's last occurrence, in order.
//
// The file is scanned backwards byte by byte. Lines of up to 8 bytes pack
// exactly into two 32-bit words (the input holds no NUL bytes, so zero
// padding cannot make a short line alias a longer one); longer lines are
// keyed by their first and last words plus sampled middle bytes and are
// verified byte for byte whenever the table reports a hit, so sampling can
// only cost extra probes, never correctness. Kept lines are compacted
// backwards in place, making the answer a suffix of the input buffer. For
// long lines the table stores the compacted position, which later copies
// never overwrite, so verification always reads intact bytes.
const { readdirSync, readFileSync, writeFileSync } = require("node:fs");

const env = process.env;
const inDir = env.MAKEFUN_INPUT_DIR || "/input";
const outDir = env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + "/" + name);
const n = buf.length;
const u8 = new Uint8Array(buf.buffer, buf.byteOffset, n);

// Open-addressing table in three parallel arrays: the two key words and
// the compacted start plus one. A zero first word
// marks an empty slot (a line's first byte is never zero).
let cap = 1024;
while (cap < n / 12) cap <<= 1;
let mask = cap - 1;
let shift = 32 - Math.log2(cap);
let limit = cap * 0.72;
let distinct = 0;
let keys1 = new Uint32Array(cap);
let keys2 = new Uint32Array(cap);
let starts = new Uint32Array(cap);

let w = n; // answer occupies buf[w..n)
let e = n - 1; // index of the LF ending the current line
for (;;) {
  let s = e;
  while (s > 0 && u8[s - 1] !== 10) s--;
  const len = e - s;
  let k1;
  let k2 = 0;
  if (len <= 8) {
    k1 = u8[s];
    if (len > 1) k1 |= u8[s + 1] << 8;
    if (len > 2) k1 |= u8[s + 2] << 16;
    if (len > 3) k1 |= u8[s + 3] << 24;
    if (len > 4) k2 = u8[s + 4];
    if (len > 5) k2 |= u8[s + 5] << 8;
    if (len > 6) k2 |= u8[s + 6] << 16;
    if (len > 7) k2 |= u8[s + 7] << 24;
  } else {
    k1 = u8[s] | (u8[s + 1] << 8) | (u8[s + 2] << 16) | (u8[s + 3] << 24);
    let h = u8[e - 4] | (u8[e - 3] << 8) | (u8[e - 2] << 16) | (u8[e - 1] << 24);
    const step = (len >> 4) | 1;
    for (let i = s + 4; i < e - 4; i += step)
      h = Math.imul(h ^ u8[i], 0x01000193);
    k2 = h ^ len;
  }
  k1 >>>= 0;
  k2 >>>= 0;
  let idx = Math.imul(k1 ^ Math.imul(k2, 0x9e3779b1), 2654435761) >>> shift;
  let kept = false;
  for (;;) {
    const a = keys1[idx];
    if (a === 0) {
      keys1[idx] = k1;
      keys2[idx] = k2;
      starts[idx] = w - len;
      distinct++;
      kept = true;
      break;
    }
    if (a === k1 && keys2[idx] === k2) {
      if (len <= 8) break; // exact packing: this line is a duplicate
      const ss = starts[idx] - 1;
      if (u8[ss + len] === 10) {
        let same = true;
        for (let i = 0; i < len; i++) {
          if (u8[ss + i] !== u8[s + i]) {
            same = false;
            break;
          }
        }
        if (same) break; // duplicate
      }
    }
    idx = (idx + 1) & mask;
  }
  if (kept) {
    if (distinct > limit) {
      const old1 = keys1;
      const old2 = keys2;
      const oldS = starts;
      cap <<= 1;
      mask = cap - 1;
      shift -= 1;
      limit = cap * 0.72;
      keys1 = new Uint32Array(cap);
      keys2 = new Uint32Array(cap);
      starts = new Uint32Array(cap);
      for (let i = 0; i < old1.length; i++) {
        const a = old1[i];
        if (a === 0) continue;
        const b = old2[i];
        let j = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 2654435761) >>> shift;
        while (keys1[j] !== 0) j = (j + 1) & mask;
        keys1[j] = a;
        keys2[j] = b;
        starts[j] = oldS[i];
      }
    }
    if (w !== e + 1) {
      // Copy the line and its LF backwards; the destination starts at or
      // after the source, so copying from the end is overlap-safe.
      if (len >= 64) {
        buf.copyWithin(w - len - 1, s, e + 1);
      } else {
        let d = w - 1;
        let i = e;
        for (; i >= s + 3; i -= 4) {
          u8[d] = u8[i];
          u8[d - 1] = u8[i - 1];
          u8[d - 2] = u8[i - 2];
          u8[d - 3] = u8[i - 3];
          d -= 4;
        }
        for (; i >= s; i--) u8[d--] = u8[i];
      }
    }
    w -= len + 1;
  }
  if (s === 0) break;
  e = s - 1;
}

writeFileSync(outDir + "/" + name.slice(0, -3) + ".out", buf.subarray(w));
process.exit(0);
