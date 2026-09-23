# Merge Legions

Draft elementals, merge twins into mightier forms, set your battle line — and out-merge other
commanders' legions. An async-PvP auto-battler roguelite for web portals, mobile portrait first.

- **Design:** [`GDD.md`](GDD.md) · **Build plan / resume point:** [`game-implementation-plan.md`](game-implementation-plan.md)
- **Art style (the reference for every art task):** [`art-style.md`](art-style.md)
- **Store copy:** [`description.md`](description.md)
- **Ghost service + leaderboard Worker:** [`worker/SETUP.md`](worker/SETUP.md)
- **Background painting prompts:** `pnpm art:prompts` → `art-sheets/PROMPTS-LEGIONS-BACKGROUNDS.md`
- **Logo:** `node scripts/logo/build-logo.mjs` (see `art-sheets/PROMPT-LEGIONS-LOGO.md` for a painted master)

```
pnpm dev                      # the game at /
pnpm test                     # vitest (tests/legion/** is the Merge Legions suite)
pnpm build:<platform>         # crazy-web, poki, playgama, gamepix, gamemonetize, yandex, itch, glitch, …
```

Dev-only benches: `/#/legion-arena-lab` (any two lines through the real battle renderer),
`/#/legion-lessons-lab` (every wordless lesson and reveal), `/#/art-sheets`, `/#/playground`.

Built on the Merge Idle War stack (platform builds, SaveManager, ads, i18n in 21 locales, the art
pipeline); that game's wave-battler code remains in the tree as a dormant reference.
