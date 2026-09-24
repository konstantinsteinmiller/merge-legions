# Merge Legions — Art Style

> The reference for every art-related task: painting (Gemini / any model), reviewing a return,
> drawing a code fallback, building UI, adding VFX. When a new piece disagrees with this file,
> the piece is wrong — or this file is updated in the same change, on purpose.
>
> Grounded in what ships: the 50 fighter portraits (`public/images/units/`), walkers and bosses
> (`public/enemies/`), projectiles + 3×3 impact sheets and skill icons (`public/images/attacks/`),
> the painted Legions backdrops (`public/images/legion/`), the logo (`public/images/logo/`) and the
> scene UI (`src/components/legion/`). The machine-readable prompt blocks live in
> `src/game/artSheet.ts` (`STYLE`, `STYLE_BACKDROP`) — keep them and §3/§5 in agreement.

---

## 1. North star

**Glossy sticker-cartoon elementals, fighting on a quieter painted stage, framed by chunky candy UI.**

Three layers, three loudness levels:

| Layer | Loudness | Rendering |
| :-- | :-- | :-- |
| **Units, enemies, bosses, relics, VFX** | loudest | heavy BLACK ink outline, saturated flat colour, 2–3-step cel shading, one crisp gloss highlight |
| **Backdrops** | one step quieter | painterly cartoon, big simple masses, dark *coloured* contours (never black), atmospheric depth |
| **UI chrome** | framing | dark navy panels, one navy ink outline, candy-gradient buttons on a base plate, gold accents |

A player must be able to tell the three apart at a glance on a 390-px-wide phone: creatures pop
off the ground, the ground never competes with the creatures, the UI never looks like part of the
world.

## 2. Pillars

1. **Readable at thumb size.** Every creature reads at **48 px** and stays recognisable at **36 px**
   (the smallest a portrait ever renders). If a detail disappears at 48 px it was never worth painting.
2. **Personality in the face.** Every creature has a face with an attitude — furrowed brows, a
   confident grin or snarl, big readable eyes (glowing for elemental and spirit beings). Cute-fierce,
   never horror, never realistic gore.
3. **One idea per silhouette.** A chunky, compact, mostly round/blocky mass with ONE signature
   feature (flame crown, orbit ring, crystal spikes, horns, wings) that survives as a silhouette.
4. **Colour is information.** Each family owns a hue (§4); the hue is how a player tells units
   apart before they read anything.
5. **Juice, not noise.** Motion and VFX are bold, short and punchy; nothing loops busily behind the
   player's hands.

## 3. Characters — fighters, walkers, bosses

**Line.** Clean, confident, closed BLACK ink outlines, about **3–5 px at 256 px** (heavier on the
outer silhouette than on inner detail lines). No grey, broken, sketchy or missing outlines.

**Colour & shading.** Flat saturated local colour + soft **cel shading in 2–3 value steps**, a
light source from the upper left, and **one crisp glossy highlight** (a white or tinted
kidney/crescent shape) on the most spherical surface. Warm families shade toward red-brown, cool
families toward deep blue-violet — never toward grey or black mush.

