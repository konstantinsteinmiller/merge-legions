import { createApp, watch } from 'vue'
import router from '@/router'
import '@/assets/css/tailwind.css'
import '@/assets/css/index.sass'
import '@/assets/css/lean-fx.css'
import '@/assets/css/lite-fx.css'
import { createI18n } from 'vue-i18n'
import {
  loadLocaleMessages,
  resolveInitialLocale,
  setI18nLocale,
  isSupportedLocale,
  applyLocaleDirection,
  notePortalLanguageChange,
  clearExplicitLanguageChoice,
  hasExplicitLanguageChoice
} from '@/i18n'
import { LANGUAGES } from '@/utils/enums'
import { initAds } from '@/use/useAds'
import { installGamePauseAudio } from '@/use/useGamePauseAudio'
import { onGameSuspended, USES_PAGE_VISIBILITY } from '@/use/useGamePause'
import useUser, { isCrazyWeb, isWaveDash, isItch, isGlitch, isGameDistribution, isPlaygama, isGamepix, isGameMonetize, isYandex, isPoki } from '@/use/useUser'
import { isDebug } from '@/use/useMatch.ts'
import { hasState, reloadEpicState } from '@/use/useEpicState'
import { SaveManager } from '@/utils/save/SaveManager'
import { resolveSaveStrategy } from '@/platforms/resolveSaveStrategy'
import { installSaveStatus } from '@/use/useSaveStatus'
import { bootstrapVConsoleFromUrl } from '@/use/useVConsole'

// Build-config self-check moved inline below — the previous top-level
// `looksLikeCrazyGamesPortal` helper baked `crazygames.com` /
// `1001juegos.com` hostname strings into every build's bundle. Yandex's
// moderator flags non-Yandex hostnames as "Service storage URL detected",
// so the check is now an IIFE behind an `import.meta.env.VITE_APP_YANDEX`
// gate (see bootstrap()), letting Rollup DCE the CG strings on Yandex
// builds while keeping the diagnostic alive on every other build.

