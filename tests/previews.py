# The brush tiles in Settings answer only to Thin / Medium / Bold, never to how long the latest take was.
# (They used to scale with it: after a 5 s take the same Bold drew six times as wide as after a 30 s one.)
import asyncio, os, sys
from playwright.async_api import async_playwright
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
WIDTHS = """async([dur,size])=>{const tz=-new Date().getTimezoneOffset();
  takes=[{id:Date.now(),tz,dur,db:Array.from({length:dur*10},(_,j)=>Math.round(-40+14*Math.sin(j/6)))}];
  cfg.size=size;previews();await new Promise(r=>setTimeout(r,200));
  return [...document.querySelectorAll('.brushes button')].map(b=>[b.dataset.v,+(b.querySelector('.pv svg,.pv img')?.getAttribute('width')||0)])}"""
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        pg = await (await b.new_context(viewport={'width': 412, 'height': 915})).new_page()
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        w = {(d, s): dict(await pg.evaluate(WIDTHS, [d, s])) for d in (3, 5, 15, 30) for s in ('thin', 'mid', 'bold')}
        for s in ('thin', 'mid', 'bold'):
            same = all(w[(d, s)] == w[(15, s)] for d in (3, 5, 30)) and all(w[(15, s)].values())
            fails += not ok(same, f'{s}: tile widths do not depend on the latest take\'s length {[w[(d, s)]["living"] for d in (3, 5, 15, 30)]}')
        grow = all(w[(15, 'thin')][k] < w[(15, 'mid')][k] < w[(15, 'bold')][k] for k in w[(15, 'mid')])
        fails += not ok(grow, f'every brush grows thin < mid < bold {[(k, w[(15, "thin")][k], w[(15, "bold")][k]) for k in ("ink", "living")]}')
        # the tiles show each brush even while the page is zoomed out to the year
        yr = await pg.evaluate("""async()=>{const tz=-new Date().getTimezoneOffset();
          takes=[{id:Date.now(),tz,dur:15,db:Array.from({length:150},(_,j)=>Math.round(-40+14*Math.sin(j/6)))}];
          cfg.size='mid';zoom='day';setZoom('year');previews();await new Promise(r=>setTimeout(r,200));
          const ts=[...document.querySelectorAll('.brushes .pv')];
          return [zoom, ts.filter(x=>x.querySelector('svg.yr')).length, new Set(ts.map(x=>x.innerHTML.replace(/id="[^"]*"|url\\(#[^)]*\\)/g,''))).size, ts.length]}""")
        fails += not ok(yr[0] == 'year' and yr[1] == 0 and yr[2] == yr[3], f'zoomed out: every tile draws its own brush, none the year outline {yr}')
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
