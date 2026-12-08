import { describe, expect, test } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import { createCombat, stepCombat } from '../src/game/core/combat'
import { createFixedStep } from '../src/game/core/fixed-step'

describe('60Hz 固定时间步', () => {
  test.each([30, 60, 144])('%i Hz 渲染下，一秒仍只模拟 60 帧', (refreshRate) => {
    const config = createConfig()
    const state = createCombat(config)
    const start = state.player.position.x
    let ticks = 0
    const clock = createFixedStep(() => {
      stepCombat(state, { move: { x: -1, y: 0 } }, config)
      ticks++
    })

    for (let frame = 0; frame < refreshRate; frame++) clock.advance(1 / refreshRate)

    expect(ticks).toBe(60)
    expect(state.player.position.x).toBeCloseTo(start - 108)
  })

  test('长卡顿限制补帧，重置时清除不足一帧的累计时间', () => {
    let ticks = 0
    const clock = createFixedStep(() => ticks++)
    clock.advance(3)
    expect(ticks).toBe(8)
    clock.advance(1 / 120)
    clock.reset()
    clock.advance(1 / 120)
    expect(ticks).toBe(8)
    clock.advance(1 / 120)
    expect(ticks).toBe(9)
  })
})
