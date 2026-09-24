#!/usr/bin/env node
// Download + cache the SoundFont the soundtrack is rendered with.
//
// MuseScore_General.sf2 v0.2 (S. Christian Collins, built on Frank Wen's
// FluidR3 and Michael Cowgill's FluidR3Mono). MIT licence — the licence text is
// fetched next to it and must stay with the cache; the README carries the
// required acknowledgements. Samples from other sources are Public Domain / CC0
// (see MuseScore_General_Sample_Sources.csv, fetched alongside).
//
// The ~215 MB bank lives in scripts/music/.cache/ (gitignored) and is never
// shipped: only the rendered, encoded .ogg goes to public/.
//
//   node fetch-soundfont.mjs          download if missing, verify the hash
//   node fetch-soundfont.mjs --force  re-download

import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const HERE = dirname(fileURLToPath(import.meta.url))
export const CACHE_DIR = join(HERE, '.cache')
export const SOUNDFONT_PATH = join(CACHE_DIR, 'MuseScore_General.sf2')

const BASE = 'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General'
const FILES = [
  { name: 'MuseScore_General.sf2', bytes: 215614036 },
  { name: 'MuseScore_General_License.md' },
  { name: 'MuseScore_General_Sample_Sources.csv' },
  { name: 'VERSION' }
]
// Pinned on first download (2026-09-24). A mismatch means the upstream file
// changed — re-render and re-listen before trusting it.
const SF2_SHA256 = readPinnedHash()

function readPinnedHash () {
  const p = join(HERE, 'soundfont.sha256')
  return existsSync(p) ? readFileSync(p, 'utf8').trim().split(/\s+/)[0] : null
}

const sha256 = (path) => new Promise((resolve, reject) => {
  const h = createHash('sha256')
  const rs = createReadStream(path)
  rs.on('data', (d) => h.update(d))
  rs.on('end', () => resolve(h.digest('hex')))
  rs.on('error', reject)
})

async function download (name) {
  const dest = join(CACHE_DIR, name)
  const tmp = dest + '.part'
  const res = await fetch(`${BASE}/${name}`)
  if (!res.ok) throw new Error(`GET ${name} → HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp))
  renameSync(tmp, dest)
  return dest
}

async function main () {
  const force = process.argv.includes('--force')
  mkdirSync(CACHE_DIR, { recursive: true })
  for (const f of FILES) {
    const dest = join(CACHE_DIR, f.name)
    const ok = existsSync(dest) && (!f.bytes || statSync(dest).size === f.bytes)
    if (ok && !force) { console.log(`✓ cached  ${f.name}`); continue }
    process.stdout.write(`↓ fetching ${f.name} … `)
    await download(f.name)
    console.log(`${(statSync(dest).size / 1e6).toFixed(1)} MB`)
  }
  const hash = await sha256(SOUNDFONT_PATH)
  if (SF2_SHA256 && hash !== SF2_SHA256) {
    throw new Error(`SoundFont hash mismatch: got ${hash}, pinned ${SF2_SHA256}`)
  }
  if (!SF2_SHA256) {
    writeFileSync(join(HERE, 'soundfont.sha256'), `${hash}  MuseScore_General.sf2\n`)
    console.log(`pinned sha256 ${hash}`)
  } else {
    console.log(`✓ sha256 ${hash}`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e); process.exit(1) })
}
