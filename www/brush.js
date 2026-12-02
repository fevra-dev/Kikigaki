// 聞き書き — the ink brush, built from the calligraphy research (reports/Calligraphy brush stroke rendering.md).
//
// Loudness is not the stroke's shape. It is the pressure on a brush that always writes the same stroke:
// an entry (起筆), a steady shaft (送筆) and a deliberate ending (収筆). The brush is dipped once and only
// ever runs drier; dry brush appears where the brush is dry *and* moving fast, as white streaks along the
// stroke (飛白); ink bleeds (滲み) only where sound lingered, as a dark core, a darker rim and a grey halo.
// How the take ended chooses the ending: cut off → dewdrop stop (垂露), faded → hanging needle (懸針),
// a last sharp sound that dies quickly → flick (はね).
//
// Each take is drawn once into a self-contained SVG image and cached, so nothing is recomputed while scrolling.
// Every number below is a starting point from the report, to be tuned by eye against real strokes.
'use strict';
const KB = (() => {
const VERSION = 3;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const rng = seed => { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fbm = r => { const w = [0, 1, 2, 3].map(i => ({ f: (1.1 + r() * 1.6) * 2 ** i, p: r() * 6.283, a: 1 / 2 ** i })); return u => w.reduce((s, o) => s + o.a * Math.sin(u * o.f * 6.283 + o.p), 0) / 1.875; };

/* ---------- from measurements to a brush ---------- */
function model(t, sens) {
  const fx = t.lk && t.sf && t.at && t.bc ? t : KF.guess(t), L = fx.lk, n = L.length;
  if (n < 3) return null;
  const Lm = L.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 3); j <= i; j++) { s += 10 ** (L[j] / 10); c++; } return 10 * Math.log10(s / c); });   // 400 ms momentary
  const sorted = [...Lm].sort((a, b) => a - b), P10 = sorted[Math.floor(.1 * (n - 1))], Lmax = sorted[n - 1];
  const Lsil = Math.min(Math.max(-60, P10 + 6), Lmax - 12, -40);   // adaptive silence floor; a steady sound (rain) is never 'silence'
  const under = Lm.map(v => v < Lsil), silent = under.map((q, i) => q && (under[i - 1] || under[i + 1]));
  const lo = [-50, -60, -70][sens] ?? -60, hi = -12;
  const raw = Lm.map(v => clamp((v - lo) / (hi - lo)) ** 1.4);                                                                               // lean: bone before flesh
  const up = 1 - Math.exp(-100 / 40), down = 1 - Math.exp(-100 / 250), fade = Math.exp(-100 / 150);
  let pv = raw[0], kick = 0;
  const p = raw.map((x, i) => { pv += (x > pv ? up : down) * (x - pv); kick *= fade; if (fx.at[i] > 15) kick = Math.max(kick, .12 * fx.at[i] / 40); return clamp(pv + kick); });   // a brush cannot jump; attacks add sinew
  const F = fx.sf.map(v => clamp((v + 24) / 24));                                                                                              // 0 tonal … 1 noise
  // ending, from the last second
  const last = Lm.slice(-10), top = Math.max(...last), at = last.indexOf(top), slope = (top - last[last.length - 1]) / Math.max(.1, (last.length - 1 - at) * .1);
  const stillSounding = Lm.slice(-3).every(v => v >= Lsil);
  const end = !stillSounding && Math.max(...fx.at.slice(-10)) > 15 && slope > 30 ? 'hane' : stillSounding ? 'tome' : 'needle';
  let fadeBlocks = 0; for (let i = n - 1; i >= 0 && under[i]; i--) fadeBlocks++;
  const entry = Math.max(...fx.at.slice(0, 3)) > 15 && Lm[0] > Lsil ? 'exposed' : 'hidden';
  // speed: slow ends, fast middle; quick decays read as faster
  const eEnd = end === 'tome' ? 1 : 0;
  const v = p.map((_, i) => { const u = i / (n - 1), vc = .4 + .6 * ss(0, .12, u) * (1 - eEnd * ss(.85, 1, u)); return vc * (1 + .5 * clamp((i ? Math.max(0, Lm[i - 1] - Lm[i]) : 0) / 6)); });
  const g = p.map((x, i) => silent[i] ? .1 : .36 + .64 * x);                                                                                  // width fraction; silence is a dry thread, never a lift (血脈)
  // one dip per take, only ever draining; longer takes run drier at the foot
  const kappa = .9 * Math.min(1.2, (t.dur || n / 10) / 30);
  let res = 1;
  const R = p.map((x, i) => { const r = res; res = Math.max(.06, res - kappa * g[i] * x / Math.max(.3, v[i]) / n * 1.6); return r; });
  const D = p.map((x, i) => clamp(.8 * (1 - R[i]) + .35 * F[i] + .3 * (v[i] - 1) - .3 * x + (silent[i] ? .22 : 0)));   // dry brush: dryness and speed together
  const W = p.map((x, i) => clamp(x * R[i] / Math.max(.3, v[i])));                                                     // bleed potential
  const tone = fx.bc.map((o, i) => .35 * clamp((o - 4) / 4) * (1 - F[i]));                                             // bright tonal sound: a little lighter ink
  const rho = R.map((r, i) => 1 - Math.exp(-3 * (.6 + .4 * r) * (1 - tone[i])));
  return { n, p, F, g, v, R, D, W, rho, at: fx.at, end, entry, fadeBlocks, silent };
}

