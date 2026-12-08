export const bossMoves = {
  arc: { name: '月弧斩', signal: 'blue' },
  volley: { name: '星屑连射', signal: 'blue' },
  dash: { name: '瞬步突刺', signal: 'blue' },
  cleave: { name: '迟暮之刃', signal: 'red' },
  chant: { name: '禁忌咏唱', signal: 'red' },
} as const

export type BossMove = keyof typeof bossMoves
export type BossMode = 'auto' | BossMove
export const bossMoveIds = Object.keys(bossMoves) as BossMove[]

export const phaseTwoAttacks = {
  shadow: { name: '残影追斩', signal: 'red' },
  zone: { name: '侵蚀禁区', signal: 'red' },
} as const

export function createBossConfig() {
  return {
    radius: 13, maxHp: 300, maxPosture: 100, idleFrames: 44, moveSpeed: 88, approachDistance: 46,
    pressureDistance: 88, pressureIdleFrames: 32, parriedFrames: 42, vulnerableFrames: 162, vulnerability: 1.5,
    near: { arc: 27, volley: 23, dash: 22, cleave: 16, chant: 12 },
    far: { arc: 0, volley: 47, dash: 47, cleave: 0, chant: 6 },
    phaseTwo: {
      thresholdPercent: 50, transitionFrames: 72,
      combo: { windupFrames: 48, recoveryFrames: 58 },
      shadow: { delayFrames: 28, radius: 53, angleDegrees: 122, damage: 14 },
      zone: { durationFrames: 210, intervalFrames: 36, radius: 72, damage: 7 },
    },
    moves: {
      arc: { windupFrames: 37, activeFrames: 6, recoveryFrames: 34, radius: 64, angleDegrees: 116, damage: 22 },
      volley: { windupFrames: 43, trackingRatio: 0.85, leadRatio: 0.9, recoveryFrames: 36, shots: 3, intervalFrames: 11, radius: 5, range: 520, speed: 370, damage: 20 },
      dash: { windupFrames: 30, trackingRatio: 0.6, activeFrames: 25, recoveryFrames: 42, radius: 31, angleDegrees: 120, damage: 24, speed: 415 },
      cleave: { windupFrames: 68, activeFrames: 8, recoveryFrames: 48, radius: 76, angleDegrees: 148, damage: 39 },
      chant: { windupFrames: 61, activeFrames: 8, recoveryFrames: 50, radius: 102, damage: 42 },
    },
  }
}
