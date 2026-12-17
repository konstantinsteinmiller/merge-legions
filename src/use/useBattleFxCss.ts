/**
 * The battle FX stylesheet (src/assets/css/battle-fx.sass) is not part of the
 * first load: fetched the moment the loading screen is gone, or at once if a
 * battle asks first. `battleFxCssReady` gates BattleView's `makeFx`, so an
 * effect is skipped — never drawn unstyled — while the sheet is still on its way.
 */
import { whenLoaderGone } from '@/use/useLoaderGone'

export let battleFxCssReady = false
let pending: Promise<void> | null = null

export const loadBattleFxCss = (): Promise<void> => {
  if (!pending) {
    pending = import('@/assets/css/battle-fx.sass')
      .then(() => { battleFxCssReady = true })
      .catch(() => { pending = null })
  }
  return pending
}
void whenLoaderGone.then(loadBattleFxCss)
