import { bossMoveIds } from '../config/boss'
import type { BossMove } from '../config/boss'
import type { GameConfig } from '../config/combat'
import { STEP_SECONDS } from './fixed-step'
import { angleTo, direction } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'

type Attacking = { move: BossMove; facing: number; elapsed: number; contacted: boolean }

export type BossAction =
  | { phase: 'idle' | 'parried' | 'vulnerable'; elapsed: number }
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

function advanceImpact(
  action: Attacking, playerPosition: Vec2, bossPosition: Vec2, frostScale: number, config: GameConfig,
  moveBoss: (delta: Vec2) => void, strike: (move: BossMove, facing: number) => boolean,
): void {
  if (action.move === 'volley') {
    if (action.elapsed % config.enemy.moves.volley.intervalFrames === 0) {
      const facing = action.elapsed === 0 ? action.facing : angleTo(bossPosition, playerPosition, action.facing)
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
  enemy: { action: BossAction; position: Vec2; posture: number; rng: number }, playerPosition: Vec2,
  frostScale: number, config: GameConfig, moveBoss: (delta: Vec2) => void, strike: (move: BossMove, facing: number) => boolean,
): void {
  const action = enemy.action
  if (config.debug.enemyPaused && action.phase !== 'parried' && action.phase !== 'vulnerable') return
  const tuning = config.enemy
  action.elapsed++
  switch (action.phase) {
    case 'idle': {
      const distance = Math.hypot(playerPosition.x - enemy.position.x, playerPosition.y - enemy.position.y)
      const facing = angleTo(enemy.position, playerPosition, Math.PI)
      if (action.elapsed >= tuning.idleFrames) {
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
      if (action.elapsed < tuning.moves[action.move].windupFrames) return
      const impact = { ...action, phase: 'impact' as const, elapsed: 0 }
      enemy.action = impact
      advanceImpact(impact, playerPosition, enemy.position, frostScale, config, moveBoss, strike)
      break
    }
    case 'impact':
      if (action.elapsed >= bossActiveFrames(action.move, config)) {
        enemy.action = { ...action, phase: 'recovery', elapsed: 0 }
      } else {
        advanceImpact(action, playerPosition, enemy.position, frostScale, config, moveBoss, strike)
      }
      break
    case 'recovery':
      if (action.elapsed >= tuning.moves[action.move].recoveryFrames) enemy.action = { phase: 'idle', elapsed: 0 }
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
