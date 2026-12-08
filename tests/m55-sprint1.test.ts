import { expect, test } from 'vitest'
import type { WeaponId } from '../src/game/config/arsenal'
import type { BossMove } from '../src/game/config/boss'
import { createConfig, TICK_HZ } from '../src/game/config/combat'
import { createCombat, stepCombat } from '../src/game/core/combat'
import type { CombatInput } from '../src/game/core/combat'

function duel(weapon: WeaponId = 'sword', distance = 46) {
  const config = createConfig()
  const state = createCombat(config, { weapon, spell: 'fire', engravings: [] })
  const { player, enemy } = state
  player.position = { x: 200, y: 180 }
  enemy.position = { x: 200 + distance, y: 180 }
  config.debug.enemyPaused = true
  const events: string[] = []

  function tick(frames = 1, input: Partial<CombatInput> = {}) {
    for (let frame = 0; frame < frames; frame++) {
      stepCombat(state, { move: { x: 0, y: 0 }, aim: enemy.position, ...input }, config)
      events.push(...state.events.map(({ kind }) => kind))
    }
  }

  function incoming(move: BossMove, frames = 1) {
    config.debug.enemyPaused = false
    enemy.action = { phase: 'windup', move, elapsed: config.enemy.moves[move].windupFrames - frames, facing: Math.PI, contacted: false }
  }

  return { config, state, player, enemy, events, tick, incoming }
}

test.each([
  ['sword', 64, 0], ['sword', 72, 80], ['staff', 64, 0], ['staff', 72, 80],
] as const)('%s 在月弧斩刀尖 %ipx 处偏转 %i°，右键同帧弹反', (weapon, distance, offset) => {
  const { state, player, enemy, incoming, tick } = duel(weapon, distance)
  incoming('arc')
  const facing = offset * Math.PI / 180
  tick(1, { parry: true, aim: { x: player.position.x + Math.cos(facing), y: player.position.y + Math.sin(facing) } })
  expect(player.hp).toBe(100)
  expect(state.events).toContainEqual(expect.objectContaining({ kind: 'parry' }))
  expect(enemy.action.phase).toBe('parried')
  expect(enemy.posture).toBe(120)
})

test.each([['sword', 10], ['staff', 11]] as const)('%s 的完美窗覆盖前 %i 帧', (weapon, frames) => {
  for (const late of [0, 1]) {
    const { player, events, incoming, tick } = duel(weapon, 64)
    incoming('arc', frames + late)
    tick(1, { parry: true })
    tick(frames + late - 1)
    expect(player.hp).toBe(late ? 82 : 100)
    expect(events.filter((event) => event === 'parry')).toHaveLength(late ? 0 : 1)
  }
})

test.each([['dodge', { dodge: true }], ['parry', { parry: true }], ['attack', { attackPressed: true }], ['magic', { magic: true }]] as const)(
  '完美弹反后可在顿帧内缓冲 %s，并在首个可行动帧出招', (kind, input) => {
    const { config, state, player, incoming, tick } = duel()
    incoming('arc')
    tick(1, { parry: true })
    expect(state.hitstop).toBeGreaterThan(0)
    tick(1, input)
    tick(state.hitstop)
    tick()
    expect(player.action?.kind).toBe(kind)
    if (kind === 'magic') {
      expect(state.projectiles).toContainEqual(expect.objectContaining({ kind: 'spell', instant: true }))
      expect(player.mp).toBe(config.player.maxMp - config.magic.mpCost)
    }
  },
)

test.each(['shadow', 'zone'] as const)('取消弹反接普攻后，保护帧仍免疫 %s，满 12 帧后恢复承伤', (kind) => {
  const { config, state, player, incoming, tick } = duel()
  config.impact.parry.hitstopFrames = 0
  incoming('arc')
  tick(1, { parry: true })
  for (const afterParry of [11, 12]) {
    state.threats.push(kind === 'shadow'
      ? { kind, position: { x: 220, y: 180 }, facing: Math.PI, remaining: afterParry }
      : { kind, position: player.position, nextPulse: afterParry, remaining: 20 })
  }
  const aim = { x: 0, y: 180 }
  tick(1, { attackPressed: true, aim })
  expect(player.action?.kind).toBe('attack')
  tick(10, { aim })
  expect(player.hp).toBe(100)
  tick()
  expect(player.hp).toBe(kind === 'shadow' ? 88 : 94)
})

test.each(['sword', 'staff'] as const)('%s 三连完美弹反逐发回魔、刷新瞬时咏唱，完整三拍削 72 架势', (weapon) => {
  const { config, state, player, enemy, events, incoming, tick } = duel(weapon)
  incoming('volley')
  tick(6)
  for (let shot = 1; shot <= 3; shot++) {
    player.mp = 0
    tick(1, { parry: true })
    expect(player.hp).toBe(100)
    expect(player.mp).toBe(26)
    expect(player.instantFrames).toBe(config.magic.instantFrames)
    expect(state.events.map(({ kind }) => kind)).toContain('parry')
    expect(enemy.action).toMatchObject({ move: 'volley', phase: shot < 3 ? 'impact' : 'recovery' })
    if (shot < 3) tick(state.hitstop + 18)
  }
  tick(state.hitstop + 12)
  expect(events.filter((event) => event === 'parry')).toHaveLength(3)
  expect(events.filter((event) => event === 'reflection')).toHaveLength(weapon === 'staff' ? 3 : 0)
  expect(enemy.hp).toBe(weapon === 'staff' ? 528 : 600)
  expect(enemy.posture).toBe(88)
})

test('Boss 受架势伤害 225 帧后每秒回 12，普攻只扣血，重复削架势重置等待', () => {
  const { config, state, enemy, incoming, tick } = duel()
  incoming('arc')
  tick(1, { parry: true })
  config.debug.enemyPaused = true
  tick(state.hitstop + 219)
  tick(1, { attackPressed: true })
  tick(5)
  expect(enemy.hp).toBe(582)
  expect(enemy.posture).toBe(120)
  tick(state.hitstop + TICK_HZ)
  expect(enemy.posture).toBeCloseTo(132)

  incoming('arc')
  tick(1, { parry: true })
  config.debug.enemyPaused = true
  const afterParry = enemy.posture
  expect(afterParry).toBeCloseTo(92, 0)
  tick(state.hitstop + 225)
  expect(enemy.posture).toBe(afterParry)
  tick(TICK_HZ)
  expect(enemy.posture).toBeCloseTo(afterParry + 12)
  tick(6 * TICK_HZ)
  expect(enemy.posture).toBe(160)
})

test('四次近战弹反破架势，瞬发烈焰接近战追击约打一段四分之一总血量', () => {
  const { config, state, player, enemy, incoming, tick } = duel()
  for (let parry = 1; parry <= 4; parry++) {
    incoming('arc')
    tick(1, { parry: true })
    expect(enemy.action.phase).toBe(parry < 4 ? 'parried' : 'vulnerable')
    tick(state.hitstop)
    if (parry < 4) tick(config.feedback.knockbackFrames, { move: { x: 1, y: 0 } })
  }
  tick(1, { magic: true })
  for (let frame = 0; frame < TICK_HZ * 4 && enemy.action.phase === 'vulnerable'; frame++) {
    tick(1, { attackPressed: !player.action && state.hitstop === 0, move: { x: 1, y: 0 } })
  }
  expect(enemy.action.phase).toBe('idle')
  expect(enemy.posture).toBe(160)
  expect(600 - enemy.hp).toBeGreaterThanOrEqual(120)
  expect(600 - enemy.hp).toBeLessThanOrEqual(160)
})
