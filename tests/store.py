# Native storage paths (Android app files → chosen folder, iOS Files app) against the mock bridge, plus layout checks.
# Run: python3 -m http.server 8765 -d www &  python3 tests/store.py
import asyncio, json, os
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'),
                                     args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
        errs = []
        c = await b.new_context(permissions=['microphone'], timezone_id='Asia/Tokyo', viewport={'width': 412, 'height': 915}, locale='ja-JP')
        await c.add_init_script("localStorage.__noRecorder='1';" + MOCK)   # this file tests storage with the web recorder
        pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        mock = lambda: pg.evaluate("JSON.parse(localStorage.__mock||'{}')")
        await pg.goto(U); await pg.wait_for_timeout(500)

        # Layout: 十五 and 三十 stand symmetrically either side of the dot's axis, nothing moves when the language changes
        def centre(sel): return pg.evaluate(f"(()=>{{const r=document.querySelector('{sel}').getBoundingClientRect();return r.left+r.width/2}})()")
        geo = lambda: pg.evaluate("['#dot','#pick'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().top*10)/10)")
        a, z, dot = await centre('#pick button[data-u="15"]'), await centre('#pick button[data-u="30"]'), await centre('#dot')
        ok(abs((a + z) / 2 - dot) < 0.5 and z - a > 40, f'dot midway between 十五 and 三十 (offset {(a + z) / 2 - dot:.2f}px, gap {z - a:.0f}px)')
        ja = await geo()
        await pg.click('#cfg'); await pg.click('[data-k="lang"] [data-v="en"]'); await pg.click('#close'); await pg.wait_for_timeout(200)
        en = await geo()
        ok(ja == en, f'no vertical jump on language change ja={ja} en={en}')
        await pg.click('#cfg'); await pg.click('[data-k="lang"] [data-v="ja"]'); await pg.click('#close')

        # A) Android, before a folder is chosen: ordinary files in private app storage
        await pg.click('#pick button[data-u="15"]'); await pg.click('#dot'); await pg.wait_for_timeout(16500)
        fs = (await mock())['fs']
        names = sorted(k.split('/')[-1] for k in fs)
        ok(len(names) == 2 and names[0].endswith('.json') and names[1].endswith('.opus'), f'take written as audio + sidecar in app files: {names}')
        side = json.loads(await pg.evaluate("(k=>decodeURIComponent(escape(atob(JSON.parse(localStorage.__mock).fs[k]))))", [k for k in fs if k.endswith('.json')][0]))
        ok(side['app'] == 'kikigaki' and side['tz'] == 540 and side['audio'] == names[1] and abs(len(side['db']) - 150) <= 1, f"sidecar ok: tz={side['tz']} audio={side['audio']}")
        await pg.reload(); await pg.wait_for_timeout(700)
        ok(await pg.evaluate("takes.length") == 1, 'take survives reload from files')
        await pg.click('.sk[data-id]'); await pg.wait_for_timeout(700)
        ok(await pg.evaluate("!!(playing&&playing.v)"), 'plays from file (lazy load)')
        await pg.click('.sk[data-id]')

        # B) Choose a folder: everything moves, originals removed only after verification
        await pg.click('#cfg'); await pg.wait_for_timeout(300)
        ok(await pg.text_content('#where') == 'アプリ内', 'settings shows: inside the app')
        await pg.evaluate("window.__cancelPick=true"); await pg.click('#pick-folder'); await pg.wait_for_timeout(400)
        ok(len((await mock())['fs']) == 2 and await pg.evaluate("store.kind") == 'fs', 'cancelled pick changes nothing')
        await pg.evaluate("window.__cancelPick=false"); await pg.click('#pick-folder'); await pg.wait_for_timeout(800)
        m = await mock()
        ok(len(m['saf']) == 2 and len(m['fs']) == 0, f"moved to folder: saf={sorted(m['saf'])} fs={len(m['fs'])}")
        ok(await pg.text_content('#where') == 'Kikigaki Takes' and await pg.text_content('#pick-folder') == 'フォルダを変える', 'settings shows the folder name')
        await pg.click('#close')
        await pg.reload(); await pg.wait_for_timeout(700)
        ok(await pg.evaluate("store.kind+':'+takes.length") == 'saf:1', 'after reload, takes load from the folder')

        # C) Sync safety: a sidecar without its audio stays invisible until the audio arrives
        await pg.evaluate("""(()=>{const s=JSON.parse(localStorage.__mock);const j={app:'kikigaki',v:1,id:Date.UTC(2026,10,1,1),tz:540,dur:10,type:'audio/flac',audio:'2026-11-01_100000_10s.flac',place:null,db:Array(100).fill(-40)};
          s.saf['2026-11-01_100000_10s.json']=btoa(JSON.stringify(j));localStorage.__mock=JSON.stringify(s)})()""")
        await pg.reload(); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("takes.length") == 1, 'half-synced take (no audio yet) is skipped')
        await pg.evaluate("""(async()=>{const s=JSON.parse(localStorage.__mock);const b=KA.flac(new Float32Array(480000),48000,16);const d=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(b)});
          s.saf['2026-11-01_100000_10s.flac']=d;localStorage.__mock=JSON.stringify(s)})()""")
        await pg.reload(); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("takes.length") == 2, 'appears once the audio has synced')

        # D) Seal rewrites the sidecar; erase removes both files
        # E) Export works from the folder
        await pg.click('#cfg'); await pg.click('#export'); await pg.wait_for_timeout(1500); await pg.click('#close')
        ok(len((await mock())['shared']) == 1, 'export archive built from folder files and handed to share')
        await pg.evaluate("erase(takes[0].id)"); await pg.wait_for_timeout(500)
        ok(sorted((await mock())['saf']) == sorted(n for n in (await mock())['saf'] if not n.startswith('2026-11-01')) and not any(n.startswith('2026-11-01') for n in (await mock())['saf']), 'erase removes audio and sidecar')

        # F) Folder lost (deleted / permission revoked): fall back to app files and say so
        await pg.evaluate("(()=>{const s=JSON.parse(localStorage.__mock);s.folder=null;localStorage.__mock=JSON.stringify(s)})()")
        await pg.reload(); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("store.kind") == 'fs' and 'フォルダが見つかりません' in (await pg.text_content('#cap')), 'lost folder falls back to app files, with a note')
        await c.close()

        # G) iOS: Documents, shown in the Files app; no folder button
        c = await b.new_context(viewport={'width': 412, 'height': 915}, locale='en-US')
        await c.add_init_script("localStorage.__platform='ios';" + MOCK)
        pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(U); await pg.wait_for_timeout(500); await pg.click('#cfg'); await pg.wait_for_timeout(300)
        ok(await pg.text_content('#where') == 'Files app › On My iPhone › 聞き書き' and await pg.evaluate("$('#pick-folder').hidden"), 'iOS: Files app location, no folder button')
        await pg.evaluate("store.save({id:Date.now(),tz:540,dur:1,db:[-40,-40],place:null},KA.flac(new Float32Array(48000),48000,16))")
        ok(all(k.startswith('DOCUMENTS:Kikigaki/') for k in (await pg.evaluate("JSON.parse(localStorage.__mock).fs")).keys()), 'iOS writes to Documents/Kikigaki')
        await c.close()
        ok(not errs, f'no page errors {errs}')
        await b.close()
asyncio.run(main())
