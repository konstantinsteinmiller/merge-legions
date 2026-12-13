// Shared clauses for the Rune Forge creature sheets (#6 family lines, #10 enemies).

export const STYLE = (colours, gear = 'Armour and gear are polished BRONZE (highlights #e0a456, shadows #6a4418) with small glowing CYAN rune lines (#5fe6ff) and faceted blue gems.', view = 'three-quarter front view facing the viewer') =>
  `STYLE — "Rune Forge": cute, chunky, readable creatures for a merge auto-battler mobile game, ${view}, thick dark outlines (#141a26), soft hand-painted shading with one bright highlight, saturated colours (${colours}). ${gear} Premium hand-painted mobile game art. Full body, no ground, no shadow, no background disc, no pedestal.`

export const GROUND = `BACKGROUND: one flat pure magenta (#FF00FF) everywhere around the creatures — the same single magenta in every part of the picture, no tiles, no bands, no gradient, no frame, no grid lines, no dividers. Every creature stands alone, well apart from the others and from the picture edges, with wide magenta gaps. Crisp edges, nothing glows or fades into the magenta. NO text, NO letters, NO numbers, NO captions, NO labels anywhere in the picture.`

/** A clean cols×rows sheet on a W×H picture: thin cleared lines between the
 *  cells, and every blob inside one cell joined into one element. */
export const gridCut = (cols, rows, W = 1024, H = 1024) => {
  const cw = W / cols, ch = H / rows
  return {
    dilate: 1,
    clearRects: [
      ...Array.from({ length: cols - 1 }, (_, k) => [Math.round((k + 1) * cw) - 6, 0, Math.round((k + 1) * cw) + 6, H]),
      ...Array.from({ length: rows - 1 }, (_, k) => [0, Math.round((k + 1) * ch) - 6, W, Math.round((k + 1) * ch) + 6])
    ],
    joinRects: Array.from({ length: cols * rows }, (_, i) => [Math.round((i % cols) * cw), Math.round(Math.floor(i / cols) * ch), Math.round(((i % cols) + 1) * cw), Math.round((Math.floor(i / cols) + 1) * ch)])
  }
}
