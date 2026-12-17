# Stamping with location off. The phone's Location switch off: the web view never asks and only times out after 15 s,
# so on Android the pin asks the phone first and the caption offers "Turn on" (the system Location screen).
# Location refused for the app (code 1): the caption says so, and on Android offers "Allow" (the app's settings page).
import asyncio, os, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
SETUP = """async([on, deny])=>{const tz=-new Date().getTimezoneOffset(), now=Date.now();
  const b={id:now,tz,dur:10,db:Array(100).fill(-30),place:null};
  takes=[b];fresh=b;lvl=0;fix=null;store={meta:async()=>{}};render();
  window._geo=0;window._set=[];
  navigator.geolocation.getCurrentPosition=(ok,no)=>{_geo++;setTimeout(()=>deny?no({code:1}):ok({coords:{latitude:43.65,longitude:-79.38}}),40);};
  if (window.Capacitor) Capacitor.Plugins.Place={status:async()=>({on}),settings:async o=>{_set.push(o.of)}};}"""
CENTER = "(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})"
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        for plat in ('web', 'android'):
            c = await b.new_context(locale='en-US', viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True)
            if plat == 'android': await c.add_init_script(MOCK)
            pg = await c.new_page(); await pg.goto(U); await pg.wait_for_timeout(600)
            w = f'[{plat}]'
            async def stamp(on, deny):
                await pg.evaluate(SETUP, [on, deny]); await pg.wait_for_timeout(300)
                await pg.touchscreen.tap(*(await pg.evaluate(CENTER + "('#seal')"))); await pg.wait_for_timeout(250)
                return await pg.evaluate("[document.querySelector('#cap').textContent, !!document.querySelector('#capgo'), lvl, _geo]")
            if plat == 'android':
                r = await stamp(False, False)
                fails += not ok(r == ['Location is offTurn on', True, 0, 0], f'{w} switch off: says so at once, offers Turn on, never asks the web view {r}')
                await pg.touchscreen.tap(*(await pg.evaluate(CENTER + "('#capgo')"))); await pg.wait_for_timeout(150)
                s = await pg.evaluate('_set')
                fails += not ok(s == ['location'], f'{w} Turn on opens the Location screen {s}')
                r = await stamp(True, False)
                fails += not ok(r[2] == 1 and r[3] == 1 and '43.6°N' in r[0], f'{w} switch on: stamps as before {r}')
            r = await stamp(True, True)
            want = ['Location not allowedAllow', True] if plat == 'android' else ['Location not allowed', False]
            fails += not ok(r[:2] == want and r[2] == 0, f'{w} refused: says so{", offers Allow" if plat == "android" else ""} {r}')
            if plat == 'android':
                await pg.touchscreen.tap(*(await pg.evaluate(CENTER + "('#capgo')"))); await pg.wait_for_timeout(150)
                s = await pg.evaluate('_set')
                fails += not ok(s == ['app'], f'{w} Allow opens the app settings page {s}')
            await c.close()
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
