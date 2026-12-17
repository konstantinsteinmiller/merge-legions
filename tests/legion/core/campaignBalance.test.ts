/**
 * Campaign balance report (roadmap #19): careers of the plausible AND the expert policy player through the
 * difficulty director — how close the fights are, how often the director stepped in, how runs end.
 */
import { describe, it } from 'vitest'
import { playRun } from './policy'
import { defaultProfile } from '@/game/legion/profile'

const pct = (n: number, d: number): string => `${Math.round((100 * n) / Math.max(1, d))}%`.padStart(4)

const report = (expert: boolean, careers: number, runs: number, bonusGold = 0): string => {
  type Row = { fights: number; blowout: number; close: number; losses: number; crushLoss: number; fate: number; trim: number; soften: number; crowns: number; wins: number; heartsLeft: number; heat: number; hp: number[] }
  const rows: Row[] = Array.from({ length: runs }, () => ({ fights: 0, blowout: 0, close: 0, losses: 0, crushLoss: 0, fate: 0, trim: 0, soften: 0, crowns: 0, wins: 0, heartsLeft: 0, heat: 0, hp: [] }))
  const tagOut = new Map<string, number>()
  for (let c = 0; c < careers; c++) {
    let profile = defaultProfile()
    for (let r = 0; r < runs; r++) {
      const row = rows[r]!
      row.heat += profile.heat ?? 0
      const log = playRun({ seed: 0xba1 + c * 104729 + r * 7, profile, expert, bonusGold })
      profile = log.profile
      row.crowns += log.run.end!.crowned ? 1 : 0
      row.wins += log.run.wins
      if (log.run.end!.crowned) row.heartsLeft += log.run.lives
      for (const f of log.rounds) {
        if (f.boss || (r === 0 && f.round <= 4)) continue
        row.fights++
        if (f.director === 'fate') row.fate++
        if (f.director === 'trim') row.trim++
        if (f.director) tagOut.set(`${f.director}→${f.outcome}`, (tagOut.get(`${f.director}→${f.outcome}`) ?? 0) + 1)
        if (f.director === 'soften') row.soften++
        if (f.outcome === 'win') {
          row.hp.push(f.winnerHp)
          if (f.winnerHp >= 0.75) row.blowout++
          if (f.winnerHp <= 0.25) row.close++
        } else {
          row.losses++
          if (f.winnerHp >= 0.75) row.crushLoss++
        }
      }
    }
  }
  const med = (a: number[]) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]!.toFixed(2) : '-' }
  return ['', `${bonusGold ? `DOMINANT (expert +${bonusGold} gold a shop)` : expert ? 'EXPERT' : 'PLAUSIBLE'} player — ${careers} careers × ${runs} runs (non-boss fights; run 1 from round 5)`,
    'run | heat | fights | win≥75% | win≤25% | med win hp | losses | crushed | fate | trim | soften | crowns | wins | hearts left (crowned)',
    ...rows.map((r, i) => `${String(i + 1).padStart(3)} | ${(r.heat / careers).toFixed(1).padStart(4)} | ${String(r.fights).padStart(6)} | ${pct(r.blowout, r.fights).padStart(7)} | ${pct(r.close, r.fights).padStart(7)} | ${med(r.hp).padStart(10)} | ${pct(r.losses, r.fights).padStart(6)} | ${pct(r.crushLoss, r.losses).padStart(7)} | ${pct(r.fate, r.fights)} | ${pct(r.trim, r.fights)} | ${pct(r.soften, r.fights).padStart(6)} | ${pct(r.crowns, careers).padStart(6)} | ${(r.wins / careers).toFixed(1).padStart(4)} | ${(r.heartsLeft / Math.max(1, r.crowns)).toFixed(1)}`),
    `director outcomes: ${[...tagOut.entries()].sort().map(([k, v]) => `${k} ${v}`).join(' · ')}`].join('\n')
}

describe('campaign balance report', () => {
  it('prints the plausible and the expert player', () => {
    const careers = Number(process.env.CAREERS ?? 24)
    console.log(report(false, careers, 6))
    console.log(report(true, careers, 6))
    console.log(report(true, careers, 6, 6))
  }, 1_800_000)
})
