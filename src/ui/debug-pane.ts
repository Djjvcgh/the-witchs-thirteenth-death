import { Pane } from 'tweakpane'
import type { FolderApi } from '@tweakpane/core'
import { ENGRAVING_SLOTS, engravings, mutations, spells, weapons } from '../game/config/arsenal'
import type { EngravingId } from '../game/config/arsenal'
import { bossMoveIds, bossMoves } from '../game/config/boss'
import type { BossMode } from '../game/config/boss'
import type { GameConfig } from '../game/config/combat'
import type { soulRules } from '../game/config/exploration'
import { MAX_DEATH_MARKS } from '../game/config/run'
import { roomIds, rooms, worldRules } from '../game/config/world'
import type { RoomId } from '../game/config/world'
import type { RoomCombat } from '../game/core/room-combat'
import { defaultBuild, normalizeBuild } from '../game/core/build'
import type { Build } from '../game/core/build'

type NumericControl = [label: string, min: number, max: number, step?: number]
const tuningControls: Record<string, NumericControl> = {
  windupFrames: ['前摇·帧', 0, 180], activeFrames: ['判定·帧', 1, 120], recoveryFrames: ['后摇·帧', 1, 180],
  holdFrames: ['蓄力门槛·帧', 1, 120], moveScale: ['动作移速倍率', 0, 1, 0.01], cancelFrom: ['后摇可取消比例', 0, 1, 0.05],
  radius: ['判定半径', 1, 180], angleDegrees: ['扇角', 10, 360], damage: ['伤害', 0, 180],
  range: ['飞行距离 / 范围', 1, 640], speed: ['速度', 1, 960], mpGain: ['回魔', 0, 60],
  staminaCost: ['耗精', 0, 100], postureDamage: ['削架势', 0, 100], mpScale: ['施法耗魔倍率', 0, 1, 0.01],
  perfectStart: ['精准窗起点', 0, 89], perfectFrames: ['精准窗·帧', 0, 90],
  meleeAngleDegrees: ['近战迎击角度', 10, 360], protectionFrames: ['弹反成功保护·帧', 0, 36],
  projectilePostureDamage: ['飞弹弹反削架势', 0, 100],
  failureCost: ['失败耗精', 0, 100], staminaGain: ['成功回精', 0, 100],
  reflectionDamage: ['反弹伤害', 0, 100], reflectionPosture: ['反弹削架势', 0, 100],
  reflectionRange: ['反弹射程', 1, 720], reflectionSpeed: ['反弹速度', 1, 960],
  mpCost: ['施法耗魔', 0, 60], instantFrames: ['瞬时咏唱·帧', 1, 360],
  markFrames: ['印记·帧', 1, 600], burstDamage: ['引爆伤害', 0, 180], slowScale: ['冰霜移速倍率', 0, 1, 0.01],
  shatterPosture: ['粉碎削架势', 0, 100], strikeDamage: ['落雷伤害', 0, 180],
  delayFrames: ['延迟·帧', 1, 180], heal: ['命中回血', 0, 60], gain: ['额外回魔', 0, 60],
  secondDelayFrames: ['第二段延迟·帧', 1, 180], markExtensionFrames: ['印记延长·帧', 0, 360],
  volleyPostureScale: ['弹反星屑额外削架势倍率', 0, 1, 0.05], lightningStrikes: ['共鸣落雷次数', 1, 3],
  berserkHeal: ['狂战额外吸血', 0, 20], berserkHpRatio: ['狂战触发血量比例', 0, 1, 0.05],
  berserkDeathMarks: ['狂战触发死痕', 0, MAX_DEATH_MARKS], berserkRecoveryCut: ['狂战缩短普攻后摇·帧', 0, 18],
  markCooldownFrames: ['聚魔挂印冷却·帧', 0, 600], staminaRefundRatio: ['倒地蓄力返精比例', 0, 1, 0.05],
  nextChargeCut: ['下次蓄力缩短·帧', 0, 30], chargeHoldScale: ['异化蓄力门槛倍率', 0.1, 1, 0.05],
  incomingDamageScale: ['蓄力承伤倍率', 1, 3, 0.05], finisherScale: ['元素终结倍率', 1, 2, 0.05],
  lightningPosture: ['落雷额外削架势', 0, 100], copyDamage: ['残影复制伤害', 0, 100],
  dodgeLockFrames: ['非精准闪避冷却·帧', 0, 120], weaponHeal: ['武器命中吸血', 0, 30],
  markHeal: ['印记触发吸血', 0, 30], instantHpCost: ['瞬时咏唱耗血', 0, 40], minimumHp: ['最低保留生命', 1, 52],
  instantRefundRatio: ['瞬时咏唱返魔比例', 0, 1, 0.05], instantRecoveryScale: ['瞬时咏唱后摇倍率', 0.1, 1, 0.05],
  backlashDamage: ['落空反噬伤害', 0, 40], pulseDamage: ['单段回响伤害', 0, 100],
  hpLossPercent: ['每层降低生命上限 %', 0, 8, 0.1], damageGainPercent: ['每层增加伤害 %', 0, 25, 0.1],
  thresholdPercent: ['二阶段血量阈值 %', 1, 95], transitionFrames: ['转阶段演出·帧', 1, 180],
  durationFrames: ['持续·帧', 1, 600],
  viewportWidth: ['画布基准', 480, 640], sizeRatio: ['场地倍率', 1.3, 1.5, 0.05],
  followRate: ['跟随响应', 1, 20], enemyWeight: ['敌人权重', 0, 0.5, 0.01],
  moveSpeed: ['移动速度', 0, 320], maxHp: ['生命上限', 1, 1000],
  maxStamina: ['精力上限', 1, 200], maxMp: ['魔力上限', 1, 200],
  regenPerSecond: ['每秒回精', 0, 80], regenDelayFrames: ['回精延迟·帧', 0, 180], bufferFrames: ['输入缓冲·帧', 1, 30],
  frames: ['位移·帧', 1, 36], invulnerableStart: ['无敌起点', 0, 35], invulnerableFrames: ['无敌·帧', 0, 36],
  charges: ['开场口数（重置生效）', 0, 8], healFraction: ['生命回复比例', 0, 1, 0.01],
  idleFrames: ['招式间隔·帧', 1, 180], pressureIdleFrames: ['远距招式间隔·帧', 1, 180],
  approachDistance: ['贴近距离', 16, 180], pressureDistance: ['远距判定', 24, 300], trackingRatio: ['前摇追踪比例', 0, 0.95, 0.01],
  leadRatio: ['星屑预判比例', 0, 1, 0.05],
  parriedFrames: ['被弹硬直·帧', 1, 180], vulnerableFrames: ['倒地易伤·帧', 1, 360], vulnerability: ['易伤倍率', 1, 3, 0.05],
  engravingBurstSoftRatio: ['倒地连携伤害衰减起点', 0, 1, 0.01], engravingBurstLimitRatio: ['倒地连携伤害上限', 0.01, 1, 0.01],
  maxPosture: ['架势上限', 1, 300], shots: ['发射次数', 1, 8], intervalFrames: ['连射间隔·帧', 1, 90],
  postureRegenDelayFrames: ['回架势延迟·帧', 0, 600], postureRegenPerSecond: ['每秒回架势', 0, 80, 0.5],
  knockbackFrames: ['击退持续·帧', 1, 36], shakeFrames: ['震屏持续·帧', 0, 60], flashFrames: ['高光持续·帧', 0, 60],
  noticeFrames: ['文字提示·帧', 1, 180], hitstopFrames: ['顿帧·帧', 0, 30], knockbackDistance: ['击退距离', 0, 60], shakePixels: ['震屏强度', 0, 12],
  aggroRange: ['警戒距离', 24, 500], attackRange: ['攻击起手距离', 14, 280],
  retreatRange: ['撤步触发距离', 0, 120], retreatSpeed: ['撤步速度', 0, 320],
  retreatFrames: ['撤步持续·帧', 0, 70], retreatCooldownFrames: ['撤步冷却·帧', 0, 260],
  strikes: ['连击次数', 1, 4], lungeSpeed: ['突刺速度', 0, 480], lungeFrames: ['突刺持续·帧', 0, 30],
  projectileSpeed: ['魔弹速度', 0, 550], projectileRadius: ['魔弹半径', 0, 25], projectileRange: ['魔弹射程', 0, 550],
  meleeGapFrames: ['近战起手间隔·帧', 1, 90], shockRadius: ['弹反震退半径', 0, 108],
  shockFrames: ['震退硬直·帧', 0, 45], shockDistance: ['震退距离', 0, 48], respawnFrames: ['死亡定格·帧', 1, 180],
}

