// ─── playgamaPlugin no-op stub (non-Playgama builds only) ───────────────────
//
// Replaces `@/utils/playgamaPlugin` on non-Playgama builds via `resolve.alias`
// in `vite.config.ts`. Same mechanism, and the same reason, as
// `pokiPlugin.stub.ts`.
//
// `platforms/leaderboard.ts`, `platforms/playgama/index.ts` and
// `PlaygamaStrategy` import the real module STATICALLY, and several boot files
// `import()` it behind env-literal ternaries, so every other portal build
// emitted a 10 KB `playgamaPlugin-*.js` chunk of Playgama code (release audit,
// 2026-12-13). The Bridge itself was never in those builds (its loader's
// ternary is folded away); this keeps the plugin out too.
//
// Must match the real module's export surface — every name imported anywhere.

import { ref } from 'vue'
import type { SaveStrategy } from '@/utils/save/types'

export const isPlaygamaSdkActive = ref(false)
export const isPlaygamaAdsBlocked = ref(false)
export const playgamaLocale = ref<string | null>(null)
export const playgamaDetectedId = ref<string | null>(null)
export const playgamaLocaleReady: Promise<void> = Promise.resolve()

// The real return type is the Bridge; no caller on these builds ever gets one.
export const getPlaygamaBridge = (): any => null
export const normalizePlaygamaLanguage = (_raw: string): string | null => null
export const __stopPlaygamaLanguageWatch = (): void => {}
export const playgamaPlugin = (): Promise<void> => Promise.resolve()
export const playgamaLoadingStart = (): void => {}
export const playgamaGameLoadingStop = (): void => {}
export const playgamaGameplayStart = (): void => {}
export const playgamaGameplayStop = (): void => {}
export const playgamaSetLoadingProgress = (_percent: number): void => {}
export const showInterstitialPG = async (): Promise<void> => {}
export const showRewardedPG = async (): Promise<boolean> => false
export const createPlaygamaSaveStrategy = async (): Promise<SaveStrategy> => {
  throw new Error('[playgama] save strategy requested on a non-Playgama build')
}
