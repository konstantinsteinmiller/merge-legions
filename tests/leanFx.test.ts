// 2026-12-15 — lean graphics by default: blur / drop-shadow / animated glows only under html.fx-rich.
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import leanFx, { LEAN_FX_ROOT_CSS, gate, stripGlow } from '../scripts/postcss-lean-fx.mjs'
import { fxCalm, fxRich, noteBattleFrame, resetQualityWatchdog, setGraphicsMode } from '@/use/useQuality'

// A strong GPU for the boot probe (jsdom has no WebGL, which would read as a weak device)
vi.hoisted(() => {
  const gl = {
    RENDERER: 0x1f01,
    getExtension: (n: string) => n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : n === 'WEBGL_lose_context' ? { loseContext: () => {} } : null,
    getParameter: () => 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)'
  }
  ;(HTMLCanvasElement.prototype as unknown as { getContext: (t: string) => unknown }).getContext = (t: string) => (t.startsWith('webgl') ? gl : null)
})

const run = (css: string): string => postcss([leanFx()]).process(css, { from: undefined }).css

describe('stripGlow', () => {
  it('drops blur() and drop-shadow() and keeps every other filter', () => {
    expect(stripGlow('drop-shadow(0 0 6px gold)')).toBe('none')
    expect(stripGlow('blur(4px)')).toBe('none')
    expect(stripGlow('drop-shadow(0 0 6px var(--c, rgba(1,2,3,.5))) brightness(1.2)')).toBe('brightness(1.2)')
    expect(stripGlow('grayscale(1) drop-shadow(0 2px 0 #000) drop-shadow(0 0 8px red) saturate(.5)')).toBe('grayscale(1) saturate(.5)')
  })
})

describe('the PostCSS transform', () => {
  it('gates a filter with a glow, leaves the selector alone', () => {
    const out = run('.a :deep(.b){filter:drop-shadow(0 0 6px gold) brightness(1.2) !important;color:red}')
    expect(out).toContain('.a :deep(.b){')
    expect(out).toContain(`filter:${gate('brightness(1.2)', 'drop-shadow(0 0 6px gold) brightness(1.2)')} !important`)
    expect(out).toContain('color:red')
  })
  it('gates backdrop blur and leaves plain filters untouched', () => {
    expect(run('.m{backdrop-filter:blur(8px)}')).toContain(`backdrop-filter:${gate('none', 'blur(8px)')}`)
    expect(run('.g{filter:grayscale(1)}')).toBe('.g{filter:grayscale(1)}')
  })
  it('gates a glow carried in a custom property (Tailwind utilities) to nothing', () => {
    expect(run('.d{--tw-drop-shadow:drop-shadow(0 4px 4px #0003)}')).toBe(`.d{--tw-drop-shadow:${gate('', 'drop-shadow(0 4px 4px #0003)')}}`)
  })
  it('freezes an animated shadow at its first keyframe on the lean tier', () => {
    const out = run('@keyframes p{0%,100%{box-shadow:0 0 4px gold}50%{box-shadow:0 0 18px gold}}')
    expect(out).toContain('0%,100%{box-shadow:0 0 4px gold}')
    expect(out).toContain(`50%{box-shadow:${gate('0 0 4px gold', '0 0 18px gold')}}`)
  })
  it('is idempotent', () => {
    const once = run('.a{filter:blur(2px)}@keyframes k{from{text-shadow:0 0 2px red}to{text-shadow:0 0 9px red}}')
    expect(run(once)).toBe(once)
  })
  it('the shipped root switch matches the plugin', () => {
    const css = readFileSync('src/assets/css/lean-fx.css', 'utf8')
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '').trim()).toBe(LEAN_FX_ROOT_CSS)
  })
})

describe('fxRich: earned by 50+ fps battles, lost below', () => {
  beforeEach(() => {
    localStorage.clear()
    resetQualityWatchdog()
    setGraphicsMode('auto')
  })

  it('Full forces it on, Reduced off', () => {
    setGraphicsMode('full')
    expect(fxRich.value).toBe(true)
    setGraphicsMode('reduced')
    expect(fxRich.value).toBe(false)
  })

  it('lean by default; two fast windows promote, one slow window demotes for good', async () => {
    expect(document.documentElement.classList.contains('legion-lowfx')).toBe(false) // the strong GPU stub
    expect(fxRich.value).toBe(false)
    expect(document.documentElement.classList.contains('fx-rich')).toBe(false)
    for (let i = 0; i < 120; i++) noteBattleFrame(1 / 60)
    expect(fxRich.value).toBe(false)
    for (let i = 0; i < 120; i++) noteBattleFrame(1 / 60)
    expect(fxRich.value).toBe(true)
    await nextTick()
    expect(document.documentElement.classList.contains('fx-rich')).toBe(true)
    expect(localStorage.getItem('merge-legions_fx_rich')).toBe('1')
    for (let i = 0; i < 120; i++) noteBattleFrame(1 / 40)
    expect(fxRich.value).toBe(false)
    expect(localStorage.getItem('merge-legions_fx_rich')).toBe('0')
    for (let i = 0; i < 480; i++) noteBattleFrame(1 / 60)
    expect(fxRich.value).toBe(false)
  })

  it('a device at 40–45 fps stays lean', () => {
    for (let i = 0; i < 600; i++) noteBattleFrame(i % 2 ? 1 / 60 : 1 / 40)
    expect(fxRich.value).toBe(false)
  })
})

describe('fxCalm: the decorative loops stop only on truly weak devices', () => {
  beforeEach(() => {
    localStorage.clear()
    resetQualityWatchdog()
    setGraphicsMode('auto')
  })

  it('a 30–45 fps device keeps its UI animations', async () => {
    for (let i = 0; i < 600; i++) noteBattleFrame(i % 2 ? 1 / 30 : 1 / 45)
    expect(fxCalm.value).toBe(false)
    await nextTick()
    expect(document.documentElement.classList.contains('fx-calm')).toBe(false)
  })

  it('a 6–12 fps device (software raster) goes calm; Reduced is calm, Full never', async () => {
    for (let i = 0; i < 300; i++) noteBattleFrame(1 / 9)
    expect(fxCalm.value).toBe(true)
    await nextTick()
    expect(document.documentElement.classList.contains('fx-calm')).toBe(true)
    resetQualityWatchdog()
    setGraphicsMode('reduced')
    expect(fxCalm.value).toBe(true)
    setGraphicsMode('full')
    expect(fxCalm.value).toBe(false)
  })
})
