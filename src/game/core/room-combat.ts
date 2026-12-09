import type { GameConfig } from '../config/combat'
import type { createEnemyConfig, EnemyAttack, EnemyTuning, WORLD_COMBAT } from '../config/enemies'
import type { EnemySpawn, RoomRect } from '../config/world'
import { beginRoomPlayerFrame, defendAttack, finishPlayerFrame, resolvePlayerAction } from './combat'
import type { CombatInput, CombatState, CombatTarget } from './combat'
import { contractWeaponHeal, damageEnemy, damagePosture, effect, notice, payLife, spellHit, tickDelayedEffects, weaponHit } from './combat-effects'
import { STEP_SECONDS } from './fixed-step'
import { angleTo, circlesOverlap, direction, distanceSquared, sectorOverlapsCircle } from './geometry'
import type { Circle, Sector, Vec2 } from './geometry'
import { dodgeInvulnerable } from './player-action'
import { advanceProjectile, projectile } from './projectile'
import type { Projectile } from './projectile'
import { projectileBlocked, slideInRoom } from './room-collision'

type Attack = { move: EnemyAttack; facing: number; phase: 'windup' | 'follow-up' | 'lunge' | 'recovery'; elapsed: number; hits: number }

export type RoomEnemy = CombatTarget & {
  id: string
  kind: EnemySpawn['kind']
  permanent: boolean
  tuning: EnemyTuning
  attack: Attack | null
  facing: number
  nextAttack: number
  idleFrames: number
  retreatFrames: number
  retreatCooldown: number
  shockFrames: number
}

type CombatRules = typeof WORLD_COMBAT
type RoomSpace = { bounds: Vec2; walls: readonly RoomRect[] }

export class RoomCombat {
  enemies: RoomEnemy[] = []
  private meleeGap = 0

  constructor(readonly tuning: ReturnType<typeof createEnemyConfig>, readonly rules: CombatRules) {}

  populate(spawns: readonly EnemySpawn[], defeated: readonly string[]): void {
    this.meleeGap = 0
    this.enemies = spawns.filter((spawn) => !defeated.includes(spawn.id)).slice(0, this.rules.maxEnemies).map((spawn) => {
      const tuning = this.tuning[spawn.kind]
      return {
        id: spawn.id, kind: spawn.kind, permanent: Boolean(spawn.permanent), tuning,
        hp: tuning.maxHp, posture: tuning.maxPosture, position: { ...spawn.position },
        impulse: null, mark: null, action: { phase: 'idle', elapsed: 0 }, postureRegenDelay: 0,
        attack: null, facing: 0, nextAttack: 0, idleFrames: tuning.idleFrames,
        retreatFrames: 0, retreatCooldown: 0, shockFrames: 0,
      }
    })
  }

  step(state: CombatState, input: CombatInput, config: GameConfig, space: RoomSpace): Vec2 | undefined {
    const motion = beginRoomPlayerFrame(state, input, config)
    if (!motion) return undefined
    const player = state.player
    const active = this.enemies.filter((enemy) => enemy.hp > 0)
    const blocked = (start: Vec2, end: Vec2, radius: number) => projectileBlocked(start, end, radius, space.bounds, space.walls)
    const isPaused = config.debug.enemyPaused
    if (this.meleeGap > 0) this.meleeGap--
    player.position = moveBody(player, motion, config.player.radius, space, active.map(enemyCircle))
    tickDelayedEffects(state, config, active, blocked)
    resolvePlayerAction(state, config, (area, damage) => {
      let contacted = false
      for (const enemy of active) {
        if (enemy.hp <= 0 || !sectorOverlapsCircle(area, enemyCircle(enemy)) || blocked(player.position, enemy.position, 0)) continue
        weaponHit(state, config, 'sword', damage, { kind: 'attack' }, enemy)
        contacted = true
      }
      return contacted
    })
    this.tickProjectiles(state, config, blocked)

    for (const enemy of active) {
      if (enemy.hp <= 0) {
        this.interrupt(enemy)
        continue
      }
      if (player.hp <= 0) break
      if (enemy.mark && --enemy.mark.remaining <= 0) enemy.mark = null
      const bodies = active.filter((other) => other !== enemy && other.hp > 0).map(enemyCircle)
      bodies.push({ center: player.position, radius: config.player.radius })
      this.stepEnemy(enemy, state, config, blocked, (motion) => {
        enemy.position = moveBody(enemy, motion, enemy.tuning.radius, space, bodies)
      }, isPaused)
    }
    finishPlayerFrame(player)
    return motion
  }

