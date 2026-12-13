// ─── First-touch ad grace ───────────────────────────────────────────────────
//
// No ad of any kind — rewarded included — in the first AD_GRACE_MS after the
// player's first trusted touch (smash-success ads plan, playbook Phase 6:
// Poki, CrazyGames and Playgama read an early ad as a broken first
// impression). The interstitials already wait 150 s of active play
// (`useBreakInterstitial`); this covers the rewarded offers that can surface
// earlier: the arena's 2× speed switch (revealed from the 2nd battle) and the
// shop's free reroll. While it runs, those offers look exactly as they do when
// no ad can fill.
//
// Builds without real rewarded ads (no provider, or rewards sold for coins)
// have nothing to hold back: the grace is over from the start there.

import { ref } from 'vue'
import { adProviderName } from '@/use/useAds'
import { buffsCostCoins } from '@/use/useUser'

export const AD_GRACE_MS = 120_000

const hasRewardedAds: boolean = !buffsCostCoins && adProviderName !== 'noop' && adProviderName !== ''

export const adGraceOver = ref<boolean>(!hasRewardedAds)

if (hasRewardedAds && typeof window !== 'undefined') {
  const arm = (e: Event): void => {
    if (!e.isTrusted) return
    window.removeEventListener('pointerdown', arm, true)
    window.removeEventListener('keydown', arm, true)
    window.setTimeout(() => { adGraceOver.value = true }, AD_GRACE_MS)
  }
  window.addEventListener('pointerdown', arm, true)
  window.addEventListener('keydown', arm, true)
}

/** Test seam: end (or restore) the grace. */
export const __setAdGraceOver = (v: boolean): void => { adGraceOver.value = v }
