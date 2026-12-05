# The pin after a take: (1) the first stamp shows at once — the locating pulse used to restart the pin's own fade-in,
# so it faded in from nothing over 1.8 s; (2) on Android the coordinates in the caption open the map; (3) touching the
# paper puts the pin away (unstamped: gone; stamped: the small red mark), while touching a stroke, or a drag that began
# on one, does not.
import asyncio, os, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
GEO = """navigator.geolocation.getCurrentPosition=(ok)=>setTimeout(()=>ok({coords:{latitude:43.65321,longitude:-79.38321}}),80);"""
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
SETUP = """async()=>{const tz=-new Date().getTimezoneOffset(), now=Date.now();
  const a={id:now-60e3,tz,dur:10,db:Array(100).fill(-30),place:null};
  const b={id:now,tz,dur:10,db:Array(100).fill(-30),place:null};
  takes=[a,b];fresh=b;lvl=0;fix=null;window._played=0;play=(...x)=>{_played++;};store={meta:async()=>{}};render();
  window._geo=[];HTMLAnchorElement.prototype.click=function(){_geo.push(this.href)};}"""
CENTER = "(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})"
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        for plat in ('web', 'android'):
            c = await b.new_context(locale='en-US', viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True)
            if plat == 'android': await c.add_init_script(MOCK)
            await c.add_init_script(GEO)
            pg = await c.new_page(); await pg.goto(U); await pg.wait_for_timeout(600)
            w = f'[{plat}]'
            # 1. first stamp: no fade from nothing
            await pg.evaluate(SETUP); await pg.wait_for_timeout(2000)        # past the pin's own fade-in
            s = await pg.evaluate(CENTER + "('#seal')")
            await pg.touchscreen.tap(*s)
            ops = []
            for _ in range(10): await pg.wait_for_timeout(60); ops.append(await pg.evaluate("+getComputedStyle(document.querySelector('#seal')).opacity"))
            fails += not ok(min(ops) > .95 and await pg.evaluate('lvl') == 1, f'{w} the first stamp stays fully visible (min opacity {min(ops):.2f})')
            cap = await pg.text_content('#cap')
            fails += not ok('43.7°N' in cap, f'{w} the stamp shows its place {cap!r}')
            # 2. the caption opens the map, on Android only
            has = await pg.evaluate("!!document.querySelector('#tomap')")
            fails += not ok(has == (plat == 'android') and (('Open map' in cap) == (plat == 'android')), f'{w} caption offers the map only on Android: {cap!r}')
            if has:
                await pg.touchscreen.tap(*(await pg.evaluate(CENTER + "('#tomap')"))); await pg.wait_for_timeout(200)
                g = await pg.evaluate('_geo')
                fails += not ok(g == ['geo:43.7,-79.4?q=43.7,-79.4&z=11'], f'{w} touching the coordinates opens the map: {g}')
            # 3. a stroke is not the paper; a drag that began on a stroke is not a touch on the paper
            st = await pg.evaluate(CENTER + "('.fresh .sk')")
            await pg.touchscreen.tap(*st); await pg.wait_for_timeout(450)
            fails += not ok(await pg.evaluate("!!document.querySelector('#seal')") and await pg.evaluate('_played') == 1, f'{w} touching the stroke plays it and keeps the pin')
            await pg.mouse.move(*st); await pg.mouse.down(); await pg.mouse.move(30, 400, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(200)
            fails += not ok(await pg.evaluate("!!document.querySelector('#seal')"), f'{w} a drag from the stroke onto the paper keeps the pin')
            # the paper: stamped pin settles into the mark, caption clears
            await pg.touchscreen.tap(30, 400); await pg.wait_for_timeout(200)
            r = await pg.evaluate("[!!document.querySelector('#seal'), document.querySelectorAll('.mk').length, fresh, document.querySelector('#cap').textContent]")
            fails += not ok(r[0] is False and r[1] == 1 and r[2] is None and r[3] == '', f'{w} touching the paper settles a stamped pin into its mark {r}')
            # unstamped pin: touching the paper takes it away, nothing stamped
            await pg.evaluate(SETUP); await pg.wait_for_timeout(300)
            await pg.touchscreen.tap(30, 400); await pg.wait_for_timeout(200)
            r = await pg.evaluate("[!!document.querySelector('#seal'), document.querySelectorAll('.mk').length, takes.every(t=>!t.place)]")
            fails += not ok(r == [False, 0, True], f'{w} touching the paper puts an unstamped pin away {r}')
            # 4. Android back, nearest first: Settings, then the pin, then the year view; then nothing (the app goes back)
            await pg.evaluate(SETUP); await pg.wait_for_timeout(300)
            await pg.click('#cfg'); await pg.wait_for_timeout(100)
            seq = []
            for _ in range(2):
                r = await pg.evaluate("__back()"); await pg.wait_for_timeout(450)    # Settings fades out over 300 ms
                seq.append([r] + await pg.evaluate("[!document.querySelector('#sheet').hidden, !!document.querySelector('#seal')]"))
            await pg.evaluate("zoom='day';setZoom('year')")
            seq.append(await pg.evaluate("[__back(), zoom]")); seq.append(await pg.evaluate("[__back(), zoom]"))
            fails += not ok(seq == [[True, False, True], [True, False, False], [True, 'day'], [False, 'day']], f'{w} back closes Settings, then the pin, then the year, then lets the app go {seq}')
            await c.close()
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