  private stepEnemy(
    enemy: RoomEnemy, state: CombatState, config: GameConfig,
    blocked: (start: Vec2, end: Vec2, radius: number) => boolean, move: (motion: Vec2) => void, paused: boolean,
  ): void {
    const { player } = state
    const tuning = enemy.tuning
    const stop = () => move({ x: 0, y: 0 })
    if (enemy.action.phase === 'parried' || enemy.action.phase === 'vulnerable') {
      this.interrupt(enemy)
      const vulnerable = enemy.action.phase === 'vulnerable'
      const duration = vulnerable ? tuning.vulnerableFrames : tuning.parriedFrames
      if (++enemy.action.elapsed >= duration) {
        if (vulnerable) enemy.posture = tuning.maxPosture
        enemy.action = { phase: 'idle', elapsed: 0 }
        enemy.idleFrames = tuning.idleFrames
      }
      stop()
      return
    }
    if (enemy.postureRegenDelay > 0) enemy.postureRegenDelay--
    else enemy.posture = Math.min(tuning.maxPosture, enemy.posture + tuning.postureRegenPerSecond * STEP_SECONDS)
    if (enemy.retreatCooldown > 0) enemy.retreatCooldown--
    if (enemy.shockFrames > 0) {
      enemy.shockFrames--
      stop()
      return
    }
    if (paused) {
      stop()
      return
    }

    const attack = enemy.attack
    if (attack) {
      if (attack.phase === 'recovery') {
        if (++attack.elapsed >= attack.move.recoveryFrames) {
          enemy.attack = null
          enemy.idleFrames = tuning.idleFrames
        }
        stop()
        return
      }
      if (attack.phase === 'lunge') move(travel(attack.facing, attack.move.lungeSpeed * STEP_SECONDS))
      const limit = attack.phase === 'windup' ? attack.move.windupFrames
        : attack.phase === 'lunge' ? attack.move.lungeFrames : attack.move.intervalFrames
      if (++attack.elapsed < limit) {
        if (attack.phase !== 'lunge') stop()
        return
      }
      if (attack.phase === 'windup' && attack.move.lungeFrames > 0) {
        attack.phase = 'lunge'
        attack.elapsed = 0
        return
      }
      this.strike(state, config, enemy, attack, blocked)
      if (enemy.attack !== attack) return
      attack.hits++
      attack.elapsed = 0
      attack.phase = attack.hits < attack.move.strikes ? 'follow-up' : 'recovery'
      if (attack.move.shape !== 'bolt' && attack.phase === 'recovery') this.meleeGap = this.rules.meleeGapFrames
      return
    }

    const distance = Math.sqrt(distanceSquared(player.position, enemy.position))
    enemy.facing = angleTo(enemy.position, player.position, enemy.facing)
    if (enemy.retreatFrames > 0 || (distance < tuning.retreatRange && enemy.retreatCooldown === 0)) {
      if (enemy.retreatFrames === 0) {
        enemy.retreatFrames = tuning.retreatFrames
        enemy.retreatCooldown = tuning.retreatCooldownFrames
      }
      enemy.retreatFrames = Math.max(0, enemy.retreatFrames - 1)
      move(travel(enemy.facing + Math.PI, tuning.retreatSpeed * STEP_SECONDS))
      return
    }
    if (enemy.idleFrames > 0) enemy.idleFrames--
    if (distance > tuning.aggroRange || blocked(enemy.position, player.position, 0)) {
      stop()
      return
    }
    if (distance > tuning.attackRange) {
      const slow = enemy.mark?.spell === 'frost' ? config.spells.frost.slowScale : 1
      move(travel(enemy.facing, tuning.moveSpeed * slow * STEP_SECONDS))
      return
    }
    stop()
    const next = tuning.attacks[enemy.nextAttack % tuning.attacks.length]
    if (enemy.idleFrames > 0 || (next.shape !== 'bolt' && this.meleeIsReserved())) return
    enemy.nextAttack++
    enemy.attack = { move: next, facing: enemy.facing, phase: 'windup', elapsed: 0, hits: 0 }
  }

