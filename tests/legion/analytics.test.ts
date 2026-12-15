import { describe, expect, it } from 'vitest'
import { LegionAnalytics } from '@/game/legion/analytics'
import { measureProblem } from '@/utils/pokiMeasureRule'

const make = () => {
  const log: string[][] = []
  const a = new LegionAnalytics((...e) => log.push(e))
  return { a, log, sent: () => log.map((e) => e.join('/')) }
}

describe('legion analytics', () => {
  it('pairs every level start with exactly one end, and every label passes the SDK', () => {
    const { a, log, sent } = make()
    a.sessionStart(true, true)
    a.at(1, 'shop'); a.play(3); a.input(); a.fight(1, 0.8); a.play(20); a.battleEnd(1, true, 0.42); a.at(1, 'recap')
    a.at(12, 'shop'); a.play(600); a.blocked('gold'); a.lesson('merge', 'shown'); a.fight(12, 1); a.battleEnd(12, false, 0)
    a.death('boss'); a.revive('chance'); a.runEnd(false)
    a.at(13, 'shop'); a.leave(); a.quit(); a.quit()
    for (const [c, w, x] of log) expect(measureProblem(c!, w!, x!), `${c}/${w}/${x}`).toBeNull()
    for (const r of ['R01', 'R12', 'R13']) {
      expect(sent().filter((s) => s === `level/${r}/start`)).toHaveLength(1)
      expect(sent().filter((s) => s === `level/${r}/complete` || s === `level/${r}/fail`)).toHaveLength(1)
    }
    expect(sent()).toEqual(expect.arrayContaining([
      'first_input/R01/i2', 'gold/R01/c80', 'hp/R01/p40', 'level/R01/complete', 'first_input/R12/never',
      'played/m10/R12', 'idle/R12/shop', 'stuck/R12/shop', 'quit/R13/shop', 'summary/maxlevel/R13'
    ]))
    expect(sent().filter((s) => s.startsWith('quit/'))).toHaveLength(1)
  })

  it('does not count watching a battle as idle', () => {
    const { a, sent } = make()
    a.at(2, 'shop'); a.fight(2, 0); a.play(40)
    expect(sent().some((s) => s.startsWith('idle/'))).toBe(false)
  })

  it('the round-3 A/B and the buy method: once per round, labels pass the SDK', () => {
    const { a, log, sent } = make()
    a.abReach('r3', 3, 'win'); a.abReach('r3', 3, 'win'); a.abReach('r3', 4, 'win')
    a.buy(2, 'button'); a.buy(2, 'drag'); a.buy(3, 'drag')
    a.intro('start', 'story'); a.intro('skip', 'key'); a.intro('end', 'skipped')
    for (const [c, w, x] of log) expect(measureProblem(c!, w!, x!), `${c}/${w}/${x}`).toBeNull()
    expect(sent()).toEqual([
      'ab_r3/R03/win', 'ab_r3/R04/win', 'buy/R02/button', 'buy/R03/drag',
      'intro/start/story', 'intro/skip/key', 'intro/end/skipped'
    ])
  })
})
