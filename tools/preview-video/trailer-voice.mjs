/**
 * ─── Trailer narration (roadmap #X1) ──────────────────────────────────────
 *
 *   node tools/preview-video/trailer-voice.mjs [--voice adam|brian|george|all] [--force]
 *
 * Speaks every line of `scenarios/_trailer-script.mjs` with ElevenLabs into
 * trailer/voice/<voice>/<id>.mp3. A take is cached by its text + voice + settings
 * (trailer/voice/<voice>/manifest.json), so a re-run only pays for lines that
 * changed. The key comes from ELEVENLABS_API_KEY or the git-ignored
 * .env.voice.local; it is never printed.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINES } from './scenarios/_trailer-script.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

export const VOICES = {
  adam: { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam (dominant, firm, American)' },
  brian: { id: 'nPczCjzI2devNBz1zQrb', label: 'Brian (deep, resonant, American)' },
  george: { id: 'JBFqnCBsd6RMkjVDRZzb', label: 'George (warm storyteller, British)' }
}
export const DEFAULT_VOICE = 'adam'
const MODEL = 'eleven_multilingual_v2'
// Emphatic: lower stability and a strong style lift give a trailer read.
const SETTINGS = { stability: 0.32, similarity_boost: 0.8, style: 0.65, use_speaker_boost: true }

const key = () => {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim()
  const f = join(ROOT, '.env.voice.local')
  const m = existsSync(f) && readFileSync(f, 'utf8').match(/^ELEVENLABS_API_KEY=(.+)$/m)
  if (!m) throw new Error('No ELEVENLABS_API_KEY (environment or .env.voice.local).')
  return m[1].trim()
}

const speak = async (voiceId, text) => {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key(), 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: SETTINGS })
  })
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return Buffer.from(await r.arrayBuffer())
}

export const voiceDir = (voice) => join(ROOT, 'trailer', 'voice', voice)

const run = async () => {
  const args = process.argv.slice(2)
  const pick = args.includes('--voice') ? args[args.indexOf('--voice') + 1] : DEFAULT_VOICE
  const force = args.includes('--force')
  const voices = pick === 'all' ? Object.keys(VOICES) : [pick]
  let chars = 0
  for (const v of voices) {
    const voice = VOICES[v]
    if (!voice) throw new Error(`Unknown voice "${v}" (${Object.keys(VOICES).join(', ')}, all)`)
    const dir = voiceDir(v)
    mkdirSync(dir, { recursive: true })
    const manifestPath = join(dir, 'manifest.json')
    const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
    for (const [, id, text] of LINES) {
      const hash = createHash('sha1').update(JSON.stringify([voice.id, MODEL, SETTINGS, text])).digest('hex').slice(0, 12)
      const file = join(dir, `${id}.mp3`)
      if (!force && manifest[id] === hash && existsSync(file)) continue
      writeFileSync(file, await speak(voice.id, text))
      manifest[id] = hash
      chars += text.length
      console.log(`[voice] ${v}/${id}.mp3  "${text}"`)
    }
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  }
  console.log(`[voice] done — ${chars} characters spoken this run`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().catch((e) => { console.error(e.message); process.exit(1) })
}