function numbers<T extends object>(folder: FolderApi, target: T, skip: readonly (keyof T)[] = []) {
  for (const key of Object.keys(target) as (keyof T)[]) {
    if (typeof target[key] !== 'number' || skip.includes(key)) continue
    const [label, min, max, step = 1] = tuningControls[String(key)]
    folder.addBinding(target, key, { label, min, max, step })
  }
}

function labels<T extends string>(catalog: Record<T, { name: string }>): Record<string, T> {
  return Object.fromEntries(Object.entries<{ name: string }>(catalog).map(([key, data]) => [data.name, key as T]))
}

export function createDebugPane(container: HTMLElement, config: GameConfig, practiceActions: {
  changeBuild: (build: Build) => void; setMarks: (marks: number) => void; jumpToPhaseTwo: () => void;
}) {
  const pane = new Pane({ title: 'M5.5 战斗调试', container })
  const folder = (title: string) => pane.addFolder({ title, expanded: false })
  const practice = pane.addFolder({ title: '叠层与练功' })
  const options: Record<string, BossMode> = { 自动选招: 'auto', ...labels(bossMoves) }
  practice.addBinding(config.debug, 'shapes', { label: '判定框' })
  practice.addBinding(config.debug, 'states', { label: '状态机' })
  practice.addBinding(config.debug, 'invincible', { label: '玩家无敌' })
  practice.addBinding(config.debug, 'enemyPaused', { label: '暂停首领 AI' })
  practice.addBinding(config.debug, 'enemyMode', { label: '招式循环', options })
  practice.addButton({ title: '一键跳转二阶段' }).on('click', practiceActions.jumpToPhaseTwo)
  practice.addBinding(config.debug, 'keepAtDeathCap', { label: '免第 13 死重置' })
  const death = { marks: 0 }
  const marks = practice.addBinding(death, 'marks', { label: '当前死痕', min: 0, max: MAX_DEATH_MARKS, step: 1 })
  let refreshingMarks = false
  marks.on('change', ({ value }) => { if (!refreshingMarks) practiceActions.setMarks(value) })

  const gear = pane.addFolder({ title: '实战构筑（最多三枚刻印）' })
  const equipped = { weapon: defaultBuild.weapon, spell: defaultBuild.spell }
  const ids = Object.keys(engravings) as EngravingId[]
  const checked = Object.fromEntries(ids.map((id) => [id, false])) as Record<EngravingId, boolean>
  const mutated = { ...checked }
  let syncing = false
  let equippedBuild = defaultBuild
  const sync = (build: Build) => {
    syncing = true
    equippedBuild = build
    equipped.weapon = build.weapon
    equipped.spell = build.spell
    for (const id of ids) {
      checked[id] = build.engravings.includes(id)
      mutated[id] = Boolean(build.mutations?.includes(id))
    }
    const full = build.engravings.length >= ENGRAVING_SLOTS
    for (const [id, binding] of locks) binding.disabled = full && !checked[id]
    for (const [id, binding] of mutationLocks) binding.disabled = full && !checked[id]
    gear.refresh()
    syncing = false
  }
  const commit = () => {
    if (syncing) return
    const remaining = equippedBuild.engravings.filter((id) => checked[id])
    const added = ids.filter((id) => checked[id] && !remaining.includes(id))
    const build = normalizeBuild({ ...equipped, engravings: [...remaining, ...added], mutations: ids.filter((id) => mutated[id]) })
    sync(build)
    practiceActions.changeBuild(build)
  }
  gear.addBinding(equipped, 'weapon', { label: '武器', options: labels(weapons) }).on('change', commit)
  gear.addBinding(equipped, 'spell', { label: '主动魔法', options: labels(spells) }).on('change', commit)
  const locks = ids.map((id) => [id, gear.addBinding(checked, id, { label: engravings[id].name }).on('change', commit)] as const)
  const mutationGear = gear.addFolder({ title: '异化测试', expanded: false })
  const mutationLocks = ids.map((id) => [
    id,
    mutationGear.addBinding(mutated, id, { label: mutations[id].name }).on('change', ({ value }) => {
      if (syncing) return
      if (value) checked[id] = true
      commit()
    }),
  ] as const)

  const view = folder('画布与镜头')
  view.addBinding(config.arena, 'viewportWidth', { label: '画布基准', options: { '480×270': 480, '640×360': 640 } })
  numbers(view, config.arena, ['viewportWidth'])
  numbers(view, config.camera)
  const movement = folder('移动与输入')
  numbers(movement, config.player)
  numbers(movement, config.stamina)
  numbers(movement, config.input)
  numbers(folder('闪避'), config.dodge)
  numbers(folder('血瓶'), config.potion)

  for (const weapon of ['sword', 'staff'] as const) {
    const section = folder(weapons[weapon].name)
    const tuning = config.weapons[weapon]
    if (weapon === 'staff') numbers(section, tuning)
    numbers(section.addFolder({ title: '普攻' }), tuning.attack)
    numbers(section.addFolder({ title: '蓄力' }), tuning.charge)
    numbers(section.addFolder({ title: weapon === 'sword' ? '弹反' : '屏障' }), tuning.parry)
  }

  const magic = folder('施法与印记')
  numbers(magic, config.magic)
  for (const spell of ['fire', 'frost', 'lightning'] as const) {
    numbers(magic.addFolder({ title: spells[spell].name, expanded: false }), config.spells[spell])
  }
  const etchings = folder('灵魂刻印数值')
  for (const id of ids) {
    numbers(etchings.addFolder({ title: engravings[id].name, expanded: false }), config.engravings[id])
    numbers(etchings.addFolder({ title: mutations[id].name, expanded: false }), config.mutations[id])
  }
  numbers(folder('死亡印记曲线'), config.run)

  const boss = folder('十二刻痕的魔女')
  numbers(boss, config.enemy)
  for (const [distance, weights] of [['近距选招权重', config.enemy.near], ['远距选招权重', config.enemy.far]] as const) {
    const section = boss.addFolder({ title: distance, expanded: false })
    for (const move of bossMoveIds) section.addBinding(weights, move, { label: bossMoves[move].name, min: 0, max: 100, step: 1 })
  }
  for (const move of bossMoveIds) numbers(boss.addFolder({ title: bossMoves[move].name, expanded: false }), config.enemy.moves[move])
  const second = boss.addFolder({ title: '第二阶段', expanded: false })
  numbers(second, config.enemy.phaseTwo)
  numbers(second.addFolder({ title: '红蓝连击', expanded: false }), config.enemy.phaseTwo.combo)
  numbers(second.addFolder({ title: '残影追斩', expanded: false }), config.enemy.phaseTwo.shadow)
  numbers(second.addFolder({ title: '侵蚀禁区', expanded: false }), config.enemy.phaseTwo.zone)

  const feedback = folder('打击反馈')
  numbers(feedback, config.feedback)
  const impacts = { attack: '普攻命中', charge: '蓄力命中', magic: '魔法命中', parry: '完美弹反', dodge: '精准闪避', received: '玩家受击' } as const
  for (const kind of Object.keys(impacts) as (keyof typeof impacts)[]) {
    numbers(feedback.addFolder({ title: impacts[kind], expanded: false }), config.impact[kind])
  }
  sync(defaultBuild)
  return (build: Build, deathMarks: number) => {
    sync(build)
    refreshingMarks = true
    death.marks = deathMarks
    marks.refresh()
    refreshingMarks = false
  }
}

