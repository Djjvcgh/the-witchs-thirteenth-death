import { enemyMoveNames } from '../game/config/m1'
import type { GameConfig } from '../game/config/m1'
import type { CombatState } from '../game/core/combat'

function setText(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value
}

export function createHud(status: HTMLElement, overlay: HTMLElement, view: HTMLElement) {
  const meterIds = ['hp', 'stamina', 'mp', 'enemyHp', 'posture'] as const
  const meters = meterIds.map((id) => {
    const row = document.querySelector(`[data-meter="${id}"]`)
    const bar = row?.querySelector('progress')
    const label = row?.querySelector('span')
    if (!bar || !label) throw new Error(`缺少 HUD 资源栏 ${id}`)
    return { bar, label }
  })

  return (state: CombatState, config: GameConfig, viewLabel: string) => {
    const { player, enemy } = state
    const resources = [
      [player.hp, config.player.maxHp],
      [player.stamina, config.player.maxStamina],
      [player.mp, config.player.maxMp],
      [enemy.hp, config.enemy.maxHp],
      [enemy.posture, config.enemy.maxPosture],
    ]
    meters.forEach(({ bar, label }, index) => {
      const [value, max] = resources[index]
      if (bar.max !== max) bar.max = max
      if (bar.value !== value) bar.value = value
      setText(label, `${Math.floor(value)} / ${max}`)
    })

    const action = enemy.action
    const phase = action.phase === 'idle' ? '待机' : action.phase === 'windup' ? '前兆' : '出招'
    const move = action.phase === 'idle' ? '' : enemyMoveNames[action.move]
    const charging = player.heldFrames >= config.charge.holdFrames
    if (player.hp === 0) setText(status, '生命耗尽，重置试炼可继续')
    else if (enemy.hp === 0) setText(status, '测试敌已击倒，重置试炼可继续')
    else if (state.notice) setText(status, state.notice.text)
    else if (charging) setText(status, '蓄力就绪，松开左键出招')
    else if (config.debug.enemyPaused) setText(status, '测试敌已暂停')
    else setText(status, move ? `${phase} · ${move}` : '等待敌人动招')

    setText(view, viewLabel)
    if (overlay.hidden === config.debug.states) overlay.hidden = !config.debug.states
    if (!overlay.hidden) {
      let pose = '自由行动'
      if (player.hp === 0) pose = '生命耗尽'
      else if (player.dodge) pose = `闪避 ${player.dodge.elapsed}/${config.dodge.frames} 帧`
      else if (player.parry) pose = `弹反 ${player.parry.elapsed}/${config.parry.frames} 帧`
      else if (player.heldFrames > 0) pose = `长按 ${player.heldFrames}/${config.charge.holdFrames} 帧`
      else if (player.effect) pose = ({ attack: '普攻', charge: '蓄力斩击', magic: '魔法占位', potion: '血瓶占位' })[player.effect.kind]
      const enemyLabel = enemy.hp === 0 ? '已击倒' : `${phase} ${action.elapsed} 帧 ${move}`
      setText(overlay, `玩家 ${pose}\n敌人 ${enemyLabel}${config.debug.enemyPaused ? '（暂停）' : ''}`)
    }
  }
}
