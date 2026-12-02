"""Builds every app/store icon from the brush 聞 (design/logo/brush/source.jpg).

Run:  uv run --with pillow --with numpy --with scipy python design/brush-icon.py
Output is committed. The ink is lifted off the painting as an alpha layer; the vermilion ground is
regenerated full-bleed from colours and streak direction sampled from the painting, because the
original painting stops at a framed square and an adaptive icon layer needs paint to all edges.
"""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f'{ROOT}/design/logo/brush'
RES = f'{ROOT}/android/app/src/main/res'
N = 1024                      # master canvas = one 108 dp adaptive layer
CHAR_OF_VISIBLE = 0.64        # character height as a share of the visible 72 dp
rng = np.random.default_rng(1795290520521)

src = np.asarray(Image.open(f'{OUT}/source.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(float)

# 1. The vermilion square (rows/cols that are mostly orange), stepped inside its thin border line.
orange = (src[..., 0] > 150) & (src[..., 1] < 120) & (src[..., 2] < 100)
cols = np.where(orange.mean(0) > 0.5)[0]; rows = np.where(orange.mean(1) > 0.5)[0]
m = 16
x0, x1, y0, y1 = cols.min() + m, cols.max() - m, rows.min() + m, rows.max() - m
sq = src[y0:y1, x0:x1]

# 2. Local paper colour under the ink (normalised blur of ink-free pixels).
ink_mask = binary_dilation(sq[..., 0] < 140, iterations=10)
w = (~ink_mask).astype(float)
paper = np.stack([gaussian_filter(sq[..., c] * w, 28) / np.maximum(gaussian_filter(w, 28), 1e-3) for c in range(3)], 2)

# 3. Ink alpha: how far each pixel's red falls from the paper toward the ink.
ink_rgb = np.median(sq[sq[..., 0] < 45], axis=0)
alpha = np.clip((paper[..., 0] - sq[..., 0]) / (paper[..., 0] - ink_rgb[0]), 0, 1)
alpha[alpha < 0.06] = 0                                    # paper grain is not ink
alpha = alpha * (1 - np.clip((sq[..., 0] - 150) / 30, 0, 1))  # bright orange is never ink
ys, xs = np.where(alpha > 0.5)
bx0, bx1, by0, by1 = xs.min(), xs.max(), ys.min(), ys.max()
ink_crop = alpha[by0:by1 + 1, bx0:bx1 + 1]
print('ink colour', ink_rgb.round(), 'character box', bx1 - bx0, 'x', by1 - by0)

# 4. Full-bleed ground: low-frequency wash + horizontal brush streaks + paper grain, mapped onto the
#    painting's own colour range (non-ink pixels, ordered by brightness).
pix = sq[~ink_mask]; lum = pix.mean(1)
lo, hi = np.percentile(lum, [2, 97]); pix = pix[(lum >= lo) & (lum <= hi)]; order = np.argsort(pix.mean(1))  # no near-white paper, no ink fringe
ramp = np.stack([np.interp(np.linspace(0, 1, 256), np.linspace(0, 1, len(order)), pix[order, c]) for c in range(3)], 1)
def noise(sy, sx): n = gaussian_filter(rng.standard_normal((N, N)), (sy, sx), mode='wrap'); return (n - n.mean()) / n.std()
field = 0.55 * noise(90, 90) + 0.35 * noise(7, 110) + 0.2 * noise(2, 22)
field = gaussian_filter(field, 0.6)
t = np.clip(0.5 + 0.21 * field, 0, 1)
ground = ramp[(t * 255).astype(int)] + rng.normal(0, 3.2, (N, N, 1))   # grain
ground = np.clip(ground, 0, 255)

def place_ink(size, char_px):
    """Ink alpha on a size x size canvas, character centred and char_px tall."""
    k = char_px / ink_crop.shape[0]
    a = Image.fromarray((ink_crop * 255).astype(np.uint8)).resize((max(1, round(ink_crop.shape[1] * k)), round(char_px)), Image.LANCZOS)
    c = Image.new('L', (size, size), 0); c.paste(a, ((size - a.width) // 2, (size - a.height) // 2)); return c

def ground_img(size): return Image.fromarray(ground.astype(np.uint8)).resize((size, size), Image.LANCZOS)

def composite(size, char_px):
    g = ground_img(size); a = place_ink(size, char_px)
    ink = Image.new('RGB', (size, size), tuple(int(v) for v in ink_rgb)); g.paste(ink, (0, 0), a); return g

def masked(im, shape):
    s = im.width; big = im.resize((s * 4, s * 4), Image.LANCZOS); mk = Image.new('L', big.size, 0); d = ImageDraw.Draw(mk)
    if shape == 'round': d.ellipse((0, 0, s * 4 - 1, s * 4 - 1), 255)
    else: d.rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=s * 4 * 0.18, fill=255)
    o = Image.new('RGBA', big.size, (0, 0, 0, 0)); o.paste(big, (0, 0), mk); return o.resize((s, s), Image.LANCZOS)

# Adaptive layers (108 dp canvas; launchers show the centre 72 dp, so the character is sized against that).
char_on_layer = CHAR_OF_VISIBLE * 72 / 108
for d, mult in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    L = int(108 * mult); S = int(48 * mult); p = f'{RES}/mipmap-{d}'
    ground_img(L).save(f'{p}/ic_launcher_background.png')
    a = place_ink(L, L * char_on_layer)
    fg = Image.new('RGBA', (L, L), tuple(int(v) for v in ink_rgb) + (0,)); fg.putalpha(a); fg.save(f'{p}/ic_launcher_foreground.png')
    mono = Image.new('RGBA', (L, L), (255, 255, 255, 0)); mono.putalpha(a); mono.save(f'{p}/ic_launcher_monochrome.png')
    flat = composite(S, S * CHAR_OF_VISIBLE)                   # legacy (API 24-25): the visible 72 dp
    masked(flat, 'square').save(f'{p}/ic_launcher.png'); masked(flat, 'round').save(f'{p}/ic_launcher_round.png')

# Store and iOS icons: full square, the stores apply their own mask.
for path, s in [(f'{ROOT}/fastlane/metadata/android/en-US/images/icon.png', 512), (f'{ROOT}/fastlane/metadata/android/ja-JP/images/icon.png', 512),
                (f'{ROOT}/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024),
                (f'{OUT}/icon-512.png', 512), (f'{OUT}/icon-1024.png', 1024)]:
    composite(s, s * CHAR_OF_VISIBLE).save(path)
ground_img(N).save(f'{OUT}/ground-1024.png')
ink_full = Image.new('RGBA', (N, N), tuple(int(v) for v in ink_rgb) + (0,)); ink_full.putalpha(place_ink(N, N * CHAR_OF_VISIBLE)); ink_full.save(f'{OUT}/ink-1024.png')
print('icons written')
