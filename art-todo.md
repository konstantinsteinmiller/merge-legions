# Merge Legions — art to paint (the procedural → painted inventory)

Every picture the Legions scene (`src/views/LegionScene.vue` and everything it mounts) draws in
code, and what happens to it: **PAINT** — it has a slot in the art pipeline, a reference, a prompt
block, and the component draws the painting the moment the file lands (its SVG / CSS stays as the
fallback, so nothing changes until then) — or **KEEP** — it stays procedural, and why.

- Manifest: `src/game/artSheet.ts` (`SETS`, `LEGION_VFX`) · keys → paths: `src/game/artCatalogue.ts`
- References: `/#/art-sheets` → `pnpm art:export <url>` → `art-sheets/<sheet>.png` (+ `-key.png`
  naming every panel)
- Prompts: `pnpm art:prompts` → `art-sheets/PROMPTS-LEGIONS-ICONS.md`, `PROMPTS-LEGIONS-VFX.md`
- Status: `art-sheets/PAINT-STATUS.md`, `pnpm art:status`, the Art Desk (`pnpm art:desk`, **To paint**)
- Return: `art-sheets/painted/<sheet>.png` → `pnpm art:slice` → one file per panel for a SET, one
  384 × 384 sheet for a 3×3 → look at `/#/playground` (the "Legions" sections flip painted ⇄ drawn)

Style for all of it: `art-style.md` §6 (VFX) and §7 (icons, sets). The families are painted as ONE
multi-panel sheet each so the set comes back drawn by one hand; the slicer registers every panel
on its own measured drawing (`layout: 'cells'`).

## PAINT — icon and sprite sets

| Sheet (4×2 = 8 panels …) · output to ask for | Panel → key → file (`public/…`) | Size | Where it shows (component) | Why paint |
| --- | --- | --- | --- | --- |
| `legion-league-badges` 4×2 · 2048×1024 (2:1) | Bronze, Silver, Gold, Platinum, Diamond, Master, Grandmaster, Singularity → `league-<id>` → `images/legion/leagues/<id>.webp` | 256 | HUD league badge + tooltip (`LeagueBadge`), run-end league row (`RunEndModal`), the "league" unlock card (Bronze, `FeatureGlyph`) — all through `LeagueEmblem` | an emblem / badge: gem, metal, ornaments — the style guide's own "to paint" item |
| `legion-family-glyphs` 4×2 · 2048×1024 | Ember flame, Frost snowflake, Stone boulder, Sky wing, Void eye, Curio star, Tide drop, Wild leaf → `family-<id>` → `images/legion/families/<id>.webp` | 128 | trait chips (`TraitChips`), enemy trait chips in battle (`BattleView`), recap "why" row (`RecapCard`) — through `FamilyGlyph` | emblems of material subjects (fire, ice, rock, leaf …); prompt carries a CONTRAST clause (they sit on a disc of their own colour) |
| `legion-hud-icons` 4×2 · 2048×1024 | heart, broken heart, sword, shield, heal (+), star, skull, padlock → `icon-<name>` → `images/legion/icons/<name>.webp` | 128 | heart: HUD hearts (empty = same painting drained), recap hero + stats, resume banner · broken heart: second-chance offer · sword: MVP damage, FIGHT button's quiet blades (mirrored) · shield: recap "why", shield-absorb numbers, Garrison won defences · heal: recap "why", the floating heal "+" in battle · star: MVP · skull: boss FIGHT button, recap boss opponent · padlock: codex locked family | objects that read better painted; one set so hearts, sword and shield share a hand |
| `legion-result-emblems` 2×2 · 1536×1536 (1:1) | crown, crossed swords, cracked shield, broken banner → `icon-crown`, `icon-crossed-swords`, `icon-shield-cracked`, `icon-banner-broken` → `images/legion/icons/*.webp` | 256 | crown: HUD crown (dim until crowned), victory banner (`ResultBanner`), recap hero + stats, resume banner, capstone unit crown (`UnitToken`), run-end crowned hero (≈170 px) · crossed swords: FIGHT button, draw banner, recap draw hero, arena top bar · cracked shield: defeat banner (split down the middle, halves fall apart), Garrison lost defences · broken banner: run-end defeat hero | shown big at the end of a fight / run; hero objects |
| `legion-meta-icons` 3×2 · 1536×1024 (3:2) | codex book, battle-pass chevrons, daily-rewards calendar, leaderboard podium, garrison wall, relics gem → `meta-<name>` → `images/legion/meta/<name>.webp` | 128 | meta buttons + codex corner badge + battle-pass toast (`MetaButtons`), run-end unlock cards (`FeatureGlyph`) | menu icons on round buttons, next to painted relics |
| `legion-status-sprites` 3×2 · 1536×1024 | burn flame, poison bubble, ice frame (empty middle), shield bubble (empty middle), stun star, melee slash → `status-flame`, `status-bubble`, `status-ice`, `status-shield`, `status-stun`, `fx-slash` → `images/legion/status/*.webp` | 128 | `ArenaUnit` status overlays (3 flames, 3 bubbles, ice, shield, 3 stars — same boxes, same transform/opacity animations), `BattleView` melee slash, recap boss-round shield over the heart | material VFX sprites (fire, ice, glass) now CSS gradients |
| `legion-ground-decals` 2×2 of 2:1 panels · 2048×1024 | slam crack, meteor scorch, burrow mound, slime goo → `decal-<name>` → `images/legion/decals/*.webp` | 256×128 | `BattleView`: orc / worm slam crack, meteor scorch, worm burrow mound, and (painted only) a goo puddle where the slime tower births a slime | ground materials (earth, char, soil, slime) now CSS gradients |