  private meleeIsReserved(): boolean {
    return this.meleeGap > 0 || this.enemies.some(({ hp, attack }) =>
      hp > 0 && attack && attack.move.shape !== 'bolt' && attack.phase !== 'recovery')
  }

  private strike(
    state: CombatState, config: GameConfig, enemy: RoomEnemy, attack: Attack,
    blocked: (start: Vec2, end: Vec2, radius: number) => boolean,
  ): void {
    const move = attack.move
    if (move.shape === 'bolt') {
      state.projectiles.push(projectile(enemy.position, attack.facing, {
        radius: move.projectileRadius, speed: move.projectileSpeed, range: move.projectileRange, damage: move.damage,
      }, { kind: 'room-bolt', sourceId: enemy.id, name: move.name }))
      return
    }
    const player = { center: state.player.position, radius: config.player.radius }
    const area = roomAttackArea(enemy, attack)
    const hit = 'facing' in area ? sectorOverlapsCircle(area, player) : circlesOverlap(area, player)
    if (hit && !blocked(enemy.position, player.center, 0)
      && defendAttack(state, config, { ...move, source: enemy.position }, enemy)) {
      this.interrupt(enemy)
      this.parryShock(state, enemy, blocked)
    }
  }

  private interrupt(enemy: RoomEnemy): void {
    if (enemy.attack && enemy.attack.move.shape !== 'bolt' && enemy.attack.phase !== 'recovery') {
      this.meleeGap = Math.max(this.meleeGap, this.rules.meleeGapFrames)
    }
    enemy.attack = null
  }

  private parryShock(state: CombatState, source: RoomEnemy, blocked: (start: Vec2, end: Vec2, radius: number) => boolean): void {
    const { position } = state.player
    const { shockRadius, shockFrames, shockDistance } = this.rules
    if (shockFrames <= 0) return
    state.events.push({ kind: 'parryShock', target: 'player', position, radius: shockRadius })
    for (const other of this.enemies) {
      if (other === source || other.hp <= 0 || other.action.phase === 'vulnerable'
        || distanceSquared(other.position, position) > shockRadius ** 2 || blocked(position, other.position, 0)) continue
      this.interrupt(other)
      other.retreatFrames = 0
      other.shockFrames = shockFrames
      other.idleFrames = Math.max(other.idleFrames, shockFrames)
      other.impulse = { remaining: shockFrames, velocity: travel(angleTo(position, other.position, other.facing), shockDistance / shockFrames) }
    }
  }

