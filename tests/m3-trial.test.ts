import { expect, test } from 'vitest'
import { bossMoves } from '../src/game/config/boss'
import { createConfig, TICK_HZ } from '../src/game/config/combat'
import { spellCost } from '../src/game/core/build'
import type { Build } from '../src/game/core/build'
import { createCombat, stepCombat } from '../src/game/core/combat'
import type { CombatInput, CombatState } from '../src/game/core/combat'
import { direction } from '../src/game/core/geometry'
import { canCancelAttack } from '../src/game/core/player-action'

function trialInput(state: CombatState, config: ReturnType<typeof createConfig>): CombatInput {
  const { enemy, player, build } = state
  const x = enemy.position.x - player.position.x
  const y = enemy.position.y - player.position.y
  const distance = Math.hypot(x, y)
  const staff = build.weapon === 'staff'
  const motion = { x: distance ? x / distance : 0, y: distance ? y / distance : 0 }
  const input: CombatInput = { aim: enemy.position, move: { x: 0, y: 0 } }
  const action = enemy.action
  let danger = Infinity
  let canParry = false
  if (action.phase === 'windup' && action.move !== 'volley') {
    const tuning = config.enemy.moves[action.move]
    const reach = tuning.radius + config.player.radius
    if (distance <= reach || action.move === 'dash') {
      const travel = action.move === 'dash' ? Math.max(0, Math.ceil((distance - reach) * TICK_HZ / config.enemy.moves.dash.speed) - 1) : 0
      danger = tuning.windupFrames - action.elapsed + travel
      canParry = bossMoves[action.move].signal === 'blue'
    }
  } else if (action.phase === 'impact' && action.move === 'dash' && !action.contacted) {
    const reach = config.enemy.moves.dash.radius + config.player.radius
    danger = Math.max(1, Math.ceil((distance - reach) * TICK_HZ / config.enemy.moves.dash.speed))
    canParry = true
  }

  for (const shot of state.projectiles) {
    if (shot.kind !== 'boss') continue
    const travel = direction(shot.facing)
    const dx = player.position.x - shot.position.x
    const dy = player.position.y - shot.position.y
    const longitudinal = dx * travel.x + dy * travel.y
    const lateral = dx * travel.y - dy * travel.x
    const radius = config.player.radius + shot.radius
    if (longitudinal < 0 || Math.abs(lateral) > radius) continue
    const frames = Math.max(1, Math.ceil((longitudinal - Math.sqrt(radius ** 2 - lateral ** 2)) * TICK_HZ / shot.speed))
    if (frames < danger) {
      danger = frames
      canParry = true
      if (frames <= 8) input.aim = shot.position
    }
  }

  const ready = !player.action
  if (ready || canCancelAttack(player.action, config)) {
    if (canParry && danger <= 5 && (staff || danger >= 3)) return { ...input, parry: true }
    if (danger >= 3 && danger <= 5 && player.stamina >= config.dodge.staminaCost) {
      return { ...input, move: { x: -motion.y, y: motion.x }, dodge: true }
    }
  }

  const safe = danger > 42 && (action.phase === 'idle' || action.phase === 'recovery' || action.phase === 'parried' || action.phase === 'vulnerable')
  if (ready && safe && player.hp <= 58 && player.potions > 0 && action.phase === 'parried') return { ...input, potion: true }
  if (ready && safe && distance <= 128 && !enemy.mark && player.mp >= spellCost(build.weapon, config)) return { ...input, magic: true }
  if (ready && safe && distance <= (staff ? 135 : 52)) return { ...input, attackPressed: true, attackReleased: true }
  if (danger > 8) {
    if (distance > (staff ? 102 : 38)) input.move = motion
    else if (staff && distance < 70) input.move = { x: -motion.x, y: -motion.y }
  }
  return input
}

test.each<Build>([
  { weapon: 'sword', spell: 'fire', engravings: ['crimson'] },
  { weapon: 'staff', spell: 'lightning', engravings: ['thunder'] },
])('$weapon 使用默认数值和自动选招独立击败第一阶段', (build) => {
  const config = createConfig()
  const state = createCombat(config, build)
  const events = new Set<string>()
  for (let frame = 0; frame < TICK_HZ * 90 && state.enemy.hp > 0 && state.player.hp > 0; frame++) {
    stepCombat(state, trialInput(state, config), config)
    for (const event of state.events) events.add(event.kind)
  }
  expect(state.enemy.hp).toBe(0)
  expect(state.player.hp).toBeGreaterThan(0)
  expect(events).toContain('attack')
  expect(events).toContain(build.weapon === 'sword' ? 'fireBurst' : 'lightningStrike')
})

test('法杖持续后撤并连发普攻时会受到远距压制', () => {
  const config = createConfig()
  const state = createCombat(config, { weapon: 'staff', spell: 'fire', engravings: ['mana'] })
  let pressure = false
  for (let frame = 0; frame < TICK_HZ * 25 && state.player.hp > 0 && state.enemy.hp > 0; frame++) {
    const distance = Math.hypot(state.player.position.x - state.enemy.position.x, state.player.position.y - state.enemy.position.y)
    const shoot = state.hitstop === 0 && !state.player.action && distance < config.weapons.staff.attack.range
    stepCombat(state, { move: { x: -1, y: 0 }, aim: state.enemy.position, attackPressed: shoot, attackReleased: shoot }, config)
    const attack = state.enemy.action
    if (attack.phase === 'windup' && distance >= config.enemy.pressureDistance && (attack.move === 'volley' || attack.move === 'dash')) pressure = true
  }
  expect(pressure).toBe(true)
  expect(state.player.hp).toBe(0)
  expect(state.enemy.hp).toBeGreaterThan(0)
})
