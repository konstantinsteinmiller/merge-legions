# Recolour the grey stone of stone T2–T10 to the warm brown of the stone T1
# (owner, 2026-12-13). Only low-saturation stone pixels change; bronze, cyan
# runes, moss and crystals are saturated and stay as painted. The grey cuts
# are kept in art-sheets/concepts/stone-line/grey/ (the source of this run).
import colorsys, sys
from PIL import Image
D = (sys.argv[1] if len(sys.argv) > 1 else 'art-sheets/concepts') + '/stone-line/'
t1 = Image.open(D + 't1.webp').convert('RGBA')
hs, ss, n = 0.0, 0.0, 0
for r, g, b, a in t1.getdata():
    if a < 200: continue
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    if 0.25 < l < 0.75 and 0.15 < s < 0.7 and (h < 0.15): hs += h; ss += s; n += 1
H, S = hs / n, ss / n
print(f'target hue {H*360:.0f}° sat {S:.2f} from {n} px')
for t in range(2, 11):
    im = Image.open(f'{D}grey/t{t}.webp').convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a == 0: continue
            h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            if s < 0.2 and l > 0.1:
                k = min(1.0, (l - 0.1) / 0.15)   # outlines stay dark ink
                s2 = s + (S * 1.05 - s) * k
                r2, g2, b2 = colorsys.hls_to_rgb(H, l * (1 - 0.12 * k), s2)
                px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    im.save(f'{D}t{t}.webp', 'WEBP', quality=92)
print('done')
