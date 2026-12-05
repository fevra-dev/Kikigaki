# A touch on the dot while recording ends the take early, and the take is kept at the length it ran.
# Two worlds: the web recorder (fake mic) and the Android native recorder (mock bridge). The chosen length stays the
# ceiling; a double touch must not end the take it started; the dot reads as a stop mark while recording.
import asyncio, os
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
DOT = "(()=>{const d=document.querySelector('#dot'),s=getComputedStyle(d,'::before');return [d.getAttribute('aria-label'),s.borderRadius]})()"
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'),
                                     args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
        for plat in ('web', 'android'):
            c = await b.new_context(permissions=['microphone'], locale='en-US', viewport={'width': 390, 'height': 780})
            if plat == 'android': await c.add_init_script(MOCK + ";window.__recMs=20000")   # the mock take would run 20 s unless stopped
            pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(U); await pg.wait_for_timeout(600)
            w = f'[{plat}]'
            idle = await pg.evaluate(DOT)
            await pg.click('#pick button[data-u="15"]'); await pg.click('#dot'); await pg.wait_for_timeout(250)
            await pg.click('#dot'); await pg.wait_for_timeout(300)                      # second half of a double touch
            fails += not ok(await pg.evaluate("body.dataset.s") == 'rec', f'{w} a double touch does not end the take it started')
            on = await pg.evaluate(DOT)
            fails += not ok(on[0] == 'Stop' and idle[0] == 'Record' and on[1] != idle[1], f'{w} while recording the dot is a stop mark: label {idle[0]}->{on[0]}, shape {idle[1]}->{on[1]}')
            await pg.wait_for_timeout(1500)
            await pg.click('#dot'); t = await pg.evaluate("Date.now()")
            for _ in range(80):                                                         # (CSP forbids wait_for_function)
                if await pg.evaluate("body.dataset.s==='ready' && takes.length===1"): break
                await pg.wait_for_timeout(100)
            took = await pg.evaluate("Date.now()") - t
            dur = await pg.evaluate("takes[0].dur")
            fails += not ok(took < 4000 and 1.2 < dur < 3.5, f'{w} touch while recording ends it early and keeps it: {dur}s take, filed {took} ms after the touch')
            if plat == 'android': fails += not ok(await pg.evaluate("window.__recStops") == 1, f'{w} the native recorder was asked to stop once')
            fails += not ok(await pg.evaluate(DOT) == idle, f'{w} the dot is a record mark again afterwards')
            fails += not ok(not errs, f'{w} no page errors {errs}')
            await c.close()
        await b.close()
    print('ALL PASS' if not fails else f'{fails} FAILED')
asyncio.run(main())
