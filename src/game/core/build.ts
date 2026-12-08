import { ENGRAVING_SLOTS } from '../config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'

export interface Build {
  weapon: WeaponId
  spell: SpellId
  engravings: readonly EngravingId[]
}

export const defaultBuild: Build = { weapon: 'sword', spell: 'fire', engravings: ['thunder'] }

export function normalizeBuild(build: Build): Build {
  return { ...build, engravings: [...new Set(build.engravings)].slice(0, ENGRAVING_SLOTS) }
}

export function spellCost(weapon: WeaponId, config: GameConfig): number {
  const multiplier = weapon === 'staff' ? config.weapons.staff.mpScale : 1
  return Math.min(config.player.maxMp, Math.ceil(config.magic.mpCost * multiplier))
}
