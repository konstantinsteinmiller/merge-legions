/**
 * â”€â”€â”€ Merge Legions â€” preview-video configuration â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
 *
 *   pnpm preview:video                          # every format, every scenario
 *   pnpm preview:video --formats 30s            # the 30 s 1080p pair only
 *   pnpm preview:video --scenarios success      # one scenario, every format
 *   pnpm preview:video --no-clean               # with the interface on
 *   pnpm preview:video --only-setup             # stop on the opening frame
 *                                               #   (the scenario-authoring loop)
 *   pnpm preview:video --help
 *
 * Output â€” one folder per quality, each a complete, uniformly named set:
 *   preview-videos/lossless/<scenario>-<format>-<orientation>-<W>x<H>.mp4 (+ .png poster)
 *   preview-videos/high/â€¦     the same clips as upload-ready H.264 4:2:0
 */

export default {
  // The port-ownership check: the served <title> must contain this.
  title: 'Merge Legions',

  // The game follows the browser's language: pin it, or a German machine
  // records German clips.
  locale: 'en-US',

  // The DEV server, not a production build: `window.__video` (src/dev/videoSeam.ts) is `import.meta.env.DEV`
  // only. 2096 is the pipeline's own â€” 2050 is `pnpm dev`, and the neighbours
  // (2051, 2063, 2071, 2077) belong to other projects' servers.
  server: {
    mode: 'dev',
    port: 2096,
    command: 'pnpm',
    args: ['exec', 'vite', '--port', '{port}', '--strictPort'],
    // Its own dependency pre-bundle (vite.config.ts `cacheDir`): a second vite
    // on the shared cache re-bundles it under the `pnpm dev` already running.
    env: { VITE_CACHE_DIR: 'node_modules/.vite-preview' },
    // The recording page never hears HMR: paintings land in public/images/units
    // while other sessions run the art pipeline, and a reload mid-take kills it.
    hotReload: false
  },

  // â”€â”€ The deliverables â”€â”€
  //
  // Output PIXELS; the game lays out for width/dpr x height/dpr CSS px. The one
  // canvas (ParticleCanvas) caps its backing store at dpr 2, so nothing here
  // goes above 2 â€” past it the sparks would be upscaled while the units stay
  // sharp. Every ratio divides its output exactly.
  //
  // INTEGER pixel ratios only: at 1.875 / 1.25 every bitmap and border-image
  // is resampled by a fraction and the clip probes SOFT (blur-probe: 0.13 vs
  // 0.18 at dpr 2 on the same frame). 1920x1080 lays out at 960x540 CSS,
  // 1280x720 at 1:1; in battle the clean feed gives the arena the frame.
  formats: {
    '10s': {
      durationMs: 10_000,
      orientations: {
        portrait: { width: 720, height: 1280, dpr: 2, isMobile: true, hasTouch: true },
        landscape: { width: 1280, height: 720, dpr: 1, isMobile: false, hasTouch: false }
      }
    },
    // MP4 Â· H.264 Â· 30 s Â· 1920x1080 and 1080x1920. A 30-second clip is a
    // different STORY, not a longer one â€” it plays its own beat sheets.
    '30s': {
      durationMs: 30_000,
      orientations: {
        portrait: { width: 1080, height: 1920, dpr: 2, isMobile: true, hasTouch: true },
        landscape: { width: 1920, height: 1080, dpr: 2, isMobile: false, hasTouch: false }
      },
      scenarios: { success: 'success-30s', fail: 'fail-30s' }
    },
    // The CrazyGames set (`pnpm preview:video:cg`), the sizes __p/trials-of-faith
    // ships: full HD and HD landscape, the 2:3 portrait CrazyGames asks for, and
    // 9:16. One story, "the boss slayer": a merge reveal in the first 3 s, the
    // new unit to the front, a boss round won with the traits firing.
    crazygames: {
      durationMs: 18_500,
      quality: ['high'],
      orientations: {
        landscape: { width: 1920, height: 1080, dpr: 2, isMobile: false, hasTouch: false },
        hd: { width: 1280, height: 720, dpr: 1, isMobile: false, hasTouch: false },
        portrait: { width: 1080, height: 1620, dpr: 2, isMobile: true, hasTouch: true },
        tall: { width: 1080, height: 1920, dpr: 2, isMobile: true, hasTouch: true }
      },
      // The fail clip (roadmap #vid-3): the 2:3 portrait only — the same
      // boss round lost by a hair (scenarios/cg-fail.mjs).
      scenarios: { success: 'cg', fail: 'cg-fail' },
      onlyOrientations: { fail: ['portrait'] }
    },
    // The cinematic trailer (roadmap #X1, `pnpm cinematic-trailer`): 34 bars of
    // legions-theme at 104 BPM = 78.46 s, a montage of staged shots
    // (scenarios/trailer.mjs); the mix (music, SFX cues, narration) is laid on
    // afterwards by tools/preview-video/cinematic-trailer.mjs.
    trailer: {
      durationMs: 78_462,
      quality: ['high'],
      orientations: {
        landscape: { width: 1920, height: 1080, dpr: 2, isMobile: false, hasTouch: false },
        portrait: { width: 1080, height: 1920, dpr: 2, isMobile: true, hasTouch: true }
      },
      scenarios: { trailer: 'trailer', calib: 'calib' },
      only: ['trailer', 'calib']
    }
  },

  scenarios: ['success', 'fail'],

  fps: 30,
  //   lossless â€” `-qp 0 -pix_fmt yuv444p`: the master. Big, and Safari and
  //              QuickTime will not play 4:4:4.
  //   high     â€” CRF 14, yuv420p, High profile: the "MP4 Â· H.264" upload.
  quality: ['lossless', 'high'],
  outDir: 'preview-videos',
  capture: 'virtual',
  seedRandom: 7,

  // â”€â”€ Interface â”€â”€
  //
  // No HUD (roadmap #vid-3): the top bar (hearts, wins, coins, war chest,
  // settings), the meta buttons, the reroll / FIGHT row, the speed toggle,
  // lessons and tips are hidden. The arena, the bench and the shop cards stay:
  // buying and merging IS the gameplay. `display: none` (not visibility) for the
  // bars, so the stage takes their room instead of leaving a hole; damage
  // numbers stay (they are juice, not interface). `--no-clean` brings it all back.
  clean: {
    enabled: true,
    keep: [],
    hide: ['.lsn-root', '.lg-tip', '.bv-speed', '.bv-meteor', '.arena-banner', '.league-tip'],
    // In battle the bench is an empty panel beside (landscape) or under
    // (portrait) the arena: the controls fold away and the arena takes the
    // frame. The meteor relic is cast by the sim's own auto-cast.
    // `.controls-meta`: the meta buttons' place in portrait and compact layouts
    // (beside the bench); `.meta-toast`: an achievement / pass toast.
    css: '.scene-hud, .arena-meta, .controls-meta, .meta-toast, .bottom-row { display: none !important; } ' +
      '.legion-scene.phase-battle .controls, .legion-scene.phase-recap .controls { display: none !important; } ' +
      '.legion-scene.phase-battle .arena-wrap, .legion-scene.phase-recap .arena-wrap { height: auto !important; flex: 1 1 0 !important; }',
    suppressCanvasText: false,
    urlParams: {}
  },

  urlParams: {},

  async onPageReady() { /* the scenarios boot themselves via _drive.boot */ }
}
