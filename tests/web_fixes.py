import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/index.html'
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'),args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        errs=[]
        # 1 + 5: vibration only after the mic is closed; fades at both edges
        c=await b.new_context(permissions=['microphone'],timezone_id='Asia/Tokyo',locale='ja-JP',viewport={'width':390,'height':780})
        pg=await c.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("navigator.vibrate=()=>{window._vib=(typeof rec==='undefined'||rec===null);return true}")
        await pg.goto(U); await pg.wait_for_timeout(400)
        await pg.click('#pick button[data-u="15"]'); await pg.click('#dot'); await pg.wait_for_timeout(16500)
        print('1 vibrate fired after mic closed:', await pg.evaluate("window._vib"))
        print('5 edge samples (should be ~0):', await pg.evaluate("""async()=>{const t=takes[takes.length-1];const ctx=new AudioContext({sampleRate:48000});const b=await ctx.decodeAudioData(await t.audio.arrayBuffer());const d=b.getChannelData(0);return {first:+Math.abs(d[0]).toFixed(4),last:+Math.abs(d[d.length-1]).toFixed(4),tz:t.tz}}"""))
        # 4: hidden erase button asks twice
        n0=await pg.evaluate("takes.length")
        await pg.focus('[data-erase]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        cap=await pg.text_content('#cap'); n1=await pg.evaluate("takes.length")
        await pg.focus('[data-erase]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(400)
        print('4 erase: first press ->',n1==n0,repr(cap),'| second press ->',await pg.evaluate("takes.length")==n0-1)
        await c.close()
        # 2: a Tokyo-morning take viewed in Toronto stays on its Tokyo date
        c=await b.new_context(timezone_id='America/Toronto',locale='en-US',viewport={'width':390,'height':780})
        pg=await c.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); await pg.goto(U); await pg.wait_for_timeout(300)
        r=await pg.evaluate("""async()=>{const id=Date.UTC(2026,10,6,23,0);   // 08:00 Nov 7 in Tokyo = 18:00 Nov 6 in Toronto
          const t={id,tz:540,dur:10,db:Array(100).fill(-40),place:null};await store.save(t,new Blob(['x'],{type:'audio/flac'}));takes=[t];render();
          return {toronto:new Date(id).toString().slice(4,15),filedUnder:dk(+when(t)),label:document.querySelector('.col i').textContent,aria:document.querySelector('.sk[data-id]').getAttribute('aria-label')}}""")
        print('2 timezone:',r)
        # 3: contrast
        print('3 mute colour:', await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--mute')"))
        print('errors',errs); await b.close()
asyncio.run(main())
