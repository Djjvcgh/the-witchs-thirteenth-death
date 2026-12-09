import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import { roomIds, rooms, WORLD_VIEW } from '../src/game/config/world'
import type { RoomId } from '../src/game/config/world'
import type { Vec2 } from '../src/game/core/geometry'
import { isSafePosition } from '../src/game/core/room-collision'
import { deserializeSave, newSave, serializeSave } from '../src/game/core/save-data'
import { WorldState } from '../src/game/core/world-state'

const STILL = { x: 0, y: 0 }
const NORTH = { x: 0, y: -1 }
const SOUTH = { x: 0, y: 1 }
const WEST = { x: -1, y: 0 }
const EAST = { x: 1, y: 0 }

function walkUntil(world: WorldState, move: Vec2, done: () => boolean) {
  for (let frame = 0; frame < 650 && !done(); frame++) world.step({ move })
  expect(done()).toBe(true)
}

function cross(world: WorldState, move: Vec2, destination: RoomId) {
  walkUntil(world, move, () => world.roomId === destination)
  walkUntil(world, STILL, () => world.fade === 0)
  world.clearRoomEnemies()
}

function reachCourtyard(world: WorldState) {
  cross(world, NORTH, 'R2')
  cross(world, NORTH, 'R3')
  walkUntil(world, NORTH, () => world.position.y <= 176)
}

function reachChapelLever(world: WorldState) {
  cross(world, WEST, 'R4')
  walkUntil(world, WEST, () => world.position.x <= 522)
  walkUntil(world, SOUTH, () => world.nearest?.id === 'chapel-lever')
}

describe('M6 箱庭房间', () => {
  it('从圣所走主路到礼拜堂，拉闸后完成回环并能反向通过', () => {
    const world = new WorldState(createConfig(), undefined, { ...newSave(), defeatedEnemies: ['chapel-warden'] })
    reachCourtyard(world)
    reachChapelLever(world)
    expect(world.step({ move: STILL, interact: true })).toBe(true)
    expect(world.notice?.text).toContain('已开启铁栅捷径')
    cross(world, SOUTH, 'R1')
    expect(world.position).toEqual({ x: 48, y: 174 })
    expect(world.isOpen('chapel-grate')).toBe(true)
    cross(world, WEST, 'R4')
    expect(world.position).toEqual({ x: 522, y: 312 })
  })

  it('从圣所侧走路、闪避和按 F 都无法打开反锁铁栅', () => {
    const world = new WorldState(createConfig())
    walkUntil(world, WEST, () => world.nearest?.kind === 'shortcut_gate')
    world.step({ move: WEST, dodge: true, interact: true })
    expect(world.notice?.text).toBe('此门从另一侧紧锁')
    for (let frame = 0; frame < 80; frame++) world.step({ move: WEST })
    expect(world.roomId).toBe('R1')
    expect(world.isOpen('chapel-grate')).toBe(false)
    expect(world.position.x).toBe(24)
    expect(world.fade).toBe(0)
  })

  it('从钟楼右路经过刻痕祭坛抵达首领门', () => {
    const world = new WorldState(createConfig())
    reachCourtyard(world)
    cross(world, EAST, 'R5')
    walkUntil(world, EAST, () => world.nearest?.kind === 'altar')
    world.step({ move: STILL, interact: true })
    expect(world.saveData().lastRestId).toBe('stairs-altar')
    expect(world.panel?.kind).toBe('rest')
    world.closePanel()
    world.clearRoomEnemies()
    walkUntil(world, NORTH, () => world.position.y <= 118)
    cross(world, EAST, 'R6')
    walkUntil(world, EAST, () => world.nearest?.kind === 'boss_gate')
    world.step({ move: STILL, interact: true })
    expect(world.position).toEqual(rooms.R6.boss?.entrance)
    expect(world.notice?.text).toContain('首领战开始')
    world.clearRoomEnemies()
    cross(world, WEST, 'R5')
    expect(world.position).toEqual({ x: 672, y: 118 })
  })

  it('沿矩形障碍滑动，闪避位移大于墙厚时仍不会穿墙', () => {
    const config = createConfig()
    const world = new WorldState(config)
    walkUntil(world, NORTH, () => world.position.y <= 95)
    walkUntil(world, WEST, () => world.position.x <= 180)
    config.dodge.speed = 12_000
    world.step({ move: WEST, dodge: true })
    expect(world.combat.player.action?.kind).toBe('dodge')
    expect(world.position.x).toBe(166)
    for (let frame = 0; frame < config.dodge.frames; frame++) world.step({ move: STILL })
    const previousY = world.position.y
    for (let frame = 0; frame < 8; frame++) world.step({ move: { x: -1, y: -1 } })
    expect(world.position.x).toBe(166)
    expect(world.position.y).toBeLessThan(previousY - 8)
  })

  it('切房淡出和淡入时冻结移动与动作，在对侧门洞内安全落点', () => {
    const config = createConfig()
    const world = new WorldState(config)
    walkUntil(world, NORTH, () => Boolean(world.transition))
    const entrance = { ...world.position }
    world.step({ move: WEST, dodge: true, interact: true })
    expect(world.fade).toBeGreaterThan(0)
    expect(world.position).toEqual(entrance)
    expect(world.combat.player.stamina).toBe(config.player.maxStamina)
    walkUntil(world, SOUTH, () => world.roomId === 'R2')
    const arrival = { x: 240, y: 312 }
    expect(world.position).toEqual(arrival)
    expect(isSafePosition(arrival, config.player.radius, world.room.size, world.solids)).toBe(true)
    expect(world.fade).toBe(1)
    walkUntil(world, SOUTH, () => world.fade === 0)
    expect(world.position).toEqual(arrival)
    world.step({ move: STILL })
    expect(world.roomId).toBe('R2')
    expect(world.combat.player.action).toBeNull()
  })

  it('复用施法消耗与弹道，法术碰到墙体时消失', () => {
    const config = createConfig()
    const world = new WorldState(config)
    walkUntil(world, NORTH, () => world.position.y <= 95)
    world.step({ move: STILL, aim: { x: 140, y: world.position.y }, magic: true })
    walkUntil(world, STILL, () => world.combat.projectiles.length > 0)
    expect(world.combat.player.mp).toBeLessThan(config.player.maxMp)
    for (let frame = 0; frame < 90 && world.combat.projectiles.length; frame++) {
      expect(world.combat.projectiles[0].position.x).toBeGreaterThan(158)
      world.step({ move: STILL })
    }
    expect(world.combat.projectiles).toHaveLength(0)
  })

  it('镜头在单屏锁定，在大房间平滑跟随并钳制，彼岸可独立勘察', () => {
    const world = new WorldState(createConfig(), undefined, { ...newSave(), defeatedEnemies: ['witch-of-twelve-scars'] })
    expect(world.camera).toEqual({ x: 0, y: 0 })
    world.teleport('R6')
    walkUntil(world, EAST, () => world.position.x >= 440)
    expect(world.camera.x).toBeGreaterThan(0)
    expect(world.camera.x).toBeLessThan(world.position.x - WORLD_VIEW.x / 2)
    for (let frame = 0; frame < 430; frame++) world.step({ move: EAST })
    expect(world.camera.x).toBeCloseTo(480)
    expect(world.camera.y).toBeGreaterThan(0)
    expect(world.camera.y).toBeLessThanOrEqual(270)

    world.teleport('R0')
    expect(world.camera).toEqual({ x: 0, y: 0 })
    expect(world.room.doors).toHaveLength(0)
    walkUntil(world, EAST, () => world.nearest?.kind === 'ferry_stele')
    world.step({ move: STILL, interact: true })
    expect(world.notice?.text).toContain('渡口石碑')
    expect(world.roomId).toBe('R0')
    expect(world.saveData().ferryCount).toBe(0)
  })

  it('所有可传送房间与门洞落点安全，门洞连接可往返', () => {
    const config = createConfig()
    const world = new WorldState(config)
    for (const id of roomIds) {
      world.teleport(id)
      expect(world.roomId).toBe(id)
      expect(isSafePosition(world.position, config.player.radius, world.room.size, world.solids)).toBe(true)
      for (const door of world.room.doors) {
        const reverse = rooms[door.destination].doors.find((entry) => entry.id === door.id)
        expect(reverse?.destination).toBe(id)
        expect(reverse?.shortcut).toBe(door.shortcut)
        expect(isSafePosition(door.arrival, config.player.radius, world.room.size, world.solids)).toBe(true)
      }
    }
  })

  it('调试重置铁栅时将仍在门洞内的玩家送回安全区', () => {
    const world = new WorldState(createConfig())
    world.setShortcut('chapel-grate', true)
    walkUntil(world, WEST, () => Boolean(world.transition))
    world.setShortcut('chapel-grate', false)
    world.step({ move: STILL })
    expect(world.fade).toBe(0)
    expect(world.roomId).toBe('R1')
    expect(world.position).toEqual({ x: 48, y: 174 })
  })
})

