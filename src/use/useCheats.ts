import { onMounted, onUnmounted, ref, nextTick } from 'vue'
import useEpicConfig from '@/use/useEpicConfig'
import useEpicGame from '@/use/useEpicGame'
import { setState } from '@/use/useEpicState'
import { toggleDebug } from '@/use/useMatch'
import { ultCharge, ultMax, healCharge, reviveCharge, defenderCharge, spellMax, cheatJumpToWave } from '@/use/useBattle'
import { STAGE_KEY } from '@/keys'
import { requestFlyingChestSpawn } from '@/use/useFlyingChestCue'

// The cheat flag + "cmarc" debug unlock live in the leaf `useDebugUnlock.ts`
// (so the app shell can install the listener without loading this module's
// dormant-game imports); re-exported here for existing callers.
import { isCheat, toggleCheat, installDebugUnlock } from '@/use/useDebugUnlock'
export { toggleCheat, installDebugUnlock }

installDebugUnlock()

const useCheats = () => {
  // NOTE: no early return on `isCheat` — the listeners install for the app
  // lifetime and gate live inside `handleKeyDown`, so typing `cmarc` enables the
  // shortcuts immediately (previously they only armed on the next reload).
  const { addCoins } = useEpicConfig()
  const { spawnTestItemBoxes, spawnTestCratePile, resetForStage } = useEpicGame()

  // merge-legions has open-ended stages (tilesToClear scales with stage), so just
  // write the stage into the save blob. `useEpicProgress` watches the blob and
  // refreshes its `stage` ref — but that refresh is a reactive effect that flushes
  // on the next tick, so we `nextTick` before `resetForStage()` (which reads
  // `progress.stage`). That regenerates the field at the new stage IMMEDIATELY
  // (the old behaviour only applied on the next run, so the cheat looked dead).
  const setStage = (stageId: number) => {
    if (stageId < 1) {
      console.warn(`[CHEAT] Invalid stage ${stageId}. Must be >= 1.`)
      return
    }
    setState(STAGE_KEY, stageId)
    void nextTick(() => {
      resetForStage()
      console.warn(`[CHEAT] Stage set to ${stageId} (applied now).`)
    })
  }

  const cheatsMap: Record<string, () => void> = {
    'ctrl+shift+1': () => setStage(1),
    'ctrl+shift+2': () => setStage(2),
    'ctrl+shift+3': () => setStage(3),
    'ctrl+shift+4': () => setStage(4),
    'ctrl+shift+5': () => setStage(5),
    'ctrl+shift+6': () => setStage(6),
    'ctrl+shift+7': () => setStage(7),
    'ctrl+shift+8': () => setStage(8),
    'ctrl+shift+9': () => setStage(9),
    'ctrl+shift+alt+0': () => setStage(10),
    // Jump straight to the slime-tower boss (wave 5) to test its companion spawns.
    'ctrl+shift+alt+1': () => { cheatJumpToWave(5); console.warn('[CHEAT] Jumped to the slime-tower boss (wave 5).') },
    'ctrl+shift+alt+2': () => setStage(12),
    'ctrl+shift+alt+3': () => setStage(13),
    'ctrl+shift+alt+4': () => setStage(14),
    'ctrl+shift+alt+k': () => { addCoins(20_000); console.warn('[CHEAT] +20,000 coins.') },
    // Fully charge every arena spell (Meteor + Heal + Revive Guard).
    'ctrl+shift+alt+r': () => {
      ultCharge.value = ultMax
      healCharge.value = spellMax
      reviveCharge.value = spellMax
      defenderCharge.value = spellMax
      console.warn('[CHEAT] All spells fully charged.')
    },
    // Jump to the stage-10 difficulty test level (the old, dense "stage 1").
    'ctrl+shift+alt+t': () => setStage(10),
    // Spawn a normal item box 1 tile ahead + a GOLDEN box 4 tiles ahead on the
    // ball's path — for testing the Racer dash (golden = 40-tile dash).
    'ctrl+shift+alt+i': () => {
      spawnTestItemBoxes()
      console.warn('[CHEAT] Spawned 1 item box + 1 golden box ahead.')
    },
    // Spawn a 2×2 crate-pile a few tiles ahead — to eyeball the new cluster.
    'ctrl+shift+alt+c': () => {
      spawnTestCratePile()
      console.warn('[CHEAT] Spawned a 2×2 crate-pile ahead.')
    },
    // Launch a flying chest right now instead of waiting out its 110s timer —
    // for testing the chest itself and the 3× coin-income rewarded offer it
    // rolls on every 2nd open. No-op while a chest is already in flight.
    'ctrl+shift+alt+f': () => {
      requestFlyingChestSpawn()
      console.warn('[CHEAT] Flying chest launched.')
    }
  }

  const heldKeys = new Set<string>()
  const MODIFIER_KEYS = new Set(['control', 'shift', 'alt', 'meta'])

  const normalizeKey = (e: KeyboardEvent): string | null => {
    const codeMatch = e.code.match(/^Digit(\d)$/)
    if (codeMatch) return codeMatch[1]!
    const k = e.key.toLowerCase()
    return MODIFIER_KEYS.has(k) ? null : k
  }

  const buildShortcut = (e: KeyboardEvent): string => {
    const parts: string[] = []
    if (e.ctrlKey || e.metaKey) parts.push('ctrl')
    if (e.shiftKey) parts.push('shift')
    if (e.altKey) parts.push('alt')
    const sorted = [...heldKeys].sort()
    parts.push(...sorted)
    return parts.join('+')
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = normalizeKey(e)
    if (key) heldKeys.add(key)
    if (!isCheat.value) return
    const shortcut = buildShortcut(e)
    if (cheatsMap[shortcut]) {
      e.preventDefault()
      cheatsMap[shortcut]!()
    }
  }

  const handleKeyUp = (e: KeyboardEvent) => {
    const key = normalizeKey(e)
    if (key) heldKeys.delete(key)
  }

  const handleBlur = () => {
    heldKeys.clear()
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeyDown, { passive: false })
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('keyup', handleKeyUp)
    window.removeEventListener('blur', handleBlur)
  })

  return { isCheat }
}

export default useCheats
