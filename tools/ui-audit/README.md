# UI paint audit (roadmap #15)

Finds UI that is still drawn in CSS/SVG instead of painted Rune Forge parts.
Stages every game state through the DEV seam `window.__video`, screenshots it,
and runs `census.js` in the page: every visible element (and its pseudo
elements) with CSS-drawn paint and no painted image behind it, mapped to its
Vue component. Output: `out/shots/*.png` + `out/census-*.json`.

```sh
pnpm dev --port 5317 --strictPort          # check the served <title> is Merge Legions
node tools/ui-audit/capture.mjs main       # shop, meta menus, options, reveal, battle, recap, run end (phone + desktop)
node tools/ui-audit/capture.mjs win        # crowned run end
node tools/ui-audit/capture2.mjs           # loader, garrison, lessons, league tip, drag/sell zone, intro
```

Set `UI_AUDIT_URL` for another port. Judge every hit by eye: painted parts
with a CSS fallback (border-image over a gradient) show up as false
positives. Results go to `ui-todo.md` and `reports/ui-audit/index.html`.
