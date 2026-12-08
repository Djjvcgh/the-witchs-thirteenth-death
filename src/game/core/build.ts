import { ENGRAVING_SLOTS } from '../config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'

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

export function engravingTuning<K extends EngravingId>(id: K, build: Build, config: GameConfig): GameConfig['engravings'][K] {
  const tuning: GameConfig['engravings'] = build.mutations?.includes(id) ? config.mutations : config.engravings
  return tuning[id]
}

export function spellCost(weapon: WeaponId, config: GameConfig, build?: Build): number {
  const multiplier = weapon === 'staff' ? config.weapons.staff.mpScale : 1
  const extraCost = build?.mutations?.includes('mana') ? config.mutations.mana.extraMpCost : 0
  return Math.min(config.player.maxMp, Math.ceil(config.magic.mpCost * multiplier) + extraCost)
}
