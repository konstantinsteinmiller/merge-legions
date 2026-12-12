/**
 * The bridge from the analytics tracker (`src/game/legion/analytics.ts`) to Poki's `measure()`.
 *
 * A leaf file the obfuscator skips (vite.config.ts): the `import('@/utils/pokiPlugin')` below must reach Rollup as a plain
 * string literal. Events wait in a queue until the SDK has initialised; from then on each goes out synchronously.
 */
type Measure = (category: string, what: string, action: string) => void

let measure: Measure | null = null
const queue: [string, string, string][] = []
let started = false

const start = (): void => {
  if (started) return
  started = true
  void import('@/utils/pokiPlugin')
    .then(async ({ pokiPlugin, pokiMeasure }) => {
      await pokiPlugin()
      measure = pokiMeasure
      for (const e of queue.splice(0)) pokiMeasure(...e)
    })
    // measurement is decoration: a warning, never an error against the game
    .catch((e) => console.warn('[analytics] poki measure unavailable', e))
}

export const emitPokiAnalytics = (category: string, what: string, action: string): void => {
  if (import.meta.env.VITE_APP_POKI !== 'true') return
  start()
  if (measure) measure(category, what, action)
  else if (queue.length < 200) queue.push([category, what, action])
}
