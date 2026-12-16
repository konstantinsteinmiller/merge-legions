// Runs in page: returns procedurally painted, visible elements with their component file.
window.__census = (minArea = 120) => {
  const out = []
  const vw = innerWidth, vh = innerHeight
  const compOf = (el) => {
    let n = el
    while (n && !n.__vueParentComponent) n = n.parentElement
    const f = n?.__vueParentComponent?.type?.__file || ''
    return f.replace(/.*\/src\//, 'src/')
  }
  const kinds = (cs) => {
    const k = []
    const bi = cs.backgroundImage || ''
    const hasUrl = bi.includes('url(')
    if (/gradient\(/.test(bi) && !hasUrl) k.push('gradient')
    if (hasUrl) k.push('ART')
    if (cs.borderImageSource && cs.borderImageSource !== 'none') k.push('ART')
    if (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) k.push('fill')
    const bw = ['Top','Right','Bottom','Left'].some((s) => parseFloat(cs['border' + s + 'Width']) > 0.5 && !/rgba\(0, 0, 0, 0\)/.test(cs['border' + s + 'Color']))
    if (bw && !(cs.borderImageSource && cs.borderImageSource !== 'none')) k.push('border')
    if (cs.boxShadow && cs.boxShadow !== 'none') k.push('shadow')
    if (cs.clipPath && cs.clipPath !== 'none') k.push('clip')
    if (cs.maskImage && cs.maskImage !== 'none' && !cs.maskImage.includes('url(')) k.push('mask')
    return k
  }
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.f-perf, .vc-hide')) continue
    const tag = el.tagName.toLowerCase()
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue
    const cls = (typeof el.className === 'string' ? el.className : el.className?.baseVal || '').trim().split(/\s+/)[0] || tag
    const file = compOf(el)
    const add = (pseudo, k) => {
      if (!k.length) return
      if (tag === 'svg' || el.closest('svg')) k = k.concat('svg')
      const area = r.width * r.height
      if (area < minArea) return
      out.push({ file, cls: cls + (pseudo || ''), kinds: k, x: r.x, y: r.y, w: r.width, h: r.height, tag })
    }
    if (tag === 'svg') add('', ['svg'])
    else if (tag === 'img' || tag === 'canvas') add('', [tag === 'img' ? 'ART' : 'canvas'])
    else add('', kinds(cs))
    for (const p of ['::before', '::after']) {
      const ps = getComputedStyle(el, p)
      if (!ps.content || ps.content === 'none' || ps.display === 'none') continue
      add(p, kinds(ps))
    }
  }
  return out
}
