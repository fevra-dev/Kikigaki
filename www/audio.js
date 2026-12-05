// 聞き書き — on-device audio: envelope, encoders (FLAC, WAV, Ogg Opus) and the backup archive.
// Everything here runs locally. No third-party code.
'use strict';
const KA = (() => {

/* ---------- checksums ---------- */
const T8 = new Uint8Array(256), T16 = new Uint16Array(256), TO = new Uint32Array(256), TZ = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let a = i, b = i << 8, c = i << 24, z = i;
  for (let j = 0; j < 8; j++) {
    a = a & 0x80 ? ((a << 1) ^ 0x07) & 0xff : (a << 1) & 0xff;
    b = b & 0x8000 ? ((b << 1) ^ 0x8005) & 0xffff : (b << 1) & 0xffff;
    c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
    z = z & 1 ? (z >>> 1) ^ 0xedb88320 : z >>> 1;
  }
  T8[i] = a; T16[i] = b; TO[i] = c >>> 0; TZ[i] = z >>> 0;
}
const crc8 = (b, s, e) => { let c = 0; for (let i = s; i < e; i++) c = T8[c ^ b[i]]; return c; };
const crc16 = (b, s, e) => { let c = 0; for (let i = s; i < e; i++) c = ((c << 8) & 0xffff) ^ T16[(c >> 8) ^ b[i]]; return c; };
const crcOgg = b => { let c = 0; for (let i = 0; i < b.length; i++) c = ((c << 8) ^ TO[((c >>> 24) ^ b[i]) & 0xff]) >>> 0; return c; };
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = (c >>> 8) ^ TZ[(c ^ b[i]) & 0xff]; return (~c) >>> 0; };

/* ---------- bit writer ---------- */
class Bits {
  constructor(n) { this.b = new Uint8Array(Math.max(1024, n | 0)); this.p = 0; this.acc = 0; this.k = 0; }
  put(v, n) {                                   // unsigned v, any n ≤ 53
    while (n > 24) { n -= 24; this.put(Math.floor(v / 2 ** n) % 0x1000000, 24); v %= 2 ** n; }
    this.acc = (this.acc << n) | v; this.k += n;
    while (this.k >= 8) {
      if (this.p === this.b.length) { const nb = new Uint8Array(this.b.length * 2); nb.set(this.b); this.b = nb; }
      this.k -= 8; this.b[this.p++] = (this.acc >>> this.k) & 0xff;
    }
    this.acc &= (1 << this.k) - 1;
  }
  sig(v, n) { this.put(v < 0 ? v + 2 ** n : v, n); }
  zeros(q) { while (q > 24) { this.put(0, 24); q -= 24; } this.put(0, q); }
  align() { if (this.k) this.put(0, 8 - this.k); }
  bytes() { return this.b.slice(0, this.p); }
}

