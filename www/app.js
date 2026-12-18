// 聞き書き — a sound diary. One take, one stroke. Everything stays on this device.
// An entry is one take: { id: start ms, tz: min, dur: s, db: dBFS at 10/s, place: null|{lat,lon,p}, type, file, base }.
// Its sound lives in a file next to it (see store.js). Everything on screen is a view of that list.
'use strict';
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s), page = $('#page'), body = document.body;
const kv = { get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const native = n => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.[n] : null;

/* ---------- settings ---------- */
const cfg = {
  lang: kv.get('lang', /^ja/i.test(navigator.language) ? 'ja' : 'en'),
  q: kv.get('q', 'std'),            // std: Opus 96k (or FLAC 16-bit where Opus is unavailable) · raw: FLAC 24-bit
  sens: +kv.get('sens', 1),         // drawing only
  brush: kv.get('brush', 'living'),    // drawing only: ink · hone · living · hihaku · ito · samon · ten · bamboo · smoke · lines
  size: kv.get('size', 'mid'),      // drawing only: stroke width
  space: kv.get('space', 'mid'),    // drawing only: column spacing
  tone: kv.get('tone', 'sumi'),     // drawing only: ink colour
  paper: kv.get('paper', 'auto'),   // drawing only: page colour
  fmt: kv.get('fmt', 'orig'),
  places: kv.get('places', 'out'),  // exports leave places out unless chosen
  dur: +kv.get('dur', 15),
  num: kv.get('num', ''),            // duration numerals: kanji · arabic · '' = follow the language
  ph: kv.get('ph', 'line'),         // playhead: line · dot · reveal
};
if (![15, 30].includes(cfg.dur)) cfg.dur = 15;              // 10 s was dropped in 1.1; a stored 10 becomes 15
if (!['ink', 'hone', 'living', 'hihaku', 'ito', 'samon', 'ten', 'bamboo', 'smoke', 'lines'].includes(cfg.brush)) cfg.brush = 'ink';   // retired brushes fall back to ink
const FLOOR = [-48, -58, -68], RANGE = 46;
const SIZE = { thin: .72, mid: 1, bold: 1.35 }, SPACE = { close: 34, mid: 46, airy: 64 };
// A bolder brush gets a wider day: at a fixed 46 px, Bold Ink ran into the next day and Raked Sand wove into its
// neighbour (design/probes/brush_sizes.py). Thin and Medium keep the spacing as chosen.
const room = () => Math.max(1, SIZE[cfg.size]), colW = () => Math.round(SPACE[cfg.space] * room());
// Paper and ink. "auto" follows the phone's light/dark setting.
const PAPER = { washi: ['#e6e5dd', '#5c5b55', '#1b1c1d1f', '#cb3d17'], white: ['#f7f6f2', '#5c5b55', '#1b1c1d1f', '#cb3d17'], night: ['#141516', '#8d8b83', '#e3e1d81f', '#e5603c'] };
const INK = { sumi: ['#1b1c1d', '#e3e1d8'], pale: ['#626467', '#a8a69e'], indigo: ['#203a66', '#b3c4e6'], warm: ['#6a4126', '#d8b994'] };
const darkQ = matchMedia('(prefers-color-scheme: dark)');
function look() {
  const p = cfg.paper === 'auto' ? (darkQ.matches ? 'night' : 'washi') : cfg.paper, [paper, mute, line, shu] = PAPER[p], st = document.documentElement.style;
  st.setProperty('--paper', paper); st.setProperty('--mute', mute); st.setProperty('--line', line); st.setProperty('--shu', shu);
  st.setProperty('--ink', INK[cfg.tone][p === 'night' ? 1 : 0]); st.setProperty('--colw', colW() + 'px');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper);
}
darkQ.addEventListener?.('change', () => { look(); render(); paint?.(); });
const T = (j, e) => cfg.lang === 'en' ? e : j;

/* ---------- words and numbers ---------- */
const D = '〇一二三四五六七八九', K = n => n < 10 ? D[n] : (n >= 20 ? D[n / 10 | 0] : '') + '十' + (n % 10 ? D[n % 10] : '');
// Wall-clock time where the take was recorded, as a local Date (so a Tokyo morning stays a Tokyo morning in Toronto).
const tzOf = t => t.tz ?? -new Date(t.id).getTimezoneOffset();
const when = t => { const u = new Date(t.id + tzOf(t) * 60000); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()); };
const dk = ts => { const d = new Date(ts); return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate(); };
const label = (d, m) => cfg.lang === 'en' ? d.toLocaleDateString('en', { month: 'short', day: 'numeric' }) : (m ? K(d.getMonth() + 1) + '月' : '') + K(d.getDate()) + '日';
const spoken = t => {
  const d = when(t), s = Math.round(t.dur);
  return cfg.lang === 'en'
    ? `${d.toLocaleDateString('en', { month: 'long', day: 'numeric' })}, ${s} seconds${t.place ? ', place stamped' : ''}.`
    : `${K(d.getMonth() + 1)}月${K(d.getDate())}日、${s}秒${t.place ? '、場所あり' : ''}。`;
};

let zoom = 'day', store, takes = [], S = 10, fresh = null, lvl = 0, fix = null, sealing = false, echoes = [], rec = null, playing = null, hold = null, note = '', noteT;

/* ---------- small native touches ---------- */
const buzz = ms => { const H = native('Haptics'); if (H) H.impact({ style: ms > 25 ? 'MEDIUM' : 'LIGHT' }).catch(() => {}); else navigator.vibrate?.(ms); };
const awake = async on => {
  const W = native('KeepAwake');
  try {
    if (W) await (on ? W.keepAwake() : W.allowSleep());
    else if (on) rec.wake = await navigator.wakeLock?.request('screen');
    else rec?.wake?.release();
  } catch {}
};

const REC = () => native('Recorder');                    // Android: native takes (raw input, survive screen lock, Quick Settings tile)
const set = s => { body.dataset.s = s; cap(); dotLabel(); };
const dotLabel = () => $('#dot').setAttribute('aria-label', body.dataset.s === 'rec' ? T('止める', 'Stop') : T('録る', 'Record'));
/* When the caption shows a place, on Android it is itself the way to the map: touch the coordinates, the phone's own
   map app opens there (geo:, Android picks the app). Kikigaki stays offline; only the stored precision leaves. */
const MAP = Store.platform === 'android', ZM = [0, 11, 14, 17];
let go = null;                                            // the caption's one action, if it has one: { l: label, run }
const openMap = p => { const a = document.createElement('a'); a.href = `geo:${p.lat},${p.lon}?q=${p.lat},${p.lon}&z=${ZM[p.p]}`; a.click(); };
function cap() {
  const c = $('#cap'), t = note || (body.dataset.s === 'ready' && !takes.length ? T('触れて録る', 'Touch to record') : '');
  c.classList.toggle('go', !!(go && note));
  if (go && note) c.innerHTML = `<button id="capgo">${t}<span>${go.l}</span></button>`;
  else c.textContent = t;
}
// p: a place, which on Android makes the caption open the map. act: any other single action for the caption.
function hint(t, ms = 3200, p = null, act = null) {
  note = t; go = !t ? null : act || (MAP && p ? { l: T('地図で開く', 'Open map'), run: () => openMap(p) } : null);
  clearTimeout(noteT); cap(); if (ms) noteT = setTimeout(() => { note = ''; go = null; cap(); }, ms);
}
$('#cap').addEventListener('click', e => { if (e.target.closest('#capgo') && go) go.run(); });

