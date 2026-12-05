// 聞き書き — where takes live. The files are the database.
//
// Each take is two ordinary files side by side:
//   2026-11-07_080000_15s.opus   the sound
//   2026-11-07_080000_15s.json   its sidecar: {app, v, id, tz, dur, type, audio, place, db}
// The audio is written first and the sidecar last, so a take only exists once it is whole.
// A sidecar whose audio has not arrived yet (e.g. mid-sync) is skipped until it has.
//
// Backends
//   idb  web browsers: IndexedDB (records hold the audio blob)
//   fs   app storage via Capacitor Filesystem: Android private files (no backup), iOS Documents (shown in the Files app)
//   saf  Android: a folder the person chose (Storage Access Framework, native Folder plugin). Survives uninstall.
'use strict';
const Store = (() => {
const cap = window.Capacitor, isNative = !!cap?.isNativePlatform?.(), platform = isNative ? cap.getPlatform() : 'web';
const P = n => isNative ? cap.Plugins?.[n] : null;
const ROOT = 'Kikigaki';

const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const fromB64 = async (b64, type) => new Blob([await (await fetch('data:application/octet-stream;base64,' + b64)).blob()], { type });
const extOf = type => KA.EXT[type] || 'bin';
const sidecar = t => JSON.stringify({ app: 'kikigaki', v: 1, id: t.id, tz: t.tz, dur: t.dur, type: t.type, audio: t.file, place: t.place || null, db: t.db, ...(t.src ? { src: t.src } : {}), ...(t.lk ? { lk: t.lk, sf: t.sf, at: t.at, bc: t.bc } : {}) });
const strip = t => { const { audio, ...m } = t; return m; };
const z = n => String(n).padStart(2, '0');
// Named by the wall-clock time where it was recorded: 2026-11-07_080000_15s
const baseOf = t => { const u = new Date(t.id + (t.tz ?? -new Date(t.id).getTimezoneOffset()) * 60000); return `${u.getUTCFullYear()}-${z(u.getUTCMonth() + 1)}-${z(u.getUTCDate())}_${z(u.getUTCHours())}${z(u.getUTCMinutes())}${z(u.getUTCSeconds())}_${Math.round(t.dur)}s`; };
const named = t => { if (!t.base) t.base = baseOf(t); if (!t.db && t.env) { t.db = t.env.map(v => Math.round(v * 46 - 58)); delete t.env; } if (!t.type) t.type = t.audio?.type || ''; return t; };

/* ---------- web: IndexedDB ---------- */
function idb() {
  const db = new Promise((ok, no) => { const r = indexedDB.open('kikigaki', 1); r.onupgradeneeded = () => r.result.createObjectStore('takes', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('takes', mode), r = f(t.objectStore('takes')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  return {
    kind: 'idb',
    list: async () => (await tx('readonly', s => s.getAll())).map(named),
    audio: async t => t.audio,
    save: async (t, blob) => { named(t); t.audio = blob; t.type = blob.type; t.file = t.base + '.' + extOf(blob.type); await tx('readwrite', s => s.put(t)); navigator.storage?.persist?.(); },
    meta: t => tx('readwrite', s => s.put(t)),
    remove: t => tx('readwrite', s => s.delete(t.id)),
    clear: () => tx('readwrite', s => s.clear()),
  };
}

/* ---------- files, whatever holds them ---------- */
function files(kind, ops, name) {
  return {
    kind, name,
    async list() {
      const names = await ops.names(), have = new Set(names), side = names.filter(n => n.endsWith('.json'));
      const texts = await ops.readTexts(side), out = [];
      for (const n of side) {
        try {
          const m = JSON.parse(texts[n]);
          if (m.app !== 'kikigaki' || !have.has(m.audio)) continue;
          out.push({ id: m.id, tz: m.tz, dur: m.dur, db: m.db, place: m.place || null, type: m.type, file: m.audio, base: n.slice(0, -5), ...(typeof m.src === 'string' ? { src: m.src.slice(0, 32) } : {}), ...(m.lk ? { lk: m.lk, sf: m.sf, at: m.at, bc: m.bc } : {}) });
        } catch {}
      }
      return out;
    },
    async audio(t) { return fromB64(await ops.readB64(t.file), t.type); },
    async save(t, blob) {
      named(t); t.type = blob.type;
      t.file = t.base + '.' + extOf(blob.type);
      await ops.writeB64(t.file, await toB64(blob));        // sound first …
      await ops.writeText(t.base + '.json', sidecar(t));      // … then the sidecar makes it real
    },
    meta: t => ops.writeText(t.base + '.json', sidecar(t)),
    async remove(t) { await ops.rm(t.base + '.json'); await ops.rm(t.file).catch(() => {}); },
  };
}

function appFiles() {                                         // Capacitor Filesystem
  const F = P('Filesystem'), dir = platform === 'ios' ? 'DOCUMENTS' : 'DATA', at = n => ({ path: `${ROOT}/${n}`, directory: dir });
  let made = false;
  const mk = async () => { if (made) return; try { await F.mkdir({ path: ROOT, directory: dir, recursive: true }); } catch {} made = true; };
  return files('fs', {
    async names() { await mk(); const r = await F.readdir({ path: ROOT, directory: dir }); return r.files.map(f => typeof f === 'string' ? f : f.name); },
    async readTexts(ns) { const o = {}; await Promise.all(ns.map(async n => { try { o[n] = (await F.readFile({ ...at(n), encoding: 'utf8' })).data; } catch {} })); return o; },
    readB64: async n => (await F.readFile(at(n))).data,
    writeB64: async (n, d) => { await mk(); await F.writeFile({ ...at(n), data: d }); },
    writeText: async (n, s) => { await mk(); await F.writeFile({ ...at(n), data: s, encoding: 'utf8' }); },
    rm: n => F.deleteFile(at(n)),
  });
}

function folder(name) {                                       // Android: the person's own folder
  const Fo = P('Folder');
  return files('saf', {
    names: async () => (await Fo.list()).names,
    readTexts: async ns => (await Fo.readTexts({ names: ns })).texts,
    readB64: async n => (await Fo.read({ name: n })).data,
    writeB64: (n, d) => Fo.write({ name: n, data: d }),
    writeText: (n, s) => Fo.write({ name: n, data: s, text: true }),
    rm: n => Fo.remove({ name: n }),
  }, name);
}

/* ---------- choosing and moving ---------- */
const kv = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
let lost = false;
async function open() {
  if (!isNative) return idb();
  if (platform === 'android' && kv.get('store') === 'saf' && P('Folder')) {
    try { const r = await P('Folder').current(); if (r.name) return folder(r.name); } catch {}
    lost = true; kv.set('store', null);                       // folder gone or permission revoked: fall back, say so
  }
  return appFiles();
}
async function move(from, to, takes, step) {                   // copy everything, verify, only then delete the originals
  for (let i = 0; i < takes.length; i++) { step?.(i + 1, takes.length); const t = takes[i]; await to.save(strip({ ...t }), await from.audio(t)); }
  const there = new Set((await to.list()).map(t => t.id));
  if (!takes.every(t => there.has(t.id))) throw new Error('copy incomplete');
  for (const t of takes) await from.remove(t).catch(() => {});
}
async function pick(current, takes, step) {
  const Fo = P('Folder'); if (!Fo) return null;
  const r = await Fo.pick();                                   // throws if cancelled
  const to = folder(r.name);
  if (current.kind === 'fs') await move(current, to, takes, step);   // switching between two folders moves nothing: they are your files
  kv.set('store', 'saf');
  return to;
}
// A native build that once kept takes in IndexedDB (older test builds) moves them to files once.
async function adopt(store) {
  if (!isNative) return;
  try { const old = idb(), t = await old.list(); if (!t.length) return; await move(old, store, t); await old.clear(); } catch {}
}

return { open, pick, adopt, platform, isNative, canPick: () => platform === 'android' && !!P('Folder'), wasLost: () => lost };
})();