## PAINT — new 3×3 VFX sheets (384 × 384, 9 frames — the `impact-*` convention)

Output to ask for: 1536 × 1536 (1:1). Reference: the procedural painter in `src/game/vfxPainters.ts`
(fades by leaving parts out, never by translucency — pink on the magenta ground).

Each sheet also carries FINISH references (`styleRefs` in the manifest, the **Attach, in this
order** line in `PROMPTS-LEGIONS-VFX.md`), attached FIRST, the layout reference LAST. The flat
placeholder attached alone came back as a trace of itself. Rule: an effect SHEET is a finish reference
only for its OWN element (a water splash handed the ice splitter came back with ice shards in it);
otherwise the refs are single painted sprites — units and relic icons.

No unit frame animations (project rule: static sprites + procedural motion; `ANIMATE.md`).

## PAINT QUEUE — battle effects in the Rune Forge hand (owner, 2026-12-15)

The owner's call: a drawn ring or a CSS flash in the arena breaks the immersion next to the painted
units ("very procedural, not fitting the Rune Forge art-style"). Everything below gets painted; the
KEEP table further down no longer covers battle effects. Tick a box when the painting ships and the
code draws it (the drawn version stays as the fallback until the file decodes).

Effects painted in kit sheet 15 (2026-12-16, `reports/smash-b/kit15.mjs`, `cut-fx15.py` → `images/legion/fx/*.webp`;
`PAINTED_FX` in `BattleView` swaps each CSS drawing for its painting) are ticked below with their file.

Ground and status sigils — light on black, cut to alpha (`reports/smash-b/kit14.mjs`,
`cut-sigils14.py` → `images/legion/ui/ground/*.webp`):

- [x] Ground ring of the family-less **walker monsters** (goblin, orc, slime, …) — was the drawn red ellipse → `ground/monster` (fang emblems)
- [x] Ground ring of the **bosses** — the red ring from before the redesign → `ground/boss` (crowns, spikes)
- [x] Ground ring of **summons** (Legion Call spirits, regrown sprouts) → `ground/summon`
- [x] **Slow** ring under a slowed unit (dashed blue ellipse) → `ground/slow` (chains, hourglasses)
- [x] **Taunt** ring under a taunting unit (orange ellipse) → `ground/taunt` (kite shields)
- [x] **Executioner's Mark** — the enemy relic the owner saw as a "marksman" ability: the two dashed crimson rune rings on the marked unit AND the dashed ring spinning in at the cast → `ground/mark`
- [x] **Trait pulse** under a unit (a coloured drawn ring) → the unit's own painted sigil flaring