/* ---------- the stroke: loud → nijimi (wet, bled), quiet → kasure (dry-brush). Length = seconds. ---------- */
let uid = 0;
const ss = x => (x = Math.min(1, Math.max(0, x)), x * x * (3 - 2 * x));
const inkOpts = small => ({ size: SIZE[cfg.size], sens: cfg.sens, ink: getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#1b1c1d', small, dpr: devicePixelRatio || 2 });
/* The phone mic is unprocessed (no auto-gain), so everyday sound often sits at −40…−50 dBFS and would draw as a hairline.
   Lift each take part of the way toward a common loudness: its shape always shows, and a quiet take still looks quieter. */
const lifted = new WeakMap();
function lift(t) {
  if (!t.db?.length) return t;
  let o = lifted.get(t); if (o) return o;
  const v = t.db.filter(x => x > -90).sort((a, b) => a - b), p90 = v.length ? v[Math.floor(v.length * .9)] : -90;
  const g = Math.max(0, Math.min(20, (-22 - p90) * .75));
  o = g < .5 ? t : { ...t, db: t.db.map(x => x + g), ...(t.lk ? { lk: t.lk.map(x => x + g) } : {}) };
  lifted.set(t, o); return o;
}
/* The year view: every brush becomes one quiet silhouette. At 14 px a day, texture turns to noise;
   the shape of the loudness is what a year should show. Each take is stretched over its own quiet..loud range (blended
   with its absolute level) and barely smoothed, so two takes look different: on real takes the outline moves about
   twice as much as a plain mapping (design/probes/year_shapes.py). Width stays within 5.7 px, clear of a same-day neighbour. */
function silhouette(t, S) {
  const db = t.db || [], n = db.length; if (n < 2) return '';
  const fl = FLOOR[cfg.sens], e = db.map(v => Math.min(1, Math.max(0, (v - fl) / RANGE)));
  const q = [...e].sort((a, b) => a - b), lo = q[Math.floor(n * .05)], hi = q[Math.min(n - 1, Math.floor(n * .98))];
  const m = e.map(x => hi - lo > .02 ? .55 * ss((x - lo) / (hi - lo)) + .45 * x : x);
  const sm = m.map((_, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) { a += m[j]; c++; } return a / c; });
  const H = t.dur * S, W = 12, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const y = (H * i / (n - 1)).toFixed(1), hw = (.3 + sm[i] * 2.55) * Math.min(1, .5 + i * .25) * Math.min(1, .35 + (n - 1 - i) * .2);
    L.push(`${(W / 2 - hw).toFixed(2)},${y}`); R.unshift(`${(W / 2 + hw).toFixed(2)},${y}`);
  }
  return `<svg class="yr" viewBox="0 0 ${W} ${H.toFixed(1)}" width="${W}" height="${H.toFixed(1)}" aria-hidden="true"><path d="M${L.join('L')}L${R.join('L')}Z" fill="var(--ink)" opacity=".86"/></svg>`;
}
function stroke(t, S, small) {
  const b = cfg.brush; t = lift(t);
  if (b === 'ink') return KB.img(t, S, inkOpts(small));
  if (KX.keys.includes(b)) return KX.draw(b, t, S, SIZE[cfg.size], cfg.sens);
  return strokeOld(t.db || [], t.dur, S);
}
function strokeOld(dbs, d, S) {
  const n = dbs.length; if (n < 2) return '';
  const fl = FLOOR[cfg.sens], env = dbs.map(v => Math.min(1, Math.max(0, (v - fl) / RANGE)));
  if (cfg.brush !== 'classic' && BRUSH[cfg.brush]) return BRUSH[cfg.brush](env, d, S);
  const k = S / 11 * SIZE[cfg.size], H = d * S, W = 32 * k, id = 'k' + uid++, y = i => (H * i / (n - 1)).toFixed(1);
  const wd = i => { const t = i / (n - 1); return (1.4 + env[i] * 11.5) * k * Math.min(1, .4 + t * 12) * Math.min(1, .18 + (1 - t) * 7); };
  const xc = i => W / 2 + Math.sin(i / (n - 1) * 2.6 + .6) * .9 * k;
  const poly = g => { const L = [], R = []; for (let i = 0; i < n; i++) { const h = wd(i) * g / 2, x = xc(i), v = y(i); L.push((x - h).toFixed(1) + ',' + v); R.unshift((x + h).toFixed(1) + ',' + v); } return 'M' + L.join('L') + 'L' + R.join('L') + 'Z'; };
  const m = Math.min(n, 40), gr = (s, f) => { let o = ''; for (let j = 0; j < m; j++) o += `<stop offset="${(j / (m - 1)).toFixed(3)}" stop-opacity="${f(env[Math.round(j * (n - 1) / (m - 1))]).toFixed(2)}"/>`; return `<linearGradient id="${id + s}" x2="0" y2="1">${o}</linearGradient>`; };
  const wet = v => ss((v - .42) / .32), core = poly(1);
  return `<svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}" aria-hidden="true"><defs>${gr('b', v => wet(v) * .3)}${gr('w', wet)}${gr('d', v => .92 * (1 - wet(v)))}</defs><path d="${poly(1.55)}" fill="url(#${id}b)" filter="url(#bleed)"/><path d="${core}" fill="url(#${id}w)"/><path d="${core}" fill="url(#${id}d)" filter="url(#dry)"/></svg>`;
}

/* ---------- other brushes (drawing only; the files never change) ---------- */
// Each takes the 0..1 loudness at 10/s and returns an SVG the same size as the ink stroke.
const svgBox = (W, H, body) => `<svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}" aria-hidden="true" class="br">${body}</svg>`;
const perSecond = (env, d) => { const out = []; for (let s = 0; s < Math.round(d); s++) { const a = env.slice(s * 10, s * 10 + 10); out.push(a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0); } return out; };
const BRUSH = {
  // 竹 bamboo: a steady culm, a node at every second; the stalk swells with sound
  bamboo(env, d, S) {
    const k = S / 11 * SIZE[cfg.size], H = d * S, W = 32 * k, cx = W / 2, n = env.length, L = [], R = [];
    env.forEach((v, i) => { const w = (1.6 + v * 8) * k, y = (H * i / (n - 1)).toFixed(1); L.push(`${(cx - w / 2).toFixed(1)},${y}`); R.unshift(`${(cx + w / 2).toFixed(1)},${y}`); });
    let nodes = '';
    perSecond(env, d).forEach((v, s) => { if (!s) return; const y = (s * S).toFixed(1), w = (2.6 + v * 9) * k; nodes += `M${(cx - w / 2 - 2 * k).toFixed(1)} ${y}h${(w + 4 * k).toFixed(1)}`; });
    return svgBox(W, H, `<path class="ink" d="M${L.join('L')}L${R.join('L')}Z"/><path class="gap" style="stroke-width:${(1.1 * k).toFixed(2)}" d="${nodes}"/><path class="line" style="stroke-width:${(.9 * k).toFixed(2)}" d="${nodes}" transform="translate(0 ${(1.4 * k).toFixed(1)})"/>`);
  },
  // 煙 smoke: two threads that drift apart when it is loud and settle when it is quiet
  smoke(env, d, S) {
    const k = S / 11 * SIZE[cfg.size], H = d * S, W = 32 * k, cx = W / 2, n = env.length, a = [], b = [];
    env.forEach((v, i) => { const y = (H * i / (n - 1)).toFixed(1); a.push(`${(cx + v * 11 * k * Math.sin(i * .23)).toFixed(1)} ${y}`); b.push(`${(cx + v * 7 * k * Math.sin(i * .15 + 2)).toFixed(1)} ${y}`); });
    return svgBox(W, H, `<path class="line" style="stroke-width:${(1.3 * k).toFixed(2)}" d="M${a.join('L')}"/><path class="line faint" style="stroke-width:${(.8 * k).toFixed(2)}" d="M${b.join('L')}"/>`);
  },
  // 珠 beads: one bead per second, its size the loudness of that second; count them to read the length
  beads(env, d, S) {
    const k = S / 11 * SIZE[cfg.size], H = d * S, W = 32 * k, cx = W / 2;
    let s = `<path class="line faint" style="stroke-width:${(.5 * k).toFixed(2)}" d="M${cx} 0V${H.toFixed(1)}"/>`;
    perSecond(env, d).forEach((v, i) => { s += `<circle class="ink" cx="${cx}" cy="${((i + .5) * S).toFixed(1)}" r="${Math.min(S * .48, (1.2 + v * 5.5) * k).toFixed(2)}"/>`; });
    return svgBox(W, H, s);
  },
  // 罫 lines: ruled marks, one every 0.3 s, each as long as the sound was loud
  lines(env, d, S) {
    const k = S / 11 * SIZE[cfg.size], H = d * S, W = 32 * k, cx = W / 2, n = env.length;
    let p = '';
    for (let i = 0; i < n; i += 3) { const w = (1.5 + env[i] * 24) * k, y = (H * i / (n - 1)).toFixed(1); p += `M${(cx - w / 2).toFixed(1)} ${y}h${w.toFixed(1)}`; }
    return svgBox(W, H, `<path class="line" style="stroke-width:${(.9 * k).toFixed(2)};stroke-linecap:butt" d="${p}"/>`);
  },
};

