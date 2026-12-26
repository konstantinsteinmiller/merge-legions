/**
 * The trained bot's DIRECTOR (/trained-bot, lazy chunk). Plays Merge Legions
 * like a person at a human pace until it is switched off (owner 2026-12-16:
 * endless, `cmbot` / 30 taps on the hearts, a decent human, every build).
 *
 * The contract:
 *   - It only presses what a player presses: drags and taps go through the
 *     game's own pointer handling (useLegionDrag's ghost, drop intents,
 *     lessons, sounds) and the real buttons' click handlers. It never writes
 *     the run, gold or HP. It reads the run through `useLegionRun`.
 *   - Closed loop: every beat decides from the CURRENT state, so it can be
 *     switched on anywhere — shop, battle, recap, run end, after a reload.
 *   - Deterministic decisions (policy.ts); the human pauses and slips come
 *     from a seeded RNG, never Math.random.
 *   - A move that changes nothing is avoided for the rest of that shop; a
 *     screen it cannot get past is logged and retried later (never forced).
 *   - Turning it on marks the save botted: no leaderboard score, ever.
 *   - It declines every rewarded ad (second chance, doubles, ad rerolls).
 */
import useLegionRun from '@/use/useLegionRun'
import { featureVisible } from '@/use/useFeatureReveal'
import { isGamePaused } from '@/use/useGamePause'
import { createRng, hashSeed, type Rng } from '@/game/legion/rng'
import { locKey } from '@/game/legion/run'
import { botActive, markBotted } from '@/game/bot/state'
import { moveIsWellFormed, moveKey, nextMove, type BotMove } from '@/game/bot/policy'

const TICK_MS = 250
/** Seconds after the meteor is ready that the reflex taps it (trained, tests/bot). */
const METEOR_DELAY_S = 0.6

let timer = 0
let busy = false
let nextAt = 0
let rng: Rng | null = null
let rngKey = ''
let failed = new Set<string>()
let failedShop = ''
let stuckStreak = 0
let recapSeenAt = 0
let meteorSeenAt = 0
const logRing: string[] = []

const log = (msg: string): void => {
  logRing.push(msg)
  if (logRing.length > 200) logRing.shift()
  console.info('[bot]', msg)
}

// ─── The dev badge (localhost only; the bot has no other on-page trace) ─────

const isLocalhost = (): boolean => /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(location.hostname)
let badgeEl: HTMLDivElement | null = null
let badgeHide = 0
const badge = (text: string | null): void => {
  if (!isLocalhost()) return
  window.clearTimeout(badgeHide)
  if (!badgeEl) {
    badgeEl = document.createElement('div')
    badgeEl.setAttribute('aria-hidden', 'true')
    Object.assign(badgeEl.style, {
      position: 'fixed', left: '6px', bottom: '6px', zIndex: '2147483647', pointerEvents: 'none',
      font: '600 10px/1.2 system-ui, sans-serif', color: '#fff', background: 'rgba(0,0,0,0.55)',
      padding: '2px 6px', borderRadius: '4px', letterSpacing: '0.04em'
    })
    document.body.appendChild(badgeEl)
  }
  if (text === null) { badgeEl.remove(); badgeEl = null; return }
  badgeEl.textContent = text
}

// ─── Hands: the pointer a person would use ──────────────────────────────────

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms))

const visible = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const cs = getComputedStyle(el)
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
}
const q = (sel: string): HTMLElement | null => {
  for (const el of Array.from(document.querySelectorAll(sel))) if (visible(el)) return el as HTMLElement
  return null
}

/** Where a finger aims on a slot or card (line slots stand on their pad: aim at the body). */
const aim = (el: HTMLElement, key: string): { x: number; y: number } => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: key.startsWith('line-') ? r.top + r.height * 0.6 : r.top + r.height / 2 }
}

const POINTER_ID = 7071
const fire = (target: EventTarget, type: string, x: number, y: number, buttons: number): void => {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, pointerId: POINTER_ID, pointerType: 'mouse',
    isPrimary: true, button: 0, buttons, clientX: x, clientY: y
  }))
}

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/** Drag `[data-drag-src=from]` onto `[data-drop=to]` (looked up every frame: the sell zone appears mid-drag). */
const drag = async (from: string, to: string, ms: number): Promise<boolean> => {
  const src = q(`[data-drag-src="${from}"]`)
  if (!src) return false
  const p0 = aim(src, from)
  fire(src, 'pointerdown', p0.x, p0.y, 1)
  const t0 = performance.now()
  let last = p0
  for (;;) {
    await new Promise((r) => requestAnimationFrame(r))
    const dst = q(`[data-drop="${to}"]`)
    const p1 = dst ? aim(dst, to) : last
    const t = Math.min(1, (performance.now() - t0) / ms)
    const k = ease(t)
    last = { x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k }
    fire(document, 'pointermove', last.x, last.y, 1)
    if (t >= 1) break
  }
  await sleep(60)
  fire(document, 'pointerup', last.x, last.y, 0)
  return true
}

const tap = (el: HTMLElement): void => {
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  fire(el, 'pointerdown', x, y, 1)
  fire(el, 'pointerup', x, y, 0)
  el.click()
}

// ─── The beat ───────────────────────────────────────────────────────────────

const legion = useLegionRun()

