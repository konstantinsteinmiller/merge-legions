/**
 * Trophy leagues (GDD.md §7). PURE. The league decides the arena backdrop and
 * the ghost-service bracket; the HUD badge and the run-end promotion moment
 * read it too.
 */
import type { ArtKey } from '@/game/artCatalogue'

export type LeagueId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master' | 'grandmaster' | 'singularity'

export interface LeagueDef {
  id: LeagueId
  /** Trophies needed to enter. */
  floor: number
  /** Badge colours until the painted badges exist. */
  color: string
  colorDeep: string
}

export const LEAGUES: readonly LeagueDef[] = [
  { id: 'bronze', floor: 0, color: '#d08a4a', colorDeep: '#6a3a14' },
  { id: 'silver', floor: 30, color: '#cfd8e3', colorDeep: '#5a6778' },
  { id: 'gold', floor: 80, color: '#ffd23a', colorDeep: '#8a5a05' },
  { id: 'platinum', floor: 150, color: '#7fe8d8', colorDeep: '#1a6a60' },
  { id: 'diamond', floor: 250, color: '#8fd4ff', colorDeep: '#1f4f8a' },
  { id: 'master', floor: 400, color: '#c77dff', colorDeep: '#4a1a7a' },
  { id: 'grandmaster', floor: 600, color: '#ff5a78', colorDeep: '#7a0a28' },
  { id: 'singularity', floor: 900, color: '#ffb13b', colorDeep: '#1a0c24' }
]

export interface LeagueStanding {
  league: LeagueDef
  index: number
  /** Trophies at which the next league starts, or null at the top. */
  next: number | null
  /** 0..1 progress toward `next` (1 at the top league). */
  progress: number
}

export const leagueFor = (trophies: number): LeagueStanding => {
  const t = Math.max(0, Math.floor(Number(trophies) || 0))
  let index = 0
  for (let i = 0; i < LEAGUES.length; i++) if (t >= LEAGUES[i]!.floor) index = i
  const league = LEAGUES[index]!
  const nextDef = LEAGUES[index + 1]
  const next = nextDef ? nextDef.floor : null
  const progress = next === null ? 1 : (t - league.floor) / (next - league.floor)
  return { league, index, next, progress: Math.max(0, Math.min(1, progress)) }
}

/** Arena backdrop per league: two leagues share each painted ground. Boss rounds
 *  always use `legion-arena-boss`. */
const ARENA_BY_LEAGUE: readonly ArtKey[] = [
  'legion-arena-ember', 'legion-arena-ember',
  'legion-arena-frost', 'legion-arena-frost',
  'legion-arena-stone', 'legion-arena-stone',
  'legion-arena-void', 'legion-arena-void'
]

export const arenaArtKey = (leagueIndex: number, bossRound: boolean): ArtKey =>
  bossRound ? 'legion-arena-boss' : ARENA_BY_LEAGUE[Math.max(0, Math.min(ARENA_BY_LEAGUE.length - 1, leagueIndex))]!

/** Ghost-service matchmaking bracket. */
export const trophyBracket = (trophies: number): number => Math.floor(Math.max(0, trophies) / 25)
