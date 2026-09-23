// Every Merge Legions string reaches every shipped locale.
//
// The rule (user-level i18n contract): a key added to the English source must
// be propagated to EVERY locale the project ships — never leave a locale
// missing it, and keep interpolation inside i18n. vue-i18n would silently fall
// back to English for a missing key, which is exactly the "content still in the
// default language" ticket portal localisation QA files — so the parity is
// pinned here instead of eyeballed.
//
// Scope: the Merge Legions namespaces plus the codex names (renamed for the new
// family roster). The predecessor game's namespaces are left to their own
// history.
import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '@/utils/enums'
import en from '@/i18n/locales/en'

const modules = import.meta.glob<{ default: Record<string, unknown> }>('@/i18n/locales/*.ts', { eager: true })
const locale = (code: string): Record<string, unknown> => {
  const hit = Object.entries(modules).find(([path]) => path.endsWith(`/${code}.ts`))
  if (!hit) throw new Error(`no locale file for ${code}`)
  return hit[1].default
}

const NAMESPACES = ['legion', 'legionArena', 'legionData', 'legionMeta', 'legionLessons'] as const

const flat = (o: unknown, prefix: string, out: Map<string, string>): Map<string, string> => {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) flat(v, prefix ? `${prefix}.${k}` : k, out)
  } else if (typeof o === 'string') {
    out.set(prefix, o)
  }
  return out
}

const scoped = (messages: Record<string, unknown>): Map<string, string> => {
  const out = new Map<string, string>()
  for (const ns of NAMESPACES) flat(messages[ns], ns, out)
  const names = ((messages.battle as Record<string, unknown> | undefined)?.codex as Record<string, unknown> | undefined)?.names
  flat(names, 'battle.codex.names', out)
  return out
}

/** `{n}`, `{hearts}`, … — the named interpolation slots a string uses. */
const slots = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

const EN = scoped(en as Record<string, unknown>)
const TRANSLATED = LANGUAGES.filter((c) => c !== 'en')

describe('Merge Legions i18n parity', () => {
  it('has a non-trivial English source to compare against', () => {
    expect(EN.size).toBeGreaterThan(250)
  })

  for (const code of TRANSLATED) {
    describe(code, () => {
      const L = scoped(locale(code))

      it('carries every English key (no English fallback on screen)', () => {
        const missing = [...EN.keys()].filter((k) => !L.has(k))
        expect(missing, `${code} is missing ${missing.length} key(s)`).toEqual([])
      })

      it('invents no keys the English source lacks', () => {
        const extra = [...L.keys()].filter((k) => !EN.has(k))
        expect(extra).toEqual([])
      })

      it('keeps every interpolation slot of the English string', () => {
        const broken = [...EN.entries()]
          .filter(([k]) => L.has(k))
          .filter(([k, v]) => slots(v).join() !== slots(L.get(k)!).join())
          .map(([k]) => k)
        expect(broken).toEqual([])
      })

      it('leaves no string blank', () => {
        const blank = [...L.entries()].filter(([, v]) => v.trim() === '').map(([k]) => k)
        expect(blank).toEqual([])
      })
    })
  }
})
