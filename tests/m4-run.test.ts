import { expect, test } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import { damageBoss } from '../src/game/core/combat-effects'
import { deathMarkStats } from '../src/game/core/death-marks'
import { Run } from '../src/game/core/run'

const initial = { weapon: 'sword', spell: 'fire', engravings: ['thunder'] } as const
const changed = { weapon: 'staff', spell: 'frost' } as const
const idle = { move: { x: 0, y: 0 } }

function defeat(run: Run) {
  run.combat.player.hp = 0
  run.step(idle)
}

function offers(run: Run) {
  if (run.screen.kind !== 'evolution') throw new Error('应进入灵魂蜕变')
  return run.screen.choices
}

test('连续 12 次轮回按初始生命线性扣除上限，并放大全部伤害', () => {
  const config = createConfig()
  const run = new Run(config, () => 0)
  run.start(initial)
  for (let deaths = 0; deaths <= 12; deaths++) {
    expect(run.combat.deathMarks).toBe(deaths)
    expect(run.combat.player.hp).toBe(100 - deaths * 4)
    damageBoss(run.combat, 20, config)
    expect(run.combat.enemy.hp).toBeCloseTo(config.enemy.maxHp - 20 - deaths)
    if (deaths === 12) break
    defeat(run)
    const choices = offers(run)
    expect(choices).toHaveLength(3)
    expect(new Set(choices.map(({ id }) => id)).size).toBe(3)
    run.evolve(initial, null)
  }
  expect(deathMarkStats(run.combat.deathMarks, config)).toEqual({ maxHp: 52, damageBonusPercent: 60, damageScale: 1.6 })
})

test('蜕变随机无放回，升阶、补槽和满槽替换都保留正确的阶数', () => {
  const config = createConfig()
  let sample = 0
  const run = new Run(config, () => sample)
  run.start(initial)
  defeat(run)
  expect(offers(run)).toContainEqual({ id: 'thunder', kind: 'mutation' })
  expect(run.evolve(initial, 'sunder')).toBe(false)
  expect(run.evolve(initial, 'thunder')).toBe(true)
  expect(run.combat.build.mutations).toEqual(['thunder'])
  for (const id of ['shadow', 'crimson'] as const) {
    defeat(run)
    expect(offers(run).some((offer) => offer.id === 'thunder')).toBe(false)
    expect(run.evolve(initial, id)).toBe(true)
  }
  expect(run.combat.build.engravings).toEqual(['thunder', 'shadow', 'crimson'])
  sample = 0.99
  defeat(run)
  expect(offers(run).map(({ id }) => id)).toEqual(['sunder', 'echo', 'mana'])
  expect(run.evolve(initial, 'echo')).toBe(false)
  expect(run.evolve(initial, 'echo', 'mana')).toBe(false)
  expect(run.evolve(changed, 'echo', 'thunder')).toBe(true)
  expect(run.combat.build).toEqual({ ...changed, engravings: ['echo', 'shadow', 'crimson'] })
})

test('放弃蜕变可单独换武器和魔法，并按当前上限恢复全部战备', () => {
  const run = new Run(createConfig())
  run.start(initial)
  Object.assign(run.combat.player, { stamina: 5, mp: 2, potions: 0 })
  defeat(run)
  expect(run.evolve(changed, null)).toBe(true)
  expect(run.combat.build).toEqual({ ...changed, engravings: ['thunder'] })
  expect(run.combat.player).toMatchObject({ hp: 96, stamina: 100, mp: 60, potions: 2 })
  expect(run.combat.enemy).toMatchObject({ hp: 600, stage: 1 })
})

test('第 13 死只能结算后重置，从第 0 死重新选配', () => {
  const run = new Run(createConfig(), () => 0)
  run.start(initial)
  for (let i = 0; i < 12; i++) {
    defeat(run)
    expect(run.evolve(changed, i === 0 ? 'thunder' : null)).toBe(true)
  }
  defeat(run)
  expect(run.screen.kind).toBe('collapse')
  expect(run.deaths).toBe(13)
  expect(run.combat.build.mutations).toEqual(['thunder'])
  run.retry()
  expect(run.evolve(changed, null)).toBe(false)
  expect(run.screen.kind).toBe('collapse')
  run.reset()
  expect(run.screen.kind).toBe('opening')
  expect(run.deaths).toBe(0)
  expect(run.combat.deathMarks).toBe(0)
  const fresh = { ...changed, engravings: ['crimson'] } as const
  run.start(fresh)
  expect(run.combat.build).toEqual(fresh)
  expect(run.combat.player.hp).toBe(100)
})

test('练功免重置只锁住死痕层数，继续计数并发放蜕变', () => {
  const config = createConfig()
  const run = new Run(config)
  run.start(initial)
  run.practiceMarks(12)
  config.debug.keepAtDeathCap = true
  for (const count of [13, 14]) {
    defeat(run)
    expect(run.deaths).toBe(count)
    expect(offers(run)).toHaveLength(3)
    expect(run.evolve(changed, null)).toBe(true)
    expect(run.combat.deathMarks).toBe(12)
    expect(run.combat.player.hp).toBe(52)
  }
  config.debug.keepAtDeathCap = false
  defeat(run)
  expect(run.screen.kind).toBe('collapse')
})

test('胜利结算保留本轮构筑和死亡记录，可原样重战或重开', () => {
  const run = new Run(createConfig())
  run.start(initial)
  defeat(run)
  run.evolve(changed, null)
  run.combat.enemy.hp = 0
  run.step(idle)
  expect(run.screen.kind).toBe('victory')
  expect(run.deaths).toBe(1)
  expect(run.combat.build).toEqual({ ...changed, engravings: ['thunder'] })
  run.retry()
  expect(run.screen.kind).toBe('battle')
  expect(run.combat.player.hp).toBe(96)
  run.combat.enemy.hp = 0
  run.step(idle)
  run.reset()
  expect(run.screen.kind).toBe('opening')
  expect(run.deaths).toBe(0)
})
