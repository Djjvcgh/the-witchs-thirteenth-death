import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import { rooms } from '../src/game/config/world'
import type { RoomId } from '../src/game/config/world'
import { createCombat, stepCombat } from '../src/game/core/combat'
import { combatStats } from '../src/game/core/death-marks'
import type { Vec2 } from '../src/game/core/geometry'
import { deserializeSave, newSave, serializeSave } from '../src/game/core/save-data'
import type { SaveData } from '../src/game/core/save-data'
import { WorldState } from '../src/game/core/world-state'
import type { WorldInput } from '../src/game/core/world-state'

const STILL = { x: 0, y: 0 }

function tick(world: WorldState, input: Partial<WorldInput> = {}) {
  world.step({ move: STILL, ...input })
}

function wait(world: WorldState, condition: () => boolean, limit = 720) {
  for (let i = 0; i < limit && !condition(); i++) tick(world)
  expect(condition()).toBe(true)
}

function setup(save: Partial<SaveData> = {}) {
  const config = createConfig()
  return { config, world: new WorldState(config, undefined, { ...newSave(), ...save }) }
}

function at(world: WorldState, room: RoomId, id: string) {
  if (world.roomId !== room) world.teleport(room)
  world.combat.player.position = { ...rooms[room].points.find((point) => point.id === id)!.position }
  expect(world.nearest?.id).toBe(id)
}

function use(world: WorldState, room: RoomId, id: string) {
  at(world, room, id)
  tick(world, { interact: true })
}

function swing(world: WorldState, aim: Vec2) {
  tick(world, { attackPressed: true, attackReleased: true, aim })
  wait(world, () => !world.combat.player.queued && !world.combat.player.action)
}

function killPlayer(world: WorldState) {
  world.combat.player.hp = 0
  tick(world)
  expect(world.respawning).toBe(true)
}