/* ---------- FLAC (fixed predictors + partitioned Rice) ---------- */
const zz = v => (v >= 0 ? 2 * v : -2 * v - 1);
function riceBits(r, a, b, k) { let c = 0; const d = 2 ** k; for (let i = a; i < b; i++) c += Math.floor(zz(r[i]) / d) + 1 + k; return c; }
function bestK(r, a, b) {
  if (b <= a) return [0, 0];
  let s = 0; for (let i = a; i < b; i++) s += zz(r[i]);
  const m = s / (b - a), g = m > 1 ? Math.min(30, Math.floor(Math.log2(m))) : 0;
  let best = [g, riceBits(r, a, b, g)];
  for (const k of [g - 1, g + 1]) if (k >= 0 && k <= 30) { const c = riceBits(r, a, b, k); if (c < best[1]) best = [k, c]; }
  return best;
}
function residualPlan(r, n, order) {
  let best = null;
  for (let p = 0; p <= 8; p++) {
    if (n % (1 << p) || (n >> p) <= order) break;
    const len = n >> p, ks = []; let bits = 6;
    for (let q = 0; q < (1 << p); q++) { const [k, c] = bestK(r, q ? q * len : order, (q + 1) * len); ks.push(k); bits += 5 + c; }
    if (!best || bits < best.bits) best = { p, ks, bits };
  }
  return best;
}
function frame(o, x, s, n, f, bps) {
  const start = o.p;
  o.put(0x3ffe, 14); o.put(0, 2);
  const code = n === 4096 ? 12 : 7;
  o.put(code, 4); o.put(0, 4); o.put(0, 4); o.put(bps === 16 ? 4 : 6, 3); o.put(0, 1);
  if (f < 0x80) o.put(f, 8);
  else if (f < 0x800) { o.put(0xc0 | (f >> 6), 8); o.put(0x80 | (f & 63), 8); }
  else if (f < 0x10000) { o.put(0xe0 | (f >> 12), 8); o.put(0x80 | ((f >> 6) & 63), 8); o.put(0x80 | (f & 63), 8); }
  else { o.put(0xf0 | (f >> 18), 8); o.put(0x80 | ((f >> 12) & 63), 8); o.put(0x80 | ((f >> 6) & 63), 8); o.put(0x80 | (f & 63), 8); }
  if (code === 7) o.put(n - 1, 16);
  o.put(crc8(o.b, start, o.p), 8);

  const blk = x.subarray(s, s + n);
  if (blk.every(v => v === blk[0])) { o.put(0, 8); o.sig(blk[0], bps); }       // CONSTANT
  else {
    let d = Int32Array.from(blk), best = null;
    for (let order = 0; order <= 4 && order < n; order++) {
      if (order) { const nd = new Int32Array(n); for (let i = order; i < n; i++) nd[i] = d[i] - d[i - 1]; d = nd; }
      const plan = residualPlan(d, n, order);
      if (plan && (!best || plan.bits + order * bps < best.cost)) best = { order, plan, r: d, cost: plan.bits + order * bps };
    }
    if (!best || best.cost >= n * bps) { o.put(2, 8); for (let i = 0; i < n; i++) o.sig(blk[i], bps); }  // VERBATIM
    else {
      const { order, plan, r } = best;
      o.put(0, 1); o.put(8 | order, 6); o.put(0, 1);                            // FIXED
      for (let i = 0; i < order; i++) o.sig(blk[i], bps);
      o.put(1, 2); o.put(plan.p, 4);                                            // RICE2
      const len = n >> plan.p;
      plan.ks.forEach((k, q) => {
        o.put(k, 5);
        const d2 = 2 ** k;
        for (let i = q ? q * len : order; i < (q + 1) * len; i++) {
          const u = zz(r[i]), hi = Math.floor(u / d2);
          o.zeros(hi); o.put(1, 1); if (k) o.put(u - hi * d2, k);
        }
      });
    }
  }
  o.align();
  o.put(crc16(o.b, start, o.p), 16);
}
function flac(pcm, sr, bps = 16) {
  const N = pcm.length, max = 2 ** (bps - 1) - 1, x = new Int32Array(N);
  for (let i = 0; i < N; i++) { const v = Math.round(pcm[i] * max); x[i] = v > max ? max : v < -max - 1 ? -max - 1 : v; }
  const o = new Bits(N * bps / 16 + 4096);
  o.put(0x664c6143, 32);                                     // "fLaC"
  o.put(1, 1); o.put(0, 7); o.put(34, 24);                   // last block, STREAMINFO, 34 bytes
  o.put(4096, 16); o.put(4096, 16); o.put(0, 24); o.put(0, 24);
  o.put(sr, 20); o.put(0, 3); o.put(bps - 1, 5); o.put(N, 36);
  for (let i = 0; i < 16; i++) o.put(0, 8);                  // MD5 left unset (allowed by the spec)
  for (let f = 0, s = 0; s < N; f++, s += 4096) frame(o, x, s, Math.min(4096, N - s), f, bps);
  return new Blob([o.bytes()], { type: 'audio/flac' });
}

