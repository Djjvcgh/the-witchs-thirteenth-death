import { bossMoveIds } from '../config/boss'
import type { BossMove } from '../config/boss'
import type { GameConfig } from '../config/combat'
import { STEP_SECONDS } from './fixed-step'
import { angleTo, direction } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'

type Attacking = { move: BossMove; facing: number; elapsed: number; contacted: boolean; combo?: true }
type Target = { position: Vec2; step: Vec2 }

export type BossThreat =
  | { kind: 'shadow'; position: Vec2; facing: number; remaining: number }
  | { kind: 'zone'; position: Vec2; remaining: number; nextPulse: number }

export type BossAction =
  | { phase: 'idle' | 'parried' | 'transition'; elapsed: number }
  | { phase: 'vulnerable'; elapsed: number; damageTaken?: number }
  | (Attacking & { phase: 'windup' | 'impact' | 'recovery' })

export function chooseBossMove(distance: number, sample: number, config: GameConfig): BossMove {
  const { pressureDistance, near, far } = config.enemy
  const weights = distance >= pressureDistance ? far : near
  const total = bossMoveIds.reduce((sum, move) => sum + weights[move], 0)
  let ticket = sample * total
  for (const move of bossMoveIds) {
    if (ticket < weights[move]) return move
    ticket -= weights[move]
  }
  return distance >= pressureDistance ? 'dash' : 'arc'
}

export function bossArea(center: Vec2, move: Exclude<BossMove, 'volley'>, facing: number, config: GameConfig): Circle | Sector {
  const tuning = config.enemy.moves[move]
  if ('angleDegrees' in tuning) return { center, facing, radius: tuning.radius, angleDegrees: tuning.angleDegrees }
  return { center, radius: tuning.radius }
}

export function bossActiveFrames(move: BossMove, config: GameConfig): number {
  if (move !== 'volley') return config.enemy.moves[move].activeFrames
  const volley = config.enemy.moves.volley
  return (volley.shots - 1) * volley.intervalFrames + 1
}

export function bossWindupFrames(action: Attacking, config: GameConfig): number {
  return action.combo ? config.enemy.phaseTwo.combo.windupFrames : config.enemy.moves[action.move].windupFrames
}

export function phaseTwoThreshold(config: GameConfig): number {
  return config.enemy.maxHp * config.enemy.phaseTwo.thresholdPercent / 100
}

export function recoverBossPosture(
  enemy: { action: BossAction; posture: number; postureRegenDelay: number }, config: GameConfig,
): void {
  const { maxPosture, postureRegenPerSecond } = config.enemy
  if (enemy.action.phase === 'vulnerable' || enemy.action.phase === 'transition' || enemy.posture >= maxPosture) return
  if (enemy.postureRegenDelay > 0) {
    enemy.postureRegenDelay--
    return
  }
  enemy.posture = Math.min(maxPosture, enemy.posture + postureRegenPerSecond * STEP_SECONDS)
}

export function threatArea(threat: BossThreat, config: GameConfig): Circle | Sector {
  const { radius } = config.enemy.phaseTwo[threat.kind]
  return threat.kind === 'zone' ? { center: threat.position, radius }
    : { center: threat.position, radius, facing: threat.facing, angleDegrees: config.enemy.phaseTwo.shadow.angleDegrees }
}

function volleyFacing(origin: Vec2, target: Target, facing: number, config: GameConfig): number {
  const { speed, range, leadRatio } = config.enemy.moves.volley
  const { position, step } = target
  const distance = Math.min(range, Math.hypot(position.x - origin.x, position.y - origin.y))
  // Aim using the player's last simulated displacement, including movement slowdown and walls.
  const leadFrames = distance * leadRatio / (speed * STEP_SECONDS)
  return angleTo(origin, { x: position.x + step.x * leadFrames, y: position.y + step.y * leadFrames }, facing)
}

