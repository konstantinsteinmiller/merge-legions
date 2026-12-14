/**
 * ─── The cinematic trailer's staging plans (roadmap #X1) ───────────────────
 *
 * Every shot's board and, for a fight, its opponent. Shared by `trailer.mjs`
 * (the take) and `calib.mjs` (prints each fight's timeline, so the pre-rolls
 * land the cut on the moment: a black hole, a boss's breath, the last hit).
 *
 * Units are `[family, rank]`; line slot 0 is the front. Each shot uses its own
 * round number so the arena never mistakes one shot's fight for the last one.
 * `power` is the opponent's HP/damage dial (see videoSeam `OpponentPlan`).
 */

const E = (n) => Array.from({ length: n }, () => null)
const bench = (...u) => [...u, ...E(8 - u.length)]

/** A strong veteran line (rank 3-4 mixed) for boss shots. */
const VET = [['stone', 4], ['ember', 4], ['frost', 3], ['sky', 4], ['void', 3]]

export const PLANS = {
  // ── HOOK: the Fire Dragon breathes over a full line ──
  hook: {
    plan: { round: 25, wins: 7, lives: 3, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Fire Dragon', power: 1.0, units: [{ boss: 'fire-dragon', level: 3 }] }
  },

  // ── DRAFT: three cards come off the shop ──
  draft: {
    plan: {
      round: 2, wins: 1, lives: 5, gold: 10, relics: [], bench: E(8), line: [['stone', 1], null, null, null, null],
      offers: [{ unit: ['ember', 1] }, { unit: ['frost', 1] }, { unit: ['sky', 1] }]
    }
  },

  // ── MERGE LADDER: the same family climbing rank 1 → 5, one fusion per shot ──
  // (on bench cell 1, so the NEW UNIT reveal over it sits inside the portrait frame)
  merge1: { plan: { round: 3, wins: 1, lives: 5, gold: 10, relics: [], bench: bench(null, ['ember', 1]), line: E(5), offers: [{ unit: ['ember', 1] }, { unit: ['frost', 1] }, { unit: ['sky', 1] }] } },
  merge2: { plan: { round: 4, wins: 2, lives: 5, gold: 10, relics: [], bench: bench(null, ['ember', 2]), line: E(5), offers: [{ unit: ['ember', 2] }, { unit: ['stone', 1] }, { unit: ['void', 1] }] } },
  merge3: { plan: { round: 6, wins: 3, lives: 5, gold: 10, relics: [], bench: bench(null, ['ember', 3]), line: E(5), offers: [{ unit: ['ember', 3] }, { unit: ['curio', 2] }, { unit: ['sky', 2] }] } },
  merge4: { plan: { round: 8, wins: 4, lives: 5, gold: 10, relics: [], bench: bench(null, ['ember', 4]), line: E(5), offers: [{ unit: ['ember', 4] }, { unit: ['frost', 3] }, { unit: ['void', 3] }] } },

  // ── TRAITS: four of a family + one, so the level-4 effect fires ──
  traitEmber: {
    plan: { round: 9, wins: 4, lives: 5, gold: 0, relics: [], bench: E(8), line: [['ember', 3], ['ember', 3], ['ember', 3], ['ember', 3], ['sky', 2]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['stone', 3], ['wild', 3], ['tide', 3], ['curio', 3], ['frost', 2]] }
  },
  traitFrost: {
    plan: { round: 11, wins: 5, lives: 5, gold: 0, relics: [], bench: E(8), line: [['frost', 3], ['frost', 3], ['frost', 3], ['frost', 3], ['stone', 2]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['ember', 3], ['wild', 3], ['tide', 3], ['curio', 3], ['sky', 2]] }
  },
  traitSky: {
    plan: { round: 12, wins: 5, lives: 5, gold: 0, relics: [], bench: E(8), line: [['stone', 3], ['sky', 3], ['sky', 3], ['sky', 3], ['sky', 3]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['ember', 3], ['wild', 3], ['tide', 3], ['curio', 3], ['frost', 2]] }
  },
  traitVoid: {
    plan: { round: 13, wins: 6, lives: 5, gold: 0, relics: [], bench: E(8), line: [['stone', 3], ['void', 3], ['void', 3], ['void', 3], ['void', 3]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['ember', 3], ['wild', 3], ['tide', 3], ['curio', 3], ['frost', 2]] }
  },
  traitCurio: {
    plan: { round: 14, wins: 6, lives: 5, gold: 0, relics: [], bench: E(8), line: [['stone', 3], ['curio', 3], ['curio', 3], ['curio', 3], ['curio', 3]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['ember', 3], ['wild', 3], ['tide', 3], ['sky', 3], ['frost', 2]] }
  },

  // ── RELICS ──
  relicMeteor: {
    plan: { round: 15, wins: 6, lives: 5, gold: 0, relics: ['meteor'], bench: E(8), line: [['stone', 3], ['ember', 3], ['frost', 3], ['sky', 3], ['void', 2]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['wild', 3], ['tide', 3], ['curio', 3], ['ember', 3], ['frost', 3]] }
  },
  relicWarcry: {
    plan: { round: 16, wins: 6, lives: 5, gold: 0, relics: ['warcry'], bench: E(8), line: [['stone', 3], ['ember', 3], ['frost', 3], ['sky', 3], ['void', 2]], offers: [] },
    opponent: { name: 'Raiders', power: 1.0, units: [['wild', 3], ['tide', 3], ['curio', 3], ['ember', 3], ['frost', 3]] }
  },
  relicRevive: {
    plan: { round: 17, wins: 6, lives: 5, gold: 0, relics: ['reviveGuard'], bench: E(8), line: [['stone', 3], ['ember', 3], ['frost', 3], ['sky', 3], ['void', 2]], offers: [] },
    opponent: { name: 'Raiders', power: 2.2, units: [['wild', 4], ['tide', 4], ['curio', 3], ['ember', 4], ['frost', 3]] }
  },

  // ── THE CLOSE ONE: another player's legion, won on the last hit ──
  pvp: {
    plan: { round: 18, wins: 7, lives: 3, gold: 0, relics: [], bench: E(8), line: [['stone', 4], ['ember', 4], ['ember', 3], ['sky', 4], ['void', 3]], offers: [] },
    opponent: { name: 'Kaito', trophies: 1840, power: Number(process.env.PV_POWER_PVP ?? 0.96), units: [['stone', 4], ['wild', 4], ['frost', 4], ['curio', 3], ['tide', 4]] }
  },
  // ── …and a heart lost on another ──
  loss: {
    plan: { round: 19, wins: 7, lives: 3, gold: 0, relics: [], bench: E(8), line: [['stone', 3], ['ember', 3], ['sky', 3], null, null], offers: [] },
    opponent: { name: 'Mira', trophies: 2210, power: 1.0, units: [['stone', 4], ['wild', 4], ['frost', 4], ['curio', 4], ['tide', 4]] }
  },

  // ── BOSS MONTAGE (half a bar each) ──
  bossSlime: {
    plan: { round: 5, wins: 3, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Slime Tower', power: 1.4, units: [{ walker: 'slime', level: 3 }, { boss: 'slime-tower', level: 2 }, { walker: 'slime', level: 3 }] }
  },
  bossOrc: {
    plan: { round: 10, wins: 5, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Orc Warlord', power: 1.4, units: [{ walker: 'goblin', level: 3 }, { boss: 'orc', level: 2 }, { walker: 'goblin', level: 3 }] }
  },
  bossDragon: {
    plan: { round: 20, wins: 7, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Fire Dragon', power: 1.2, units: [{ boss: 'fire-dragon', level: 3 }] }
  },
  bossTroll: {
    plan: { round: 21, wins: 7, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Cave Troll', power: 1.4, units: [{ walker: 'ogre', level: 3 }, { boss: 'troll', level: 3 }, { walker: 'ogre', level: 3 }] }
  },
  bossWorm: {
    plan: { round: 22, wins: 7, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Sand Worm', power: 1.4, units: [{ boss: 'worm', level: 3 }] }
  },
  bossSilver: {
    plan: { round: 23, wins: 8, lives: 4, gold: 0, relics: [], bench: E(8), line: VET, offers: [] },
    opponent: { name: 'Silver Dragon', power: 1.2, units: [{ boss: 'silver-dragon', level: 3 }] }
  },

  // ── FINALE: a boss goes down ──
  finale: {
    plan: { round: 30, wins: 8, lives: 3, gold: 0, relics: ['meteor'], bench: E(8), line: [['stone', 5], ['ember', 5], ['void', 4], ['sky', 5], ['curio', 4]], offers: [] },
    opponent: { name: 'Silver Dragon', power: Number(process.env.PV_POWER_FINALE ?? 1.0), units: [{ boss: 'silver-dragon', level: 4 }] }
  },

  // ── THE CROWN: the tenth win ──
  crown: {
    plan: { round: 31, wins: 9, lives: 2, gold: 0, relics: [], bench: E(8), line: [['stone', 5], ['ember', 5], ['void', 4], ['sky', 5], ['curio', 4]], offers: [] },
    opponent: { name: 'Ren', trophies: 2400, power: 0.5, units: [['stone', 3], ['wild', 3], ['frost', 3], null, null] }
  }
}
