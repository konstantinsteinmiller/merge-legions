# Install the family-line concept cuts as the shipped unit portraits:
# fighter-(101 + 10·family + tier − 1).webp, 256×256, the creature fitted to
# 248 px and centred. Every shipped file faces RIGHT or front (the arena
# mirrors the enemy side, arenaLook.ts `nativeFacing`): the ids in MIRROR were
# painted looking left and are mirrored here, on every install.
#
#   python reports/family-lines/install-units.py [concepts dir] [out dir] [--only 136,137]
import os, sys
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage
args = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = args[0] if len(args) > 0 else 'art-sheets/concepts'
OUT = args[1] if len(args) > 1 else 'public/images/units'
only = next((set(int(x) for x in a[7:].split(',')) for a in sys.argv[1:] if a.startswith('--only=')), None)
FAMS = ['fire', 'frost', 'stone', 'tide', 'sky', 'wild', 'curio', 'void']
# (reviewed on a contact sheet 2026-12-13: 111/113/152/153/155 looked left as
# installed, and 112/115/139/151 were reported looking left by the owner)
# 112 left the set 2026-12-14: its painting already looks right (owner).
MIRROR = {101, 102, 111, 113, 115, 121, 139, 141, 149, 150, 151, 152, 153, 155, 161, 171}
os.makedirs(OUT, exist_ok=True)
for k, f in enumerate(FAMS):
    for t in range(1, 11):
        n = 101 + 10 * k + t - 1
        if only and n not in only: continue
        im = Image.open(f'{SRC}/{f}-line/t{t}.webp').convert('RGBA')
        im = im.crop(im.getchannel('A').getbbox())
        # a thin sliver of the neighbouring cell on the crop's edge (fire T8/T9:
        # the next tier's hammer) goes; sparkles and droplets are not thin
        a = np.array(im)
        lab, nl = ndimage.label(a[..., 3] > 60)
        for i, sl in enumerate(ndimage.find_objects(lab), 1):
            h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            edge = sl[0].start == 0 or sl[1].start == 0 or sl[0].stop == a.shape[0] or sl[1].stop == a.shape[1]
            if edge and min(w, h) <= 4 and (lab == i).sum() < 60:
                a[..., 3][ndimage.binary_dilation(lab == i, iterations=2)] = 0
        im = Image.fromarray(a)
        im = im.crop(im.getchannel('A').getbbox())
        s = min(248 / im.width, 248 / im.height)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        if n in MIRROR: im = ImageOps.mirror(im)
        out = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
        out.paste(im, ((256 - im.width) // 2, (256 - im.height) // 2), im)
        out.save(f'{OUT}/fighter-{n}.webp', 'WEBP', quality=82, method=6)