  private tickProjectiles(
    state: CombatState, config: GameConfig, blocked: (start: Vec2, end: Vec2, radius: number) => boolean,
  ): void {
    const flying = state.projectiles
    state.projectiles = []
    for (const shot of flying) {
      if (state.player.hp <= 0) break
      const source = shot.kind === 'room-bolt' ? this.enemies.find(({ id }) => id === shot.sourceId) : undefined
      const { end, remaining } = advanceProjectile(shot)
      if (shot.kind === 'room-bolt' && source) {
        const hit = advanceProjectile(shot, { center: state.player.position, radius: config.player.radius }).contact
        if (hit && !blocked(shot.position, hit, shot.radius)) {
          const parried = defendAttack(state, config, { signal: 'blue', name: shot.name, damage: shot.damage, source: hit, shot }, source)
          if (parried) this.parryShock(state, source, blocked)
          continue
        }
      } else if (shot.kind !== 'room-bolt' && shot.kind !== 'boss') {
        if (this.hitEnemies(state, config, shot, blocked)) continue
      }
      if (remaining === 0 || blocked(shot.position, end, shot.radius)) {
        const player = state.player
        const protectedPlayer = config.debug.invincible || player.parryProtectionFrames > 0 || dodgeInvulnerable(player.action, config)
        if (shot.kind === 'spell' && shot.backlashDamage > 0 && !protectedPlayer) {
          payLife(state, shot.backlashDamage, config.mutations.mana.minimumHp)
          notice(state, config, '魔力过载 · 落空反噬')
        }
        continue
      }
      shot.position = end
      shot.remaining = remaining
      state.projectiles.push(shot)
    }
  }

  private hitEnemies(
    state: CombatState, config: GameConfig, shot: Exclude<Projectile, { kind: 'room-bolt' | 'boss' }>,
    blocked: (start: Vec2, end: Vec2, radius: number) => boolean,
  ): boolean {
    const contacts = this.enemies.flatMap((enemy) => {
      if (enemy.hp <= 0 || shot.hitEnemies?.has(enemy.id)) return []
      const { contact } = advanceProjectile(shot, enemyCircle(enemy))
      return contact && !blocked(shot.position, contact, shot.radius)
        ? [{ enemy, distance: distanceSquared(shot.position, contact) }] : []
    }).sort((a, b) => a.distance - b.distance)
    const piercing = shot.kind === 'weapon' && shot.weapon === 'staff' && shot.action === 'charge'
    for (const { enemy } of contacts) {
      if (shot.kind === 'weapon') weaponHit(state, config, shot.weapon, shot.damage,
        shot.action === 'charge' ? { kind: 'charge', staminaCost: shot.staminaCost } : { kind: 'attack' }, enemy)
      else if (shot.kind === 'spell') spellHit(state, config, shot.spell, shot.damage, shot.instant, enemy)
      else {
        damageEnemy(state, shot.damage, config, enemy)
        contractWeaponHeal(state, config)
        effect(state, 'reflection', enemy.position)
        damagePosture(state, shot.postureDamage, config, enemy)
        notice(state, config, '屏障反弹 · 蓝光魔弹命中')
      }
      if (!piercing) return true
      shot.hitEnemies ??= new Set()
      shot.hitEnemies.add(enemy.id)
    }
    return false
  }
}

function enemyCircle(enemy: RoomEnemy): Circle {
  return { center: enemy.position, radius: enemy.tuning.radius }
}

function travel(angle: number, distance: number): Vec2 {
  const ray = direction(angle)
  return { x: ray.x * distance, y: ray.y * distance }
}

function moveBody(
  body: Pick<CombatTarget, 'position' | 'impulse'>, motion: Vec2, radius: number, space: RoomSpace, bodies: readonly Circle[],
): Vec2 {
  const impulse = body.impulse
  if (impulse && --impulse.remaining <= 0) body.impulse = null
  const delta = impulse ? { x: motion.x + impulse.velocity.x, y: motion.y + impulse.velocity.y } : motion
  return slideInRoom(body.position, delta, radius, space.bounds, space.walls, bodies)
}

export function roomAttackArea(enemy: RoomEnemy, attack: Attack): Circle | Sector {
  const { move, facing } = attack
  const center = enemy.position
  if (move.shape === 'slam') return { center, radius: move.range }
  return { center, radius: move.range, facing, angleDegrees: move.angleDegrees }
}
