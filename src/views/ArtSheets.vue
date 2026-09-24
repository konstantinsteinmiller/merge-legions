<script setup lang="ts">
/**
 * ─── /#/art-sheets — the art bench (DEV ONLY) ───────────────────────────────
 *
 * The first half of the art-generation-pipeline round trip. For every drawable
 * in `src/game/artSheet.ts` it lays the REFERENCE on a flat magenta ground at a
 * strict lattice, measures where the subject sits on a TRANSPARENT canvas (the
 * magenta one has no alpha to measure), and exports, in one pass:
 *
 *   art-sheets/<id>.png          the reference sent to the image model
 *   art-sheets/<id>-key.png      panel numbers (+ names for a set) — never sent
 *   art-sheets/sheet-index.json  every rect, target and measured fit — the slicer's input
 *   art-sheets/PROMPTS-*.md      the prompt documents, with the measured SIZE clauses
 *
 * through the dev server's own POST endpoint (vite.config.ts, `maw-art-bench`),
 * because a browser download lands in Downloads under a name Chrome chose.
 *
 * WHERE A REFERENCE COMES FROM, in order:
 *   · a SET (`d.panels`) — one picture per panel: the game's own component
 *     (LeagueEmblem / FamilyGlyph / FeatureGlyph) mounted on the hidden stage,
 *     or the inline icon copied into `legionIconArt.ts`;
 *   · a new 3×3 effect — its procedural painter (`vfxPainters.ts`);
 *   · `refFrom: 'drawing'` — the component's drawing (IngredientUnit /
 *     SkillIcon), even once a painting ships, so a re-export after a slice
 *     hands the painter the same reference (and the same revision) again;
 *   · otherwise the bitmap that SHIPS (a restyle registered against it), and
 *     its drawing when none does.
 * The bench turns the painted-art layer OFF while it is open, so every mounted
 * component draws itself rather than its painting.
 *
 * `pnpm art:export` drives the "Export all sheets" button headlessly: it waits
 * for `data-ready`, then polls the `.status` line — keep all three.
 *
 * `/#/art-sheets?only=<id>,<id>` exports JUST those references (and their key
 * sheets). Every drawable is still rendered and measured, but the dev server
 * MERGES the index: the listed drawables get their fresh entries, every other
 * one keeps the fit it was measured with last time, and entries no longer in
 * the manifest are dropped. No prompt document is written in this mode — run
 * `pnpm art:prompts` after it. For adding a sheet while others are being
 * painted: nothing they were painted from is rewritten.
 */
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ART_DRAWABLES, buildIndex, headingTarget, promptDocs, referenceFile, referenceSize, targetOf, targetsOf,
  type ArtDrawable, type Fit
} from '@/game/artSheet'
import type { ArtKey } from '@/game/artCatalogue'
import { iconSvg } from '@/game/legionIconArt'
import { hasVfxPainter, paintVfxSheet, paintVfxSprite } from '@/game/vfxPainters'
import { FEATURE_ART, FAMILY_ART, LEAGUE_ART } from '@/game/legionArtKeys'
import { LEAGUES } from '@/game/legion/leagues'
import { FAMILIES } from '@/game/legion/families'
import type { FamilyId, FeatureId } from '@/game/legion/types'
import { prependBaseUrl } from '@/utils/function'
import { publicAssetExists } from '@/use/usePublicManifest'
import { artOverridesEnabled, probeArtOverrides, setArtOverrides } from '@/use/useArtOverrides'
import IngredientUnit from '@/components/organisms/IngredientUnit.vue'
import EnemyUnit from '@/components/organisms/EnemyUnit.vue'
import SkillIcon, { type SkillIconId } from '@/components/atoms/SkillIcon.vue'
import LeagueEmblem from '@/components/legion/meta/LeagueEmblem.vue'
import FamilyGlyph from '@/components/legion/FamilyGlyph.vue'
import FeatureGlyph from '@/components/legion/meta/FeatureGlyph.vue'
import type { EnemyKind } from '@/game/units'

