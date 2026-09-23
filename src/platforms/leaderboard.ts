/**
 * Best-score leaderboard submission (retention-roadmap #16). Merge Legions
 * ranks BEST TROPHIES (`submitBestScore`, called by `useLegionMeta`); the
 * predecessor's best-wave names survive as aliases for the dormant wave game.
 *
 * Platform-gated, defensive, fire-and-forget:
 *   • Yandex   — ysdk.getLeaderboards().setLeaderboardScore('bestTrophies', …);
 *                afterwards the player's entry is fetched so the wave-clear
 *                banner can show their rank. Silently no-ops for guests or
 *                when the leaderboard isn't configured in the console.
 *   • Playgama — bridge.leaderboard.setScore(...) where the portal protocol
 *                supports it (the bridge exposes per-portal capabilities).
 *   • GamePix  — sdk.updateScore(bestWave) — the toolkit's score metric.
 *                (The plugin's legacy gamesPlayed watcher only writes once at
 *                boot in this game; best-wave submissions supersede it.)
 *   • everything else — silent no-op (CrazyGames' web SDK has no leaderboard;
 *                       Poki's `getLeaderboard()` is `() => Promise.resolve([])`
 *                       in the shipped v2 core and `sendHighscore()` a no-op, so
 *                       there is deliberately no Poki arm here either).
 *
 * Only NEW personal bests are submitted (portals treat scores as max anyway;
 * this just avoids spamming the SDKs on every wave clear).
 */
import { ref } from 'vue'
import { isYandex, isPlaygama, isGamepix } from '@/use/useUser'
import { getYandexSdk } from '@/utils/yandexPlugin'
import { getPlaygamaBridge } from '@/utils/playgamaPlugin'
import { gamePixUpdateScore } from '@/utils/gamepixPlugin'

/** Portal-console board id. Merge Legions ranks best trophies — each portal's
 *  console needs a board with THIS id (Yandex / Playgama). */
const LEADERBOARD_NAME = 'bestTrophies'

/** Player's rank on the best-score board, when a platform reported one
 *  (currently Yandex only). */
export const bestScoreRank = ref<number | null>(null)
/** @deprecated predecessor name — the same ref. */
export const bestWaveRank = bestScoreRank

let lastSubmitted = 0

const submitYandex = async (w: number): Promise<void> => {
  try {
    const sdk = getYandexSdk() as { getLeaderboards?: () => Promise<{
      setLeaderboardScore: (name: string, score: number) => Promise<void>
      getLeaderboardPlayerEntry: (name: string) => Promise<{ rank?: number } | null>
    }> } | null
    if (!sdk?.getLeaderboards) return
    const lb = await sdk.getLeaderboards()
    await lb.setLeaderboardScore(LEADERBOARD_NAME, w)
    const entry = await lb.getLeaderboardPlayerEntry(LEADERBOARD_NAME).catch(() => null)
    const rank = Number(entry?.rank)
    if (Number.isFinite(rank) && rank > 0) bestScoreRank.value = rank
  } catch { /* guest player / board not configured — silent no-op */ }
}

const submitPlaygama = (w: number): void => {
  try {
    const bridge = getPlaygamaBridge()
    // v2 renamed the module `leaderboard` -> `leaderboards` AND changed the
    // call from one options object to positional `(id, score)`. Under v1 this
    // arm therefore did nothing at all: `bridge.leaderboard` was undefined, the
    // optional-chain bailed, and the silent-no-op catch hid it. The Bridge's
    // own types are what surfaced it during the migration.
    if (!bridge?.leaderboards?.setScore) return
    // Unsupported portals reject harmlessly — most of the 28 have no
    // leaderboard at all, and a guest player on one that does is also a
    // rejection. Neither is worth a console line on the player's screen.
    void Promise.resolve(bridge.leaderboards.setScore(LEADERBOARD_NAME, w))
      .catch(() => undefined)
  } catch { /* portal without leaderboard support — silent no-op */ }
}

/** Submit the (possibly new) personal best — a no-op unless it beats the last
 *  submission this session. */
export const submitBestScore = (score: number): void => {
  const w = Math.floor(Number(score))
  if (!Number.isFinite(w) || w <= lastSubmitted) return
  lastSubmitted = w
  if (isYandex) void submitYandex(w)
  else if (isPlaygama) submitPlaygama(w)
  else if (isGamepix) gamePixUpdateScore(w)
}

/** @deprecated predecessor name (best wave) — the same submission. */
export const submitBestWave = submitBestScore
