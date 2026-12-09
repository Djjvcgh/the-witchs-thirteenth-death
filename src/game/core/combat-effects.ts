import { spells } from '../config/arsenal'
import type { SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'
import { phaseTwoThreshold } from './boss'
import { crimsonBerserk } from './build'
import type { CombatEvent, CombatState, CombatTarget } from './combat'
import { combatStats } from './death-marks'
import { angleTo, circlesOverlap, direction } from './geometry'
import type { Vec2 } from './geometry'
import type { PlayerAction } from './player-action'

type EchoCast = { consumedMark: SpellId | null; renewed: boolean }
export type DelayedEffect = { position: Vec2; remaining: number; radius: number; damage: number } & (
  | { kind: 'echo'; cast: EchoCast; posture: number }
  | { kind: 'shadow'; weapon: WeaponId; spell?: SpellId }
)
export type SynergyEffect = 'fireBurst' | 'frostShatter' | 'lightningStrike' | 'thunder' | 'echo' | 'shadow' | 'reflection'

export function notice(state: CombatState, config: GameConfig, text: string): void {
  state.notice = { text, frames: config.feedback.noticeFrames }
}

export function impact(
  state: CombatState, config: GameConfig, kind: keyof GameConfig['impact'], target: CombatEvent['target'],
  applyKnockback = true, enemy: CombatTarget = state.enemy,
): void {
  const params = config.impact[kind]
  const body = target === 'player' ? state.player : enemy
  const source = target === 'player' ? enemy : state.player
  state.hitstop = Math.max(state.hitstop, params.hitstopFrames)
  state.events.push({ kind, target, position: body.position, ...(target === 'enemy' && enemy.id ? { enemyId: enemy.id } : {}) })
  if (applyKnockback && params.knockbackDistance > 0) {
    const away = direction(angleTo(source.position, body.position, 0))
    const frames = config.feedback.knockbackFrames
    const step = params.knockbackDistance / frames
    body.impulse = { remaining: frames, velocity: { x: away.x * step, y: away.y * step } }
  }
}

export function damageBoss(state: CombatState, amount: number, config: GameConfig): void {
  damageEnemy(state, amount, config, state.enemy)
}

export function damageEnemy(state: CombatState, amount: number, config: GameConfig, enemy: CombatTarget): void {
  if (enemy.hp === 0 || enemy.action.phase === 'transition') return
  const action = enemy.action
  let damage = amount * combatStats(state, config).damageScale
  if (action.phase === 'vulnerable') {
    const { maxHp, engravingBurstSoftRatio, engravingBurstLimitRatio } = config.enemy
    const vulnerability = enemy.tuning?.vulnerability ?? config.enemy.vulnerability
    damage *= vulnerability
    if (enemy.stage && state.build.engravings.length) {
      const used = action.damageTaken ?? 0
      const totalLimit = maxHp * engravingBurstLimitRatio
      const softLimit = Math.min(maxHp * engravingBurstSoftRatio, totalLimit)
      const tail = totalLimit - softLimit
      const fullDamage = Math.min(damage, Math.max(0, softLimit - used))
      const room = Math.max(0, tail - Math.max(0, used - softLimit))
      // The tail leaves each follow-up hit some damage as the combo nears its limit.
      damage = fullDamage + (tail > 0 ? room * -Math.expm1(-(damage - fullDamage) / tail) : 0)
    }
  }
  // Preserve the phase change even if a single hit would empty the first health bar.
  const previousHp = enemy.hp
  const minimum = enemy.stage === 1 ? Math.min(1, phaseTwoThreshold(config) / 2, previousHp) : 0
  enemy.hp = Math.max(minimum, previousHp - damage)
  if (action.phase === 'vulnerable') action.damageTaken = (action.damageTaken ?? 0) + (previousHp - enemy.hp)
}

export function damagePosture(state: CombatState, amount: number, config: GameConfig, enemy: CombatTarget = state.enemy): void {
  if (amount <= 0 || enemy.hp === 0 || enemy.action.phase === 'vulnerable' || enemy.action.phase === 'transition') return
  enemy.posture = Math.max(0, enemy.posture - amount)
  enemy.postureRegenDelay = (enemy.tuning ?? config.enemy).postureRegenDelayFrames
  if (enemy.posture === 0) {
    enemy.action = { phase: 'vulnerable', elapsed: 0 }
    notice(state, config, enemy.tuning ? `${enemy.tuning.name}架势崩溃 · 倒地易伤` : '架势崩溃，首领倒地易伤')
  }
}

export function effect(state: CombatState, kind: SynergyEffect, position = state.enemy.position, radius?: number, from?: Vec2): void {
  state.events.push({ kind, target: 'enemy', position, radius, from })
}

function applyMark(enemy: CombatTarget, config: GameConfig, spell: SpellId): void {
  enemy.mark = { spell, remaining: config.spells[spell].markFrames }
}

function healPlayer(state: CombatState, config: GameConfig, amount: number): void {
  const { maxHp } = combatStats(state, config)
  state.player.hp = Math.min(maxHp, state.player.hp + amount)
}

export function contractWeaponHeal(state: CombatState, config: GameConfig): void {
  if (state.build.mutations?.includes('crimson')) healPlayer(state, config, config.mutations.crimson.weaponHeal)
}

export function payLife(state: CombatState, amount: number, minimum: number): void {
  const { player } = state
  player.hp = Math.min(player.hp, Math.max(minimum, player.hp - amount))
}

const finishers = {
  fire: { event: 'fireBurst', label: '烈焰引爆' },
  frost: { event: 'frostShatter', label: '冰霜粉碎' },
  lightning: { event: 'lightningStrike', label: '落雷' },
} as const

function triggerMark(state: CombatState, config: GameConfig, enemy: CombatTarget, spell: SpellId, consume: boolean, scale = 1, strikes = 1) {
  if (consume) {
    enemy.mark = null
    for (const pending of state.delayed) {
      if (pending.kind === 'echo' && !pending.cast.renewed) pending.cast.consumedMark = spell
    }
  }
  for (let strike = 0; strike < strikes; strike++) {
    effect(state, finishers[spell].event, enemy.position)
    if (state.build.mutations?.includes('crimson')) healPlayer(state, config, config.mutations.crimson.markHeal)
  }
  const { fire, frost, lightning } = config.spells
  return {
    damage: (spell === 'fire' ? fire.burstDamage : spell === 'lightning' ? lightning.strikeDamage : 0) * scale * strikes,
    posture: spell === 'frost' ? frost.shatterPosture * scale : 0,
    label: finishers[spell].label,
  }
}

type WeaponContact = { kind: 'attack' } | { kind: 'charge'; staminaCost: number } | { kind: 'shadow'; origin: Vec2 }

export function weaponHit(
  state: CombatState, config: GameConfig, weapon: WeaponId, damage: number, hit: WeaponContact,
  enemy: CombatTarget = state.enemy,
): void {
  const { player, build } = state
  if (enemy.hp === 0 || enemy.action.phase === 'transition') return
  const { kind } = hit
  const equipped = build.engravings
  const charge = kind === 'charge'
  const sunder = charge && build.mutations?.includes('sunder')
  let posture = charge ? config.weapons[weapon].charge.postureDamage : 0
  let label = kind === 'shadow' ? '残影追击' : charge ? (weapon === 'sword' ? '蓄力剑气' : '蓄力穿透')
    : (weapon === 'sword' ? '月蚀斩击' : '星辉魔弹')

  const spell = enemy.mark?.spell
  if (spell && (spell === 'fire' || (charge && spell === 'frost') || sunder)) {
    const finisher = triggerMark(state, config, enemy, spell, true, sunder ? config.mutations.sunder.finisherScale : 1)
    damage += finisher.damage
    posture += finisher.posture
    if (sunder && spell === 'lightning') posture += config.mutations.sunder.lightningPosture
    label += ` · ${finisher.label}`
  }

  if (hit.kind === 'charge' && equipped.includes('sunder')) {
    const tuning = config.engravings.sunder
    posture += tuning.postureDamage
    if (enemy.action.phase === 'vulnerable') {
      player.stamina = Math.min(config.player.maxStamina, player.stamina + hit.staminaCost * tuning.staminaRefundRatio)
      player.quickChargeReady = true
      label += ' · 碎甲返精'
    }
  }
  if (build.mutations?.includes('crimson')) contractWeaponHeal(state, config)
  else if (weapon === 'sword' && !charge && equipped.includes('crimson')) {
    const tuning = config.engravings.crimson
    const bonus = crimsonBerserk(build, player.hp, state.deathMarks, config, combatStats(state, config).maxHp) ? tuning.berserkHeal : 0
    healPlayer(state, config, tuning.heal + bonus)
  }

  const mana = config.engravings.mana
  const hasMana = equipped.includes('mana')
  if (hasMana && player.mp >= config.player.maxMp && player.manaMarkCooldown === 0) {
    applyMark(enemy, config, build.spell)
    player.manaMarkCooldown = mana.markCooldownFrames
    label += ` · 聚魔挂印 · ${spells[build.spell].mark}`
  }
  if (!(kind === 'attack' && build.mutations?.includes('thunder'))) {
    const gain = kind === 'shadow' ? 0 : config.weapons[weapon][kind].mpGain
    player.mp = Math.min(config.player.maxMp, player.mp + gain + (hasMana ? mana.gain : 0))
  }

  damageEnemy(state, damage, config, enemy)
  if (hit.kind === 'shadow') effect(state, 'shadow', enemy.position, undefined, hit.origin)
  else impact(state, config, hit.kind, 'enemy', true, enemy)
  notice(state, config, `${label}命中`)
  damagePosture(state, posture, config, enemy)
}

export function spellHit(
  state: CombatState, config: GameConfig, spell: SpellId, damage: number, instant: boolean,
  enemy: CombatTarget = state.enemy,
): void {
  if (enemy.action.phase === 'transition') return
  damageEnemy(state, damage, config, enemy)
  applyMark(enemy, config, spell)
  impact(state, config, 'magic', 'enemy', true, enemy)
  notice(state, config, `${instant ? '瞬时咏唱 · ' : ''}${spells[spell].name}命中 · ${spells[spell].mark}`)
}

export function startEcho(state: CombatState, config: GameConfig, action: Extract<PlayerAction, { kind: 'magic' }>): void {
  if (!state.build.engravings.includes('echo')) return
  const { player } = state
  const { range } = config.spells[action.spell]
  const distance = action.aim ? Math.min(range, Math.hypot(action.aim.x - player.position.x, action.aim.y - player.position.y)) : range
  const travel = direction(action.facing)
  const position = { x: player.position.x + travel.x * distance, y: player.position.y + travel.y * distance }
  const { radius, damage, delayFrames } = config.engravings.echo
  const cast: EchoCast = { consumedMark: null, renewed: false }
  const pulse = { kind: 'echo' as const, radius, position, cast }
  if (state.build.mutations?.includes('echo') && action.instant) {
    const tuning = config.mutations.echo
    const mutated = { ...pulse, damage: tuning.pulseDamage, posture: tuning.postureDamage }
    state.delayed.push({ ...mutated, remaining: delayFrames }, { ...mutated, remaining: tuning.secondDelayFrames })
  } else {
    state.delayed.push({ ...pulse, remaining: delayFrames, damage, posture: 0 })
  }
}

export function defenseSynergy(
  state: CombatState, config: GameConfig, defense: 'dodge' | 'parry', projectile = false,
  enemy: CombatTarget = state.enemy,
): number {
  const { player, build } = state
  let label = defense === 'parry' ? '完美弹反' : '精准闪避'
  let posture = 0
  const spell = enemy.action.phase === 'transition' ? undefined : enemy.mark?.spell
  const thunder = defense === 'parry' && build.engravings.includes('thunder')
  const resonance = thunder && build.mutations?.includes('thunder')
  if (spell && (resonance || spell === 'lightning')) {
    const strikes = resonance && spell === 'lightning' ? config.mutations.thunder.lightningStrikes : 1
    const mark = triggerMark(state, config, enemy, spell, Boolean(resonance), 1, strikes)
    damageEnemy(state, mark.damage, config, enemy)
    posture += mark.posture
    label += ` · ${resonance ? '劫雷共鸣 · ' : ''}${mark.label}`
  }

  if (thunder) {
    const tuning = config.engravings.thunder
    effect(state, 'thunder', player.position, tuning.radius)
    if (circlesOverlap({ center: player.position, radius: tuning.radius }, { center: enemy.position, radius: (enemy.tuning ?? config.enemy).radius })) {
      damageEnemy(state, tuning.damage, config, enemy)
      posture += tuning.postureDamage
      label += ' · 雷鸣'
    }
    if (spell && enemy.mark && !resonance) {
      enemy.mark.remaining = Math.min(config.spells[spell].markFrames, enemy.mark.remaining + tuning.markExtensionFrames)
      label += ' · 延长印记'
    }
  }
  if (defense === 'dodge' && build.engravings.includes('shadow')) {
    const { delayFrames, range, damage } = config.engravings.shadow
    const shadow = { kind: 'shadow' as const, position: player.position, remaining: delayFrames, radius: range, damage, weapon: build.weapon }
    if (build.mutations?.includes('shadow')) {
      const tuning = config.mutations.shadow
      const copy = { ...shadow, spell: build.spell, damage: tuning.copyDamage }
      state.delayed.push(copy, { ...copy, remaining: tuning.secondDelayFrames })
    } else {
      state.delayed.push(shadow)
    }
  }
  notice(state, config, `${label} · 瞬时咏唱就绪`)
  return projectile ? posture * config.engravings.thunder.volleyPostureScale : posture
}

export function tickDelayedEffects(
  state: CombatState, config: GameConfig, targets: readonly CombatTarget[] = [state.enemy],
  blocked?: (start: Vec2, end: Vec2, radius: number) => boolean,
): void {
  state.delayed = state.delayed.filter((pending) => {
    if (--pending.remaining > 0) return true
    const alive = targets.filter((enemy) => enemy.hp > 0 && enemy.action.phase !== 'transition')
    if (alive.length === 0) return false
    const { position, radius, damage } = pending
    if (pending.kind === 'echo') effect(state, 'echo', position, radius)
    for (const enemy of alive) {
      const hit = circlesOverlap({ center: position, radius }, { center: enemy.position, radius: (enemy.tuning ?? config.enemy).radius })
      if (!hit || blocked?.(position, enemy.position, 0)) continue
      if (pending.kind === 'echo') {
        const { cast } = pending
        damageEnemy(state, damage, config, enemy)
        notice(state, config, pending.posture > 0 ? '禁咒回响 · 爆炸命中' : '回响爆炸命中')
        if (cast.consumedMark && !cast.renewed) {
          applyMark(enemy, config, cast.consumedMark)
          cast.renewed = true
          notice(state, config, `回响续印 · ${spells[cast.consumedMark].mark}`)
        }
        damagePosture(state, pending.posture, config, enemy)
      } else if (pending.spell) {
        damageEnemy(state, damage, config, enemy)
        applyMark(enemy, config, pending.spell)
        effect(state, 'shadow', enemy.position, undefined, position)
        notice(state, config, `幻影夺舍 · ${spells[pending.spell].mark}`)
      } else {
        weaponHit(state, config, pending.weapon, damage, { kind: 'shadow', origin: position }, enemy)
      }
    }
    return false
  })
}
