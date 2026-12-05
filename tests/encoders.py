import asyncio,json,os
from playwright.async_api import async_playwright
JS="""async()=>{
 const sr=48000,N=sr*3+777,p=new Float32Array(N);
 for(let i=0;i<N;i++)p[i]=0.5*Math.sin(i*2*Math.PI*440/sr)*(i<sr?0.02:1)+0.05*(Math.random()-.5);
 p.fill(0.25,sr*2,sr*2+5000); // constant run
 const out={};
 const cmp=(a,b,tol)=>{let e=0,n=Math.min(a.length,b.length);for(let i=0;i<n;i++)e=Math.max(e,Math.abs(a[i]-b[i]));return {len:b.length,maxErr:+e.toFixed(6)}};
 for(const [k,b] of [['flac16',KA.flac(p,sr,16)],['flac24',KA.flac(p,sr,24)],['wav24',KA.wav(p,sr,24)],['opus',await KA.canOpus()?await KA.opus(p,sr):null]]){
   if(!b){out[k]='unsupported';continue}
   try{const d=await KA.decode(b);out[k]={bytes:b.size,...cmp(p,d.pcm),sr:d.sr}}catch(e){out[k]='DECODE FAIL '+e}
 }
 const z=KA.zip([{name:'a.txt',data:new TextEncoder().encode('hello')},{name:'audio/x.flac',data:new Uint8Array(await KA.flac(p,sr,16).arrayBuffer())}]);
 const u=KA.unzip(await z.arrayBuffer());out.zip=Object.keys(u).join(',')+' '+new TextDecoder().decode(u['a.txt']);
 out.raw=N; out.env=KA.envelope(p,sr).slice(0,3);
 return out}"""
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://localhost:8765/index.html'); await pg.wait_for_timeout(300)
        r=await pg.evaluate(JS); print(json.dumps(r,indent=1)); print('errors',errs)
        await pg.evaluate("async()=>{const z=KA.zip([{name:'t.flac',data:new Uint8Array(await KA.flac(new Float32Array(48000).map((_,i)=>Math.sin(i/7)*.4),48000,24).arrayBuffer())}]);const u=KA.unzip(await z.arrayBuffer());window._f=Array.from(u['t.flac'])}")
        open(__import__('tempfile').gettempdir()+'/t.flac','wb').write(bytes(await pg.evaluate("window._f")))
        await b.close()
asyncio.run(main())
