# Store screenshots from synthetic takes (realistic loudness walks). Requires playwright + Chrome; serve www on :8765.
import asyncio, os
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTS={'en-US':f'{ROOT}/fastlane/metadata/android/en-US/images/phoneScreenshots','ja-JP':f'{ROOT}/fastlane/metadata/android/ja-JP/images/phoneScreenshots'}
SEED="""async(withPlace)=>{
 let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;
 const walk=d=>{const e=[];let v=-46;for(let i=0;i<d*10;i++){v+=(r()-.5)*6+(-46-v)*.07+(r()<.03?16+r()*10:0);v=Math.max(-66,Math.min(-8,v));e.push(Math.round(v))}return e};
 const day=(n,h)=>{const t=new Date();t.setDate(t.getDate()-n);t.setHours(h,12,0,0);return +t};
 const plan=[[23,30,9],[22,15,18],[19,10,7],[18,30,12],[18,15,20],[16,15,8],[12,30,17],[11,10,9],[9,15,21],[6,30,7],[5,15,13],[5,10,19],[3,30,8],[2,15,16],[1,15,9]];
 for(const [n,d,h] of plan){await store.save({id:day(n,h),dur:d,db:walk(d),place:withPlace&&[22,9,2].includes(n)?{lat:35.32,lon:139.55,p:2}:null},new Blob(['x'],{type:'audio/flac'}))}
 await load();render();await listen()}"""
async def shot(b,name,scheme,lang,mode='day',brush='living'):
    c=await b.new_context(viewport={'width':412,'height':915},device_scale_factor=2.625,color_scheme=scheme,locale=lang,permissions=['geolocation'],geolocation={'latitude':35.3203,'longitude':139.5502})
    await c.add_init_script(f"localStorage.setItem('brush','{brush}');localStorage.setItem('lang','{lang[:2]}')")
    pg=await c.new_page(); await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(400)
    await pg.evaluate(SEED, True); await pg.wait_for_timeout(900)
    if mode=='year': await pg.evaluate("setZoom('year')"); await pg.wait_for_timeout(700)
    if mode=='sheet': await pg.click('#cfg'); await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'{OUTS[lang]}/{name}.png'); await c.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'))
        for lang,out in OUTS.items():
            os.makedirs(out,exist_ok=True)
            await shot(b,'1','light',lang,'day','living'); await shot(b,'2','dark',lang,'day','ink')
            await shot(b,'3','light',lang,'year','living'); await shot(b,'4','light',lang,'sheet','living')
        await b.close()
asyncio.run(main()); print('screenshots done')
