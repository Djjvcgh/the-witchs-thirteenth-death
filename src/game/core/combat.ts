import { spells } from '../config/arsenal'
import type { SpellId } from '../config/arsenal'
import { bossMoves, phaseTwoAttacks } from '../config/boss'
import type { BossMove } from '../config/boss'
import type { GameConfig } from '../config/combat'
import { bossArea, phaseTwoThreshold, recoverBossPosture, stepBoss, threatArea } from './boss'
import type { BossAction, BossThreat } from './boss'
import { defaultBuild, engravingTuning, normalizeBuild, spellCost } from './build'
import type { Build } from './build'
import { damageBoss, damagePosture, defenseSynergy, effect, impact, notice, spellHit, tickDelayedEffects, weaponHit } from './combat-effects'
import type { DelayedEffect, SynergyEffect } from './combat-effects'
import { clampDeathMarks, deathMarkStats } from './death-marks'
import { STEP_SECONDS } from './fixed-step'
import { angleTo, circlesOverlap, clamp, direction, distanceSquared, halfAngle, sectorOverlapsCircle } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'
import { actionTiming, canCancelAttack, dodgeInvulnerable, perfectDodge, perfectParry, phaseFrames } from './player-action'
import type { PlayerAction } from './player-action'
import { advanceProjectile, projectile } from './projectile'
import type { Projectile } from './projectile'

export interface CombatInput {
  move: Vec2
  aim?: Vec2
  attackPressed?: boolean
  attackHeld?: boolean
  attackReleased?: boolean
  parry?: boolean
  dodge?: boolean
  magic?: boolean
  potion?: boolean
}

type Impulse = { velocity: Vec2; remaining: number }
type Body = { position: Vec2; impulse: Impulse | null }
type Command = Exclude<PlayerAction['kind'], 'charge'>
type QueuedAction = { frames: number } & (
  | { kind: Exclude<Command, 'magic'> }
  | { kind: 'magic'; instantAtPress: boolean }
)
interface Player extends Body {
  facing: number
  hp: number
  stamina: number
  mp: number
  potions: number
  instantFrames: number
  parryProtectionFrames: number
  regenDelay: number
  action: PlayerAction | null
  queued: QueuedAction | null
}

export interface CombatEvent {
  kind: keyof GameConfig['impact'] | SynergyEffect
  target: 'player' | 'enemy'
  position: Vec2
  radius?: number
  from?: Vec2
}

export interface CombatState {
  player: Player
  enemy: Body & {
    hp: number; posture: number; postureRegenDelay: number; action: BossAction
    stage: 1 | 2; rng: number; mark: { spell: SpellId; remaining: number } | null
  }
  build: Build
  deathMarks: number
  projectiles: Projectile[]
  delayed: DelayedEffect[]
  threats: BossThreat[]
  notice: { text: string; frames: number } | null
  hitstop: number
  events: CombatEvent[]
}

export function viewportSize(config: GameConfig): Vec2 {
  const width = config.arena.viewportWidth
  return { x: width, y: width * 9 / 16 }
}

export function arenaSize(config: GameConfig): Vec2 {
  const view = viewportSize(config)
  return { x: Math.round(view.x * config.arena.sizeRatio), y: Math.round(view.y * config.arena.sizeRatio) }
}

export function createCombat(config: GameConfig, build = defaultBuild, seed = 11, marks = 0): CombatState {
  const arena = arenaSize(config)
  const deathMarks = clampDeathMarks(marks)
  return {
    player: {
      position: { x: arena.x / 2 - 42, y: arena.y / 2 + 10 },
      impulse: null,
      facing: 0,
      hp: deathMarkStats(deathMarks, config).maxHp,
      stamina: config.player.maxStamina,
      mp: config.player.maxMp,
      potions: config.potion.charges,
      instantFrames: 0,
      parryProtectionFrames: 0,
      regenDelay: 0,
      action: null,
      queued: null,
    },
    enemy: {
      position: { x: arena.x / 2, y: arena.y / 2 },
      impulse: null,
      hp: config.enemy.maxHp,
      posture: config.enemy.maxPosture,
      postureRegenDelay: 0,
      action: { phase: 'idle', elapsed: 0 },
      stage: 1,
      rng: seed,
      mark: null,
    },
    build: normalizeBuild(build),
    deathMarks,
    projectiles: [],
    delayed: [],
    threats: [],
    notice: null,
    hitstop: 0,
    events: [],
  }
}

