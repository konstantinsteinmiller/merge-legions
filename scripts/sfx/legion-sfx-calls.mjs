/**
 * ─── Every sound name Merge Legions can trigger, read from the source ───────
 *
 * The QA script (`sfx-qa.mjs`, for the mix hierarchy) and the shipped-file test
 * (`tests/legionSfxShipped.test.ts`) both need "which names does the game call,
 * from where, at what gain". Reading them off the source — rather than keeping a
 * hand list — means a new `playSound('x', …)` is covered the moment it lands.
 *
 * What counts as a call:
 *   playSound(<names>, <gain>, <pitch>?)
 *   sfx.once(<names>, <gain>, <pitch>?)
 *   sfx.throttled(<group>, <names>, <gain>, <pitch>?, <gap>?)
 *   spawnCoinExplosion({ …, sound: <names> })        (its default lives in useCoinExplosion)
 * `<names>` is a string literal or a ternary of string literals; a ternary gain
 * counts at its larger arm. The arena's own procedural names (`clash-${n}`,
 * `hit-${kind}-${n}`, …) are listed by `arenaSfxNames()` in arenaSfx.ts and read
 * from its `ARENA_SFX` table here.
 *
 *     node scripts/sfx/legion-sfx-calls.mjs          # print the call table
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(HERE, '../..')

/** The Legion-reachable sources (LegionScene mounts every component in legion/**;
 *  MetaButtons opens the three shared organisms; FModal frames every modal). */
export const legionSourceFiles = () => {
  const walk = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : /\.(vue|ts)$/.test(n) ? [p] : []
  })
  return [
    ...walk(join(ROOT, 'src/components/legion')),
    join(ROOT, 'src/views/LegionScene.vue'),
    join(ROOT, 'src/use/useLegionDrag.ts'),
    join(ROOT, 'src/use/useCoinExplosion.ts'),
    join(ROOT, 'src/components/molecules/FModal.vue'),
    join(ROOT, 'src/components/organisms/AchievementsModal.vue'),
    join(ROOT, 'src/components/organisms/BattlePass.vue'),
    join(ROOT, 'src/components/organisms/DailyRewards.vue')
  ]
}

/** Split a call's argument text at top-level commas. */
const splitArgs = (s) => {
  const out = []
  let depth = 0
  let q = null
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) {
      cur += c
      if (c === '\\') { cur += s[++i] ?? ''; continue }
      if (c === q) q = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue }
    if ('([{'.includes(c)) depth++
    if (')]}'.includes(c)) depth--
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** The text between the `(` at `open` and its matching `)`. */
const argText = (src, open) => {
  let depth = 0
  let q = null
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue }
    if (c === "'" || c === '"' || c === '`') { q = c; continue }
    if (c === '(') depth++
    if (c === ')' && --depth === 0) return src.slice(open + 1, i)
  }
  return ''
}

/** String literals that are VALUES — not the right side of a comparison. */
const literals = (expr) => [...(expr ?? '').replace(/[!=]==?\s*'[^']*'/g, '').matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1])
/** `cond ? a : b` → [a, b] (top level only); anything else → [expr]. */
const arms = (expr) => {
  const s = expr ?? ''
  let depth = 0
  let q = null
  let qi = -1
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue }
    if (c === "'" || c === '"' || c === '`') { q = c; continue }
    if ('([{'.includes(c)) depth++
    if (')]}'.includes(c)) depth--
    if (depth !== 0) continue
    if (c === '?' && qi < 0 && s[i + 1] !== '.' && s[i + 1] !== '?') qi = i
    else if (c === ':' && qi >= 0) return [s.slice(qi + 1, i).trim(), s.slice(i + 1).trim()]
  }
  return [s]
}
const numbers = (expr) => [...(expr ?? '').matchAll(/(?<![\w.])(\d*\.\d+|\d+)(?![\w.])/g)].map((m) => Number(m[1]))
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length

