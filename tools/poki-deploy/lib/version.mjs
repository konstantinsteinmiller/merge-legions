// The version the uploaded build is NAMED after.
//
// Poki's Versions list is a flat list of names with no ordering guarantee other
// than upload time, so the name is the only thing that ties a live version back
// to a commit. `package.json` is the single source of that name: bump the patch,
// build, upload under the new number. Never upload two different builds under
// one name — see `p4d.mjs`, which refuses to.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(.*)$/

export const readVersion = pkgPath => {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  if (typeof pkg.version !== 'string') throw new Error(`${pkgPath} has no "version"`)
  return pkg.version
}

export const bumpPatch = version => {
  const m = SEMVER.exec(version)
  if (!m) throw new Error(`version "${version}" is not x.y.z — bump it by hand or pass --version`)
  const [, maj, min, patch, rest] = m
  return `${maj}.${min}.${Number(patch) + 1}${rest}`
}

/** Rewrite ONLY the version line. A JSON round-trip would reformat the whole
 *  file — key order survives `JSON.parse`, but indentation, blank lines and the
 *  trailing newline do not, and this file sits in every diff the user reads. */
export const writeVersion = (pkgPath, next) => {
  const raw = readFileSync(pkgPath, 'utf8')
  const replaced = raw.replace(/("version"\s*:\s*")([^"]+)(")/, `$1${next}$3`)
  if (replaced === raw) throw new Error(`could not rewrite the version in ${pkgPath}`)
  writeFileSync(pkgPath, replaced)
}

// ── the number that is already taken in P4D ──────────────────────────────────
// package.json only moves forward once a run has uploaded AND passed QA, so after an upload whose QA failed (or never ran) the repo still says
// the OLD number while P4D already holds a version under the new one, and P4D refuses two builds under one name. The upload is therefore
// remembered here (outside the repo, per game), and the next bump starts from whichever is higher.

const stateFile = gameId => join(homedir(), '.poki-deploy', `uploaded-${gameId}.json`)

const parts = v => { const m = SEMVER.exec(v); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null }
/** a > b for x.y.z (anything else compares as not greater) */
export const isNewer = (a, b) => {
  const x = parts(a), y = parts(b)
  if (!x || !y) return false
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

export const lastUploaded = gameId => {
  try { return JSON.parse(readFileSync(stateFile(gameId), 'utf8')).version ?? null } catch { return null }
}

export const recordUpload = (gameId, version) => {
  try {
    mkdirSync(join(homedir(), '.poki-deploy'), { recursive: true })
    writeFileSync(stateFile(gameId), JSON.stringify({ version, when: new Date().toISOString() }, null, 2))
  } catch { /* the bump falls back to package.json alone */ }
}

/** The version a bump starts from: package.json, or a newer number a previous run already uploaded. */
export const bumpBase = (pkgVersion, gameId) => {
  const taken = lastUploaded(gameId)
  return taken && isNewer(taken, pkgVersion) ? taken : pkgVersion
}
