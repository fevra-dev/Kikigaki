# Empty days between takes: one empty day is one column; longer absences grow by the square root, held at 4 columns.
import asyncio, os, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
async def main():
    fails = 0
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        pg = await (await b.new_context(locale='en-US', viewport={'width': 390, 'height': 780})).new_page()
        await pg.goto(U); await pg.wait_for_timeout(600)
        for r in (1, 2, 4, 7, 14, 30):
            got = await pg.evaluate("""r=>{const tz=-new Date().getTimezoneOffset(), d=864e5, t=new Date(); t.setHours(12,0,0,0);
              const mk=i=>({id:+t-i*d,tz,dur:10,db:Array(100).fill(-30),place:null});
              takes=[mk(r+2),mk(1)];fresh=null;echoes=[];cfg.space='mid';cfg.size='mid';look();render();
              return [...document.querySelectorAll('.col.gap')].map(g=>g.getBoundingClientRect().width)}""", r)
            want = round(min(4, r ** .5) * 46)
            fails += not ok(got[:1] == [want], f'{r} empty day(s) between takes: {got[:1]} px, want {want}')
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
