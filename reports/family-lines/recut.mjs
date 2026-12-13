// Re-cut of every family-line sheet (owner, 2026-12-13): the first cut wiped a
// 12 px band along each 3×3 grid line, and every halo, crown, head top or rune
// ring that reached over a line shipped with a horizontal stripe cut out of it
// (tide T6/T7/T8/T10, and smaller bites in stone, sky, wild and curio). Here
// the sheets are cut by SHAPE: no bands, every blob joined to the cell its
// centre sits in. `keepEnclosed` now judges each enclosed pocket as a whole,
// so ground shut in by wings and lightning no longer ships as pink.
//
//   node scripts/art/cut-magenta.mjs reports/family-lines/recut.mjs [--only id] [--dry]
//   (RECUT_DIR=recut-test … to cut beside the shipped concepts first)
//   python reports/family-lines/recolor-stone.py [concepts dir]
//   python reports/family-lines/install-units.py   (concepts → public/images/units)
import { jobs as lineJobs } from './lines.mjs'
import { jobs as fixJobs } from './fixes.mjs'

export const outDir = 'art-sheets/painted/families'

const cells = (cols, rows, w = 1024, h = 1024) =>
  Array.from({ length: cols * rows }, (_, i) => [Math.round((i % cols) * w / cols), Math.round(Math.floor(i / cols) * h / rows), Math.round((i % cols + 1) * w / cols), Math.round((Math.floor(i / cols) + 1) * h / rows)])

// Tiers re-rolled on their own sheet (`family-rerolls`): the line sheet's cut
// of them is counted but not shipped.
const REROLLED = new Set(['fire/2', 'tide/9', 'void/4', 'sky/9', 'sky/6'])  // sky/6: reroll-sky6.mjs

// RECUT_DIR=<dir> writes to art-sheets/<dir>/ instead (a side-by-side check).
const to = (t) => (process.env.RECUT_DIR ? t.replace('concepts/', `${process.env.RECUT_DIR}/`) : t)

const shape = (job, extra = {}) => ({
  ...job,
  cut: {
    ...job.cut,
    clearRects: [],
    joinRects: cells(3, 3),
    dilate: 1,
    keepEnclosed: true,
    ...extra,
    targets: job.cut.targets.map((t) => {
      const m = /concepts\/(\w+)-line\/t(\d+)$/.exec(t)
      if (m && REROLLED.has(`${m[1]}/${m[2]}`)) return null
      // stone is cut grey and recoloured by recolor-stone.py from grey/
      return to(m && m[1] === 'stone' ? t.replace('/stone-line/', '/stone-line/grey/') : t)
    })
  }
})

const [t1, rerolls] = fixJobs
export const jobs = [
  // fire is not here: a hammer touches the next cell, so it needs its grid
  // bands, and every band it lost was vertical (no stripe through a head).
  ...lineJobs.map((j) => shape(j)),
  // 4×3 as painted, third row a duplicate (blanked, as in fixes.mjs)
  { ...t1, cut: { ...t1.cut, clearRects: [[0, 690, 1024, 1024]], joinRects: cells(4, 3).slice(0, 8), dilate: 1, keepEnclosed: true, targets: t1.cut.targets.map(to) } },
  { ...rerolls, cut: { ...rerolls.cut, clearRects: [], joinRects: cells(2, 2), dilate: 1, keepEnclosed: true, targets: rerolls.cut.targets.map(to) } }
]
