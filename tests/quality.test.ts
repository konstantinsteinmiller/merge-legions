// #perf-1 — the weak-device tier: what counts as weak, and the watchdog.
import { beforeEach, describe, expect, it } from 'vitest'
import { isWeakDevice, lowFx, lowRes, noteBattleFrame, resetQualityWatchdog, setGraphicsMode, type DeviceProbe } from '@/use/useQuality'

const strong: DeviceProbe = { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)', webgl: 2, memory: 8, cores: 8, ua: 'Mozilla/5.0 (Windows NT 10.0)' }

describe('isWeakDevice', () => {
  it('a modern GPU with memory and cores is not weak', () => {
    expect(isWeakDevice(strong)).toBe(false)
  })
  it('software rasterisers and known weak GPUs are weak', () => {
    for (const renderer of [
      'Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Mali-400 MP', 'Mali-G52', 'Adreno (TM) 306',
      'PowerVR SGX 544MP', 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)',
      // #perf-2: the Poki playtest tablet (Mali-T860, 8 cores, DPR 1.3125) ran 4–7 fps on the full tier
      'Mali-T860', 'Mali-T880 MP4', 'Mali-T720', 'Mali-G71 MP2', 'Mali-G72 MP3'
    ]) expect(isWeakDevice({ ...strong, renderer }), renderer).toBe(true)
  })
  it('a mid-range phone GPU is not flagged by name', () => {
    expect(isWeakDevice({ ...strong, renderer: 'Adreno (TM) 650', memory: 6 })).toBe(false)
    expect(isWeakDevice({ ...strong, renderer: 'Mali-G78 MC24', memory: 8 })).toBe(false)
  })
  it('no WebGL, ≤ 2 GB or ≤ 2 cores is weak; a small Chromebook is weak', () => {
    expect(isWeakDevice({ ...strong, webgl: 0 })).toBe(true)
    expect(isWeakDevice({ ...strong, memory: 2 })).toBe(true)
    expect(isWeakDevice({ ...strong, cores: 2 })).toBe(true)
    expect(isWeakDevice({ ...strong, ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', memory: 4 })).toBe(true)
  })
})

describe('the battle watchdog and the Options switch', () => {
  beforeEach(() => {
    localStorage.clear()
    resetQualityWatchdog()
    setGraphicsMode('auto')
  })

  it('Reduced / Full override Auto', () => {
    setGraphicsMode('reduced')
    expect(lowFx.value).toBe(true)
    setGraphicsMode('full')
    expect(lowFx.value).toBe(false)
  })

  it('a median battle frame under 25 fps turns Auto reduced, and it is remembered', () => {
    setGraphicsMode('auto')
    const before = lowFx.value // the jsdom boot probe (no WebGL) may already say weak
    for (let i = 0; i < 119; i++) noteBattleFrame(1 / 18)
    if (!before) expect(lowFx.value).toBe(false)
    noteBattleFrame(1 / 18)
    expect(lowFx.value).toBe(true)
    // already weak at boot, the slow verdict is the second step instead
    expect(localStorage.getItem(before ? 'merge-legions_graphics_lowres' : 'merge-legions_graphics_weak')).toBe('1')
  })

  it('#perf-2: still under 25 fps on the reduced tier draws the battle canvas at 1×; a new pick starts over', () => {
    setGraphicsMode('reduced')
    expect(lowRes.value).toBe(false)
    for (let i = 0; i < 120; i++) noteBattleFrame(1 / 30) // 30 fps: fast enough
    expect(lowRes.value).toBe(false)
    for (let i = 0; i < 120; i++) noteBattleFrame(1 / 18)
    expect(lowRes.value).toBe(true)
    expect(localStorage.getItem('merge-legions_graphics_lowres')).toBe('1')
    setGraphicsMode('reduced') // picking a mode again forgets it
    expect(lowRes.value).toBe(false)
    expect(localStorage.getItem('merge-legions_graphics_lowres')).toBe('0')
  })

  it('#perf-2: the full tier never gets the low-resolution step', () => {
    setGraphicsMode('full')
    for (let i = 0; i < 480; i++) noteBattleFrame(1 / 12)
    expect(lowRes.value).toBe(false)
    expect(localStorage.getItem('merge-legions_graphics_lowres')).toBeNull()
  })

  it('fast frames and stalls never trip it', () => {
    for (let i = 0; i < 240; i++) noteBattleFrame(1 / 60)
    for (let i = 0; i < 240; i++) noteBattleFrame(0.5) // hidden tab / ad stalls are ignored
    expect(localStorage.getItem('merge-legions_graphics_weak')).toBeNull()
  })

  it('Full ignores the watchdog entirely', () => {
    setGraphicsMode('full')
    for (let i = 0; i < 240; i++) noteBattleFrame(1 / 15)
    expect(lowFx.value).toBe(false)
    expect(localStorage.getItem('merge-legions_graphics_weak')).toBeNull()
  })
})
