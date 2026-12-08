export const PALETTE = {
  // Void & cathedral stone (deliberately low-contrast, low-saturation dark obsidian/plum)
  voidBg: '#0b0910',
  stoneDarkest: '#120f1a',
  stoneDark: '#171322',
  stoneMid: '#1d1829',
  stoneLight: '#241e32',
  stoneHighlight: '#2f2740',
  mortar: '#0f0c16',
  wallShadow: '#0d0a14',
  wallBase: '#211b2e',
  wallTrim: '#342b47',
  wallCap: '#463a5c',
  ritualFaint: '#282038',
  ritualLine: '#352b48',
  ritualGlow: '#4d3c69',

  // Candlelight & gothic gold (perimeter accents only)
  candleCore: '#fff0c4',
  candleMid: '#f2a65a',
  candleGlow: '#8a3d3b',
  antiqueGold: '#c9a66b',
  tarnishedGold: '#7d6342',

  // High-contrast combat signals (PRD hard rule: Cold Blue = Parryable, Crimson = Dodge-only)
  signalBlueCore: '#e2f7ff',
  signalBlue: '#66c2ff',
  signalBlueDeep: '#2b7bd6',
  signalRedCore: '#ffd6e2',
  signalRed: '#ff4f79',
  signalRedDeep: '#9e1c46',

  // Elemental signatures
  elements: {
    fire: { core: '#fff2be', main: '#ff964f', deep: '#d13d2e' },
    frost: { core: '#effdff', main: '#82ddff', deep: '#3b8ec4' },
    lightning: { core: '#ffffff', main: '#e6b3ff', deep: '#9752e6' },
  },

  // Weapon & combat VFX
  swordCore: '#f8f2ff',
  swordMain: '#d4b8ff',
  swordDeep: '#7f5ab5',
  staffCore: '#eefaff',
  staffMain: '#9ec4ff',
  staffDeep: '#5668c4',
  chargeAura: '#f2a8ff',
  parryPerfect: '#c4f5ff',
  parryGuard: '#6a8796',
  dodgeCyan: '#8ff0f5',
  instantCyan: '#7ee0ff',
  reflectTeal: '#88fce8',
  echoAmber: '#ffb27d',
  shadowViolet: '#b282f2',
  crimsonHeal: '#ff6e91',

  // Boss Phase 2 corruption
  zoneCore: '#d99eff',
  zoneMain: '#9a4ee0',
  zoneDeep: '#4c1e75',
  bossShadowRim: '#ff70a0',
  bossPhase2Glow: '#f25790',
} as const
