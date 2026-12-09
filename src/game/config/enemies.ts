export const enemyKinds = ['acolyte_knight', 'candle_mage', 'seal_warden'] as const
export type EnemyKind = typeof enemyKinds[number]

export interface EnemyAttack {
  name: string
  signal: 'blue' | 'red'
  shape: 'sector' | 'slam' | 'bolt'
  windupFrames: number
  recoveryFrames: number
  damage: number
  range: number
  angleDegrees: number
  strikes: number
  intervalFrames: number
  lungeSpeed: number
  lungeFrames: number
  projectileSpeed: number
  projectileRadius: number
  projectileRange: number
}

export interface EnemyTuning {
  name: string
  radius: number
  maxHp: number
  maxPosture: number
  moveSpeed: number
  aggroRange: number
  attackRange: number
  idleFrames: number
  retreatRange: number
  retreatSpeed: number
  retreatFrames: number
  retreatCooldownFrames: number
  parriedFrames: number
  vulnerableFrames: number
  vulnerability: number
  postureRegenDelayFrames: number
  postureRegenPerSecond: number
  attacks: EnemyAttack[]
}

function attack(overrides: Partial<EnemyAttack>): EnemyAttack {
  return {
    name: '横斩', signal: 'blue', shape: 'sector', windupFrames: 24, recoveryFrames: 36,
    damage: 14, range: 44, angleDegrees: 110, strikes: 1, intervalFrames: 1,
    lungeSpeed: 0, lungeFrames: 0, projectileSpeed: 0, projectileRadius: 0, projectileRange: 0,
    ...overrides,
  }
}

export function createEnemyConfig(): Record<EnemyKind, EnemyTuning> {
  const common = {
    radius: 10, moveSpeed: 67, aggroRange: 213, attackRange: 38, idleFrames: 20,
    retreatRange: 0, retreatSpeed: 0, retreatFrames: 0, retreatCooldownFrames: 0,
    parriedFrames: 32, vulnerableFrames: 104, vulnerability: 1.35,
    postureRegenDelayFrames: 180, postureRegenPerSecond: 10,
  }
  return {
    acolyte_knight: {
      ...common, name: '失魂圣堂侍卫', maxHp: 80, maxPosture: 48,
      attacks: [
        attack({ name: '横斩' }),
        attack({ name: '重砸', signal: 'red', shape: 'slam', windupFrames: 44, recoveryFrames: 42, range: 48, damage: 23 }),
      ],
    },
    candle_mage: {
      ...common, name: '游荡烛火学徒', radius: 9, maxHp: 59, maxPosture: 33, moveSpeed: 54,
      attackRange: 142, idleFrames: 45, retreatRange: 35, retreatSpeed: 118, retreatFrames: 17,
      retreatCooldownFrames: 96,
      attacks: [attack({
        name: '蓝光魔弹', shape: 'bolt', windupFrames: 32, recoveryFrames: 34, damage: 11,
        range: 142, projectileSpeed: 112, projectileRadius: 5, projectileRange: 240,
      })],
    },
    seal_warden: {
      ...common, name: '断印守卫', radius: 14, maxHp: 184, maxPosture: 92, moveSpeed: 75,
      aggroRange: 250, attackRange: 48, idleFrames: 28, vulnerableFrames: 122,
      attacks: [
        attack({ name: '二连斩', range: 58, windupFrames: 28, strikes: 2, intervalFrames: 20, recoveryFrames: 38, damage: 17 }),
        attack({
          name: '突刺', signal: 'red', range: 56, angleDegrees: 48, windupFrames: 40,
          lungeSpeed: 245, lungeFrames: 8, recoveryFrames: 48, damage: 28,
        }),
      ],
    },
  }
}

export const WORLD_COMBAT = {
  maxEnemies: 3,
  meleeGapFrames: 24,
  shockRadius: 52,
  shockFrames: 10,
  shockDistance: 13,
  respawnFrames: 65,
}
