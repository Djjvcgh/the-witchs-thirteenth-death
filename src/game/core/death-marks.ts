import type { GameConfig } from '../config/combat'
import { MAX_DEATH_MARKS } from '../config/run'

export function clampDeathMarks(marks: number): number {
  return Math.min(MAX_DEATH_MARKS, Math.max(0, Math.trunc(marks)))
}

export function deathMarkStats(marks: number, config: GameConfig) {
  const damageBonusPercent = marks * config.run.damageGainPercent
  return {
    maxHp: Math.max(1, config.player.maxHp * (100 - marks * config.run.hpLossPercent) / 100),
    damageBonusPercent,
    damageScale: 1 + damageBonusPercent / 100,
  }
}
