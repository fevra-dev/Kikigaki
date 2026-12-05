import asyncio,os,tempfile
OUT=tempfile.mkdtemp()
from playwright.async_api import async_playwright
U='http://localhost:8765/index.html'
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
        c=await b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,permissions=['microphone'],accept_downloads=True,locale='ja-JP')
        pg=await c.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:m.type=='error' and errs.append(m.text))
        await pg.goto(U); await pg.wait_for_timeout(600)
        await pg.screenshot(path=OUT+'/a0.png')
        await pg.click('#pick button[data-u="15"]'); await pg.click('#dot'); await pg.wait_for_timeout(4000)
        await pg.screenshot(path=OUT+'/a1.png'); await pg.wait_for_timeout(12500)
        info=await pg.evaluate("({n:takes.length,t:takes[0]&&{dur:takes[0].dur,type:takes[0].type,size:takes[0].audio.size,db:takes[0].db.slice(0,5)}})"); print('after take',info)
        await pg.screenshot(path=OUT+'/a2.png')
        await pg.reload(); await pg.wait_for_timeout(800)
        print('after reload', await pg.evaluate("takes.length"))
        # second take lossless
        await pg.click('#cfg'); await pg.wait_for_timeout(300); await pg.click('[data-k="q"] [data-v="raw"]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'/a3.png')
        await pg.click('#close'); await pg.click('#dot'); await pg.wait_for_timeout(11500)
        print('second', await pg.evaluate("takes.map(t=>[t.type,t.audio.size,t.dur])"))
        # export as mp3 and as original
        for fmt in ['wav','orig']:
            await pg.click('#cfg'); await pg.click(f'[data-k="fmt"] [data-v="{fmt}"]')
            async with pg.expect_download() as d: await pg.click('#export')
            dl=await d.value; p=f'{OUT}/export-{fmt}.zip'; await dl.save_as(p); print('export',fmt,os.path.getsize(p)); await pg.click('#close')
        # play
        await pg.click('.sk[data-id]'); await pg.wait_for_timeout(600); print('playing',await pg.evaluate("!!playing"))
        # import into a fresh profile
        c2=await b.new_context(viewport={'width':390,'height':780},device_scale_factor=2,locale='en-US'); p2=await c2.new_page(); p2.on('pageerror',lambda e:errs.append(str(e)))
        await p2.goto(U); await p2.wait_for_timeout(400); await p2.click('#cfg')
        await p2.set_input_files('#file',OUT+'/export-orig.zip'); await p2.wait_for_timeout(800)
        print('imported', await p2.evaluate("takes.map(t=>[t.type,t.audio.size])"), await p2.text_content('#cap'))
        await p2.screenshot(path=OUT+'/a4.png'); await p2.click('#close'); await p2.wait_for_timeout(300); await p2.screenshot(path=OUT+'/a5.png')
        print('errors',errs); await b.close()
asyncio.run(main())
