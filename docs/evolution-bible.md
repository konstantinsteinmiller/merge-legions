# Merge Legions — Evolution Bible

> **Status:** design proposal · 2026-09-24 · **not wired into gameplay** (see §7, the migration plan).
> **See it:** `pnpm dev` → `/#/units` (DEV only), the panel that draws all 40 designs live.
> **Code:** `src/game/legion/evolution/` — `kit.ts` (the drawing kit), `palette.ts`, `types.ts`,
> `designs.ts` (the registry `EVOLUTION` / `LINEAGES`), `families/<family>.ts` (one file per line).
> **Binding style:** `art-style.md` (§1–§4 and the §11 checklist). Where this file and that one
> disagree, `art-style.md` wins, or both change in the same commit.

## 0. Why this exists

The user's verdict on the shipped lines: *"The evolution lines are not consistent … Lets design 5
evolutions for each element family instead of throwing things together, make the art designs in
drawn code, show them in a /units panel showing all designs, we will run the art later, once we are
happy with the evolution lines."*

Today each family strings unrelated predecessor portraits together (Ember goes magma blob → phoenix →
obsidian warlord → ruby heart → sun), so a merge never reads as *the same creature growing up*. The
rule of this bible: **one creature per family, five stages, and a merge must look like that creature
maturing.** You should be able to cover the names and still sort the 40 drawings into 8 rows.

The drawings in code are the DESIGN. They fix silhouette, parts, placement and colour; the painted
finish comes later from the art pipeline, using each drawing as its reference and each blurb as the
subject clause of its prompt.

---

## 1. Stage grammar (shared by all eight families)

| # | Stage | What it is | What is ADDED (never swapped) | Face | Fills the 100-box |
| :-: | :-- | :-- | :-- | :-- | :-- |
| 1 | **Hatchling** | small, round, cute — the purest shape of the element | nothing but the body core, 1–2 tiny sparkles | `cute`: wide-open eyes, blush, small mouth (o / :3 / smile / one fang) | ~55–62 % |
| 2 | **Juvenile** | the same body, bigger | the family's **signature feature** appears | `bold`: first brow angle, grin / smirk | ~70 % |
| 3 | **Warrior** | the role reads at a glance | the **role part** (fists, scepter, shield + legs, talons, ring + moons, hood + chained orbs, pearl shell, thorn claws) | `fierce`: hard brows, fangs / snarl | ~82 % |
| 4 | **Champion** | more ornate, SAME silhouette core | a **crown / crest / circlet** + one aura motif of the family's own (halo ring, double mane, wind arc…) | `fierce` or `regal` (half-lidded) | ~90 % |
| 5 | **Legend** | the most impressive of the line | the crown grows (more points, taller, bigger gem), the signature at full size, the role part at its heaviest | `fury` / `fierce`, the biggest mouth | ~95–98 % |

Rules that make a line read as ONE creature:

1. **The body core never changes shape — only size.** Each family file has one body helper used by all
   five stages with a growing radius (Ember ball r 21 → 24 → 26 → 27 → 29; Frost gem rx 21 → 23 → 25 →
   26.5 → 28). Parts are added on top; nothing is replaced.
2. **The eye style never changes** (round / glow / cyclops, iris colour, pupil shape). Only the mood
   (lids, brows, mouth) escalates.
3. **The signature escalates by count and size**, not by becoming something else (3 → 5 → 7 flame tips;
   0 → 3 → 5 → 5-in-a-circlet → 7 crystal shards).
