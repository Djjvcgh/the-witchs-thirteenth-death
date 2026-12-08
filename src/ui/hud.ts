import { enemyMoveNames, TICK_HZ } from '../game/config/combat'
import type { GameConfig } from '../game/config/combat'
import type { CombatState } from '../game/core/combat'
import { canCancelAttack, chargeReady, dodgeInvulnerable, perfectDodge, perfectParry, phaseFrames } from '../game/core/player-action'

function setText(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value
}

const moveNames = { attack: '普攻', charge: '蓄力斩击', dodge: '闪避', parry: '弹反', magic: '施法', potion: '喝药' }
const phaseNames = { windup: '前摇', active: '判定', recovery: '后摇' }
const enemyPhases = { idle: '待机', windup: '前兆', impact: '出招', parried: '被弹硬直', vulnerable: '架势崩溃' }

function seconds(frames: number): string {
  return `${(Math.max(0, frames) / TICK_HZ).toFixed(1)} 秒`
}

export function createHud(status: HTMLElement, overlay: HTMLElement, view: HTMLElement, potions: HTMLElement, instant: HTMLElement) {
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

    setText(potions, `${player.potions} 口`)
    instant.hidden = player.instantFrames <= 0
    if (!instant.hidden) setText(instant, `瞬时咏唱 ${seconds(player.instantFrames)} · E / Q`)

    const action = enemy.action
    const phase = enemyPhases[action.phase]
    const move = 'move' in action ? enemyMoveNames[action.move] : ''
    const playerAction = player.action
    const charging = chargeReady(playerAction, config)
    if (player.hp === 0) setText(status, '生命耗尽，重置试炼可继续')
    else if (enemy.hp === 0) setText(status, '测试敌已击倒，重置试炼可继续')
    else if (charging) setText(status, '蓄力就绪，松开左键出招')
    else if (action.phase === 'vulnerable') setText(status, `敌人倒地易伤 ${seconds(config.enemy.vulnerableFrames - action.elapsed)} · ${config.enemy.vulnerability}× 伤害`)
    else if (state.notice) setText(status, state.notice.text)
    else if (config.debug.enemyPaused) setText(status, '测试敌已暂停')
    else setText(status, move ? `${phase} · ${move}` : '等待敌人动招')

    setText(view, viewLabel)
    overlay.hidden = !config.debug.states
    if (!overlay.hidden) {
      let pose = '自由行动'
      if (player.hp === 0) pose = '生命耗尽'
      else if (playerAction) {
        const { kind, frame } = playerAction
        const phase = phaseNames[playerAction.phase]
        pose = `${moveNames[kind]} ${phase} ${frame}/${phaseFrames(playerAction, config)} 帧`
        if (kind === 'attack' && playerAction.release === null && playerAction.phase === 'windup') {
          pose = charging ? '蓄力就绪' : `普攻前摇 · 长按蓄力 ${frame}/${config.charge.holdFrames} 帧`
        }
        if (canCancelAttack(playerAction, config)) pose += ' · 可取消'
        if (dodgeInvulnerable(playerAction, config)) pose += perfectDodge(playerAction, config) ? ' · 无敌 / 精准窗' : ' · 无敌'
        if (perfectParry(playerAction, config)) pose += ' · 完美窗'
        if (kind === 'magic' && playerAction.instant) pose += ' · 瞬发'
      }
      const timer = action.phase === 'vulnerable' ? seconds(config.enemy.vulnerableFrames - action.elapsed)
        : action.phase === 'parried' ? `${Math.max(0, config.enemy.parriedFrames - action.elapsed)} 帧`
          : `${action.elapsed} 帧`
      const enemyLabel = enemy.hp === 0 ? '已击倒' : `${phase} ${timer}${move ? ` · ${move}` : ''}`
      const queue = player.queued ? `\n缓冲 ${moveNames[player.queued.kind]} ${player.queued.frames} 帧` : ''
      const frozen = state.hitstop > 0 ? `\n顿帧 ${state.hitstop} 帧` : ''
      const cast = player.instantFrames > 0 ? `\n瞬时咏唱 ${player.instantFrames} 帧` : ''
      setText(overlay, `玩家 ${pose}\n敌人 ${enemyLabel}${config.debug.enemyPaused ? '（暂停出招）' : ''}${queue}${frozen}${cast}`)
    }
  }
}