export function setBuild(state: CombatState, build: Build): void {
  state.build = normalizeBuild(build)
}

export function setDeathMarks(state: CombatState, marks: number, config: GameConfig): void {
  const previousMax = deathMarkStats(state.deathMarks, config).maxHp
  state.deathMarks = clampDeathMarks(marks)
  state.player.hp = Math.min(1, state.player.hp / previousMax) * deathMarkStats(state.deathMarks, config).maxHp
}

function enterBossPhaseTwo(state: CombatState, config: GameConfig): boolean {
  const { enemy } = state
  if (enemy.stage === 2 || enemy.hp <= 0 || enemy.hp >= phaseTwoThreshold(config)) return false
  enemy.stage = 2
  if (enemy.posture === 0) enemy.posture = config.enemy.maxPosture
  enemy.action = { phase: 'transition', elapsed: 0 }
  enemy.impulse = null
  state.projectiles.length = 0
  state.delayed.length = 0
  state.threats.length = 0
  return true
}

export function jumpToBossPhaseTwo(state: CombatState, config: GameConfig): void {
  const threshold = phaseTwoThreshold(config)
  if (state.enemy.stage === 2 || state.enemy.hp <= 0 || state.player.hp <= 0 || threshold <= 0) return
  state.enemy.hp = Math.min(state.enemy.hp, threshold - Math.min(1, threshold / 2))
  enterBossPhaseTwo(state, config)
}

export function playerSector(player: Player, params: { radius: number; angleDegrees: number }, facing = player.facing): Sector {
  return { center: player.position, facing, radius: params.radius, angleDegrees: params.angleDegrees }
}

function contain(position: Vec2, bounds: Vec2, radius: number): Vec2 {
  const x = clamp(position.x, radius, bounds.x - radius)
  const y = clamp(position.y, radius, bounds.y - radius)
  return x === position.x && y === position.y ? position : { x, y }
}

function moveBody(body: Body, motion: Vec2, bounds: Vec2, radius: number, other: Circle, applyImpulse = true): void {
  const delta = applyImpulse ? body.impulse?.velocity : undefined
  if (applyImpulse && body.impulse && --body.impulse.remaining === 0) body.impulse = null
  const x = motion.x + (delta?.x ?? 0)
  const y = motion.y + (delta?.y ?? 0)
  if (x === 0 && y === 0) return

  // Resolve each axis so movement can slide along the other body and arena walls.
  const accept = (candidate: Vec2) => {
    const position = contain(candidate, bounds, radius)
    const closestAllowed = Math.min((radius + other.radius) ** 2, distanceSquared(body.position, other.center))
    if (distanceSquared(position, other.center) >= closestAllowed) body.position = position
  }
  accept({ x: body.position.x + x, y: body.position.y })
  accept({ x: body.position.x, y: body.position.y + y })
}

function playerMotion(player: Player, move: Vec2, config: GameConfig): Vec2 {
  const action = player.action
  if (action?.kind === 'dodge') {
    const travel = direction(action.facing)
    const distance = config.dodge.speed * STEP_SECONDS
    return { x: travel.x * distance, y: travel.y * distance }
  }

  const length = Math.hypot(move.x, move.y)
  if (length === 0) return move
  const distance = config.player.moveSpeed * STEP_SECONDS * (action ? actionTiming(action, config).moveScale : 1)
  return { x: move.x / length * distance, y: move.y / length * distance }
}

function spendStamina(player: Player, amount: number, config: GameConfig): void {
  player.stamina = Math.max(0, player.stamina - amount)
  if (amount > 0) player.regenDelay = config.stamina.regenDelayFrames
}

function baseAction(facing: number, phase: PlayerAction['phase'] = 'windup') {
  return { phase, facing, frame: 0, resolved: false }
}