const MAGENTA = '#ff00ff'
/** Solid, not merely visible: a soft glow is light, not extent. The slicer
 *  and measure-art.py measure at the same floor, or the three disagree. */
const SOLID = 140
/** A set's picture is laid inside its cell with this margin on every side, so
 *  neighbouring panels keep the band of magenta the prompt asks for. */
const PANEL_PAD = 0.08
/** One drawable may take this long to produce its reference before the bench
 *  gives up on it, says so, and moves on — a single image that never settles
 *  must not hold the whole export on "Rendering references…". */
const SOURCE_TIMEOUT_MS = 20_000

/** `?only=a,b` — export just these references (see the header). */
const route = useRoute()
const only = computed<string[]>(() => String(route.query.only ?? '').split(',').map((x) => x.trim()).filter(Boolean))

const busy = ref(false)
const ready = ref(false)
const status = ref('')
const previews = reactive<Record<string, string>>({})
const fits = reactive<Record<string, Fit>>({})
const panelFits = reactive<Record<string, (Fit | null)[]>>({})
const sourceKind = reactive<Record<string, 'bitmap' | 'drawing' | 'painter' | 'none'>>({})

const groups = computed(() => {
  const out: { group: string; items: ArtDrawable[] }[] = []
  for (const d of ART_DRAWABLES) {
    let g = out.find((x) => x.group === d.group)
    if (!g) { g = { group: d.group, items: [] }; out.push(g) }
    g.items.push(d)
  }
  return out
})

// ─── Sources ────────────────────────────────────────────────────────────────

/** The shipped bitmap's public path, if the build-time manifest has it. */
const shippedPath = (d: ArtDrawable): string | null => {
  const base = targetOf(d).replace(/\.webp$/, '')
  if (publicAssetExists(`${base}.webp`)) return `${base}.webp`
  if (publicAssetExists(`${base}.png`)) return `${base}.png`
  return null
}

const loadImage = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => (img.naturalWidth > 0 ? resolve(img) : reject(new Error(`${src.slice(0, 80)} decoded empty`)))
  img.onerror = () => reject(new Error(`${src.slice(0, 80)} failed to load`))
  img.src = src
})

/** An SVG document as an image. A data: URL, not a blob: one — the page's CSP
 *  (platforms/csp.ts) allows `img-src data:` but not `blob:`, so a blob never
 *  loads (and never errors either, on some builds — a silent hang). */
const svgImage = (svg: string): Promise<HTMLImageElement> =>
  loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)

/** The arena skills whose only picture is SkillIcon's procedural drawing. */
const SKILL_ICONS: Partial<Record<string, SkillIconId>> = {
  'spell-warcry': 'warcry', 'spell-legion': 'legion', 'spell-execute': 'execute', 'spell-pact': 'pact'
}

/** Which drawables have a procedural painter this bench can serialise. */
const drawingOf = (d: ArtDrawable): { tier?: number; kind?: EnemyKind; bossWave?: number; skill?: SkillIconId } | null => {
  const key = d.keys[0]!
  const skill = SKILL_ICONS[key]
  if (skill) return { skill }
  const tier = /^fighter-(\d+)$/.exec(key)
  if (tier) return { tier: Number(tier[1]) }
  const enemy = /^enemy-(slime|runner|brute|spitter|warlock)$/.exec(key)
  if (enemy) return { kind: enemy[1] as EnemyKind }
  const boss = ['boss-slime-tower', 'boss-orc', 'boss-fire-dragon', 'boss-troll', 'boss-worm', 'boss-silver-dragon'].indexOf(key)
  if (boss >= 0) return { kind: 'boss', bossWave: (boss + 1) * 5 }
  return null
}

const tierOf = (d: ArtDrawable): number => drawingOf(d)?.tier ?? 0
const kindOf = (d: ArtDrawable): EnemyKind => drawingOf(d)?.kind ?? 'slime'
const waveOf = (d: ArtDrawable): number => drawingOf(d)?.bossWave ?? 0
const skillOf = (d: ArtDrawable): SkillIconId | undefined => drawingOf(d)?.skill

