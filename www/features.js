// 聞き書き — what is measured from each take, per 100 ms block (see FORMAT.md §4).
// Raw physical measurements only: the drawing decides what they mean, so any future brush can reuse them.
//   lk  loudness, K-weighted (ITU-R BS.1770), LKFS, integer dB            → brush pressure
//   sf  spectral flatness, 10·log10(SFM / 0.56), dB, −60 (pure tone) … 0 (white noise)   → roughness, dry brush
//   at  attack: largest rise of 10 ms K-weighted energy over the previous 30 ms, dB, 0 … 40   → sharp entries, notches
//   bc  brightness: log2(spectral centroid / 50 Hz), octaves, 0 … 8 (centroid band-limited to 12 kHz)  → ink dilution
// 48 kHz input. Runs once after a take; a 30 s take is ~300 small FFTs.
'use strict';
const KF = (() => {
const FS = 48000, HOP = 4800, SUB = 480, N = 2048;
// BS.1770 K-weighting at 48 kHz: stage 1 high shelf, stage 2 RLB high-pass
const S1 = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] };
const S2 = { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] };
function biquad(x, c) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = c.b[0] * x[i] + c.b[1] * x1 + c.b[2] * x2 - c.a[0] * y1 - c.a[1] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
// radix-2 FFT, Hann window
const rev = new Uint32Array(N); for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let b = N >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
const COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2);
for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = -Math.sin(2 * Math.PI * i / N); }
const WIN = new Float64Array(N); for (let i = 0; i < N; i++) WIN[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1));
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let s = 2; s <= N; s <<= 1) { const h = s >> 1, st = N / s;
    for (let i = 0; i < N; i += s) for (let k = 0; k < h; k++) { const c = COS[k * st], sn = SIN[k * st], a = i + k, b = a + h;
      const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
}
const TOP = Math.floor(12000 * N / FS);   // centroid and flatness band: up to 12 kHz

function analyse(pcm, sr) {
  if (sr !== FS || pcm.length < HOP) return null;
  const k = biquad(biquad(pcm, S1), S2), nb = Math.floor(pcm.length / HOP);
  const lk = [], sf = [], at = [], bc = [], subs = [];
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let b = 0; b < nb; b++) {
    const o = b * HOP;
    let sk = 0;
    for (let j = 0; j < 10; j++) {                       // 10 ms sub-frame energies, K-weighted
      let e = 0; for (let i = o + j * SUB, z = i + SUB; i < z; i++) e += k[i] * k[i];
      sk += e; subs.push(-0.691 + 10 * Math.log10(e / SUB + 1e-12));
    }
    lk.push(Math.max(-90, Math.round(-0.691 + 10 * Math.log10(sk / HOP + 1e-12))));
    let rise = 0;                                         // attack: rise over the preceding 30 ms
    for (let j = b * 10; j < b * 10 + 10; j++) { if (j < 1) continue; let lo = Infinity; for (let q = Math.max(0, j - 3); q < j; q++) lo = Math.min(lo, subs[q]); rise = Math.max(rise, subs[j] - lo); }
    at.push(Math.round(Math.min(40, Math.max(0, rise))));
    const c = o + HOP / 2 - N / 2;                         // one 2048-point frame centred in the block
    for (let i = 0; i < N; i++) { re[i] = (pcm[c + i] || 0) * WIN[i]; im[i] = 0; }
    fft(re, im);
    let num = 0, den = 0, lg = 0, ar = 0;
    for (let i = 1; i <= TOP; i++) { const p = re[i] * re[i] + im[i] * im[i] + 1e-20; num += i * FS / N * p; den += p; lg += Math.log(p); ar += p; }
    const flat = Math.exp(lg / TOP) / (ar / TOP);
    sf.push(Math.round(Math.max(-60, Math.min(0, 10 * Math.log10(flat / .56 + 1e-12)))));
    const cen = num / den;
    bc.push(Math.round(Math.max(0, Math.min(8, Math.log2(Math.max(cen, 50) / 50))) * 10) / 10);
  }
  return { lk, sf, at, bc };
}

// Takes recorded before these existed: a best guess from the loudness alone, so every take can use every brush.
function guess(t) {
  const db = t.db || [];
  return { lk: db.slice(), sf: db.map(() => -20), at: db.map((v, i) => i ? Math.max(0, Math.min(40, Math.round(v - db[i - 1]))) : 0), bc: db.map(() => 5) };
}
return { analyse, guess };
})();
