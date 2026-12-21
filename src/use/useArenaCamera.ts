/**
 * The arena camera (0.6.1 idea 1, "camera push-in on the killing blow", 2026-12-21): during a win's
 * bullet time BattleView pans the killing blow toward the middle and zooms in. The battle world and
 * the painted backdrop (ArenaBackdrop, a sibling in LegionArena) take the SAME transform from here,
 * so the ground moves with the units — a camera, not units sliding over a still floor.
 *
 * Both layers fill the arena box (inset 0) and scale about its centre; the pan is clamped to
 * `maxPan(s)` so the scaled backdrop never shows an edge.
 */
import { ref } from 'vue'

export interface ArenaCamera { s: number; dx: number; dy: number }
export const CAMERA_REST: ArenaCamera = { s: 1, dx: 0, dy: 0 }
/** The win push-in's zoom (the old world-only push-in was 1.16). */
export const PUSH_IN_SCALE = 1.28
/** How far toward the middle the blow is pulled (0 = none, 1 = all the way). */
export const PUSH_IN_PULL = 0.6

/** The largest pan (in % of the box, before scaling) that keeps a box scaled by `s` covering the arena. */
export const maxPan = (s: number): number => (s > 1 ? ((s - 1) / (2 * s)) * 100 : 0)

/** The camera that brings arena point (x, y) — percent of the box — toward the middle at zoom `s`. */
export const pushInOn = (x: number, y: number, s = PUSH_IN_SCALE, pull = PUSH_IN_PULL): ArenaCamera => {
  const lim = maxPan(s)
  const clamp = (v: number): number => Math.max(-lim, Math.min(lim, v))
  return { s, dx: clamp((50 - x) * pull), dy: clamp((50 - y) * pull) }
}

/** `scale(s) translate(dx%, dy%)` about the box centre (translate runs in the scaled space). */
export const cameraTransform = (c: ArenaCamera): string =>
  c.s === 1 && !c.dx && !c.dy ? '' : `scale(${c.s}) translate(${c.dx.toFixed(2)}%, ${c.dy.toFixed(2)}%)`

export const arenaCamera = ref<ArenaCamera>({ ...CAMERA_REST })
export const resetArenaCamera = (): void => { arenaCamera.value = { ...CAMERA_REST } }
