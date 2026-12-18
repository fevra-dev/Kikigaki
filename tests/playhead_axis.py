# The playhead rides the stroke's own centre line. Living, Bone and Thread sway as they run down the page; the playhead
# used to stay on the column's middle, so it looked nudged off the stroke (Living by up to ~0.8 px). Reads the drawn
# outline itself (pairs of left/right points per row) and compares its centre at the playhead's row with the playhead.
import asyncio, os, sys
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
WAV = """store.audio=async()=>{const n=48000*15,b=new ArrayBuffer(44+n*2),v=new DataView(b);const w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);return new Blob([b],{type:'audio/wav'})}"""
CHECK = """async ([b, size])=>{const tz=-new Date().getTimezoneOffset(),now=Date.now();
 takes=[{id:now-864e5,tz,dur:15,place:null,db:Array.from({length:150},(_,j)=>Math.round(-30+10*Math.sin(j/5)))}];
 fresh=null;echoes=[];cfg.brush=b;cfg.size=size;cfg.ph='dot';look();render();
 const el=document.querySelector('.col:not(.pen) .sk'), svg=el.querySelector('svg'), W=+svg.getAttribute('width');
 const n=150, path=[...svg.querySelectorAll('path')].map(p=>p.getAttribute('d').match(/-?[\\d.]+,-?[\\d.]+/g)||[]).find(m=>m.length===2*n);
 if(!path) return null;
 const P=path.map(s=>s.split(',').map(Number));
 await play(+el.dataset.id, el, .1); await new Promise(r=>setTimeout(r,150)); playing.v?.halt?.(0);
 const out=[];
 for (const i of [15,37,60,82,105,127]) { const u=i/(n-1); playing.at(u);            // on a drawn row: no in-between
   const drawn=(P[i][0]+P[2*n-1-i][0])/2-W/2, ph=+(el.querySelector('.ph').style.transform.match(/translate\\((-?[\\d.]+)px/)[1]);
   out.push([u, +drawn.toFixed(2), +ph.toFixed(2)]); }
 stopPlay(); return out}"""
async def main():
    fails = 0
    async with async_playwright() as pw:
        br = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        pg = await (await br.new_context(viewport={'width': 412, 'height': 915})).new_page()
        await pg.goto(U); await pg.wait_for_timeout(500); await pg.evaluate(WAV)
        for b in ('living', 'hone', 'ito'):
            for size in ('thin', 'bold'):
                r = await pg.evaluate(CHECK, [b, size])
                if r is None: fails += not ok(False, f'{b} {size}: no outline path found to measure'); continue
                worst = max(abs(d - p) for _, d, p in r); sways = max(abs(d) for _, d, _ in r)
                fails += not ok(worst <= .15 and sways > .3, f'{b} {size}: playhead on the drawn centre line (worst {worst:.2f} px; the line sways up to {sways:.2f} px) {r[:3]}')
        await br.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