describe('M7 Sprint 2 探索解锁与存档', () => {
  it('新游戏仅有魔剑、烈焰、一个空槽和两口血瓶', () => {
    const { world } = setup()
    expect(world.progression).toMatchObject({
      unlockedWeapons: ['sword'], unlockedSpells: ['fire'], unlockedEngravings: [], engravingSlots: 1, purificationCharges: 0,
    })
    expect(world.combat.build).toEqual({ weapon: 'sword', spell: 'fire', engravings: [] })
    expect(world.combat.player.potions).toBe(2)
    use(world, 'R1', 'sanctuary')
    expect(world.equip({ weapon: 'staff', spell: 'fire', engravings: [] })).toBe(false)
  })

  it('沿途拾取逐件解锁并消失，离房、重读存档与休息都不会复制拾取', () => {
    const { config, world } = setup()
    config.debug.invincible = config.debug.enemyPaused = true
    const pickups: [RoomId, string][] = [
      ['R2', 'gallery-relic'], ['R3', 'courtyard-frost'], ['R3', 'courtyard-mana'],
      ['R4', 'chapel-relic'], ['R4', 'chapel-lightning'], ['R4', 'chapel-crimson'], ['R5', 'stairs-sunder'],
    ]
    for (const [room, id] of pickups) {
      use(world, room, id)
      expect(world.saveData().collectedItems).toContain(id)
      tick(world, { interact: true })
      expect(world.saveData().collectedItems.filter((item) => item === id)).toHaveLength(1)
    }
    const resumed = new WorldState(config, undefined, deserializeSave(serializeSave(world.saveData()))!)
    expect(resumed.progression.unlockedWeapons).toEqual(['sword', 'staff'])
    expect(resumed.progression.unlockedSpells).toEqual(['fire', 'frost', 'lightning'])
    expect(resumed.progression.unlockedEngravings).toEqual(['shadow', 'mana', 'crimson', 'sunder'])
    use(resumed, 'R5', 'stairs-altar')
    expect(resumed.progression.engravingSlots).toBe(1)
    expect(resumed.progression.purificationCharges).toBe(0)
    expect(resumed.equip({ weapon: 'staff', spell: 'frost', engravings: ['shadow', 'mana'] })).toBe(false)
    expect(resumed.equip({ weapon: 'staff', spell: 'frost', engravings: ['shadow'] })).toBe(true)
    resumed.closePanel()
    resumed.teleport('R2')
    const relic = rooms.R2.points.find(({ id }) => id === 'gallery-relic')!
    resumed.combat.player.position = relic.position
    expect(resumed.nearest?.id).not.toBe(relic.id)
  })

  it('精英和首领战结算一次性发放槽位、刻印和余烬，首领残响可回看', () => {
    const { config, world } = setup({ room: 'R4', position: { x: 551, y: 181 } })
    config.debug.enemyPaused = true
    config.weapons.sword.attack.damage = 650
    swing(world, world.enemies[0].position)
    expect(world.progression).toMatchObject({ engravingSlots: 2, unlockedEngravings: ['thunder'], purificationCharges: 1 })
    expect(world.progression.collectedItems).toEqual(['warden-reward'])
    world.refreshRoomEnemies()
    expect(world.enemies).toHaveLength(0)

    world.teleport('R6')
    expect(world.isPointVisible(rooms.R6.points.find(({ id }) => id === 'witch-memory')!)).toBe(false)
    use(world, 'R6', 'boss-gate')
    wait(world, () => world.fade === 0)
    const enemy = world.combat.enemy
    world.combat.player.position = { x: enemy.position.x - 38, y: enemy.position.y }
    swing(world, enemy.position)
    expect(enemy.stage).toBe(2)
    wait(world, () => enemy.action.phase !== 'transition')
    world.combat.player.position = { x: enemy.position.x - 38, y: enemy.position.y }
    swing(world, enemy.position)
    expect(world.progression).toMatchObject({ engravingSlots: 3, unlockedEngravings: ['thunder', 'echo'], purificationCharges: 2 })
    expect(world.progression.collectedItems).toEqual(['warden-reward', 'witch-reward'])
    use(world, 'R6', 'witch-memory')
    expect(world.panel?.kind).toBe('memory')
    expect(world.progression.readMemories).toContain('witch-memory')
    const resumed = new WorldState(config, undefined, deserializeSave(serializeSave(world.saveData()))!)
    tick(resumed)
    expect(resumed.bossActive).toBe(false)
    expect(resumed.progression.purificationCharges).toBe(2)
  })

  it('v1 自动补装配字段和历史战利品，重复读取及 v2 续档都不会重复发余烬', () => {
    const { equipped, ...old } = newSave()
    const raw = JSON.stringify({
      ...old, version: 1, room: 'R5', lastRestId: 'stairs-altar', position: { x: 330, y: 210 },
      openShortcuts: ['chapel-grate'], unlockedWeapons: ['staff', 'sword'], readMemories: ['gallery-memory'],
      deathMarks: 3, ferryCount: 2, defeatedEnemies: ['chapel-warden', 'witch-of-twelve-scars'],
      purificationCharges: 1, collectedItems: ['warden-reward'],
    })
    const migrated = deserializeSave(raw)
    expect(migrated).toMatchObject({
      version: 2, room: 'R5', lastRestId: 'stairs-altar', position: { x: 330, y: 210 }, openShortcuts: ['chapel-grate'],
      readMemories: ['gallery-memory'], deathMarks: 3, ferryCount: 2, engravingSlots: 3, purificationCharges: 2,
      equipped: { ...equipped, weapon: 'staff' }, collectedItems: ['warden-reward', 'witch-reward'],
    })
    expect(deserializeSave(raw)).toEqual(migrated)
    expect(deserializeSave(serializeSave(migrated!))).toEqual(migrated)
  })
})

