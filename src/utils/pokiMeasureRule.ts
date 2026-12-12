/**
 * The Poki SDK's own checks on `PokiSDK.measure(category, what, action)` (read from poki-sdk.js, 3 Dec 2026, via Volt Ball).
 * A call that fails one is DROPPED and logged with console.error, which P4D counts as a game error. Pure, so tests can
 * hold every label to it.
 */
export const measureProblem = (category: string, what: string, action: string): string | null => {
  if (category === '' || what === '') return 'category and what are required'
  if ([category, what, action].some((v) => /[^A-Za-z0-9_: .+|-]/.test(v))) return 'only A-Z a-z 0-9 space - _ : . + | are allowed'
  if ([category, what, action].join(' ').split(/\d+|\{n\}/i).length - 1 > 2) return 'at most 2 runs of digits across the three values'
  return null
}