/* ---------- smooth outline through points (Catmull–Rom → cubic Bézier) ---------- */
function curve(pts) {
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], e = pts[i + 2] || c;
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(2)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(2)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(2)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(2)} ${c[0].toFixed(2)} ${c[1].toFixed(2)}`;
  }
  return d;
}
const grad = (id, n, f, color) => { const m = Math.min(n, 60); let o = ''; for (let j = 0; j < m; j++) { const i = Math.round(j * (n - 1) / (m - 1)); o += `<stop offset="${(j / (m - 1)).toFixed(3)}" stop-color="${color}" stop-opacity="${clamp(f(i)).toFixed(3)}"/>`; } return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">${o}</linearGradient>`; };

/* ---------- one take → one self-contained SVG ---------- */
function draw(t, S, o) {
  const m = model(t, o.sens); if (!m) return null;
  const { n } = m, k = S / 11 * o.size, H = Math.max(4, (t.dur || n / 10) * S), Wmax = 15 * k, Wb = Wmax * 3, cx = Wb / 2;
  const r = rng(t.id * 7919 + 17), wob = fbm(r), eL = fbm(r), eR = fbm(r), lean = (r() - .5) * 2 * Math.tan(Math.PI / 180) * .8;
  const y = i => H * i / (n - 1);
  const G = i => { const u = i / (n - 1); let g = 1;
    if (m.entry === 'exposed') g *= .3 + .7 * ss(0, .025, u); else g *= 1 + .3 * Math.exp(-((u / .025) ** 2));
    if (m.end === 'needle') { const tl = clamp(m.fadeBlocks / n, .04, .08); if (u > 1 - tl) g *= ((1 - u) / tl) ** .55; }
    if (m.end === 'tome' && u > .96) g *= 1.15;
    if (m.end === 'hane' && u > .94) g *= 1.1;
    return g; };
  const half = m.g.map((x, i) => Wmax * G(i) * x / 2);
  const axis = m.g.map((_, i) => { const u = i / (n - 1); return cx + wob(u * .3) * .12 * Wmax + lean * y(i); });   // a slow sway, never a ruled line
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = 2 * half[i] * (.02 + .06 * m.D[i] + .035 * m.F[i]), side = m.F[i] > .55 ? 1.35 : 1;   // noisy sound: rougher, one-sided (側鋒)
    let l = axis[i] - half[i] - a * eL(u * 7) * side, rr = axis[i] + half[i] + a * eR(u * 7) / side;
    if (m.at[i] > 15 && i > 2 && i < n - 3) l += .08 * 2 * half[i] * (m.at[i] / 40);                                                     // a sharp sound: an angular notch
    left.push([l, y(i)]); right.push([rr, y(i)]);
  }
  const outline = curve(left.concat(right.reverse())) + 'Z';
  right.reverse();
  const id = 'k' + Math.abs(t.id % 1e9).toString(36), ink = o.ink, dpr = o.dpr || 2;
  // bristles: thresholds fixed along the stroke, so gaps become streaks along the direction of travel
  const Nb = Math.round(clamp(Wmax * dpr / 1.5, 4, 48));
  let streaks = '';
  for (let b = 0; b < Nb; b++) {
    const B = (b + .5) / Nb, c = Math.abs(2 * B - 1), tau = c < .2 ? .97 : (.35 + .65 * r()) * (1 - .35 * c), wig = fbm(r);   // centre hairs dry last
    let d = '', on = false, bucket = 0;
    for (let i = 0; i < n; i++) {
      const band = c < .2 || Math.abs(B - .5) < .5 * (.6 + .4 * m.p[i]);
      if (i % 3 === 0) bucket = r() < .22 * clamp(m.D[i] / tau) ? 3 : 0;                                                                     // intermittent breaks (token bucket)
      const gone = !band || m.D[i] > tau * (1 + .12 * wig(i / n * 5)) || (bucket-- > 0 && m.D[i] > .7 * tau);
      const x = left[i][0] + B * (right[i][0] - left[i][0]);
      if (gone) { d += (on ? 'L' : 'M') + x.toFixed(2) + ' ' + y(i).toFixed(2); on = true; } else on = false;
    }
    if (d) streaks += `<path d="${d}" stroke-width="${(Wmax / Nb * 1.05).toFixed(2)}"/>`;
  }
  // caps: hidden-tip head, dewdrop stop, flick
  const h0 = half[2], ht = half[n - 1], xe = axis[n - 1];
  let caps = m.entry === 'hidden' ? `<ellipse cx="${axis[0].toFixed(2)}" cy="${(h0 * .75).toFixed(2)}" rx="${(h0 * 1.12).toFixed(2)}" ry="${(h0 * .95).toFixed(2)}"/>` : '';
  if (m.end === 'tome') caps += `<ellipse cx="${(xe + ht * .15).toFixed(2)}" cy="${(H - ht * .85).toFixed(2)}" rx="${(ht * 1.12).toFixed(2)}" ry="${(ht * .95).toFixed(2)}"/>`;
  if (m.end === 'hane') { const f = 2 * ht; caps += `<path d="M${(xe + ht * .9).toFixed(2)} ${(H - ht * .4).toFixed(2)}L${(xe - ht * .5).toFixed(2)} ${H.toFixed(2)}Q${(xe - f * .7).toFixed(2)} ${(H - f * .4).toFixed(2)} ${(xe - f * 1.15).toFixed(2)} ${(H - f * 1.1).toFixed(2)}Q${(xe - f * .3).toFixed(2)} ${(H - f * .9).toFixed(2)} ${(xe - ht).toFixed(2)} ${(H - ht * 1.6).toFixed(2)}Z"/>`; }
  // bleed: only where the brush lingered with ink (core · darker rim · grey halo, stretched along the paper grain)
  const wetMax = Math.max(...m.W);
  let bleed = '';
  if (wetMax > .5 && !o.small) {
    const reach = m.W.map((w, i) => w > .5 && i > n * .04 ? .35 * Wmax * w * Math.sqrt(1 / Math.max(.3, m.v[i])) : 0);
    const halo = curve(left.map((q, i) => [q[0] - reach[i], q[1]]).concat(right.map((q, i) => [q[0] + reach[i], q[1]]).reverse())) + 'Z';
    bleed = `<path d="${halo}" fill="url(#${id}h)" filter="url(#${id}f)"/><path d="${outline}" fill="none" stroke="url(#${id}r)" stroke-width="${(Wmax * .07).toFixed(2)}"/>`;
  }
  const defs = `<defs>
${grad(id + 'c', n, i => m.rho[i], ink)}
${grad(id + 'h', n, i => .35 * ss(.5, .8, m.W[i]), ink)}
${grad(id + 'r', n, i => .13 * ss(.5, .8, m.W[i]), ink)}
${grad(id + 'g', n, i => .45 * m.D[i], '#000')}
<filter id="${id}f" x="-40%" y="-8%" width="180%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.55 0.05" numOctaves="2" seed="${Math.abs(t.id % 997)}" result="n"/><feGaussianBlur in="SourceGraphic" stdDeviation="${(Wmax * .06).toFixed(2)}" result="b"/><feDisplacementMap in="b" in2="n" scale="${(Wmax * .35).toFixed(2)}" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="${id}p" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9 0.07" numOctaves="2" seed="${Math.abs(t.id % 991)}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.1" result="g"/><feComposite in="SourceGraphic" in2="g" operator="in"/></filter>
<mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="${(-Wmax * 1.2).toFixed(2)}" width="${Wb.toFixed(2)}" height="${(H + Wmax * 2.4).toFixed(2)}"><rect y="${(-Wmax * 1.2).toFixed(2)}" width="${Wb.toFixed(2)}" height="${(H + Wmax * 2.4).toFixed(2)}" fill="#fff"/><g fill="none" stroke="#000" stroke-linecap="round">${streaks}</g><rect width="${Wb.toFixed(2)}" height="${H.toFixed(2)}" fill="url(#${id}g)" filter="url(#${id}p)"/></mask>
</defs>`;
  const pad = Wmax * 1.2;   // room above and below for the head, the ending and any bleed
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${(-pad).toFixed(2)} ${Wb.toFixed(2)} ${(H + 2 * pad).toFixed(2)}" width="${Wb.toFixed(2)}" height="${(H + 2 * pad).toFixed(2)}">${defs}${bleed}<g mask="url(#${id}m)" fill="url(#${id}c)"><path d="${outline}"/>${caps}</g><path d="${curve(axis.map((x, i) => [x, y(i)]))}" fill="none" stroke="url(#${id}c)" stroke-width="${Math.max(.7, Wmax * .07).toFixed(2)}" stroke-linecap="round"/></svg>`;
  return { svg, W: Wb, H: H + 2 * pad, pad, model: m, ax: axis.map(a => a - cx) };
}