/** Every call in `file` → { file, line, fn, names[], gain, pitch }. */
export const callsIn = (file) => {
  const src = readFileSync(file, 'utf-8')
  const rel = relative(ROOT, file).replace(/\\/g, '/')
  const out = []
  const re = /\b(playSound|sfx\.once|sfx\.throttled|spawnCoinExplosion)\s*\(/g
  for (const m of src.matchAll(re)) {
    if (/(function|const)\s+$/.test(src.slice(Math.max(0, m.index - 12), m.index))) continue // a definition
    const open = m.index + m[0].length - 1
    const args = splitArgs(argText(src, open))
    const fn = m[1]
    let nameArg, gainArg, pitchArg
    if (fn === 'sfx.throttled') [, nameArg, gainArg, pitchArg] = args
    else if (fn === 'spawnCoinExplosion') {
      // `sound` / `volume` options, else useCoinExplosion's defaults.
      const s = /sound:\s*([^,}]+)/.exec(args[0] ?? '')
      const v = /volume:\s*([\d.]+)/.exec(args[0] ?? '')
      nameArg = s ? s[1] : "'happy'"
      gainArg = v ? v[1] : '0.035'
    } else [nameArg, gainArg, pitchArg] = args
    const nameArms = arms(nameArg)
    const gainArms = arms(gainArg)
    // `a ? 'x' : 'y', a ? 0.06 : 0.035` — the arms pair up.
    const paired = nameArms.length === 2 && gainArms.length === 2
    nameArms.forEach((arm, i) => {
      const names = literals(arm)
      if (!names.length) return // a pass-through (`playSound(name, …)`)
      const gains = numbers(paired ? gainArms[i] : gainArg)
      out.push({ file: rel, line: lineOf(src, m.index), fn, names, gain: gains.length ? Math.max(...gains) : null, pitch: pitchArg ?? '1' })
    })
  }
  return out
}

/** The arena's procedural names + gains, from the `ARENA_SFX` table in arenaSfx.ts. */
export const arenaCalls = () => {
  const file = join(ROOT, 'src/components/legion/arena/arenaSfx.ts')
  const src = readFileSync(file, 'utf-8')
  const table = /export const ARENA_SFX = \{([\s\S]*?)\n\}/.exec(src)
  if (!table) return []
  const out = []
  for (const m of table[1].matchAll(/(\w+):\s*\{\s*prefix:\s*'([a-z-]+)',\s*variants:\s*(\d+),\s*gain:\s*([\d.]+)(?:,\s*kinds:\s*\[([^\]]*)\])?/g)) {
    const [, key, prefix, variants, gain, kinds] = m
    const ks = kinds ? literals(kinds) : [null]
    const names = []
    for (const k of ks) for (let i = 1; i <= Number(variants); i++) names.push(k ? `${prefix}-${k}-${i}` : `${prefix}-${i}`)
    out.push({ file: 'src/components/legion/arena/arenaSfx.ts', line: lineOf(src, table.index), fn: `arena.${key}`, names, gain: Number(gain), pitch: '~1' })
  }
  return out
}

/** All Legion calls. */
export const legionCalls = () => [...legionSourceFiles().flatMap(callsIn), ...arenaCalls()]

/** name → { gain (max over call sites), sites[] }. */
export const legionNames = () => {
  const map = new Map()
  for (const c of legionCalls()) {
    for (const n of c.names) {
      const cur = map.get(n) ?? { name: n, gain: 0, sites: [] }
      cur.gain = Math.max(cur.gain, c.gain ?? 0)
      cur.sites.push(`${c.file}:${c.line}`)
      map.set(n, cur)
    }
  }
  return map
}

// ─── CLI ────────────────────────────────────────────────────────────────────
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const names = [...legionNames().values()].sort((a, b) => a.name.localeCompare(b.name))
  for (const n of names) console.log(`${n.name.padEnd(20)} ${String(n.gain).padEnd(6)} ${n.sites.join('  ')}`)
  console.log(`${names.length} names`)
}