/* ---------- WAV ---------- */
function wav(pcm, sr, bps = 24) {
  const B = bps / 8, N = pcm.length, buf = new ArrayBuffer(44 + N * B), v = new DataView(buf), max = 2 ** (bps - 1) - 1;
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + N * B, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * B, true); v.setUint16(32, B, true); v.setUint16(34, bps, true);
  str(36, 'data'); v.setUint32(40, N * B, true);
  for (let i = 0, o = 44; i < N; i++, o += B) {
    let s = Math.round(Math.max(-1, Math.min(1, pcm[i])) * max);
    if (B === 2) v.setInt16(o, s, true);
    else { if (s < 0) s += 0x1000000; v.setUint8(o, s & 255); v.setUint8(o + 1, (s >> 8) & 255); v.setUint8(o + 2, (s >> 16) & 255); }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/* ---------- Ogg Opus (WebCodecs encoder, own Ogg muxer) ---------- */
const OPUS = { codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: 96000 };
const OPUS_TYPE = 'audio/ogg; codecs=opus';
let opusOK;
async function canOpus() {
  if (opusOK !== undefined) return opusOK;
  try { opusOK = typeof AudioEncoder !== 'undefined' && !!new Audio().canPlayType(OPUS_TYPE) && (await AudioEncoder.isConfigSupported(OPUS)).supported; }
  catch { opusOK = false; }
  return opusOK;
}
function oggPage(pkts, gran, flags, serial, seq) {
  const lace = [];
  for (const p of pkts) { let l = p.length; while (l >= 255) { lace.push(255); l -= 255; } lace.push(l); }
  const hl = 27 + lace.length, b = new Uint8Array(hl + pkts.reduce((a, p) => a + p.length, 0)), v = new DataView(b.buffer);
  b.set([79, 103, 103, 83]); b[5] = flags;
  v.setUint32(6, gran % 2 ** 32, true); v.setUint32(10, Math.floor(gran / 2 ** 32), true);
  v.setUint32(14, serial, true); v.setUint32(18, seq, true); b[26] = lace.length; b.set(lace, 27);
  let o = hl; for (const p of pkts) { b.set(p, o); o += p.length; }
  v.setUint32(22, crcOgg(b), true);
  return b;
}
async function opus(pcm, sr) {
  if (sr !== 48000) pcm = await resample(pcm, sr, 48000);
  const pk = []; let desc = null, err = null;
  const enc = new AudioEncoder({
    output: (c, m) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); pk.push({ d, n: Math.round((c.duration || 20000) * 0.048) }); if (m && m.decoderConfig && m.decoderConfig.description) desc = new Uint8Array(m.decoderConfig.description.buffer || m.decoderConfig.description); },
    error: e => { err = e; }
  });
  enc.configure(OPUS);
  const N = pcm.length, padded = new Float32Array(N + 2048); padded.set(pcm);   // silence flushes the encoder's lookahead
  for (let i = 0; i < padded.length; i += 48000) {
    const part = padded.slice(i, Math.min(i + 48000, padded.length));
    enc.encode(new AudioData({ format: 'f32', sampleRate: 48000, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round(i / 0.048), data: part }));
  }
  await enc.flush(); enc.close();
  if (err) throw err;
  const pre = desc && desc.length >= 12 && String.fromCharCode(...desc.slice(0, 8)) === 'OpusHead' ? desc[10] | (desc[11] << 8) : 312;
  const head = new Uint8Array(19), hv = new DataView(head.buffer);
  head.set([79, 112, 117, 115, 72, 101, 97, 100, 1, 1]); hv.setUint16(10, pre, true); hv.setUint32(12, 48000, true);
  const vendor = new TextEncoder().encode('kikigaki'), tags = new Uint8Array(8 + 4 + vendor.length + 4);
  tags.set(new TextEncoder().encode('OpusTags')); new DataView(tags.buffer).setUint32(8, vendor.length, true); tags.set(vendor, 12);
  const serial = (Math.random() * 2 ** 32) >>> 0, out = [oggPage([head], 0, 2, serial, 0), oggPage([tags], 0, 0, serial, 1)];
  const end = pre + N;
  let seq = 2, done = 0, page = [], segs = 0;
  pk.forEach((p, i) => {
    const s = Math.floor(p.d.length / 255) + 1;
    if (segs + s > 255 || page.length >= 50) { out.push(oggPage(page, Math.min(end, done), 0, serial, seq++)); page = []; segs = 0; }
    page.push(p.d); segs += s; done += p.n;
    if (i === pk.length - 1) out.push(oggPage(page, end, 4, serial, seq++));
  });
  return new Blob(out, { type: OPUS_TYPE });
}

