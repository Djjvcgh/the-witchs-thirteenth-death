import type { SpellId, WeaponId } from '../config/arsenal'
import { STEP_SECONDS } from './fixed-step'
import { direction, segmentCircleContact } from './geometry'
import type { Circle, Vec2 } from './geometry'

interface Flight {
  position: Vec2
  facing: number
  radius: number
  speed: number
  remaining: number
  damage: number
  contacted: boolean
  hitEnemies?: Set<string>
}

export type Payload =
  | { kind: 'weapon'; weapon: WeaponId; action: 'attack' }
  | { kind: 'weapon'; weapon: WeaponId; action: 'charge'; staminaCost: number }
  | { kind: 'spell'; spell: SpellId; instant: boolean; backlashDamage: number }
  | { kind: 'boss' }
  | { kind: 'room-bolt'; sourceId: string; name: string }
  | { kind: 'reflected'; postureDamage: number }

export type Projectile = Flight & Payload

export function projectile(origin: Vec2, facing: number, tuning: { range: number; speed: number; radius: number; damage: number }, payload: Payload): Projectile {
  const { range, speed, radius, damage } = tuning
  return { ...payload, position: origin, facing, radius, speed, damage, remaining: range, contacted: false }
}

export function advanceProjectile(shot: Projectile, target?: Circle) {
  const travel = direction(shot.facing)
  const distance = Math.min(shot.remaining, shot.speed * STEP_SECONDS)
  const end = { x: shot.position.x + travel.x * distance, y: shot.position.y + travel.y * distance }
  const contact = target && !shot.contacted
    ? segmentCircleContact(shot.position, end, { ...target, radius: target.radius + shot.radius })
    : undefined
  const remaining = Math.max(0, shot.remaining - distance)
  return { end, contact, remaining }
}
