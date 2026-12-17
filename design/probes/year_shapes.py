# How alike do takes look in the year view? Ports lift() + silhouette() from www/app.js and measures, over real takes
# from an export's kikigaki.json, at each sensitivity:
#   sat      share of the take drawn at full width (envelope >= .98): flat, saturated bars look alike
#   spread   std of the half-width inside one take, px: how much the outline moves
#   distinct mean pairwise L1 between takes' outlines (resampled to 60 rows), px: how different two takes look
# python3 -I design/probes/year_shapes.py PATH/kikigaki.json
import json, sys, itertools, statistics as st
FLOOR, RANGE = [-48, -58, -68], 46

def lift(db):
    v = sorted(x for x in db if x > -90); p90 = v[int(len(v) * .9)] if v else -90
    g = max(0, min(20, (-22 - p90) * .75)); return [x + g for x in db] if g >= .5 else db

def smooth(e, k):
    n = len(e); return [sum(e[max(0, i - k):min(n, i + k + 1)]) / (min(n, i + k + 1) - max(0, i - k)) for i in range(n)]

def ss(x): x = min(1, max(0, x)); return x * x * (3 - 2 * x)

def env(db, sens): fl = FLOOR[sens]; return [min(1, max(0, (v - fl) / RANGE)) for v in lift(db)]

def taper(i, n): return min(1, .5 + i * .25) * min(1, .35 + (n - 1 - i) * .2)

def current(db, sens):
    e = env(db, sens); sm = smooth(e, 3); n = len(e)
    return e, [(.35 + sm[i] * 2.5) * taper(i, n) for i in range(n)]

def candidate(db, sens):
    e = env(db, sens); n = len(e); q = sorted(e); lo, hi = q[int(n * .05)], q[min(n - 1, int(n * .98))]
    c = [ss((x - lo) / (hi - lo)) if hi - lo > .02 else x for x in e]
    m = [.55 * c[i] + .45 * e[i] for i in range(n)]       # own range for shape, absolute level still counts
    sm = smooth(m, 1)
    return e, [(.3 + sm[i] * 2.55) * taper(i, n) for i in range(n)]

def resample(w, k=60): n = len(w); return [w[min(n - 1, int(i * (n - 1) / (k - 1)))] for i in range(k)]

takes = [t for t in json.load(open(sys.argv[1]))['takes'] if len(t.get('db') or []) > 1]
print(f'{len(takes)} takes')
print(f"{'variant':10} {'sens':6} {'sat':>6} {'spread':>7} {'distinct':>9}")
for name, f in (('current', current), ('candidate', candidate)):
    for sens, sn in enumerate(('low', 'medium', 'high')):
        outs = [f(t['db'], sens) for t in takes]
        sat = st.mean(sum(x >= .98 for x in e) / len(e) for e, _ in outs)
        spread = st.mean(st.pstdev(w) for _, w in outs)
        rs = [resample(w) for _, w in outs]
        dist = st.mean(sum(abs(a - b) for a, b in zip(x, y)) / len(x) for x, y in itertools.combinations(rs, 2))
        print(f'{name:10} {sn:6} {sat:6.2f} {spread:7.2f} {dist:9.2f}')
