import { ENGRAVING_SLOTS } from '../config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'
import { deathMarkStats } from './death-marks'

export interface Build {
  weapon: WeaponId
  spell: SpellId
  engravings: readonly EngravingId[]
  mutations?: readonly EngravingId[]
}

export const defaultBuild: Build = { weapon: 'sword', spell: 'fire', engravings: ['thunder'] }

export function normalizeBuild(build: Build): Build {
  const engravings = [...new Set(build.engravings)].slice(0, ENGRAVING_SLOTS)
  const mutations = engravings.filter((id) => build.mutations?.includes(id))
  return { weapon: build.weapon, spell: build.spell, engravings, ...(mutations.length ? { mutations } : {}) }
}

export function crimsonBerserk(build: Build, hp: number, marks: number, config: GameConfig, maxHp = deathMarkStats(marks, config).maxHp): boolean {
  const { berserkHpRatio, berserkDeathMarks } = config.engravings.crimson
  return build.weapon === 'sword' && build.engravings.includes('crimson') && !build.mutations?.includes('crimson')
    && (marks >= berserkDeathMarks || hp < maxHp * berserkHpRatio)
}

export function spellCost(weapon: WeaponId, config: GameConfig): number {
  const multiplier = weapon === 'staff' ? config.weapons.staff.mpScale : 1
  return Math.min(config.player.maxMp, Math.ceil(config.magic.mpCost * multiplier))
}
