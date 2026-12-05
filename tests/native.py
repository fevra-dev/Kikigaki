# Native recording (mocked Android bridge) and the settings sheet layout.
import asyncio, json, os
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        errs = []
        c = await b.new_context(timezone_id='Asia/Tokyo', viewport={'width': 412, 'height': 780}, locale='en-US')
        await c.add_init_script(MOCK)
        pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        mock = lambda: pg.evaluate("JSON.parse(localStorage.__mock||'{}')")

        # Settings: opens at the top, X pinned, closing restores the layout even if the screen grew meanwhile
        await pg.goto(U); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!document.querySelector('#cfg svg')") and (await pg.text_content('#cfg')).strip() == '', 'settings button is a gear icon')
        await pg.click('#cfg'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("sheet.scrollTop") == 0, 'settings opens at the top')
        await pg.evaluate("sheet.scrollTop = 10000"); await pg.wait_for_timeout(200)
        x = await pg.evaluate("(()=>{const r=$('#close').getBoundingClientRect();return [r.top,r.right]})()")
        ok(x[0] < 40 and x[1] > 380, f'X stays pinned top-right while scrolled {x}')
        ok(await pg.evaluate("!document.querySelector('.act#close')"), 'no Close button at the bottom')
        await pg.set_viewport_size({'width': 412, 'height': 900})        # the browser hides its toolbars
        await pg.click('#close'); await pg.wait_for_timeout(300)
        gap = await pg.evaluate("innerHeight - document.querySelector('footer').getBoundingClientRect().bottom")
        ok(abs(gap) < 2, f'after closing, the footer sits on the bottom edge (gap {gap:.1f}px)')
        await pg.click('#cfg'); await pg.evaluate("sheet.scrollTop=500"); await pg.click('#close'); await pg.click('#cfg'); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("sheet.scrollTop") == 0, 'reopening starts at the top again'); await pg.click('#close')

        # Duration reaches the native side (the tile uses it)
        await pg.click('#pick button[data-u="30"]'); await pg.wait_for_timeout(200)
        ok((await mock()).get('dur') == 30, 'duration choice synced to native (for the tile)')
        await pg.click('#pick button[data-u="15"]')
        ok(await pg.evaluate("document.querySelectorAll('#pick button').length") == 2, 'two lengths offered: 15 and 30')

        # In-app native take: rec state, then filed from the inbox, seal offered
        await pg.evaluate("window.__recMs=1500"); await pg.click('#dot'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("body.dataset.s") == 'rec', 'native take: recording state shown')
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")  # (hidden is not settable; make sure nothing breaks)
        await pg.wait_for_timeout(2500)
        m = await mock()
        names = sorted(k.split('/')[-1] for k in m['fs'])
        ok(len(names) == 2 and names[1].endswith('.opus'), f'native take encoded and filed: {names}')
        ok(not m.get('inbox'), 'inbox emptied after filing')
        side = json.loads(await pg.evaluate("(k=>decodeURIComponent(escape(atob(JSON.parse(localStorage.__mock).fs[k]))))", [k for k in m['fs'] if k.endswith('.json')][0]))
        ok(all(len(side.get(f, [])) == len(side['db']) for f in ('lk', 'sf', 'at', 'bc')) and len(side['db']) == 20, f"sidecar carries the four measurements: lk={side['lk'][:3]} sf={side['sf'][:3]} at={side['at'][:3]} bc={side['bc'][:3]}")
        ok(side.get('src') == 'unprocessed', f"sidecar on disk keeps the mic input: {side.get('src')!r}")
        ok(await pg.evaluate("!!document.querySelector('#seal')") and await pg.evaluate("body.dataset.s") == 'ready', 'seal offered for the fresh take')
        ok(await pg.evaluate("takes[takes.length-1].src") == 'unprocessed', 'the native take keeps which mic input recorded it')
        ok(await pg.evaluate("takes[0].tz") == 540 and await pg.evaluate("Math.round(takes[0].dur)") == 2, 'tz and duration come from the native take')

        # Tile take while the app was closed: filed on next open, no seal (place would be wrong now)
        await pg.evaluate("__seedInbox(Date.now()-60000, 1)")
        await pg.reload(); await pg.wait_for_timeout(1200)
        ok(await pg.evaluate("takes.length") == 2 and not (await mock()).get('inbox'), 'tile take filed when the app opens')
        ok(await pg.evaluate("!document.querySelector('#seal')"), 'no seal for a take recorded earlier from the tile')

        # Permission refused
        await pg.evaluate("window.__denyMic=true"); await pg.click('#dot'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate("body.dataset.s") == 'ready' and 'Microphone' in await pg.text_content('#cap'), 'denied microphone: back to ready with a note')
        ok(not errs, f'no page errors {errs}')
        await b.close()
asyncio.run(main())