Still drawn in code (`BattleView` CSS `.lgx-*`, `arenaCanvas`):

- [x] **Boss tell ring** — the thin red ellipse a boss telegraphs a slam with (`.lgx-tell`) → `fx/ring-boss-tell` (kit 15, inward teeth)
- [x] **Boss tell orb and goo** — the breath tell orb at the mouth (`.lgx-tell-orb`) → `fx/orb-charge` tinted with the element; the spawn goo glow (`.lgx-tell-goo`) → `fx/goo-glow` (kit 16)
- [x] **Trait activation ring** (`.lgx-traitring`, a coloured ellipse flash at a unit's feet; also the slow-hit pop) → `fx/ring-trait`, white, tinted with the trait's colour
- [x] **Flash rings** (`.lgx-flash-ring`): the Shield Crest taunt flash → `ground/taunt`; the meteor / KO / boss-landing flashes → `fx/ring-trait` tinted
- [x] **Dragon breath cone** (`.lgx-breath`, a CSS gradient wedge) → `fx/cone-breath`, white wisps tinted with the element's colour
- [x] **Chain lightning** (`.lgx-chain-core` / `.lgx-chain-glow`, SVG lines) → `fx/bolt-chain`, one painted bolt stretched along every hop
- [x] **Nova ring and dome** for every element but frost, and the explode blast (`.lgx-nova`, `.lgx-nova-dome`) → `fx/ring-nova` tinted (frost keeps `vfx-frost-nova`)
- [x] **Warcry shockwave** at the cast (`.lgx-warcry`) → `fx/ring-warcry`
- [x] **Warcry aura** — the soft orange glow under every unit while it lasts → `fx/aura-warcry`, a turning ground ring (kit 16)
- [x] **Meteor target** on the ground (`.lgx-meteor-target`) → `fx/ring-meteor`
- [x] **Stun pop** (`.lgx-stunpop`) → `fx/burst-stun`
- [x] **KO flash** when a unit falls (`.lgx-ko-flash`) → `fx/burst-ko`
- [x] **Melee hit pop** (`.lgx-pop`, the burst when no impact sheet plays) → `fx/burst-hit` tinted
- [x] **Spark / ember / bubble particles** of hits, burn and poison → `fx/spark`, `fx/ember`, `fx/bubble`, tinted per particle colour once and cached (kit 16; dust, confetti, snow and shards stay drawn)
- [x] **Black hole ground shadow** (`.lgx-bh-ground`) → `fx/ring-void` over a dark core (kit 16)
- [x] **Lesson beckon halo** at a unit's feet in battle → `fx/ring-beckon`
- [x] A **red outline around an enemy HP bar** seen in a staged boss fight (2026-12-15) — traced 2026-12-16: the deliberate low-health warning (`arenaCanvas` drawHp: below a quarter of its health a unit's bar rim throbs red). Not a leftover; nothing to paint

Painted, but in the old Merge Idle War hand (soft, glossy, no bronze or runes) — repaint so the
whole arena is one hand:

- [x] Melee **slash** crescent — the white arc in the owner's screenshot → `fx/slash` (kit 15, icy white with a cyan edge; `fx-slash` stays the fallback)
- [ ] Projectiles and their impacts: `proj-*`, `proj-anim-*`, `impact-*` (fire, ice, wind, stone, cosmic, shadow, water)
- [ ] Spell sheets: `vfx-heal-burst`, `vfx-regrow`, `vfx-revive`, `vfx-summon`, `vfx-execute`, `vfx-frost-nova`, `vfx-black-hole`, `vfx-meteor`
- [x] Status overlays (kit 16): burn → three `fx/ember` flames, poison → `fx/bubble-poison`, frozen → `fx/status-frozen` (an ice crust at the feet), shield → `fx/status-shield`, stun → `fx/status-dizzy` (a star halo). The old `status-*` paintings stay the fallback
- [ ] Ground decals: `decal-crack`, `decal-scorch`, `decal-mound`, `decal-goo`

## Shipped bitmaps wired in (no painting needed)

| Bitmap (`public/…`) | Now shown in | Was |
| --- | --- | --- |
| `images/icons/settings-icon_128x128.webp` | HUD settings button (`LegionHud`) | white SVG gear |
| `images/icons/sound-icon_128x128.webp` | HUD mute (`FMuteButton painted`; muted = the horn drained + a red slash) | 🔊 / 🔇 emoji (MIW's GameScene keeps the emoji) |
| `images/icons/trophy_128x128.webp` | achievements meta button + toast, achievements unlock card, VS banner trophies, run-end league row | SVG cups (the recap already used the bitmap) |
| `images/props/coin_128x128.webp` | "sell" unlock card, the sell lesson's coin zone | SVG coin glyph / CSS disc |

Each one falls back to its SVG on a build that does not carry the file (`shippedSrc`).
`images/icons/chest_128x128.webp` has no Legions consumer (the flying chest already uses it).

## KEEP — stays procedural

| What | Where | Why |
| --- | --- | --- |
| Lesson arcs, threads, halos, ripples, zone rims, glints, sparks, reveal bursts | `LessonLayer`, `lessons/*` | animated geometry and light drawn between arbitrary screen points |
| Lesson heart crack + shards, boss moment fog/portal | `LessonMoment` | overlays on the (painted) HUD heart / boss art |
| New-unit stage: beam, ray fans, halo rings, shockwave | `TierRevealFx` | light, rings |
| Win pips (diamonds), gold pill, HP bars, army bars, rank pips, shadows | `LegionHud`, `ArenaUnit`, `BattleView` | bars, pips — the style guide keeps them (ground rings and battle effects moved to the PAINT QUEUE above, 2026-12-15) |
| Damage numbers, FIGHT / VS / sudden-death words | `BattleView`, `VsBanner` | text |
| Reroll / freeze / speed / continue / next arrows, check marks, swap arrows | `RerollButton`, `OfferCard`, `BattleView`, `RecapCard`, `RunEndModal`, `LineView` | flat UI glyphs (art-style §7) |
| Opponent-source glyphs for a ghost / a bot | `RecapCard` | 16-px glyphs in a text row |
| Summoning sigils on empty line slots | `LineView` | ground rune rings |
| Frozen shop-card frost | `OfferCard` | translucent tint over a card |
| Buttons, cards, panels (candy-on-a-plate chrome, shines, glows) | everywhere | UI chrome (art-style §8) |
| Hero rays, confetti, embers | `RecapCard`, `ResultBanner`, `RunEndModal` | light / particles |
| Relic rune fallback, CSS arena scene, CSS portal | `RelicIcon`, `ArenaBackdrop` | every slot already ships a painting |

## Repaints

| Sheet | Why | State |
| --- | --- | --- |
| `unit-fighter-2` (Frost Whirl) — `PROMPTS-UNITS.md` | soft GREY linework instead of black ink (art-style §12) | the block now swaps "match the reference's rendering" for an ink-fix clause; `·` not repainted |
| `unit-fighter-36` | art-style §12 said 205 px | **no repaint needed** — ships 256 × 256, sliced ✓ |
| `legion-bg-portrait`, `legion-crown-bg` | PAINT-STATUS shows `!` REPAINT | **false alarm**: their receipt lines name sheet `arena-scene-bg` (sliced by shape before the index knew the Legions backdrops). Collateral damage: `public/images/arena/scene-bg.webp` (MIW's slot, used by `GameScene`) holds the crown painting — the original is in commit `cacfaae` |
| the ten `legion-*` backdrops | ship at ~1 MP, below their declared lattice | the art test "matches the shape of the file that ships" fails on `legion-bg-portrait` (this is the failing art test, not fighter-36) |

## Noted, not changed (gameplay)

`public/enemies/` carries four portraits nothing uses: **carfuncle** (a horned tawny beast with a
blue gem on its brow), **cyclops** (a one-eyed stone golem, distinct from `ogre`), **imp** (a winged
pinecone gargoyle) and **trent** (a walking tree). The walker / boss roster (`WALKER_DEFS`,
`WalkerId`, `WALKER_ART`) could adopt them as new walkers — that is a gameplay change (stats, bot
armies, lessons), so they have no catalogue keys yet.
