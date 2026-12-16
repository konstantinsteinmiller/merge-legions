/**
 * The "cmarc" debug unlock and the persisted cheat flag — a LEAF module.
 *
 * Split out of `useCheats.ts` for Merge Legions: `App.vue` installs this
 * listener at boot, and `useCheats` imports the predecessor game's wave engine
 * (`useBattle`) and roller (`useEpicGame`) at module scope — so importing the
 * unlock from there loaded and RAN that whole dormant game (module-level state,
 * watchers) in every Merge Legions session. `useCheats` re-exports everything
 * here, so the dormant scene keeps working unchanged.
 */
import { toggleBot } from '@/game/bot/state'
import { ref } from 'vue'
import { toggleDebug } from '@/use/useMatch'
import { fireDebugInterstitial, fireDebugRewarded } from '@/use/useAdDebugChord'

// `cheat` stays a top-level localStorage flag — it's an explicit dev toggle
// that gates the whole keyboard-shortcut module, so we don't want it living
// inside the gameplay save blob (where a cloud restore could re-enable
// cheats on a clean device).
const storedCheat = localStorage.getItem('cheat') || 'false'
export const isCheat = ref<boolean>(JSON.parse(storedCheat))

const setCheat = (on: boolean): void => {
  isCheat.value = on
  try { localStorage.setItem('cheat', JSON.stringify(on)) } catch { /* storage blocked */ }
  console.warn(`[CHEAT] cheats ${on ? 'ENABLED' : 'disabled'}.`)
}
/** Flip the cheat-shortcut module on/off (persisted). Bound to the `cmarc`
 *  sequence below so a tester can enable the +coins / stage-jump keys live,
 *  no reload needed (the keydown handler gates on `isCheat` at press time). */
export const toggleCheat = (): void => setCheat(!isCheat.value)

// ─── Always-on key-sequence cheat: type "cmarc" to flip debug mode. ──────
//
// Sits OUTSIDE the `useCheats` factory so it works even when the regular
// cheat module is gated off — flipping `isDebug` is itself the entry point
// to dev tooling (editor button, perf meter, etc.).
//
// Exported + idempotent so a boot-time caller (App.vue setup) can guarantee
// it installs at app start. The old module-level `installDebugUnlock()` call
// only ran when this file's side-effects were retained — but App.vue's bare
// `import useCheats` is tree-shaken in production (the default export is never
// called there), and the only other importer is the LAZY game scene, so on a
// built bundle the sequence listener wasn't attached until the player was
// already in-game (and never at all if they typed it on the menu). Calling
// the exported initialiser from executed setup code can't be tree-shaken.
let debugUnlockInstalled = false
export const installDebugUnlock = (): void => {
  if (typeof window === 'undefined' || debugUnlockInstalled) return
  debugUnlockInstalled = true
  const MAXLEN = 5
  let buf = ''
  const isTypingTarget = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    return el.isContentEditable
  }
  window.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) { buf = ''; return }
    const k = e.key.toLowerCase()
    // Non-character keys (Shift, Tab, arrow keys) don't reset the buffer
    // outright — they just don't extend it — so the cheat survives a stray
    // modifier press. Anything else of length 1 gets appended.
    if (k.length !== 1) return
    buf = (buf + k).slice(-MAXLEN)
    if (buf === 'cmunc') {
      buf = ''
      void fireDebugInterstitial()
    } else if (buf === 'cminc') {
      buf = ''
      void fireDebugRewarded()
    } else if (buf === 'cmbot') {
      // The trained bot (/trained-bot): a hidden autopilot, lazy-loaded.
      buf = ''
      toggleBot()
    } else if (buf === 'cmarc') {
      buf = ''
      toggleDebug()
      toggleCheat()
    }
  })
}
// Best-effort module-level install for dev (vite serve keeps side-effects);
// App.vue also calls installDebugUnlock() in setup so production builds — where
// this bare side-effect can be tree-shaken — still attach the listener at boot.
