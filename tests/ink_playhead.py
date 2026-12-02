import asyncio
from playwright.async_api import async_playwright
U = 'http://localhost:8765/index.html'
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m)

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        c = await b.new_context(locale='en-US', viewport={'width': 390, 'height': 780})
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.setItem('brush', 'ink')")
        await pg.goto(U); await pg.wait_for_timeout(400)
        await pg.set_input_files('#file', '/tmp/imp/chirp.mp3'); await pg.wait_for_timeout(2500)
        ok(await pg.evaluate("takes.length") == 1, 'sample take imported')

        # Ink colour is baked into the image: changing it must redraw, or the stroke vanishes against the paper.
        src0 = await pg.get_attribute('.sk[data-id] img', 'src')
        await pg.click('#cfg'); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('.more').open = true")
        await pg.click('[data-k="tone"] [data-v="warm"]'); await pg.wait_for_timeout(300)
        src1 = await pg.get_attribute('.sk[data-id] img', 'src')
        ink = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")
        svg = await pg.evaluate("async u => (await fetch(u)).text()", src1)
        ok(src1 != src0 and ink in svg, f'warm ink redraws the stroke in {ink}')
        await pg.click('[data-k="paper"] [data-v="night"]'); await pg.wait_for_timeout(300)
        ink2 = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()")
        svg2 = await pg.evaluate("async () => (await fetch(document.querySelector('.sk[data-id] img').src)).text()")
        ok(ink2 != ink and ink2 in svg2, f'night paper redraws with light ink {ink2}')
        await pg.click('[data-k="paper"] [data-v="auto"]'); await pg.click('[data-k="tone"] [data-v="sumi"]')
        ok('latest recording' in (await pg.text_content('#pv-note')), 'brush previews say what they are drawn from')

        # Wording: one section called Files, Export said once, short import note, no video types.
        txt = await pg.evaluate("[...document.querySelectorAll('#sheet *')].filter(e => !e.children.length).map(e => e.textContent.trim())")
        ok('Files' in txt and 'Keeping' not in txt, 'section is called Files')
        ok(sum(t.startswith('Export') for t in txt) == 1, 'Export appears once')
        note = [t for t in txt if t.startswith('A Kikigaki export')][0]
        ok('m4a, mp3' in note and 'wav' not in note, 'import note names m4a and mp3 only')
        acc = await pg.get_attribute('#file', 'accept')
        ok('.webm' not in acc and '.3gp' not in acc, 'file input asks for no video types')

        # Playhead: each style, follows the spine, reaches the very end, then fades.
        for style in ['line', 'dot', 'reveal']:
            await pg.click(f'[data-k="ph"] [data-v="{style}"]')
            await pg.click('#close'); await pg.wait_for_timeout(500)
            r = await pg.evaluate("""async () => {
              const el = document.querySelector('.sk[data-id]'), id = +el.dataset.id, art = el.querySelector('svg,img'); let max = 0, done = false, cls = '';
              const off = art.getBoundingClientRect().top - el.getBoundingClientRect().top;
              play(id, el);
              await new Promise(res => { const tick = () => { const p = playing?.ph || el.querySelector('.ph');
                if (p) { cls = p.className; const m = /translate\\(([-\\d.]+)px, ([-\\d.]+)px\\)/.exec(p.style.transform); let y = m ? +m[2] : 0;
                  const g = /(?:#000|rgb\\(0, 0, 0\\)) ([-\\d.]+)px/.exec(art.style.maskImage || art.style.webkitMaskImage || ''); if (g) y = +g[1] + off;
                  max = Math.max(max, y); if (p.classList.contains('done') || playing?.ended) done = true; }
                if (!playing) return res(); requestAnimationFrame(tick); }; tick(); });
              await new Promise(r => setTimeout(r, 700));
              return { max, h: el.clientHeight, done, cls, gone: !el.querySelector('.ph') && !(art.style.maskImage || art.style.webkitMaskImage) }; }""")
            ok(style in r['cls'].split() and r['done'] and r['gone'] and abs(r['max'] - r['h']) < .6,
               f"{style}: reaches the end ({r['max']:.1f} of {r['h']} px), fades, is removed")
            if style == 'reveal':
                fade = await pg.evaluate("""(() => { const el = document.querySelector('.sk[data-id]'); play(+el.dataset.id, el);
                  return new Promise(r => setTimeout(() => { const a = el.querySelector('svg,img'); stopPlay(); const seen = [];
                    const f = () => { const m = /rgba\\(0, 0, 0, ([\\d.]+)\\)/.exec(a.style.maskImage || a.style.webkitMaskImage || ''); seen.push(m ? +(+m[1]).toFixed(2) : 1); seen.length < 50 ? requestAnimationFrame(f) : r(seen); }; f(); }, 900)); })()""")
                ok(fade[0] < .4 and fade[-1] == 1 and any(.4 < x < .95 for x in fade), f'Reveal: stopping inks the rest back in gradually {fade[:1]}→{fade[-1]}')
                ok('rgba(0, 0, 0, 0.25)' in (await pg.evaluate("(() => { const el = document.querySelector('.sk[data-id]'); play(+el.dataset.id, el); return new Promise(r => setTimeout(() => { const a = el.querySelector('svg,img'); const m = a.style.maskImage || a.style.webkitMaskImage; stopPlay(); r(m + ' ' + document.querySelectorAll('.ph').length); }, 900)); })()")), 'Reveal dims only the stroke itself (a mask), nothing beside it')
            await pg.click('#cfg'); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('.more').open = true")
        ax = await pg.evaluate("(() => { const t = takes[0]; const f = KB.axis(t, S, inkOpts(false)); return [0, .5, 1].map(u => +f(u).toFixed(2)); })()")
        ok(any(abs(x) > 0 for x in ax), f'Ink playhead follows the sway of the stroke {ax}')
        # Scrub: a vertical drag along a stroke jumps there and keeps playing; a stop fades instead of cutting.
        await pg.click('#close'); await pg.wait_for_timeout(500)
        box = await pg.evaluate("(() => { const _e = document.querySelector('.sk[data-id]'); _e.scrollIntoView({ inline: 'center', block: 'nearest' }); const r = _e.getBoundingClientRect(); return [r.x + r.width / 2, r.y, r.height]; })()")
        x, y0, hh = box
        await pg.mouse.move(x, y0 + 2); await pg.mouse.down()
        for k in range(1, 9): await pg.mouse.move(x, y0 + 2 + hh * .7 * k / 8); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(400)
        sc = await pg.evaluate("({ t: playing?.v?.pos(), len: playing?.v?.len(), n: takes.length, web: !!playing?.v?.g })")
        ok(sc['web'], 'plays through Web Audio (exact length, exact jumps)')
        # past the end: after a take finishes, dragging back into it plays again
        await pg.wait_for_timeout(4500)
        await pg.mouse.move(x, y0 + hh * .2); await pg.mouse.down()
        for k in range(1, 6): await pg.mouse.move(x, y0 + hh * (.2 + .06 * k)); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(300)
        again = await pg.evaluate("({ u: playing && playing.v.pos() / playing.v.len(), on: !!playing?.v?.playing() })")
        ok(again['on'] and .4 < again['u'] < .7, f"after the end, a drag plays again from there ({again['u']})")
        await pg.mouse.move(x, y0 + 2); await pg.mouse.down()
        for k in range(1, 9): await pg.mouse.move(x, y0 + 2 + hh * .7 * k / 8); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(300)
        sc = await pg.evaluate("({ t: playing?.v?.pos(), len: playing?.v?.len(), n: takes.length, web: !!playing?.v?.g })")
        ok(sc['t'] is not None and sc['t'] / sc['len'] > .55 and sc['n'] == 1, f"drag along the stroke scrubs to {sc['t'] and sc['t'] / sc['len']:.2f} and erases nothing")
        g = await pg.evaluate("new Promise(r => { const p = playing; stopPlay(); const v = []; const f = () => { v.push(p.v.g ? +p.v.g.gain.value.toFixed(2) : -1); v.length < 16 ? setTimeout(f, 25) : r(v); }; f(); })")
        ok(g[0] > .5 and g[-1] < .05 and any(.05 < v < .95 for v in g), f'stopping fades out rather than cutting {g[:6]}…')
        # the last 50 ms ease to silence, so a take cut mid-sound never clicks
        endg = await pg.evaluate("""new Promise(r => { stopPlay(); const el = document.querySelector('.sk[data-id]'); play(+el.dataset.id, el, .97);
          const seen = []; const f = () => { const p = playing; if (p?.v?.g) seen.push(+p.v.g.gain.value.toFixed(3)); if (!p || p.ended) return r(seen); requestAnimationFrame(f); }; setTimeout(f, 50); })""")
        ok(len(endg) > 3 and min(endg[-3:]) < .3, f'gain eases to silence at the very end {endg[-3:]}')
        ok([await pg.text_content(f'#pick button[data-u="{u}"]') for u in (10, 15, 30)] == ['10s', '15s', '30s'], 'durations read 10s 15s 30s in English')
        # durations: follow the language unless chosen; kanji can be kept in English
        await pg.click('#cfg'); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('.more').open = true")
        await pg.click('[data-k="num"] [data-v="kanji"]'); await pg.wait_for_timeout(100)
        k = [await pg.text_content(f'#pick button[data-u="{u}"]') for u in (10, 15, 30)]
        await pg.click('[data-k="lang"] [data-v="ja"]'); await pg.click('[data-k="num"] [data-v="arabic"]'); await pg.wait_for_timeout(100)
        a = [await pg.text_content(f'#pick button[data-u="{u}"]') for u in (10, 15, 30)]
        ok(k == ['十', '十五', '三十'] and a == ['10s', '15s', '30s'], f'duration numerals are a choice in either language {k} {a}')
        await pg.click('[data-k="lang"] [data-v="en"]'); await pg.click('#close')
        # a tap just below the end of a stroke plays it
        b2 = await pg.evaluate("(() => { stopPlay(); const _e = document.querySelector('.sk[data-id]'); _e.scrollIntoView({ inline: 'center', block: 'nearest' }); const r = _e.getBoundingClientRect(); return [r.x + r.width / 2, r.bottom + 30]; })()")
        await pg.wait_for_timeout(400); await pg.mouse.click(*b2); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!playing"), 'a tap just below the stroke plays it')
        await pg.evaluate("stopPlay()"); await pg.wait_for_timeout(400)
        b3 = await pg.evaluate("(() => { const _e = document.querySelector('.sk[data-id]'); _e.scrollIntoView({ inline: 'center', block: 'nearest' }); const r = _e.getBoundingClientRect(); return [r.x + r.width / 2, r.bottom + 120]; })()")
        await pg.mouse.click(*b3); await pg.wait_for_timeout(400)
        ok(not await pg.evaluate("!!playing"), 'empty paper further down stays still')
        # keyboard: arrows scrub; a scrub the browser cancels must not freeze the playhead
        kb = await pg.evaluate("""new Promise(r => { stopPlay(); const el = document.querySelector('.sk[data-id]'); el.focus();
          const key = k => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
          setTimeout(() => { key('ArrowDown'); setTimeout(() => { key('ArrowDown'); key('ArrowDown'); setTimeout(() => r({ u: playing && playing.v ? playing.v.pos() / playing.v.len() : -1, drag: !!playing?.drag }), 500); }, 500); }, 400); })""")
        ok(kb['u'] > .1 and not kb['drag'], f"arrow keys scrub ({kb['u']:.2f}) and release the playhead")
        fz = await pg.evaluate("""new Promise(r => { const el = document.querySelector('.sk[data-id]'), b = el.getBoundingClientRect(), x = b.x + b.width / 2;
          const ev = (t, y) => (t === 'pointerdown' ? el : t === 'pointercancel' ? page : page).dispatchEvent(new PointerEvent(t, { pointerId: 31, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
          ev('pointerdown', b.y + 10); ev('pointermove', b.y + 40); ev('pointermove', b.y + 70); ev('pointercancel', b.y + 70); window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 31 }));
          setTimeout(() => r(!!playing?.drag), 200); })""")
        ok(not fz, 'a cancelled scrub does not freeze the playhead')
        await pg.evaluate("stopPlay()"); await pg.wait_for_timeout(400)
        # a pinch that starts on a stroke must not play it
        pinch = await pg.evaluate("""new Promise(r => { stopPlay(); const el = document.querySelector('.sk[data-id]'), b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + 20;
          const ev = (t, id, dx) => (t === 'pointerdown' ? el : window).dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x + dx, clientY: y, bubbles: true, pointerType: 'touch' }));
          ev('pointerdown', 11, 0); setTimeout(() => { ev('pointerdown', 12, 60); setTimeout(() => { ev('pointerup', 11, 0); ev('pointerup', 12, 60); setTimeout(() => r(!!playing), 400); }, 80); }, 40); })""")
        ok(not pinch, 'a pinch starting on a stroke does not play it')
        ok(not errs, f'no page errors {errs}')
        await b.close()
asyncio.run(main())
