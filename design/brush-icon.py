"""Builds every app/store icon from the brush 聞 (design/logo/brush/source.jpg).

Run:  uv run --with pillow --with numpy --with scipy python design/brush-icon.py
Output is committed.

The painting stops at a framed square on washi. The icon keeps the painting's own watercolour (its
rawness is the point): the vermilion square, stepped inside its border line, stays where it is, and
the margin is filled with the same painting's paper, ink removed and enlarged behind it. The whole
face (original ink included) is the adaptive background; the foreground is empty. The ink is lifted
off as an alpha layer only for the monochrome themed icon.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import binary_dilation, gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f'{ROOT}/design/logo/brush'
RES = f'{ROOT}/android/app/src/main/res'
N = 1024                      # the icon face: what a launcher shows (72 dp of the 108 dp layer)

src = np.asarray(Image.open(f'{OUT}/source.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(float)

# 1. The vermilion square (rows/cols that are mostly orange), stepped inside its thin border line.
orange = (src[..., 0] > 150) & (src[..., 1] < 120) & (src[..., 2] < 100)
cols = np.where(orange.mean(0) > 0.5)[0]; rows = np.where(orange.mean(1) > 0.5)[0]
m = 14
x0, x1, y0, y1 = cols.min() + m, cols.max() - m, rows.min() + m, rows.max() - m
sq = src[y0:y1, x0:x1]

# 2. Paper under the ink: normalised blur of ink-free pixels (ink found on the red channel, widened
#    so dark halos around strokes do not leak into the paper).
ink_mask = binary_dilation(sq[..., 0] < 140, iterations=10)
w = (~ink_mask).astype(float)
paper = np.stack([gaussian_filter(sq[..., c] * w, 28) / np.maximum(gaussian_filter(w, 28), 1e-3) for c in range(3)], 2)

# 3. Ink alpha: how far each pixel's red falls from the paper toward the ink.
ink_rgb = np.median(sq[sq[..., 0] < 45], axis=0)
alpha = np.clip((paper[..., 0] - sq[..., 0]) / (paper[..., 0] - ink_rgb[0]), 0, 1)
alpha[alpha < 0.06] = 0                                        # paper grain is not ink
alpha = alpha * (1 - np.clip((sq[..., 0] - 150) / 30, 0, 1))   # bright orange is never ink

# 4. Ground, full face: the square's own paper (original pixels wherever there is no ink), and behind
#    it the same paper enlarged to fill the margin, joined with a soft edge.
sq_paper = np.where(alpha[..., None] > 0, paper, sq)
margin = gaussian_filter(np.where(w[..., None] > 0, sq, paper), (1.2, 1.2, 0))
ground = Image.fromarray(np.clip(margin, 0, 255).astype(np.uint8)).resize((N, N), Image.LANCZOS)
inner = Image.fromarray(np.clip(sq_paper, 0, 255).astype(np.uint8))
feather = Image.new('L', inner.size, 0)
ImageDraw.Draw(feather).rectangle((20, 20, inner.width - 20, inner.height - 20), 255)
ground.paste(inner, (x0, y0), feather.filter(ImageFilter.GaussianBlur(10)))
ink_face = Image.new('L', (N, N), 0); ink_face.paste(Image.fromarray((alpha * 255).astype(np.uint8)), (x0, y0))
INK = tuple(int(v) for v in ink_rgb)
print('ink colour', INK, 'square', (x0, y0, x1, y1))


# The face keeps the painting's ORIGINAL ink (its brown-black tone and dry-brush texture); a flat
# single-colour ink layer read as printed. So the visible icon is one image, and the ink alpha is
# used only for the monochrome themed icon, which is single-colour by definition.
face_img = ground.copy()
face_img.paste(Image.fromarray(np.clip(sq, 0, 255).astype(np.uint8)), (x0, y0), feather.filter(ImageFilter.GaussianBlur(10)))


def face(size):
    return face_img.resize((size, size), Image.LANCZOS)


# The 108 dp layer = the face in the centre 72 dp plus an 18 dp ring (seen only in launcher motion),
# filled by mirroring the face's edge.
pad = N // 4
ground_layer = Image.fromarray(np.pad(np.asarray(face_img), ((pad, pad), (pad, pad), (0, 0)), mode='symmetric'))
ink_layer = Image.new('L', (N + 2 * pad,) * 2, 0); ink_layer.paste(ink_face, (pad, pad))


def masked(im, shape):
    s = im.width; big = im.resize((s * 4, s * 4), Image.LANCZOS); mk = Image.new('L', big.size, 0); d = ImageDraw.Draw(mk)
    if shape == 'round': d.ellipse((0, 0, s * 4 - 1, s * 4 - 1), 255)
    else: d.rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=s * 4 * 0.18, fill=255)
    o = Image.new('RGBA', big.size, (0, 0, 0, 0)); o.paste(big, (0, 0), mk); return o.resize((s, s), Image.LANCZOS)


for d, mult in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    L = int(108 * mult); S = int(48 * mult); p = f'{RES}/mipmap-{d}'
    ground_layer.resize((L, L), Image.LANCZOS).save(f'{p}/ic_launcher_background.png')
    a = ink_layer.resize((L, L), Image.LANCZOS)
    Image.new('RGBA', (L, L), (0, 0, 0, 0)).save(f'{p}/ic_launcher_foreground.png')  # ink is in the background image
    mono = Image.new('RGBA', (L, L), (255, 255, 255, 0)); mono.putalpha(a); mono.save(f'{p}/ic_launcher_monochrome.png')
    flat = face(S)                                             # legacy (API 24-25)
    masked(flat, 'square').save(f'{p}/ic_launcher.png'); masked(flat, 'round').save(f'{p}/ic_launcher_round.png')

# Store and iOS icons: full square, the stores apply their own mask.
for path, s in [(f'{ROOT}/fastlane/metadata/android/en-US/images/icon.png', 512), (f'{ROOT}/fastlane/metadata/android/ja-JP/images/icon.png', 512),
                (f'{ROOT}/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024),
                (f'{OUT}/icon-512.png', 512), (f'{OUT}/icon-1024.png', 1024)]:
    face(s).save(path)
ground.save(f'{OUT}/ground-1024.png')
ink_full = Image.new('RGBA', (N, N), INK + (0,)); ink_full.putalpha(ink_face); ink_full.save(f'{OUT}/ink-1024.png')
print('icons written')
