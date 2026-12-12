// Phase B (roadmap #1): three UI-kit directions, each painted as a full
// mock-up of the shop screen over the real game's screenshot, for the owner
// to choose by eye. Concept art only: nothing here ships.
//
//   node scripts/art/art-concepts.mjs reports/smash-b/concepts.mjs [--only id,id] [--force]

export const outDir = 'reports/smash-b/painted'

// The Gemini account on this project's desk profile generates but refuses to
// work from an attachment, so the screen is described in words (textOnly).
const SCENE = {
  phone: `Paint a finished, premium screen mock-up of the portrait mobile game "Merge Legions", an auto-battler where you merge two identical cute monsters into a bigger one and send your legion to fight. From top to bottom the screen has: a HUD strip; a battle arena (about 40 % of the height) showing a sunlit red-orange desert canyon plaza seen slightly from above, with a swirling blue portal on its right side; a 2x4 grid of bench slots; a row of three shop cards, each showing the same cute round fire-blob monster with glowing angry eyes; and a FIGHT button at the bottom. The monsters are painted in a cute, chunky cartoon style with dark outlines. Every INTERFACE element is part of one UI kit in the style described below. Include:`,
  desk: `Paint a finished, premium screen mock-up of the desktop version of the game "Merge Legions", an auto-battler where you merge two identical cute monsters into a bigger one and send your legion to fight. Landscape 16:9: on the left 55 % a battle arena — a sunlit red-orange desert canyon plaza seen slightly from above, with a swirling blue portal on its right side; on the right a shop console. The monsters are painted in a cute, chunky cartoon style with dark outlines (round fire blobs with glowing angry eyes). Every INTERFACE element is part of one UI kit in the style described below. Include:`
}

const LAYOUT = {
  phone: `${SCENE.phone}

1. TOP HUD: a framed bar with three big labelled chips — five plump hearts (lives), a track of ten small crown pips with "0/10" (wins to the crown), a gold coin counter "10" — and a round settings gear button. Every chip at least twice as big as today.
2. OPPONENT BANNER just under the HUD: a small round portrait of a rival orc warlord, the name "Grimtooth's Legion", and "Round 1".
3. ARENA: the enemy legion — three small cute monsters — stands on the right beside the swirling portal, facing left. The five deploy pads on the left glow softly, ready for the player's units.
4. BENCH: the eight bench slots become quieter, recessed sockets with a thin frame — they must not dominate.
5. SHOP CARDS: each card gets a nameplate "Ember Imp", one tier pip, a small sword role icon and a price tag with a coin and "3".
6. FIGHT: a large, hot, glowing FIGHT button with crossed swords, unmistakably pressable — the brightest thing on the screen.`,
  desk: `${SCENE.desk}

1. TOP HUD: a framed bar with three big labelled chips — five plump hearts (lives), a track of ten small crown pips with "0/10" (wins to the crown), a gold coin counter "10" — plus settings and sound buttons.
2. OPPONENT BANNER across the top of the arena: a round portrait of a rival orc warlord, the name "Grimtooth's Legion", and "Round 1".
3. ARENA: the enemy legion — three small cute monsters — stands on the right beside the swirling portal, facing left. The five deploy pads on the left glow softly.
4. RIGHT CONSOLE: a framed panel with a header "Your Legion", the 2x4 bench as quieter recessed sockets, the three shop cards each with a nameplate "Ember Imp", a tier pip, a sword role icon and a price tag "3", small "Reroll 1" and "Freeze" buttons, and a large, hot, glowing FIGHT button with crossed swords at the bottom. Fill the empty console space with a framed "Next form" hint showing two fire blobs merging into a bigger one.`
}

const STYLE = {
  banner: `STYLE — "Warlord's Banner": carved dark walnut wood panels with hammered gold trim and corner rivets, crimson cloth banners and ribbons, warm parchment nameplates with dark brown lettering, gold coins with a stamped crown, a FIGHT button of molten orange-gold with a thick dark wood rim. Warm, heroic, classic fantasy strategy — like a premium medieval mobile strategy game. Chunky bevels, soft painted highlights, clean dark outlines, bold readable chunky fantasy lettering.`,
  rune: `STYLE — "Rune Forge": deep blue-slate stone panels with bevelled bronze frames, faint glowing cyan rune lines inlaid along the frames, faceted gem buttons, navy and gold palette, nameplates as dark slate tabs with gold lettering, a FIGHT button that is a big glowing amber-gold gem slab framed in bronze. Mystic, polished, magical — like a premium Egyptian-blue-and-gold puzzle-battle game. Crisp bevels, soft inner glows, clean outlines, bold readable lettering.`,
  toy: `STYLE — "Toy Brawl": chunky glossy candy-like panels with thick near-black outlines, rounded pill shapes, bright saturated tangerine, teal and lime, sticker-style badges with white borders, bouncy cartoon proportions, glossy highlight streaks, a FIGHT button that is a fat lime-green jelly pill with a white highlight and a dark drop edge. Playful, loud, hyper-casual — like a top-grossing casual mobile merge game. Thick outlines, flat bright fills with one gloss highlight, bold rounded cartoon lettering.`
}

const OUT = {
  phone: 'OUTPUT: one finished portrait screen mock-up, 9:16, the whole screen, no device frame, no hands, no captions or notes around it, no watermark.',
  desk: 'OUTPUT: one finished landscape screen mock-up, 16:10 (or 16:9), the whole screen, no device or monitor frame, no captions or notes around it, no watermark.'
}

const prompt = (screen, style) => [LAYOUT[screen], '', STYLE[style], '', 'Every element of the screen in the SAME style: one UI kit, one hand. All text spelled exactly as given, in English. Keep it readable on a small phone.', '', OUT[screen]].join('\n')

export const jobs = ['banner', 'rune', 'toy'].flatMap((style) => ['phone', 'desk'].map((screen) => ({
  id: `${style}-${screen}`,
  ref: `reports/smash-b/refs/${screen}-now.png`,
  textOnly: true,
  prompt: prompt(screen, style)
})))
