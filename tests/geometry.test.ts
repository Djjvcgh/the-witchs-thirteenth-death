import { describe, expect, test } from 'vitest'
import { circlesOverlap, sectorOverlapsCircle } from '../src/game/core/geometry'

const sector = { center: { x: 0, y: 0 }, radius: 10, facing: 0, angleDegrees: 90 }

describe('正交 2D 碰撞', () => {
  test('圆形边界相切算命中，顺着同一方向再远一点算落空', () => {
    const source = { center: { x: 0, y: 0 }, radius: 6 }
    expect(circlesOverlap(source, { center: { x: 6, y: 8 }, radius: 4 })).toBe(true)
    expect(circlesOverlap(source, { center: { x: 6, y: 8.01 }, radius: 4 })).toBe(false)
  })

  test('扇形覆盖圆心、弧线相切和侧边相交', () => {
    expect(sectorOverlapsCircle(sector, { center: { x: 5, y: 1 }, radius: 1 })).toBe(true)
    expect(sectorOverlapsCircle(sector, { center: { x: 11, y: 0 }, radius: 1 })).toBe(true)
    expect(sectorOverlapsCircle(sector, { center: { x: 6, y: 7 }, radius: 1 })).toBe(true)
  })

  test('扇形排除背面、过远和擦过弧线端点的圆', () => {
    expect(sectorOverlapsCircle(sector, { center: { x: -5, y: 0 }, radius: 1 })).toBe(false)
    expect(sectorOverlapsCircle(sector, { center: { x: 11.01, y: 0 }, radius: 1 })).toBe(false)
    const angle = 49 * Math.PI / 180
    expect(sectorOverlapsCircle(sector, {
      center: { x: 10.7 * Math.cos(angle), y: 10.7 * Math.sin(angle) }, radius: 0.8,
    })).toBe(false)
  })

  test('扇形朝左时跨过正负 π 仍可命中', () => {
    expect(sectorOverlapsCircle({ ...sector, facing: Math.PI - 0.1 }, {
      center: { x: -8, y: -0.5 }, radius: 0.25,
    })).toBe(true)
  })
})
