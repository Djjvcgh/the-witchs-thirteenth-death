export const TICK_HZ = 60
export const MAX_CATCH_UP_TICKS = 8

export const enemyMoveNames = {
  blue: '冷蓝斩击 · 可弹反',
  red: '绯红震击 · 仅可闪避',
} as const

export type EnemyMove = keyof typeof enemyMoveNames
export type EnemyMode = 'alternate' | EnemyMove
export type ViewWidth = 480 | 640

export function createConfig() {
  return {
    arena: { viewportWidth: 480 as ViewWidth, sizeRatio: 1.4 },
    camera: { enemyWeight: 0.22, followRate: 9 },
    player: { moveSpeed: 108, radius: 8, maxHp: 100, maxStamina: 100, maxMp: 60 },
    stamina: { regenPerSecond: 16, regenDelayFrames: 60 },
    input: { bufferFrames: 7 },
    attack: {
      windupFrames: 5, activeFrames: 4, recoveryFrames: 18, moveScale: 0.45, cancelFrom: 0.5,
      radius: 45, angleDegrees: 100, damage: 12,
    },
    charge: {
      holdFrames: 27, windupFrames: 7, activeFrames: 5, recoveryFrames: 24, moveScale: 0.3,
      radius: 64, angleDegrees: 110, damage: 28, staminaCost: 30, postureDamage: 28,
    },
    dodge: {
      frames: 16, speed: 265, staminaCost: 22,
      invulnerableStart: 1, invulnerableFrames: 10, perfectStart: 2, perfectFrames: 6, mpGain: 8,
    },
    parry: {
      windupFrames: 2, activeFrames: 7, recoveryFrames: 12, moveScale: 0.35, perfectStart: 0, perfectFrames: 7,
      radius: 56, angleDegrees: 116, failureCost: 18, staminaGain: 32, mpGain: 26, postureDamage: 40,
    },
    magic: {
      windupFrames: 24, activeFrames: 4, recoveryFrames: 22, moveScale: 0.3,
      mpCost: 20, radius: 114, angleDegrees: 62, damage: 22, instantFrames: 150,
    },
    potion: { charges: 2, healFraction: 0.38, windupFrames: 42, activeFrames: 3, recoveryFrames: 16, moveScale: 0.22 },
    enemy: {
      radius: 13, maxHp: 180, maxPosture: 100, idleFrames: 55, previewFrames: 12,
      parriedFrames: 42, vulnerableFrames: 162, vulnerability: 1.5,
    },
    blue: { windupFrames: 45, radius: 62, angleDegrees: 105, damage: 22 },
    red: { windupFrames: 65, radius: 55, damage: 40 },
    impact: {
      attack: { hitstopFrames: 3, knockbackDistance: 5, shakePixels: 1 },
      charge: { hitstopFrames: 6, knockbackDistance: 14, shakePixels: 3 },
      magic: { hitstopFrames: 4, knockbackDistance: 7, shakePixels: 2 },
      parry: { hitstopFrames: 6, knockbackDistance: 9, shakePixels: 4 },
      dodge: { hitstopFrames: 2, knockbackDistance: 0, shakePixels: 1 },
      received: { hitstopFrames: 5, knockbackDistance: 12, shakePixels: 4 },
    },
    feedback: { knockbackFrames: 6, shakeFrames: 12, flashFrames: 14, noticeFrames: 78 },
    debug: { shapes: false, states: false, invincible: false, enemyPaused: false, enemyMode: 'alternate' as EnemyMode },
  }
}

export type GameConfig = ReturnType<typeof createConfig>