function captureInput(player: Player, input: CombatInput, config: GameConfig): void {
  const action = player.action
  if (action?.kind === 'attack' && action.phase === 'windup' && action.release === null) {
    if (input.attackReleased) action.release = action.frame >= config.weapons[action.weapon].charge.holdFrames ? 'charge' : 'attack'
    else if (!input.attackHeld) player.action = null
  }

  const kind = input.dodge ? 'dodge' : input.parry ? 'parry' : input.attackPressed ? 'attack'
    : input.magic ? 'magic' : input.potion ? 'potion' : null
  if (kind === 'magic') {
    player.queued = { kind, frames: config.input.bufferFrames, instantAtPress: player.instantFrames > 0 }
  } else if (kind) {
    player.queued = { kind, frames: config.input.bufferFrames }
  }
}

function advanceAction(state: CombatState, config: GameConfig): void {
  const { player } = state
  const action = player.action
  if (!action) return

  if (action.kind === 'attack' && action.phase === 'windup') {
    action.facing = player.facing
    if (action.release === null) return
    if (action.release === 'charge') {
      const extra = state.build.mutations?.includes('sunder') ? config.mutations.sunder.extraChargeCost : 0
      const cost = config.weapons[action.weapon].charge.staminaCost + extra
      if (player.stamina < cost) {
        player.action = null
        notice(state, config, '精力不足，无法蓄力斩击')
        return
      }
      spendStamina(player, cost, config)
      player.action = { kind: 'charge', weapon: action.weapon, ...baseAction(player.facing) }
      return
    }
  }

  if (action.frame < phaseFrames(action, config)) return
  if (action.kind === 'dodge' || action.phase === 'recovery') {
    player.action = null
    return
  }
  if (action.phase === 'windup') {
    action.phase = 'active'
  } else {
    if (action.kind === 'parry' && !action.resolved) {
      const extra = state.build.mutations?.includes('thunder') ? config.mutations.thunder.extraParryCost : 0
      spendStamina(player, config.weapons[action.weapon].parry.failureCost + extra, config)
      notice(state, config, '弹反失败，消耗精力')
    }
    if ((action.kind === 'attack' || action.kind === 'charge') && !action.resolved) {
      if (action.kind === 'attack' && action.weapon === 'sword') notice(state, config, '月蚀斩击落空')
    }
    action.phase = 'recovery'
  }
  action.frame = 0
}

function startQueuedAction(state: CombatState, input: CombatInput, config: GameConfig): void {
  const { player } = state
  const queued = player.queued
  if (!queued) return
  const { kind } = queued
  const defensive = kind === 'dodge' || kind === 'parry'
  const action = player.action
  const cancelParry = action?.kind === 'parry' && action.resolved && kind !== 'potion'
  if (action && !cancelParry && !(defensive && canCancelAttack(action, config))) {
    if (--queued.frames <= 0) player.queued = null
    return
  }

  player.queued = null
  const facing = player.facing
  switch (kind) {
    case 'dodge': {
      const extra = state.build.mutations?.includes('shadow') ? config.mutations.shadow.extraDodgeCost : 0
      const cost = config.dodge.staminaCost + extra
      if (player.stamina < cost) {
        notice(state, config, '精力不足，无法闪避')
        return
      }
      spendStamina(player, cost, config)
      player.action = { kind, ...baseAction(angleTo({ x: 0, y: 0 }, input.move, facing), 'active') }
      break
    }
    case 'attack':
      player.action = { kind, weapon: state.build.weapon, ...baseAction(facing), release: input.attackHeld && !input.attackReleased ? null : 'attack' }
      break
    case 'magic': {
      const cost = spellCost(state.build.weapon, config, state.build)
      if (player.mp < cost) {
        notice(state, config, '魔力不足')
        return
      }
      const instant = queued.instantAtPress || player.instantFrames > 0
      if (instant) player.instantFrames = 0
      const extraRecoveryFrames = state.build.mutations?.includes('echo') ? config.mutations.echo.extraRecoveryFrames : 0
      player.action = { kind, ...baseAction(facing, instant ? 'active' : 'windup'), instant, cost, extraRecoveryFrames, spell: state.build.spell, aim: input.aim }
      break
    }
    case 'potion':
      if (player.potions === 0) {
        notice(state, config, '血瓶已用尽')
        return
      }
      player.action = { kind, ...baseAction(facing) }
      break
    case 'parry':
      player.action = { kind, weapon: state.build.weapon,
        ...baseAction(facing, config.weapons[state.build.weapon].parry.windupFrames === 0 ? 'active' : 'windup') }
      break
  }
}

