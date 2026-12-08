import { describe, expect, test } from 'vitest'
import { createConfig } from '../src/game/config/m1'
import { arenaSize, createCombat, stepCombat } from '../src/game/core/combat'
import type { CombatInput } from '../src/game/core/combat'

function practice() {
  const config = createConfig()
  config.stamina.regenPerSecond = 0
  config.debug.enemyPaused = true
  const state = createCombat(config)
  function tick(input: Partial<CombatInput> = {}, frames = 1) {
    for (let frame = 0; frame < frames; frame++) stepCombat(state, { move: { x: 0, y: 0 }, ...input }, config)
  }
  return { config, state, tick }
}

describe('M1 精简精力与攻击', () => {
  test('普攻命中扣敌人生命，背向时落空，两次都不耗精', () => {
    const { state, tick } = practice()
    tick({ attackReleased: true, aim: state.enemy.position })
    expect(state.enemy.hp).toBe(168)
    expect(state.player.stamina).toBe(100)
    tick({ attackReleased: true, aim: { x: 0, y: state.player.position.y } })
    expect(state.enemy.hp).toBe(168)
    expect(state.player.stamina).toBe(100)
  })

  test('长按期间不耗精，达到蓄力阈值松手后扣精并削架势', () => {
    const { state, tick } = practice()
    tick({ attackHeld: true }, 32)
    expect(state.enemy.hp).toBe(180)
    expect(state.player.stamina).toBe(100)
    tick({ attackReleased: true, aim: state.enemy.position })
    expect(state.player.stamina).toBe(70)
    expect(state.enemy.hp).toBe(152)
    expect(state.enemy.posture).toBe(78)
  })

  test('按住但未达到阈值时，松手仍是零耗精普攻', () => {
    const { state, tick } = practice()
    tick({ attackHeld: true }, 31)
    tick({ attackReleased: true, aim: state.enemy.position })
    expect(state.player.stamina).toBe(100)
    expect(state.enemy.hp).toBe(168)
  })

  test('闪避只在起步扣精，随后一段持续位移', () => {
    const { state, tick } = practice()
    const start = state.player.position.x
    tick({ dodge: true, move: { x: -1, y: 0 } })
    expect(state.player.stamina).toBe(78)
    tick({}, 11)
    expect(state.player.position.x).toBeCloseTo(start - 53)
    expect(state.player.stamina).toBe(78)
  })

  test('朝向敌人弹反冷蓝命中，回精、削架势并免除本次伤害', () => {
    const { state, config, tick } = practice()
    tick({ parry: true }, config.parry.frames)
    expect(state.player.stamina).toBe(82)
    tick({ parry: true }, config.parry.frames)
    config.debug.enemyPaused = false
    tick({}, config.enemy.idleFrames + config.blue.windupFrames - 1)
    tick({ parry: true, aim: state.enemy.position })
    expect(state.player.hp).toBe(100)
    expect(state.player.stamina).toBe(96)
    expect(state.enemy.posture).toBe(66)
    tick({}, config.parry.frames)
    expect(state.player.stamina).toBe(96)
  })

  test('冷蓝命中时背向敌人弹反，照常受伤且承担失败耗精', () => {
    const { state, config, tick } = practice()
    config.debug.enemyPaused = false
    tick({}, config.enemy.idleFrames + config.blue.windupFrames - 1)
    tick({ parry: true, aim: { x: 0, y: state.player.position.y } })
    tick({}, config.parry.frames)
    expect(state.player.hp).toBe(78)
    expect(state.player.stamina).toBe(82)
    expect(state.enemy.posture).toBe(100)
  })

  test('绯红无法弹反，失败只扣一次精且仍然受伤', () => {
    const { state, config, tick } = practice()
    config.debug.enemyPaused = false
    config.debug.enemyMode = 'red'
    tick({}, config.enemy.idleFrames + config.red.windupFrames - 1)
    tick({ parry: true, aim: state.enemy.position })
    tick({}, config.parry.frames)
    expect(state.player.hp).toBe(60)
    expect(state.player.stamina).toBe(82)
    expect(state.enemy.posture).toBe(100)
  })

  test('闪避移出绯红范围即可躲开，留在中心方向仍受伤', () => {
    for (const { x, hp } of [{ x: -1, hp: 100 }, { x: 1, hp: 60 }]) {
      const { state, config, tick } = practice()
      config.debug.enemyPaused = false
      config.debug.enemyMode = 'red'
      tick({}, config.enemy.idleFrames + config.red.windupFrames - 12)
      tick({ dodge: true, move: { x, y: 0 } })
      tick({}, 11)
      expect(state.player.hp).toBe(hp)
    }
  })
})

describe('M1 竞技场与训练控制', () => {
  test('八向移动归一化，角色圆形足迹留在竞技场内', () => {
    const { state, config, tick } = practice()
    const start = state.player.position
    tick({ move: { x: -1, y: -1 } }, 60)
    expect(Math.hypot(state.player.position.x - start.x, state.player.position.y - start.y)).toBeCloseTo(108)
    tick({ move: { x: -1, y: -1 } }, 300)
    expect(state.player.position).toEqual({ x: 8, y: 8 })
    config.arena.viewportWidth = 640
    expect(arenaSize(config)).toEqual({ x: 896, y: 504 })
    tick({ move: { x: 1, y: 1 } }, 800)
    expect(state.player.position).toEqual({ x: 888, y: 496 })
  })

  test('默认冷蓝绯红交替，暂停冻结进度，无敌拦截伤害', () => {
    const { state, config, tick } = practice()
    config.debug.enemyPaused = false
    tick({}, config.enemy.idleFrames)
    expect(state.enemy.action).toMatchObject({ phase: 'windup', move: 'blue' })
    config.debug.enemyPaused = true
    tick({}, config.blue.windupFrames + 10)
    expect(state.enemy.action).toMatchObject({ phase: 'windup', move: 'blue', elapsed: 0 })
    config.debug.enemyPaused = false
    config.debug.invincible = true
    tick({}, config.blue.windupFrames + config.enemy.previewFrames + config.enemy.idleFrames)
    expect(state.enemy.action).toMatchObject({ phase: 'windup', move: 'red' })
    expect(state.player.hp).toBe(100)
  })
})
