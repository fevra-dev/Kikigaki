# The place pin and the stamped marks under older takes: they must take the touch, not the stroke above them.
# Both motion worlds: with reduced motion on (Android "Remove animations") the pin used to be fully covered by the
# stroke's tap reach, because only its fade-in animation had been lifting it above. Android world: a second touch on a
# mark hands a geo: link to the phone's map app.
import asyncio, os, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
MOCK = open(os.path.join(os.path.dirname(__file__), 'mock-capacitor.js')).read()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
SETUP = """async()=>{const tz=-new Date().getTimezoneOffset(), now=Date.now();
  const a={id:now-60e3,tz,dur:10,db:Array(100).fill(-30),place:{lat:43.65,lon:-79.38,p:2}};
  const b={id:now,tz,dur:10,db:Array(100).fill(-30),place:null};
  takes=[a,b];fresh=b;window._played=0;const p0=play;play=(...x)=>{_played++;};render();
  window._geo=[];HTMLAnchorElement.prototype.click=function(){_geo.push(this.href)};
  window._seal=0;seal=()=>{_seal++};}"""
# probe a 3x3 grid spanning the visible box grown by `reach` px on every side: the fingertip zone, not the drawn square
GRID = """([sel,rx,ry])=>{const b=document.querySelector(sel).getBoundingClientRect(),c=[];
  for(const fy of [0,.5,1])for(const fx of [0,.5,1]){const e=document.elementFromPoint(b.x-rx+(b.width+2*rx)*fx,b.y-ry+(b.height+2*ry)*fy);c.push(!!e?.closest(sel))}
  return {hit:c.filter(Boolean).length,of:c.length,zone:[b.width+2*rx,b.height+2*ry]}}"""
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        for motion in ('no-preference', 'reduce'):
            for plat in ('web', 'android'):
                c = await b.new_context(locale='en-US', viewport={'width': 390, 'height': 780}, has_touch=True, is_mobile=True, reduced_motion=motion)
                if plat == 'android': await c.add_init_script(MOCK)
                pg = await c.new_page(); await pg.goto(U); await pg.wait_for_timeout(600)
                await pg.evaluate(SETUP); await pg.wait_for_timeout(2000)        # past the pin's fade-in
                w = f'[{motion}/{plat}]'
                for sel, rx, ry in (('#seal', 2, 8), ('.mk', 13, 15)):   # just inside the 36x48 and 34x38 reaches
                    g = await pg.evaluate(GRID, [sel, rx, ry])
                    fails += not ok(g['hit'] == g['of'], f'{w} {sel}: owns all {g["of"]} probe points of a {g["zone"]} px zone (got {g["hit"]})')
                s = await pg.evaluate("(()=>{const r=document.querySelector('#seal').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width]})()")
                await pg.touchscreen.tap(s[0], s[1] - s[2] / 2 - 6); await pg.wait_for_timeout(450)  # a near miss, 6px above the pin
                fails += not ok(await pg.evaluate('_seal') == 1 and await pg.evaluate('_played') == 0, f'{w} a near miss above the pin stamps, not plays')
                m = await pg.evaluate("(()=>{const r=document.querySelector('.mk').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
                await pg.touchscreen.tap(m[0] + 8, m[1] - 8); await pg.wait_for_timeout(450)
                cap = await pg.text_content('#cap')
                fails += not ok('43.65°N' in cap and '79.38°W' in cap and await pg.evaluate('_played') == 0, f'{w} touching a mark shows its place {cap!r}')
                await pg.touchscreen.tap(m[0], m[1]); await pg.wait_for_timeout(300)
                geo = await pg.evaluate('_geo')
                want = ['geo:43.65,-79.38?q=43.65,-79.38&z=14'] if plat == 'android' else []
                fails += not ok(geo == want, f'{w} second touch opens the map only on Android: {geo}')
                await c.close()
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
