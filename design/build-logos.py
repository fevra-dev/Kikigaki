# Builds design/logos.html from strokes drawn by the app's own brushes.
# 1) serve www on :8765   2) python3 /tmp/logo.py (or a script that draws your real recording) -> /tmp/logo.json
# 3) python3 design/build-logos.py
import json, re, base64, itertools, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open('/tmp/logo.json')); S = d['s']
font = base64.b64encode(open(f'{ROOT}/www/fonts/kikigaki-serif.woff2', 'rb').read()).decode()
cnt = itertools.count()

def uniq(svg):  # each copy gets its own gradient ids, so light and dark tiles keep their own ink
    n = next(cnt)
    for i in set(re.findall(r'\bid="([^"]+)"', svg)):
        svg = svg.replace(f'id="{i}"', f'id="{i}_{n}"').replace(f'url(#{i})', f'url(#{i}_{n})').replace(f'href="#{i}"', f'href="#{i}_{n}"')
    return re.sub(r'\swidth="[\d.]+"\s+height="[\d.]+"', '', svg, count=1)

def stroke(k, night):
    return uniq(S['ink' + ('#e3e1d8' if night else '#1b1c1d')] if k == 'ink' else S[k])

P = {'day': ('#e6e5dd', '#1b1c1d', '#bb2f1c'), 'night': ('#141516', '#e3e1d8', '#e5543c')}
CUT = '#f4f1ea'   # the cut-away letter of a white-letter seal stays paper-white on any ground

def tile(c, mode, size, shape):
    paper, ink, shu = P[mode]; night = mode == 'night'
    r = {'square': '22%', 'circle': '50%'}[shape]
    inner = {
        'A': f'<div class="st" style="height:74%">{stroke("living", night)}</div><i class="seal" style="width:8%;height:8%;left:62%;top:76%;background:{shu}"></i>',
        'B': f'<div class="st" style="height:96%">{stroke("ink", night)}</div>',
        'C': f'<div class="sq" style="background:{shu};color:{CUT}"><span>聞</span></div>',
        'D': f'<div class="st" style="height:74%;left:45%">{stroke("hone", night)}</div><div class="sq small" style="background:{shu};color:{CUT};left:60%;top:72%"><span>聞</span></div>',
        'E': f'<i class="ring" style="border-color:{shu}"></i><i class="core" style="background:{shu}"></i><div class="st" style="height:54%;top:66%">{stroke("hihaku", night)}</div>',
        'F': f'<div class="word" style="font-size:{size*.12:.1f}px;color:{ink}">聞き書き</div><i class="seal" style="width:7%;height:7%;left:46.5%;top:80%;background:{shu}"></i>',
    }[c]
    return f'<div class="tile" style="--ink:{ink};--paper:{paper};background:{paper};width:{size}px;height:{size}px;border-radius:{r}">{inner}</div>'

C = [('A', '一筆 · One stroke', 'Living brush drawing "ki-ki-ga-ki": four swells, the loud "ga" third. A small square seal, straight.'),
     ('B', '墨 · Ink', 'The same sound in the Ink brush: bleed, dry edges, a hidden-tip start. No seal; the stroke is the mark.'),
     ('C', '印 · Seal', 'A white-letter seal (白文印): 聞 cut into vermilion. The stamp you press in the app, as the app itself.'),
     ('D', '骨と印 · Bone and seal', 'Bone brush with a small 聞 seal at its foot, the way a calligrapher signs a sheet.'),
     ('E', '録 · Ring to stroke', 'The record button (ring and core) with the sound falling from it as Flying White.'),
     ('F', '縦書き · Wordmark', '聞き書き written vertically in the app\'s serif, sealed beneath. Better as a listing header than an icon.')]
rows = ''
for k, name, desc in C:
    rows += f'<section><h2>{name}</h2><p>{desc}</p><div class="set">'
    rows += tile(k, 'day', 168, 'square') + tile(k, 'night', 168, 'square') + tile(k, 'day', 168, 'circle')
    rows += f'<div class="smalls">{tile(k, "day", 56, "square")}{tile(k, "night", 56, "square")}{tile(k, "day", 36, "circle")}</div></div></section>'

html = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kikigaki — logo options</title>
<style>
@font-face{{font-family:K;src:url(data:font/woff2;base64,{font}) format("woff2")}}
body{{margin:0;padding:32px 24px 64px;background:#efeee8;color:#1b1c1d;font:15px/1.7 K,serif;letter-spacing:.05em}}
h1{{font-weight:400;font-size:20px;margin:0 0 4px}} .lede{{color:#5c5b55;font-size:13px;margin:0 0 28px;max-width:640px}}
section{{padding:24px 0;border-top:1px solid #1b1c1d22}} h2{{font-weight:400;font-size:16px;margin:0}} section p{{margin:2px 0 16px;color:#5c5b55;font-size:12px;max-width:620px}}
.set{{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end}} .smalls{{display:flex;gap:12px;align-items:flex-end}}
.tile{{position:relative;overflow:hidden;flex:none;box-shadow:0 1px 2px #0002}}
.st{{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}} .st svg{{height:100%;width:auto;display:block;overflow:visible}}
.br .ink{{fill:var(--ink)}} .br .line{{fill:none;stroke:var(--ink);stroke-linecap:round;stroke-linejoin:round}} .br .faint{{opacity:.4}} .br .gap{{fill:none;stroke:var(--paper)}} stop{{stop-color:var(--ink)}}
.seal{{position:absolute;display:block;border-radius:1px}}
.sq{{position:absolute;left:50%;top:50%;width:56%;height:56%;transform:translate(-50%,-50%);border-radius:3%;display:flex;align-items:center;justify-content:center;container-type:size}}
.sq span{{font-family:K,serif;font-size:70cqh;line-height:1}} .sq.small{{width:20%;height:20%;transform:none}} .sq.small span{{font-size:74cqh}}
.ring{{position:absolute;left:50%;top:24%;width:26%;height:26%;transform:translate(-50%,-50%);border:1.4px solid;border-radius:52% 48% 50% 50%/50% 54% 46% 50%;box-sizing:border-box}}
.core{{position:absolute;left:50%;top:24%;width:8%;height:8%;transform:translate(-50%,-50%);border-radius:50%}}
.word{{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);writing-mode:vertical-rl;white-space:nowrap;font-family:K,serif;letter-spacing:.1em;line-height:1}}
</style></head><body>
<h1>聞き書き — logo options</h1>
<p class="lede">The strokes come from the app's own brushes, drawn from a stand-in "ki-ki-ga-ki" loudness shape: four swells, with the loud "ga" third. Once you record yourself saying it, the same code draws the real one. Each idea is shown light, dark, in a round Android mask, and at launcher sizes (56 and 36 px). Every seal is straight.</p>
{rows}
</body></html>'''
open(f'{ROOT}/design/logos.html', 'w').write(html)
print('design/logos.html written')
