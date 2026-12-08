import type { EnemyMove, GameConfig } from '../config/m1'
import { STEP_SECONDS } from './fixed-step'
import { circlesOverlap, clamp, direction, distanceSquared, sectorOverlapsCircle } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'

export interface CombatInput {
  move: Vec2
  aim?: Vec2
  attackHeld?: boolean
  attackReleased?: boolean
  parry?: boolean
  dodge?: boolean
  magic?: boolean
  potion?: boolean
}

type TimedDirection = { elapsed: number; facing: number }
type PlayerEffect =
  | { kind: 'attack' | 'charge'; area: Sector; frames: number }
  | { kind: 'magic'; facing: number; frames: number }
  | { kind: 'potion'; frames: number }

type EnemyAction =
  | { phase: 'idle'; elapsed: number }
  | { phase: 'windup' | 'impact'; elapsed: number; move: EnemyMove; facing: number }

interface Player {
  position: Vec2
  facing: number
  hp: number
  stamina: number
  mp: number
  regenDelay: number
  heldFrames: number
  dodge: TimedDirection | null
  parry: TimedDirection | null
  effect: PlayerEffect | null
}

export interface CombatState {
  player: Player
  enemy: { position: Vec2; hp: number; posture: number; action: EnemyAction; nextMove: EnemyMove }
  notice: { text: string; frames: number } | null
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
      facing: 0,
      hp: config.player.maxHp,
      stamina: config.player.maxStamina,
      mp: config.player.maxMp,
      regenDelay: 0,
      heldFrames: 0,
      dodge: null,
      parry: null,
      effect: null,
    },
    enemy: {
      position: { x: arena.x / 2, y: arena.y / 2 },
      hp: config.enemy.maxHp,
      posture: config.enemy.maxPosture,
      action: { phase: 'idle', elapsed: 0 },
      nextMove: 'blue',
    },
    notice: null,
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
  return { x: clamp(position.x, radius, bounds.x - radius), y: clamp(position.y, radius, bounds.y - radius) }
}

function movePlayer(state: CombatState, motion: Vec2, bounds: Vec2, config: GameConfig): void {
  const player = state.player
  const length = Math.hypot(motion.x, motion.y)
  if (!player.dodge && length === 0) return

  const travel = player.dodge ? direction(player.dodge.facing) : { x: motion.x / length, y: motion.y / length }
  const distance = (player.dodge ? config.dodge.speed : config.player.moveSpeed) * STEP_SECONDS
  const enemyPosition = state.enemy.position
  const minSeparation = (config.player.radius + config.enemy.radius) ** 2

  // Resolve each axis so movement can slide along the enemy's body and arena walls.
  const accept = (candidate: Vec2) => {
    const position = contain(candidate, bounds, config.player.radius)
    const closestAllowed = Math.min(minSeparation, distanceSquared(player.position, enemyPosition))
    if (distanceSquared(position, enemyPosition) >= closestAllowed) player.position = position
  }
  accept({ x: player.position.x + travel.x * distance, y: player.position.y })
  accept({ x: player.position.x, y: player.position.y + travel.y * distance })
}

function notice(state: CombatState, config: GameConfig, text: string): void {
  state.notice = { text, frames: config.feedback.noticeFrames }
}

function spendStamina(player: Player, amount: number, config: GameConfig): void {
  player.stamina = Math.max(0, player.stamina - amount)
  if (amount > 0) player.regenDelay = config.stamina.regenDelayFrames
}

function strike(state: CombatState, charged: boolean, config: GameConfig): void {
  const { player, enemy } = state
  if (charged && player.stamina < config.charge.staminaCost) {
    notice(state, config, '精力不足，无法蓄力斩击')
    return
  }
  const params = charged ? config.charge : config.attack
  if (charged) spendStamina(player, config.charge.staminaCost, config)
  const area = playerSector(player, params)
  player.effect = { kind: charged ? 'charge' : 'attack', area, frames: config.feedback.actionFrames }
  const hit = sectorOverlapsCircle(area, { center: enemy.position, radius: config.enemy.radius })
  if (hit) {
    enemy.hp = Math.max(0, enemy.hp - params.damage)
    if (charged) enemy.posture = Math.max(0, enemy.posture - config.charge.postureDamage)
  }
  notice(state, config, `${charged ? '蓄力斩击' : '普通攻击'}${hit ? '命中' : '落空'}`)
}