**Shape language.**
- Compact, chunky, head-heavy bodies; most forms are a round or rounded-block core.
- **Tiers 21–50 and most elementals float — no legs, no feet**; they end in a wisp, flame tongue,
  swirl or tail. Hands/claws may float beside the body (Phoenix Sovereign's flame hands).
- Tiers 1–20 are busts or creatures (bird, owl, fae, golem, droplet); walkers are full bodies.
- Higher ranks inside a family get **more ornate, not more detailed**: a crown, a ring, extra
  flame tongues, gold trim, a stronger inner glow — so a merge reads as an *upgrade* from across the
  room. Each family's capstone should be its most impressive portrait.

**Face.** Front or slight three-quarter view, eyes large and high on the form, brows angled in;
elementals get glowing eyes (white-hot core in the family colour). Mouths: grin, fang snarl, or a
tiny "o" for the eerie ones.

**Facing & framing.**
- Fighters face **right** (or front); the renderer mirrors enemies with `scaleX(-1)`, so nothing
  may contain text, handedness-critical symbols or asymmetric runes that break when flipped.
- Square **256 × 256** canvas, subject centred, filling ~85–95% of it, feet/tail near the bottom
  edge for walkers and bosses. Transparent background in the shipped file.

**Materials read true to the element**, simplified: faceted ice with pale-blue planes, molten rock
with glowing orange cracks, polished metal with one sharp highlight, soft flame tongues with a
yellow core → orange → red rim, cosmic bodies with star specks and a violet sheen.

**The evil variant ("corrupted", bot armies).** Never repainted — derived in the renderer from the
normal portrait: mirrored, desaturated and darkened, a **violet rim light** and a red eye glint
(`src/components/legion/arena/ArenaFilters.vue`). Real players' ghost armies: mirrored with a
**crimson rim** only. New creature art must look good under both treatments (no violet-on-violet
subjects that vanish when desaturated).

**Bosses** use the same rules at 2× presence: bigger silhouette, a clear threat feature (horns,
jaws, a tower of slime), still readable as one shape.

## 4. Colour language

### Families (`src/game/legion/families.ts` is authoritative)

| Family | Colour | Deep | Element art | Feel |
| :-- | :-- | :-- | :-- | :-- |
| Ember | `#ff6a1f` | `#8a2a05` | fire | molten orange, yellow-hot cores |
| Frost | `#8fd3ff` | `#1f5a8a` | ice | icy cyan, faceted white planes |
| Stone | `#c8a97e` | `#5c4a38` | stone | warm sandstone, grey-brown rock |
| Sky | `#ffcf2e` | `#8a5a05` | wind | golden, feathered, bright |
| Void | `#a66cff` | `#3a1a6a` | shadow | violet-black, star specks |
| Curio | `#3fd8c0` | `#0c5a50` | cosmic | teal magic, odd objects |
| Tide | `#2fa8f0` | `#0c3f6a` | water | ocean blue, glossy droplets |
| Wild | `#7fd66a` | `#1f5a1a` | stone | leaf green, bark, moss |

The family colour drives the unit's **ground ring**, trait chip, twin-pulse glow, lesson arcs and
the fallback projectile dot — a portrait itself may use any colours its element needs.

### Leagues (`src/game/legion/leagues.ts`)

Bronze `#d08a4a` · Silver `#cfd8e3` · Gold `#ffd23a` · Platinum `#7fe8d8` · Diamond `#8fd4ff` ·
Master `#c77dff` · Grandmaster `#ff5a78` · Singularity `#ffb13b` on `#1a0c24`.

### UI tokens (as used by the scene)

| Token | Hex | Use |
| :-- | :-- | :-- |
| ink navy | `#0f1a30` | button/card outlines, icon strokes |
| deep ink | `#0b1022`, `#1a0610` | icon strokes on light fills, eye pupils |
| panel | `#1c2748` → `#0f1630` | card and panel gradients (top → bottom) |
| night | `#070a14` / `#121831` | arena void, splash fallback |
| gold | `#ffd23a` / `#ffcf2e`, deep `#6a3a00` | ROUND gold (the coin), crowns, win pips, rewards, highlights |
| war chest | frame `#c77dff` (rim `#e0bdff`) · plate `#8a4fe0` → `#5b2aa8` → `#2a0f52` · number `#f6ecff` | the PERSISTENT wallet (`epic_coins`): the painted chest (`images/icons/chest_128x128.webp`, `IconWarChest`) on a royal-violet plate; violet gems fly into it. Never the coin, never round-gold yellow |
| gold glow | `#ffe27a` | shine, sparkle, reveal light |
| go green | `#7cf08c` → `#3cc55a` → `#22a043` on base `#145a24` | FIGHT, confirm |
| danger red | `#ff7a8a` → `#e0304a` → `#9a1030` on base `#5a0a1c` | boss FIGHT, defeat |
| heart | `#ff3d5e` / `#ff4d6d` | hearts, damage taken |
| heal | `#7dffb0` (UI) · `#6fff8f` (numbers) · `#6fe0a0` (heal rings) | heals, regrowth |
| ice text | `#bfe8ff`, `#cfd8ff` | frost accents, secondary glyphs |
| paper white | `#f4f7ff` | icon fills, light glyphs |

## 5. Backdrops — the stage

**Style.** "The characters' art direction applied to a place, one step quieter": vibrant
painterly cartoon, big simple masses, 2–3 clear value steps with a gentle gradient inside each
shape, **dark coloured contours** (a deep shade of each shape's own colour, never black) that are
firm up close and fade with distance, atmospheric depth (far = lighter, hazier, cooler). Texture is
*suggested* with a few strokes and specks, never an all-over pattern.

**Always empty.** No creatures or silhouettes (not even tiny distant ones), no UI, no frames, no
text or rune-like glyphs, no painted portal or gate (the game draws those), no logos or watermarks.

**Composition is dictated by the UI** (all % of the canvas):
- **Arena grounds** (`legion-arena-*`, 3:2, shown with `background-size: cover` anywhere from ~1.2:1
  portrait to ~2:1 landscape): a flat, calm, readable **ground band where units stand (≈30–75% down)**,
  horizon high (ideally 20–30%), scenery at the edges, the left half a touch warmer ("home"), the
  right third reserved for the rift approach. Keep the centre safe — the edges get cropped.
- **Scene backdrops** (`legion-bg-portrait` 9:16, `legion-bg-landscape` 16:9): the arena frame covers
  the top ~40% (portrait) / left ~58% (landscape); the bench, shop cards and FIGHT sit on the rest,
  so that area is **dark, calm and low-contrast**.
- **Splash** (16:9, portrait-crop-safe centre) and **crown** (9:16, radiant centre, calm edges for
  UI; the defeat screen reuses it drained and darkened in CSS) and **Garrison** header (2:1).

**Themes** — one mood per league pair: Ember canyon (sunset orange, volcano, torch-lit left edge,
lava only at the bottom corners) · Frost pass (moonlit ice, no blown-out white snow) · Stone
colosseum (weathered stone, no tan desert) · Void rift (violet night, mid-dark floor) · Boss arena
(storm-red sky, ruined skyline, cracked dark ground — ominous, still readable).

## 6. VFX

**Sprite VFX** (3×3 sheets, 384 × 384, 9 frames; projectiles 128 × 128): the same cartoon language
as the units — chunky shards and flame tongues with black-ink or dark-coloured contours, a hot
yellow-white core, the element's colour ramp, then **dissolving into soft stylised smoke** in the
last 3–4 frames. Bold at frame 1 (the hit must read instantly), gone by frame 9. Elements:
fire (molten rock + flame), ice (faceted shards), stone (rock chunks + dust), wind (swirling
streaks), cosmic (violet/teal stars and rings), shadow (violet-black wisps).

**Code-drawn VFX** (CSS / canvas in the arena and scene): same palette, same punch. Rules:
- Glows stay **tight** — inside or hugging the shape; no wide bloom washes over the stage.
- Motion is **transform + opacity**; never animate `filter`, `drop-shadow`, `box-shadow` or blur per
  frame in battle (measured cost on phones — see `PERF-LEDGER.md` once the perf pass lands).
- Damage numbers: chunky display font, black outline — normal white `#fff`, crits bigger + gold
  `#ffe23a`, damage to your own units `#ffc2b8`, heals green `#6fff8f` (with a `+`), shield absorbs
  ice-white `#eaf6ff`.
- Every effect has a `prefers-reduced-motion` form (static glow, no travel).

## 7. Icons, relics, badges

- **Skill / relic icons** (128 × 128, 256 for large): a single object in three-quarter view (horn,
  heart, crest, meteor, rune), black ink outline, cel shading, a bright element-coloured core or
  emission (e.g. the warcry horn's red sound arcs). Readable at **40 px** on the relic strip.
- **UI glyphs** (buttons, HUD): flat SVG, `#f4f7ff` / gold fills with a `#0f1a30` stroke of ~2.4 on
  a 32-unit viewBox, rounded joins — the "sticker" version of the painted icons. This stays the look
  for pure UI marks (reroll / freeze / speed arrows, continue, check marks) and is the FALLBACK for
  everything below until its painting lands.
- **Painted icon SETS** (`art-todo.md`): every family of small pictures is painted as ONE multi-panel
  sheet so it comes back drawn by one hand — league badges, family glyphs, HUD icons (heart, broken
  heart, sword, shield, heal, star, skull, padlock), result emblems (crown, crossed swords, cracked
  shield, broken banner), meta icons, battle status sprites and ground decals. Same rules as skill
  icons: black ink (~2% of a panel's shorter side), cel shading, one gloss highlight, no faces on
  objects, no text. Decals take dark *coloured* ragged contours instead of black.
- **League badges**: a gem-set shield per league in its colour (§4), black ink, one gloss
  highlight, no text; ornaments climb with the league (studs → wings → bigger gem → crown → halo);
  Singularity dark with an amber corona.
- **Shipped UI bitmaps** are used wherever the Legions UI would otherwise draw its own: settings gears
  (HUD gear), sound horn (HUD mute; muted = drained + red slash), trophy, coin (round gold only), chest
  (the war chest only).

## 8. UI

**Typography.** Display: **'Angry'** (`src/assets/css/font/angrybirds-regular.ttf`) for buttons,
titles, numbers, with the `.game-text` treatment — white fill + a hard **2 px black outline/shadow**.
The logo's lettering is **Almendra Bold** (logo only). Non-Latin scripts fall back through the
script-aware `--app-font-stack` (`src/i18n/localeDirection.ts`). Never letter-space Arabic; no
italic / uppercase emulation / negative tracking on CJK.

**Buttons ("candy on a plate").** A darker **base plate** offset ~4 px below the face; the face has a
**2.5 px ink-navy border**, radius ~18 px, a top-to-bottom 3-stop gradient, an inset top highlight
(`rgba(255,255,255,0.45)`) and a slow diagonal **shine sweep**; pressing drops the face onto the
plate. Primary = go green, boss / danger = red, secondary = blue, rewards = gold.

**Cards & panels.** Dark navy gradient panels (`#1c2748 → #0f1630`) with a radial glow of the
family colour from the top; rounded 16%/13%; the unit sits in a **family-colour ring** with rank
pips below it. Sold cards dim in place (positions never jump); frozen cards get an ice overlay.

**HUD.** Hearts, a row of 10 win-pip diamonds ending in a crown, the round-gold pill (gold coin +
number), league badge, then mute + settings — small, top-aligned, respecting safe-area insets.

**Two currencies, two looks — never swapped.** Round gold (10 a round, spent in the shop, never kept)
is the gold COIN: HUD pill, card prices, reroll, sell fly-ins. The war chest (the persistent wallet) is
the painted CHEST on the royal-violet "war chest" plate (§4): the Armory button (with its balance), the
wallet badge of every meta modal, reward payouts (violet gems fly in, the badge swells on landing),
war-chest prices (Armory, early unlocks, rewarded placements on coin-mode builds).

**Tooltips & popovers** are measured and placed by `src/use/tipPlacement.ts`: 8 px inside the safe
viewport, flipped above/below when a side lacks room, the arrow kept on the anchor after the clamp.

**Rank diamonds** (the tier indicator) read at phone size everywhere: ≥ 4.5 px gems with an ink edge
on a near-opaque dark plate rimmed in the family colour (bench/shop/recap token, arena line, codex).

**Motion.** Squash & stretch on merges, overshoot easing (`cubic-bezier(0.34, 1.56, 0.64, 1)`) for
pops and reveals, 150–350 ms for UI, arcs for anything that travels (buys fly to the bench on an
arc). Haptic tick where the platform allows.

**Wordless lessons** (the tutorial that isn't one): no dimming, no hand, no text — the target
**breathes** (scale 1 → 1.06) with a soft halo; drag lessons draw a **luminous dashed arc** that
builds itself, carrying a travelling spark and a ~40%-opacity echo of the unit; twins **pulse in
sync** joined by a thread of light; buttons get **ripple rings**. Colours: the family colour for
unit lessons, gold for rewards and the crown path, ice for freeze, violet for Soul Pact.
New buttons arrive with a **reveal pop** (0 → 1.15 → 1 + sparkle) and a slow **fresh glow** until
first used.

## 9. Logo

`public/images/logo/` + `public/favicon.ico` (masters in `src/assets/art/logo/`): the painted
glossy "Merge" wordmark on a stone rune-shield with ice (left) and fire (right), "Legions" on a
gold-rimmed dark-steel plaque, ice-blue → violet → fire lettering, black sticker border. The
favicon is a separate simplified mark (split ice | fire hex shield + gold "M"). Rebuild with
`node scripts/logo/build-logo.mjs`; a painted master prompt is in
`art-sheets/PROMPT-LEGIONS-LOGO.md`.

## 10. Technical spec & pipeline

| Asset | Canvas / output | Background | Where |
| :-- | :-- | :-- | :-- |
| Fighter / walker / boss | 256 × 256 WebP | transparent | `public/images/units/fighter-<tier>.webp`, `public/enemies/**` |
| Projectile | 128 × 128 | transparent | `public/images/attacks/*-projectile_128x128.webp` |
| Impact / animated flight | 384 × 384, 3×3 frames | transparent | `public/images/attacks/animations/` |
| Skill / relic icon | 128 × 128 (meteor, crest 256) | transparent | `public/images/attacks/` |
| Icon sets (HUD, family, meta, status) | 128 × 128 per panel (4×2 / 3×2 sheets) | transparent | `public/images/legion/{icons,families,meta,status}/` |
| League badges, result emblems | 256 × 256 per panel | transparent | `public/images/legion/{leagues,icons}/` |
| Ground decals | 256 × 128 per panel | transparent | `public/images/legion/decals/` |
| Arena ground | 3:2 (e.g. 1536 × 1024) | full-bleed | `public/images/legion/arena-*.webp` |
| Scene / splash / crown / Garrison | 9:16 · 16:9 · 9:16 · 2:1 | full-bleed | `public/images/legion/*.webp` |
| Logo | 1024 master → 512 / 256 / 192 | transparent | `public/images/logo/`, `src/assets/art/logo/` |

- **Painting a sprite:** request it on flat **magenta `#FF00FF`** (a green-screen, never
  transparent, never tinted), one subject, no glow spilling onto the key colour — the slicer keys it
  out. Prompts: `pnpm art:prompts` → `art-sheets/PROMPTS-*.md`; returns go to
  `art-sheets/painted/<sheet>.png`, then `pnpm art:slice`.
- **Painting a backdrop:** full-bleed, the plate attached LAST (it fixes the shape and layout),
  1–2 character style references attached before it. Convert to WebP ~q0.85, centre-cropped to the
  slot's aspect, never upscaled.
- Every drawable has a **code fallback** (inline SVG / CSS gradient) that follows this guide — the
  game must look intentional before any painting lands. Art keys: `src/game/artCatalogue.ts`.
- Compress before release (`compress-images-pipeline`); keep backups out of `public/`.

## 11. Review checklist (accept / reject a painting)

- [ ] Reads at 48 px (and at 36 px for units); one clear silhouette, one signature feature.
- [ ] Black ink outline on creatures / relics / VFX; coloured contours (not black) on backdrops.
- [ ] 2–3 cel steps + one gloss highlight; no photo texture, 3D gloss, airbrush or brush-noise mush.
- [ ] Hue matches its family / element; survives the corrupted (desaturated + violet) treatment.
- [ ] Faces right or front; nothing breaks when mirrored; no text, letters, runes, logos, watermarks
      (watch Gemini's corner sparkle watermark).
- [ ] Sprite: subject size and position match the reference; clean key edge, no magenta fringe,
      no halo baked onto the key.
- [ ] Backdrop: empty stage, calm where units / UI sit, horizon where the layout expects it.

## 12. Effect-painting rules learned the hard way (2026-09-24 art pass)

- **Loops that must hold identity are ONE painting + code motion.** A 3×3 painted loop comes back
  with nine subtly different subjects (the black hole mixed glowing-gas and striped frames; a water
  drop doubled in size). Bursts are fine as sheets — every frame is a different moment anyway.
- **Finish references teach finish, not subject.** A 3×3 sheet of a DIFFERENT element attached as a
  reference gets its subject copied (ice shards appeared inside the water splash; a heart-shaped
  unit became the portal's centre). Use same-element sheets, or single painted sprites.
- **Nothing is see-through.** Translucent paint over the magenta key comes back pink/grey. Fading
  means shrinking, breaking into fewer pieces, or being gone next frame; light is hard-edged rays.
- **The placeholder is notation.** Flat bands, stripes and dashes in a reference must be repainted
  as volumes — say so in the brief, or the return is a neat trace of the placeholder.

## 13. Known deviations (fix when touched)

- `fighter-2` (Frost Whirl) uses soft grey linework instead of black ink — repaint to match (its prompt
  block now carries an ink-fix clause in place of "match the reference's rendering").
- ~~`fighter-36` ships at 205 × 205~~ — fixed: it ships 256 × 256 (sliced 2026-09-23).
- The ten `legion-*` backdrops ship at ~1 megapixel (768 × 1365, 1365 × 768, 1264 × 843) against
  their declared 1080 × 1920 / 1920 × 1080 / 1536 × 1024 lattice — the art test "matches the shape of
  the file that ships" fails on `legion-bg-portrait` for that reason.
- `public/images/arena/scene-bg.webp` (MIW's `scene-bg` slot) holds the **crown-bg** painting: a slice
  run before the index knew the Legions backdrops matched `legion-*-bg.png` to `arena-scene-bg` by
  shape. The original is in commit `cacfaae`; the receipt lines for `legion-bg-portrait.png` /
  `legion-crown-bg.png` still name `arena-scene-bg`, so PAINT-STATUS marks both REPAINT (falsely).
- `legion-arena-ember` and `legion-arena-stone` put the horizon at ~50%; the renderer scales them
  1.5× and anchors them low (`ArenaBackdrop.vue` fit table) — retune it if they are repainted.
- `legion-crown-bg` is painted as a victory; the defeat screen darkens it in CSS.
- League badges, the HUD / result / meta icons, status sprites, decals and the new VFX sheets (Tide
  water, heal, regrowth, black hole, frost nova, revive, Legion Call portal, execute) are wired and
  briefed but still code-drawn until painted — `art-todo.md`, `art-sheets/PROMPTS-LEGIONS-*.md`.
