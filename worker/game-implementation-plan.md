- 2026-09-24 — (main) Worker DEPLOYED: merge-legions-leaderboard.rodent-race.workers.dev, new D1
  9a83abf8-… (MIW's DB untouched), schema + ghost migration applied, smoke-tested and wiped; `.env`
  VITE_LEADERBOARD_URL / VITE_GHOST_URL restored (Poki / Yandex / Playgama stay blank). Verified on a
  production build: CSP connect-src carries the origin, a first-round win POSTs /score → 200, 0 errors.
  Skills harvested: art-generation-pipeline, web-game-performance-optimize, new-web-game-playbook,
  leaderboard-badge, casual-game-onboarding-player-optimization.
