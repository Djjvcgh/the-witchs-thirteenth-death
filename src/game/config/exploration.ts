import type { EngravingId, SpellId, WeaponId } from './arsenal'

export const soulRules = {
  hpLossPercent: 3,
  minHpPercent: 64,
  cracksPerMutation: 2,
  ferryFadeFrames: 24,
}

export interface UnlockReward {
  weapon?: WeaponId
  spell?: SpellId
  engraving?: EngravingId
  slots?: number
  purification?: number
  message: string
}

export const rewards: Record<string, UnlockReward> = {
  'gallery-relic': { engraving: 'shadow', message: '获得刻印「残影」' },
  'courtyard-frost': { spell: 'frost', message: '领悟魔法「冰霜」' },
  'courtyard-mana': { engraving: 'mana', message: '获得刻印「聚魔」' },
  'chapel-relic': { weapon: 'staff', message: '获得「星辉法杖」' },
  'chapel-lightning': { spell: 'lightning', message: '领悟魔法「雷电」' },
  'chapel-crimson': { engraving: 'crimson', message: '获得刻印「猩红」' },
  'stairs-sunder': { engraving: 'sunder', message: '获得刻印「碎甲」' },
  'warden-reward': { engraving: 'thunder', slots: 2, purification: 1, message: '获得「雷鸣」 · 开放第 2 槽 · 安魂余烬 +1' },
  'witch-reward': { engraving: 'echo', slots: 3, purification: 1, message: '获得「回响」 · 开放第 3 槽 · 安魂余烬 +1' },
}

export const defeatRewards: Readonly<Record<string, string>> = {
  'chapel-warden': 'warden-reward',
  'witch-of-twelve-scars': 'witch-reward',
}
