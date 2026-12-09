import type { GameConfig } from '../config/combat'
import { MAX_DEATH_MARKS } from '../config/run'
import type { soulRules } from '../config/exploration'
import type { CombatState } from './combat'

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

export function explorationSoul(marks: number, mutations: number, baseHp: number, rules: typeof soulRules) {
  const occupied = mutations * rules.cracksPerMutation
  const effectiveCracks = Math.min(MAX_DEATH_MARKS, Math.max(marks, occupied))
  const foldedCracks = effectiveCracks - marks
  const hpPercent = Math.max(rules.minHpPercent, 100 - effectiveCracks * rules.hpLossPercent)
  return { occupied, effectiveCracks, foldedCracks, hpPercent, maxHp: Math.max(1, baseHp * hpPercent / 100) }
}

export function combatStats(state: Pick<CombatState, 'deathMarks' | 'build' | 'soulRules'>, config: GameConfig) {
  if (!state.soulRules) return deathMarkStats(state.deathMarks, config)
  const { maxHp } = explorationSoul(state.deathMarks, state.build.mutations?.length ?? 0, config.player.maxHp, state.soulRules)
  return { maxHp, damageBonusPercent: 0, damageScale: 1 }
}
