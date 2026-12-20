/**
 * Which painted file stands in for which Merge Legions drawing — one table the
 * components (LeagueEmblem, FamilyGlyph, FeatureGlyph, MetaButtons) and the
 * art bench both read, so the bench's reference for a panel and the renderer's
 * probe for its painting can never name different keys.
 *
 * PURE: no Vue, no DOM.
 */
import type { ArtKey } from '@/game/artCatalogue'
import type { FamilyId, FeatureId } from '@/game/legion/types'
import type { LeagueId } from '@/game/legion/leagues'

export const LEAGUE_ART: Readonly<Record<LeagueId, ArtKey>> = {
  bronze: 'league-bronze',
  silver: 'league-silver',
  gold: 'league-gold',
  platinum: 'league-platinum',
  diamond: 'league-diamond',
  master: 'league-master',
  grandmaster: 'league-grandmaster',
  singularity: 'league-singularity'
}

export const FAMILY_ART: Readonly<Record<FamilyId, ArtKey>> = {
  ember: 'family-ember',
  frost: 'family-frost',
  stone: 'family-stone',
  sky: 'family-sky',
  void: 'family-void',
  curio: 'family-curio',
  tide: 'family-tide',
  wild: 'family-wild',
  // fusions: their first form stands for the line
  phoenix: 'fighter-181',
  frostfire: 'fighter-186',
  tempest: 'fighter-191',
  glacier: 'fighter-196',
  grove: 'fighter-201',
  starfold: 'fighter-206'
}

/**
 * The feature glyphs that get a PAINTED icon (the `legion-meta-icons` set),
 * and the colour the bench draws each `currentColor` glyph in for its
 * reference — the rim colour of its meta button. Features left out stay flat
 * SVG glyphs by design (reroll / freeze / speed are UI arrows, art-style §7)
 * or use a bitmap that already ships (`FEATURE_SHIPPED`).
 */
export const FEATURE_ART: Readonly<Partial<Record<FeatureId, { key: ArtKey; color: string }>>> = {
  codex: { key: 'meta-codex', color: '#7fe8d8' },
  battlePass: { key: 'meta-battle-pass', color: '#d8a6ff' },
  dailyRewards: { key: 'meta-daily-rewards', color: '#8fd4ff' },
  leaderboard: { key: 'meta-leaderboard', color: '#ffb13b' },
  garrison: { key: 'meta-garrison', color: '#c8a97e' },
  relics: { key: 'meta-relics', color: '#c77dff' }
}

/** Feature glyphs a bitmap that ALREADY ships stands in for (public paths). */
export const FEATURE_SHIPPED: Readonly<Partial<Record<FeatureId, string>>> = {
  achievements: 'images/icons/trophy_128x128.webp',
  sell: 'images/props/coin_128x128.webp'
}

/** Shipped UI bitmaps the Legions HUD now wears instead of its own SVG.
 *  `coin` is ROUND gold (the shop's 10 per round); `chest` is the WAR CHEST
 *  (the persistent wallet) — never swap them (art-style §4 "war chest"). */
export const SHIPPED_ICON = {
  trophy: 'images/icons/trophy_128x128.webp',
  settings: 'images/icons/settings-icon_128x128.webp',
  sound: 'images/icons/sound-icon_128x128.webp',
  coin: 'images/props/coin_128x128.webp',
  chest: 'images/icons/chest_128x128.webp',
  // Owner 2026-12-14 (kit sheet 8): the war-chest RESOURCE is the violet gem
  // (the coin-explosion particle's design); the chest itself stays the timed
  // treasure chest. The Armory button wears its own weapon-chamber icon.
  gem: 'images/legion/ui/gem.webp',
  armory: 'images/legion/meta/armory.webp'
} as const