/* ---------- the page ---------- */
const GL = ['印', '市', '町', '所'], PL = [0, { d: 1, r: 12000 }, { d: 2, r: 1500 }, { d: 4, r: 200 }];
const coord = p => { const d = PL[p.p].d; return `${Math.abs(p.lat).toFixed(d)}°${p.lat < 0 ? 'S' : 'N'}  ${Math.abs(p.lon).toFixed(d)}°${p.lon < 0 ? 'W' : 'E'}`; };
// English seal: one pin family whose radius narrows with the precision (off · city · neighbourhood · exact).
// Drawn on a 24-unit grid in currentColor, so the outline and stamped states colour them like the kanji.
const SV = b => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
const GI = [
  // off: a pin holding a mic (this sound, here?). Backup if the mic reads poorly on phones, a pin with a plus:
  // SV('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><path d="M12 7.3v5.4M9.3 10h5.4"/>'),
  SV('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><rect x="10.75" y="5.6" width="2.5" height="5.2" rx="1.25" fill="currentColor" stroke="none"/><path d="M9 10.2a3 3 0 0 0 6 0M12 13.2v1.4" stroke-width="1.3"/>'),
  // city: the same pin as the neighbourhood, inside a wide circle
  SV('<circle cx="12" cy="12" r="9.6"/><path d="M12 18.3s-4.6-4.3-4.6-8a4.6 4.6 0 0 1 9.2 0c0 3.7-4.6 8-4.6 8z"/><circle cx="12" cy="10.3" r="1.5"/>'),
  SV('<path d="M4.4 17.6a7.6 2.6 0 0 0 15.2 0M4.4 17.6a7.6 2.6 0 0 1 4.4-2.36M19.6 17.6a7.6 2.6 0 0 0-4.4-2.36"/><path d="M12 17.6s-4.6-4.3-4.6-8a4.6 4.6 0 0 1 9.2 0c0 3.7-4.6 8-4.6 8z"/><circle cx="12" cy="9.6" r="1.5"/>'),
  SV('<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>'),
];
const glyph = l => cfg.lang === 'en' ? GI[l] : GL[l];
// The glyph sits in its own span: the locating pulse runs there, so it never restarts the pin's fade-in (it used to,
// and the first stamp then faded in from nothing over 1.8 s).
const sealHTML = () => `<button id="seal" class="${lvl ? 'on' : ''}${sealing ? ' busy' : ''}" aria-label="${T('この場所の印を押す', 'Stamp this place')}"><span>${glyph(lvl)}</span></button>`;
const markHTML = t => `<button class="mk" data-place="${t.id}" aria-label="${T('場所', 'Place')}: ${coord(t.place)}"></button>`;
const echoHTML = () => echoes.map((t, i) => `<div class="g" style="left:${[16, 84, 32][i]}%"><div class="gs" data-id="${t.id}" role="button" aria-label="${T('山彦', 'Echo')}: ${spoken(t)}" style="height:${(t.dur * S * .5).toFixed(1)}px">${stroke(t, S * .5, true)}</div><small>${label(when(t), 1)}</small></div>`).join('');
// Empty days are paper, not gaps (余白). One empty day keeps a full column; longer absences grow slower (square root),
// so a week reads as longer than two days without a week of silence filling the screen. Held at 4 columns (16 days).
const YW = 14;                                             // a day's width in the year view
const gapHTML = r => r ? `<div class="col gap" style="width:${Math.round(Math.min(4, Math.sqrt(r)) * colW())}px" aria-hidden="true"></div>` : '';

