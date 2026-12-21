/**
 * Arena geometry shared by the battle sim (start positions) and the scene
 * (where the line-slot drop targets are drawn during the shop phase). PURE.
 *
 * Arena coordinates are normalised: x 0..100 left → right, y 0..100 top →
 * bottom. The player's army stands on the LEFT facing right, the opponent's on
 * the RIGHT facing left (mirrored: `x' = 100 - x`).
 *
 * The line is two straight rows of three (owner 2026-12-21; it was a 5-slot
 * zig-zag): slots 0–2 the FRONT row (0 its centre, 1 above, 2 below), slots
 * 3–5 the BACK row (3 above, 4 below, 5 the centre — the 6th slot, padlocked
 * until the profile has won a run). Neighbours stay ~20 apart as in the old
 * zig-zag (rows 18 apart, front x 39 / back x 17 — picked from a sweep against
 * the zig-zag's trait table): moving the pads re-spaces every splash / chain /
 * nova radius, and the balance tests pin the traits that depend on it.
 */
import { LINE_SIZE } from '@/game/legion/constants'

export interface ArenaPoint { x: number; y: number }

/** Player-side start position per line slot (index 0 = front). */
// The back row's middle pad (the 6th, padlocked) stands 5 forward (owner 2026-12-21): a slight chevron, so it
// no longer sits on the units above and below it. The front centre stays at 39: 4 forward pushed the ember
// 2-trait win rate to 87 % (band ≤ 82 %, battle/balance.test.ts) and 3 forward knocked stone r5 out of its band.
export const PLAYER_SLOT_POS: readonly ArenaPoint[] = [
  { x: 39, y: 53 },
  { x: 39, y: 35 },
  { x: 39, y: 71 },
  { x: 17, y: 35 },
  { x: 17, y: 71 },
  { x: 22, y: 53 }
]

if (PLAYER_SLOT_POS.length !== LINE_SIZE) throw new Error('layout: PLAYER_SLOT_POS must have LINE_SIZE entries')

/** Mirror a player-side point onto the enemy side. */
export const mirror = (p: ArenaPoint): ArenaPoint => ({ x: 100 - p.x, y: p.y })

/** Enemy-side start position per line slot (index 0 = front). */
export const ENEMY_SLOT_POS: readonly ArenaPoint[] = PLAYER_SLOT_POS.map(mirror)

/** Where a single boss stands (it fills the whole enemy side). */
export const BOSS_POS: ArenaPoint = { x: 76, y: 52 }

