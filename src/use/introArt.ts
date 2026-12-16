/**
 * The intro story's art (IntroOverlay), resolved once. A missing file just
 * leaves its slot out. Kept apart from the overlay so the loader can preload
 * exactly what a first-timer is about to see (roadmap #14).
 */
import { shippedSrc } from '@/use/useArtOverrides'
import { FAMILIES, FAMILY_LINE_ORDER, portraitTier } from '@/game/legion/families'
import type { FamilyId } from '@/game/legion/types'

const img = (path: string): string | null => shippedSrc(path)
const unitSrc = (family: FamilyId, rank: number): string | null => img(`images/units/fighter-${portraitTier(family, rank)}.webp`)

// The backdrop (ui-todo UI-09, owner 2026-12-16): the loading screen's own legion
// painting — no new image mid-game: the loader already fetched it, and the
// round-2 preload below re-decodes it right before the intro plays.
export const introBackdrop = img('images/legion/splash-bg.webp')
export const introPortal = img('images/arena/portal.webp')
// The 512 px logo: the 256 px one is blown up ~6× on a 3× phone (blur-probe BLURRY).
export const introLogo = img('images/logo/logo_512x512.png') ?? img('images/logo/logo_256x256.webp')
export const introRing = FAMILY_LINE_ORDER.map((f, i) => ({ f, src: unitSrc(f, 1), color: FAMILIES[f].color, i }))
  .filter((r) => !!r.src)
export const introMergeIn = unitSrc('ember', 1)
export const introMergeOut = unitSrc('ember', 2)
export const introLadder = [3, 5, 7, 10].map((rank) => ({ rank, src: unitSrc('ember', rank) })).filter((l) => !!l.src)
// The line, back (left) → front (right): the front faces the portal side.
const line: { f: FamilyId; rank: number }[] = [
  { f: 'void', rank: 2 }, { f: 'sky', rank: 3 }, { f: 'frost', rank: 3 }, { f: 'stone', rank: 4 }, { f: 'stone', rank: 4 }
]
export const introLineUnits = line.map((u, i) => ({ ...u, src: unitSrc(u.f, u.rank), front: i >= 3, i }))
export const introPadFront = img('images/legion/ui/pad-front.webp')
export const introPadBack = img('images/legion/ui/pad-back.webp')
export const introShield = img('images/legion/icons/shield.webp')
export const introSword = img('images/legion/icons/sword.webp')
export const introStoneGlyph = img('images/legion/ui/families/stone.webp')
export const introRivals = ['orc', 'troll', 'goblin'].map((r) => img(`images/legion/rivals/${r}.webp`)).filter((s): s is string => !!s)
export const introBoss = img('enemies/bosses/fire-dragon_256x256.webp')
export const introHeart = img('images/legion/icons/heart.webp')
export const introCrown = img('images/legion/icons/crown.webp')

/** Every bitmap the intro shows, deduplicated. */
export const introArtSrcs = (): string[] => {
  const all = [
    introBackdrop, introPortal, introLogo, introMergeIn, introMergeOut, introPadFront, introPadBack, introShield, introSword,
    introStoneGlyph, introBoss, introHeart, introCrown,
    ...introRing.map((r) => r.src), ...introLadder.map((l) => l.src), ...introLineUnits.map((u) => u.src), ...introRivals
  ]
  return [...new Set(all.filter((s): s is string => !!s))]
}