function applyInput(state: CombatState, input: CombatInput, config: GameConfig): void {
  const player = state.player
  if (input.aim) player.facing = angleTo(player.position, input.aim, player.facing)

  const charged = player.heldFrames >= config.charge.holdFrames
  if (!input.attackHeld || input.attackReleased) player.heldFrames = 0
  if (input.attackHeld) player.heldFrames++
  if (player.dodge || player.parry) return

  if (input.dodge) {
    if (player.stamina < config.dodge.staminaCost) {
      notice(state, config, '精力不足，无法闪避')
      return
    }
    spendStamina(player, config.dodge.staminaCost, config)
    const facing = angleTo({ x: 0, y: 0 }, input.move, player.facing)
    player.dodge = { elapsed: 0, facing }
  } else if (input.parry) {
    player.parry = { elapsed: 0, facing: player.facing }
  } else if (input.attackReleased) {
    strike(state, charged, config)
  } else if (input.magic) {
    if (player.mp < config.magic.mpCost) {
      notice(state, config, '魔力不足')
      return
    }
    player.mp -= config.magic.mpCost
    player.effect = { kind: 'magic', facing: player.facing, frames: config.feedback.actionFrames }
    notice(state, config, '主动魔法占位触发')
  } else if (input.potion) {
    player.effect = { kind: 'potion', frames: config.feedback.actionFrames }
    notice(state, config, '血瓶占位触发')
  }
}

function enemyImpact(state: CombatState, move: EnemyMove, facing: number, config: GameConfig): void {
  const { player, enemy } = state
  const area = enemyArea(enemy.position, move, facing, config)
  const target = { center: player.position, radius: config.player.radius }
  const hit = 'facing' in area ? sectorOverlapsCircle(area, target) : circlesOverlap(area, target)
  if (!hit) return

  if (move === 'blue' && player.parry && sectorOverlapsCircle(
    playerSector(player, config.parry, player.parry.facing),
    { center: enemy.position, radius: config.enemy.radius },
  )) {
    player.parry = null
    player.stamina = Math.min(config.player.maxStamina, player.stamina + config.parry.staminaGain)
    enemy.posture = Math.max(0, enemy.posture - config.parry.postureDamage)
    notice(state, config, '弹反成功，恢复精力')
    return
  }

  if (!config.debug.invincible) {
    player.hp = Math.max(0, player.hp - config[move].damage)
    notice(state, config, move === 'blue' ? '受到冷蓝斩击' : '受到绯红震击')
  }
}

function tickEnemy(state: CombatState, config: GameConfig): void {
  const { enemy, player } = state
  if (config.debug.enemyPaused || enemy.hp === 0) return

  const action = enemy.action
  action.elapsed++
  switch (action.phase) {
    case 'idle': {
      if (action.elapsed < config.enemy.idleFrames) return
      const mode = config.debug.enemyMode
      const move = mode === 'alternate' ? enemy.nextMove : mode
      const facing = angleTo(enemy.position, player.position, Math.PI)
      enemy.action = { phase: 'windup', move, facing, elapsed: 0 }
      break
    }
    case 'windup':
      if (action.elapsed < config[action.move].windupFrames) return
      enemyImpact(state, action.move, action.facing, config)
      enemy.action = { ...action, phase: 'impact', elapsed: 0 }
      enemy.nextMove = action.move === 'blue' ? 'red' : 'blue'
      break
    case 'impact':
      if (action.elapsed >= config.enemy.previewFrames) enemy.action = { phase: 'idle', elapsed: 0 }
      break
  }
}

export function stepCombat(state: CombatState, input: CombatInput, config: GameConfig): void {
  const { player, enemy } = state
  const bounds = arenaSize(config)
  player.position = contain(player.position, bounds, config.player.radius)
  enemy.position = contain(enemy.position, bounds, config.enemy.radius)

  if (state.notice && --state.notice.frames <= 0) state.notice = null
  if (player.effect && --player.effect.frames <= 0) player.effect = null
  if (player.hp === 0 || enemy.hp === 0) {
    player.heldFrames = 0
    player.dodge = null
    player.parry = null
    return
  }

  if (player.regenDelay > 0) {
    player.regenDelay--
  } else {
    player.stamina = Math.min(config.player.maxStamina, player.stamina + config.stamina.regenPerSecond * STEP_SECONDS)
  }

  applyInput(state, input, config)
  movePlayer(state, input.move, bounds, config)
  const healthBeforeImpact = player.hp
  tickEnemy(state, config)

  if (player.dodge && ++player.dodge.elapsed >= config.dodge.frames) player.dodge = null
  if (player.parry && ++player.parry.elapsed >= config.parry.frames) {
    player.parry = null
    spendStamina(player, config.parry.failureCost, config)
    if (player.hp === healthBeforeImpact) notice(state, config, '弹反失败，消耗精力')
  }
}
