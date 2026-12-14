"""Cut the light-on-black ground sigils of kit sheet 10 (one per family).

As cut-black.py: alpha = the brightest channel, colour = colour / alpha, so the
glow composites with plain alpha blending. The painting came back as 3 rows of
4 (rows 2 and 3 are the same four); rows 1-2 are the families in order.

    python reports/smash-b/cut-sigils.py
"""
import os
import numpy as np
from PIL import Image

SRC = 'art-sheets/painted/kit/rune-kit-ground-sigils.jpg'
OUT = 'public/images/legion/ui/ground'
FAMS = ['ember', 'frost', 'stone', 'tide', 'sky', 'wild', 'curio', 'void']
ROWS, COLS = 3, 4
SIZE = 208

img = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
h, w, _ = img.shape
os.makedirs(OUT, exist_ok=True)
for i, fam in enumerate(FAMS):
    r, c = divmod(i, COLS)
    cell = img[r * h // ROWS:(r + 1) * h // ROWS, c * w // COLS:(c + 1) * w // COLS]
    lum = cell.max(axis=2)
    ys, xs = np.where(lum > 30)
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    rad = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2 + 4
    x0, y0 = int(max(0, cx - rad)), int(max(0, cy - rad))
    x1, y1 = int(min(cell.shape[1], cx + rad)), int(min(cell.shape[0], cy + rad))
    crop = cell[y0:y1, x0:x1]
    a = np.clip((crop.max(axis=2) - 14) / (255 - 14), 0, 1)
    rgb = np.where(a[..., None] > 0.004, crop / np.maximum(crop.max(axis=2, keepdims=True), 1) * 255, 0)
    rgba = np.dstack([np.clip(rgb, 0, 255), a * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA').resize((SIZE, SIZE), Image.LANCZOS)
    im.save(f'{OUT}/{fam}.webp', 'WEBP', quality=72, alpha_quality=80, method=6)
    print(f'{OUT}/{fam}.webp', im.size, crop.shape[:2])
