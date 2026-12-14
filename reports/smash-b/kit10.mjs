// Owner batch 2026-12-14: the drawn family-colour ellipse every unit stands on
// in the arena (shop line and battle) looked low-effort. One painted ground
// sigil per family replaces it: light painted on black, cut to alpha by
// reports/smash-b/cut-sigils.py (alpha = brightest channel), squashed flat at
// the unit's feet like the pad circles.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/kit10.mjs [--force]
//   python reports/smash-b/cut-sigils.py

export const outDir = 'art-sheets/painted/kit'

const FAM = [
  ['ember', 'WARM EMBER ORANGE (#ff6a1f light, #ffe2b0 brightest)', 'small flame emblems'],
  ['frost', 'ICY FROST BLUE (#8fd3ff light, #f0faff brightest)', 'small snowflake emblems'],
  ['stone', 'EARTHY SANDSTONE GOLD (#e0c08a light, #fff3dc brightest)', 'small cracked-boulder emblems'],
  ['tide', 'OCEAN BLUE (#2fa8f0 light, #d8f1ff brightest)', 'small water-droplet emblems'],
  ['sky', 'BRIGHT SKY YELLOW (#ffcf2e light, #fff8d0 brightest)', 'small feathered-wing emblems'],
  ['wild', 'LEAFY GREEN (#7fd66a light, #e8ffe0 brightest)', 'small leaf emblems'],
  ['curio', 'MYSTIC TEAL (#3fd8c0 light, #dcfff8 brightest)', 'small four-pointed-star emblems'],
  ['void', 'DEEP VIOLET (#a66cff light, #efe2ff brightest)', 'small crescent-moon emblems']
]

export const jobs = [{
  id: 'rune-kit-ground-sigils',
  textOnly: true,
  prompt: [
    'Paint EIGHT glowing magic ground sigils on a pure black background, for a fantasy auto-battler game: each one is the glowing circle a creature stands on (the light is added onto the game screen, so everything that is not light must be pure black #000000).',
    '',
    'LAYOUT: exactly 4 columns × 2 rows = 8 sigils, each centred in its own invisible cell, seen from DIRECTLY ABOVE (a perfect circle, not an oval), filling about 80 % of its cell, with wide black gaps between them. Reading order, top row left to right, then the bottom row:',
    ...FAM.map(([, c, e], i) => `${i + 1}. a sigil in ${c} with four ${e} at north / east / south / west.`),
    '',
    'EVERY SIGIL IS THE SAME DESIGN, only the colour and the emblem change: a bright bold outer ring, a thin second ring just inside it, the four emblems sitting ON the ring band, short arcs and small dots between them, and a soft faint glow filling the inside that fades to nothing towards the centre (the centre stays dark: a creature stands there).',
    '',
    'STYLE — "Rune Forge": crisp, elegant, hand-painted magical light lines with a soft glow hugging each line, symmetrical, bold enough to read when small. No letters from any real alphabet, no rune marks that look like letters, no text, no numbers, no stars outside the emblems, no smoke, no particles, no frame, no grid lines, no dividers between cells. Everything outside the sigils is PURE BLACK.',
    '',
    'OUTPUT: one image, 4:3 landscape, exactly 8 sigils, no more.'
  ].join('\n'),
  cut: null
}]
