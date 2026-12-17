/**
 * ─── The loading bar ────────────────────────────────────────────────────────
 *
 * Owner 2026-12-16: "a lot of players drop out during the loading screen as the
 * 13 % is not moving for quite some time". The bar no longer shows the asset
 * count (it stood still while one big chunk downloaded). It runs on a CLOCK:
 * it fills smoothly from 0 to 95 % over a heuristic load time, then holds there
 * until the game says it is ready. The last 5 % are filled only then (`finish`).
 *
 * The heuristic's inputs ship IN the initial HTML: the build writes the
 * first-load transfer size and the JS size onto `#static-splash`
 * (`data-load-bytes`, `data-load-js`, vite.config.ts `loader-bar-estimate`).
 * Classic script, loaded right after the splash markup: the bar is moving from
 * the first frame, with no pop-in. The CSP blocks inline scripts, so it is a file.
 *
 *   estimate = transfer time (bytes ÷ the link's downlink, 70 % efficiency)
 *            + round trips (8 × rtt)
 *            + parse / boot time (JS size, scaled by the device's cores and memory,
 *              ×3 on a touch-first device: phones boot ~2–4× slower than a desktop;
 *              1.3 s per MB calibrated on a desktop boot of 1.9 s)
 *            + a fixed 900 ms (the SDK, the first layout)
 * clamped to 1.8–30 s, counted from navigation. The bar starts at 0 % when it
 * first paints and spreads what is left of the estimate (≥ 1.2 s) over 0–95 %:
 * on a slow link the HTML itself lands seconds in, and the bar must not jump. A returning player's last real load time weighs in
 * (70 %: their cache and their link are the best predictor).
 *
 * The game's hand-off (FLogoProgress.vue) is `window.__mlLoader`:
 *   finish(cb)   fill to 100 %, then cb() and fade the splash out (timer-driven:
 *                it also completes on a page that gets no animation frames)
 *   setHint(s)   the localised "taking long?" line, shown after 8 s held at 95 %
 */
;(function () {
  var root = document.getElementById('static-splash')
  if (!root) return
  var fill = root.querySelector('.ml-bar__fill')
  var label = root.querySelector('.ml-bar__pct')
  var bar = root.querySelector('.ml-bar')
  var hintEl = root.querySelector('.ml-hint')

  var num = function (v, d) { var n = Number(v); return isFinite(n) && n > 0 ? n : d }
  var bytes = num(root.getAttribute('data-load-bytes'), 1600000)
  var jsBytes = num(root.getAttribute('data-load-js'), 1500000)
  var conn = navigator.connection || {}
  var typeMbps = { 'slow-2g': 0.05, '2g': 0.25, '3g': 1.2, '4g': 6 }[conn.effectiveType]
  var mbps = num(conn.downlink, typeMbps || 5)
  var rtt = num(conn.rtt, 120)
  var cores = num(navigator.hardwareConcurrency, 4)
  var mem = num(navigator.deviceMemory, 4)
  var touch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches)
  var cpu = Math.min(4.5, Math.max(0.6, Math.sqrt(8 / cores) * (mem < 4 ? 1.3 : 1) * (touch ? 3 : 1)))
  var est = (bytes * 8) / (mbps * 1e6) * 1000 / 0.7 + rtt * 8 + (jsBytes / 1e6) * 1300 * cpu + 900
  var KEY = 'ml-load-ms'
  var last = 0
  try { last = num(window.localStorage && localStorage.getItem(KEY), 0) } catch (e) { /* blocked storage */ }
  if (last) est = 0.7 * last * 1.1 + 0.3 * est
  est = Math.min(30000, Math.max(1800, est))
  root.setAttribute('data-load-est', String(Math.round(est)))

  var now = function () { return window.performance && performance.now ? performance.now() : Date.now() }
  var shown = -1
  var finishing = null // { from, at }
  var FINISH_MS = 320 // recomputed in finish(): longer when far from 100 %
  var HINT_MS = 8000
  var heldSince = 0
  var hintText = ''
  var gone = false

  // Quadratic ease-out on the way to 95 %: quick at first (the first second
  // reads as "it is moving"), gentler towards the hold. The FILL runs as a CSS
  // transform animation — the compositor keeps it gliding while the game's code
  // parses on the main thread (measured: ~1 s long tasks during boot, a
  // script-painted bar froze through them). cubic-bezier(1/3, 2/3, 2/3, 1) IS
  // y = 2x − x², so the number (script-side) reads the same curve.
  var t0 = now() // the bar's first paint: 0 % here
  var span = Math.max(1200, est - t0)
  var clockPct = function (t) {
    var x = Math.min(1, Math.max(0, (t - t0) / span))
    return 95 * (1 - (1 - x) * (1 - x))
  }
  fill.style.animation = 'ml-fill ' + Math.round(span) + 'ms cubic-bezier(0.3333, 0.6667, 0.6667, 1) forwards'
  var current = function () {
    var t = now()
    if (!finishing) return clockPct(t)
    var k = Math.min(1, (t - finishing.at) / FINISH_MS)
    return finishing.from + (100 - finishing.from) * (1 - (1 - k) * (1 - k))
  }
  var paint = function (p) {
    var whole = Math.floor(p)
    if (whole !== shown) {
      shown = whole
      label.textContent = whole + '%'
      bar.setAttribute('aria-valuenow', String(whole))
    }
    if (!finishing && p >= 94.99) {
      if (!heldSince) heldSince = now()
      else if (hintText && now() - heldSince > HINT_MS) hintEl.classList.add('is-on')
    }
  }
  var frame = function () {
    if (gone) return
    paint(current())
    window.requestAnimationFrame(frame)
  }
  paint(current())
  if (window.requestAnimationFrame) window.requestAnimationFrame(frame)

  window.__mlLoader = {
    estimateMs: est,
    setHint: function (s) { hintText = String(s || ''); hintEl.textContent = hintText },
    finish: function (cb) {
      if (finishing) return
      var from = current()
      FINISH_MS = Math.min(600, 250 + 3.5 * (100 - from))
      finishing = { from: from, at: now() }
      // Hand the fill from the keyframes to a transition: from here to full.
      fill.style.animation = 'none'
      fill.style.transform = 'translateX(' + (from - 100).toFixed(2) + '%)'
      void fill.offsetWidth
      fill.style.transition = 'transform ' + Math.round(FINISH_MS) + 'ms cubic-bezier(0.3333, 0.6667, 0.6667, 1)'
      fill.style.transform = 'translateX(0)'
      hintEl.classList.remove('is-on')
      var loadMs = Math.round(now())
      try { localStorage.setItem(KEY, String(last ? Math.round(0.5 * last + 0.5 * loadMs) : loadMs)) } catch (e) { /* blocked */ }
      // Timers, not frames, own the hand-off and the teardown.
      window.setTimeout(function () {
        paint(100)
        try { if (cb) cb() } finally {
          root.classList.add('hidden')
          window.setTimeout(function () { gone = true; if (root.parentNode) root.parentNode.removeChild(root) }, 480)
        }
      }, FINISH_MS)
    }
  }
})()