function resolvePlayerAction(state: CombatState, config: GameConfig): void {
  const { player, enemy } = state
  const action = player.action
  if (action?.phase !== 'active' || action.resolved || action.kind === 'dodge' || action.kind === 'parry') return

  if (action.kind === 'potion') {
    const maxHp = deathMarkStats(state.deathMarks, config).maxHp
    const scale = state.build.mutations?.includes('crimson') ? config.mutations.crimson.potionHealScale : 1
    player.hp = Math.min(maxHp, player.hp + maxHp * config.potion.healFraction * scale)
    player.potions--
    action.resolved = true
    notice(state, config, '饮用血瓶，恢复生命')
    return
  }

  if (action.kind === 'magic') {
    player.mp = Math.max(0, player.mp - action.cost)
    action.resolved = true
    const tuning = config.spells[action.spell]
    state.projectiles.push(projectile(player.position, action.facing, tuning, { kind: 'spell', spell: action.spell, instant: action.instant }))
    if (state.build.engravings.includes('echo')) {
      const distance = action.aim ? Math.min(tuning.range, Math.hypot(action.aim.x - player.position.x, action.aim.y - player.position.y)) : tuning.range
      const travel = direction(action.facing)
      const { radius, damage, delayFrames } = engravingTuning('echo', state.build, config)
      state.delayed.push({
        kind: 'echo', remaining: delayFrames, radius, damage,
        position: { x: player.position.x + travel.x * distance, y: player.position.y + travel.y * distance },
      })
    }
    notice(state, config, `${action.instant ? '瞬时咏唱 · ' : ''}${spells[action.spell].name}释放`)
    return
  }

  if (action.kind === 'attack' && action.weapon === 'sword') {
    const tuning = config.weapons.sword.attack
    const area = playerSector(player, tuning, action.facing)
    if (sectorOverlapsCircle(area, { center: enemy.position, radius: config.enemy.radius })) {
      action.resolved = true
      weaponHit(state, config, 'sword', 'attack', tuning.damage)
    }
    return
  }

  const tuning = action.kind === 'charge' ? config.weapons[action.weapon].charge : config.weapons.staff.attack
  action.resolved = true
  state.projectiles.push(projectile(player.position, action.facing, tuning, { kind: 'weapon', weapon: action.weapon, action: action.kind }))
  notice(state, config, action.kind === 'attack' ? '星辉魔弹发射' : action.weapon === 'sword' ? '蓄力剑气释放' : '蓄力穿透释放')
}

function receiveAttack(state: CombatState, config: GameConfig, move: BossMove | 'shadow', source: Vec2, shot?: Projectile): void {
  const { player, enemy } = state
  const action = player.action
  const attack = move === 'shadow' ? phaseTwoAttacks.shadow : bossMoves[move]
  if (action?.kind === 'dodge' && dodgeInvulnerable(action, config)) {
    if (!action.resolved && perfectDodge(action, config)) {
      action.resolved = true
      player.mp = Math.min(config.player.maxMp, player.mp + config.dodge.mpGain)
      player.instantFrames = config.magic.instantFrames
      impact(state, config, 'dodge', 'player')
      defenseSynergy(state, config, 'dodge')
    }
    return
  }

  if (attack.signal === 'blue' && action?.kind === 'parry' && !action.resolved && perfectParry(action, config)) {
    const tuning = config.weapons[action.weapon].parry
    const incoming = angleTo(player.position, source, action.facing)
    const canParry = shot
      ? sectorOverlapsCircle(playerSector(player, tuning, action.facing), { center: source, radius: shot.radius })
      : Math.cos(incoming - action.facing) >= Math.cos(halfAngle(tuning.meleeAngleDegrees))
    if (canParry) {
      action.resolved = true
      action.phase = 'recovery'
      action.frame = 0
      player.parryProtectionFrames = tuning.protectionFrames
      player.stamina = Math.min(config.player.maxStamina, player.stamina + tuning.staminaGain)
      const gain = Math.max(spellCost(state.build.weapon, config, state.build), spellCost(action.weapon, config, state.build), tuning.mpGain, config.dodge.mpGain + 1)
      player.mp = Math.min(config.player.maxMp, player.mp + gain)
      player.instantFrames = config.magic.instantFrames
      if (!shot && enemy.action.phase !== 'vulnerable') enemy.action = { phase: 'parried', elapsed: 0 }
      impact(state, config, 'parry', 'enemy', !shot)
      if (shot && action.weapon === 'staff') {
        const staff = config.weapons.staff.parry
        const origin = source
        const heading = angleTo(origin, enemy.position, action.facing)
        state.projectiles.push(projectile(origin, heading, {
          radius: shot.radius, range: staff.reflectionRange, speed: staff.reflectionSpeed, damage: staff.reflectionDamage,
        }, { kind: 'reflected', postureDamage: staff.reflectionPosture }))
      }
      const extraPosture = defenseSynergy(state, config, 'parry')
      const posture = shot ? tuning.projectilePostureDamage : tuning.postureDamage
      damagePosture(state, posture + extraPosture, config)
      return
    }
  }

  const damage = shot?.damage ?? (move === 'shadow' ? config.enemy.phaseTwo.shadow.damage : config.enemy.moves[move].damage)
  hurtPlayer(state, config, damage, attack.name)
}