/* ---------- drawn once, cached as an image ---------- */
const cache = new Map();
function img(t, S, o) {
  const key = [t.id, S.toFixed(2), o.size, o.sens, o.ink, o.small ? 1 : 0, VERSION].join('|');
  let c = cache.get(key);
  if (!c) {
    const d = draw(t, S, o); if (!d) return '';
    c = { url: URL.createObjectURL(new Blob([d.svg], { type: 'image/svg+xml' })), W: d.W, H: d.H, pad: d.pad, ax: d.ax };
    cache.set(key, c);
    if (cache.size > 400) { const [k0, v0] = cache.entries().next().value; URL.revokeObjectURL(v0.url); cache.delete(k0); }
  }
  return `<img src="${c.url}" width="${c.W.toFixed(1)}" height="${c.H.toFixed(1)}" style="top:${(-c.pad).toFixed(1)}px" alt="" draggable="false">`;
}
// Where the stroke's spine sits at fraction u (0 top, 1 bottom), in px from the column centre. The playhead follows it.
function axis(t, S, o) {
  const c = cache.get([t.id, S.toFixed(2), o.size, o.sens, o.ink, o.small ? 1 : 0, VERSION].join('|'));
  if (!c?.ax) return () => 0;
  const a = c.ax, n = a.length - 1;
  return u => { const x = Math.max(0, Math.min(1, u)) * n, i = Math.floor(x), f = x - i; return a[i] + ((a[Math.min(n, i + 1)] ?? a[i]) - a[i]) * f; };
}
return { img, draw, model, axis, VERSION };
})();