describe('M6 存档骨架', () => {
  it('序列化并复原房间、坐标、开放铁栅及预留进度', () => {
    const world = new WorldState(createConfig(), undefined, {
      ...newSave(), deathMarks: 5, ferryCount: 2, collectedItems: ['item-1'], readMemories: ['memory-1'],
      unlockedWeapons: ['sword', 'staff'], unlockedSpells: ['fire', 'frost'], unlockedEngravings: ['mana'],
      engravingSlots: 2, purificationCharges: 1, defeatedEnemies: ['elite-1', 'chapel-warden'],
    })
    reachCourtyard(world)
    reachChapelLever(world)
    world.step({ move: STILL, interact: true })
    const snapshot = world.saveData()
    const restored = deserializeSave(serializeSave(snapshot))
    expect(restored).toEqual(snapshot)
    const resumed = new WorldState(createConfig(), undefined, restored ?? newSave())
    expect(resumed.roomId).toBe('R4')
    expect(resumed.position).toEqual(snapshot.position)
    cross(resumed, SOUTH, 'R1')
  })

  it.each([
    'bad JSON', 'null', '{}', null,
    JSON.stringify({ ...newSave(), version: 999 }),
    JSON.stringify({ ...newSave(), room: 'R99' }),
    JSON.stringify({ ...newSave(), lastRestId: 'missing' }),
    JSON.stringify({ ...newSave(), deathMarks: 13 }),
    JSON.stringify({ ...newSave(), position: { x: -1, y: 16 } }),
    JSON.stringify({ ...newSave(), openShortcuts: ['unknown'] }),
  ])('损坏或不兼容的存档可安全回退新档 (%s)', (raw) => {
    const decoded = deserializeSave(raw)
    expect(decoded).toBeNull()
    const world = new WorldState(createConfig(), undefined, decoded ?? newSave())
    expect(world.roomId).toBe('R1')
    expect(world.isOpen('chapel-grate')).toBe(false)
  })

  it('同版本存档的坐标落在封闭墙内时恢复到房间安全点', () => {
    const save = deserializeSave(serializeSave({ ...newSave(), position: { x: 2, y: 174 } }))
    expect(save).not.toBeNull()
    const world = new WorldState(createConfig(), undefined, save ?? newSave())
    expect(world.position).toEqual(rooms.R1.spawn)
  })
})
