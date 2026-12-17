/**
 * The loading screen is GONE: the static bar filled to 100 % and faded
 * (FLogoProgress → `markLoaderGone`). Everything the first screen does not need
 * waits for this edge instead of sharing the link with the first screen's code
 * and art (owner 2026-12-16): music and SFX, the late UI bundle (popups, result
 * screens — `useLateUi`). Its own tiny module so the splash and its tests do not
 * pull the asset loader in.
 */
import { ref } from 'vue'

export const loaderGone = ref(false)
let resolveGone: (() => void) | null = null
export const whenLoaderGone = new Promise<void>((done) => { resolveGone = done })

export const markLoaderGone = (): void => {
  if (loaderGone.value) return
  loaderGone.value = true
  resolveGone?.()
  resolveGone = null
}
