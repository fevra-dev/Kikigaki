# Is the playhead on the stroke's centre? For each brush, draws one take on night paper (OnePlus 8 viewport), puts a
# line playhead at 40 % of the take, screenshots, and reports, in CSS px: the stroke's centre (midpoint of its ink
# across the playhead's own rows, ±3 CSS px) minus the playhead's centre. Needs the www server on :8765.
# uv run -q --with playwright --with pillow --with numpy python design/probes/playhead_centre.py OUT_DIR
import asyncio, os, sys
import numpy as np
from PIL import Image
from playwright.async_api import async_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); DPR = 2.625
BRUSHES = ['ink', 'hone', 'living', 'hihaku', 'ito', 'samon', 'ten', 'bamboo', 'smoke', 'lines']
SETUP = """b=>{const tz=-new Date().getTimezoneOffset(),now=Date.now();
 takes=[{id:now-864e5,tz,dur:15,place:null,db:Array.from({length:150},(_,j)=>Math.round(-30+10*Math.sin(j/5)))}];
 fresh=null;echoes=[];cfg.brush=b;cfg.paper='night';cfg.ph='line';look();render();}"""
PLAY = """async()=>{const el=document.querySelector('.col:not(.pen) .sk');
 await play(+el.dataset.id, el, .4); await new Promise(r=>setTimeout(r,250)); playing.v?.halt?.(0);
 const p=el.querySelector('.ph'); p.style.transition='none'; p.classList.remove('done');
 const r=p.getBoundingClientRect(); return [r.x+r.width/2, r.y]}"""
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ['CHROME'], args=['--autoplay-policy=no-user-gesture-required'])
        c = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=DPR, color_scheme='dark', reduced_motion='reduce')
        pg = await c.new_page(); await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(500)
        await pg.evaluate("store.audio=async()=>{const n=48000*15,b=new ArrayBuffer(44+n*2),v=new DataView(b);const w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);return new Blob([b],{type:'audio/wav'})}")
        print(f"{'brush':8} {'stroke - playhead (CSS px)':>28}")
        for br in BRUSHES:
            await pg.evaluate(SETUP, br); await pg.wait_for_timeout(300)
            px, py = await pg.evaluate(PLAY)
            await pg.evaluate("document.querySelector('.ph').style.opacity=0"); await pg.wait_for_timeout(50)
            f = f'{OUT}/{br}.png'; await pg.screenshot(path=f)
            a = np.asarray(Image.open(f).convert('L')).astype(int); ink = a > 70
            cx = int(px * DPR); y0 = int(py * DPR); mids = []
            for y in range(y0 - 8, y0 + 9):            # the playhead's own rows: a swaying stroke moves within a taller window
                xs = np.nonzero(ink[y, cx - 90:cx + 90])[0]
                if len(xs) > 2: mids.append((xs.min() + xs.max()) / 2 + cx - 90)
            d = (np.median(mids) / DPR - px) if mids else float('nan')
            print(f'{br:8} {d:28.2f}')
        await b.close()
asyncio.run(main())
