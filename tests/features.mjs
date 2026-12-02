// Checks the per-100 ms measurements against values known from the standards and from signal theory.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = {}; vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../www/features.js', import.meta.url), 'utf8') + ';this.KF=KF;', ctx);
const { KF } = ctx, FS = 48000;
const gen = (secs, f) => Float32Array.from({ length: FS * secs }, (_, i) => f(i));
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

// BS.1770: a full-scale 997 Hz sine reads −3.01 LKFS; at −20 dBFS peak, ≈ −23.0
const sine = gen(3, i => .1 * Math.sin(2 * Math.PI * 997 * i / FS)), a = KF.analyse(sine, FS);
const lk = mean(a.lk.slice(2));
ok(Math.abs(lk - (-23.0)) <= 1, `997 Hz sine at −20 dBFS: ${lk.toFixed(1)} LKFS (expect ≈ −23.0)`);
ok(Math.abs(mean(a.bc) - Math.log2(997 / 50)) < .15, `997 Hz sine brightness: ${mean(a.bc).toFixed(2)} oct (expect ${Math.log2(997 / 50).toFixed(2)})`);
ok(mean(a.sf) <= -40, `pure tone flatness: ${mean(a.sf).toFixed(1)} dB (expect strongly negative)`);
ok(Math.max(...a.at.slice(2)) <= 2, `steady tone attack: max ${Math.max(...a.at.slice(2))} dB (expect ≈ 0)`);

// white noise: flat spectrum (≈0 dB after the 0.56 periodogram correction), bright, no attacks
const white = gen(3, () => .2 * (rnd() * 2 - 1)), w = KF.analyse(white, FS);
ok(Math.abs(mean(w.sf)) <= 2, `white noise flatness: ${mean(w.sf).toFixed(1)} dB (expect ≈ 0)`);
ok(mean(w.bc) > 6.5, `white noise brightness: ${mean(w.bc).toFixed(2)} oct (expect high, band-limited to 12 kHz)`);
ok(Math.max(...w.at.slice(1)) < 6, `white noise attack: max ${Math.max(...w.at.slice(1))} dB (steady noise must not read as attacks)`);

// K-weighting: 3 kHz reads heavier than 440 Hz at the same level; low rumble reads lighter
const at440 = mean(KF.analyse(gen(2, i => .1 * Math.sin(2 * Math.PI * 440 * i / FS)), FS).lk.slice(2));
const at3k = mean(KF.analyse(gen(2, i => .1 * Math.sin(2 * Math.PI * 3000 * i / FS)), FS).lk.slice(2));
const at40 = mean(KF.analyse(gen(2, i => .1 * Math.sin(2 * Math.PI * 40 * i / FS)), FS).lk.slice(2));
ok(at3k - at440 > 2.5 && at3k - at440 < 5, `3 kHz vs 440 Hz: +${(at3k - at440).toFixed(1)} LU (expect ≈ +3.5 to +4)`);
ok(at40 < at440 - 3, `40 Hz rumble vs 440 Hz: ${(at40 - at440).toFixed(1)} LU (expect lower: the RLB high-pass rolls off around 38 Hz)`);

// a clap after silence: a strong attack exactly where it happens
const clap = gen(2, i => i >= 48000 && i < 48000 + 2400 ? .8 * (rnd() * 2 - 1) * Math.exp(-(i - 48000) / 400) : .0005 * (rnd() * 2 - 1));
const c = KF.analyse(clap, FS), peak = c.at.indexOf(Math.max(...c.at));
ok(peak === 10 && c.at[10] >= 30, `clap at 1.0 s: attack ${c.at[10]} dB in block ${peak} (expect ≥ 30 dB in block 10)`);

// size: four numbers per 100 ms
ok(a.lk.length === 30 && a.sf.length === 30 && a.at.length === 30 && a.bc.length === 30, 'one value of each per 100 ms');
const big = gen(30, () => .1 * (rnd() * 2 - 1)), t0 = performance.now(); KF.analyse(big, FS);
console.log(`(30 s take analysed in ${(performance.now() - t0).toFixed(0)} ms on this machine)`);
process.exit(fails ? 1 : 0);
