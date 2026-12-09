import { defeatRewards, rewards } from '../config/exploration'
import type { Build } from './build'
import type { SaveData } from './save-data'

function add<T>(items: readonly T[], item?: T): readonly T[] {
  return item === undefined || items.includes(item) ? items : [...items, item]
}

export function claimReward(save: SaveData, id: string): SaveData {
  const reward = rewards[id]
  if (!reward || save.collectedItems.includes(id)) return save
  return {
    ...save,
    collectedItems: [...save.collectedItems, id],
    unlockedWeapons: add(save.unlockedWeapons, reward.weapon),
    unlockedSpells: add(save.unlockedSpells, reward.spell),
    unlockedEngravings: add(save.unlockedEngravings, reward.engraving),
    engravingSlots: Math.max(save.engravingSlots, reward.slots ?? 0),
    purificationCharges: Math.min(Number.MAX_SAFE_INTEGER, save.purificationCharges + (reward.purification ?? 0)),
  }
}

export function claimDefeatReward(save: SaveData, id: string): SaveData {
  return Object.hasOwn(defeatRewards, id) ? claimReward(save, defeatRewards[id]) : save
}

type Unlocks = Pick<SaveData, 'unlockedWeapons' | 'unlockedSpells' | 'unlockedEngravings' | 'engravingSlots'>

export function savedBuild(unlocks: Unlocks, build?: Build): Build {
  const engravings = [...new Set(build?.engravings)].filter((id) => unlocks.unlockedEngravings.includes(id))
    .slice(0, unlocks.engravingSlots)
  return {
    weapon: build && unlocks.unlockedWeapons.includes(build.weapon) ? build.weapon : unlocks.unlockedWeapons[0],
    spell: build && unlocks.unlockedSpells.includes(build.spell) ? build.spell : unlocks.unlockedSpells[0],
    engravings,
    mutations: engravings.filter((id) => build?.mutations?.includes(id)),
  }
}

export function canEquip(unlocks: Unlocks, build: Build): boolean {
  return unlocks.unlockedWeapons.includes(build.weapon) && unlocks.unlockedSpells.includes(build.spell)
    && new Set(build.engravings).size === build.engravings.length && build.engravings.length <= unlocks.engravingSlots
    && build.engravings.every((id) => unlocks.unlockedEngravings.includes(id))
    && (build.mutations ?? []).every((id) => build.engravings.includes(id))
}
