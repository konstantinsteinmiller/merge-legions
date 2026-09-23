/**
 * A pausable clock for transient effects. `setTimeout` keeps running while an
 * ad covers the game, so a flash scheduled to vanish in 600 ms would vanish
 * mid-freeze and a delayed meteor burst would land on a paused world. Every
 * delayed arena action goes through here instead: the battle view advances
 * the clock from its rAF only while the game is running (and at the slow-mo
 * rate during the killing blow), so effects freeze and resume with the fight.
 */
export class FxClock {
  /** Effect-time milliseconds elapsed while running. */
  now = 0
  private queue: { at: number; fn: () => void }[] = []

  /** Run `fn` after `ms` of effect time. */
  after(ms: number, fn: () => void): void {
    const at = this.now + Math.max(0, ms)
    // Keep the queue sorted by due time (small queue: linear insert).
    let i = this.queue.length
    while (i > 0 && this.queue[i - 1]!.at > at) i--
    this.queue.splice(i, 0, { at, fn })
  }

  /** Advance effect time and run everything that came due, in order. */
  advance(ms: number): void {
    if (ms > 0) this.now += ms
    while (this.queue.length && this.queue[0]!.at <= this.now) {
      const job = this.queue.shift()!
      try {
        job.fn()
      } catch (err) {
        console.error('[legion-arena] fx job failed', err)
      }
    }
  }

  get pending(): number {
    return this.queue.length
  }

  /** Run every pending job now (teardown: remove leftover DOM). */
  flush(): void {
    const jobs = this.queue
    this.queue = []
    for (const j of jobs) {
      try { j.fn() } catch { /* teardown */ }
    }
  }

  clear(): void {
    this.queue = []
  }
}
