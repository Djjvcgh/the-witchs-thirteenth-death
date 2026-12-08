import { createArsenal } from './arsenal'
import { createBossConfig } from './boss'
import type { BossMode } from './boss'
import { createRunConfig } from './run'

export const TICK_HZ = 60
export const MAX_CATCH_UP_TICKS = 8

export type ViewWidth = 480 | 640

export function createConfig() {
  return {
    arena: { viewportWidth: 480 as ViewWidth, sizeRatio: 1.4 },
    camera: { enemyWeight: 0.22, followRate: 9 },
    player: { moveSpeed: 108, radius: 8, maxHp: 100, maxStamina: 100, maxMp: 60 },
    stamina: { regenPerSecond: 16, regenDelayFrames: 60 },
    input: { bufferFrames: 7 },
    ...createArsenal(),
    run: createRunConfig(),
    dodge: {
      frames: 16, speed: 265, staminaCost: 22,
      invulnerableStart: 1, invulnerableFrames: 10, perfectStart: 2, perfectFrames: 6, mpGain: 8,
    },
    potion: { charges: 2, healFraction: 0.38, windupFrames: 42, activeFrames: 3, recoveryFrames: 16, moveScale: 0.22 },
    enemy: createBossConfig(),
    impact: {
      attack: { hitstopFrames: 3, knockbackDistance: 5, shakePixels: 1 },
      charge: { hitstopFrames: 6, knockbackDistance: 14, shakePixels: 3 },
      magic: { hitstopFrames: 4, knockbackDistance: 7, shakePixels: 2 },
      parry: { hitstopFrames: 6, knockbackDistance: 9, shakePixels: 4 },
      dodge: { hitstopFrames: 2, knockbackDistance: 0, shakePixels: 1 },
      received: { hitstopFrames: 5, knockbackDistance: 12, shakePixels: 4 },
    },
    feedback: { knockbackFrames: 6, shakeFrames: 12, flashFrames: 14, noticeFrames: 78 },
    debug: { shapes: false, states: false, invincible: false, enemyPaused: false, enemyMode: 'auto' as BossMode, keepAtDeathCap: false },
  }
}

export type GameConfig = ReturnType<typeof createConfig>
