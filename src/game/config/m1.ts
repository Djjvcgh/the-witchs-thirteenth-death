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
    attack: { radius: 45, angleDegrees: 100, damage: 12 },
    charge: { holdFrames: 32, radius: 64, angleDegrees: 110, damage: 28, staminaCost: 30, postureDamage: 22 },
    dodge: { frames: 12, speed: 265, staminaCost: 22 },
    parry: { frames: 13, radius: 56, angleDegrees: 116, failureCost: 18, staminaGain: 32, postureDamage: 34 },
    magic: { mpCost: 20 },
    enemy: { radius: 13, maxHp: 180, maxPosture: 100, idleFrames: 55, previewFrames: 12 },
    blue: { windupFrames: 45, radius: 62, angleDegrees: 105, damage: 22 },
    red: { windupFrames: 65, radius: 55, damage: 40 },
    feedback: { actionFrames: 14, noticeFrames: 78 },
    debug: { shapes: false, states: false, invincible: false, enemyPaused: false, enemyMode: 'alternate' as EnemyMode },
  }
}

export type GameConfig = ReturnType<typeof createConfig>
