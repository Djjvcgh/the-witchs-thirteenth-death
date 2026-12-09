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
  thunder: { name: '雷鸣', detail: '完美弹反释放范围电击、削架势，并延长已有的元素印记。' },
  shadow: { name: '残影', detail: '精准闪避留下延迟追击，视同武器命中，可引爆烈焰并触发聚魔、猩红。' },
  crimson: { name: '猩红', detail: '魔剑近战吸血。生命低于六成或至少四层死痕时，吸血增强且普攻收招加快。' },
  mana: { name: '聚魔', detail: '武器命中额外回魔。满魔时下一次武器命中免费挂当前魔法印记，触发后进入冷却。' },
  echo: { name: '回响', detail: '主动施法留下延迟爆炸。施法后消耗的印记可在回响命中时续挂一次。' },
  sunder: { name: '碎甲', detail: '蓄力命中额外削架势。命中倒地首领返还一半蓄力精力，并加快下一次蓄力。' },
} as const

export const mutations = {
  thunder: { name: '劫雷共鸣', detail: '完美弹反直接终结现有印记：引爆烈焰、粉碎冰霜，或连落两道天雷。', cost: '武器普攻不再回魔。' },
  shadow: { name: '幻影夺舍', detail: '精准闪避留下两道延迟残影，复制当前主动魔法并挂印记。', cost: '普通闪避结束后短时间内无法再次闪避。' },
  crimson: { name: '血祭契约', detail: '所有武器命中与元素印记终结均可吸血。瞬时咏唱以生命替代魔力。', cost: '无法携带或使用血瓶。' },
  mana: { name: '魔力过载', detail: '瞬时咏唱返还一半魔力，施法后摇减半。', cost: '主动魔法落空会反噬生命。' },
  echo: { name: '禁咒回响', detail: '瞬时咏唱触发两次回响爆炸，每次命中附带削架势。', cost: '只能通过瞬时咏唱施法。' },
  sunder: { name: '崩魂重压', detail: '缩短蓄力长按门槛，蓄力命中强效终结现有的任意元素印记。', cost: '长按及蓄力出招期间承伤 1.5 倍，普攻后摇无法取消。' },
} as const satisfies Record<keyof typeof engravings, { name: string; detail: string; cost: string }>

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
      thunder: { radius: 100, damage: 13, postureDamage: 29, markExtensionFrames: 90, volleyPostureScale: 0.25 },
      shadow: { delayFrames: 25, range: 130, damage: 17 },
      crimson: { heal: 3, berserkHeal: 1, berserkHpRatio: 0.6, berserkDeathMarks: 4, berserkRecoveryCut: 1 },
      mana: { gain: 8, markCooldownFrames: 180 },
      echo: { delayFrames: 33, radius: 30, damage: 18 },
      sunder: { postureDamage: 24, staminaRefundRatio: 0.5, nextChargeCut: 6 },
    },
    mutations: {
      thunder: { lightningStrikes: 2 },
      shadow: { secondDelayFrames: 46, copyDamage: 9, dodgeLockFrames: 30 },
      crimson: { weaponHeal: 3, markHeal: 3, instantHpCost: 5, minimumHp: 1 },
      mana: { instantRefundRatio: 0.5, instantRecoveryScale: 0.5, backlashDamage: 8, minimumHp: 1 },
      echo: { secondDelayFrames: 52, pulseDamage: 12, postureDamage: 10 },
      sunder: { chargeHoldScale: 0.75, incomingDamageScale: 1.5, finisherScale: 1.1, lightningPosture: 12 },
    },
  }
}
