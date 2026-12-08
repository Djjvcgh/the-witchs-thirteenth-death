export const weapons = {
  sword: { name: '月蚀魔剑', detail: '近战斩击回复更多魔力，蓄力挥出剑气，右键剑刃弹反。' },
  staff: { name: '星辉法杖', detail: '中距射击时显著减速。施法更省魔，完美屏障可反弹星屑。' },
} as const

export const spells = {
  fire: { name: '烈焰', mark: '火焰印记', icon: '焰', detail: '武器命中引爆火焰印记。' },
  frost: { name: '冰霜', mark: '冰霜印记', icon: '霜', detail: '印记减缓首领移动，蓄力命中粉碎印记并削架势。' },
  lightning: { name: '雷电', mark: '雷电印记', icon: '雷', detail: '印记存续时，每次完美弹反或精准闪避都会落雷。' },
} as const

export const engravings = {
  thunder: { name: '雷鸣', detail: '完美弹反释放范围电击，额外削架势。' },
  shadow: { name: '残影', detail: '精准闪避后留下延迟追击的残影。' },
  crimson: { name: '猩红', detail: '月蚀魔剑命中后恢复生命。' },
  mana: { name: '聚魔', detail: '武器命中额外回魔。' },
  echo: { name: '回响', detail: '主动施法在瞄准点引发延迟爆炸。' },
  sunder: { name: '碎甲', detail: '蓄力命中额外削架势。' },
} as const

export const mutations = {
  thunder: { detail: '完美弹反的电击范围更广，伤害和削架势更高。', cost: '弹反失败时额外消耗精力。' },
  shadow: { detail: '精准闪避留下两道更强的延迟追击。', cost: '每次闪避额外消耗精力。' },
  crimson: { detail: '月蚀魔剑命中时恢复更多生命。', cost: '血瓶回复量降低。' },
  mana: { detail: '武器命中时恢复更多魔力。', cost: '主动施法额外消耗魔力。' },
  echo: { detail: '回响爆炸范围更广、伤害更高。', cost: '主动施法的后摇延长，瞬时咏唱也受影响。' },
  sunder: { detail: '蓄力命中时大幅削减架势。', cost: '蓄力出招额外消耗精力。' },
} as const satisfies Record<keyof typeof engravings, { detail: string; cost: string }>

export type WeaponId = keyof typeof weapons
export type SpellId = keyof typeof spells
export type EngravingId = keyof typeof engravings

export const ENGRAVING_SLOTS = 3

export function createArsenal() {
  return {
    weapons: {
      sword: {
        attack: { windupFrames: 5, activeFrames: 4, recoveryFrames: 18, moveScale: 0.45, cancelFrom: 0.5,
          radius: 45, angleDegrees: 100, damage: 18, mpGain: 14 },
        charge: { holdFrames: 27, windupFrames: 7, activeFrames: 5, recoveryFrames: 24, moveScale: 0.3,
          range: 98, speed: 390, radius: 11, damage: 36, staminaCost: 30, postureDamage: 40, mpGain: 18 },
        parry: { windupFrames: 0, activeFrames: 10, recoveryFrames: 12, moveScale: 0.35, perfectStart: 0, perfectFrames: 10,
          radius: 56, angleDegrees: 116, meleeAngleDegrees: 170, protectionFrames: 12,
          failureCost: 18, staminaGain: 32, mpGain: 26, postureDamage: 40, projectilePostureDamage: 24 },
      },
      staff: {
        mpScale: 0.7,
        attack: { windupFrames: 15, activeFrames: 3, recoveryFrames: 23, moveScale: 0.16, cancelFrom: 0.5,
          range: 140, speed: 355, radius: 5, damage: 9, mpGain: 4 },
        charge: { holdFrames: 30, windupFrames: 17, activeFrames: 4, recoveryFrames: 30, moveScale: 0.12,
          range: 154, speed: 510, radius: 8, damage: 22, staminaCost: 32, postureDamage: 22, mpGain: 6 },
        parry: { windupFrames: 0, activeFrames: 11, recoveryFrames: 17, moveScale: 0.3, perfectStart: 0, perfectFrames: 11,
          radius: 56, angleDegrees: 152, meleeAngleDegrees: 170, protectionFrames: 12,
          failureCost: 18, staminaGain: 32, mpGain: 26, postureDamage: 40, projectilePostureDamage: 22,
          reflectionDamage: 24, reflectionPosture: 2, reflectionRange: 520, reflectionSpeed: 580 },
      },
    },
    magic: { windupFrames: 24, activeFrames: 4, recoveryFrames: 22, moveScale: 0.3, mpCost: 20, instantFrames: 150 },
    spells: {
      fire: { range: 132, speed: 445, radius: 7, damage: 19, markFrames: 270, burstDamage: 24 },
      frost: { range: 142, speed: 405, radius: 8, damage: 14, markFrames: 300, slowScale: 0.48, shatterPosture: 36 },
      lightning: { range: 145, speed: 740, radius: 5, damage: 18, markFrames: 270, strikeDamage: 21 },
    },
    engravings: {
      thunder: { radius: 100, damage: 13, postureDamage: 29 },
      shadow: { delayFrames: 25, range: 130, damage: 17 },
      crimson: { heal: 4 },
      mana: { gain: 8 },
      echo: { delayFrames: 33, radius: 30, damage: 18 },
      sunder: { postureDamage: 24 },
    },
    mutations: {
      thunder: { radius: 124, damage: 26, postureDamage: 46, extraParryCost: 12 },
      shadow: { delayFrames: 25, secondDelayFrames: 46, range: 145, damage: 22, extraDodgeCost: 8 },
      crimson: { heal: 9, potionHealScale: 0.55 },
      mana: { gain: 17, extraMpCost: 8 },
      echo: { delayFrames: 33, radius: 49, damage: 32, extraRecoveryFrames: 15 },
      sunder: { postureDamage: 48, extraChargeCost: 12 },
    },
  }
}