describe('M7 Sprint 2 裂隙、折印和净化', () => {
  it('探索 12 死痕时生命封底 64%，普攻伤害固定，旧梦仍按原增伤和侵蚀结算', () => {
    for (const marks of [0, 12]) {
      const { config, world } = setup({ room: 'R2', position: { x: 240, y: 270 }, deathMarks: marks })
      config.debug.enemyPaused = true
      expect(world.combat.player.hp).toBe(marks === 12 ? 64 : 100)
      const enemy = world.enemies[0]
      const hp = enemy.hp
      swing(world, enemy.position)
      expect(hp - enemy.hp).toBe(config.weapons.sword.attack.damage)
      world.teleport('R6')
      use(world, 'R6', 'boss-gate')
      wait(world, () => world.fade === 0)
      const boss = world.combat.enemy
      world.combat.player.position = { x: boss.position.x - 38, y: boss.position.y }
      swing(world, boss.position)
      expect(config.enemy.maxHp - boss.hp).toBe(config.weapons.sword.attack.damage)
    }
    const config = createConfig()
    config.debug.enemyPaused = true
    const legacy = createCombat(config, undefined, undefined, 12)
    expect(combatStats(legacy, config)).toMatchObject({ maxHp: 52, damageBonusPercent: 60 })
    legacy.player.position = { x: legacy.enemy.position.x - 38, y: legacy.enemy.position.y }
    stepCombat(legacy, { move: STILL, aim: legacy.enemy.position, attackPressed: true, attackReleased: true }, config)
    for (let i = 0; i < 45; i++) stepCombat(legacy, { move: STILL, aim: legacy.enemy.position }, config)
    expect(config.enemy.maxHp - legacy.enemy.hp).toBeCloseTo(config.weapons.sword.attack.damage * 1.6)
  })

  it('零死可主动折印，增加和卸下异化会实时改变血上限并保持真实死痕', () => {
    const { config, world } = setup({ engravingSlots: 3, unlockedEngravings: ['shadow', 'mana', 'sunder'] })
    use(world, 'R5', 'stairs-altar')
    const base = { weapon: 'sword', spell: 'fire', engravings: ['shadow', 'mana', 'sunder'] } as const
    expect(world.equip({ ...base, mutations: ['shadow', 'mana', 'sunder'] })).toBe(true)
    expect(world.soul).toMatchObject({ foldedCracks: 6, maxHp: 82 })
    expect(world.combat.player.hp).toBe(82)
    expect(world.progression.deathMarks).toBe(0)
    expect(world.equip({ ...base, mutations: ['shadow'] })).toBe(true)
    expect(world.soul).toMatchObject({ foldedCracks: 2, maxHp: 94 })
    const resumed = new WorldState(config, undefined, deserializeSave(serializeSave(world.saveData()))!)
    expect(resumed.combat.build.mutations).toEqual(['shadow'])
    expect(resumed.combat.player.hp).toBe(94)
    use(resumed, 'R5', 'stairs-altar')
    expect(resumed.equip(base)).toBe(true)
    expect(resumed.soul).toMatchObject({ foldedCracks: 0, maxHp: 100 })
  })

  it('既有死痕优先承载异化，血祭封瓶和卸下复原沿用原规则', () => {
    const { world } = setup({ deathMarks: 5, engravingSlots: 2, unlockedEngravings: ['crimson', 'mana'] })
    use(world, 'R5', 'stairs-altar')
    const build = { weapon: 'sword', spell: 'fire', engravings: ['crimson', 'mana'] } as const
    expect(world.equip({ ...build, mutations: ['crimson', 'mana'] })).toBe(true)
    expect(world.soul).toMatchObject({ effectiveCracks: 5, occupied: 4, foldedCracks: 0, maxHp: 85 })
    expect(world.combat.player.potions).toBe(0)
    expect(world.equip(build)).toBe(true)
    expect(world.combat.player.potions).toBe(2)
    expect(world.progression.deathMarks).toBe(5)
    expect(world.combat.player.hp).toBe(85)
  })

  it('刻痕祭坛不能净化，圣所仅有余烬且存在侵蚀时可净化并保留基础刻印', () => {
    const { world } = setup({
      deathMarks: 4, purificationCharges: 1, unlockedEngravings: ['echo'],
      equipped: { weapon: 'sword', spell: 'fire', engravings: ['echo'], mutations: ['echo'] },
    })
    use(world, 'R5', 'stairs-altar')
    expect(world.purify()).toBe(false)
    expect(world.progression.purificationCharges).toBe(1)
    use(world, 'R1', 'sanctuary')
    expect(world.purify()).toBe(true)
    expect(world.progression).toMatchObject({ purificationCharges: 0, deathMarks: 0 })
    expect(world.combat.player.hp).toBe(100)
    expect(world.combat.build).toEqual({ weapon: 'sword', spell: 'fire', engravings: ['echo'] })
    expect(world.purify()).toBe(false)
    world.closePanel()
    use(world, 'R1', 'sanctuary')
    expect(world.progression.purificationCharges).toBe(0)
    world.debugSetMarks(1)
    expect(world.purify()).toBe(false)
  })
})