/** The drawing is the reference — not the painting that ships over it. */
const wantsDrawing = (d: ArtDrawable): boolean => d.refFrom === 'drawing' || !shippedPath(d)

/** Drawables whose reference is a mounted component's drawing. */
const needsDrawing = computed(() => ART_DRAWABLES.filter((d) => !d.panels && drawingOf(d) && wantsDrawing(d)))

// ── Set panels drawn by a mounted component ──

interface StagePanel {
  /** `${drawable id}#${panel index}` — the stage element's data-id. */
  sid: string
  league?: number
  family?: FamilyId
  feature?: FeatureId
  /** The colour a `currentColor` glyph is drawn in. */
  color?: string
}

const LEAGUE_INDEX = new Map<ArtKey, number>(LEAGUES.map((l, i) => [LEAGUE_ART[l.id], i]))
const FAMILY_OF = new Map<ArtKey, FamilyId>((Object.keys(FAMILY_ART) as FamilyId[]).map((f) => [FAMILY_ART[f], f]))
const FEATURE_OF = new Map<ArtKey, { feature: FeatureId; color: string }>(
  (Object.keys(FEATURE_ART) as FeatureId[]).map((f) => [FEATURE_ART[f]!.key, { feature: f, color: FEATURE_ART[f]!.color }])
)

const stagePanelFor = (d: ArtDrawable, i: number, key: ArtKey): StagePanel | null => {
  const sid = `${d.id}#${i}`
  const league = LEAGUE_INDEX.get(key)
  if (league !== undefined) return { sid, league }
  const family = FAMILY_OF.get(key)
  if (family) return { sid, family, color: FAMILIES[family].color }
  const feat = FEATURE_OF.get(key)
  if (feat) return { sid, feature: feat.feature, color: feat.color }
  return null
}

const stagePanels = computed<StagePanel[]>(() => ART_DRAWABLES.flatMap((d) =>
  (d.panels ?? []).map((p, i) => stagePanelFor(d, i, p.key)).filter((x): x is StagePanel => !!x)))

const stageEl = ref<HTMLElement | null>(null)

/** A mounted component's SVG as an image, off the hidden stage. Every colour
 *  it draws must be inline: no stylesheet survives serialisation. A glyph
 *  drawn in `currentColor` gets its colour set on the clone. */
const stageImage = async (sid: string, color?: string): Promise<HTMLImageElement | null> => {
  await nextTick()
  const svg = stageEl.value?.querySelector<SVGSVGElement>(`[data-id="${sid}"] svg`)
  if (!svg) return null
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', '512')
  clone.setAttribute('height', '512')
  if (color) clone.style.color = color
  return svgImage(clone.outerHTML)
}

/** Where a reference's pixels come from. */
type Source =
  /** One picture laid over the whole lattice (a bitmap, or one drawing). */
  | { mode: 'whole'; img: HTMLImageElement }
  /** One picture per panel of a set. */
  | { mode: 'panels'; imgs: (HTMLImageElement | null)[] }
  /** A procedural effect painter, drawn straight onto the lattice. */
  | { mode: 'painter'; key: ArtKey }

/** The dark navy the HUD, the chips and the meta buttons draw these on. */
const UI_SURFACE = '#141a2e'

/**
 * A component's drawing as the player SEES it: composited over the surface
 * the game draws it on, then made opaque wherever it has real coverage.
 * The components use translucent paint — a 55%-black outline (FamilyGlyph),
 * 40% / 60% podium bars (FeatureGlyph), a 55% halo (LeagueEmblem) — which on
 * the magenta ground reads as purple, hot pink and rose: a reference that
 * briefs pink paint and leaves the painter guessing at the key.
 */
