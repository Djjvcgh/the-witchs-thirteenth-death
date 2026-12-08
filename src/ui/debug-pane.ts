import { Pane } from 'tweakpane'
import type { FolderApi } from '@tweakpane/core'
import type { GameConfig } from '../game/config/combat'

function numberControls<T extends object>(folder: FolderApi, target: T, specs: [keyof T, string, number, number, number?][]) {
  for (const [key, label, min, max, step = 1] of specs) {
    folder.addBinding(target, key, { label, min, max, step })
  }
}

type ActionTiming = { windupFrames: number; activeFrames: number; recoveryFrames: number; moveScale: number }

function actionTiming(folder: FolderApi, target: ActionTiming) {
  numberControls(folder, target, [
    ['windupFrames', '前摇·帧', 1, 120], ['activeFrames', '判定·帧', 1, 90],
    ['recoveryFrames', '后摇·帧', 1, 120], ['moveScale', '动作移速倍率', 0, 1, 0.01],
  ])
}

export function createDebugPane(container: HTMLElement, config: GameConfig): void {
  const pane = new Pane({ title: 'M2 战斗调试', container })
  const practice = pane.addFolder({ title: '叠层与练功' })
  practice.addBinding(config.debug, 'shapes', { label: '判定框' })
  practice.addBinding(config.debug, 'states', { label: '状态机' })
  practice.addBinding(config.debug, 'invincible', { label: '玩家无敌' })
  practice.addBinding(config.debug, 'enemyPaused', { label: '暂停测试敌' })
  practice.addBinding(config.debug, 'enemyMode', {
    label: '招式循环',
    options: { 红蓝交替: 'alternate', 仅冷蓝: 'blue', 仅绯红: 'red' },
  })

  const view = pane.addFolder({ title: '画布与镜头' })
  view.addBinding(config.arena, 'viewportWidth', { label: '画布基准', options: { '480×270': 480, '640×360': 640 } })
  numberControls(view, config.arena, [['sizeRatio', '场地倍率', 1.3, 1.5, 0.05]])
  numberControls(view, config.camera, [['followRate', '跟随响应', 1, 20], ['enemyWeight', '敌人权重', 0, 0.5, 0.01]])

  const movement = pane.addFolder({ title: '移动与输入', expanded: false })
  numberControls(movement, config.player, [['moveSpeed', '移动速度', 24, 320], ['radius', '玩家体积', 4, 16]])
  numberControls(movement, config.stamina, [['regenPerSecond', '每秒回精', 0, 80], ['regenDelayFrames', '回精延迟·帧', 0, 180]])
  numberControls(movement, config.input, [['bufferFrames', '输入缓冲·帧', 1, 30]])

  const attack = pane.addFolder({ title: '普通攻击', expanded: false })
  actionTiming(attack, config.attack)
  numberControls(attack, config.attack, [
    ['cancelFrom', '后摇可取消比例', 0, 1, 0.05],
    ['radius', '范围', 8, 140], ['angleDegrees', '扇角', 10, 360], ['damage', '伤害', 0, 180],
  ])
  const charge = pane.addFolder({ title: '蓄力攻击', expanded: false })
  actionTiming(charge, config.charge)
  numberControls(charge, config.charge, [
    ['holdFrames', '长按·帧', 1, 120], ['radius', '范围', 8, 160], ['angleDegrees', '扇角', 10, 360],
    ['damage', '伤害', 0, 180], ['staminaCost', '耗精', 0, 100], ['postureDamage', '削架势', 0, 100],
  ])
  numberControls(pane.addFolder({ title: '闪避', expanded: false }), config.dodge, [
    ['frames', '位移·帧', 1, 36], ['speed', '位移速度', 30, 450], ['staminaCost', '耗精', 0, 100],
    ['invulnerableStart', '无敌起始帧（从 0 起）', 0, 35], ['invulnerableFrames', '无敌持续·帧', 0, 36],
    ['perfectStart', '精准起始帧（从 0 起）', 0, 35], ['perfectFrames', '精准持续·帧', 0, 36], ['mpGain', '精准回魔', 0, 30],
  ])
  const parry = pane.addFolder({ title: '弹反', expanded: false })
  actionTiming(parry, config.parry)
  numberControls(parry, config.parry, [
    ['perfectStart', '完美窗起始判定帧', 0, 89], ['perfectFrames', '完美窗持续·帧', 0, 90],
    ['radius', '范围', 8, 125], ['angleDegrees', '扇角', 10, 360],
    ['failureCost', '失败耗精', 0, 100], ['staminaGain', '成功回精', 0, 100], ['postureDamage', '削架势', 0, 100],
    ['mpGain', '成功回魔（至少一次施法）', 0, 60],
  ])

  const magic = pane.addFolder({ title: '施法与瞬时咏唱', expanded: false })
  actionTiming(magic, config.magic)
  numberControls(magic, config.magic, [
    ['instantFrames', '瞬时咏唱窗·帧', 1, 360], ['mpCost', '耗魔', 0, 60], ['damage', '伤害', 0, 180],
    ['radius', '范围', 8, 180], ['angleDegrees', '扇角', 10, 360],
  ])
  const potion = pane.addFolder({ title: '血瓶', expanded: false })
  actionTiming(potion, config.potion)
  numberControls(potion, config.potion, [
    ['charges', '开场口数（重置生效）', 0, 8], ['healFraction', '生命回复比例', 0, 1, 0.01],
  ])

  const enemy = pane.addFolder({ title: '测试敌', expanded: false })
  numberControls(enemy, config.enemy, [['radius', '敌人体积', 4, 22], ['idleFrames', '招式间隔·帧', 1, 180], ['previewFrames', '出招显示·帧', 1, 90]])
  numberControls(enemy, config.enemy, [
    ['parriedFrames', '被弹硬直·帧', 1, 180], ['vulnerableFrames', '倒地易伤·帧', 1, 360], ['vulnerability', '易伤倍率', 1, 3, 0.05],
  ])
  numberControls(enemy.addFolder({ title: '冷蓝斩击' }), config.blue, [
    ['windupFrames', '前兆·帧', 1, 180], ['radius', '范围', 8, 160], ['angleDegrees', '扇角', 10, 360], ['damage', '伤害', 0, 100],
  ])
  numberControls(enemy.addFolder({ title: '绯红震击' }), config.red, [
    ['windupFrames', '前兆·帧', 1, 180], ['radius', '范围', 8, 160], ['damage', '伤害', 0, 100],
  ])
  const feedback = pane.addFolder({ title: '打击反馈', expanded: false })
  numberControls(feedback, config.feedback, [
    ['knockbackFrames', '击退持续·帧', 1, 36], ['shakeFrames', '震屏持续·帧', 0, 60],
    ['flashFrames', '高光持续·帧', 0, 60], ['noticeFrames', '文字提示·帧', 1, 180],
  ])
  const impacts = { attack: '普攻命中', charge: '蓄力命中', magic: '魔法命中', parry: '完美弹反', dodge: '精准闪避', received: '玩家受击' } as const
  for (const kind of Object.keys(impacts) as (keyof typeof impacts)[]) {
    numberControls(feedback.addFolder({ title: impacts[kind], expanded: false }), config.impact[kind], [
      ['hitstopFrames', '顿帧·帧', 0, 30], ['knockbackDistance', '击退距离', 0, 60], ['shakePixels', '震屏强度', 0, 12],
    ])
  }
}