/* ---------- decode / resample ---------- */
const AC = window.AudioContext || window.webkitAudioContext;
function mono(b) {
  const out = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / b.numberOfChannels; }
  return out;
}
async function decode(blob) {
  let ctx; try { ctx = new AC({ sampleRate: 48000 }); } catch { ctx = new AC(); }
  try { const b = await ctx.decodeAudioData(await blob.arrayBuffer()); return { pcm: mono(b), sr: b.sampleRate }; }
  finally { ctx.close(); }
}
async function resample(pcm, from, to) {
  const off = new OfflineAudioContext(1, Math.ceil(pcm.length * to / from), to), b = off.createBuffer(1, pcm.length, from);
  b.copyToChannel(pcm, 0);
  const s = off.createBufferSource(); s.buffer = b; s.connect(off.destination); s.start();
  return (await off.startRendering()).getChannelData(0);
}

/* ---------- loudness envelope: dBFS, 10 per second ---------- */
function envelope(pcm, sr) {
  const per = Math.round(sr / 10), n = Math.max(2, Math.floor(pcm.length / per)), e = [];
  for (let b = 0; b < n; b++) {
    let s = 0; const a = b * per, z = Math.min(pcm.length, a + per);
    for (let i = a; i < z; i++) s += pcm[i] * pcm[i];
    e.push(Math.max(-90, Math.round(10 * Math.log10(s / Math.max(1, z - a) + 1e-12))));
  }
  return e;
}

/* ---------- encode by name ---------- */
const FORMATS = {
  opus: { ext: 'opus', enc: (p, sr) => opus(p, sr) },
  flac: { ext: 'flac', enc: (p, sr) => flac(p, sr, 24) },
  wav:  { ext: 'wav',  enc: (p, sr) => wav(p, sr, 24) },
};
const EXT = { 'audio/flac': 'flac', 'audio/wav': 'wav', 'audio/wave': 'wav', 'audio/x-wav': 'wav', [OPUS_TYPE]: 'opus', 'audio/ogg': 'opus', 'audio/mpeg': 'mp3' };
const TYPE = { flac: 'audio/flac', wav: 'audio/wav', opus: OPUS_TYPE, mp3: 'audio/mpeg' };

/* ---------- archive: plain ZIP (stored, no compression; audio is already compressed) ---------- */
function zip(files) {
  // Each entry is dated when its sound was recorded (f.when: a Date holding the wall-clock time where it was recorded,
  // the same time its name carries). Nothing records when the archive was made; an entry without f.when gets the
  // ZIP epoch, 1980-01-01. No extra fields, no comment, relative paths only.
  const enc = new TextEncoder(), parts = [], cen = [];
  const dos = d => d && d.getFullYear() >= 1980 && d.getFullYear() <= 2107
    ? [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]
    : [0, (1 << 5) | 1];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length, [time, date] = dos(f.when);
    const L = new DataView(new ArrayBuffer(30));
    L.setUint32(0, 0x04034b50, true); L.setUint16(4, 20, true); L.setUint16(6, 0x800, true);
    L.setUint16(10, time, true); L.setUint16(12, date, true); L.setUint32(14, crc, true);
    L.setUint32(18, n, true); L.setUint32(22, n, true); L.setUint16(26, name.length, true);
    parts.push(new Uint8Array(L.buffer), name, f.data);
    const C = new DataView(new ArrayBuffer(46));
    C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true); C.setUint16(6, 20, true); C.setUint16(8, 0x800, true);
    C.setUint16(12, time, true); C.setUint16(14, date, true); C.setUint32(16, crc, true);
    C.setUint32(20, n, true); C.setUint32(24, n, true); C.setUint16(28, name.length, true); C.setUint32(42, off, true);
    cen.push(new Uint8Array(C.buffer), name);
    off += 30 + name.length + n;
  }
  const size = cen.reduce((a, b) => a + b.length, 0), E = new DataView(new ArrayBuffer(22));
  E.setUint32(0, 0x06054b50, true); E.setUint16(8, files.length, true); E.setUint16(10, files.length, true);
  E.setUint32(12, size, true); E.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(E.buffer)], { type: 'application/zip' });
}
function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf), dec = new TextDecoder(), out = {};
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = v.getUint32(e + 16, true);
  for (let i = 0, n = v.getUint16(e + 10, true); i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip');
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    if (method !== 0) throw new Error('compressed entry: ' + name);
    const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
    out[name] = b.slice(start, start + size);
    p += 46 + nl + el + cl;
  }
  return out;
}

return { flac, wav, opus, canOpus, decode, envelope, FORMATS, EXT, TYPE, OPUS_TYPE, zip, unzip };
})();
