import { spells } from '../config/arsenal'
import type { SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'
import { phaseTwoThreshold } from './boss'
import { engravingTuning } from './build'
import type { CombatEvent, CombatState } from './combat'
import { deathMarkStats } from './death-marks'
import { angleTo, circlesOverlap, direction } from './geometry'
import type { Vec2 } from './geometry'

export type DelayedEffect = { kind: 'echo' | 'shadow'; position: Vec2; remaining: number; radius: number; damage: number }
export type SynergyEffect = 'fireBurst' | 'frostShatter' | 'lightningStrike' | 'thunder' | 'echo' | 'shadow' | 'reflection'

export function notice(state: CombatState, config: GameConfig, text: string): void {
  state.notice = { text, frames: config.feedback.noticeFrames }
}

export function impact(state: CombatState, config: GameConfig, kind: keyof GameConfig['impact'], target: CombatEvent['target'], applyKnockback = true): void {
  const params = config.impact[kind]
  const body = state[target]
  const source = target === 'player' ? state.enemy : state.player
  state.hitstop = Math.max(state.hitstop, params.hitstopFrames)
  state.events.push({ kind, target, position: body.position })
  if (applyKnockback && params.knockbackDistance > 0) {
    const away = direction(angleTo(source.position, body.position, 0))
    const frames = config.feedback.knockbackFrames
    const step = params.knockbackDistance / frames
    body.impulse = { remaining: frames, velocity: { x: away.x * step, y: away.y * step } }
  }
}

export function damageBoss(state: CombatState, amount: number, config: GameConfig): void {
  const { enemy } = state
  if (enemy.hp === 0 || enemy.action.phase === 'transition') return
  const multiplier = enemy.action.phase === 'vulnerable' ? config.enemy.vulnerability : 1
  // Preserve the phase change even if a single hit would empty the first health bar.
  const minimum = enemy.stage === 1 ? Math.min(1, phaseTwoThreshold(config) / 2, enemy.hp) : 0
  enemy.hp = Math.max(minimum, enemy.hp - amount * multiplier * deathMarkStats(state.deathMarks, config).damageScale)
}

export function damagePosture(state: CombatState, amount: number, config: GameConfig): void {
  const { enemy } = state
  if (amount <= 0 || enemy.hp === 0 || enemy.action.phase === 'vulnerable' || enemy.action.phase === 'transition') return
  enemy.posture = Math.max(0, enemy.posture - amount)
  enemy.postureRegenDelay = config.enemy.postureRegenDelayFrames
  if (enemy.posture === 0) {
    enemy.action = { phase: 'vulnerable', elapsed: 0 }
    notice(state, config, '架势崩溃，首领倒地易伤')
  }
}

export function effect(state: CombatState, kind: SynergyEffect, position = state.enemy.position, radius?: number, from?: Vec2): void {
  state.events.push({ kind, target: 'enemy', position, radius, from })
}

export function weaponHit(state: CombatState, config: GameConfig, weapon: WeaponId, action: 'attack' | 'charge', damage: number): void {
  const { enemy, player, build } = state
  if (enemy.action.phase === 'transition') return
  const tuning = config.weapons[weapon]
  const equipped = build.engravings
  let posture = action === 'charge' ? tuning.charge.postureDamage : 0
  let label = action === 'charge' ? (weapon === 'sword' ? '蓄力剑气' : '蓄力穿透') : (weapon === 'sword' ? '月蚀斩击' : '星辉魔弹')

  if (enemy.mark?.spell === 'fire') {
    enemy.mark = null
    damage += config.spells.fire.burstDamage
    effect(state, 'fireBurst')
    label += ' · 烈焰引爆'
  } else if (enemy.mark?.spell === 'frost' && action === 'charge') {
    enemy.mark = null
    posture += config.spells.frost.shatterPosture
    effect(state, 'frostShatter')
    label += ' · 冰霜粉碎'
  }

  if (action === 'charge' && equipped.includes('sunder')) posture += engravingTuning('sunder', build, config).postureDamage
  if (weapon === 'sword' && equipped.includes('crimson')) {
    player.hp = Math.min(deathMarkStats(state.deathMarks, config).maxHp, player.hp + engravingTuning('crimson', build, config).heal)
  }
  const extraMana = equipped.includes('mana') ? engravingTuning('mana', build, config).gain : 0
  player.mp = Math.min(config.player.maxMp, player.mp + tuning[action].mpGain + extraMana)
  damageBoss(state, damage, config)
  impact(state, config, action, 'enemy')
  notice(state, config, `${label}命中`)
  damagePosture(state, posture, config)
}

export function spellHit(state: CombatState, config: GameConfig, spell: SpellId, damage: number, instant: boolean): void {
  if (state.enemy.action.phase === 'transition') return
  damageBoss(state, damage, config)
  state.enemy.mark = { spell, remaining: config.spells[spell].markFrames }
  impact(state, config, 'magic', 'enemy')
  notice(state, config, `${instant ? '瞬时咏唱 · ' : ''}${spells[spell].name}命中 · ${spells[spell].mark}`)
}

export function defenseSynergy(state: CombatState, config: GameConfig, defense: 'dodge' | 'parry'): number {
  const { enemy, player, build } = state
  const equipped = build.engravings
  let label = defense === 'parry' ? '完美弹反' : '精准闪避'
  let posture = 0
  if (enemy.mark?.spell === 'lightning') {
    damageBoss(state, config.spells.lightning.strikeDamage, config)
    effect(state, 'lightningStrike')
    label += ' · 落雷'
  }

  if (defense === 'parry' && equipped.includes('thunder')) {
    const thunder = engravingTuning('thunder', build, config)
    effect(state, 'thunder', player.position, thunder.radius)
    if (circlesOverlap({ center: player.position, radius: thunder.radius }, { center: enemy.position, radius: config.enemy.radius })) {
      damageBoss(state, thunder.damage, config)
      posture += thunder.postureDamage
      label += ' · 雷鸣'
    }
  }
  if (defense === 'dodge' && equipped.includes('shadow')) {
    const { delayFrames, range, damage } = engravingTuning('shadow', build, config)
    const shadow = { kind: 'shadow' as const, position: player.position, remaining: delayFrames, radius: range, damage }
    state.delayed.push(shadow)
    if (build.mutations?.includes('shadow')) {
      state.delayed.push({ ...shadow, remaining: config.mutations.shadow.secondDelayFrames })
    }
  }
  notice(state, config, `${label} · 瞬时咏唱就绪`)
  return posture
}

export function tickDelayedEffects(state: CombatState, config: GameConfig): void {
  const { enemy } = state
  state.delayed = state.delayed.filter((pending) => {
    if (--pending.remaining > 0) return true
    if (enemy.hp === 0 || enemy.action.phase === 'transition') return false
    const { radius } = pending
    const hit = circlesOverlap({ center: pending.position, radius }, { center: enemy.position, radius: config.enemy.radius })
    if (pending.kind === 'echo') effect(state, 'echo', pending.position, radius)
    if (hit) {
      damageBoss(state, pending.damage, config)
      if (pending.kind === 'shadow') effect(state, 'shadow', enemy.position, undefined, pending.position)
      notice(state, config, pending.kind === 'echo' ? '回响爆炸命中' : '残影追击命中')
    }
    return false
  })
}
