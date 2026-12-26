/**
 * How the arena fits a PHONE (owner 2026-12-26, iPhone Air: "the elements in the
 * arena are so big that everything overlaps everything"). PURE, and view only:
 * the sim's start positions (`layout.ts`) never change, so neither does balance.
 *
 * On a small arena the three rows stood ~50 px apart under ~60 px units with
 * their rank plates in between. There the shop draws the line on its own spots:
 * the rows a little further apart, and the middle row half a column over, so no
 * unit stands behind its neighbour's plate. The battle view glides its units
 * from these spots to the sim's own during the intro, and walks them back here.
 *
 * The CSS mirrors `isSmallArena` as a container query and `shopUnitPx` as `--u`
 * (LineView, EnemyPreview): tests/legion/arena/arenaFit.test.ts holds them together.
 */
import { mirror, PLAYER_SLOT_POS, type ArenaPoint } from '@/game/legion/layout'

/** A phone's arena: narrow (portrait, the compact console) or very short. */
export const SMALL_ARENA_W = 500
export const SMALL_ARENA_H = 400
export const isSmallArena = (w: number, h: number): boolean => w > 0 && h > 0 && (w <= SMALL_ARENA_W || h <= SMALL_ARENA_H)

/** Shop spot per line slot on a small arena (same slot order as `PLAYER_SLOT_POS`): under the chip row, above the rim. */
export const SMALL_SLOT_POS: readonly ArenaPoint[] = [
  { x: 43, y: 61.5 },
  { x: 33, y: 42 },
  { x: 33, y: 81 },
  { x: 13, y: 42 },
  { x: 13, y: 81 },
  { x: 23, y: 61.5 }
]

/** The coming enemy's spots there: the mirror, its rows closer (no rank plates) so all stand above the rival's banner. */
export const SMALL_ENEMY_POS: readonly ArenaPoint[] = SMALL_SLOT_POS.map((p) => ({ ...mirror(p), y: 42 + (p.y - 42) * 0.72 }))

export const shopSlotPos = (slot: number, small: boolean): ArenaPoint | undefined => (small ? SMALL_SLOT_POS : PLAYER_SLOT_POS)[slot]

const clampPx = (v: number, hi: number): number => Math.max(36, Math.min(hi, v))

/** One unit's box edge in the shop (the CSS `--u`). */
export const shopUnitPx = (w: number, h: number): number =>
  isSmallArena(w, h) ? clampPx(Math.min(w * 0.15, h * 0.185), 120) : clampPx(Math.min(w * 0.175, h * 0.21), 120)

/** Px from the arena's top to the foot of the fight's HUD: the team bars alone, or with the row of traits, name and relics. */
export const battleHudPx = (viewMin: number, withRow: boolean): number =>
  12 + Math.max(22, Math.min(40, viewMin * 0.064)) + (withRow ? 4 + 32 : 0)

/**
 * How far a short fight's whole world is drawn lower (px, view only), so the back
 * rows' heads clear the HUD. Capped: the foot of the arena holds the speed switch.
 */
export const battleDropPx = (h: number, u: number, hud: number): number => {
  if (h <= 0 || h > SMALL_ARENA_H) return 0
  const head = Math.min(...PLAYER_SLOT_POS.map((p) => p.y)) / 100 * h - u * 1.05
  return Math.floor(Math.max(0, Math.min(h * 0.09, hud - head)))
}

/**
 * One unit's box edge in the battle. A phone's fight keeps the rows (18 % apart)
 * readable; a roomy wide stage (the console slid off, owner 2026-12-21) lets the
 * units use a quarter of the height.
 */
export const battleUnitPx = (w: number, h: number): number => {
  if (w <= SMALL_ARENA_W) return shopUnitPx(w, h)
  if (h <= 500) return clampPx(Math.min(w * 0.175, h * 0.19), 120)
  const wide = w / h >= 1.55
  return clampPx(Math.min(w * 0.175, h * (wide ? 0.25 : 0.21)), wide ? 150 : 120)
}
