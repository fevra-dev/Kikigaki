# Metadata hygiene of exports (Subrosa metadata-hygiene: archive + audio). Inspects real exported files with
# independent tools: Python's zipfile and ffprobe. Needs ffprobe on PATH.
import asyncio, json, os, subprocess, tempfile, zipfile
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
OUT = tempfile.mkdtemp()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m) or c
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        c = await b.new_context(accept_downloads=True, locale='en-US', viewport={'width': 412, 'height': 915})
        pg = await c.new_page(); await pg.goto(U); await pg.wait_for_timeout(400)
        await pg.evaluate("""async()=>{const p=new Float32Array(48000).map((_,i)=>Math.sin(i/9)*.3);
          await store.save({id:Date.UTC(2026,10,6,23),tz:540,dur:1,db:Array(10).fill(-30),place:{lat:35.32,lon:139.55,p:2}},await KA.opus(p,48000));
          await store.save({id:Date.UTC(2026,10,7,3),tz:540,dur:1,db:Array(10).fill(-30),place:null},KA.flac(p,48000,24));await load();render()}""")
        async def export(fmt, places):
            await pg.click('#cfg'); await pg.click(f'[data-k="fmt"] [data-v="{fmt}"]'); await pg.click(f'[data-k="places"] [data-v="{places}"]')
            async with pg.expect_download() as d: await pg.click('#export')
            p = f'{OUT}/{fmt}-{places}.zip'; await (await d.value).save_as(p); await pg.click('#close'); return p
        ok(await pg.evaluate("cfg.places") == 'out', 'places are left out of exports by default')
        a = await export('orig', 'out'); w = await export('wav', 'in')
        await b.close()
    for path, places in [(a, 'out'), (w, 'in')]:
        z = zipfile.ZipFile(path)
        infos = z.infolist()
        # each sound is dated when it was recorded (wall clock where recorded, as in its name); the index with the newest
        # recording. Nothing carries the moment of export. (Was 1980-01-01 for every entry, which phones showed as the date.)
        dates = {i.filename: i.date_time for i in infos}
        want = {n: ((2026, 11, 7, 8, 0, 0) if '080000' in n else (2026, 11, 7, 12, 0, 0)) for n in dates if n.startswith('audio/')}
        want['kikigaki.json'] = (2026, 11, 7, 12, 0, 0)
        ok(dates == want and len(want) == 3, f'{os.path.basename(path)}: entries dated when recorded {dates}')
        ok(all(not i.extra for i in infos) and not z.comment, f'{os.path.basename(path)}: no extra fields, no archive comment')
        ok(all(not i.filename.startswith('/') and '..' not in i.filename for i in infos), f'{os.path.basename(path)}: relative paths only')
        meta = json.loads(z.read('kikigaki.json'))
        has = [t['place'] is not None for t in meta['takes']]
        ok(has == ([False, False] if places == 'out' else [True, False]), f'{os.path.basename(path)}: places {"left out" if places == "out" else "included only where stamped"} {has}')
        for i in infos:
            if not i.filename.startswith('audio/'): continue
            f = os.path.join(OUT, os.path.basename(i.filename)); open(f, 'wb').write(z.read(i))
            pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', f], capture_output=True, text=True).stdout)
            tags = {**pr['format'].get('tags', {}), **{k: v for s in pr['streams'] for k, v in s.get('tags', {}).items()}}
            st = pr['streams'][0]
            ok(not {k: v for k, v in tags.items() if k.lower() not in ('encoder',)} and st['channels'] == 1 and st['sample_rate'] == '48000',
               f'{i.filename}: {st["codec_name"]}, mono 48 kHz, tags={tags or "none"}')
asyncio.run(main())
