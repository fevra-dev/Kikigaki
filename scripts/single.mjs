// Builds dist/kikigaki.html: the whole app in one file, for quick testing on a phone browser.
// Note: the microphone needs a secure origin (https:// or localhost). Opened from a file or content:// URL,
// the layout works but recording and storage may be refused by the browser.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const r = f => readFileSync('www/' + f, 'utf8');
const font = readFileSync('www/fonts/kikigaki-serif.woff2').toString('base64');
const css = r('style.css').replace('url(fonts/kikigaki-serif.woff2)', `url(data:font/woff2;base64,${font})`);
const worklet = JSON.stringify(r('capture-worklet.js'));
let html = r('index.html')
  .replace(/script-src 'self'/, "script-src 'self' 'unsafe-inline' blob:")
  .replace(/font-src 'self'/, "font-src 'self' data:")
  .replace('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`)
  .replace('<script src="audio.js"></script>', `<script>window.__WORKLET_URL=URL.createObjectURL(new Blob([${worklet}],{type:'text/javascript'}));</script>\n<script>\n${r('audio.js')}</script>`)
  .replace('<script src="store.js"></script>', () => `<script>\n${r('store.js')}</script>`)
  .replace('<script src="features.js"></script>', () => `<script>\n${r('features.js')}</script>`)
  .replace('<script src="brush.js"></script>', () => `<script>\n${r('brush.js')}</script>`)
  .replace('<script src="brushes.js"></script>', () => `<script>\n${r('brushes.js')}</script>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${r('app.js')}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/kikigaki.html', html);
console.log('dist/kikigaki.html', (html.length / 1024).toFixed(0), 'KB');