const bootstrap = async () => {
  // Wire the universal pause gate → audio mute before anything can show an
  // ad. One subscriber, every build: rewarded / interstitial ads, tab-hide,
  // platform SDK pause, and app modals all suspend music + SFX through this
  // and log the transition. Idempotent (useAds also calls it at import).
  installGamePauseAudio()

  // vConsole is mounted on demand via either:
  //   • the StageBadge chord (N taps in 60s) — see `useVConsole.ts`
  //   • a URL query/hash flag (`?vconsole=1` or `#vconsole`)
  //
  // The actual vConsole LIBRARY (~250KB gzipped) is dynamically
  // imported HERE in main.ts — main.ts is in the obfuscator's exclude
  // list, so the bare-specifier dynamic import survives. Rollup
  // splits vConsole into its own lazy chunk that's only fetched when
  // a trigger fires. The `useVConsole.ts` state machine doesn't
  // import the library directly; we install the mounter via
  // `setVConsoleMounter` so vConsole stays out of the main chunk
  // and off the hot path.
  //
  // Why this matters: merge-legions's main bundle ballooned by ~250KB
  // gzipped when vConsole was statically imported. CrazyGames flagged
  // the regression. Putting the dynamic-import here fixes it without
  // breaking the trigger paths.
  //
  // Build-time gate: vConsole is only useful for on-device debugging on
  // native (Tauri) builds — `VITE_APP_NATIVE=true`. On CrazyGames /
  // GameDistribution / Glitch / Itch builds it adds a ~300KB chunk to
  // dist/ that nobody downloads (and CG QA flagged as build dead weight
  // on 2026-04-30). The `import.meta.env`-gated ternary makes the
  // dynamic import unreachable on web builds — Rollup eliminates the
  // import call AND the vconsole chunk entirely.
  //
  // If we ever need vConsole on a web build (e.g. for CG mobile-app QA),
  // set `VITE_APP_INCLUDE_VCONSOLE=true` in the relevant `.env.<mode>`
  // and the `|| ===` arm below pulls it back in.
  if (
    import.meta.env.VITE_APP_NATIVE === 'true'
    || import.meta.env.VITE_APP_INCLUDE_VCONSOLE === 'true'
  ) {
    // vConsole removed from this project (was a merge-legions native-build
    // dependency). To restore on-device debugging, reintroduce the
    // `vconsole` package and wire it back to `setVConsoleMounter`.
    bootstrapVConsoleFromUrl()
  }

  // Build-config self-check. Wrapped in an env-literal gate so the CG
  // hostname strings (`crazygames.com`, `1001juegos.com`) DCE on Yandex
  // builds — Yandex's moderator rejects any non-Yandex hostname as
  // "Service storage URL detected". On every other build the IIFE runs
  // normally and the diagnostic fires if a CG portal hosts a non-CG build.
  if (import.meta.env.VITE_APP_YANDEX !== 'true') {
    const looksLikeCrazyGamesPortal = (): boolean => {
      try {
        const ref = document.referrer
        if (!ref) return false
        const host = new URL(ref).hostname
        return host === 'crazygames.com'
          || host.endsWith('.crazygames.com')
          || host === '1001juegos.com'
          || host.endsWith('.1001juegos.com')
      } catch {
        return false
      }
    }
    if (looksLikeCrazyGamesPortal() && !isCrazyWeb) {
      console.error(
        '[save] BUILD MISCONFIGURED: page is hosted under a CrazyGames portal ' +
        '(referrer=' + document.referrer + ') but VITE_APP_CRAZY_WEB is not "true". ' +
        'CrazyGamesStrategy will NOT run and saves will only land in localStorage. ' +
        'Rebuild with `pnpm build:crazy-web` and ensure .env.crazy-web(.local) sets the flag.'
      )
    }
  }

  // Platform SDK init — must happen before App loads. Each branch runs
  // its platform's adapter via DYNAMIC import so non-matching builds
  // never download the SDK glue. Captured `cgLocale` is read inside the
  // CG arm so the locale-seeding code further down doesn't have to
  // re-import useCrazyGames.
  let cgLocale: string | null = null
  let yaLocale: string | null = null
  let pgLocale: string | null = null
  let pkLocale: string | null = null
  let gpLocale: string | null = null
  if (isCrazyWeb) {
    const cg = await import('@/use/useCrazyGames')
    await cg.initCrazyGames()
    // Explicit `loadingStart` immediately after SDK init. The SDK
    // technically auto-enters the "loading" state on init, but CG QA's
    // tooling does NOT register the load window unless we fire the
    // event ourselves. Without this, the download-size measurement on
    // QA's dashboard ends up empty. The matching `loadingStop` fires
    // from `FLogoProgress.vue` once the splash screen resolves.
    cg.startLoading()
    cgLocale = cg.crazyLocale.value
  } else if (isWaveDash) {
    try {
      const sdk = await (window as any).WavedashJS
      if (sdk) await sdk.init({ debug: isDebug.value })
    } catch (e) {
      console.warn('[Wavedash] SDK init failed:', e)
    }
  } else if (isGamepix) {
    // **Awaited** init — must finish BEFORE `saveManager.init()` runs
    // hydrate. The v3 SDK's `window.GamePix.localStorage.getItem`
    // returns null outside an initialized Player context, so a hydrate
    // that races SDK init reads as empty and the player boots with
    // default state — losing their cloud save on every reload. By the
    // time the SDK fires its first `setItem` (during gameplay), the
    // cloud row holds defaults, not the real progress, and the loss
    // gets committed permanently. CrazyGames takes the same approach
    // (awaits `initCrazyGames()` here for the same reason).
    //
    // The `gamePixGameLoadingStart()` follow-up is intentionally
    // NOT awaited — it opens the toolkit's loading bracket but is
    // otherwise side-effect free, so it can race the rest of boot.
    const { gamepixPlugin, gamePixGameLoadingStart, gamePixLocale } = await import('@/utils/gamepixPlugin')
    await gamepixPlugin()
    gamePixGameLoadingStart()
    // The portal's language (`GamePix.lang()`), captured during init. It was
    // read and then never used, so with the browser fallback off on portal
    // builds every GamePix player got English (release audit, 2026-12-13).
    gpLocale = gamePixLocale.value
  } else if (isYandex) {
    // **Awaited** init — must finish BEFORE `saveManager.init()` runs hydrate.
    // YandexStrategy's `hydrate()` reads `player.getData()` for the
    // authoritative cloud snapshot; without the await, hydrate races SDK init
    // and reads as empty, fresh-defaults overwrite the real cloud save on the
    // next flush, and the cross-device requirement (mandated by Yandex's
    // submission rules) breaks. Same reasoning as GamePix / CrazyGames.
    //
    // Locale is captured from `ysdk.environment.i18n.lang` and routed into
    // `portalLocale` further down so first-time players land on the locale
    // their Yandex Games UI is using (matches the CG / Playgama pattern).
    const { yandexPlugin, yandexLocale } = await import('@/utils/yandexPlugin')
    await yandexPlugin()
    yaLocale = yandexLocale.value
  } else if (isPlaygama) {
    // **Awaited** init — must finish BEFORE `saveManager.init()` runs hydrate.
    // `PlaygamaStrategy.hydrate()` performs an authoritative read of the
    // portal's cloud row via `bridge.storage.get`, and the bridge's `storage`
    // getter THROWS (`Before using the SDK you must initialize it`) until
    // `initialize()` has resolved. Previously this ran as a non-awaited
    // `void import(...)` AFTER `saveManager.init()`, so hydrate could never
    // see the cloud — the player booted at defaults and the next flush
    // published those defaults over their real save. Same reasoning as
    // GamePix / Yandex / CrazyGames above.
    //
    // Locale is captured from `bridge.platform.language` and routed into
    // `portalLocale` below so a first-time player lands on the language their
    // Playgama UI is using. Reading it here (post-init) is the fix for the
    // "content did not display in <language>" ticket: the previous non-awaited
    // init meant the locale was still `null` when i18n booted.
    const { playgamaPlugin, playgamaLoadingStart, playgamaLocale } =
      await import('@/utils/playgamaPlugin')
    await playgamaPlugin()
    playgamaLoadingStart()
    pgLocale = playgamaLocale.value
  } else if (isPoki) {
    // **PARALLEL** init — deliberately NOT awaited, unlike GamePix / Yandex /
    // Playgama above. Those three await because their save strategy has to read
    // the portal's cloud row inside `hydrate()`. Poki has NO cloud-save API at
    // all (its wrapper mirrors localStorage + IndexedDB itself), so nothing in
    // `PokiStrategy.hydrate()` waits on the SDK — and `getLanguage()` is fully
    // implemented in the 5.5 KB loader shim, so the locale reads back
    // synchronously long before the ~325 KB core lands.
    //
    // Not awaiting is the point, not an optimisation: Poki measures
    // conversion-to-play on the first `gameplayStart()`, so every millisecond
    // of boot latency in front of first paint is revenue.
    const { pokiPlugin, readPokiLanguage, pokiCaptureError } =
      await import('@/utils/pokiPlugin')
    pkLocale = readPokiLanguage()
    void pokiPlugin()

    // P4D's 24-hour Error Scanner. Registered here so the window-level handlers
    // cover the whole boot path; the Vue-level one is attached at createApp
    // (Vue swallows render / lifecycle errors before they reach window.onerror,
    // so both registrations are needed).
    window.addEventListener('error', (e) => pokiCaptureError(e.error ?? e.message))
    window.addEventListener('unhandledrejection', (e) => pokiCaptureError(e.reason))
  }

  // Pick the save strategy by build flag. `SaveManager.init()` hydrates
  // localStorage from the chosen backend and then patches
  // `localStorage.setItem` / `removeItem` to mirror writes back. Must
  // resolve before `@/App.vue` is imported because many composables read
  // `localStorage` at module-evaluation time.
  //
  // The branching now lives in `@/platforms/resolveSaveStrategy` so it's
  // unit-testable in isolation. Adding a platform = add an arm there,
  // not edit this file.
  const strategy = await resolveSaveStrategy({
    isCrazyWeb, isWaveDash, isItch, isGlitch, isGameDistribution, isPlaygama, isGamepix, isGameMonetize, isYandex, isPoki
  })

  // CrazyGames cloud-only mode: gameplay state and our save bookkeeping
  // (`__save_*`) live in memory only; `sdk.data` is the sole persistence
  // backend. CG QA explicitly requires that no `spinner_*` / `ca_*` /
  // `__save_*` keys appear in raw localStorage — only dev toggles
  // (`fps`, `debug`, `cheat`, `campaign-test`, `full_unlocked`) are
  // exempt. Inline env-literal so Vite tree-shakes the dead branch on
  // non-CG builds and the persistToRaw=false path is gone entirely.
  const persistToRaw = import.meta.env.VITE_APP_CRAZY_WEB !== 'true'
  const saveManager = new SaveManager(strategy, window.localStorage, {
    blob: { persistToRaw }
  })
    // Expose immediately, BEFORE the awaited `init()`. CG QA reported that
    // `window.__saveManager` was undefined when probed in the live console;
    // setting it here makes the handle available the moment construction
    // finishes, even if init() hits an unexpected throw before the patches
    // are installed. Lets QA confirm `strategyName === 'crazyGames'` no
    // matter the hydrate timing.
  ;(window as any).__saveManager = saveManager

  // Defense-in-depth `spinner_*` / `ca_*` / `__save_*` safety remove on
  // CG builds. BlobStorage's `scrubRawForCloudOnly()` already wiped these
  // at construction (it seeded into `state` first, so progress is
  // preserved); this second pass catches anything BlobStorage missed.
  // MUST run BEFORE `saveManager.init()` because init patches
  // `localStorage.setItem` / `removeItem` to forward to the strategy —
  // calling the patched removeItem on a `spinner_*` key would issue a
  // cloud delete via `sdk.data.removeItem`, wiping the player's save.
  // Pre-init, `localStorage.removeItem` is still native and these
  // removes are local-only.
  if (import.meta.env.VITE_APP_CRAZY_WEB === 'true') {
    try {
      const stragglers: string[] = []
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i)
        if (k && (k.startsWith('spinner_') || k.startsWith('ca_') || k.startsWith('__save_'))) {
          stragglers.push(k)
        }
      }
      for (const k of stragglers) window.localStorage.removeItem(k)
    } catch { /* harmless */
    }
  }

  // Install the reactive bridge BEFORE init() so the boot-time sanity
  // guard's hydrate-state transitions are observable from useSaveStatus
  // even though no Vue components have mounted yet — the strategy may
  // emit notices via background retries during init.
  installSaveStatus(saveManager)

  // ─── Dev-only persistence probe (Chrome-DevTools-MCP reload proof) ──────
  //
  // The three things a hydration verification has to read — the strategy's
  // hydrate state machine, the `saveDataVersion` counter that proves a LATE
  // cloud answer propagated into already-initialised module refs, and the
  // in-memory blob — all live in module scope and aren't reachable from an
  // `evaluate_script` call. Expose them behind the existing debug gate, the
  // same lifecycle as the other QA scaffolding (`window.__saveManager`).
  //
  // `isDebug` is runtime (the `cmarc` chord or `localStorage.debug='true'`),
  // so this stays inert for players.
  if (isDebug.value) {
    const { hydrateState, saveDataVersion } = await import('@/use/useSaveStatus')
    ;(window as any).__save = {
      get hydrateState() { return hydrateState.value },
      get saveDataVersion() { return saveDataVersion.value },
      get strategyName() { return saveManager.strategyName },
      /** In-memory game state, read through the SaveManager proxy. */
      snapshot: () => {
        try { return JSON.parse(window.localStorage.getItem('merge-legions_state') ?? 'null') }
        catch { return null }
      },
      /** The durable cloud row, read straight from the bridge. Async. */
      cloudRaw: async (key = 'merge-legions_state') => {
        const storage = (window as any).bridge?.storage
        if (!storage?.get) return null
        // `tryParseJson=false` — the bridge parses by default (see
        // PlaygamaStrategy's header) and we want the stored string.
        return storage.get(key, 'platform_internal', false)
      }
    }
  }

  await saveManager.init()

  // Refresh the in-memory `mawState` blob from the hydrated localStorage so
  // synchronous reads further down this file (notably `resolveInitialLocale`'s
  // `getState('spinner_user_language')` probe) see the cloud-stored values
  // immediately, NOT the stale pre-hydrate blob. Without this, a returning
  // player whose saved language is 'es' would still get a brief flash of the
  // Yandex / CG portal locale on first paint before the post-hydrate language
  // watcher (further down) reloads and switches. The watcher also calls
  // `reloadMawState()` defensively, so this is the early-flush companion, not
  // a replacement.
  reloadEpicState()

  // ─── Background / close flush — critical for mobile webviews ───────────
  //
  // On the CrazyGames mobile app (and any other wrapper webview), force-close
  // kills the JS process before the strategy's 500ms debounce or the IDB
  // backup's 1000ms debounce can fire. Without this hook, the player's
  // last few minutes of progress sit in the dirty queue and die with the
  // process — the cloud / IDB never saw them.
  //
  // Two events because each catches a different lifecycle path:
  //   • `visibilitychange` — fires on background/foreground on every modern
  //     mobile WebView. Most reliable signal we get.
  //   • `pagehide` — fires on tab close, navigation away, and on iOS Safari
  //     when the page is being unloaded for memory pressure.
  //
  // Both call SaveManager.flush(), which awaits the strategy's flush AND
  // the backup layer's flush. The OS doesn't wait for our promise, so this
  // is best-effort — the strategy's setItem may not finish before the
  // process is suspended. But it dramatically widens the window where
  // writes complete vs. relying on the natural debounce.
  // The Playgama build is the exception, and it is not optional: that archive
  // is also the YouTube Playables submission, and Playables forbids the Page
  // Visibility API outright ("MUST only use Playables SDK `onPause` and
  // `onResume`"). `onGameSuspended` is the build-agnostic edge — DOM
  // visibility where we are allowed to read it, the Bridge's own pause event
  // where we are not — so the flush is wired once and stays correct on both.
  // See `USES_PAGE_VISIBILITY` in `useGamePause.ts`.
  onGameSuspended(() => {
    void saveManager.flush().catch((e) => {
      console.warn('[save] suspend flush failed', e)
    })
  })
  // `pagehide` adds the paths visibility misses — tab close, navigation away,
  // and iOS Safari unloading the page under memory pressure. It counts as a
  // "similar web API" for Playables, so it is gated with the rest.
  if (USES_PAGE_VISIBILITY) {
    window.addEventListener('pagehide', () => {
      void saveManager.flush().catch((e) => {
        console.warn('[save] pagehide flush failed', e)
      })
    })
  }

  // NOTE: gates below use `import.meta.env.VITE_APP_*` literals (not the
  // `isGlitch` / `isGameDistribution` constants imported from useUser).
  // Rollup's cross-module constant propagation isn't always reliable, so
  // imported constants don't always tree-shake the dynamic-import branch.
  // Inline literals always do — Vite substitutes them with `'true'` /
  // `'false'` strings at build time, the dead branch is eliminated, and
  // the `await import('@/...')` call (and its target chunk) disappears
  // entirely from non-matching builds.
  if (import.meta.env.VITE_APP_GLITCH === 'true') {
    const { glitchPlugin } = await import('@/utils/glitchPlugin')
    glitchPlugin()
  }

  // GameDistribution: kick off SDK script injection in parallel with the
  // rest of the boot. We don't await — the AdProvider's `init()` (called
  // post-mount via `initAds()`) will await the same promise, so by the
  // time the player can see "watch ad" buttons the SDK is ready. Saves
  // ~1-2 seconds of perceived loading vs awaiting here on the critical
  // path.
  if (import.meta.env.VITE_APP_GAME_DISTRIBUTION === 'true') {
    void import('@/utils/gameDistributionPlugin').then(({ gameDistributionPlugin }) => {
      gameDistributionPlugin()
    })
  }

  // Playgama init already ran (awaited) earlier — see the `else if
  // (isPlaygama)` branch above. It CANNOT use the parallel-init pattern GD
  // uses: `PlaygamaStrategy.hydrate()` needs `bridge.storage` live before
  // `saveManager.init()`, and the bridge's storage getter throws pre-init.
  // The plugin caches its init promise, so the AdProvider's later
  // `playgamaPlugin()` call joins the resolved promise instead of
  // re-initialising.

  // GameMonetize: same parallel-init pattern as GD / Playgama. The plugin sets
  // `window.SDK_OPTIONS`, lazily injects the SDK script
  // (api.gamemonetize.com/sdk.js), and resolves on SDK_READY. The AdProvider's
  // init() (post-mount via initAds) joins the same cached promise. There's no
  // certification-mandatory loading/ready signal — it's purely an ad SDK.
  if (import.meta.env.VITE_APP_GAME_MONETIZE === 'true') {
    void import('@/utils/gameMonetizePlugin').then(({ gameMonetizePlugin }) => {
      gameMonetizePlugin()
    })
  }

  // GamePix init already ran (awaited) earlier — see the `else if
  // (isGamepix)` branch above. This block intentionally has no GamePix
  // arm: the SDK must be ready before hydrate, so the parallel-init
  // pattern used by Playgama / GD doesn't fit here.

  // CG QA: NO locally-saved data on CG builds — we no longer mirror the
  // CrazyGames-reported locale into sessionStorage. The portal locale is
  // passed straight into resolveInitialLocale below so it influences the
  // first-paint i18n bundle without touching any storage surface.
  // `cgLocale` / `yaLocale` / `pgLocale` were captured up in their init arms;
  // null on other builds. Yandex returns ISO-639-1 (`en`, `ru`, `tr`, etc.);
  // Playgama's `platform.language` is normalised to two letters in the plugin.
  // Anything we don't ship maps to the resolver's fallback chain.
  const portalLocaleHint = cgLocale ?? yaLocale ?? pgLocale ?? pkLocale ?? gpLocale
  const portalLocale = portalLocaleHint && LANGUAGES.includes(portalLocaleHint) ? portalLocaleHint : null

  // Resolve and LOAD just the initial locale bundle before creating the
  // i18n instance. The English fallback is loaded in parallel so missing
  // keys are never undefined while the active locale's chunk is still
  // in flight. If the initial locale IS English we only fetch once.
  //
  // The App.vue chunk and the locale bundles are independent and both only
  // depend on the already-completed hydrate (App eval reads localStorage;
  // resolveInitialLocale reads the hydrated language) — so kick BOTH network
  // fetches off together and await them as one, overlapping the two chunk
  // round-trips instead of serializing App→locales on the boot critical path.
  // Did the PLATFORM language change since our last load? If so it outranks a
  // stored in-game choice — that choice is now stale. This is the flow
  // Playgama QA runs: pick English in-game, then flip the platform language in
  // the guided testing tools. "Player choice always wins" fails it, which is
  // why QA reported "the platform signal to change the locale did not have any
  // effect". MUST run BEFORE `resolveInitialLocale`, which would otherwise
  // short-circuit on the stored English and never look at the portal.
  if (portalLocale && notePortalLanguageChange(portalLocale)) {
    console.info('[i18n] portal language switched to', portalLocale, '— dropping stored choice')
    clearExplicitLanguageChoice()
  }

  // `allowNavigatorFallback` is OFF for every portal build. Playgama QA:
  // "the game started in another language, but the default language must be
  // English." Two independent browser-language leaks caused it — this
  // resolver's own `navigator.language` step, and the bridge's documented
  // behaviour that `platform.language` "falls back to the browser language"
  // when the portal doesn't provide one. On a portal the chain is now
  // explicit-player-choice → portal-reported → English, never the browser.
  // Standalone web builds keep the browser guess, where no portal contract
  // applies and it is the best available default.
  const isPortalBuild = isCrazyWeb || isGameDistribution || isPlaygama
    || isGamepix || isGameMonetize || isYandex || isWaveDash || isPoki
  const initial = resolveInitialLocale(portalLocale, {
    allowNavigatorFallback: !isPortalBuild
  })
  // Direction + font stack + script class BEFORE first paint, so an Arabic
  // boot never flashes LTR in a Latin-only face.
  applyLocaleDirection(initial)
  const needsFallback = initial !== 'en'
  const appPromise = import('@/App.vue')
  const localesPromise = Promise.all([
    loadLocaleMessages(initial).catch(() => ({})),
    needsFallback ? loadLocaleMessages('en').catch(() => ({})) : Promise.resolve(null)
  ])
  const [{ default: App }, [initialMsgs, fallbackMsgs]] = await Promise.all([
    appPromise,
    localesPromise
  ])

  const i18n: any = createI18n({
    locale: initial,
    fallbackLocale: 'en',
    messages: needsFallback
      ? { [initial]: initialMsgs, en: fallbackMsgs ?? {} }
      : { en: initialMsgs },
    missingWarn: false,
    fallbackWarn: false
  })

  // Apply the player's saved language once hydrate finishes.
  //
  // **The portal locale is NEVER persisted.** It used to be written into
  // `spinner_user_language` via `setSettingValue('language', portalSeed)`
  // for first-time players. That is the exact anti-pattern Playgama filed
  // twice against chaos-arena: platform state is not player state. Portals
  // re-report their language on every load, so persisting it buys nothing —
  // but it makes "the portal said so" indistinguishable from "the player
  // chose this", and one load that guessed wrong (e.g. the bridge falling
  // back to the reviewer's browser language) then rides the CLOUD SAVE into
  // every later session and survives a QA re-test on the same account.
  //
  // Now: the portal locale only ever feeds `resolveInitialLocale` as a
  // display default for this load. The stored key stays empty until the
  // player picks a language in the Options modal, and an empty stored key
  // means English on a portal build.
  {
    const { userLanguage: storedLang } = useUser()

    /**
     * Apply a portal-reported locale, honouring the change-wins rule.
     *
     * Called from three places: the post-hydrate settle below, the reactive
     * watcher for a LATE bridge answer, and — via that same watcher — the
     * plugin's 2s poll when the portal flips language mid-session without
     * reloading the frame. All three funnel here so the precedence logic
     * exists exactly once.
     */
    const applyPortalLocale = (code: string): void => {
      if (!isSupportedLocale(code)) return
      if (notePortalLanguageChange(code)) {
        // The platform language SWITCHED. It outranks the stored choice,
        // which is now stale. `notePortalLanguageChange` is idempotent, so
        // re-running it for a value already recorded at boot reports no
        // change and falls through to the branch below.
        console.info('[i18n] portal language switched to', code, '— dropping stored choice')
        clearExplicitLanguageChoice()
      } else if (hasExplicitLanguageChoice()) {
        // Ordinary load: an explicit in-game choice always wins.
        return
      }
      void setI18nLocale(i18n, code)
    }

    // Late-arrival + mid-session path. `playgamaLocale` is a ref the plugin
    // republishes on every poll tick, so a portal language flip lands here
    // with no extra plumbing. Without this the poll would detect the change
    // and nobody would act on it — the "signal had no effect" bug.
    if (import.meta.env.VITE_APP_PLAYGAMA === 'true') {
      void import('@/utils/playgamaPlugin').then(({ playgamaLocale }) => {
        watch(playgamaLocale, (code) => {
          if (code) applyPortalLocale(code)
        })
      })
    }

    const { isDbInitialized: dbReady } = await import('@/use/useMatch')
    let stopLangSync: (() => void) | null = null
    stopLangSync = watch(
      dbReady,
      (ready) => {
        if (!ready) return
        stopLangSync?.()
        // Defensive reload — `main.ts` already calls `reloadMawState()`
        // right after `saveManager.init()` so first-paint reads see the
        // hydrated blob. This second call covers the case where hydrate
        // resolves a cloud value AFTER the early reload (Glitch's HTTP
        // strategy resolves out-of-band in some flows, etc.). Idempotent.
        reloadEpicState()
        // Post-hydrate authority: the player's EXPLICIT stored choice, if the
        // cloud brought one back. `hasState` distinguishes "never chose" from
        // "chose English" — `userLanguage` defaults to 'en', so the ref alone
        // cannot tell those apart, and treating the default as a choice would
        // pin a returning Arabic player to English.
        // Cloud hydrate has landed, so a stored choice from ANY device is
        // visible now. Re-run the change check first: hydrate may have just
        // restored a stored choice that the portal has since moved away from.
        if (portalLocale && notePortalLanguageChange(portalLocale)) {
          console.info('[i18n] portal language switched to', portalLocale, '— dropping stored choice')
          clearExplicitLanguageChoice()
        }
        if (hasExplicitLanguageChoice() && isSupportedLocale(storedLang.value)) {
          void setI18nLocale(i18n, storedLang.value)
          return
        }
        // No explicit choice: follow the portal (display-only, unpersisted),
        // else English on a portal build.
        if (portalLocale) applyPortalLocale(portalLocale)
        else void setI18nLocale(i18n, isPortalBuild ? 'en' : initial)
      },
      { immediate: true }
    )
  }

  // Expose the instance globally so composables / skills that want to
  // trigger a runtime locale switch (e.g. OptionsModal) can resolve the
  // active i18n without prop-drilling.
  ;(window as any).__i18n = i18n

  // #hot-1: start the game scene's chunk now instead of when the router first
  // resolves (≈ 0.8 s later on a slow link) — it is the biggest download
  // between boot and the first playable frame. The router's own import joins it.
  void import('@/views/LegionScene.vue').catch(() => undefined)

  const app = createApp(App)

  // Vue-level error handler → P4D's Error Scanner. Vue catches render and
  // lifecycle errors before they ever reach `window.onerror`, so the two
  // window listeners registered in the Poki init arm above are not enough on
  // their own. Env-literal gate so Rollup drops the import on every other build.
  if (import.meta.env.VITE_APP_POKI === 'true') {
    const { pokiCaptureError } = await import('@/utils/pokiPlugin')
    app.config.errorHandler = (err) => pokiCaptureError(err)
  }

  app.use(router)
  app.use(i18n)

  app.mount('#app')

  // Kick off the ad provider's init after mount. For CrazyGames the
  // SDK is already up (initCrazyGames ran above) so this is a no-op;
  // for LevelPlay the native bridge needs the Android Activity / iOS
  // ViewController to be alive, which is true once the webview has
  // rendered. Never awaited — ads are not on the critical path, and
  // placements stay hidden via `isAdsReady` until the provider signals
  // ready.
  void initAds().catch((e) => console.warn('[ads] init failed', e))

  // Ghost service (async PvP, `useGhosts`): registers the ghost opponent
  // provider and the line posting. After mount, off the boot path — nothing
  // needs it before the first round-6 FIGHT. Env-literal gate like the platform
  // plugins above: the zero-request builds (Poki, Yandex, Playgama / YouTube
  // Playables) empty VITE_GHOST_URL in their env file, the condition folds to
  // false and Rollup drops the branch. `installGhostService` re-checks all of
  // it, so an env file that forgot to empty the URL still makes no request.
  if (
    import.meta.env.VITE_GHOST_URL &&
    import.meta.env.VITE_APP_POKI !== 'true' &&
    import.meta.env.VITE_APP_YANDEX !== 'true' &&
    import.meta.env.VITE_APP_PLAYGAMA !== 'true'
  ) {
    void import('@/use/useGhosts')
      .then(({ installGhostService }) => installGhostService())
      .catch(() => { /* no ghosts this session — every opponent is a seeded bot */ })
  }

  // Signal to Wavedash that the game is fully loaded and ready
  if (isWaveDash) {
    try {
      const sdk = await (window as any).WavedashJS
      if (sdk) {
        sdk.updateLoadProgressZeroToOne?.(1)
        sdk.readyForEvents?.()
      }
    } catch (e) {
      console.warn('[Wavedash] ready signal failed:', e)
    }
  }
}

bootstrap()