function hurtPlayer(state: CombatState, config: GameConfig, damage: number, attackName: string): void {
  const { player } = state
  if (config.debug.invincible || player.parryProtectionFrames > 0 || damage === 0) return
  player.hp = Math.max(0, player.hp - damage)
  impact(state, config, 'received', 'player')
  if (player.action?.kind === 'potion' && player.action.phase === 'windup') {
    player.action = null
    player.queued = null
    notice(state, config, '受击，喝药被打断')
  } else {
    notice(state, config, `受到${attackName}`)
  }
}

function fireBossMove(state: CombatState, config: GameConfig, move: BossMove, facing: number): boolean {
  const { player, enemy } = state
  const { position } = enemy
  if (move === 'volley') {
    state.projectiles.push(projectile(position, facing, config.enemy.moves.volley, { kind: 'boss' }))
    return false
  }
  const area = bossArea(position, move, facing, config)
  const target = { center: player.position, radius: config.player.radius }
  if (move === 'chant' && enemy.stage === 2 && enemy.action.phase === 'impact' && enemy.action.elapsed === 0) {
    const { durationFrames, intervalFrames } = config.enemy.phaseTwo.zone
    state.threats.push({ kind: 'zone', position, remaining: durationFrames, nextPulse: intervalFrames })
  }
  const hit = 'facing' in area ? sectorOverlapsCircle(area, target) : circlesOverlap(area, target)
  if (hit) receiveAttack(state, config, move, position)
  return hit
}

function tickBossThreats(state: CombatState, config: GameConfig): void {
  state.threats = state.threats.filter((threat) => {
    if (state.player.hp === 0) return false
    const area = threatArea(threat, config)
    const target = { center: state.player.position, radius: config.player.radius }
    threat.remaining--
    if (threat.kind === 'shadow') {
      if (threat.remaining > 0) return true
      if ('facing' in area && sectorOverlapsCircle(area, target)) receiveAttack(state, config, 'shadow', threat.position)
      return false
    }
    if (--threat.nextPulse === 0) {
      const { damage, intervalFrames } = config.enemy.phaseTwo.zone
      threat.nextPulse = intervalFrames
      if (circlesOverlap(area, target) && !dodgeInvulnerable(state.player.action, config)) {
        hurtPlayer(state, config, damage, phaseTwoAttacks.zone.name)
      }
    }
    return threat.remaining > 0
  })
}

function tickProjectiles(state: CombatState, config: GameConfig, bounds: Vec2): void {
  const flying = state.projectiles
  state.projectiles = []
  for (const shot of flying) {
    if (state.player.hp === 0 || state.enemy.hp === 0) break
    const hostile = shot.kind === 'boss'
    const body = hostile ? state.player : state.enemy
    const target = { center: body.position, radius: hostile ? config.player.radius : config.enemy.radius }
    const { end, contact, remaining } = advanceProjectile(shot, target)
    if (contact) {
      switch (shot.kind) {
        case 'boss':
          receiveAttack(state, config, 'volley', contact, shot)
          break
        case 'weapon':
          weaponHit(state, config, shot.weapon, shot.action, shot.damage)
          break
        case 'spell':
          spellHit(state, config, shot.spell, shot.damage, shot.instant)
          break
        case 'reflected':
          damageBoss(state, shot.damage, config)
          effect(state, 'reflection')
          notice(state, config, '屏障反弹 · 星屑命中')
          damagePosture(state, shot.postureDamage, config)
          break
      }
      if (enterBossPhaseTwo(state, config)) break
      if (!(shot.kind === 'weapon' && shot.weapon === 'staff' && shot.action === 'charge')) continue
      shot.contacted = true
    }
    if (remaining === 0 || end.x < 0 || end.x > bounds.x || end.y < 0 || end.y > bounds.y) continue
    shot.position = end
    shot.remaining = remaining
    state.projectiles.push(shot)
  }
}

