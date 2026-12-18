// 聞き書き — more brushes, chosen from the gallery (design/waveforms.html). Drawing only: files never change.
// Each draws from the loudness (db) plus what can be read from it: attacks, how long sound lingered, and a draining ink supply.
'use strict';
const KX = (() => {
const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = x => (x = clamp(x), x * x * (3 - 2 * x));
let uid = 0;


/* ---------- what every brush can know about a take ---------- */
function features(t, sens) {
  const fl = [-48, -58, -68][sens], db = t.db, n = db.length;
  const env = db.map(v => clamp((v - fl) / 46));
  const onset = db.map((v, i) => i ? Math.max(0, v - db[i - 1]) : 0);                 // rises in level: attacks
  const dwell = env.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 4); j <= i; j++) { s += env[j]; c++; } return s / c; });  // sustained sound
  // ink in the brush: spent by pressure, refilled by a strong attack (a re-dip)
  let L = 1; const load = env.map((v, i) => { if (onset[i] > 9) L = Math.min(1, L + .55); L = Math.max(.08, L - (.006 + .022 * v)); return L; });
  const tail = env.slice(-5).reduce((a, b) => a + b, 0) / 5;
  return { env, onset, dwell, load, n, end: tail > .42 ? 'tome' : 'harai' };
}
const box = (W, H, body, defs = '') => `<svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
const grad = (id, n, f) => { const m = Math.min(n, 48); let o = ''; for (let j = 0; j < m; j++) { const i = Math.round(j * (n - 1) / (m - 1)); o += `<stop offset="${(j / (m - 1)).toFixed(3)}" stop-opacity="${clamp(f(i)).toFixed(2)}"/>`; } return `<linearGradient id="${id}" x2="0" y2="1">${o}</linearGradient>`; };
const outline = (n, H, xc, half) => { const L = [], R = []; for (let i = 0; i < n; i++) { const y = (H * i / (n - 1)).toFixed(1), x = xc(i), h = half(i); L.push(`${(x - h).toFixed(1)},${y}`); R.unshift(`${(x + h).toFixed(1)},${y}`); } return `M${L.join('L')}L${R.join('L')}Z`; };
const perSecond = (env, d) => { const o = []; for (let s = 0; s < Math.round(d); s++) { const a = env.slice(s * 10, s * 10 + 10); o.push(a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0); } return o; };


// the same box as the app's other brushes: inherits the page's ink and paper
const boxed = (W, H, body, defs = '') => `<svg class="br" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
const STYLES = [
  { key: 'hone', name: '骨 Bone', new: true, research: true,
    note: 'Built from the calligraphy research. An even, tensioned spine ("much bone") that swells only at real peaks, so it never turns into an "ink-pig". A hidden-tip press at the start. It ends in a dewdrop (垂露) if the sound was cut off, or a hanging needle (懸針) if it faded: even to the end, pointed only at the very tip. The brush only ever runs dry; quiet passages move fast, so white streaks open along the stroke (飛白), and only sustained sound bleeds: dark core, darker rim, grey halo.',
    spine(t, f, S, z) { const k = S / 11 * z, n = f.n; return Array.from({ length: n }, (_, i) => Math.sin(i / (n - 1) * 2.2 + .4) * .6 * k); },
    draw(t, f, S, z) {
      const { env, dwell, n, end } = f, k = S / 11 * z, H = t.dur * S, W = 36 * k, cx = W / 2, id = 'B' + uid++, r = rng(t.id * 53 + 7), sp = this.spine(t, f, S, z);
      let L = 1; const load = env.map(v => (L = Math.max(.12, L - .0032 * (.6 + v)), L));          // a reservoir that only empties
      const speed = dwell.map(v => 1 - v);                                                          // quiet = the brush moving fast
      const dry = env.map((v, i) => clamp((1 - load[i]) * .9 + speed[i] * .55 - .38));             // kasure needs dryness and speed together
      const prof = i => { const u = i / (n - 1); let p = u < .035 ? .78 + .22 * Math.sin(u / .035 * Math.PI / 2) : 1;
        if (end === 'harai' && u > .94) p *= Math.pow((1 - u) / .06, .9); return p; };
      const half = i => 3.4 * k * (0.85 + .7 * ss((env[i] - .5) / .4)) * prof(i);                  // bone first; flesh only at peaks
      const xc = i => cx + sp[i];
      const core = outline(n, H, xc, half), halo = outline(n, H, xc, i => half(i) * 2.1);
      const wet = i => ss((dwell[i] - .45) / .35) * load[i];
      let streaks = '';
      for (let q = 0; q < 7; q++) { const u = (r() * 2 - 1) * .7, wq = (.25 + r() * .45) * k;
        streaks += `<path d="M${Array.from({ length: n }, (_, i) => `${(xc(i) + u * half(i)).toFixed(1)} ${(H * i / (n - 1)).toFixed(1)}`).join('L')}" style="fill:none;stroke:var(--paper);stroke-width:${wq.toFixed(2)}" stroke-opacity="1" mask="url(#${id}m)"/>`; }
      const head = half(3), tail = half(n - 1);
      const cap = end === 'tome' ? `<ellipse class="ink" cx="${xc(n - 1).toFixed(1)}" cy="${(H - tail * .45).toFixed(1)}" rx="${(tail * .98).toFixed(1)}" ry="${(tail * .6).toFixed(1)}" opacity=".9"/>` : '';
      const defs = grad(id + 'h', n, i => wet(i) * .32) + grad(id + 'r', n, i => wet(i) * .6) + grad(id + 'k', n, i => .55 + .45 * load[i])
        + grad(id + 's', n, i => dry[i]) + `<mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}"><rect width="${W.toFixed(1)}" height="${H.toFixed(1)}" fill="url(#${id}sw)"/></mask>`
        + grad(id + 'sw', n, i => dry[i]).replace('<linearGradient', '<linearGradient gradientUnits="objectBoundingBox"').replace(/stop-opacity/g, 'style="stop-color:#fff" stop-opacity');
      return boxed(W, H, `<path d="${halo}" fill="url(#${id}h)" filter="url(#wash)"/><path d="${core}" fill="url(#${id}k)"/><path d="${core}" style="fill:none;stroke:var(--ink);stroke-width:${(.7 * k).toFixed(2)}" stroke-opacity="1" opacity=".5" fill-opacity="0"/>${streaks}<ellipse class="ink" cx="${xc(0).toFixed(1)}" cy="${(head * .7).toFixed(1)}" rx="${(head * 1.12).toFixed(1)}" ry="${(head * .95).toFixed(1)}"/>${cap}`, defs);
    } },
  { key: 'living', name: '運筆 Living brush', new: true,
    note: 'Ink behaves like ink. The brush runs dry as the take goes on; a strong attack re-dips it. It enters with a hidden tip (蔵鋒), and ends with a stop (止め) if the sound was cut off, or a sweeping release (払い) if it faded. Sustained sound bleeds; brief sound does not.',
    spine(t, f, S, z) { const k = S / 11 * z, n = f.n;
      return Array.from({ length: n }, (_, i) => { const u = i / (n - 1); return Math.sin(u * 2.4 + .5) * .8 * k - (f.end === 'harai' && u > .8 ? Math.pow((u - .8) / .2, 2) * 3 * k : 0); }); },
    draw(t, f, S, z) {
      const { env, load, dwell, n, end } = f, k = S / 11 * z, H = t.dur * S, W = 34 * k, cx = W / 2, id = 'L' + uid++, sp = this.spine(t, f, S, z);
      const prof = i => { const u = i / (n - 1); let p = u < .04 ? .7 + .3 * Math.sin(u / .04 * Math.PI / 2) : 1;
        if (end === 'harai' && u > .8) p *= Math.pow((1 - u) / .2, .75) * .95 + .05; if (end === 'tome' && u > .97) p *= .85; return p; };
      const half = i => (1.3 + env[i] * 12 * (.55 + .45 * load[i])) * k * prof(i) / 2;
      const xc = i => cx + sp[i];
      const core = outline(n, H, xc, half), wide = outline(n, H, xc, i => half(i) * 1.6);
      const wet = i => ss((env[i] - .35) / .35) * load[i], dry = i => clamp(1 - load[i] * (.6 + env[i]));
      const defs = grad(id + 'b', n, i => wet(i) * ss((dwell[i] - .3) / .4) * .45) + grad(id + 'w', n, i => .15 + .85 * (1 - dry(i))) + grad(id + 'd', n, i => dry(i) * .95);
      let cap = '';
      if (end === 'tome') { const h = half(n - 1); cap = `<ellipse class="ink" cx="${xc(n - 1).toFixed(1)}" cy="${(H - h * .4).toFixed(1)}" rx="${(h * 1.05).toFixed(1)}" ry="${(h * .8).toFixed(1)}" opacity="${(.4 + .6 * load[n - 1]).toFixed(2)}"/>`; }
      const top = `<ellipse class="ink" cx="${xc(0).toFixed(1)}" cy="${(half(2) * .5).toFixed(1)}" rx="${(half(2) * 1.1).toFixed(1)}" ry="${(half(2) * .9).toFixed(1)}"/>`;
      return boxed(W, H, `<path d="${wide}" fill="url(#${id}b)" filter="url(#bleed)"/><path d="${core}" fill="url(#${id}w)"/><path d="${core}" fill="url(#${id}d)" filter="url(#dry)"/>${top}${cap}`, defs);
    } },
  { key: 'hihaku', name: '飛白 Flying white', new: true,
    note: 'The dry-brush mark drawn bristle by bristle. Each of fourteen hairs carries its own ink; as the brush empties or the sound grows quiet, the outer hairs lift first and white paper shows through, the "flying white" of a fast, dry stroke.',
    draw(t, f, S, z) {
      const { env, load, n } = f, k = S / 11 * z, H = t.dur * S, W = 34 * k, cx = W / 2, r = rng(t.id * 97 + 3), N = 14;
      const hairs = Array.from({ length: N }, (_, j) => { const u = (j / (N - 1)) * 2 - 1; return { u, th: Math.abs(u) < .1 ? -1 : .15 + r() * .55 }; });   // the centre hair never runs dry
      let body = '';
      for (const h of hairs) {
        let d = '', on = false;
        for (let i = 0; i < n; i++) {
          const w = (1.5 + env[i] * 13) * k, x = cx + h.u * w / 2 + Math.sin(i * .05 + h.u) * .3 * k, y = H * i / (n - 1);
          const ink = load[i] * (.35 + .65 * env[i]) - Math.abs(h.u) * .25;
          const vis = ink > h.th * .6;
          if (vis) { d += (on ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); on = true; } else on = false;
        }
        body += `<path class="line" style="stroke-width:${(1.25 * k).toFixed(2)};opacity:${(.75 + .25 * (1 - Math.abs(h.u))).toFixed(2)}" d="${d}"/>`;
      }
      return boxed(W, H, `<g filter="url(#fibre)">${body}</g>`);
    } },
  { key: 'ito', name: '糸 Thread', new: true,
    note: 'The most minimal: a single hairline (遊糸) that thickens only slightly with sound, and sways where it was loud, like a thread in a draft. Silence is a straight line.',
    spine(t, f, S, z) { const k = S / 11 * z, r = rng(t.id * 13 + 1); let ph = 0, drift = 0;
      return f.env.map(v => { ph += .06 + v * .16 + r() * .05; drift += (r() - .5) * .3 * v; drift *= .96; return (Math.sin(ph) * v * 5 + drift) * k; }); },
    draw(t, f, S, z) {
      const { env, n } = f, k = S / 11 * z, H = t.dur * S, W = 30 * k, cx = W / 2, xs = this.spine(t, f, S, z).map(x => cx + x);
      return boxed(W, H, `<path d="${outline(n, H, i => xs[i], i => (.35 + env[i] * 1.3) * k)}" class="ink"/>`);
    } },
  { key: 'samon', name: '砂紋 Raked sand', new: true,
    note: 'From the dry garden (枯山水). Five raked lines run the length of the take and part around loud moments the way sand ripples around a stone. Quiet passages are calm parallel lines.',
    draw(t, f, S, z) {
      const { env, n } = f, k = S / 11 * z, H = t.dur * S, W = 40 * k, cx = W / 2;
      const sm = env.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { s += env[j] * (1 - Math.abs(j - i) / 4); c += 1 - Math.abs(j - i) / 4; } return s / c; });
      let body = '';
      [-2, -1, 0, 1, 2].forEach(j => {
        const pts = sm.map((v, i) => `${(cx + j * 3.2 * k + j * ss((v - .2) / .6) * 4 * k + (j === 0 ? 0 : 0)).toFixed(1)} ${(H * i / (n - 1)).toFixed(1)}`);
        body += `<path class="line" style="stroke-width:${((j === 0 ? 1.1 : .7) * k).toFixed(2)};opacity:${j === 0 ? 1 : .7}" d="M${pts.join('L')}"/>`;
      });
      sm.forEach((v, i) => { if (v > .78 && (i === 0 || sm[i - 1] <= .78)) body += `<circle class="ink" cx="${cx}" cy="${(H * i / (n - 1)).toFixed(1)}" r="${(2 * k).toFixed(1)}"/>`; });
      return boxed(W, H, body);
    } },
  { key: 'ten', name: '点 Stipple', new: true,
    note: 'Drops of ink, one scatter every tenth of a second: more and darker where it was loud, a few faint specks where it was quiet. Rain looks like rain; a voice gathers into knots.',
    draw(t, f, S, z) {
      const { env, n } = f, k = S / 11 * z, H = t.dur * S, W = 34 * k, cx = W / 2, r = rng(t.id * 31 + 5);
      let body = '';
      for (let i = 0; i < n; i++) {
        const c = Math.round(env[i] * 7 + (r() < .3 ? 1 : 0)), y0 = H * i / (n - 1);
        for (let q = 0; q < c; q++) { const spread = (2 + env[i] * 12) * k, x = cx + (r() + r() - 1) * spread, y = y0 + (r() - .5) * S * .1;
          body += `<circle class="ink" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((.5 + r() * env[i] * 1.6) * k).toFixed(2)}" opacity="${(.35 + env[i] * .65).toFixed(2)}"/>`; }
      }
      return boxed(W, H, body);
    } }
];
const BY = Object.fromEntries(STYLES.map(s => [s.key, s]));
// t: a take; S: px per second; z: size multiplier; sens: 0..2
const seeded = t => ({ ...t, id: Math.abs(Math.floor(t.id / 1000)) % 2147483 || 1, dur: t.dur });
function draw(key, t, S, z, sens) {
  const st = BY[key]; if (!st || !t.db || t.db.length < 3) return '';
  const tt = seeded(t);
  return st.draw(tt, features(tt, sens), S, z);
}
// The brush's centre line, for the playhead: u (0..1 down the take) → px from the middle of the column.
// Brushes that do not sway (and Smoke, whose two threads drift either side of the middle) stay on the middle.
function axis(key, t, S, z, sens) {
  const st = BY[key]; if (!st?.spine || !t.db || t.db.length < 3) return () => 0;
  const tt = seeded(t), a = st.spine(tt, features(tt, sens), S, z), n = a.length - 1;
  return u => { const x = Math.max(0, Math.min(1, u)) * n, i = Math.floor(x), f = x - i; return a[i] + ((a[Math.min(n, i + 1)] ?? a[i]) - a[i]) * f; };
}
return { draw, axis, keys: Object.keys(BY) };
})();
