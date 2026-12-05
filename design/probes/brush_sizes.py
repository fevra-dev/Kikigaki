# Contact sheet + measurement: every brush at Thin / Medium / Bold, drawn on the page (OnePlus 8 viewport, dark paper)
# with three takes (loud voice, moderate, quiet room). Reports each stroke's inked width in CSS px and whether ink
# reaches into the neighbouring column. Needs the www server on :8765.
# uv run -q --with playwright --with pillow --with numpy python design/probes/brush_sizes.py OUT_DIR
import asyncio, os, sys, json
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
BRUSHES = ['ink', 'hone', 'living', 'hihaku', 'ito', 'samon', 'ten', 'bamboo', 'smoke', 'lines']
SETUP = """(size)=>{const tz=-new Date().getTimezoneOffset(), d=864e5, now=Date.now();
 const mk=(i,base,amp)=>({id:now-i*d,tz,dur:15,place:null,db:Array.from({length:150},(_,j)=>Math.round(base+amp*Math.max(0,Math.sin(j/7))*(.6+.4*Math.sin(j/23))+((j*37)%11)-5))});
 takes=[mk(3,-58,6),mk(2,-46,16),mk(1,-34,24)];fresh=null;echoes=[];cfg.size=size;cfg.paper='night';look();render();}"""
MEASURE = """(()=>{const cs=[...document.querySelectorAll('.col:not(.pen):not(.gap) .sk')];return cs.map(s=>{const r=s.getBoundingClientRect();return [r.x,r.width]})})()"""
async def main():
    res = {}
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ['CHROME'])
        c = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2.625, locale='en-US', color_scheme='dark', reduced_motion='reduce')
        pg = await c.new_page(); await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        for br in BRUSHES:
            for sz in ('thin', 'mid', 'bold'):
                await pg.evaluate(f"cfg.brush='{br}'"); await pg.evaluate(SETUP, sz); await pg.wait_for_timeout(250)
                cols = await pg.evaluate(MEASURE)
                f = f'{OUT}/{br}-{sz}.png'; await pg.screenshot(path=f)
                im = np.asarray(Image.open(f).convert('L')).astype(int); dpr = 2.625
                bg = np.median(im[300:1800, :]); ink = np.abs(im - bg) > 25
                row = []
                for (x, w) in cols:   # ink extent around each column's centre, within the stroke band
                    cx = int((x + w / 2) * dpr); band = ink[int(140 * dpr):int(620 * dpr), :]
                    xs = np.where(band.any(axis=0))[0]; near = xs[np.abs(xs - cx) < 60 * dpr]
                    # widest contiguous run through the centre
                    if not len(near): row.append(0); continue
                    run = [cx]; l = r = cx
                    while l - 1 in set(near) or (l - 2) in set(near): l -= 1
                    while r + 1 in set(near) or (r + 2) in set(near): r += 1
                    row.append(round((r - l) / dpr, 1))
                spacing = round(abs(cols[1][0] - cols[0][0]), 1) if len(cols) > 1 else None
                band = ink[int(140 * dpr):int(620 * dpr), :].any(axis=0); cs = sorted(int((x + w / 2) * dpr) for x, w in cols)
                gaps = [round(max((len(r) for r in ''.join('1' if not band[x] else '0' for x in range(a, z)).split('0')), default=0) / dpr, 1) for a, z in zip(cs, cs[1:])]
                res[f'{br}-{sz}'] = {'widths_quiet_mid_loud': row, 'col_spacing': spacing, 'clear_paper_between_px': gaps}
        await b.close()
    json.dump(res, open(f'{OUT}/widths.json', 'w'), indent=1)
    # contact sheet: crop the stroke area of each shot; rows = brushes, columns = thin | mid | bold
    tiles = []
    for br in BRUSHES:
        row = [Image.open(f'{OUT}/{br}-{sz}.png').crop((420, 300, 1081, 1700)).resize((220, 466)) for sz in ('thin', 'mid', 'bold')]
        tiles.append(row)
    sheet = Image.new('RGB', (220 * 3 * 2 + 10, 466 * 5 + 10), (60, 60, 60))
    for i, row in enumerate(tiles):
        for j, t in enumerate(row): sheet.paste(t, ((i % 2) * 665 + j * 220, (i // 2) * 466))
    sheet.save(f'{OUT}/sheet.png')
    for k, v in res.items(): print(k, v)
asyncio.run(main())