const flattenOnSurface = async (img: HTMLImageElement, surface: string): Promise<HTMLImageElement> => {
  const W = img.naturalWidth
  const H = img.naturalHeight
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    return [cv, cv.getContext('2d', { willReadFrequently: true })!]
  }
  const [, ga] = mk()
  ga.drawImage(img, 0, 0)
  const [cb, gb] = mk()
  gb.fillStyle = surface
  gb.fillRect(0, 0, W, H)
  gb.drawImage(img, 0, 0)
  const a = ga.getImageData(0, 0, W, H).data
  const out = gb.getImageData(0, 0, W, H)
  // Half coverage and up is paint; the soft edge below it stays soft.
  for (let k = 3; k < a.length; k += 4) out.data[k] = Math.min(255, a[k]! * 2)
  gb.putImageData(out, 0, 0)
  return loadImage(cb.toDataURL('image/png'))
}

const panelImage = async (d: ArtDrawable, i: number, key: ArtKey): Promise<HTMLImageElement | null> => {
  // Rendered at the PANEL's shape: a 2:1 decal drawn into a square image and
  // then contain-fitted into its 2:1 cell comes back at half its size.
  const svg = iconSvg(key, Math.round(512 * (d.panel.w / d.panel.h)), 512)
  if (svg) return svgImage(svg)
  const sp = stagePanelFor(d, i, key)
  const img = sp ? await stageImage(sp.sid, sp.color) : null
  return img ? flattenOnSurface(img, UI_SURFACE) : null
}

const sourceFor = async (d: ArtDrawable): Promise<Source | null> => {
  if (d.panels) {
    const imgs = await Promise.all(d.panels.map((p, i) => panelImage(d, i, p.key).catch(() => null)))
    const got = imgs.filter(Boolean).length
    sourceKind[d.id] = got ? 'drawing' : 'none'
    if (got < imgs.length) console.warn('[art-sheets]', d.id, `${imgs.length - got} panel(s) have no drawing`)
    return got ? { mode: 'panels', imgs } : null
  }
  if (hasVfxPainter(d.keys[0]!)) {
    sourceKind[d.id] = 'painter'
    return { mode: 'painter', key: d.keys[0]! }
  }
  const shipped = shippedPath(d)
  if (shipped && !(d.refFrom === 'drawing' && drawingOf(d))) {
    sourceKind[d.id] = 'bitmap'
    return { mode: 'whole', img: await loadImage(prependBaseUrl(shipped)) }
  }
  const drawn = drawingOf(d) ? await stageImage(d.id) : null
  sourceKind[d.id] = drawn ? 'drawing' : 'none'
  return drawn ? { mode: 'whole', img: drawn } : null
}

const withTimeout = <T>(p: Promise<T>, ms: number, what: string): Promise<T> => new Promise((resolve, reject) => {
  const t = window.setTimeout(() => reject(new Error(`${what}: no reference after ${ms / 1000} s`)), ms)
  p.then((v) => { window.clearTimeout(t); resolve(v) }, (e) => { window.clearTimeout(t); reject(e) })
})

// ─── The lattice ────────────────────────────────────────────────────────────

