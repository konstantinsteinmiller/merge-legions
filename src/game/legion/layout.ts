/**
 * Arena geometry shared by the battle sim (start positions) and the scene
 * (where the line-slot drop targets are drawn during the shop phase). PURE.
 *
 * Arena coordinates are normalised: x 0..100 left → right, y 0..100 top →
 * bottom. The player's army stands on the LEFT facing right, the opponent's on
 * the RIGHT facing left (mirrored: `x' = 100 - x`).
 *
 * The line is a front-to-back zig-zag so five 256² portraits fit a phone's
 * half-arena without covering each other: slot 0 is the front, nearest the
 * centre line; odd slots sit high, even slots low. Slots 0–2 are the FRONT
 * row (0 its centre, 1 / 2 its flanks), 3–4 the BACK row (`ROWS`). The rows
 * are rules and pad colours, not new positions: moving the pads re-spaces
 * every splash / chain / nova radius and was measured to wreck the Void,
 * Curio, Ember and Wild traits (void 4-trait 12 %, wild 99 %).
 */
import { LINE_SIZE } from '@/game/legion/constants'

export interface ArenaPoint { x: number; y: number }

/** Player-side start position per line slot (index 0 = front). */
export const PLAYER_SLOT_POS: readonly ArenaPoint[] = [
  { x: 40, y: 54 },
  { x: 32, y: 34 },
  { x: 25, y: 70 },
  { x: 17, y: 40 },
  { x: 9, y: 64 }
]

if (PLAYER_SLOT_POS.length !== LINE_SIZE) throw new Error('layout: PLAYER_SLOT_POS must have LINE_SIZE entries')

/** Mirror a player-side point onto the enemy side. */
export const mirror = (p: ArenaPoint): ArenaPoint => ({ x: 100 - p.x, y: p.y })

/** Enemy-side start position per line slot (index 0 = front). */
export const ENEMY_SLOT_POS: readonly ArenaPoint[] = PLAYER_SLOT_POS.map(mirror)

/** Where a single boss stands (it fills the whole enemy side). */
export const BOSS_POS: ArenaPoint = { x: 76, y: 52 }
