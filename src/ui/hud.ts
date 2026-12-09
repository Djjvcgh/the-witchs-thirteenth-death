import { ENGRAVING_SLOTS, engravings, mutations, spells, weapons } from '../game/config/arsenal'
import { bossMoves } from '../game/config/boss'
import { TICK_HZ } from '../game/config/combat'
import type { GameConfig } from '../game/config/combat'
import { MAX_DEATH_MARKS } from '../game/config/run'
import type { Build } from '../game/core/build'
import type { CombatState } from '../game/core/combat'
import { deathMarkStats } from '../game/core/death-marks'
import { canCancelAttack, chargeReady, dodgeInvulnerable, perfectDodge, perfectParry, phaseFrames } from '../game/core/player-action'
import { engravingName } from './build-screen'

function setText(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value
}

const moveNames = { attack: '普攻', dodge: '闪避', parry: '弹反', magic: '施法', potion: '喝药' }
const phaseNames = { windup: '前摇', active: '判定', recovery: '后摇' }
const enemyPhases = { idle: '待机', windup: '前兆', impact: '出招', recovery: '收招', parried: '被弹硬直', vulnerable: '架势崩溃', transition: '转阶段' }

function seconds(frames: number): string {
  return `${(Math.max(0, frames) / TICK_HZ).toFixed(1)} 秒`
}

function makeVialIcon(filled: boolean): HTMLSpanElement {
  const vial = document.createElement('span')
  vial.className = filled ? 'vial filled' : 'vial empty'
  return vial
}

