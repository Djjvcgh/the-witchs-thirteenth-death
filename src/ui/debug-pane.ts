import { Pane } from 'tweakpane'
import type { FolderApi } from '@tweakpane/core'
import type { GameConfig } from '../game/config/m1'

function numberControls<T extends object>(folder: FolderApi, target: T, specs: [keyof T, string, number, number, number?][]) {
  for (const [key, label, min, max, step = 1] of specs) {
    folder.addBinding(target, key, { label, min, max, step })
  }
}

export function createDebugPane(container: HTMLElement, config: GameConfig): void {
  const pane = new Pane({ title: 'M1 战斗调试', container })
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

  const movement = pane.addFolder({ title: '移动与精力', expanded: false })
  numberControls(movement, config.player, [['moveSpeed', '移动速度', 24, 320], ['radius', '玩家体积', 4, 16]])
  numberControls(movement, config.stamina, [['regenPerSecond', '每秒回精', 0, 80], ['regenDelayFrames', '回精延迟·帧', 0, 180]])

  numberControls(pane.addFolder({ title: '普通攻击', expanded: false }), config.attack, [
    ['radius', '范围', 8, 140], ['angleDegrees', '扇角', 10, 360], ['damage', '伤害', 0, 180],
  ])
  numberControls(pane.addFolder({ title: '蓄力攻击', expanded: false }), config.charge, [
    ['holdFrames', '长按·帧', 1, 120], ['radius', '范围', 8, 160], ['angleDegrees', '扇角', 10, 360],
    ['damage', '伤害', 0, 180], ['staminaCost', '耗精', 0, 100], ['postureDamage', '削架势', 0, 100],
  ])
  numberControls(pane.addFolder({ title: '闪避', expanded: false }), config.dodge, [
    ['frames', '位移·帧', 1, 36], ['speed', '位移速度', 30, 450], ['staminaCost', '耗精', 0, 100],
  ])
  numberControls(pane.addFolder({ title: '弹反', expanded: false }), config.parry, [
    ['frames', '占位动作·帧', 1, 60], ['radius', '范围', 8, 125], ['angleDegrees', '扇角', 10, 360],
    ['failureCost', '失败耗精', 0, 100], ['staminaGain', '成功回精', 0, 100], ['postureDamage', '削架势', 0, 100],
  ])

  const enemy = pane.addFolder({ title: '测试敌', expanded: false })
  numberControls(enemy, config.enemy, [['radius', '敌人体积', 4, 22], ['idleFrames', '招式间隔·帧', 1, 180], ['previewFrames', '出招显示·帧', 1, 90]])
  numberControls(enemy.addFolder({ title: '冷蓝斩击' }), config.blue, [
    ['windupFrames', '前兆·帧', 1, 180], ['radius', '范围', 8, 160], ['angleDegrees', '扇角', 10, 360], ['damage', '伤害', 0, 100],
  ])
  numberControls(enemy.addFolder({ title: '绯红震击' }), config.red, [
    ['windupFrames', '前兆·帧', 1, 180], ['radius', '范围', 8, 160], ['damage', '伤害', 0, 100],
  ])
  const feedback = pane.addFolder({ title: '占位反馈', expanded: false })
  numberControls(feedback, config.magic, [['mpCost', '施法耗魔', 0, 60]])
  numberControls(feedback, config.feedback, [['actionFrames', '动作显示·帧', 1, 90], ['noticeFrames', '文字提示·帧', 1, 180]])
}
