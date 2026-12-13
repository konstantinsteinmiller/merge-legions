"""Cut the light-on-black paintings of kit sheet 8 (the pad rune circles).

Light painted on pure black cannot be magenta-keyed; it is turned into alpha
instead: alpha = the brightest channel, colour = colour / alpha. Drawn with
plain alpha blending over the arena that is the painted glow, without a
blend mode. Each half of the sheet is one circle, cropped square around its
light and saved at 384 px.

    python reports/smash-b/cut-black.py
"""
import numpy as np
from PIL import Image

SRC = 'art-sheets/painted/kit/rune-kit-pad-circles.jpg'
OUT = ['public/images/legion/ui/pad-circle-front.webp', 'public/images/legion/ui/pad-circle-back.webp']
SIZE = 384

img = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
h, w, _ = img.shape
for i, out in enumerate(OUT):
    half = img[:, i * w // 2:(i + 1) * w // 2]
    lum = half.max(axis=2)
    ys, xs = np.where(lum > 24)
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2 + 6
    x0, y0 = int(max(0, cx - r)), int(max(0, cy - r))
    x1, y1 = int(min(half.shape[1], cx + r)), int(min(half.shape[0], cy + r))
    crop = half[y0:y1, x0:x1]
    a = crop.max(axis=2)
    # JPEG noise in the black: below 14 is nothing
    a = np.clip((a - 14) / (255 - 14), 0, 1)
    rgb = np.where(a[..., None] > 0.004, crop / np.maximum(crop.max(axis=2, keepdims=True), 1) * 255, 0)
    rgba = np.dstack([np.clip(rgb, 0, 255), a * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA').resize((SIZE, SIZE), Image.LANCZOS)
    im.save(out, 'WEBP', quality=88, method=6)
    print(out, im.size)