export function createHud(elements: {
  status: HTMLElement; overlay: HTMLElement; view: HTMLElement; potions: HTMLElement; instant: HTMLElement;
  weapon: HTMLElement; spell: HTMLElement; slots: HTMLElement; mark: HTMLElement;
  deathMarks: HTMLElement; damageBonus: HTMLElement; bossStage: HTMLElement; threats: HTMLElement;
  potionVials?: HTMLElement;
}) {
  const { status, overlay, view, potions, instant, weapon, spell, slots, mark, potionVials } = elements
  let shownBuild: Build | undefined
  let shownPotions = -1
  let shownMaxPotions = -1
  const slotItems = Array.from({ length: ENGRAVING_SLOTS }, () => document.createElement('li'))
  slots.replaceChildren(...slotItems)
  const meterIds = ['hp', 'stamina', 'mp', 'enemyHp', 'posture'] as const
  const meters = meterIds.map((id) => {
    const row = document.querySelector<HTMLElement>(`[data-meter="${id}"]`)
    const bar = row?.querySelector('progress')
    const label = row?.querySelector('span')
    if (!row || !bar || !label) throw new Error(`缺少 HUD 资源栏 ${id}`)
    return { row, bar, label }
  })

  return (state: CombatState, config: GameConfig, viewLabel: string) => {
    const { player, enemy } = state
    if (shownBuild !== state.build) {
      shownBuild = state.build
      setText(weapon, weapons[state.build.weapon].name)
      weapon.dataset.weapon = state.build.weapon
      setText(spell, spells[state.build.spell].name)
      spell.dataset.element = state.build.spell
      slotItems.forEach((slot, index) => {
        const engraving = state.build.engravings[index]
        const mutated = engraving && state.build.mutations?.includes(engraving)
        slot.classList.toggle('empty', !engraving)
        slot.classList.toggle('mutated', Boolean(mutated))
        setText(slot, engraving ? engravingName(engraving, state.build) : '空槽')
        slot.title = engraving
          ? mutated ? `${mutations[engraving].detail} 侵蚀代价 · ${mutations[engraving].cost}` : engravings[engraving].detail
          : ''
      })
    }
    const activeMark = enemy.hp > 0 ? enemy.mark : null
    if (activeMark) {
      const element = spells[activeMark.spell]
      mark.dataset.element = activeMark.spell
      setText(mark, `【${element.icon}】${element.mark} ${seconds(activeMark.remaining)}`)
    } else {
      delete mark.dataset.element
      setText(mark, '无元素印记')
    }
    const { maxHp, damageBonusPercent } = deathMarkStats(state.deathMarks, config)
    setText(elements.deathMarks, `死痕 ${state.deathMarks} / ${MAX_DEATH_MARKS}`)
    elements.deathMarks.dataset.eroded = state.deathMarks > 0 ? 'true' : 'false'
    setText(elements.damageBonus, `全伤害 +${Number(damageBonusPercent.toFixed(2))}%`)
    setText(elements.bossStage, enemy.stage === 2 ? '第二阶段' : '第一阶段')
    elements.bossStage.classList.toggle('mutated', enemy.stage === 2)

    meters[0].row.dataset.low = player.hp > 0 && player.hp / Math.max(1, maxHp) <= 0.34 ? 'true' : 'false'
    meters[3].row.dataset.stage = String(enemy.stage)
    meters[4].row.dataset.vulnerable = enemy.action.phase === 'vulnerable' ? 'true' : 'false'

    const hpWidth = `${maxHp / config.player.maxHp * 100}%`
    if (meters[0].bar.style.width !== hpWidth) meters[0].bar.style.width = hpWidth
    const resources = [
      [player.hp, maxHp],
      [player.stamina, config.player.maxStamina],
      [player.mp, config.player.maxMp],
      [enemy.hp, config.enemy.maxHp],
      [enemy.posture, config.enemy.maxPosture],
    ]
    meters.forEach(({ bar, label }, index) => {
      const [value, max] = resources[index]
      if (bar.max !== max) bar.max = max
      if (bar.value !== value) bar.value = value
      const shown = index === 0 ? Number(value.toFixed(2)) : Math.floor(value)
      setText(label, `${shown} / ${Number(max.toFixed(2))}`)
    })

    const bloodContract = state.build.mutations?.includes('crimson')
    setText(potions, bloodContract ? '已封禁' : `${player.potions} 口`)
    if (potionVials) {
      const total = bloodContract ? 0 : Math.max(config.potion.charges, player.potions)
      if (shownPotions !== player.potions || shownMaxPotions !== total) {
        shownPotions = player.potions
        shownMaxPotions = total
        potionVials.replaceChildren(...Array.from({ length: total }, (_, i) => makeVialIcon(i < player.potions)))
      }
    }

    instant.hidden = player.instantFrames <= 0
    if (!instant.hidden) setText(instant, `瞬时咏唱 ${seconds(player.instantFrames)} · E / Q${bloodContract ? ' · 消耗生命' : ''}`)

    const action = enemy.action
    const phase = enemyPhases[action.phase]
    const attack = 'move' in action ? bossMoves[action.move] : null
    const signal = attack?.signal === 'blue' ? '冷蓝可弹反' : '绯红仅可闪避'
    const move = 'move' in action && attack
      ? `${action.combo ? '红蓝连击 · ' : ''}${attack.name}${action.phase === 'recovery' ? '' : ` · ${signal}`}` : ''
    const threats = []
    if (state.threats.some(({ kind }) => kind === 'shadow')) threats.push('残影追斩 · 绯红仅可闪避')
    if (state.threats.some(({ kind }) => kind === 'zone')) threats.push('侵蚀禁区 · 持续伤害')
    elements.threats.hidden = threats.length === 0
    setText(elements.threats, threats.join(' / '))
    const playerAction = player.action
    const charging = chargeReady(playerAction, config)

    if ('move' in action && attack && action.phase !== 'recovery' && enemy.hp > 0 && player.hp > 0) {
      status.dataset.signal = attack.signal
    } else if (action.phase === 'vulnerable') {
      status.dataset.signal = 'vulnerable'
    } else {
      delete status.dataset.signal
    }

    if (player.hp === 0) setText(status, '生命耗尽')
    else if (enemy.hp === 0) setText(status, '十二刻痕的魔女已击败')
    else if (action.phase === 'transition') setText(status, '十二刻痕的魔女进入第二阶段')
    else if (charging) setText(status, '蓄力就绪，松开左键出招')
    else if (action.phase === 'vulnerable') {
      const softLimit = Math.min(config.enemy.engravingBurstSoftRatio, config.enemy.engravingBurstLimitRatio)
      const burstSoftened = state.build.engravings.length && (action.damageTaken ?? 0) >= config.enemy.maxHp * softLimit
      const modifier = burstSoftened ? '连携追击伤害衰减' : `${config.enemy.vulnerability}× 伤害`
      setText(status, `敌人倒地易伤 ${seconds(config.enemy.vulnerableFrames - action.elapsed)} · ${modifier}`)
    }
    else if (state.notice) setText(status, state.notice.text)
    else if (config.debug.enemyPaused) setText(status, '首领 AI 已暂停')
    else setText(status, move ? `${phase} · ${move}` : '十二刻痕的魔女')

    setText(view, viewLabel)
    overlay.hidden = !config.debug.states
    if (!overlay.hidden) {
      let pose = '自由行动'
      if (player.hp === 0) pose = '生命耗尽'
      else if (playerAction) {
        const { kind, frame } = playerAction
        const phase = phaseNames[playerAction.phase]
        const title = kind === 'charge' ? (playerAction.weapon === 'staff' ? '蓄力穿透' : '蓄力剑气')
          : kind === 'parry' && playerAction.weapon === 'staff' ? '屏障' : moveNames[kind]
        pose = `${title} ${phase} ${frame}/${phaseFrames(playerAction, config)} 帧`
        if (kind === 'attack' && playerAction.release === null && playerAction.phase === 'windup') {
          pose = charging ? '蓄力就绪' : `普攻前摇 · 长按蓄力 ${frame}/${playerAction.holdFrames} 帧`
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
      const dodgeLock = player.dodgeLockFrames > 0 ? `\n闪避冷却 ${player.dodgeLockFrames} 帧` : ''
      const manaMark = player.manaMarkCooldown > 0 ? `\n聚魔挂印冷却 ${player.manaMarkCooldown} 帧` : ''
      const quickCharge = player.quickChargeReady ? '\n碎甲 · 下次蓄力加速' : ''
      setText(overlay, `玩家 ${pose}\n敌人 ${enemyLabel}${config.debug.enemyPaused ? '（暂停出招）' : ''}${queue}${frozen}${cast}${dodgeLock}${manaMark}${quickCharge}`)
    }
  }
}