function render() {
  stopPlay();
  const year = zoom === 'year';
  body.dataset.zoom = zoom;
  S = Math.max(4, Math.min(13, (page.clientHeight - 28 - 104 - 60) / 30)) * (year ? .3 : 1);
  const by = new Map(); for (const t of takes) { const k = dk(+when(t)); by.has(k) ? by.get(k).push(t) : by.set(k, [t]); }
  const now = new Date(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const f = takes.length ? new Date(takes[0].id) : end, d = new Date(f.getFullYear(), f.getMonth(), f.getDate());
  let h = '', lm = -1, run = 0;
  const lab = x => { const m = x.getMonth(), s = m !== lm; lm = m; return year ? `<i>${s ? (cfg.lang === 'en' ? x.toLocaleDateString('en', { month: 'short' }) : K(m + 1) + '月') : ''}</i>` : `<i>${label(x, s)}</i>`; };
  if (year) {                                                // the year: every day a narrow column, nothing held back
    for (; d <= end; d.setDate(d.getDate() + 1)) {
      const es = by.get(dk(+d)) || [];
      if (!es.length) { h += `<div class="col gap" style="width:${YW}px" aria-hidden="true">${d.getDate() === 1 ? lab(d) : ''}</div>`; continue; }
      es.forEach((t, j) => { h += `<div class="col${j ? ' same' : ''}"${j ? ` style="margin-right:-${YW * .55}px"` : ''}>${j ? '<i></i>' : lab(d)}<div class="sk" data-id="${t.id}" role="button" tabindex="0" aria-label="${spoken(t)}" style="height:${(t.dur * S).toFixed(1)}px">${silhouette(lift(t), S)}</div></div>`; });
    }
    page.innerHTML = h; page.scrollLeft = -page.scrollWidth; cap(); return;
  }
  for (; d <= end; d.setDate(d.getDate() + 1)) {
    const es = by.get(dk(+d));
    if (!es) { if (+d !== +end) run++; continue; }          // an empty day is ma, never a miss
    h += gapHTML(run); run = 0;
    es.forEach((t, j) => {
      h += `<div class="col${t === fresh ? ' fresh' : ''}${j ? ' same' : ''}"${j ? ` style="margin-right:-${Math.round(Math.min(22, 10 + Math.max(0, es.length - 4) * 2) * room())}px"` : ''}>${j ? '<i></i>' : lab(d)}<div class="sk" data-id="${t.id}" role="button" tabindex="0" aria-label="${spoken(t)}" style="height:${(t.dur * S).toFixed(1)}px">${stroke(t, S)}</div><button class="sr" data-erase="${t.id}">${T('この録音を消す', 'Erase this recording')}</button>${t === fresh ? sealHTML() : t.place ? markHTML(t) : ''}</div>`;
    });
  }
  h += gapHTML(run);
  h += `<div class="col pen">${by.get(dk(+end)) ? '<i></i>' : lab(end)}<div class="sk" style="height:${cfg.dur * S}px"><div class="track" style="height:${cfg.dur * S}px"></div><div class="fill"></div>${echoHTML()}</div></div>`;
  page.innerHTML = h;
  page.scrollLeft = -page.scrollWidth;                     // open at the writing edge
  cap();
}

/* ---------- the year: pinch out, or touch a date ---------- */
function setZoom(z, focusId) {
  if (zoom === z || body.dataset.s !== 'ready') return;
  zoom = z; render();
  if (focusId) page.querySelector(`.sk[data-id="${focusId}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (z === 'year') tip('year-back', T('触れると、その日に戻ります', 'Touch a stroke to return to that day'));
}
let pinch = 0;
page.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }, { passive: true });
page.addEventListener('touchmove', e => {
  if (e.touches.length !== 2 || !pinch) return;
  const r = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) / pinch;
  if (r < .72) { pinch = 0; setZoom('year'); } else if (r > 1.38) { pinch = 0; setZoom('day'); }
}, { passive: true });
page.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(e.deltaY > 0 ? 'year' : 'day'); } }, { passive: false });

/* ---------- quiet first-time hints, each shown once ---------- */
function tip(key, text) { if (kv.get('tip:' + key)) return false; kv.set('tip:' + key, 1); hint(text, 6500); return true; }
function afterTake() {
  const n = takes.length;
  if (n >= 1 && fresh && tip('seal', T('印に触れると、場所を記せます', 'Touch the pin to stamp where you are'))) return;
  if (n >= 2 && Store.platform === 'android' && REC() && tip('tile', T('クイック設定から、すぐに録れます', 'Add the Quick Settings tile to record in one touch'))) return;
  if (n >= 4) tip('year', T('つまむと、一年を見渡せます', 'Pinch to see the whole year'));
}

/* ---------- duration ---------- */
function mark() { $$('#pick button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.u === cfg.dur)); }
$$('#pick button').forEach(b => b.onclick = () => {
  if (body.dataset.s !== 'ready') return;
  cfg.dur = +b.dataset.u; kv.set('dur', cfg.dur); mark(); REC()?.setDuration({ seconds: cfg.dur });
  const s = page.querySelector('.pen .sk'), tr = page.querySelector('.pen .track');
  if (s) s.style.height = tr.style.height = cfg.dur * S + 'px';
});

/* ---------- one take: raw PCM in, no processing, encoded once ---------- */
const AC = window.AudioContext || window.webkitAudioContext;
async function start() {
  stopPlay();
  if (body.dataset.s !== 'ready') return;
  if (zoom === 'year') setZoom('day');
  if (REC()) return startNative();
  if (!AC || !navigator.mediaDevices || !window.AudioWorkletNode) return hint(T('この端末では録れません', 'Recording is not supported here'));
  let ctx;
  try { ctx = new AC({ sampleRate: 48000 }); } catch { ctx = new AC(); }
  ctx.resume();                                           // inside the gesture, for iOS
  fresh = null; lvl = 0; fix = null; note = ''; set('wait'); render();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    await ctx.audioWorklet.addModule(window.__WORKLET_URL || 'capture-worklet.js');
  } catch {
    stream?.getTracks().forEach(t => t.stop()); ctx.close(); set('ready');
    return hint(T('マイクが使えません', 'Microphone unavailable'));
  }
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'capture', { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
  const zero = ctx.createGain(); zero.gain.value = 0;
  const chunks = []; let flushed;
  const done = new Promise(r => flushed = r);
  node.port.onmessage = e => { if (e.data.last) { chunks.push(e.data.b); flushed(); } else chunks.push(e.data); };
  src.connect(node); node.connect(zero); zero.connect(ctx.destination);
  rec = { ctx, stream, src, node, chunks, done, t0: Date.now(), tz: -new Date().getTimezoneOffset() };
  rec.to = setTimeout(stop, cfg.dur * 1000);
  set('rec'); awake(true); grow();
}
function grow() {
  const fl = page.querySelector('.pen .fill'); if (!fl) return;
  fl.style.transition = 'none'; fl.style.height = '0'; fl.offsetHeight;
  fl.style.transition = `height ${cfg.dur}s linear`; fl.style.height = cfg.dur * S + 'px';
}
async function stop() {
  if (!rec || rec.stopping || rec.native) return;
  const r = rec; r.stopping = true; clearTimeout(r.to);
  r.src.disconnect(); r.node.port.postMessage('flush');
  await Promise.race([r.done, new Promise(z => setTimeout(z, 800))]);
  r.stream.getTracks().forEach(t => t.stop()); r.ctx.close(); awake(false); rec = null;
  buzz(35);                                               // the end is felt, not heard: only after the mic is closed
  set('wait');
  const sr = r.ctx.sampleRate, max = Math.round(cfg.dur * sr), len = Math.min(max, r.chunks.reduce((a, c) => a + c.length, 0));
  if (len < sr / 2) { set('ready'); render(); return hint(T('何も残りませんでした', 'Nothing was kept')); }
  const pcm = new Float32Array(len); let o = 0;
  for (const c of r.chunks) { if (o >= len) break; pcm.set(c.subarray(0, len - o), o); o += c.length; }
  try { fresh = await keep(pcm, sr, r.t0, r.tz, 'browser'); } catch { hint(T('保存できませんでした', 'Could not save')); }
  set('ready'); render(); afterTake();
}
// Raw PCM → softened edges → envelope → encoded once → filed.
async function keep(pcm, sr, id, tz, src) {          // src: which mic input recorded it, kept so device processing can be traced
  const len = pcm.length, fi = Math.round(sr * .015), fo = Math.round(sr * .04);   // soften the touch at the start and the cut at the end
  for (let i = 0; i < fi && i < len; i++) pcm[i] *= i / fi;
  for (let i = 0; i < fo && i < len; i++) pcm[len - 1 - i] *= i / fo;
  const audio = cfg.q === 'raw' ? KA.flac(pcm, sr, 24) : await KA.canOpus() ? await KA.opus(pcm, sr) : KA.flac(pcm, sr, 16);
  const take = { id, tz, dur: +(len / sr).toFixed(2), db: KA.envelope(pcm, sr), place: null, ...(src ? { src } : {}), ...(KF.analyse(pcm, sr) || {}) };
  await store.save(take, audio);
  takes.push(take); takes.sort((a, b) => a.id - b.id);
  return take;
}

/* ---------- native takes (Android) ---------- */
async function startNative() {
  fresh = null; lvl = 0; fix = null; note = ''; set('wait'); render();
  try { await REC().start({ seconds: cfg.dur }); }
  catch (e) { set('ready'); return hint(/denied/i.test(String(e?.message)) ? T('マイクが使えません', 'Microphone unavailable') : T('録れませんでした', 'Could not record')); }
  rec = { native: true, t0: Date.now(), to: setTimeout(() => finishNative(-1), cfg.dur * 1000 + 6000) };   // in case the "done" signal is lost
  set('rec'); grow();
}
async function finishNative(id) {
  const mine = !!rec?.native;
  if (mine) { clearTimeout(rec.to); rec = null; set('wait'); }
  await drain(mine ? id : null);
  if (mine || body.dataset.s === 'ready') { set('ready'); render(); if (mine) afterTake(); }
}
// Takes waiting in the native inbox (from the app, or from the tile while the app was closed) are encoded and filed here.
let draining = Promise.resolve();
const drain = freshId => (draining = draining.then(() => drainNow(freshId)));
async function drainNow(freshId) {
  const R = REC(); if (!R || !store) return;
  let list; try { list = (await R.inbox()).takes || []; } catch { return; }
  list.sort((a, b) => a.id - b.id);
  for (const m of list) {
    try {
      if (!takes.some(t => t.id === m.id)) {
        const { data } = await R.read({ id: m.id });
        const pcm = new Float32Array(await (await fetch('data:application/octet-stream;base64,' + data)).arrayBuffer());
        const t = await keep(pcm, m.sr, m.id, m.tz, m.source);
        if (m.id === freshId || (freshId === -1 && m === list[list.length - 1])) fresh = t;
      }
      await R.drop({ id: m.id });                         // only after it is safely filed
    } catch { hint(T('保存できませんでした', 'Could not save')); }
  }
}
// A touch on the dot while recording ends the take early; the chosen length stays the ceiling.
function endEarly() {
  if (!rec || rec.stopping || rec.halted || Date.now() - rec.t0 < 600) return;   // the second half of a double touch must not end the take it started
  rec.halted = true;
  const fl = page.querySelector('.pen .fill');
  if (fl) { const h = getComputedStyle(fl).height; fl.style.transition = 'none'; fl.style.height = h; }   // the stroke stops where the sound stopped
  if (rec.native) REC().stop().catch(() => {}); else stop();
}
$('#dot').onclick = () => body.dataset.s === 'rec' ? endEarly() : start();

/* ---------- the seal: 印 → 市 city → 町 neighborhood → 所 exact → 印 none. Only the chosen precision is stored. ---------- */
const pos = hi => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: hi, timeout: 15000, maximumAge: 120000 }) : no());
async function seal() {
  if (!fresh || sealing) return;                           // a second touch while locating must not skip a level
  const next = (lvl + 1) % 4;
  if (next && !fix) {                                     // one precise fix on the first touch; every later level reuses it
    if (!(await locOn())) return hint(T('位置情報がオフです', 'Location is off'), 8000, null, { l: T('オンにする', 'Turn on'), run: () => PLACE().settings({ of: 'location' }).catch(() => {}) });
    sealing = true; $('#seal')?.classList.add('busy'); hint('…', 0);
    try { const p = await pos(true); fix = { lat: p.coords.latitude, lon: p.coords.longitude, hi: true }; }
    catch (e) { return noFix(e); }
    finally { sealing = false; $('#seal')?.classList.remove('busy'); }
  }
  lvl = next;
  fresh.place = lvl ? { lat: +fix.lat.toFixed(PL[lvl].d), lon: +fix.lon.toFixed(PL[lvl].d), p: lvl } : null;
  try { await store.meta(fresh); } catch {}
  buzz(12);
  const b = $('#seal'); if (b) { b.firstElementChild.innerHTML = glyph(lvl); b.classList.toggle('on', !!lvl); }
  hint(lvl ? coord(fresh.place) : '', 0, fresh.place);
}
// With the phone's Location switch off, the web view never asks; it only times out. Ask the phone first (Android).
const PLACE = () => native('Place');
const locOn = async () => { try { return PLACE() ? (await PLACE().status()).on : true; } catch { return true; } };
function noFix(e) {
  if (e?.code === 1) return hint(T('位置情報が許可されていません', 'Location not allowed'), 8000, null,
    PLACE() ? { l: T('許可する', 'Allow'), run: () => PLACE().settings({ of: 'app' }).catch(() => {}) } : null);
  hint(T('場所が分かりません', 'Location unavailable'));
}
// Touching the paper puts the pin away: unstamped, it goes; stamped, it settles into the small red mark.
// Nothing is lost: a take without a stamp simply has no place, as if the pin had been ignored.
function settle() {
  if (!fresh || sealing) return;
  const t = fresh, s = $('#seal'); fresh = null;
  if (s) { if (t.place) s.outerHTML = markHTML(t); else s.remove(); }
  page.querySelector('.col.fresh')?.classList.remove('fresh');
  hint('', 0);
}
/* A stamped mark: a touch shows where in the caption. On Android the caption then reads "Open map" and takes the touch;
   a second touch on the mark does the same, for whoever reaches for it there. */
let shown = null;
function showPlace(id) {
  const t = takes.find(x => x.id === id); if (!t?.place) return;
  if (MAP && shown?.id === id && Date.now() - shown.t < 5000) { shown = null; return openMap(t.place); }
  shown = { id, t: Date.now() };
  hint(coord(t.place), 5000, t.place);
}

/* ---------- yamabiko: never asks for location; listens only if already allowed ---------- */
const far = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742e3 * Math.asin(Math.sqrt(x)); };
async function listen() {
  const tk = dk(Date.now()), placed = takes.filter(t => t.place && dk(+when(t)) !== tk);
  if (!placed.length || !navigator.permissions) return;
  try {
    if ((await navigator.permissions.query({ name: 'geolocation' })).state !== 'granted') return;
    const p = await pos(false), here = { lat: p.coords.latitude, lon: p.coords.longitude };
    echoes = placed.filter(t => far(t.place, here) < PL[t.place.p].r).slice(-3).reverse();
    if (body.dataset.s === 'ready') render();
  } catch {}
}

/* ---------- touch: tap to listen, slow press to let a stroke fade away ---------- */
/* ---------- listening: a soft start, a soft stop, a playhead that follows the stroke ----------
   Takes are short, so each is decoded whole and played through Web Audio: the length is exact, a jump lands at once,
   and every stop can fade. An <audio> element is only the fallback (it can misreport length and drop seeks on Android). */
let actx;
const stillQ = matchMedia('(prefers-reduced-motion: reduce)'); let still = stillQ.matches; stillQ.addEventListener?.('change', e => still = e.matches);
// Wake the audio context inside a real gesture (iOS needs this), before any play or scrub asks for it.
addEventListener('pointerup', () => { try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch {} }, { capture: true });
const ramp = (g, to, s) => { const n = actx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(to, n + s); };

function webAudioVoice(buf) {           // exact: position comes from the audio clock
  const g = actx.createGain(); g.gain.value = 0; g.connect(actx.destination);
  const v = { src: null, t0: 0, live: false, g };
  const startAt = sec => {
    if (v.src) { const old = v.src; old.onended = null; try { old.stop(actx.currentTime + .02); } catch {} }
    const src = v.src = actx.createBufferSource(); src.buffer = buf; src.connect(g);
    sec = Math.max(0, Math.min(buf.duration - .001, sec)); v.t0 = actx.currentTime - sec; v.live = true;
    src.onended = () => { if (v.src === src) { v.live = false; v.onend?.(); } };
    src.start(0, sec); ramp(g, 1, .03);
    // and ease out over the last 50 ms, so even a take cut mid-sound (most imports over 30 s) ends without a click
    const end = actx.currentTime + (buf.duration - sec);
    if (buf.duration - sec > .12) { g.gain.setValueAtTime(1, end - .05); g.gain.linearRampToValueAtTime(0, end); }
  };
  return Object.assign(v, {
    len: () => buf.duration,
    pos: () => v.live ? Math.min(buf.duration, actx.currentTime - v.t0) : buf.duration,
    playing: () => v.live,
    start: startAt, seek: startAt,
    halt(fade) { if (!v.src) return; const src = v.src; v.src = null; v.live = false; src.onended = null; ramp(g, 0, fade); try { src.stop(actx.currentTime + fade + .02); } catch {} setTimeout(() => g.disconnect(), (fade + .1) * 1000); },
  });
}
function elementVoice(blob, t) {         // fallback
  const url = URL.createObjectURL(blob), a = new Audio(url), v = {};
  const len = () => Number.isFinite(a.duration) && a.duration > 0 ? a.duration : t.dur;
  a.onended = () => v.onend?.();
  return Object.assign(v, {
    len, pos: () => a.currentTime, playing: () => !a.paused && !a.ended,
    start: sec => a.play().then(() => { if (sec) try { a.currentTime = sec; } catch {} }),
    seek: sec => { try { a.currentTime = Math.min(len() - .05, sec); } catch {} if (a.paused || a.ended) a.play().catch(() => {}); },
    halt(fade) {
      const v0 = a.volume, t0 = performance.now();
      const f = () => { const k = (performance.now() - t0) / (fade * 1000); if (k >= 1 || a.paused) { a.pause(); URL.revokeObjectURL(url); return; } try { a.volume = v0 * (1 - k); } catch {} requestAnimationFrame(f); };
      f();
    },
  });
}

async function play(id, el, from = 0) {
  const same = playing?.id === id; stopPlay(); if (same && !from) return;
  const t = takes.find(x => x.id === id); if (!t) return;
  const ph = document.createElement('span'); ph.className = 'ph ' + cfg.ph; if (cfg.ph !== 'reveal') el.append(ph);
  const me = playing = { id, ph, el, u: from };
  let blob; try { blob = await store.audio(t); } catch { stopPlay(); return hint(T('音が見つかりません', 'The sound file is missing')); }
  if (playing !== me) return;
  let v = null;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') await actx.resume();
    const buf = await new Promise((ok, no) => blob.arrayBuffer().then(ab => { const p = actx.decodeAudioData(ab, ok, no); p?.catch?.(no); }, no));
    if (actx.state === 'running') v = webAudioVoice(buf);
  } catch {}
  if (playing !== me) return;
  v ||= elementVoice(blob, t); me.v = v;
  // Follow the spine of the stroke, not the middle of the column: Ink sways and leans a little.
  const h = el.clientHeight, sc = el.classList.contains('gs') ? S * .5 : S, small = zoom === 'year' || el.classList.contains('gs');
  const ax = cfg.brush === 'ink' ? KB.axis(t, sc, inkOpts(small)) : KX.keys.includes(cfg.brush) ? KX.axis(cfg.brush, lift(t), sc, SIZE[cfg.size], cfg.sens) : () => 0;
  const art = me.art = el.querySelector('svg,img'), off = art ? art.getBoundingClientRect().top - el.getBoundingClientRect().top : 0;
  me.dim = .25;
  me.at = u => {
    me.u = u;
    if (cfg.ph === 'reveal') { if (art) { const y = (u * h - off).toFixed(1), m = `linear-gradient(to bottom,#000 ${y}px,rgba(0,0,0,${me.dim.toFixed(3)}) ${y}px)`; art.style.webkitMaskImage = art.style.maskImage = m; } }
    else ph.style.transform = `translate(${ax(u).toFixed(2)}px, ${(u * h).toFixed(2)}px)`;
  };
  const step = () => {
    if (playing !== me) return;
    if (!me.drag && !me.ended) me.at(Math.min(1, v.pos() / v.len()));
    requestAnimationFrame(step);
  };
  v.onend = () => {                       // reached the end: settle the playhead there, then let it go
    if (playing !== me) return; me.ended = true; me.at(1);
    if (cfg.ph !== 'reveal') { ph.style.transition = 'opacity .6s'; ph.classList.add('done'); }
    me.end = setTimeout(() => playing === me && stopPlay(), 700);
  };
  me.at(from);
  try { await v.start(from * v.len()); } catch { stopPlay(); return hint(T('この形式は再生できません', 'This format cannot play here')); }
  requestAnimationFrame(step);
}
function stopPlay() {
  if (!playing) return; const p = playing; playing = null; clearTimeout(p.end);
  p.v?.halt(.3);
  p.ph.classList.add('done'); setTimeout(() => p.ph.remove(), 600);
  const art = p.art;
  if (art && (art.style.maskImage || art.style.webkitMaskImage)) {     // Reveal: the unplayed part inks back in
    const d0 = p.dim, t0 = performance.now();
    const f = () => { const k = still ? 1 : Math.min(1, (performance.now() - t0) / 600); p.dim = d0 + (1 - d0) * (1 - (1 - k) ** 2); p.at(p.u);
      if (k < 1) requestAnimationFrame(f); else art.style.maskImage = art.style.webkitMaskImage = ''; };
    requestAnimationFrame(f);
  }
}
/* Scrub: drag along a stroke to move through it, anywhere, even past where it last stopped. */
function scrub(el, id, y) {
  const r = el.getBoundingClientRect(), u = Math.max(0, Math.min(1, (y - r.top) / r.height));
  const p = playing;
  if (p?.id !== id || !p.v) { if (p?.id !== id) play(id, el, u || .001); else if (p) p.from = u; return; }
  p.drag = true; p.at(u);
  if (p.ended) { p.ended = false; clearTimeout(p.end); p.ph.classList.remove('done'); p.ph.style.transition = ''; }
  clearTimeout(p.seekT); p.seekT = setTimeout(() => { if (playing === p) p.v.seek(u * p.v.len()); }, 30);
}
async function erase(id) {
  const t = takes.find(x => x.id === id); if (!t) return;
  try { await store.remove(t); } catch { return cancel(); }
  takes = takes.filter(t => t.id !== id); echoes = echoes.filter(t => t.id !== id); if (fresh?.id === id) fresh = null;
  buzz(20); render();
}
function cancel() { if (!hold) return; const s = hold.svg; if (hold.scrub && playing?.id === hold.id) playing.drag = false;   // a scrub the browser took over must not freeze the playhead
  hold = null; if (!s) return; s.style.transition = 'opacity .5s'; s.style.opacity = ''; setTimeout(() => s.style.transition = '', 500); }
// A second finger means a pinch: whatever the first finger began (tap, scrub, slow erase) is not meant.
const fingers = new Set();
addEventListener('pointerdown', e => { fingers.add(e.pointerId); if (fingers.size > 1 && hold) { const s = hold.scrub, id = hold.id; cancel(); if (s && playing?.id === id) stopPlay(); } }, { capture: true });
['pointerup', 'pointercancel'].forEach(k => addEventListener(k, e => fingers.delete(e.pointerId), { capture: false }));
page.addEventListener('pointerdown', e => {
  if (zoom === 'year' || fingers.size > 1) return;
  const el = e.target.closest('[data-id]'); if (!el || body.dataset.s !== 'ready') return;
  const h = { el, svg: el.querySelector('svg,img'), id: +el.dataset.id, x: e.clientX, y: e.clientY, t: performance.now(), can: el.classList.contains('sk'), told: false };
  hold = h;
  const tick = () => {
    if (hold !== h || h.scrub) return;
    const p = (performance.now() - h.t - 350) / 1600;
    if (h.can && p > 0) {
      if (!h.told && !kv.get('held')) { h.told = true; kv.set('held', 1); hint(T('押し続けると、消えていきます', 'Keep holding and it fades away'), 4000); }
      if (h.svg) h.svg.style.opacity = Math.max(0, 1 - p);
    }
    if (h.can && p >= 1) { hold = null; return erase(h.id); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
page.addEventListener('pointermove', e => {
  if (!hold) return;
  const dx = e.clientX - hold.x, dy = e.clientY - hold.y;
  if (hold.scrub || (hold.can && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.5)) {
    if (!hold.scrub) { hold.scrub = true; if (hold.svg) { hold.svg.style.transition = ''; hold.svg.style.opacity = ''; } }
    return scrub(hold.el, hold.id, e.clientY);
  }
  if (Math.hypot(dx, dy) > 10) cancel();
});
page.addEventListener('pointercancel', cancel);
addEventListener('pointerup', () => { if (!hold) return; const h = hold; hold = null; if (h.scrub) { if (playing?.id === h.id) playing.drag = false; return; } if (performance.now() - h.t < 350) play(h.id, h.el); else { hold = h; cancel(); } });
page.addEventListener('keydown', e => {
  const el = e.target.closest('.sk[data-id]'); if (!el) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(+el.dataset.id, el); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {     // keyboard scrub: a twentieth of the stroke per press
    e.preventDefault(); const id = +el.dataset.id, r = el.getBoundingClientRect();
    const u = Math.max(0, Math.min(.98, (playing?.id === id ? playing.u : 0) + (e.key === 'ArrowDown' ? .05 : -.05)));
    scrub(el, id, r.top + u * r.height); setTimeout(() => { if (playing?.id === id) playing.drag = false; }, 60);
  }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); el.nextElementSibling?.click(); }
});
page.addEventListener('contextmenu', e => e.preventDefault());
let armed = null, downOn = null;
page.addEventListener('pointerdown', e => downOn = e.target, { capture: true });
const blank = el => !el?.closest?.('#seal,[data-id],[data-place],[data-erase],.col > i');
page.addEventListener('click', e => {
  if (zoom === 'year') { const s = e.target.closest('.sk[data-id]'); if (s) return setZoom('day', s.dataset.id); if (e.target.closest('i')?.textContent) return setZoom('day'); return; }
  if (e.target.closest('.col:not(.pen) > i')?.textContent) return setZoom('year');
  if (e.target.closest('#seal')) return seal();
  if (blank(e.target) && blank(downOn) && body.dataset.s === 'ready') return settle();   // a drag that began on a stroke is not a touch on the paper
  const mk = e.target.closest('[data-place]'); if (mk) return showPlace(+mk.dataset.place);
  const x = e.target.closest('[data-erase]'); if (!x || body.dataset.s !== 'ready') return;
  const id = +x.dataset.erase;
  if (armed?.id === id && Date.now() - armed.t < 5000) { armed = null; return erase(id); }
  armed = { id, t: Date.now() }; hint(T('もう一度押すと消えます', 'Press again to erase'), 5000);
});

/* ---------- settings ---------- */
const sheet = $('#sheet');
function words() {
  document.documentElement.lang = cfg.lang;
  $$('[data-t]').forEach(x => { const [j, e] = x.dataset.t.split('|'); x.textContent = T(j, e); });
  $('#cfg').setAttribute('aria-label', T('設定', 'Settings')); $('#close').setAttribute('aria-label', T('閉じる', 'Close'));
  dotLabel();
  const k = numOf() === 'kanji', N = { 15: '十五', 30: '三十' };
  $$('#pick button').forEach(b => b.textContent = k ? N[b.dataset.u] : b.dataset.u + 's');
}
const numOf = () => cfg.num || (cfg.lang === 'ja' ? 'kanji' : 'arabic');
async function paint() {
  const opus = await KA.canOpus();
  $$('.chips').forEach(c => c.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(c.dataset.k === 'num' ? numOf() : cfg[c.dataset.k]) === b.dataset.v)));
  const ob = $('[data-k="fmt"] [data-v="opus"]'); ob.disabled = !opus; if (!opus && cfg.fmt === 'opus') cfg.fmt = 'orig';
  $('#q-note').textContent = cfg.q === 'raw' ? 'FLAC 24-bit · 48 kHz' : opus ? 'Opus 96 kbps · 48 kHz' : 'FLAC 16-bit · 48 kHz';
  const W = {
    idb: [T('このブラウザ', 'This browser'), T('ブラウザのデータを消すと失われます。\n下の「写しを保存」で控えを。', 'Clearing browser data erases them.\nSave a copy below to keep them.')],
    fs: Store.platform === 'ios'
      ? [T('ファイル App ›「この iPhone 内」› 聞き書き', 'Files app › On My iPhone › 聞き書き'), T('普通のファイルです。\nアプリを削除すると、これも消えます。', 'Ordinary files.\nDeleting the app deletes them too.')]
      : [T('アプリ内', 'This app'), T('フォルダを選ぶと、録音は普通のファイルになり、アプリを消しても残ります。', 'In a folder you choose, recordings become ordinary files that outlive the app.')],
    saf: [store?.name || '', T('このフォルダの中身は、あなたのものです。\nSyncthing などで同期できます。', 'These files are yours.\nSync them with Syncthing or anything else.')],
  }[store?.kind] || ['', ''];
  $('#where').textContent = W[0]; $('#where-note').textContent = W[1];
  const pb = $('#pick-folder'); pb.hidden = !Store.canPick();
  if (!pb.disabled) pb.textContent = store?.kind === 'saf' ? T('フォルダを変える', 'Change folder') : T('フォルダを選ぶ', 'Choose a folder');
  const FN = {
    orig: T('録ったときのまま(Opus か FLAC)。音は一切変わりません。', 'Each recording as it was saved (Opus or FLAC).'),
    opus: T('Opus 96 kbps。小さく、多くの機器で再生できます。原音で録ったものは圧縮されます。', 'Opus, 96 kbps: small and widely playable. Lossless recordings become compressed.'),
    flac: T('FLAC 24 bit。劣化なし。Opus で録ったものは、音質はそのままでファイルが大きくなります。', 'FLAC, 24-bit: lossless. Standard recordings keep their Opus quality in a bigger file.'),
    wav: T('WAV 24 bit。どこでも開けますが、いちばん大きくなります。', 'WAV, 24-bit: opens anywhere, largest files. Standard recordings keep their Opus quality.'),
  };
  $('#fmt-note').textContent = FN[cfg.fmt] || '';
  previews();
  $('#pv-note').textContent = takes.length ? T('最新の録音で描いています。', 'Drawn with your latest recording.') : T('見本の音で描いています。', 'Drawn with a sample sound.');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  $('#use').textContent = `${takes.length} ${T('録音', takes.length === 1 ? 'recording' : 'recordings')}` + (est?.usage ? ` · ${(est.usage / 1048576).toFixed(1)} MB` : '');
}
// Each brush tile shows the most recent take (or a short sample) in that brush, at the current size and sensitivity.
// Always at one scale: the take is fitted to 15 s, so the tile width answers only to Thin / Medium / Bold. (It used to
// scale with the take's length: after a 5 s take the same Bold drew six times as wide as after a 30 s one.)
const SAMPLE = (() => { const db = []; for (let i = 0; i < 150; i++) db.push(Math.round(-50 + 34 * Math.exp(-(((i % 40) - 12) ** 2) / 30) + (i % 7) - 3)); return { id: 1, tz: 0, dur: 15, db }; })();
const PV = 15;
const fitted = t => {                                       // the take's loudness stretched or squeezed to PV seconds at 10/s
  const db = t.db || [], n = db.length, m = PV * 10;
  if (n < 2) return { ...t, dur: PV };
  const out = Array.from({ length: m }, (_, i) => { const x = i * (n - 1) / (m - 1), j = Math.floor(x), f = x - j; return db[j] + ((db[j + 1] ?? db[j]) - db[j]) * f; });
  return { id: t.id + 1, tz: t.tz, dur: PV, db: out };      // a different id: never shares a cached drawing with the page
};
function previews() {
  const t = fitted(takes[takes.length - 1] || SAMPLE), S = 68 / PV, keep = cfg.brush;
  $$('.brushes button').forEach(b => { cfg.brush = b.dataset.v; b.querySelector('.pv').innerHTML = stroke(t, S, true); });
  cfg.brush = keep;
}
function openSheet() { if (body.dataset.s !== 'ready') return; stopPlay(); sheet.hidden = false; sheet.scrollTop = 0; paint(); history.pushState({ sheet: 1 }, ''); $('#close').focus({ preventScroll: true }); }
function closeSheet(fromPop) {
  if (sheet.hidden || sheet.classList.contains('out')) return;
  if (!fromPop && history.state?.sheet) history.back();
  const done = () => { sheet.classList.remove('out'); sheet.hidden = true; $('#cfg').focus(); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  sheet.classList.add('out'); setTimeout(done, 300);
}
addEventListener('popstate', () => closeSheet(true));        // a browser's back closes the sheet
// Android back (MainActivity asks here first): close what is open, nearest first. false = nothing to close, the app goes back.
window.__back = () => {
  if (!sheet.hidden) { closeSheet(); return true; }
  if (body.dataset.s !== 'ready') return false;               // mid-take: a native take carries on in the background
  if (fresh && $('#seal')) { settle(); return true; }
  if (zoom === 'year') { setZoom('day'); return true; }
  return false;
};
$('#cfg').onclick = openSheet;
$('#close').onclick = () => closeSheet();
sheet.addEventListener('click', e => {
  const b = e.target.closest('.chips button'); if (!b || b.disabled) return;
  const k = b.closest('.chips').dataset.k, v = k === 'sens' ? +b.dataset.v : b.dataset.v;
  cfg[k] = v; kv.set(k, v);
  if (k === 'lang' || k === 'num') words();
  if (['paper', 'tone', 'space', 'size'].includes(k)) look();
  if (['lang', 'sens', 'brush', 'size', 'space', 'paper', 'tone'].includes(k)) render();
  paint();
});

/* ---------- export: one archive, audio + index. Location only where you stamped it. ---------- */
const stamp = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
async function exportAll() {
  if (!takes.length) return hint(T('まだ何もありません', 'Nothing to export yet'));
  const btn = $('#export'); btn.disabled = true;
  try {
    const files = [], index = [];
    for (let i = 0; i < takes.length; i++) {
      const t = takes[i]; btn.textContent = `${i + 1} / ${takes.length}`;
      let blob = await store.audio(t);
      if (cfg.fmt !== 'orig' && KA.EXT[t.type] !== cfg.fmt) { const { pcm, sr } = await KA.decode(blob); blob = await KA.FORMATS[cfg.fmt].enc(pcm, sr); }
      const name = `audio/${t.base}.${KA.EXT[blob.type] || 'bin'}`;   // same names as in the folder (FORMAT.md)
      files.push({ name, data: new Uint8Array(await blob.arrayBuffer()), when: when(t) });   // dated when it was recorded
      index.push({ id: t.id, tz: tzOf(t), date: new Date(t.id).toISOString(), dur: t.dur, db: t.db, place: cfg.places === 'in' ? t.place : null, file: name, type: blob.type, ...(t.src ? { src: t.src } : {}), ...(t.lk ? { lk: t.lk, sf: t.sf, at: t.at, bc: t.bc } : {}) });
    }
    // the index is dated with the newest recording, never the moment of export
    files.unshift({ name: 'kikigaki.json', data: new TextEncoder().encode(JSON.stringify({ app: 'kikigaki', version: 1, takes: index }, null, 1)), when: files.reduce((a, f) => f.when > a ? f.when : a, files[0].when) });
    await save(KA.zip(files), `kikigaki-${stamp(new Date()).slice(0, 10)}.zip`);
    hint(T('書き出しました', 'Exported'));
  } catch (e) { hint(T('書き出せませんでした', 'Export failed')); console.error(e); }
  btn.disabled = false; words(); paint();
}
async function save(blob, name) {
  const F = native('Filesystem'), Sh = native('Share');
  if (F && Sh) {                                            // app: write to cache in chunks, then hand to the share sheet
    const buf = new Uint8Array(await blob.arrayBuffer()), step = 3 * 1024 * 1024; let first = true;
    for (let i = 0; i < buf.length || first; i += step) {
      let s = ''; const part = buf.subarray(i, i + step);
      for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode.apply(null, part.subarray(j, j + 0x8000));
      await (first ? F.writeFile : F.appendFile)({ path: name, data: btoa(s), directory: 'CACHE' }); first = false;
    }
    const { uri } = await F.getUri({ path: name, directory: 'CACHE' });
    await Sh.share({ title: name, files: [uri] });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// Any audio file becomes one take: encoded the same way as a recording (per Sound quality), up to its first 30 seconds,
// dated from when the file was made. The same file imported twice is only kept once.
async function importAudio(file) {
  const { pcm, sr } = await KA.decode(file);
  if (pcm.length < sr / 2) throw new Error('too short');
  const max = 30 * sr, cut = pcm.length > max, part = cut ? pcm.slice(0, max) : pcm;
  const id = Math.round((file.lastModified || Date.now()) - pcm.length / sr * 1000);   // a recorder saves the file when it stops
  if (takes.some(t => Math.abs(t.id - id) < 1000)) return 'dup';
  await keep(part, sr, id, -new Date(id).getTimezoneOffset());
  return cut ? 'cut' : 'ok';
}
async function importFiles(files) {
  const btn = $('#import'); btn.disabled = true;
  let n = 0, cut = 0, bad = 0, i = 0;
  for (const f of files) {
    btn.textContent = files.length > 1 ? `${++i} / ${files.length}` : '…';
    try {
      const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) n += await importFile(f);          // "PK": a Kikigaki export
      else { const r = await importAudio(f); if (r !== 'dup') n++; if (r === 'cut') cut++; }
    } catch { bad++; }
  }
  btn.disabled = false; words(); render(); paint();
  hint(cfg.lang === 'en'
    ? `Imported ${n}` + (cut ? ` · ${cut} kept to the first 30 s` : '') + (bad ? ` · ${bad} could not be read` : '')
    : `${K(Math.min(n, 99))}録を読み込みました` + (cut ? `・${K(Math.min(cut, 99))}つは最初の三十秒まで` : '') + (bad ? `・${K(Math.min(bad, 99))}つは読めませんでした` : ''), 6000);
}
async function importFile(file) {
  {
    const z = KA.unzip(await file.arrayBuffer()), meta = JSON.parse(new TextDecoder().decode(z['kikigaki.json']));
    if (meta.app !== 'kikigaki') throw 0;
    const have = new Set(takes.map(t => t.id)); let n = 0;
    for (const m of meta.takes) {
      if (have.has(m.id) || !z[m.file]) continue;
      const t = { id: m.id, tz: m.tz, dur: m.dur, db: m.db, place: m.place || null, ...(typeof m.src === 'string' ? { src: m.src.slice(0, 32) } : {}), ...(m.lk ? { lk: m.lk, sf: m.sf, at: m.at, bc: m.bc } : {}) };
      await store.save(t, new Blob([z[m.file]], { type: m.type })); takes.push(t); n++;
    }
    takes.sort((a, b) => a.id - b.id);
    return n;
  }
}
$('#pick-folder').onclick = async () => {
  const b = $('#pick-folder'); if (b.disabled) return;
  b.disabled = true;
  try {
    const to = await Store.pick(store, takes, (i, n) => b.textContent = `${i} / ${n}`);
    if (to) { store = to; await load(); render(); hint(T('フォルダに移しました', 'Moved to the folder')); }
  } catch (e) { if (!/cancel/i.test(String(e?.message || e))) hint(T('移せませんでした。元のままです', 'Could not move. Nothing changed')); }
  b.disabled = false; paint();
};
$('#export').onclick = exportAll;
// Android: the system document picker, opening at Recordings (a web file input offers Camera and Photos first).
$('#import').onclick = async () => {
  const Fo = Store.platform === 'android' && window.Capacitor?.Plugins?.Folder;
  if (!Fo?.pickFiles) return $('#file').click();
  let r; try { r = await Fo.pickFiles(); } catch { return; }      // cancelled
  const fs = (r.files || []).filter(f => f.data).map(f => {
    const b = atob(f.data), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new File([u], f.name, { type: f.type && f.type !== 'null' ? f.type : '', lastModified: f.lastModified || Date.now() });
  });
  if (fs.length) importFiles(fs); else if (r.files?.length) hint(T('読み込めませんでした', 'Could not read those files'));
};
$('#file').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importFiles(fs); };

/* ---------- life ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopPlay(); if (!rec?.native) stop(); return; }   // a native take carries on with the screen off
  if (body.dataset.s === 'ready') drain().then(() => { render(); listen(); });
});
addEventListener('resize', () => { if (body.dataset.s === 'ready') render(); });
async function load() { takes = (await store.list()).sort((a, b) => a.id - b.id); }
(async () => {
  look(); words(); mark();
  try {
    store = await Store.open();
    await Store.adopt(store);
    await load();
    if (REC()) { REC().setDuration({ seconds: cfg.dur }); REC().addListener('done', e => finishNative(e.id)); await drain(); }
    if (Store.wasLost()) hint(T('フォルダが見つかりません。アプリの中に保存します', 'Folder not found. Saving inside the app'), 6000);
  } catch { hint(T('保存できない環境です', 'Storage unavailable here'), 0); }
  render(); listen();
})();
// the Details fold stays as you left it
{ const m = $('.more'); if (m) { m.open = !!kv.get('more', 0); m.addEventListener('toggle', () => kv.set('more', m.open ? 1 : 0)); } }