const paceRng = (): Rng => {
  const s = legion.run.value
  const key = `${s.runId}|${s.round}`
  if (!rng || rngKey !== key) { rng = createRng(hashSeed(s.seed, s.round, 'bot-pace')); rngKey = key }
  return rng
}
/** A human pause after a move: 0.5–1.2 s. */
const humanPause = (): number => 500 + paceRng().next() * 700

const shopMove = async (): Promise<boolean> => {
  const s = legion.run.value
  if (legion.fightPending.value) return false
  const shopId = `${s.runId}|${s.round}|${s.shop.rerolls}`
  if (failedShop !== shopId) { failed = new Set(); failedShop = shopId }
  const r = paceRng()
  const m: BotMove | null = nextMove(s, {
    gates: { sell: featureVisible('sell'), reroll: featureVisible('reroll'), relics: featureVisible('relics') },
    rand: () => r.next(),
    avoid: (x) => failed.has(moveKey(x))
  })
  if (!m || !moveIsWellFormed(s, m)) return false
  const before = legion.run.value
  const dragMs = 420 + r.next() * 260
  let pressed = false
  switch (m.kind) {
    case 'buy': pressed = await drag(`shop-${m.offer}`, locKey(m.to), dragMs); break
    case 'relic': pressed = await drag(`shop-${m.offer}`, 'relics', dragMs); break
    case 'move': pressed = await drag(locKey(m.from), locKey(m.to), dragMs); break
    case 'sell': pressed = await drag(locKey(m.from), 'sell', dragMs); break
    case 'reroll': {
      const b = q('.reroll-btn:not([disabled])')
      if (b) { tap(b); pressed = true }
      break
    }
    case 'fight': {
      const b = q('.fight-btn')
      if (b) { tap(b); pressed = true }
      break
    }
  }
  await sleep(180)
  const changed = legion.run.value !== before || legion.fightPending.value || legion.phase.value !== 'shop'
  if (changed) {
    stuckStreak = 0
    log(`${moveKey(m)}${'why' in m ? ` (${m.why})` : ''}`)
  } else if (!pressed) {
    // its control is not on screen yet (the shop still folding open): wait, do not write it off
    nextAt = performance.now() + 400
    return false
  } else {
    failed.add(moveKey(m))
    stuckStreak++
    log(`stuck: ${moveKey(m)} changed nothing${pressed ? '' : ' (no control on screen)'}`)
    if (stuckStreak >= 6) { log('stuck: backing off'); stuckStreak = 0; nextAt = performance.now() + 3000 }
  }
  return true
}

/** One beat: look at the screen, do at most one thing. Returns whether it acted. */
const beat = async (): Promise<boolean> => {
  // ── Screens in front of the game ──
  const introSkip = q('.intro__skip-btn') ?? q('.intro__start-btn')
  if (introSkip) { tap(introSkip); log('intro: skip'); return true }
  const claim = q('.re-btn--claim:not([disabled])') ?? q('.garrison__claim:not([disabled])')
  if (claim) { tap(claim); log('claim (no ad)'); return true }
  const next = q('.re-btn--next')
  if (next) { tap(next); log('run end: next run'); return true }
  const scrim = q('.modal-overlay .fm-scrim')
  if (scrim) { tap(scrim); log('closed a window'); return true }

  // ── The run ──
  const phase = legion.phase.value
  if (phase === 'shop') return shopMove()
  if (phase === 'battle') {
    const meteor = q('.bv-meteor.is-ready')
    if (!meteor) { meteorSeenAt = 0; return false }
    const now = performance.now()
    if (!meteorSeenAt) meteorSeenAt = now
    // the trained delay, plus a human's 0.15–0.4 s
    if (now - meteorSeenAt < (METEOR_DELAY_S + 0.15 + paceRng().next() * 0.25) * 1000) return false
    tap(meteor)
    meteorSeenAt = 0
    log('meteor')
    return true
  }
  if (phase === 'recap') {
    const cont = q('.recap-continue:not([disabled])')
    if (!cont) { recapSeenAt = 0; return false }
    const now = performance.now()
    if (!recapSeenAt) recapSeenAt = now + 1600 + paceRng().next() * 1400 // read the result first
    if (now < recapSeenAt) return false
    recapSeenAt = 0
    tap(cont)
    log('recap: continue')
    return true
  }
  return false
}

const tick = async (): Promise<void> => {
  if (busy || !botActive.value) return
  if (isGamePaused.value) return // a hidden tab counts as paused
  if (performance.now() < nextAt) return
  busy = true
  try {
    if (await beat()) nextAt = Math.max(nextAt, performance.now() + humanPause())
  } catch (e) {
    log(`error: ${(e as Error).message}`)
    nextAt = performance.now() + 2000
  } finally {
    busy = false
  }
}

export const startBot = (): void => {
  if (botActive.value) return
  markBotted()
  botActive.value = true
  nextAt = performance.now() + 600
  timer = window.setInterval(() => { void tick() }, TICK_MS)
  badge('BOT ON')
  log('on')
}

export const stopBot = (why = 'off'): void => {
  if (!botActive.value) return
  botActive.value = false
  window.clearInterval(timer)
  badge(`BOT OFF: ${why}`)
  badgeHide = window.setTimeout(() => badge(null), 3000)
  log(`off (${why})`)
}

export const toggleBot = (): void => (botActive.value ? stopBot('toggled') : startBot())

/** The last bot lines (for a console look: `(await import('/src/game/bot/index.ts')).botLog()`). */
export const botLog = (): string[] => logRing.slice()
