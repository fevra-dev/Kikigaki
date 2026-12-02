# Importing ordinary audio files (m4a, mp3, wav) as takes, the year view, and About.
# Needs ffmpeg-made samples in /tmp/imp (see the command in the commit that added this file).
import asyncio, os
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
D = '/tmp/imp'
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); errs = []
        c = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, locale='en-US', timezone_id='Asia/Tokyo')
        pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(U); await pg.wait_for_timeout(400)
        await pg.click('#cfg'); await pg.wait_for_timeout(300)
        acc = await pg.get_attribute('#file', 'accept')
        ok('audio/*' in acc and '.m4a' in acc and await pg.evaluate("$('#file').multiple"), 'picker accepts audio files (m4a, mp3, wav…) and several at once')
        await pg.set_input_files('#file', [f'{D}/recorder.m4a', f'{D}/chirp.mp3', f'{D}/rain.wav', f'{D}/notes.txt']); await pg.wait_for_timeout(4000)
        info = await pg.evaluate("takes.map(t=>({dur:t.dur,type:t.type,day:new Date(t.id).toISOString().slice(0,10),lk:!!t.lk}))")
        print('   ', info, '|', await pg.text_content('#cap'))
        durs = sorted(round(t['dur']) for t in info)
        ok(durs == [5, 10, 30], f'three takes: 5 s mp3, 10 s wav, 45 s m4a kept to its first 30 s → {durs}')
        ok(all(t['type'].startswith('audio/ogg') for t in info), 'saved at Sound quality (Standard → Opus)')
        ok(all(t['lk'] for t in info), 'measurements computed for imported takes')
        ok(any(t['day'] in ('2026-10-31', '2026-11-01') for t in info), 'the recorder file is dated from when it was made (Nov 1), not today')
        cap = await pg.text_content('#cap')
        ok('Imported 3' in cap and 'first 30 s' in cap and 'could not be read' in cap, f'one clear summary: "{cap}"')
        await pg.set_input_files('#file', [f'{D}/chirp.mp3']); await pg.wait_for_timeout(1500)
        ok(await pg.evaluate("takes.length") == 3, 'the same file twice is kept once')
        # lossless setting → FLAC
        await pg.click('[data-k="q"] [data-v="raw"]'); await pg.set_input_files('#file', [f'{D}/rain.wav']); await pg.wait_for_timeout(100)
        # About
        about = await pg.text_content('.about')
        ok('Each recording is one stroke' in about and 'never leave this device' in about, 'About explains the strokes and privacy')
        await pg.click('#close'); await pg.wait_for_timeout(400)
        # year view: touch a date
        await pg.click('.col:not(.pen) > i:not(:empty)'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("zoom") == 'year' and await pg.evaluate("document.querySelectorAll('.sk[data-id]').length") == 3, 'touching a date opens the year')
        days = await pg.evaluate("document.querySelectorAll('#page .col').length")
        ok(days >= 8, f'every day keeps a narrow column in the year ({days} columns)')
        await pg.screenshot(path='/tmp/imp/year.png')
        await pg.click('.sk[data-id]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("zoom") == 'day', 'touching a stroke returns to that day')
        ok(not errs, f'no page errors {errs}')
        await b.close()
asyncio.run(main())