export function createWorldDebugPane(container: HTMLElement, tuning: typeof worldRules, config: GameConfig, combat: RoomCombat, soul: typeof soulRules, controls: {
  teleport: (room: RoomId) => void
  setGrate: (open: boolean) => void
  clearSave: () => void
  clearEnemies: () => void
  respawnEnemies: () => void
  weapon: keyof typeof weapons
  marks: number
  changeWeapon: (weapon: keyof typeof weapons) => void
  setMarks: (marks: number) => void
  adjustPurification: (amount: number) => void
  unlockAll: () => void
  triggerFerry: () => void
}) {
  const pane = new Pane({ title: 'M7 世界调试', container })
  const world = pane.addFolder({ title: '箱庭调试', expanded: false })
  world.addBinding(config.debug, 'shapes', { label: '墙体 / 门洞 / 交互范围' })
  const gates = world.addFolder({ title: '铁栅捷径' })
  gates.addButton({ title: '解锁铁栅' }).on('click', () => controls.setGrate(true))
  gates.addButton({ title: '重置铁栅' }).on('click', () => controls.setGrate(false))
  world.addButton({ title: '清空本地存档' }).on('click', controls.clearSave)
  const travel = world.addFolder({ title: '房间传送' })
  for (const id of roomIds) {
    travel.addButton({ title: `${id} · ${rooms[id].name}` }).on('click', () => controls.teleport(id))
  }
  const timing = world.addFolder({ title: '切房、镜头与交互', expanded: false })
  timing.addBinding(tuning, 'transitionFrames', { label: '单段淡变帧数', min: 1, max: 40, step: 1 })
  timing.addBinding(tuning, 'followRate', { label: '镜头跟随响应', min: 1, max: 25, step: 1 })
  timing.addBinding(tuning, 'interactionRadius', { label: '交互半径', min: 12, max: 96, step: 1 })
  timing.addBinding(tuning, 'noticeFrames', { label: '反馈持续帧数', min: 30, max: 300, step: 1 })

  const battle = pane.addFolder({ title: '探索战斗', expanded: false })
  battle.addBinding(config.debug, 'invincible', { label: '探索无敌' })
  battle.addBinding(config.debug, 'enemyPaused', { label: '暂停敌人 AI' })
  const weapon = battle.addBinding(controls, 'weapon', { label: '测试武器', options: labels(weapons) })
  weapon.on('change', ({ value }) => controls.changeWeapon(value))
  battle.addButton({ title: '清空当前房敌人' }).on('click', controls.clearEnemies)
  battle.addButton({ title: '刷新当前房敌人' }).on('click', controls.respawnEnemies)
  numbers(battle.addFolder({ title: '错峰、震退与重生', expanded: false }), combat.rules, ['maxEnemies'])
  for (const tuning of Object.values(combat.tuning)) {
    const enemy = battle.addFolder({ title: tuning.name, expanded: false })
    numbers(enemy, tuning)
    for (const move of tuning.attacks) numbers(enemy.addFolder({ title: move.name, expanded: false }), move)
  }
  numbers(battle.addFolder({ title: '十二刻痕的魔女', expanded: false }), config.enemy)
  const progression = pane.addFolder({ title: '探索进度与彼岸', expanded: false })
  const marks = progression.addBinding(controls, 'marks', { label: '探索死痕', min: 0, max: MAX_DEATH_MARKS, step: 1 })
  let syncing = false
  marks.on('change', ({ value }) => { if (!syncing) controls.setMarks(value) })
  progression.addButton({ title: '安魂余烬 +1' }).on('click', () => controls.adjustPurification(1))
  progression.addButton({ title: '安魂余烬 −1' }).on('click', () => controls.adjustPurification(-1))
  progression.addButton({ title: '解锁全装备与 3 槽位' }).on('click', controls.unlockAll)
  progression.addButton({ title: '触发第 13 死进入 R0' }).on('click', controls.triggerFerry)
  progression.addBinding(soul, 'hpLossPercent', { label: '每道裂隙侵蚀 %', min: 0, max: 8, step: 0.1 })
  progression.addBinding(soul, 'minHpPercent', { label: '最低生命上限 %', min: 1, max: 100, step: 1 })
  progression.addBinding(soul, 'cracksPerMutation', { label: '每枚异化占用裂隙', min: 1, max: 4, step: 1 })
  progression.addBinding(soul, 'ferryFadeFrames', { label: '彼岸淡变·帧', min: 1, max: 90, step: 1 })
  return (currentWeapon: keyof typeof weapons, currentMarks: number) => {
    if (controls.weapon !== currentWeapon) {
      controls.weapon = currentWeapon
      weapon.refresh()
    }
    if (controls.marks !== currentMarks) {
      syncing = true
      controls.marks = currentMarks
      marks.refresh()
      syncing = false
    }
  }
}