function endCombat(state: CombatState): void {
  state.player.action = null
  state.player.queued = null
  state.player.instantFrames = 0
  state.player.parryProtectionFrames = 0
  state.hitstop = 0
  state.projectiles.length = 0
  state.delayed.length = 0
  state.threats.length = 0
}

export function stepCombat(state: CombatState, input: CombatInput, config: GameConfig): void {
  const { player, enemy } = state
  state.events.length = 0
  if (player.hp === 0 || enemy.hp === 0) return endCombat(state)

  enterBossPhaseTwo(state, config)
  captureInput(player, input, config)
  if (state.hitstop > 0) {
    state.hitstop--
    return
  }

  const bounds = arenaSize(config)
  player.hp = Math.min(player.hp, deathMarkStats(state.deathMarks, config).maxHp)
  player.stamina = Math.min(player.stamina, config.player.maxStamina)
  player.mp = Math.min(player.mp, config.player.maxMp)
  enemy.hp = Math.min(enemy.hp, config.enemy.maxHp)
  enemy.posture = Math.min(enemy.posture, config.enemy.maxPosture)
  player.position = contain(player.position, bounds, config.player.radius)
  enemy.position = contain(enemy.position, bounds, config.enemy.radius)
  if (input.aim) player.facing = angleTo(player.position, input.aim, player.facing)
  if (state.notice && --state.notice.frames <= 0) state.notice = null
  if (player.regenDelay > 0) player.regenDelay--
  else player.stamina = Math.min(config.player.maxStamina, player.stamina + config.stamina.regenPerSecond * STEP_SECONDS)

  advanceAction(state, config)
  startQueuedAction(state, input, config)
  const beforeMove = player.position
  moveBody(player, playerMotion(player, input.move, config), bounds, config.player.radius, { center: enemy.position, radius: config.enemy.radius })
  moveBody(enemy, { x: 0, y: 0 }, bounds, config.enemy.radius, { center: player.position, radius: config.player.radius })

  if (player.instantFrames > 0) player.instantFrames--
  if (enemy.mark && --enemy.mark.remaining <= 0) enemy.mark = null
  recoverBossPosture(enemy, config)
  const enemyAction = enemy.action
  tickDelayedEffects(state, config)
  enterBossPhaseTwo(state, config)
  if (enemy.hp > 0) resolvePlayerAction(state, config)
  enterBossPhaseTwo(state, config)
  if (enemy.hp > 0 && !config.debug.enemyPaused) tickBossThreats(state, config)
  if (player.hp > 0 && enemy.hp > 0 && enemy.action === enemyAction) {
    const frostScale = enemy.mark?.spell === 'frost' ? config.spells.frost.slowScale : 1
    const step = { x: player.position.x - beforeMove.x, y: player.position.y - beforeMove.y }
    stepBoss(enemy, { position: player.position, step }, frostScale, config, (delta) => {
      moveBody(enemy, delta, bounds, config.enemy.radius, { center: player.position, radius: config.player.radius }, false)
    }, (move, facing) => fireBossMove(state, config, move, facing))
    if (enemy.stage === 2 && enemyAction.phase === 'impact' && enemy.action.phase === 'recovery'
      && (enemyAction.move === 'arc' || enemyAction.move === 'dash')) {
      state.threats.push({ kind: 'shadow', position: enemy.position, facing: enemyAction.facing, remaining: config.enemy.phaseTwo.shadow.delayFrames })
    }
  }
  tickProjectiles(state, config, bounds)
  if (player.hp === 0 || enemy.hp === 0) return endCombat(state)
  enterBossPhaseTwo(state, config)
  if (player.action) player.action.frame++
  if (player.parryProtectionFrames > 0) player.parryProtectionFrames--
}
