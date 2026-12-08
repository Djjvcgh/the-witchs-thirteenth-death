import type { GameConfig } from '../config/combat'
import type { SpellId, WeaponId } from '../config/arsenal'
import type { Vec2 } from './geometry'

type Phase = 'windup' | 'active' | 'recovery'
type Action = { phase: Phase; frame: number; facing: number; resolved: boolean }

export type PlayerAction = Action & (
  | { kind: 'attack'; weapon: WeaponId; release: 'attack' | 'charge' | null }
  | { kind: 'magic'; instant: boolean; cost: number; spell: SpellId; aim: Vec2 | undefined; extraRecoveryFrames: number }
  | { kind: 'charge'; weapon: WeaponId }
  | { kind: 'potion' }
  | { kind: 'parry'; weapon: WeaponId }
  | { kind: 'dodge' }
)

export function actionTiming(action: Exclude<PlayerAction, { kind: 'dodge' }>, config: GameConfig) {
  return 'weapon' in action ? config.weapons[action.weapon][action.kind] : config[action.kind]
}

export function phaseFrames(action: PlayerAction, config: GameConfig): number {
  if (action.kind === 'dodge') return config.dodge.frames
  const timing = actionTiming(action, config)
  switch (action.phase) {
    case 'windup': return timing.windupFrames
    case 'active': return timing.activeFrames
    case 'recovery': return timing.recoveryFrames + (action.kind === 'magic' ? action.extraRecoveryFrames : 0)
  }
}

export function canCancelAttack(action: PlayerAction | null, config: GameConfig): boolean {
  if (action?.kind !== 'attack' || action.phase !== 'recovery') return false
  const timing = config.weapons[action.weapon].attack
  return action.frame >= Math.ceil(timing.recoveryFrames * timing.cancelFrom)
}

export function chargeReady(action: PlayerAction | null, config: GameConfig): boolean {
  return action?.kind === 'attack' && action.phase === 'windup' && action.release === null
    && action.frame >= config.weapons[action.weapon].charge.holdFrames
}

function within(frame: number, start: number, frames: number): boolean {
  return frame >= start && frame < start + frames
}

export function dodgeInvulnerable(action: PlayerAction | null, config: GameConfig): boolean {
  return action?.kind === 'dodge' && within(action.frame, config.dodge.invulnerableStart, config.dodge.invulnerableFrames)
}

export function perfectDodge(action: PlayerAction | null, config: GameConfig): boolean {
  return action?.kind === 'dodge' && dodgeInvulnerable(action, config)
    && within(action.frame, config.dodge.perfectStart, config.dodge.perfectFrames)
}

export function perfectParry(action: PlayerAction | null, config: GameConfig): boolean {
  if (action?.kind !== 'parry' || action.phase !== 'active') return false
  const timing = config.weapons[action.weapon].parry
  return within(action.frame, timing.perfectStart, timing.perfectFrames)
}