function advanceImpact(
  action: Attacking, target: Target, bossPosition: Vec2, frostScale: number, config: GameConfig,
  moveBoss: (delta: Vec2) => void, strike: (move: BossMove, facing: number) => boolean,
): void {
  if (action.move === 'volley') {
    if (action.elapsed % config.enemy.moves.volley.intervalFrames === 0) {
      const facing = action.elapsed === 0 ? action.facing : volleyFacing(bossPosition, target, action.facing, config)
      strike('volley', facing)
    }
    return
  }
  if (action.contacted) return
  if (action.move === 'dash') {
    const travel = direction(action.facing)
    const distance = config.enemy.moves.dash.speed * frostScale * STEP_SECONDS
    moveBoss({ x: travel.x * distance, y: travel.y * distance })
  }
  action.contacted = strike(action.move, action.facing)
}

export function stepBoss(
  enemy: { action: BossAction; position: Vec2; posture: number; rng: number; stage: 1 | 2 }, target: Target,
  frostScale: number, config: GameConfig, moveBoss: (delta: Vec2) => void, strike: (move: BossMove, facing: number) => boolean,
): void {
  const action = enemy.action
  const playerPosition = target.position
  if (config.debug.enemyPaused && action.phase !== 'parried' && action.phase !== 'vulnerable' && action.phase !== 'transition') return
  const tuning = config.enemy
  action.elapsed++
  switch (action.phase) {
    case 'idle': {
      const distance = Math.hypot(playerPosition.x - enemy.position.x, playerPosition.y - enemy.position.y)
      const facing = angleTo(enemy.position, playerPosition, Math.PI)
      const idleFrames = distance >= tuning.pressureDistance ? tuning.pressureIdleFrames : tuning.idleFrames
      if (action.elapsed >= idleFrames) {
        enemy.rng = (Math.imul(enemy.rng, 1664525) + 1013904223) >>> 0
        const mode = config.debug.enemyMode
        const move = mode === 'auto' ? chooseBossMove(distance, enemy.rng / 0x100000000, config) : mode
        enemy.action = { phase: 'windup', move, facing, elapsed: 0, contacted: false }
      } else if (distance > tuning.approachDistance) {
        const advance = Math.min(distance - tuning.approachDistance, tuning.moveSpeed * frostScale * STEP_SECONDS)
        const travel = direction(facing)
        moveBoss({ x: travel.x * advance, y: travel.y * advance })
      }
      break
    }
    case 'windup': {
      const move = tuning.moves[action.move]
      if ('trackingRatio' in move && action.elapsed <= Math.floor(move.windupFrames * move.trackingRatio)) {
        action.facing = action.move === 'volley'
          ? volleyFacing(enemy.position, target, action.facing, config)
          : angleTo(enemy.position, playerPosition, action.facing)
      }
      if (action.elapsed < bossWindupFrames(action, config)) return
      const impact = { ...action, phase: 'impact' as const, elapsed: 0 }
      enemy.action = impact
      advanceImpact(impact, target, enemy.position, frostScale, config, moveBoss, strike)
      break
    }
    case 'impact':
      if (action.elapsed >= bossActiveFrames(action.move, config)) {
        enemy.action = enemy.stage === 2 && action.move === 'volley'
          ? { phase: 'windup', move: 'cleave', combo: true, facing: angleTo(enemy.position, playerPosition, action.facing), elapsed: 0, contacted: false }
          : { ...action, phase: 'recovery', elapsed: 0 }
      } else {
        advanceImpact(action, target, enemy.position, frostScale, config, moveBoss, strike)
      }
      break
    case 'recovery': {
      const recovery = action.combo ? tuning.phaseTwo.combo.recoveryFrames : tuning.moves[action.move].recoveryFrames
      if (action.elapsed >= recovery) enemy.action = { phase: 'idle', elapsed: 0 }
      break
    }
    case 'transition':
      if (action.elapsed >= tuning.phaseTwo.transitionFrames) enemy.action = { phase: 'idle', elapsed: 0 }
      break
    case 'parried':
      if (action.elapsed >= tuning.parriedFrames) enemy.action = { phase: 'idle', elapsed: 0 }
      break
    case 'vulnerable':
      if (action.elapsed >= tuning.vulnerableFrames) {
        enemy.posture = tuning.maxPosture
        enemy.action = { phase: 'idle', elapsed: 0 }
      }
      break
  }
}
