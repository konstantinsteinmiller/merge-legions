<script setup lang="ts">
/**
 * Full-screen, non-interactive canvas overlay that drives the shared particle
 * pool (`usePrismParticles`). One RAF for every effect in the scene. It idles
 * itself (skips the draw clear/loop body) when no particles are alive, and
 * pauses entirely while the game is paused (tab hidden, portal pause, ad or
 * modal on screen), to keep the CPU/GPU cost near zero
 * when the lab is calm.
 */
import { onMounted, onUnmounted, ref } from 'vue'
import { updateParticles, drawParticles, hasLiveParticles, clearParticles, setParticleWake } from '@/use/usePrismParticles'
import { isGamePaused } from '@/use/useGamePause'

const canvasRef = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let lastT = 0
let cssW = 0
let cssH = 0

const resize = (): void => {
  const c = canvasRef.value
  if (!c) return
  // The display's own ratio (up to 3×), never less: a 2× cap left sparks soft on 3× phones.
  // Measured 2026-12-15 (prod build, 390×844 @3, CPU ×2, 6 interleaved pairs): 3× was no
  // slower (median of reps 14.3 vs 12.5 fps, frame p95 150 vs 200 ms, within the noise).
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  cssW = window.innerWidth
  cssH = window.innerHeight
  c.width = Math.round(cssW * dpr)
  c.height = Math.round(cssH * dpr)
  c.style.width = cssW + 'px'
  c.style.height = cssH + 'px'
  ctx = c.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
}

// The loop runs only while particles are alive: with nothing to draw it clears
// the canvas once and STOPS, and the next burst wakes it (`setParticleWake`).
// An always-on loop forced a main-thread frame at every vsync — and with it a
// style pass over every running CSS animation in the scene, composited or not —
// even in an idle shop (PERF-LEDGER "idle-shop").
let drawn = false
const wake = (): void => {
  if (raf) return
  lastT = 0
  raf = requestAnimationFrame(loop)
}

const loop = (t: number): void => {
  raf = 0
  const dt = lastT ? Math.min(t - lastT, 48) : 16
  lastT = t
  // Was `document.hidden` — a Page Visibility read, which the Playgama build
  // (= the YouTube Playables submission) may not make. `isGamePaused` covers
  // strictly more: tab hidden, portal pause, an ad on screen, or an open
  // modal. Particles have no business animating in any of those — the loop
  // keeps polling (as before) until the game resumes.
  if (isGamePaused.value) {
    raf = requestAnimationFrame(loop)
    return
  }
  if (!ctx) return
  if (!hasLiveParticles()) {
    // Nothing to draw — clear once so the last frame doesn't linger, then idle.
    if (drawn) { ctx.clearRect(0, 0, cssW, cssH); drawn = false }
    return
  }
  updateParticles(dt)
  ctx.clearRect(0, 0, cssW, cssH)
  drawParticles(ctx)
  drawn = true
  raf = requestAnimationFrame(loop)
}

onMounted(() => {
  resize()
  window.addEventListener('resize', resize)
  setParticleWake(wake)
  raf = requestAnimationFrame(loop)
})
onUnmounted(() => {
  setParticleWake(null)
  cancelAnimationFrame(raf)
  raf = 0
  window.removeEventListener('resize', resize)
  clearParticles()
})
</script>

<template lang="pug">
  //- data-rec-layer: composited into the Poki recording source (utils/pokiRecording.ts); data-poki-no-playtest: never the recorder's own pick
  canvas.particle-canvas.pointer-events-none.fixed.inset-0(ref="canvasRef" class="z-[60]" data-rec-layer data-poki-no-playtest="true")
</template>

<style scoped lang="sass">
.particle-canvas
  width: 100vw
  height: 100vh
</style>
