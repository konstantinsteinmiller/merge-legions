// #playtest-flaws report: reads the three playtester reports (desktop · phone ·
// tablet, landscape, rounds 1–5) and renders one page. Screenshots are copied
// next to it so the report survives the scratch folder.
//   node reports/playtest-flaws/build.mjs <scratch playtest dir>
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const src = process.argv[2]
if (!src) throw new Error('usage: build.mjs <playtest dir>')
const DEVICES = ['desktop', 'phone', 'tablet']
const synth = fs.existsSync(path.join(here, 'synthesis.json')) ? JSON.parse(fs.readFileSync(path.join(here, 'synthesis.json'), 'utf8')) : null

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const sev = (s) => `<span class="sev sev-${esc(s)}">${esc(s)}</span>`
const shots = path.join(here, 'shots')
fs.mkdirSync(shots, { recursive: true })
const shot = (dev, f) => {
  if (!f) return ''
  const from = path.join(src, dev, f)
  if (!fs.existsSync(from)) return ''
  const to = `${dev}-${path.basename(f)}`
  fs.copyFileSync(from, path.join(shots, to))
  return `<a href="shots/${to}" target="_blank"><img loading="lazy" src="shots/${to}" alt=""></a>`
}

const reports = {}
for (const d of DEVICES) {
  const f = path.join(src, d, 'report.json')
  if (fs.existsSync(f)) reports[d] = JSON.parse(fs.readFileSync(f, 'utf8'))
}

let body = ''
if (synth) {
  body += `<section class="synth"><h2>What to fix first</h2><p class="lead">${esc(synth.lead)}</p><ol>`
  for (const it of synth.top) body += `<li><b>${esc(it.title)}</b> ${sev(it.severity)} <span class="who">${esc(it.seenBy)}</span><br>${esc(it.why)}<br><i>Fix:</i> ${esc(it.fix)}</li>`
  body += `</ol>${synth.limits ? `<p class="limits"><b>Limits of this evidence:</b> ${esc(synth.limits)}</p>` : ''}</section>`
}

body += '<section><h2>Pacing at a glance</h2><table class="pace"><tr><th>device</th><th>verdict</th>'
for (let r = 1; r <= 5; r++) body += `<th>R${r} shop / battle</th>`
body += '<th>total</th></tr>'
for (const d of DEVICES) {
  const rep = reports[d]
  if (!rep) { body += `<tr><td>${d}</td><td colspan="7">no report</td></tr>`; continue }
  body += `<tr><td><b>${d}</b><br><small>${esc(rep.viewport)}</small></td><td>${esc(rep.pacing?.verdict)}</td>`
  for (let r = 1; r <= 5; r++) {
    const x = (rep.rounds || []).find((y) => y.round === r)
    body += x ? `<td class="f-${esc(x.feeling?.split(' ')[0])}">${Math.round(x.shopSecs)}s / ${Math.round(x.battleSecs)}s<br><small>${esc(x.outcome)} · ${esc(x.feeling)}</small></td>` : '<td>—</td>'
  }
  body += `<td>${Math.round(rep.totalSecs || 0)}s</td></tr>`
}
body += '</table></section>'

for (const d of DEVICES) {
  const rep = reports[d]
  if (!rep) continue
  body += `<section class="dev"><h2>${d} <small>${esc(rep.viewport)}</small></h2>`
  body += `<p><b>Pacing: ${esc(rep.pacing?.verdict)}</b> — ${esc(rep.pacing?.why)}</p>`
  body += '<h3>Rounds</h3><div class="rounds">'
  for (const x of rep.rounds || []) body += `<div class="round"><b>Round ${x.round}</b> · ${esc(x.outcome)} · ${esc(x.feeling)}<br><small>shop ${Math.round(x.shopSecs)} s · battle ${Math.round(x.battleSecs)} s</small><p>${esc(x.whatIDid)}</p><p class="note">${esc(x.notes)}</p></div>`
  body += '</div>'
  const list = (title, items, withSev = true) => {
    if (!items?.length) return ''
    let h = `<h3>${title}</h3><div class="flaws">`
    for (const f of items) h += `<div class="flaw">${shot(d, f.screenshot)}<div><b>${esc(f.where ? f.where + ': ' : '')}${esc(f.flaw ?? f.moment)}</b> ${withSev && f.severity ? sev(f.severity) : ''}<p>${esc(f.suggestion ?? f.why ?? f['why a casual player would quit here'])}</p></div></div>`
    return h + '</div>'
  }
  body += list('Onboarding flaws', rep.onboardingFlaws)
  body += list('Other flaws', rep.otherFlaws)
  body += list('Drop-off risk', rep.dropOffRisk, false)
  if (rep.bestMoments?.length) body += `<h3>Best moments</h3><ul>${rep.bestMoments.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`
  if (rep.sharpness?.length) body += `<p class="sharp">Sharpness: ${rep.sharpness.map((s) => `${esc(s.file)} ${esc(s.verdict)}`).join(' · ')}</p>`
  body += '</section>'
}

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Merge Legions — first-time playtest, rounds 1–5</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{font:15px/1.5 system-ui,sans-serif;background:#10141f;color:#e6e9f2;margin:0;padding:24px 32px;max-width:1280px}
h1{margin:0 0 4px}h2{border-bottom:1px solid #2b3550;padding-bottom:6px;margin-top:36px}h3{margin:22px 0 8px;color:#ffd77a}
.sub{color:#8f9bb8}small{color:#8f9bb8}.lead{font-size:17px}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #2b3550;padding:6px 8px;vertical-align:top;text-align:left}th{background:#18203a}
.sev{font-size:12px;padding:1px 7px;border-radius:9px;margin-left:4px}.sev-high{background:#8a1f2b}.sev-medium{background:#7a5a12}.sev-low{background:#264a34}
.rounds{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}.round{background:#161d31;border-radius:8px;padding:10px}.round p{margin:6px 0 0}.note{color:#b9c3dc}
.flaws{display:flex;flex-direction:column;gap:12px}.flaw{display:grid;grid-template-columns:320px 1fr;gap:14px;background:#161d31;border-radius:8px;padding:10px}
.flaw img{width:100%;border-radius:6px;display:block}.flaw p{margin:4px 0}.synth ol li{margin-bottom:12px}.who{color:#8fd3ff;font-size:13px}
.f-bored{background:#3a2a14}.f-confused{background:#3a1d26}.f-good{background:#173222}.limits{color:#b9c3dc}.sharp{color:#8f9bb8;font-size:13px}
</style></head><body><h1>Merge Legions — first-time playtest, rounds 1–5</h1>
<p class="sub">#playtest-flaws · 3 AI playtesters (desktop 1366×768, phone 844×390 @3, tablet 1180×820 @2), all landscape, fresh saves, production build, ${new Date().toISOString().slice(0, 10)}. AI testers judge clarity and pacing; fun, music and feel need real players.</p>
${body}</body></html>`
fs.writeFileSync(path.join(here, 'index.html'), html)
console.log('wrote', path.join(here, 'index.html'), Object.keys(reports))