describe('M7 Sprint 2 彼岸与阅读', () => {
  it('第十二死仍回 R5，第十三死可在淡出时加载到 R0，漫步回归时保留全部进度', () => {
    const { config, world } = setup({
      room: 'R2', position: rooms.R2.spawn, deathMarks: 11, lastRestId: 'stairs-altar',
      openShortcuts: ['chapel-grate'], collectedItems: ['gallery-relic', 'warden-reward'],
      defeatedEnemies: ['chapel-warden'], readMemories: ['gallery-memory'], purificationCharges: 1,
      unlockedWeapons: ['sword', 'staff'], unlockedSpells: ['fire', 'frost'], unlockedEngravings: ['shadow', 'sunder'], engravingSlots: 2,
      equipped: { weapon: 'staff', spell: 'frost', engravings: ['shadow'], mutations: ['shadow'] },
    })
    killPlayer(world)
    expect(world.saveData()).toMatchObject({ room: 'R5', deathMarks: 12, ferryCount: 0 })
    wait(world, () => world.roomId === 'R5')
    expect(world.combat.player.hp).toBe(64)
    expect(world.combat.build.mutations).toEqual(['shadow'])
    killPlayer(world)
    expect(world.saveData()).toMatchObject({ room: 'R0', deathMarks: 12, ferryCount: 0 })
    const crossing = new WorldState(config, undefined, deserializeSave(serializeSave(world.saveData()))!)
    wait(world, () => world.roomId === 'R0')
    expect(crossing.roomId).toBe(world.roomId)
    expect(crossing.enemies).toHaveLength(0)
    const before = crossing.position.x
    for (let i = 0; i < 15; i++) tick(crossing, { move: { x: 1, y: 0 }, attackPressed: true, magic: true })
    expect(crossing.position.x).toBeGreaterThan(before)
    expect(crossing.combat.player.action).toBeNull()

    for (const id of ['ferry-memory', 'ferry-ferryman', 'ferry-bloom']) {
      use(crossing, 'R0', id)
      expect(crossing.panel).toMatchObject({ kind: 'memory', memory: { id } })
      tick(crossing, { interact: true })
      expect(crossing.panel).toBeNull()
    }
    use(crossing, 'R0', 'ferry-stele')
    expect(crossing.panel?.kind).toBe('ferry')
    expect(crossing.progression.ferryCount).toBe(0)
    const resumed = new WorldState(config, undefined, deserializeSave(serializeSave(crossing.saveData()))!)
    expect(resumed.roomId).toBe('R0')
    expect(resumed.nearest?.kind).toBe('ferry_stele')
    tick(resumed, { interact: true })
    expect(resumed.returnFromFerry()).toBe(true)
    expect(resumed.returnFromFerry()).toBe(false)
    expect(resumed.combat.player.hp).toBe(100)
    expect(resumed.progression).toMatchObject({
      room: 'R1', deathMarks: 0, lastRestId: 'sanctuary', ferryCount: 1,
      openShortcuts: ['chapel-grate'], collectedItems: ['gallery-relic', 'warden-reward'],
      defeatedEnemies: ['chapel-warden'], readMemories: ['gallery-memory', 'ferry-memory', 'ferry-ferryman', 'ferry-bloom'],
      purificationCharges: 1, engravingSlots: 2, unlockedWeapons: ['sword', 'staff'], unlockedSpells: ['fire', 'frost'],
      unlockedEngravings: ['shadow', 'sunder'],
      equipped: { weapon: 'staff', spell: 'frost', engravings: ['shadow'], mutations: [] },
    })
    resumed.debugTriggerFerry()
    wait(resumed, () => resumed.roomId === 'R0' && resumed.fade === 0)
    use(resumed, 'R0', 'ferry-memory')
    expect(resumed.panel).toMatchObject({ kind: 'memory', memory: { id: 'ferry-memory:2' } })
    expect(resumed.progression.readMemories).toContain('ferry-memory:2')
  })

  it('阅读及记忆录冻结敌人、玩家与弹道，关闭后恢复且记录可由存档恢复', () => {
    const { config, world } = setup({ room: 'R2', position: { x: 267, y: 240 } })
    config.debug.invincible = true
    for (let i = 0; i < 22; i++) tick(world)
    use(world, 'R2', 'gallery-memory')
    expect(world.panel?.kind).toBe('memory')
    const snapshot = () => JSON.stringify({
      position: world.position, enemies: world.enemies.map(({ position, attack }) => ({ position, attack })), shots: world.combat.projectiles,
    })
    const before = snapshot()
    for (let i = 0; i < 160; i++) tick(world, { move: { x: 1, y: 0 }, magic: true })
    expect(snapshot()).toBe(before)
    expect(world.progression.readMemories).toEqual(['gallery-memory'])
    tick(world, { interact: true })
    world.toggleJournal()
    expect(world.panel?.kind).toBe('journal')
    tick(world)
    expect(snapshot()).toBe(before)
    world.toggleJournal()
    for (let i = 0; i < 70; i++) tick(world)
    expect(snapshot()).not.toBe(before)
    expect(deserializeSave(serializeSave(world.saveData()))?.readMemories).toEqual(['gallery-memory'])
  })

  it('R5 祭坛在休息和重生后都落在东侧敌人的仇恨圈外', () => {
    const { world } = setup()
    use(world, 'R5', 'stairs-altar')
    const checkpoint = { ...world.position }
    expect(world.panel?.kind).toBe('rest')
    expect(checkpoint).toEqual({ x: 330, y: 210 })
    world.closePanel()
    for (let i = 0; i < 360; i++) tick(world)
    expect(world.enemies.every(({ attack }) => attack === null)).toBe(true)
    expect(world.combat.player.hp).toBe(100)
    world.teleport('R2')
    killPlayer(world)
    wait(world, () => world.roomId === 'R5')
    expect(world.position).toEqual(checkpoint)
    for (let i = 0; i < 360; i++) tick(world)
    expect(world.enemies.every(({ attack }) => attack === null)).toBe(true)
    expect(world.combat.player.hp).toBe(97)
  })
})