4. **The role part enters at stage 3 and is only ever decorated after** (Ember's rock fists get gold
   cuffs at 4 and gold spikes at 5; Frost's scepter gets silver bands and a sapphire).
5. **The crown is the same crown twice**: stage 4 introduces it, stage 5 grows it. Precious metal is
   gold (`GOLD`) or silver (`SILVER`) from the kit.
6. **No generic sunburst behind a legend.** Tried and removed: rays behind the Sky, Void, Curio and Wild
   legends merged with their outlines, and in silhouette every legend became the same spiky ball (and
   Ember with rays read as the predecessor *Solar Emperor*). A legend's aura is the family's OWN motif:
   Ember's corona mane, Frost's shard halo + icicle wings, Stone's peaks, Sky's wind arc, Void's double
   ring, Curio's lightning chains, Tide's breaking waves, Wild's leaf mane.

## 2. House rules for every drawing (art-style.md §3, made concrete)

- **Ink:** black outlines (`INK #141018`). `W.out 1.95` on the silhouette (≈ 5 px on the 256 px
  sprite), `W.part 1.6` on limbs / crests / props, `W.in 1.2` on eyes, mouths and inner lines,
  `W.fine 0.85` on facets, cracks and quills. Heavier outside than inside.
- **Shading:** 2–3 HARD cel steps lit from the upper left — `cel()` fills the shape in its shadow,
  lays the local colour over it shifted toward the light (a crescent of shadow stays lower-right) and
  adds a smaller lit plane. Warm families shade toward red-brown, cool toward deep blue-violet — never
  toward grey.
- **One gloss:** a single white kidney (`gloss()`) on the most spherical surface, top-left.
- **Facing right:** the face sits a few units RIGHT of the body axis and the pupils / glow cores look
  right; props (scepter, shield, pearl shell, chained orbs) sit on the facing side. Enemies are
  mirrored, so nothing may be text, letters, numbers or an asymmetric rune. Symmetric symbols (a
  snowflake, a star, a heal "+") are fine.
- **Floating:** every line floats (wisp, point, hem, tail) except Stone, which stands on two stubby
  legs from stage 3 — it still reads without a walk cycle (static sprite + procedural bob).
- **Nothing is see-through** (§12): no translucent glows or blooms. Auras are opaque, outlined shapes.
  The only translucency is the cheek blush, which sits on the body, never over the key colour.
- **48 px test:** if a part disappears at 48 px, it was never worth drawing. Every design is checked
  in the panel at 160 / 64 / 48 / 36 px, in silhouette, mirrored, corrupted and as a ghost.

## 3. Cross-family readability

Eight hues (families.ts) AND eight silhouettes. The silhouette column is what the panel's
**Silhouette** toggle shows at 48 px.

| Family | Body core | Stage-1 silhouette | Stage-5 silhouette | Eyes |
| :-- | :-- | :-- | :-- | :-- |
| Ember | squat fire ball | ball + small swept flame tuft + wisp | huge ball in a flame corona streaming back, crown + horns, two giant fists | round, dark ember iris |
| Frost | cut gem, point down | flat-topped kite gem | kite gem under a tall shard crown, icicle wings, scepter at the side | glow (cyan, no pupil) |
| Stone | chiselled sandstone boulder, wider than tall, flat top | low chamfered block (floats) | wide block on stubby legs under a snow-capped mountain range rising from its back, gold battlement crown in front, round shield on the facing side | glow (amber) under a brow shadow |
| Sky | upright golden egg-bird, hooked beak | chick in half an eggshell (zig-zag rim) | 3/4 raptor: near wing up into the top-left corner, far wing up behind the head, crest + silver tiara, talons thrust forward, wind swooshes curling below | round bird eyes + hooked beak |
| Void | tall ghost, bell skirt, tail curling up | small ghost blob with a tail curl | horned ghost inside two crossing rings (a gyroscope), star circlet, eclipse moons | glow (lavender) + glowing magenta mouth |
| Curio | perfect sphere | orb + one antenna | hooded figure (floppy peak, shoulders, tattered cape), crown of 5 antennae linked by lightning, chains on both flanks | ONE cyclops eye in a brass bezel, star pupil |
| Tide | droplet, tip curled back into a wave | droplet with a hooked wave-curl tip | droplet in the barrel of a twin breaking-wave arch, webbed fins, scallop tiara, clam on the facing side | round, huge, deep-blue iris |
| Wild | round critter, cheek-fur tufts, cream fox mask | round cat-like head with two small leaf ears | beast under a wide blossom-antler rack, leaf ruff round cheeks and chin, clawed paws in a swipe (one high, one low) | round, amber, slit pupil |

Verified in the panel (silhouette mode, 48 px): no two families share a stage-1 or a stage-5 outline.
Nearest pairs to watch when repainting: Sky-1 / Void-1 / Tide-1 (all small blobs — the eggshell, the
tail curl and the wave tip must survive); Wild-2 / Void-2 (both a blob with two pointed ears — Wild's
leaf tail and paws keep it wider, Void's ghost is taller); Wild-5 / Ember-5 (both a big head flanked
by paws / fists — Wild's mane stays off the top so the antler rack, not a corona, owns the outline).
Tide-5 is an arch of two wave crests, not a ring, so it no longer pairs with Void-5.

---

## 4. The lines

Each family: concept, invariants, and the five stages. **The blurbs below are copied from the family
files, which are authoritative** (`families/<family>.ts` → `stages[i].blurb`); they become the art
prompt's subject clause. Palette values are `palette.ts` (base / light / shade / deep / glow / accent);
`base` and `deep` follow `families.ts` `color` / `colorDeep`.

### 4.1 Ember — the flame-maned brawler (bruiser · melee) — REFERENCE LINE

*A ball of living fire that grows a mane of flame and a pair of volcanic fists — the brawler that
punches first.*

- **Core:** a squat sphere of fire (red rim → orange → amber lit plane), a hot yellow core behind the
  face, a flame wisp trailing below instead of legs.
- **Eyes:** big round white eyes, dark ember-red iris (`#7a1606`), two catch-lights; a solid ink brow
  that angles harder every stage.
- **Palette:** base `#ff6a1f` · light `#ffb23a` · shade `#e0400f` · deep `#8a2a05` · glow `#fff1a8` ·
  accent (volcanic rock) `#7a3b2e`; hot core `#ffd35a`; lava cracks `#ffa82a`; horns `#4a2a36`; gold.
- **Signature — the flame mane**, ONE merged mass of fire streaming back (`flameMass` with a sweep):
  3-tip tuft (1) → 5-tip mohawk (2) → wild 7-tip mane (3) → a double mane (deep-red back layer) worn
  through a gold crown between horns (4) → a full corona round the whole head, flowing into a trailing
  flame cape (5).
- **Role (3+):** floating volcanic-rock fists with lava cracks, the front fist bigger → gold cuffs (4)
  → gold-spiked knuckles (5). Small flame paws at stage 2 foreshadow them.

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Cinderling** | A tiny, chubby ball of living fire with a small three-tipped flame tuft streaming back from its head and a little flame wisp trailing below (it floats). Huge round white eyes with dark ember-red irises under a small grumpy brow, blushing cheeks and a one-fang grin. Red-orange rim, amber body, a hot yellow glow behind the face. |
| 2 | Juvenile | **Flarekin** | The same fire ball, bigger and bolder: its tuft has grown into a five-tipped flame mohawk swept back over its head, and two small round flame paws float at its sides. Fierce brows over the same round eyes, a toothy grin, a double wisp below. |
| 3 | Warrior | **Blazefist** | The warrior: a bigger fire ball whose mane has become a wild seven-tipped blaze streaming back, and the brawler has arrived — two heavy floating fists of volcanic rock with glowing lava cracks, flames licking up from the wrists, the front fist bigger. Heavy furrowed brows, a fanged grin. |
| 4 | Champion | **Pyre Champion** | The champion: the same maned fire ball, its mane now doubled — a deep red back mane flaring behind the orange one — and crowned: a gold three-point crown with a ruby, set between two curling obsidian horns with gold-hot tips. The volcanic fists wear gold wrist cuffs. Fierce eyes, a snarl of teeth. |
| 5 | Legend | **Inferno Titan** | The legend: the biggest fire ball of the line, its double mane now a full corona of fire blazing all round the head and down the sides. A tall five-point gold crown with a big ruby, great obsidian horns banded in gold. Huge volcanic fists with gold cuffs and gold-spiked knuckles. Blazing fury, a roaring fanged mouth. |

**Predecessor candidates (finish reference only, not subject):** `fighter-1` Magma Mote for the flame
rendering and glowing-eye heat; `fighter-10` Phoenix Sovereign for the flame-licked floating hands;
`fighter-11` Obsidian Warlord for the volcanic-rock material of the fists. None is reused as a stage.

### 4.2 Frost — the crystal warden (controller · ranged) — REFERENCE LINE

*A living cut gem of ice that grows a crest of crystal shards and takes up a snowflake scepter — the
controller that freezes the line.*

- **Core:** a cut-gem body — flat crown, wide girdle, pointed base it hovers on — in faceted ice planes
  (white top-left → cyan → blue lower right) round a deep-blue front facet (`#62b0ea`), the "window"
  into the ice that holds the face.
- **Eyes:** glowing ice-cyan lenses (`#9ff4ff`) with a white-hot core, no pupils; wide and round at 1,
  cold and lidded by 5. A small mouth in `#123a70`.
- **Palette:** base `#8fd3ff` · light `#d6f2ff` · shade `#4f9ae0` · deep `#1f5a8a` · glow `#f2fdff` ·
  accent (sapphire) `#3a62d8`; facets white `#ffffff`; silver for the circlet and scepter bands.
- **Signature — the ice crest:** bare crown (1) → 3 crystal shards (2) → 5 shards (3) → 5 shards set
  in a silver circlet with a sapphire (4) → a tall 7-shard crown (5).
- **Role (3+):** a snowflake scepter gripped by a floating crystal hand on the facing side (ice orb
  head → silver bands + sapphire (4) → bigger head (5)), plus an icicle mantle at the girdle corners.
  Stage 4 adds a pale frost halo of shard points; stage 5 spreads wings of long icicles.

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Frostling** | A tiny living gem of ice: a chubby cut-gem body with a flat top and a pointed base it hovers on, made of clean faceted planes — white on the upper left, pale cyan, blue on the lower right — round a deep-blue front facet. On that facet, huge round glowing ice-cyan eyes with white-hot cores, frost-pink cheeks and a small round "o" mouth. Two little snowflakes drift beside it. |
| 2 | Juvenile | **Shardling** | The same ice gem, bigger, and its signature has grown in: a crest of three crystal shards rising from the flat top, the middle one tallest. The same glowing ice-cyan eyes, now under a bold brow, and a confident smirk. Snowflakes drift round it. |
| 3 | Warrior | **Rime Warden** | The warrior: a bigger ice gem whose crest is now five shards, with icicles jutting from its sides like a mantle. The controller arrives: a floating crystal hand grips an ice scepter topped with a big snowflake round a small ice orb, held up on its facing side. Glowing eyes narrowed under hard brows, a cold smirk. |
| 4 | Champion | **Glacier Regent** | The champion: the same ice gem wearing its crest as a crown — five crystal shards rising from a silver circlet set with a sapphire — framed by a pale frost halo ringed with shard points. A longer icicle mantle; its scepter is now silver-banded with a sapphire in the snowflake. Cool half-lidded glowing eyes, a knowing smirk. |
| 5 | Legend | **Everwinter Sovereign** | The legend: the biggest ice gem of the line, crowned with a tall seven-shard crystal crown on its silver circlet and sapphire, great wings of long icicles fanning from behind its shoulders, a frost halo of shard points behind its head. Its scepter is taller, with a large snowflake head round a sapphire. Fierce glowing eyes, bared icy fangs. |

**Predecessor candidates:** `fighter-4` Glacier Guard for the faceted-ice material and white planes;
`fighter-42` Diamond Paragon for crisp gem facets. (Diamond Paragon is also a point-down gem — the new
Frost differs by its flat crown, the face facet, the crest and the scepter; do not paint it as a
diamond.) `fighter-2` Frost Whirl is NOT a finish reference (grey linework, art-style §13).

### 4.3 Stone — the boulder bastion (tank · melee)

*A pebble that grows a mountain range on its back, legs and a shield until it is a walking mountain fortress — the tank that holds the front.*

- **Core:** a chiselled sandstone boulder, wider than tall and flat-topped, cut into planes — a pale lit
  top slab whose lower edge is the brow, a lit left flank, the front face, a shaded right cheek and
  underside — with hairline cracks and pits. The same cut at every stage (w × h 50 × 36 → 56 × 40 →
  58 × 43 → 61 × 45 → 66 × 49). From stage 3 it stands on two stubby splayed legs (the only family
  that does); stages 1–2 float just off the ground.
- **Eyes:** glowing amber lenses (`#ffb13b`, core `#fff4c8`) under a dark brow shadow (`#3a2c20`) that
  sits ONLY above each eye; a full dark ring round the eye read as goggles. The hatchling's shadow is
  lighter so it looks up, not grumpy.
- **Palette:** base `#c8a97e` (drawn `#bda07a`) · light `#e6d2ae` (slab `#ecd9b2`, flank `#d2b98f`) ·
  shade `#977a55` (drawn `#8a7358`) · deep `#5c4a38` · glow `#ffb13b` · accent (slate shield)
  `#7d8792` (drawn `#9aa4b0`); crag granite lit `#bdb6ac` / shaded `#80776c` / strata `#554c43`; snow
  `#f6fbff`; legs and fists `#ad9068`; gold for the crown, shield rim and fist cuff.
- **Signature — the crag ridge:** a small range of grey-granite mountain peaks rising behind its BACK
  (the left — it faces right), ONE merged massif inked round the outside, each peak lit on its left
  face and banded with strata: none (1) → 2 peaks (2) → 3 peaks (3) → taller, behind the crown (4) → a
  towering range of 4 snow-capped peaks (5). It is also the legend's aura (§1 rule 6).
- **Role (3+):** two stubby legs; a round slate shield gripped on the facing side by three rock
  fingers curled over its inner rim (a carved mountain on its face; stone rim + stone boss → gold rim
  + amber boss (4) → gold rim with gold rivets + a blazing amber boss (5)); a rock fist raised on the
  back side (gold cuff from 4). Stubby pebble paws at stage 2 foreshadow them.
- **Crown (4–5):** the same gold battlement crown with an amber gem on the FRONT of the flat top (the
  ridge owns the back): three merlons (4) → four, taller, a bigger amber (5).

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Pebbling** | A small, chubby pebble of warm sandstone, wider than tall with a flat top, cut into a few clean planes — a pale lit top slab, a lit left side, a shaded right cheek. Big glowing amber eyes deep-set in dark sockets right under the edge of the top slab, rosy cheeks and a small happy smile; a hairline crack on its crown. It floats just off the ground. |
| 2 | Juvenile | **Boulderkin** | The same pebble grown into a boulder, and its signature has arrived: two small grey granite mountain peaks rising from behind its back (the side away from where it faces), each lit on its left face with a band of strata. Two stubby rock paws float at its sides. Glowing amber eyes deep-set under a bold brow, a toothy grin. |
| 3 | Warrior | **Bastion Golem** | The warrior tank: a bigger boulder standing on two stubby splayed stone legs, the mountains on its back grown into a ridge of three granite peaks. It raises a rock fist on its back side and grips a big round slate shield on its facing side — a stone rim, a carved mountain on its face, a round stone boss, three rock fingers curled over the rim. Fierce glowing eyes, a gritted snarl. |
| 4 | Champion | **Rampart Lord** | The champion: the same shielded golem, bigger, wearing a gold battlement crown with three merlons and an amber gem on the front of its flat top, the granite ridge behind it taller. Its shield now has a gold rim and a glowing amber boss; a gold cuff on its raised back fist. Fierce glowing eyes, a fanged snarl. |
| 5 | Legend | **Mountain Colossus** | The legend: a walking mountain — the biggest boulder of the line, carrying a towering range of four snow-capped granite peaks on its back that rises high above its head, and a tall gold battlement crown with four merlons and a big amber gem in front of them. A great slate shield with a gold rim studded with gold rivets and a blazing amber boss, a gold-cuffed rock fist, pebbles orbiting it. Furious glowing eyes, a roaring maw. |

**Predecessor candidates:** `fighter-6` Crag Colossus for the rock material and the glowing-eye golem
face; `fighter-3` Boulder Brute for the chunky boulder volume.

**Drawing notes (the redraw).** The placeholder's shoulder crags read as ears, and every symmetric
variant tried kept reading as ears or horns: single shards, merged outward-leaning clusters (spikes /
ox horns), upright low-poly peaks behind the corners (cat ears), a single peak behind the back corner
(a unicorn horn). Two points on the top corners of a block with a face are ears, whatever their shape.
What reads as a mountain: ONE asymmetric massif on the back, the peaks as broad as they are tall (only
the part above the slab shows, so a narrow triangle becomes a spike), straight flanks (curved flanks
read as horns), a lit left face and a shaded right face, and a granite a step DARKER than the lit slab
(the same sandstone blended into the body; a pale blue-grey read as Frost's ice at 48 px). Snow caps
make the legend's range unmistakable.

### 4.4 Sky — the storm raptor (striker · ranged · crits)

*A fluffy golden chick whose wings and crest grow until it is a storm roc that strikes from above — the striker that crits.*

- **Core:** an upright golden egg-bird leaning 6° forward (wider at the bottom), a cream belly on its
  facing side, a hooked orange raptor beak pointing right. The same egg at every stage (rx × ry 18 ×
  19.5 → 19.5 × 21.5 → 20.5 × 22.5 → 21 × 23.5 → 22 × 24.5); it flies from stage 2, the wings carry it.
- **Eyes:** big round bird eyes, white with a dark-brown iris (`#3a2410`), catch-lights; the brow
  angles harder each stage; the hooked beak opens for a cry from stage 3 (a dark-red mouth + tongue).
- **Palette:** base `#ffcf2e` · light `#fff0a0` · shade `#e8950f` (drawn `#eea21a`) · deep `#8a5a05`
  (drawn `#c47a0a`) · glow `#ffffff` · accent (beak, shins) `#ff8a1f`; belly `#fff4c4`; flight feathers
  a step deeper than the body (`#f7a41c`, far wing `#dc8a16`) under gold coverts `#ffd84a`; white
  primary tips; claws `#fff4dc`; wind `#e2f4ff`; eggshell `#f5ecdb`; **silver** tiara with a sky-blue
  gem `#2f9bff` — gold is the body's own colour (`GOLD.base` = `#ffcf2e`) and vanished on it.
- **Signature — wings + crest, in a 3/4 view:** the NEAR wing in front of the body on its back side
  (left), the FAR wing behind its head on the facing side, smaller, foreshortened and in shadow. Each
  wing is ONE outline — gold coverts along the leading edge over amber flight feathers, the outer
  primaries splayed like fingers; the crest is ONE merged plume swept back. A nub + 3-feather tuft (1)
  → small open wings, 3-feather crest (2) → big raised wings, 5-feather crest (3) → white-tipped
  primaries, the crest behind a silver tiara (4) → frame-spanning wings (the near tip in the top-left
  corner, the far one near the top-right), 7-feather crest, a taller 5-point tiara (5).
- **Role (3+):** feathered legs thrust forward with big hooked ivory talons (three forward, one back) —
  the claws are the biggest part of the foot, because they are the read at 48 px; the beak open for a
  cry; swooshes of wind streaming behind.
- **Aura (4–5) — gusts of wind, the family's own motif:** opaque, inked pale-blue swooshes, fat in the
  middle and tapering, each ending in a curl — one curling up behind it (4), two curling round it (5).
  Not a ring (Tide and Void own rings) and not a ray burst.

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Galechick** | A tiny round golden chick just hatched, sitting in the bottom half of its cracked eggshell. A stubby rounded wing nub at its side, a soft three-feather tuft on its head, huge round dark eyes, peach cheeks and a small hooked orange beak pointing right. A couple of sparkles. |
| 2 | Juvenile | **Gustling** | The same golden bird, bigger, out of its shell and flying: small wings open at its sides — the near wing spread in front of its body, the far wing peeking up behind its head — a three-feather crest swept back, a short fan of tail feathers, and a curl of breeze under it. Bold round eyes, a hooked orange beak. |
| 3 | Warrior | **Talonstrike** | The warrior striker: the same golden bird with big raised wings — gold coverts over amber flight feathers whose long primaries splay like fingers — the near wing sweeping up and back in front of it, the far wing rising behind its head. A five-feather crest streams back, a longer tail, and feathered legs thrust forward, their big hooked ivory talons spread to strike; swooshes of wind stream behind it. Fierce round eyes under hard brows, the hooked beak open for a cry. |
| 4 | Champion | **Tempest Crest** | The champion: the same bird, bigger, its five-feather crest rising behind a silver tiara set with a sky-blue gem, its raised wings now tipped with white primaries, a longer golden tail, feathered legs and talons thrust out, and a great swoosh of wind curling up behind it. Fierce eyes, the hooked beak parted. |
| 5 | Legend | **Storm Roc** | The legend: a storm roc whose great white-tipped wings span the whole frame — the near wing sweeping up and back in front, the far wing towering behind its head — a seven-feather crest streaming back behind a tall silver tiara with a big sky-blue gem, long golden tail plumes, big hooked talons on feathered legs thrust out, and two great swooshes of storm wind curling round it. Furious eyes, the hooked beak wide open in a war cry. |

**Predecessor candidates:** `fighter-9` Golden Talon for golden feather rendering; `fighter-16` Halo
Chick for the chick's softness.

**Drawing notes (the redraw).** A fan of separately outlined feathers read as a sun, then (merged but
with thin feathers radiating from a thin arm) as a hand with fingers; a planform with a trailing edge
parallel to the leading edge read as a leaf. What reads as a raptor wing: ONE outline with a chord of
~0.45–0.6 of the span, every flight feather built from a base on the arm + a direction + a length (so
the outer primaries splay past the tip as fingers, the secondaries hang), notches halfway down the
primaries — and no feather narrower than ~0.1 of the span, or its tip is all ink. The flight feathers
must be DEEPER than the body gold or the wing melts into it. The white tips cap the whole finger beyond
the notch line (a cap only at the very point is a sliver). Chest-feather scallops on the belly read as
a second mouth, so the belly is plain. Legs need a feathered "trouser" over the shin, or they read as
orange sticks. The eggshell is off-white: pure white keys to a red glint under the corrupted filter.

### 4.5 Void — the black-hole wraith (artillery · ranged · black holes)

*A little star-filled ghost that grows a black hole in its belly and learns to throw it — the artillery that
bends the battlefield.*

- **Core:** a TALL round-topped violet ghost (about 2.9 × its dome radius from dome to hem): the face lives in
  the dome, the belly below it stays free for the signature. The body flares into a bell skirt with a scalloped
  hem, and a tail sweeps down-left and curls UP (the gap inside the curl is what separates Void-1 from Sky-1 /
  Tide-1 at 48 px). Star specks inside. One `body(p, cx, cy, r)` for all five stages, r 17 → 19 → 20.5 → 22 → 24.5.
- **Eyes:** glowing lavender (`#d9b8ff`) with a white core, no pupil; pink blush at 1–2. **The mouth glows
  magenta** (`#ff7ad6`, white teeth): an ink mouth vanishes on violet, and a LIGHT mouth keeps it apart from
  the DARK hole below it.
- **Palette:** base `#7446d0` · lit plane `#9d70f5` · shade `#4a2596` · **rim light `#c6a4ff`**. The rim light
  is the tone's `deep` step, deliberately LIGHTER than the shade, so a lilac rim runs round the lower-right edge
  and the dark side still reads on the navy arena `#121831` and under the corrupted filter. Accretion `#ff5ad2`
  with a hot stripe `#ffd2f3` · hole `#07050c` · horns `#3f2478` with a lilac lit stripe `#b894ff` · eclipse
  moons `#35205f` with a lit crescent `#dcc8ff` · gold for the circlet, star and rings.
- **Signature — the singularity on the belly** (its centre about one dome-radius below the dome centre, well
  under the mouth): star specks (1) → a violet swirl on a dark spot (2) → a black hole: a magenta glow disc with
  three pale-pink infall arms spiralling into a black core — a vortex, not a bullseye (3) → bigger (4) →
  biggest, with a glint (5).
- **Role (3+):** a magenta accretion ring tilted −12° (rising toward the facing side), centred on the hole and
  flat enough that its front half crosses the hole's lower rim (the classic black-hole read) → edged in gold (4)
  → crossed by a second **gold ring tilted the other way, like a gyroscope** (5) — Void's own legend aura and a
  silhouette nobody else has (Tide's ring is round and sits behind). Both rings pass BELOW the mouth. Eclipse
  moons orbit as its shells: 2 (3) → 3 (4) → 3, two of them riding the gold ring (5).
- **Horns → crown:** crescent ear-wisps (2) → crescent horns with a lilac lit stripe (3) → bigger, flanking a
  gold circlet with a gold star and a magenta gem (4) → taller horns, a wider circlet with a bigger star flanked
  by two gold crescents (5).

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Voidling** | A tiny round-topped violet ghost flaring into a little scalloped skirt, with a tail curling up behind it, tiny white stars glinting inside its body, a lilac sheen on top and a lilac rim of light on its lower edge. Huge glowing lavender eyes with white cores, pink cheeks and a small glowing magenta "o" mouth. |
| 2 | Juvenile | **Gloomwisp** | The same star ghost, bigger, with two little crescent ear-wisps on its head and its signature appearing: a glowing violet swirl turning on a dark spot in the middle of its belly, well below its face. Bold glowing eyes, pink cheeks, a glowing magenta fang grin. |
| 3 | Warrior | **Riftcaller** | The warrior artillery: the same ghost with crescent horns and a black hole now open in the middle of its belly — a black core with pale-pink light spiralling into it inside a magenta glow — a tilted magenta accretion ring circling its body and crossing in front of the hole, and two eclipse moons (dark discs with bright crescents) orbiting as its shells. Fierce glowing eyes, a glowing grin. |
| 4 | Champion | **Eclipse Lord** | The champion: the same ringed ghost wearing a gold circlet with a gold star and a magenta gem between its crescent horns, a bigger black hole in its belly, its magenta accretion ring now edged by a thin gold ring, and three eclipse moons in orbit. Fierce glowing eyes, glowing fangs. |
| 5 | Legend | **Event Horizon** | The legend: the biggest star ghost of the line, a great black hole blazing in its belly with pale-pink light spiralling into it, circled by a double accretion ring — the gold-edged magenta ring and a second, gold ring tilted the other way, crossing it like a gyroscope below its face — tall crescent horns, a gold circlet with a big gold star flanked by two gold crescents, and three eclipse moons in orbit, two of them riding the gold ring. Furious glowing eyes, a roaring glowing maw. |

**Predecessor candidates:** `fighter-50` Singularity Prime for the accretion ring and black-sphere
rendering; `fighter-49` Dark Matter for the inky body with star specks; `fighter-8` Void Wraith for the
ghostly hem.

**Redraw notes (what changed from the placeholder, and why).**
- The hole sat low under the mouth and the ring covered it. Fixed with a taller body (face in the dome), the hole
  about one dome-radius down, and rings whose `ry` is smaller than the hole's glow radius, so the front arc
  crosses the hole's lower rim instead of hiding it.
- Concentric rings (magenta / pale / black) read as a target. Pale-pink infall arms spiralling into the black
  core read as a vortex.
- Dark horns and charcoal moons vanished on navy. The horns got a lilac lit stripe and the moons a bright
  crescent (the "eclipse" moons); the body got the lilac rim light.
- A straight-sided body read as a pill or slab once the ring hid the hem. The bell flare and a flatter ring keep
  the scalloped hem visible at 3–5.
- Two concentric rings (magenta inside gold) merged into one thick band at 48 px. The crossing gold ring reads
  as a double ring. A second pair of inner horns hid behind the circlet and was removed.

### 4.6 Curio — the arc-eye oracle (caster · ranged · chain lightning)

*A curious teal orb with one big eye that grows spark antennae and a wizard hood — the caster whose lightning
jumps between enemies.*

- **Core:** a perfect teal sphere. One `body(p, cx, cy, r)`, r 18.5 → 20.5 → 21.5 → 22.5 → 23.5.
- **Eyes:** ONE cyclops eye set in a **brass lens bezel**: white, violet iris `#8a4dff`, four-point star pupil.
  The bezel keeps a white eye readable on the pale teal orb (pale-on-pale vanishes) and makes the creature a
  "curio". The V brow hardens each stage, regal lids at 4, two blush ovals at 1–2.
- **Palette:** orb base `#3fd8c0` · light `#9ff5e6` · shade `#20a892` · deep `#137a6c`. Hood cloth `#1d8578` /
  shade `#115c53` / light `#2fa596`, lining `#062b27`, rolled brim `#46c4b0`. Brass `#f2b634` for the bezel and
  the chain orbs, stalks `#dc9c26`. Spark balls pale yellow `#fff3a0` (light, not metal) · lightning `#fff7a0` ·
  gem `#ff5ad2` · gold brim at 4–5.
- **Signature — brass spark antennae**, with spark arcs jumping between the tips (yellow zig-zags are Curio's
  alone): one (1) → two, one arc (2) → two poking out of the hood through brass grommets, one arc (3) → three,
  two arcs (4) → five with white-hot tips, all four arcs linking them into ONE crackling crown (5). The legend's
  crown is one merged shape, not a fan of pins (the fan read as a porcupine).
- **Role (3+) — the wizard hood.** A pointed-arch face opening whose rolled brim is drawn OVER the orb's brow
  (the hood is worn, not a halo round the orb). A tall peak whose tip FLOPS back like a wizard's hat: a hook with
  a corner, never a smooth droplet curl, which is Tide's. The hood hugs the head, then SHOULDERS step out into a
  cape with a tattered hem, so the silhouette is a hooded figure, not a helmet or a sack. Cloth folds. The brim
  turns gold with a magenta gem at the arch apex at 4 (the champion's circlet), with thicker gold, a bigger gem
  and star-flecked cloth at 5.
- **Role (3+) — chain lightning.** Brass tesla orbs linked by thick bolts: 3 on the facing flank (3) → 2 + 3 on
  both flanks (4) → 3 + 3 (5). Always OUTSIDE the silhouette; the spark arcs stay above the head.

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Blinkling** | A tiny round teal orb with one huge curious eye set in a brass lens bezel — white, violet iris, star-shaped pupil — and a single wobbly brass antenna topped with a glowing pale-yellow spark ball. Pink cheeks and a small happy smile. |
| 2 | Juvenile | **Sparkeye** | The same one-eyed teal orb, bigger, now with two brass antennae whose glowing spark balls crackle with a little lightning arc jumping between them above its head. A bold eye in its brass bezel under a V brow, pink cheeks, a confident smirk. |
| 3 | Warrior | **Voltseer** | The warrior caster: the same eye-orb now wearing a deep-teal wizard hood — a pointed-arch opening with a rolled brim pulled over its brow, a tall peak whose tip flops back like a wizard hat, and shoulders stepping out into a cape with a tattered hem — with its two antennae poking out of the hood through brass-ringed holes, a spark arcing between them, and three floating brass orbs linked by thick chain lightning down its facing side. A fierce eye, a sly grin. |
| 4 | Champion | **Astral Magus** | The champion: the same hooded eye-orb, its brim now trimmed in gold with a magenta gem at the point of the arch over its brow, three antennae rising through the hood with sparks jumping from tip to tip, and brass orbs chained by crackling lightning on both flanks. A regal half-lidded eye, a knowing smirk. |
| 5 | Legend | **Cosmic Oracle** | The legend: the biggest eye-orb of the line under a star-flecked wizard hood (the floppy peak, the tattered cape) whose gold brim is set with a big magenta gem, a crown of five brass antennae whose white-hot spark tips are all linked by crackling lightning into one crown, and two arcs of brass orbs chained by thick lightning on both flanks. A fierce all-seeing eye, a fanged grin. |

**Predecessor candidates:** `fighter-7` Nebula Eye for the single-eye rendering (it moves from Void's
old line to inspiration only); `fighter-38` Spirit Lantern for the teal inner glow; `fighter-33` Chrono
Engine for brass.

**Redraw notes (what changed from the placeholder, and why).**
- The hood read as a helmet at 48 px because it was a dome behind the orb with a light ring round it. What makes
  it a hood: the pointed-arch opening, the brim over the brow, the floppy peak and the shoulders (checked in
  Silhouette mode).
- Tried and rejected: a brim drooping in the middle (a visor), a liripipe hanging straight back (a flap), and a
  smoothly curled peak (Tide's wave tip).
- Five fanned antennae with four-point flares read as a porcupine. Arcs linking the tips merge them into one crown.
- The lightning bolts are thick (2.3 + ink) and never cross the orb. The chain that once ran through the eye is
  gone for good.
- The fangs mouth fell off the bottom of the orb. `mouthY` 14.4 with eye scale ≤ 0.9 keeps the mouth on the orb.

### 4.7 Tide — the pearl healer (healer · ranged)

*A glossy water droplet that grows webbed fins and carries a pearl of healing water — the healer that
keeps the line alive.*

**Shape language: round and liquid, never faceted.** Droplets, wave curls, webbed fins with ROUND
scalloped lobes, bubbles, a pearl in a scallop shell. Nothing on Tide ends in a straight-edged point
except the droplet's own tip — that is Frost's crest language, and at 48 px a spiky blue crest is a
Frost unit.

- **Core:** a glossy droplet — round belly, a crest rising up the right, the tip curling back over the
  head and hooking in like a breaking wave, the hollow of the curl cut into the outline; a pale-aqua
  foam line inside the curl; a turquoise glow behind the face (Ember's hot core, in water). The curl is
  what separates it from Ember's flame, Sky's chick and Void's ghost at 48 px.
- **Eyes:** the sweetest in the roster — huge and round (`ew 6`, `eh 7`), deep-blue iris `#0c3f8a`, two
  big catch-lights, pink cheeks at EVERY stage (the healer is the one kind face); the legend is fierce
  but grins.
- **Palette (hue vs Frost):** saturated OCEAN blue, not icy cyan — body base `#2196e8` · lit plane
  `#3fb6f4` · shade `#1664c0` · deep rim `#0c3f86` · glow `#4fd2ee` (turquoise); fins turquoise
  `#34c8e2` (lit `#8ff0f4`, ribs `#1b8fc4`); wave `#2ab4ec` / back wave `#1b7fd6`, foam `#eafdff`; shell
  pink `#ffb4c8`; pearl `#fff4f4`; heal mint `#6fe0a0`; gold. The warm pink shell, pearls and cheeks are
  a second hue key Frost does not have. (The old lit plane `#8fdcff` was Frost's own base colour.)
- **Signature — webbed fins:** none (1) → a crest fin (3 round lobes) on the back of the head under the
  curl + two small side fins (2) → frilled (4-lobe crest, 3-lobe side fins) (3) → long side fins
  trailing down like veils (4) → great leviathan fins, a 5-lobe crest (5). Each fin is ONE cel-shaded
  fan with webbing ribs (`fin()` in the family file).
- **Role (3+):** an open pink scallop clam floating on the facing side — upper valve fanned up behind
  a big pearl, a scalloped bowl in front — the pearl ringed in opaque mint (the healing glow; nothing
  see-through), mint heal crosses (symmetric, so mirroring is safe) rising beside it. The clam gets a
  7-lobe lid and a gold pearl on the bowl (4), three gold pearls and a bigger pearl (5).
- **Crown (4–5):** a gold circlet over the brow with a pink scallop shell rising at the front, a centre
  pearl and pearls on the band; the legend's is taller (7 lobes), with two side shells and four pearls.
- **Aura — the great wave (its own motif, the body's tip curl writ large):** a cel-shaded breaking wave
  rising behind the back and arching over the head with a lip of foam, the droplet sitting in its
  barrel (4); doubled at 5 — a deeper back wave rises on the facing side and the two crests curl
  toward each other over the head, a whirlpool arch. No ring: a full ring read as a porthole frame and
  turned the legend into a disc in silhouette (and a ring behind the head is Frost's halo).

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Dropling** | A tiny, chubby, glossy ocean-blue water droplet with a round belly, its pointed tip curling back over its head like a little breaking wave, a turquoise glow behind its face. Huge sparkling round eyes with deep-blue irises, pink cheeks, a sweet :3 smile. Two bubbles float beside it. |
| 2 | Juvenile | **Ripplefin** | The same water droplet, bigger, and its signature has grown in: a soft webbed turquoise crest fin with three round scalloped lobes on the back of its head, under the wave curl, and two small webbed side fins. Bright round eyes under a first bold brow, a happy toothy grin, bubbles rising round it. |
| 3 | Warrior | **Tidemender** | The warrior healer: the same droplet with bigger frilled webbed fins, and the healer has arrived — an open pink scallop clam floating on its facing side, holding a big pearl that glows mint-green, with mint heal crosses and bubbles rising from it. Determined round eyes under firm brows, pink cheeks, a warm smile. |
| 4 | Champion | **Pearl Regent** | The champion: the same finned droplet, crowned — a gold band over its brow set with pearls and a pink scallop shell rising at the front — and a great breaking wave rising behind its back and curling over its head, a lip of white foam along the crest. Long flowing webbed fins; a bigger clam set with a gold pearl holds its mint-glowing pearl under heal crosses. Regal half-lidded eyes, pink cheeks, a gentle smirk. |
| 5 | Legend | **Tidal Leviathan** | The legend: the biggest droplet of the line, a gentle sea-leviathan in a whirlpool of two great breaking waves — a bright wave rising behind its back and a deeper blue one rising on its facing side, their foam-capped crests curling toward each other over its head. Great flowing webbed leviathan fins, a tall scallop-shell tiara on a gold band with a big pearl and two side shells, and a great clam set with three gold pearls round its large mint-glowing pearl, mint heal crosses rising. Fierce but kind round eyes, pink cheeks, a big open grin. |

**Predecessor candidates:** `fighter-5` Tide Drop is the closest thing to a 1:1 match (a water drop
with a face) — use it for the glossy-water FINISH only; the new Dropling is its own design (wave-curl
tip, blush, the fin lineage). `fighter-35` Bubble Sprite for bubbles; `fighter-28` Coral Monarch for the
pink shell material. **For the painter:** the fins are soft webbed fans with ROUND lobes, fully opaque,
lighter turquoise toward the rim; the waves are rolling water with a white foam lip, not a ring and not
ice.

**Tried and dropped while drawing:** a thin foam ring (4) and concentric whirlpool rings (5) — a
porthole frame and a disc silhouette; a stroke-drawn wave band — a pipe, not water; a gold rim stroke
across the clam — it read as a ringed planet; a trailing lower fin pair — it read as chicken feet;
`fierce` + `fang` on the legend — angry, not kind (now `fierce` + `grin`).

### 4.8 Wild — the thorn stag (skirmisher · melee · regrowth)

*A round leaf-eared critter that grows thorn claws and the blossoming antlers of a forest king — the
skirmisher that keeps growing back.*

**It must read as a BEAST, not a green ball:** the outline carries a fur tuft on each cheek, the face
wears a cream fox mask round a dark nose, and the paws show pink toe beans. Leaves are drawn as MERGED
masses (tail, ruff, mane) — one ink outline round the outside — never a fan of separate outlined
leaves (that read as a porcupine / a sun).

- **Core:** a round leaf-green critter (squashed 0.95 vertically) with two fur tufts jutting from each
  cheek, a cream fox mask over the cheeks, muzzle and chin (the green stays dominant — a mask down to
  the belly turned the unit cream at 48 px), a small dark nose on the muzzle bridge; a curled vine
  tail (1) that becomes a bushy leaf tail curling UP behind the back (2+).
- **Eyes:** round, amber iris `#e8a21a` with a slit pupil (`pupil: 'slit'`), two catch-lights, pink
  cheeks at 1–2; a fang from 2, fangs 3, snarl 4, roar 5.
- **Palette:** fur base `#74d05c` · lit `#a8ea7e` · shade `#46a23a` · deep `#2c7424` (more saturated
  than `families.ts` `#7fd66a`, so it holds under the cream mask and on navy); leaves `#4fb83f` (one
  step deeper than the fur, so ears / tail / mane separate from the body); cream mask `#fbf5d6`; nose
  `#3a2418`; bark `#9a6636`; thorns `#f4e8c2`; toe beans `#ff9fb2`; blossoms `#ff8fb8`; seed gem
  `#ffb020`; gold.
- **Signature — leaf ears that end up framing antlers:** small sprout-leaf ears (1) → big veined fox
  leaf ears, the tip curling out, + the bushy leaf tail (2) → bigger (3) → splayed wider round branch
  antlers (4) → splayed widest round the great rack (5).
- **Role (3+):** paws with pink toe beans and long curved cream thorn claws hooked outward, raised in
  a SWIPE — the front paw high beside the face (never across it), the back paw low — which also frees
  the upper back for the tail. Small clawless paws at 2 foreshadow them; bramble wrist cuffs at 4;
  gold-tipped claws at 5.
- **Crown (4–5):** the antlers ARE the crown — chunky bark branches (all branches inked in one pass so
  they merge) with a round-petal pink blossom on every tine and small leaves; 3 tines (4) → 4 tines,
  wider and bigger blossoms (5). Plus a gold vine circlet on the brow with an amber seed gem between two
  gold leaves (a gold sparkle over it at 5).
- **Aura — the leaf mane:** a ruff of broad leaves round the cheeks and chin (4) → a full mane of
  broad leaves with pink blossoms tucked in (5). It never goes over the top of the head: the antlers
  own the top, and a mane all round turns the legend into Ember's corona in silhouette.

| # | Stage | Name | Painter description |
| :-: | :-- | :-- | :-- |
| 1 | Hatchling | **Sproutling** | A tiny, chubby, round leaf-green critter with little fur tufts on its cheeks, a cream fox-mask muzzle with a tiny dark nose, and two small sprout leaves on its head for ears. Huge round eyes with amber irises and slit pupils, pink cheeks, a :3 cat smile, a tiny curled vine tail with one leaf. |
| 2 | Juvenile | **Leafkit** | The same critter, bigger, and its signature has grown in: two big pointed leaf ears standing like a fox's, veined like leaves, and a bushy tail of leaves curling up behind its back. Small round paws with pink toe beans float at its sides. Bold amber slit eyes, a little fang grin. |
| 3 | Warrior | **Thornclaw** | The warrior skirmisher: the same leaf-eared beast, bigger, its bushy leaf tail fuller, and the skirmisher has arrived — green paws with pink toe beans and long curved cream thorn claws hooked outward, raised in a swipe — the front paw high beside its face, the back paw low. Fierce amber slit eyes, bared fangs. |
| 4 | Champion | **Bloomhorn** | The champion: the same beast, crowned by its own growth — antlers of living branch rising between its leaf ears, a pink blossom on every tine, and a gold vine circlet on its brow set with an amber seed gem between two gold leaves; a ruff of broad leaves round its cheeks and chin. Its thorn-clawed paws, raised in a swipe, now wear bramble wrist cuffs. Fierce amber eyes, a snarl. |
| 5 | Legend | **Elderhorn** | The legend: a forest king — the biggest beast of the line under a great spreading rack of branch antlers heavy with pink blossoms, a full mane of broad leaves round its cheeks and chin with pink blossoms tucked in it, its leaf ears, and a gold vine circlet with a large amber seed gem and a gold sparkle over it. Huge paws raised in a swipe, with pink toe beans, gold-tipped thorn claws and bramble cuffs. Furious amber eyes, a roar. |

**Predecessor candidates:** `fighter-27` Bramble Heart for thorns and vine material; `fighter-29`
Glowcap Sage for the soft forest glow. **For the painter:** the blossoms have ROUND petals (cherry
blossom) — star-shaped blossoms read as sparks; the antlers are bark branches, not twigs.

**Tried and dropped while drawing:** a cream belly covering the whole lower half (the unit read cream,
not green, at 48 px); a pale inner ear (it read as a cat ear — side veins read as a leaf); a bramble
collar (it read as a studded dog collar); star-pointed blossoms; a mane of narrow pointed leaves swept
back (hedgehog, and too close to Ember's mane); both paws raised symmetrically at the sides (they hid
the tail and the mane).

---

## 5. Drawing conventions for the family agents (read before touching a family file)

**The contract.** A design is `{ name, blurb, draw: (uid) => string }`; `draw` returns the inner
markup of `<svg viewBox="0 0 100 100">`. Start every `draw` with `const p = pen(uid)` and return
`p.done(part, part, …)` — back to front. `pen` owns every id (`<uid>-<tag><n>`) and collects `<defs>`;
`p.done` must receive the parts as arguments (they are evaluated first, so every clip / gradient they
register lands in `<defs>`). Never hard-code an `id=`; never share one `pen` between two drawings.

**The pattern (copy `families/ember.ts` and `families/frost.ts`).**
1. Constants at the top: `const P = PALETTE.<family>`, then the cel `Tone`s built from it.
2. ONE body helper, e.g. `const body = (p, cx, cy, r) => cel(p, <path>, TONE, { c: [cx, cy], … })`,
   used by all five stages with a growing size.
3. ONE signature helper fed a longer / bigger list each stage.
4. The role part from stage 3; the crown from stage 4 (`crown()` with the same style at 4 and 5).
5. `face(p, { … })` with the family's fixed `eye` / `iris` / `glow`, only `mood` / `mouth` / `s`
   changing per stage.
6. `gloss()` once, last-but-one; sparkles last.
7. Update the `Lineage` text (`concept`, `core`, `eyes`, `signature`) and each `blurb` in the same
   change — the blurb IS the art prompt; a blurb describing a part the drawing does not have will be
   painted.

**The kit (`src/game/legion/evolution/kit.ts`) at a glance.**

| Group | Exports |
| :-- | :-- |
| Numbers & paths | `f`, `pt`, `polar`, `rotPt(s)`, `mirPts`, `sym`, `rng`, `lerp`, `mix`, `circleD`, `ellipseD`, `rrectD`, `polyD`, `lineD`, `smoothD` (Catmull-Rom; `[x, y, 0]` = sharp corner), `blobPts` |
| Ink | `INK`, `W` (`out` / `part` / `in` / `fine`), `ink(w)`, `inkLine(d, colour, w)` (ink-backed stroke), `shape(d, fill, w)` |
| Ids | `pen(uid)` → `{ id, def, lin, rad, clip, done }` |
| Shading | `Tone { base, shade, light?, deep? }`, `cel(p, d, tone, { c, shade, deep, lightK, lightOff, inner })`, `gloss(x, y, rx, ry, rot)`, `glint` |
| Face | `face(p, { x, y, s, eye: 'round' \| 'glow' \| 'cyclops', mood: 'cute' \| 'bold' \| 'fierce' \| 'fury' \| 'regal' \| 'smug', mouth, iris, pupil: 'round' \| 'slit' \| 'star', glow, core, socket, look, gap, ew, eh, turn, mouthY, mw, mouthFill, teeth, blush, brow })` — mouths: `smile cat o smirk fang grin fangs snarl roar none` |
| Fire | `tongueD`, `tongueW`, `flame`, `flameMass(p, cx, cy, r, tips, tone, { flow, sweep, sweepK, mid, core, width, inset })` |
| Ice / stone / gems | `shard(x, y, len, w, deg, tone)`, `facetGem(cx, cy, rx, ry, FacetTone, { outer, inner, n, table, tableFill, over })`, `rock`, `gem`, `orb` |
| Air / water / nature / cosmos | `feather`, `leaf`, `droplet`, `bubble`, `swirlD`, `snowflake`, `bolt`, `boltPts`, `sparkle`, `speck`, `starPts` |
| Limbs | `fist(p, x, y, r, tone, { thumb, tilt, cuff, spikes, over })` |
| Champion / legend | `crown(cx, baseY, w, h, { style: 'spiky' \| 'tiara' \| 'crenel' \| 'circlet', n, metal, gem, band })`, `GOLD`, `SILVER`, `ring`, `ringHalf(…, 'back' \| 'front')`, `rays`, `burst` (small VFX only — see §1 rule 6), `fan`, `mirror`, `scaleAt` |

**Pitfalls hit while drawing the reference lines.**
- *A fan of separate outlined spikes reads as a sun or a porcupine, not fire.* Use `flameMass`: all
  tongues are inked in one pass and filled together inside their union clip, so the outline runs only
  round the outside. Give it a `sweep` (≈ −125°) and a `flow` (≈ [−6, −2]) so the mane streams back
  like hair; an even radial spread is a sun.
- *Tongues evenly spaced by angle get pinched into needles* when they are close together — widen them
  (`width` ≈ 0.62 r) and keep 5–9 tips, not 12.
- *Glow eyes need a darker ground.* Pale glowing eyes on a pale body vanish; dark sockets look like
  goggles. Frost's fix: the face facet is the DEEP colour and the eyes glow on it. Stone's sockets work
  because the body is mid-value.
- *Dark props vanish on the navy arena.* Ember's fists started charcoal; they are now a warm mid-value
  volcanic red-brown with lava cracks. Check every prop on "Arena navy" AND "Painted ground".
- *Yellow zig-zags read as lightning* (Curio's motif). Ember's lava cracks are short, branching, orange
  and ink-edged.
- *Props must not cross the face.* A lightning chain drawn from the left flank to the right went
  straight through Curio's eye. Keep chains, rings and staffs off the face zone.
- *Sunburst auras destroy silhouettes* (§1 rule 6). Check the legend in Silhouette mode at 48 px.
- *Hex "hands" read as dice.* A floating hand only reads when it is doing something — gripping the
  scepter — or when it is a clear fist.
- *Git Bash rewrites a bare `/units` argument into `C:/Program Files/Git/units`* when you script
  screenshots; set `MSYS_NO_PATHCONV=1`. The panel also imports `en.ts`, so another agent's locale edit
  hot-reloads the page mid-shot — wait for network idle and retry.

**Checklist per design (the panel answers each one):** reads at 48 px and 36 px · same body core and
eyes as its siblings · clearly stronger than the stage before · signature present and escalated · role
reads from stage 3 · faces right, nothing breaks mirrored · survives *Corrupted bot* (red eye glint,
violet rim) · no text / letters / runes · nothing translucent except blush · distinct in Silhouette.

---

## 6. Painting pass (later)

When the lines are approved: each design becomes a fresh drawable whose reference is its code drawing
(`refFrom: 'drawing'`, `fresh: true`, like the elemental tiers in `artSheet.ts`), prompt subject = the
blurb, style = `STYLE_FRESH`. Paint one family per sheet (5 panels) so a line comes back drawn by one
hand, and attach the family's predecessor candidates (§4) as FINISH references only (§12: finish
references teach finish, not subject — never attach a different element's sheet).

---

## 7. Migration plan (after approval + painting — nothing of this is done yet)

The game keeps `FAMILIES[f].forms` and the 50 MIW portraits until this lands as one change.

1. **`src/game/legion/families.ts` — every family to exactly 5 ranks.**
   - Replace `forms: readonly number[]` (MIW tiers, 5–8 long) with a constant `EVOLUTION_RANKS = 5`
     and derive nothing from portrait tiers. `maxRank(family)` returns 5 for all.
   - Replace `portraitTier(family, rank)` with `unitArtKey(family, rank)` →
     `legion-unit-<family>-<rank>`; retire `familyOfTier` / `ALL_FORM_TIERS` in favour of
     `(family, rank)` pairs (`ALL_FORMS = FAMILY_ORDER × 1..5`, 40 entries).
   - Callers to move (grep `portraitTier|maxRank|familyOfTier|ALL_FORM_TIERS|\.forms`): `battle.ts`
     (UnitLook tier + rank clamp), `stats.ts` (`clampRank`, `unitScale`), `run.ts` (capstone merge
     block), `bots.ts` (`clampFighterRank`, best-fighter look), `opponents.ts` + `worker/src/ghostWire.ts`
     (rank validation), and the UI: `arenaLook.ts`, `LineView.vue`, `UnitToken.vue`, `LegionFxLayer.vue`,
     `GarrisonReportModal.vue`, `LegionCodexModal.vue`, `MetaButtons.vue`, `metaText.ts`, `RecapCard.vue`,
     `RunEndModal.vue`, `TierRevealFx.vue`.
   - `UnitLook` for fighters becomes `{ kind: 'fighter', family, rank, corrupted }` (no MIW tier).
2. **`stats.ts` / `constants.ts` — balance re-check.** Stone / Void / Curio / Tide / Wild lose ranks
   6–8 and Stone loses 6–7; with `RANK_GROWTH ≈ 2.1`, a rank-8 Void was ≈ 2.1³ ≈ 9× a rank-5 one. The
   ceiling of every family is now rank 5, so: re-tune role bases so the eight rank-5 capstones sit
   inside the ≤ 25 % swing band; `maxOfferRank` (1 → 2 → 3 → 4 → 5 by round 11) already tops out at 5
   and stays, but the late game loses its rank 6–8 growth — compensate with walker / boss levels
   (`enemies.ts` Recruits-ladder note) or a capstone bonus, measured with the balance sims
   (`tests/legion/core/fullRun.test.ts`, the policy sims) before shipping. `unitScale` (today
   `min(1.3, 0.92 + 0.05 × (rank − 1))`, 1.27 at rank 8) becomes `0.92 + 0.09 × (rank − 1)` so a rank-5
   capstone keeps today's maximum presence (1.28).
3. **Bots.** `bots.ts` plans merges toward `maxRank`; with 5 ranks everywhere the scripted first-run
   armies and the seeded bot lines must be re-read so no bot fields rank 6–8 (`clampFighterRank` then
   clamps to 5 by construction).
4. **Save compatibility of existing runs** (`merge-legions_state`): a saved run, bench, line or garrison
   can hold units with `rank > 5` (Stone 6–7, Tide / Wild 6, Void / Curio 6–8). On load, bump
   `saveDataVersion` and migrate: `rank = min(rank, 5)` and refund the lost merges as gold / war-chest
   (a rank r → 5 clamp is worth `2^(r−5)` rank-5 units; a flat refund of `sellValue` per lost rank is
   simpler and fair). Ghost lines already on the Worker are validated by `ghostWire.ts`: accept
   `rank ≤ 8` for one release, clamping to 5 at read time, then tighten to `≤ 5`.
5. **Codex / discovery.** `profile.discovered` stores MIW tiers (1–50). Migrate to `family:rank` keys
   (`ember:3`) by mapping each discovered tier through today's `familyOfTier` and CLAMPING rank to 5;
   the codex shows 8 × 5 = 40 slots. New-form reveals (`TierRevealFx`, `announceNewTier`) key on
   `family:rank`.
6. **Art keys + manifest.** Add 40 keys `legion-unit-<family>-<rank>` →
   `images/legion/units/<family>-<rank>` to `artCatalogue.ts`, and 40 `fresh` drawables to
   `artSheet.ts` whose reference is `drawEvolution(family, rank, uid)` from `evolution/designs.ts`
   (the procedural fallback in game until the painting lands — the panel's drawing IS the fallback),
   grouped as 8 five-panel sheets. `art-todo.md` gets one entry per family sheet. The old
   `fighter-<tier>` keys stay for MIW's dormant scene only.
7. **Rendering.** `UnitToken` / `ArenaUnit` render `artSrc('legion-unit-…')` or, while missing, the
   inline SVG from `drawEvolution` (exactly how `IngredientUnit` falls back to `elementalArt`). The
   capstone crown badge on `UnitToken` stays for rank 5.
8. **i18n names.** Add `battle.codex.evo.<family>.<rank>` (40 keys) to `en.ts` first with the English
   names of §4, then every locale the project ships (ar de es fr hi id it ja kk ko nl pl pt ru th tr uk
   uz vi zh), translated — per the i18n rule, same key set everywhere (`tests/legion/i18nParity.test.ts`
   enforces it). `LineView`'s `unitName` and the codex read the new keys; the `t1…t50` names stay for
   MIW.
9. **Tests to update / add:** families (every family has 5 ranks), stats (capstone power band), run
   (rank-5 twins do not merge), save migration (rank 7 Stone → 5 + refund), codex migration, ghost wire
   (rank 6 clamps, rank 9 refused), art catalogue (40 new keys, each with a drawable).