/** Contain-fit an image into a box, centred. */
const drawContained = (g: CanvasRenderingContext2D, img: CanvasImageSource & { naturalWidth: number; naturalHeight: number }, x: number, y: number, w: number, h: number): void => {
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * k
  const dh = img.naturalHeight * k
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

/**
 * The shipped 3×3 VFX sheets carry a baked 1–2 px opaque GREY rim around the
 * whole sheet (an artifact of how they were first cut; the internal seams are
 * clean). On a reference that rim is a grey frame drawn round the lattice —
 * exactly what the prompt forbids the painter to draw, it reads to the slicer
 * as a non-magenta ground, and it inflates the measured fit to the full panel.
 * So a multi-panel BITMAP reference drops the outer band before compositing.
 */
const SHEET_RIM_PX = 2

const canvasFor = (d: ArtDrawable, src: Source, ground: string | null): HTMLCanvasElement => {
  const { w, h } = referenceSize(d)
  const art = document.createElement('canvas')
  art.width = w
  art.height = h
  const ag = art.getContext('2d')!
  const pw = w / d.cols
  const ph = h / d.rows
  if (src.mode === 'whole') {
    drawContained(ag, src.img, 0, 0, w, h)
    if (d.cols * d.rows > 1) {
      const band = SHEET_RIM_PX * d.refScale
      ag.clearRect(0, 0, w, band)
      ag.clearRect(0, h - band, w, band)
      ag.clearRect(0, 0, band, h)
      ag.clearRect(w - band, 0, band, h)
    }
  } else if (src.mode === 'panels') {
    src.imgs.forEach((img, i) => {
      if (!img) return
      const x = (i % d.cols) * pw
      const y = Math.floor(i / d.cols) * ph
      drawContained(ag, img, x + pw * PANEL_PAD, y + ph * PANEL_PAD, pw * (1 - 2 * PANEL_PAD), ph * (1 - 2 * PANEL_PAD))
    })
  } else if (d.cols * d.rows > 1) {
    paintVfxSheet(ag, src.key, pw)
  } else {
    paintVfxSprite(ag, src.key, w)
  }
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  const g = cv.getContext('2d')!
  if (ground) { g.fillStyle = ground; g.fillRect(0, 0, w, h) }
  g.drawImage(art, 0, 0)
  return cv
}

/** The reference: magenta ground (none for a full-bleed backdrop). */
const renderReference = (d: ArtDrawable, src: Source): HTMLCanvasElement =>
  canvasFor(d, src, d.bg === 'opaque' ? null : MAGENTA)

const round3 = (v: number): number => Math.round(v * 1000) / 1000

/** Each panel's solid box, as fractions of a panel (null for an empty one). */
const panelBoxes = (d: ArtDrawable, src: Source): ({ x0: number; y0: number; x1: number; y1: number } | null)[] => {
  const cv = canvasFor(d, src, null)
  const px = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data
  const pw = cv.width / d.cols
  const ph = cv.height / d.rows
  const out: ({ x0: number; y0: number; x1: number; y1: number } | null)[] = []
  for (let r = 0; r < d.rows; r++) {
    for (let c = 0; c < d.cols; c++) {
      let bx0 = pw, by0 = ph, bx1 = -1, by1 = -1
      for (let y = 0; y < ph; y++) {
        const row = (Math.floor(r * ph) + y) * cv.width
        for (let x = 0; x < pw; x++) {
          if (px[(row + Math.floor(c * pw) + x) * 4 + 3]! > SOLID) {
            if (x < bx0) bx0 = x
            if (x > bx1) bx1 = x
            if (y < by0) by0 = y
            if (y > by1) by1 = y
          }
        }
      }
      out.push(bx1 < 0 ? null : { x0: bx0 / pw, y0: by0 / ph, x1: (bx1 + 1) / pw, y1: (by1 + 1) / ph })
    }
  }
  return out
}

const toFit = (b: { x0: number; y0: number; x1: number; y1: number }): Fit =>
  ({ w: round3(b.x1 - b.x0), h: round3(b.y1 - b.y0), cx: round3((b.x0 + b.x1) / 2), cy: round3((b.y0 + b.y1) / 2), bottom: round3(b.y1) })

/**
 * Where the subject sits in one panel, as fractions of that panel, on SOLID
 * pixels — the union across every panel for a multi-panel sheet (one scale and
 * offset for the whole sheet, never per frame: per-frame fitting is jitter) —
 * and, for a SET, each panel's own box too (a set is not an animation: each
 * icon is registered on its own drawing).
 */
const measure = (d: ArtDrawable, src: Source): { fit: Fit | null; panels: (Fit | null)[] } => {
  const boxes = panelBoxes(d, src)
  const solid = boxes.filter((b): b is NonNullable<typeof b> => !!b)
  if (!solid.length) return { fit: null, panels: boxes.map(() => null) }
  const union = {
    x0: Math.min(...solid.map((b) => b.x0)), y0: Math.min(...solid.map((b) => b.y0)),
    x1: Math.max(...solid.map((b) => b.x1)), y1: Math.max(...solid.map((b) => b.y1))
  }
  return { fit: toFit(union), panels: boxes.map((b) => (b ? toFit(b) : null)) }
}

/** Captions live HERE, never on the reference: text inside a cell is text an
 *  image model faithfully repaints as art. */
const renderKey = (d: ArtDrawable, src: Source): HTMLCanvasElement => {
  const cv = canvasFor(d, src, '#1b1b22')
  const g = cv.getContext('2d')!
  g.fillStyle = 'rgba(27,27,34,0.55)'
  g.fillRect(0, 0, cv.width, cv.height)
  const pw = cv.width / d.cols
  const ph = cv.height / d.rows
  g.strokeStyle = 'rgba(255,255,255,0.35)'
  g.lineWidth = 2
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (let i = 0; i < d.cols * d.rows; i++) {
    const x = (i % d.cols) * pw
    const y = Math.floor(i / d.cols) * ph
    g.strokeRect(x + 1, y + 1, pw - 2, ph - 2)
    g.fillStyle = '#fff'
    g.font = `900 ${Math.round(ph * 0.28)}px system-ui, sans-serif`
    g.fillText(String(i + 1), x + pw / 2, y + ph / 2)
    const name = d.panels?.[i]?.name
    if (name) {
      g.font = `700 ${Math.round(Math.min(ph * 0.1, pw * 0.09))}px system-ui, sans-serif`
      g.fillStyle = '#ffd23a'
      g.fillText(name, x + pw / 2, y + ph * 0.88)
    }
  }
  return cv
}

const toBlob = (cv: HTMLCanvasElement): Promise<Blob> => new Promise((resolve, reject) => {
  cv.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas would not encode PNG'))), 'image/png')
})

const preview = (cv: HTMLCanvasElement): string => {
  const k = Math.min(1, 160 / Math.max(cv.width, cv.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(cv.width * k))
  small.height = Math.max(1, Math.round(cv.height * k))
  const g = small.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(cv, 0, 0, small.width, small.height)
  return small.toDataURL('image/png')
}

// ─── The dev endpoint ───────────────────────────────────────────────────────

const HEADERS = { 'x-maw-art': '1' }

const postFile = async (name: string, cv: HTMLCanvasElement): Promise<void> => {
  const res = await fetch(`/__maw/art-export/file?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { ...HEADERS, 'content-type': 'image/png' }, body: await toBlob(cv)
  })
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${await res.text()}`)
}

const postMeta = async (payload: unknown): Promise<void> => {
  const res = await fetch('/__maw/art-export/meta', {
    method: 'POST', headers: { ...HEADERS, 'content-type': 'application/json' }, body: JSON.stringify(payload)
  })
  if (!res.ok) throw new Error(`meta: HTTP ${res.status} ${await res.text()}`)
}

// ─── Render + export ────────────────────────────────────────────────────────

/** One render at a time: the mount-time pass and an export click share it. */
let rendering: Promise<Map<string, Source>> | null = null

const renderAllOnce = async (report: boolean): Promise<Map<string, Source>> => {
  const sources = new Map<string, Source>()
  let i = 0
  for (const d of ART_DRAWABLES) {
    i++
    // Names the drawable in progress, so a stall says WHICH one it is on.
    if (report) status.value = `Rendering references… ${i}/${ART_DRAWABLES.length} — ${d.id}`
    try {
      const src = await withTimeout(sourceFor(d), SOURCE_TIMEOUT_MS, d.id)
      if (!src) { sourceKind[d.id] ??= 'none'; continue }
      sources.set(d.id, src)
      previews[d.id] = preview(renderReference(d, src))
      if (d.bg === 'magenta') {
        const m = measure(d, src)
        if (m.fit) fits[d.id] = m.fit
        if (d.panels) panelFits[d.id] = m.panels
      }
    } catch (e) {
      sourceKind[d.id] = 'none'
      console.warn('[art-sheets]', d.id, e)
    }
  }
  return sources
}

const renderAll = (report = false): Promise<Map<string, Source>> => {
  if (!rendering) rendering = renderAllOnce(report).finally(() => { rendering = null })
  return rendering
}

const exportAll = async (): Promise<void> => {
  if (busy.value) return
  busy.value = true
  status.value = 'Rendering references…'
  try {
    // A mount-time render may still be running: wait it out, then render
    // fresh (with progress) so the export writes what the page shows now.
    await rendering
    const sources = await renderAll(true)
    const picked = only.value
    const unknown = picked.filter((id) => !ART_DRAWABLES.some((d) => d.id === id))
    if (unknown.length) throw new Error(`?only names no drawable: ${unknown.join(', ')}`)
    let wrote = 0
    let i = 0
    for (const d of ART_DRAWABLES) {
      i++
      if (picked.length && !picked.includes(d.id)) continue
      const src = sources.get(d.id)
      if (!src) continue
      status.value = `Exporting ${i}/${ART_DRAWABLES.length} — ${d.id}`
      await postFile(referenceFile(d), renderReference(d, src))
      wrote++
      if (d.cols * d.rows > 1) {
        await postFile(`${d.id}-key.png`, renderKey(d, src))
        wrote++
      }
    }
    const measured: Record<string, Fit> = { ...fits }
    const perPanel: Record<string, (Fit | null)[]> = { ...panelFits }
    const index = { ...buildIndex(measured, perPanel), exportedAt: new Date().toISOString() }
    if (picked.length) {
      // The server merges: only the picked entries replace what is on disk.
      await postMeta({ index, only: picked })
      status.value = `wrote ${wrote} images (only: ${picked.join(', ')}) and merged sheet-index.json — now run pnpm art:prompts`
      return
    }
    const docs = promptDocs(measured, perPanel)
    await postMeta({ index, docs })
    const missing = ART_DRAWABLES.filter((d) => !sources.has(d.id)).map((d) => d.id)
    status.value = `wrote ${wrote} images, sheet-index.json and ${Object.keys(docs).length} prompt documents`
      + (missing.length ? ` — ${missing.length} drawable(s) had no reference: ${missing.join(', ')}` : '')
  } catch (e) {
    status.value = `FAILED: ${(e as Error).message}`
  } finally {
    busy.value = false
  }
}

const fmt = (f?: Fit): string => f
  ? `w ${Math.round(f.w * 100)}% · h ${Math.round(f.h * 100)}% · c ${Math.round(f.cx * 100)},${Math.round(f.cy * 100)}`
  : '—'

// The painted layer draws paintings INSTEAD of drawings; the bench needs the
// drawings. Restored on leave (the flag is never remembered anyway).
let artWas = true
onMounted(async () => {
  artWas = artOverridesEnabled.value
  setArtOverrides(false)
  probeArtOverrides()
  await renderAll()
  ready.value = true
})
onUnmounted(() => setArtOverrides(artWas))
</script>

<template lang="pug">
  div.art-sheets(:data-ready="ready ? 'yes' : 'no'")
    div.bar
      h1 Art sheets
      span.sub {{ ART_DRAWABLES.length }} drawables · references on magenta · fits measured at α &gt; {{ SOLID }}
      button(:disabled="busy" @click="exportAll") {{ only.length ? `Export all sheets — only ${only.join(', ')}` : 'Export all sheets' }}
      span.status {{ status }}
    p.hint
      | Writes into <code>art-sheets/</code>. Then <code>pnpm art:prompts</code> for PAINT-STATUS.md,
      | paint, drop the return into <code>art-sheets/painted/</code>, <code>pnpm art:slice</code>,
      | and look at <a href="#/playground">/#/playground</a>. Or run the whole loop from <code>pnpm art:desk</code>.
    section(v-for="g in groups" :key="g.group")
      h2 {{ g.group }} ({{ g.items.length }})
      div.cards
        div.card(v-for="d in g.items" :key="d.id")
          div.thumb(:class="{ opaque: d.bg === 'opaque' }")
            img(v-if="previews[d.id]" :src="previews[d.id]" :alt="d.id")
            span.none(v-else-if="sourceKind[d.id] === 'none'") no reference
          div.meta
            div.title {{ d.title }}
            div.line <code>{{ referenceFile(d) }}</code> → <code>{{ d.panels ? headingTarget(d) : targetOf(d) }}</code>
            div.line {{ d.cols }}×{{ d.rows }} · panel {{ d.panel.w }}×{{ d.panel.h }} · ref ×{{ d.refScale }} · {{ sourceKind[d.id] ?? '…' }}{{ d.panels ? ` · ${targetsOf(d).length} files` : '' }}
            div.line(v-if="d.bg === 'magenta'") fit {{ fmt(fits[d.id]) }}
            div.line(v-else) full-bleed backdrop (no key)
    //- The procedural painters. Their components find no bitmap (the painted
    //- layer is off while the bench is open), so they render their drawings.
    div.stage(ref="stageEl" aria-hidden="true")
      div(v-for="d in needsDrawing" :key="d.id" :data-id="d.id")
        IngredientUnit(v-if="tierOf(d) > 0" :tier="tierOf(d)" :still="true" :bare="true")
        SkillIcon(v-else-if="skillOf(d)" :skill="skillOf(d) ?? 'warcry'")
        EnemyUnit(v-else :kind="kindOf(d)" :boss-wave="waveOf(d)")
      div(v-for="p in stagePanels" :key="p.sid" :data-id="p.sid" :style="p.color ? { color: p.color } : undefined")
        LeagueEmblem(v-if="p.league !== undefined" :league="p.league")
        FamilyGlyph(v-else-if="p.family" :family="p.family")
        FeatureGlyph(v-else-if="p.feature" :feature="p.feature")
</template>

<style scoped lang="sass">
// A game shell is a fixed-height, overflow-hidden screen — the bench scrolls
// inside itself or the last rows are unreachable.
.art-sheets
  position: fixed
  inset: 0
  z-index: 100
  overflow-y: auto
  padding: 12px 16px 48px
  background: #14161d
  color: #dfe3ee
  font: 13px/1.4 system-ui, sans-serif
.bar
  position: sticky
  top: -12px
  z-index: 2
  display: flex
  flex-wrap: wrap
  align-items: center
  gap: 10px
  padding: 10px 0
  background: #14161d
  h1
    margin: 0
    font-size: 20px
    font-weight: 800
  .sub
    opacity: 0.6
  button
    padding: 6px 12px
    border-radius: 6px
    border: 1px solid #6a74ff
    background: #2a2f6a
    color: #fff
    font-weight: 700
    cursor: pointer
    &:disabled
      opacity: 0.5
      cursor: default
  .status
    font-family: ui-monospace, monospace
    color: #9fe6a6
.hint
  opacity: 0.75
  a
    color: #9cc3ff
h2
  margin: 18px 0 8px
  font-size: 15px
  text-transform: uppercase
  letter-spacing: 0.08em
  opacity: 0.8
.cards
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr))
  gap: 10px
.card
  display: flex
  gap: 10px
  padding: 8px
  border-radius: 8px
  background: #1d2029
.thumb
  flex: 0 0 160px
  height: 160px
  display: flex
  align-items: center
  justify-content: center
  background: #0d0e12
  img
    max-width: 100%
    max-height: 100%
  .none
    opacity: 0.5
.meta
  min-width: 0
  .title
    font-weight: 700
    margin-bottom: 4px
  .line
    font-size: 12px
    opacity: 0.8
    word-break: break-all
code
  font-family: ui-monospace, monospace
  font-size: 11px
.stage
  position: fixed
  left: -10000px
  top: 0
  width: 512px
  height: 512px
  pointer-events: none
  > div
    width: 512px
    height: 512px
</style>
