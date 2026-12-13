// ─── yandexPlugin no-op stub (non-Yandex builds only) ───────────────────────
//
// Replaces `@/utils/yandexPlugin` on non-Yandex builds via `resolve.alias` in
// `vite.config.ts`. Same mechanism, and the same reason, as `pokiPlugin.stub.ts`.
//
// `platforms/leaderboard.ts`, `platforms/yandex/index.ts` and `YandexStrategy`
// import the real module STATICALLY, so without this alias its whole body —
// the `YaGames` calls, its console strings and the `an.yandex.ru` URL — sat in
// the entry chunk of the Poki, CrazyGames and GameMonetize builds (release
// audit, 2026-12-13). Poki's gate counts every external host named in the
// bundle, and another portal's SDK code has no business in a portal build.
//
// Must match the real module's export surface — every name imported anywhere.
// No Yandex URL literal anywhere in this file.

import { ref } from 'vue'

export interface YandexPlayer {
  setData(data: object, flush?: boolean): Promise<void>
  getData(keys?: string[]): Promise<Record<string, unknown>>
  getUniqueID(): string
  getName(): string | undefined
  isAuthorized(): boolean
}

export interface YandexSdk {
  adv: unknown
  features?: unknown
  environment?: unknown
  getPlayer(options?: { signed?: boolean }): Promise<YandexPlayer>
  on(event: string, cb: () => void): void
  off(event: string, cb: () => void): void
}

export const isYandexSdkActive = ref(false)
export const isYandexAdsBlocked = ref(false)
export const yandexLocale = ref<string | null>(null)

export const yandexPlugin = (): Promise<void> => Promise.resolve()
export const getYandexPlayer = (): YandexPlayer | null => null
export const getYandexSdk = (): YandexSdk | null => null
export const yandexLoadingReady = (): void => {}
export const yandexGameplayStart = (): void => {}
export const yandexGameplayStop = (): void => {}
export const showRewardedAdYA = (): Promise<boolean> => Promise.resolve(false)
export const showMidgameAdYA = (_onImpression?: () => void): Promise<void> => Promise.resolve()
