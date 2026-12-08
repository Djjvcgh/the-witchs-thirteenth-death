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

  const ready = !player.action || (player.action.kind === 'parry' && player.action.resolved)
  if (ready || canCancelAttack(player.action, config)) {
    if (canParry && danger <= 5) return { ...input, parry: true }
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

function runTrial(build: Build, seed: number, marks = 0) {
  const config = createConfig()
  const state = createCombat(config, build, seed, marks)
  const events = new Set<string>()
  let frames = 0
  for (; frames < TICK_HZ * 90 && state.enemy.hp > 0 && state.player.hp > 0; frames++) {
    const input = state.hitstop > 0 ? { move: { x: 0, y: 0 } } : trialInput(state, config)
    stepCombat(state, input, config)
    for (const event of state.events) events.add(event.kind)
  }
  expect(state.enemy.hp, `${build.weapon} / ${marks} 死痕，已战斗 ${(frames / TICK_HZ).toFixed(1)} 秒，玩家剩余 ${state.player.hp} 血`).toBe(0)
  expect(state.enemy.stage).toBe(2)
  expect(state.player.hp).toBeGreaterThan(0)
  expect(events).toContain('attack')
  expect(events).toContain('parry')
  return { events, frames }
}

const swordBuild = { weapon: 'sword', spell: 'fire', engravings: ['crimson'] } satisfies Build
const staffBuild = { weapon: 'staff', spell: 'lightning', engravings: ['thunder'] } satisfies Build

test.each([11, 1234, 2026])('600 血 / 160 架势下选招种子 %i 的双武器均可拆招通关，魔剑构筑更快', (seed) => {
  const sword = runTrial(swordBuild, seed)
  const staff = runTrial(staffBuild, seed)
  expect(sword.events).toContain('fireBurst')
  expect(staff.events).toContain('lightningStrike')
  expect(sword.frames).toBeLessThan(staff.frames)
})

test.each([swordBuild, staffBuild])('12 层死痕的 $weapon 构筑仍可拆招通关', (build) => {
  runTrial(build, 11, 12)
})

test.each([11, 1234, 2026])('选招种子 %i 下，魔剑贴脸连打换血无法秒掉 Boss', (seed) => {
  const config = createConfig()
  const state = createCombat(config, swordBuild, seed)
  const { player, enemy } = state
  for (let frame = 0; frame < TICK_HZ * 20 && player.hp > 0 && enemy.hp > 0; frame++) {
    const move = { x: enemy.position.x - player.position.x, y: enemy.position.y - player.position.y }
    const attack = state.hitstop === 0 && !player.action
    stepCombat(state, { move, aim: enemy.position, attackPressed: attack, attackReleased: attack }, config)
  }
  expect(player.hp, `首领剩余 ${enemy.hp} 生命`).toBe(0)
  expect(enemy.hp).toBeGreaterThan(0)
  expect(enemy.hp).toBeLessThan(600)
})

test('法杖持续后撤并连发普攻时会受到远距压制', () => {
  const config = createConfig()
  const state = createCombat(config, { weapon: 'staff', spell: 'fire', engravings: ['mana'] })
  let pressure = false
  for (let frame = 0; frame < TICK_HZ * 25 && state.player.hp > 0 && state.enemy.hp > 0; frame++) {
    const distance = Math.hypot(state.player.position.x - state.enemy.position.x, state.player.position.y - state.enemy.position.y)
    const shoot = state.hitstop === 0 && !state.player.action
      && distance >= config.enemy.pressureDistance && distance < config.weapons.staff.attack.range
    stepCombat(state, { move: { x: -1, y: 0 }, aim: state.enemy.position, attackPressed: shoot, attackReleased: shoot }, config)
    const attack = state.enemy.action
    if (attack.phase === 'windup' && distance >= config.enemy.pressureDistance && (attack.move === 'volley' || attack.move === 'dash')) pressure = true
  }
  expect(pressure).toBe(true)
  expect(state.player.hp).toBe(0)
  expect(state.enemy.hp).toBeGreaterThan(0)
})

test.each([1, -1])('法杖沿首领切线绕圈并在空档普攻（方向 %i）仍会被击败', (turn) => {
  const config = createConfig()
  const state = createCombat(config, { weapon: 'staff', spell: 'fire', engravings: ['mana'] })
  let pressureHits = 0
  for (let frame = 0; frame < TICK_HZ * 90 && state.player.hp > 0 && state.enemy.hp > 0; frame++) {
    const { player, enemy } = state
    const dx = enemy.position.x - player.position.x
    const dy = enemy.position.y - player.position.y
    const distance = Math.hypot(dx, dy)
    const inward = Math.max(-1, Math.min(1, (distance - 115) / 36))
    const move = { x: inward * dx - turn * dy, y: inward * dy + turn * dx }
    const phase = enemy.action.phase
    const shoot = !player.action && state.hitstop === 0 && distance <= config.weapons.staff.attack.range
      && (phase === 'idle' || phase === 'recovery')
    stepCombat(state, { move, aim: enemy.position, attackPressed: shoot, attackReleased: shoot }, config)
    if (state.events.some((event) => event.kind === 'received') && /受到(瞬步突刺|星屑连射)/.test(state.notice?.text ?? '')) pressureHits++
  }
  expect(state.player.hp, `首领剩余 ${state.enemy.hp} 生命`).toBe(0)
  expect(pressureHits).toBeGreaterThan(0)
  expect(state.enemy.hp).toBeGreaterThan(0)
  expect(state.enemy.hp).toBeLessThan(config.enemy.maxHp)
})
