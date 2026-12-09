import type { GameConfig } from '../config/combat'
import type { SpellId, WeaponId } from '../config/arsenal'
import type { Vec2 } from './geometry'

type Phase = 'windup' | 'active' | 'recovery'
type Action = { phase: Phase; frame: number; facing: number; resolved: boolean }

export type PlayerAction = Action & (
  | { kind: 'attack'; weapon: WeaponId; release: 'attack' | 'charge' | null; holdFrames: number; recoveryCut: number; canCancel: boolean }
  | { kind: 'magic'; instant: boolean; mpCost: number; hpCost: number; refundRatio: number; recoveryScale: number; spell: SpellId; aim: Vec2 | undefined }
  | { kind: 'charge'; weapon: WeaponId; staminaCost: number }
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
    case 'recovery':
      if (action.kind === 'magic') return Math.max(1, Math.ceil(timing.recoveryFrames * action.recoveryScale))
      if (action.kind === 'attack') return Math.max(1, timing.recoveryFrames - action.recoveryCut)
      return timing.recoveryFrames
  }
}

export function canCancelAttack(action: PlayerAction | null, config: GameConfig): boolean {
  if (action?.kind !== 'attack' || action.phase !== 'recovery' || !action.canCancel) return false
  const timing = config.weapons[action.weapon].attack
  return action.frame >= Math.ceil(phaseFrames(action, config) * timing.cancelFrom)
}

export function chargeReady(action: PlayerAction | null, _config: GameConfig): boolean {
  return action?.kind === 'attack' && action.phase === 'windup' && action.release === null
    && action.frame >= action.holdFrames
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
