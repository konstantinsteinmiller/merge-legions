// Re-rolls of two fusion tier-5 titans from the 2026-12-13 sheets, one creature
// per picture so tiers 1–4 stay as painted:
//   Tempest T5 — its halo came back as letter-like rune glyphs;
//   Starfold T5 — it lost its face and became a plain galaxy star.
// The earlier cuts are kept as t5-v1.webp next to the new t5.
//
//   node scripts/art/art-concepts.mjs reports/family-lines/fusion-t5-reroll.mjs [--only id]
//   node scripts/art/cut-magenta.mjs reports/family-lines/fusion-t5-reroll.mjs [--only id]

import { FUSIONS } from './fusion.mjs'

export const outDir = 'art-sheets/painted/families'

const STYLE = (colours) => `STYLE — "Rune Forge": cute, chunky, readable creature for a merge auto-battler mobile game, three-quarter front view facing the viewer, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated colours (${colours}). Armour and gear are polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems. Premium hand-painted mobile game art. Full body, no ground, no shadow, no background disc, no pedestal.`

const GROUND = `BACKGROUND: one flat pure magenta (#FF00FF) everywhere around the creature — the same single magenta in every part of the picture, no gradient, no frame. The creature stands in the middle with wide magenta margins on every side. Crisp edges, nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO symbols that look like writing, NO captions anywhere in the picture.`

const FIX = {
  tempest: {
    tier: 'a towering tempest titan, the round water-bird grown huge: a hurricane of sea water swirling round its body, huge storm wings of splashing water crackling with yellow lightning, a bronze crown with a pearl on its curled wave crest, a bronze chest harness',
    fix: 'Around it float FOUR smooth round bronze-rimmed stones, each with ONE simple glowing cyan line on it. NEVER paint glyphs, runes shaped like letters, writing, symbols or a ring of signs around it: the stones are plain.'
  },
  starfold: {
    tier: 'a towering starfold titan, the folded cream origami-crystal body grown huge and unfolded like a great paper star around a blazing violet galaxy core, a bronze crown of folded crystal, the long red scarf flowing as a cape, paper cranes and four plain rune stones orbiting it',
    fix: 'IT KEEPS ITS FACE: on the front of the body, in the middle, a big clearly visible face with two glowing eyes and the sly toothy grin, framed by cream paper facets; the galaxy shows through the OTHER facets around the face, never over it. It is a character, never an empty star, a mandala or a galaxy without a face.'
  }
}

export const jobs = Object.entries(FIX).map(([id, f]) => {
  const L = FUSIONS.find((x) => x.id === id)
  return {
    id: `fusion-${id}-t5-v2`,
    textOnly: true,
    prompt: [
      `Paint ONE creature for a merge game: tier 5, the final and biggest form, of a fusion creature born from merging the ${L.parents.toUpperCase()} families.`,
      '',
      `THE FUSION: it carries BOTH parents at a glance. Parent A: ${L.a}. Parent B: ${L.b}. It is ONE creature (never two side by side, never a rider on a mount): ${L.body}. It keeps exactly these: ${L.keep}. ${L.never}`,
      '',
      `TIER 5 — ${f.tier}.`,
      f.fix,
      '', STYLE(L.colours), '', GROUND, '',
      'OUTPUT: one image, square, exactly ONE creature.'
    ].join('\n'),
    cut: { count: 1, maxPx: 384, dilate: 1, joinRects: [[0, 0, 1024, 1024]], targets: [`../art-sheets/concepts/fusion-${id}/t5`] }
  }
})
