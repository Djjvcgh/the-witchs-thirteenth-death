import type { EnemyMove, GameConfig } from '../config/combat'
import { STEP_SECONDS } from './fixed-step'
import { circlesOverlap, clamp, direction, distanceSquared, sectorOverlapsCircle } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'
import { canCancelAttack, dodgeInvulnerable, perfectDodge, perfectParry, phaseFrames } from './player-action'
import type { PlayerAction } from './player-action'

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
type EnemyAction =
  | { phase: 'idle' | 'parried' | 'vulnerable'; elapsed: number }
  | { phase: 'windup' | 'impact'; elapsed: number; move: EnemyMove; facing: number }

interface Player extends Body {
  facing: number
  hp: number
  stamina: number
  mp: number
  potions: number
  instantFrames: number
  regenDelay: number
  action: PlayerAction | null
  queued: QueuedAction | null
}

export interface CombatEvent {
  kind: keyof GameConfig['impact']
  target: 'player' | 'enemy'
  position: Vec2
}

export interface CombatState {
  player: Player
  enemy: Body & { hp: number; posture: number; action: EnemyAction; nextMove: EnemyMove }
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

export function createCombat(config: GameConfig): CombatState {
  const arena = arenaSize(config)
  return {
    player: {
      position: { x: arena.x / 2 - 42, y: arena.y / 2 + 10 },
      impulse: null,
      facing: 0,
      hp: config.player.maxHp,
      stamina: config.player.maxStamina,
      mp: config.player.maxMp,
      potions: config.potion.charges,
      instantFrames: 0,
      regenDelay: 0,
      action: null,
      queued: null,
    },
    enemy: {
      position: { x: arena.x / 2, y: arena.y / 2 },
      impulse: null,
      hp: config.enemy.maxHp,
      posture: config.enemy.maxPosture,
      action: { phase: 'idle', elapsed: 0 },
      nextMove: 'blue',
    },
    notice: null,
    hitstop: 0,
    events: [],
  }
}

export function playerSector(player: Player, params: { radius: number; angleDegrees: number }, facing = player.facing): Sector {
  return { center: player.position, facing, radius: params.radius, angleDegrees: params.angleDegrees }
}

export function enemyArea(center: Vec2, move: EnemyMove, facing: number, config: GameConfig): Circle | Sector {
  if (move === 'red') return { center, radius: config.red.radius }
  return { center, facing, radius: config.blue.radius, angleDegrees: config.blue.angleDegrees }
}

function angleTo(origin: Vec2, target: Vec2, fallback: number): number {
  if (target.x === origin.x && target.y === origin.y) return fallback
  return Math.atan2(target.y - origin.y, target.x - origin.x)
}

function contain(position: Vec2, bounds: Vec2, radius: number): Vec2 {
  const x = clamp(position.x, radius, bounds.x - radius)
  const y = clamp(position.y, radius, bounds.y - radius)
  return x === position.x && y === position.y ? position : { x, y }
}

function moveBody(body: Body, motion: Vec2, bounds: Vec2, radius: number, other: Circle): void {
  const delta = body.impulse?.velocity
  if (body.impulse && --body.impulse.remaining === 0) body.impulse = null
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
  const distance = config.player.moveSpeed * STEP_SECONDS * (action ? config[action.kind].moveScale : 1)
  return { x: move.x / length * distance, y: move.y / length * distance }
}

function notice(state: CombatState, config: GameConfig, text: string): void {
  state.notice = { text, frames: config.feedback.noticeFrames }
}

function spendStamina(player: Player, amount: number, config: GameConfig): void {
  player.stamina = Math.max(0, player.stamina - amount)
  if (amount > 0) player.regenDelay = config.stamina.regenDelayFrames
}

function impact(state: CombatState, config: GameConfig, kind: CombatEvent['kind'], target: CombatEvent['target']): void {
  const params = config.impact[kind]
  const body = state[target]
  const source = target === 'player' ? state.enemy : state.player
  state.hitstop = Math.max(state.hitstop, params.hitstopFrames)
  state.events.push({ kind, target, position: body.position })
  if (params.knockbackDistance > 0) {
    const away = direction(angleTo(source.position, body.position, 0))
    const frames = config.feedback.knockbackFrames
    const step = params.knockbackDistance / frames
    body.impulse = { remaining: frames, velocity: { x: away.x * step, y: away.y * step } }
  }
}

function damagePosture(state: CombatState, amount: number, config: GameConfig): void {
  const { enemy } = state
  if (enemy.action.phase === 'vulnerable') return
  enemy.posture = Math.max(0, enemy.posture - amount)
  if (enemy.posture === 0 && enemy.hp > 0) {
    enemy.action = { phase: 'vulnerable', elapsed: 0 }
    notice(state, config, '架势崩溃，测试敌倒地易伤')
  }
}

function baseAction(facing: number, phase: PlayerAction['phase'] = 'windup') {
  return { phase, facing, frame: 0, resolved: false }
}

function captureInput(player: Player, input: CombatInput, config: GameConfig): void {
  const action = player.action
  if (action?.kind === 'attack' && action.phase === 'windup' && action.release === null) {
    if (input.attackReleased) action.release = action.frame >= config.charge.holdFrames ? 'charge' : 'attack'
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
      if (player.stamina < config.charge.staminaCost) {
        player.action = null
        notice(state, config, '精力不足，无法蓄力斩击')
        return
      }
      spendStamina(player, config.charge.staminaCost, config)
      player.action = { kind: 'charge', ...baseAction(player.facing) }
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
      spendStamina(player, config.parry.failureCost, config)
      notice(state, config, '弹反失败，消耗精力')
    }
    if ((action.kind === 'attack' || action.kind === 'charge') && !action.resolved) {
      notice(state, config, action.kind === 'attack' ? '普通攻击落空' : '蓄力斩击落空')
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
  if (player.action && !(defensive && canCancelAttack(player.action, config))) {
    if (--queued.frames <= 0) player.queued = null
    return
  }

  player.queued = null
  const facing = player.facing
  switch (kind) {
    case 'dodge':
      if (player.stamina < config.dodge.staminaCost) {
        notice(state, config, '精力不足，无法闪避')
        return
      }
      spendStamina(player, config.dodge.staminaCost, config)
      player.action = { kind, ...baseAction(angleTo({ x: 0, y: 0 }, input.move, facing), 'active') }
      break
    case 'attack':
      player.action = { kind, ...baseAction(facing), release: input.attackHeld && !input.attackReleased ? null : 'attack' }
      break
    case 'magic': {
      const cost = config.magic.mpCost
      if (player.mp < cost) {
        notice(state, config, '魔力不足')
        return
      }
      const instant = queued.instantAtPress || player.instantFrames > 0
      if (instant) player.instantFrames = 0
      player.action = { kind, ...baseAction(facing, instant ? 'active' : 'windup'), instant, cost }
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
      player.action = { kind, ...baseAction(facing) }
      break
  }
}

function resolvePlayerAction(state: CombatState, config: GameConfig): void {
  const { player, enemy } = state
  const action = player.action
  if (action?.phase !== 'active' || action.resolved || action.kind === 'dodge' || action.kind === 'parry') return

  if (action.kind === 'potion') {
    player.hp = Math.min(config.player.maxHp, player.hp + config.player.maxHp * config.potion.healFraction)
    player.potions--
    action.resolved = true
    notice(state, config, '饮用血瓶，恢复生命')
    return
  }

  if (action.kind === 'magic') {
    player.mp -= action.cost
    action.resolved = true
    notice(state, config, action.instant ? '瞬时咏唱 · 魔法释放' : '魔法释放')
  }

  const params = config[action.kind]
  const area = playerSector(player, params, action.facing)
  if (!sectorOverlapsCircle(area, { center: enemy.position, radius: config.enemy.radius })) return

  action.resolved = true
  const multiplier = enemy.action.phase === 'vulnerable' ? config.enemy.vulnerability : 1
  enemy.hp = Math.max(0, enemy.hp - params.damage * multiplier)
  const label = action.kind === 'charge' ? '蓄力斩击' : action.kind === 'attack' ? '普通攻击'
    : action.instant ? '瞬时咏唱' : '魔法'
  notice(state, config, `${label}命中`)
  impact(state, config, action.kind, 'enemy')
  if (action.kind === 'charge') damagePosture(state, config.charge.postureDamage, config)
}

function enemyImpact(state: CombatState, move: EnemyMove, facing: number, config: GameConfig): void {
  const { player, enemy } = state
  const area = enemyArea(enemy.position, move, facing, config)
  const target = { center: player.position, radius: config.player.radius }
  const hit = 'facing' in area ? sectorOverlapsCircle(area, target) : circlesOverlap(area, target)
  if (!hit) return

  const action = player.action
  if (action?.kind === 'dodge' && dodgeInvulnerable(action, config)) {
    if (!action.resolved && perfectDodge(action, config)) {
      action.resolved = true
      player.mp = Math.min(config.player.maxMp, player.mp + config.dodge.mpGain)
      player.instantFrames = config.magic.instantFrames
      impact(state, config, 'dodge', 'player')
      notice(state, config, '精准闪避 · 瞬时咏唱就绪')
    }
    return
  }

  if (move === 'blue' && action?.kind === 'parry' && !action.resolved && perfectParry(action, config)
    && sectorOverlapsCircle(playerSector(player, config.parry, action.facing), { center: enemy.position, radius: config.enemy.radius })) {
    action.resolved = true
    player.stamina = Math.min(config.player.maxStamina, player.stamina + config.parry.staminaGain)
    const gain = Math.max(config.magic.mpCost, config.parry.mpGain, config.dodge.mpGain + 1)
    player.mp = Math.min(config.player.maxMp, player.mp + gain)
    player.instantFrames = config.magic.instantFrames
    enemy.action = { phase: 'parried', elapsed: 0 }
    impact(state, config, 'parry', 'enemy')
    notice(state, config, '完美弹反 · 瞬时咏唱就绪')
    damagePosture(state, config.parry.postureDamage, config)
    return
  }

  const damage = config[move].damage
  if (config.debug.invincible || damage === 0) return
  player.hp = Math.max(0, player.hp - damage)
  impact(state, config, 'received', 'player')
  if (action?.kind === 'potion' && action.phase === 'windup') {
    player.action = null
    player.queued = null
    notice(state, config, '受击，喝药被打断')
  } else {
    notice(state, config, move === 'blue' ? '受到冷蓝斩击' : '受到绯红震击')
  }
}

function tickEnemy(state: CombatState, config: GameConfig): void {
  const { enemy, player } = state
  if (enemy.hp === 0) return
  const action = enemy.action
  // Pausing the practice enemy holds its attacks, while player-induced states still finish.
  if (config.debug.enemyPaused && (action.phase === 'idle' || action.phase === 'windup' || action.phase === 'impact')) return

  action.elapsed++
  switch (action.phase) {
    case 'idle': {
      if (action.elapsed < config.enemy.idleFrames) return
      const mode = config.debug.enemyMode
      const move = mode === 'alternate' ? enemy.nextMove : mode
      const facing = angleTo(enemy.position, player.position, Math.PI)
      enemy.action = { phase: 'windup', move, facing, elapsed: 0 }
      enemy.nextMove = move === 'blue' ? 'red' : 'blue'
      break
    }
    case 'windup':
      if (action.elapsed < config[action.move].windupFrames) return
      enemy.action = { ...action, phase: 'impact', elapsed: 0 }
      enemyImpact(state, action.move, action.facing, config)
      break
    case 'impact':
      if (action.elapsed >= config.enemy.previewFrames) enemy.action = { phase: 'idle', elapsed: 0 }
      break
    case 'parried':
      if (action.elapsed >= config.enemy.parriedFrames) enemy.action = { phase: 'idle', elapsed: 0 }
      break
    case 'vulnerable':
      if (action.elapsed >= config.enemy.vulnerableFrames) {
        enemy.posture = config.enemy.maxPosture
        enemy.action = { phase: 'idle', elapsed: 0 }
      }
      break
  }
}

export function stepCombat(state: CombatState, input: CombatInput, config: GameConfig): void {
  const { player, enemy } = state
  state.events.length = 0
  if (player.hp === 0 || enemy.hp === 0) {
    player.action = null
    player.queued = null
    player.instantFrames = 0
    state.hitstop = 0
    return
  }

  captureInput(player, input, config)
  if (state.hitstop > 0) {
    state.hitstop--
    return
  }

  const bounds = arenaSize(config)
  player.position = contain(player.position, bounds, config.player.radius)
  enemy.position = contain(enemy.position, bounds, config.enemy.radius)
  if (input.aim) player.facing = angleTo(player.position, input.aim, player.facing)
  if (state.notice && --state.notice.frames <= 0) state.notice = null
  if (player.regenDelay > 0) player.regenDelay--
  else player.stamina = Math.min(config.player.maxStamina, player.stamina + config.stamina.regenPerSecond * STEP_SECONDS)

  advanceAction(state, config)
  startQueuedAction(state, input, config)
  moveBody(player, playerMotion(player, input.move, config), bounds, config.player.radius, { center: enemy.position, radius: config.enemy.radius })
  moveBody(enemy, { x: 0, y: 0 }, bounds, config.enemy.radius, { center: player.position, radius: config.player.radius })

  if (player.instantFrames > 0) player.instantFrames--
  const enemyAction = enemy.action
  resolvePlayerAction(state, config)
  if (enemy.action === enemyAction) tickEnemy(state, config)
  if (player.action) player.action.frame++
}
