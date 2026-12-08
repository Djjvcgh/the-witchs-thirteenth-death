import type { GameConfig } from '../config/combat'

type Phase = 'windup' | 'active' | 'recovery'
type Action = { phase: Phase; frame: number; facing: number; resolved: boolean }

export type PlayerAction = Action & (
  | { kind: 'attack'; release: 'attack' | 'charge' | null }
  | { kind: 'magic'; instant: boolean; cost: number }
  | { kind: 'charge' }
  | { kind: 'potion' }
  | { kind: 'parry' }
  | { kind: 'dodge' }
)

export function phaseFrames(action: PlayerAction, config: GameConfig): number {
  if (action.kind === 'dodge') return config.dodge.frames
  const timing = config[action.kind]
  switch (action.phase) {
    case 'windup': return timing.windupFrames
    case 'active': return timing.activeFrames
    case 'recovery': return timing.recoveryFrames
  }
}

export function canCancelAttack(action: PlayerAction | null, config: GameConfig): boolean {
  return action?.kind === 'attack' && action.phase === 'recovery'
    && action.frame >= Math.ceil(config.attack.recoveryFrames * config.attack.cancelFrom)
}

export function chargeReady(action: PlayerAction | null, config: GameConfig): boolean {
  return action?.kind === 'attack' && action.phase === 'windup' && action.release === null
    && action.frame >= config.charge.holdFrames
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
  return action?.kind === 'parry' && action.phase === 'active'
    && within(action.frame, config.parry.perfectStart, config.parry.perfectFrames)
}
