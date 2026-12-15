/**
 * Reusable coin-explosion VFX.
 *
 * Coins burst outward from a source element, then fly toward a target
 * element (typically the CoinBadge in the HUD).
 *
 * Merge Legions has TWO currencies, and each has its own particle:
 *   variant 'coin'     (default) — the coin: ROUND gold (a sale flies into the
 *                      HUD gold pill) and the dormant MIW screens;
 *   variant 'warChest' — violet treasure gems flying into the WAR CHEST badge
 *                      (achievements, battle pass, daily rewards, run end,
 *                      Garrison, Armory) — never the coin (art-style §4).
 */

import { prependBaseUrl } from '@/utils/function'
import { shippedSrc } from '@/use/useArtOverrides'
import { SHIPPED_ICON } from '@/game/legionArtKeys'
import useSounds from '@/use/useSound'

const { playSound } = useSounds()

// Bitmap coin sprite — same 20×20 footprint as the previous SVG so the
// burst geometry and badge fly-in math don't change. `prependBaseUrl`
// keeps the src valid on builds shipped under a non-root base path
// (wavedash CDN, itch-zip, …).
const COIN_HTML =
  `<img src="${prependBaseUrl('images/props/coin_128x128.webp')}" alt="" draggable="false" ` +
  'style="width:20px;height:20px;display:block;user-select:none;" />'

/** A faceted royal-violet gem with a gold glint — the war chest's loot (same
 *  20×20 footprint as the coin, so the burst / fly-in geometry is shared). */
const GEM_HTML =
  '<svg width="20" height="20" viewBox="0 0 20 20" style="display:block;overflow:visible;filter:var(--fx-rich-on, none) var(--fx-lean-on, drop-shadow(0 0 3px rgba(199,125,255,.9)))">' +
  '<polygon points="10,1.2 18.4,7 10,19 1.6,7" fill="#8a4fe0" stroke="#1e0a3a" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<polygon points="10,1.2 18.4,7 1.6,7" fill="#e7cbff"/>' +
  '<polygon points="5.6,7 14.4,7 10,19" fill="#b784ff"/>' +
  '<polygon points="10,1.2 14.4,7 5.6,7" fill="#ffe9a8"/>' +
  '<polygon points="7.4,3.4 9.6,2.4 8.2,5.6" fill="#fff" opacity=".9"/>' +
  '</svg>'

/** The painted gem (kit sheet 8) once it ships — the same gem the wallet
 *  wears (`IconWarChest`); the drawn one before. */
const gemHtml = (): string => {
  const src = shippedSrc(SHIPPED_ICON.gem)
  return src
    ? `<img src="${src}" alt="" draggable="false" style="width:20px;height:20px;display:block;object-fit:contain;user-select:none;filter:var(--fx-rich-on, none) var(--fx-lean-on, drop-shadow(0 0 3px rgba(199,125,255,.9)))" />`
    : GEM_HTML
}

export interface CoinExplosionOptions {
  /** Element the coins burst out of. */
  sourceEl: HTMLElement
  /** Element the coins fly toward (e.g. CoinBadge). */
  targetEl: HTMLElement
  /** Number of coins to spawn (default 20). */
  count?: number
  /** Max burst radius in px (default 120). */
  burstRadius?: number
  /** The burst's SFX (default `happy`, the coin shower); null = silent. */
  sound?: string | null
  /** Its call-site gain (default 0.035 — the shower is mastered as a stinger). */
  volume?: number
  /** Which currency flies: 'coin' (round gold / MIW) or 'warChest' (violet gems). */
  variant?: 'coin' | 'warChest'
}

export function spawnCoinExplosion(opts: CoinExplosionOptions) {
  const { sourceEl, targetEl, count = 20, burstRadius = 120, sound = 'happy', volume = 0.035, variant = 'coin' } = opts
  const html = variant === 'warChest' ? gemHtml() : COIN_HTML

  if (sound) playSound(sound, volume)

  const sourceRect = sourceEl.getBoundingClientRect()
  const cx = sourceRect.left + sourceRect.width / 2
  const cy = sourceRect.top + sourceRect.height / 2

  const els: HTMLDivElement[] = []
  const angles: number[] = []
  const distances: number[] = []
  const staggerDelays: number[] = []

  const container = document.getElementById('app') || document.body

  for (let i = 0; i < count; i++) {
    const el = document.createElement('div')
    el.innerHTML = html
    el.style.cssText =
      'position:absolute;left:0;top:0;pointer-events:none;z-index:100;will-change:transform,opacity;'
    el.style.transform = `translate(${cx - 10}px,${cy - 10}px)`
    container.appendChild(el)
    els.push(el)
    angles.push(Math.random() * Math.PI * 2)
    distances.push(40 + Math.random() * (burstRadius - 40))
    staggerDelays.push(Math.random() * 300)
  }

  const startTime = performance.now()
  const explodeDuration = 600
  const flyDuration = 500

  let flyStartPositions: { x: number; y: number }[] | null = null
  let tx = 0
  let ty = 0

  const animate = (now: number) => {
    const elapsed = now - startTime

    if (elapsed < explodeDuration) {
      const progress = elapsed / explodeDuration
      for (let i = 0; i < count; i++) {
        const x = cx - 10 + Math.cos(angles[i]!) * distances[i]! * progress
        const y = cy - 10 + Math.sin(angles[i]!) * distances[i]! * progress
        els[i]!.style.transform = `translate(${x}px,${y}px)`
      }
      requestAnimationFrame(animate)
    } else {
      if (!flyStartPositions) {
        const badgeRect = targetEl.getBoundingClientRect()
        flyStartPositions = els.map((_, i) => ({
          x: cx - 10 + Math.cos(angles[i]!) * distances[i]!,
          y: cy - 10 + Math.sin(angles[i]!) * distances[i]!
        }))
        tx = badgeRect.left + badgeRect.width / 2 - 10
        ty = badgeRect.top + badgeRect.height / 2 - 10
      }

      const flyElapsed = elapsed - explodeDuration
      let allDone = true

      for (let i = 0; i < count; i++) {
        const localElapsed = flyElapsed - staggerDelays[i]!
        if (localElapsed < 0) {
          allDone = false
          continue
        }
        const t = Math.min(1, localElapsed / flyDuration)
        const ease = t * t
        const sx = flyStartPositions[i]!.x
        const sy = flyStartPositions[i]!.y
        const x = sx + (tx - sx) * ease
        const y = sy + (ty - sy) * ease
        els[i]!.style.transform = `translate(${x}px,${y}px)`
        els[i]!.style.opacity = String(1 - ease)
        if (t < 1) allDone = false
      }

      if (!allDone) {
        requestAnimationFrame(animate)
      } else {
        for (const el of els) el.remove()
      }
    }
  }
  requestAnimationFrame(animate)
}
