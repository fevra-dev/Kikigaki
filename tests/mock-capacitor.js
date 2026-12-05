// Test double for the Capacitor bridge: Filesystem, Folder (SAF), Share, Haptics, KeepAwake.
// State lives in localStorage so it survives reloads. Set localStorage.__platform to 'android' or 'ios'.
(() => {
  const K = '__mock', load = () => JSON.parse(localStorage.getItem(K) || '{"fs":{},"saf":{},"folder":null,"shared":[]}'), save = s => localStorage.setItem(K, JSON.stringify(s));
  const b64 = s => btoa(unescape(encodeURIComponent(s))), txt = b => decodeURIComponent(escape(atob(b)));
  const platform = localStorage.getItem('__platform') || 'android';
  const key = o => o.directory + ':' + o.path;
  const Filesystem = {
    async mkdir() {},
    async readdir({ path, directory }) { const s = load(), p = directory + ':' + path + '/'; return { files: Object.keys(s.fs).filter(k => k.startsWith(p)).map(k => ({ name: k.slice(p.length) })) }; },
    async readFile(o) { const v = load().fs[key(o)]; if (v == null) throw new Error('missing'); return { data: o.encoding ? txt(v) : v }; },
    async writeFile(o) { const s = load(); s.fs[key(o)] = o.encoding ? b64(o.data) : o.data; save(s); return { uri: 'file:///' + key(o) }; },
    async appendFile(o) { const s = load(); s.fs[key(o)] = btoa(atob(s.fs[key(o)] || '') + atob(o.data)); save(s); },
    async deleteFile(o) { const s = load(); if (!(key(o) in s.fs)) throw new Error('missing'); delete s.fs[key(o)]; save(s); },
    async getUri(o) { return { uri: 'file:///' + key(o) }; },
  };
  const Folder = {
    async current() { const s = load(); return { name: s.folder }; },
    async pick() { if (window.__cancelPick) throw new Error('cancelled'); const s = load(); s.folder = 'Kikigaki Takes'; save(s); return { name: s.folder }; },
    async forget() { const s = load(); s.folder = null; save(s); },
    async list() { return { names: Object.keys(load().saf) }; },
    async readTexts({ names }) { const s = load(), t = {}; for (const n of names) if (s.saf[n] != null) t[n] = txt(s.saf[n]); return { texts: t }; },
    async read({ name }) { const v = load().saf[name]; if (v == null) throw new Error('missing'); return { data: v }; },
    async write({ name, data, text }) { const s = load(); s.saf[name] = text ? b64(data) : data; save(s); },
    async remove({ name }) { const s = load(); delete s.saf[name]; save(s); },
  };
  const Share = { async share(o) { const s = load(); s.shared.push(o.files[0]); save(s); } };
  const Haptics = { async impact() { window.__haptic = (window.__haptic || 0) + 1; } };
  const KeepAwake = { async keepAwake() {}, async allowSleep() {} };
  // Native recorder: makes a short synthetic take (≤2 s, to fit localStorage) in the inbox, then emits "done".
  const listeners = {}, pending = {};
  const pcmB64 = secs => { const n = 48000 * secs, f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = .3 * Math.sin(i * .0576) * (i % 24000 < 12000 ? 1 : .05);
    const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  window.__seedInbox = (id, secs = 1) => { const s = load(); s.inbox = s.inbox || {}; s.inbox[id] = { meta: { id, tz: 540, sr: 48000, frames: 48000 * secs, source: 'unprocessed' }, data: pcmB64(secs) }; save(s); };
  const Recorder = (localStorage.getItem('__noRecorder') ? undefined : {
    async setDuration({ seconds }) { const s = load(); s.dur = seconds; save(s); },
    async status() { return { recording: false, id: 0 }; },
    async start({ seconds }) {
      if (window.__denyMic) throw new Error('microphone permission denied');
      const id = Date.now(), t0 = performance.now(); window.__recSecs = seconds; window.__recStops = 0;
      const finish = secs => { clearTimeout(pending.t); pending.finish = null; window.__seedInbox(id, secs); (listeners.done || []).forEach(f => f({ id })); };
      pending.finish = () => finish(Math.max(.5, Math.min(seconds, 2, (performance.now() - t0) / 1000)));   // stopped early: as long as it ran
      pending.t = setTimeout(() => finish(Math.min(seconds, 2)), window.__recMs || 400);
    },
    async stop() { window.__recStops++; pending.finish?.(); },
    async inbox() { return { takes: Object.values(load().inbox || {}).map(x => x.meta) }; },
    async read({ id }) { const x = (load().inbox || {})[id]; if (!x) throw new Error('missing'); return { data: x.data }; },
    async drop({ id }) { const s = load(); if (s.inbox) delete s.inbox[id]; save(s); },
    addListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return Promise.resolve({ remove() {} }); },
  });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, Plugins: { Filesystem, Folder, Share, Haptics, KeepAwake, Recorder } };
})();
