import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import { rooms } from '../src/game/config/world'
import type { RoomId } from '../src/game/config/world'
import { setBuild } from '../src/game/core/combat'
import { distanceSquared } from '../src/game/core/geometry'
import type { Vec2 } from '../src/game/core/geometry'
import { advanceProjectile } from '../src/game/core/projectile'
import { isSafePosition } from '../src/game/core/room-collision'
import { deserializeSave, newSave, serializeSave } from '../src/game/core/save-data'
import { WorldState } from '../src/game/core/world-state'
import type { WorldInput } from '../src/game/core/world-state'

const STILL = { x: 0, y: 0 }
const WEST = { x: -1, y: 0 }
const SOUTH = { x: 0, y: 1 }

function setup(room: RoomId, position = rooms[room].spawn) {
  const config = createConfig()
  const world = new WorldState(config, undefined, { ...newSave(), room, position })
  return { config, world }
}

function step(world: WorldState, input: Partial<WorldInput> = {}) {
  world.step({ move: STILL, ...input })
}

function frames(world: WorldState, count: number, input?: Partial<WorldInput>) {
  for (let i = 0; i < count; i++) step(world, input)
}

function until(world: WorldState, check: () => boolean, input?: Partial<WorldInput>, limit = 720) {
  for (let i = 0; i < limit && !check(); i++) step(world, input)
  expect(check(), `房间 ${world.roomId} · ${JSON.stringify(world.position)}`).toBe(true)
}

function sparringRoom() {
  const { config, world } = setup('R2', { x: 240, y: 270 })
  const [knight, mage] = world.enemies
  mage.position = { x: 620, y: 320 }
  return { config, world, knight, mage }
}

function swing(world: WorldState, aim: Vec2) {
  step(world, { aim, attackPressed: true, attackReleased: true })
  until(world, () => !world.combat.player.action && !world.combat.player.queued)
}

describe('M7 房内攻防', () => {
  it('侍卫蓝横斩可弹反回魔，红重砸无视弹反', () => {
    const { config, world, knight } = sparringRoom()
    const { player } = world.combat
    player.mp = 0
    until(world, () => knight.attack?.phase === 'windup' && knight.attack.elapsed === knight.attack.move.windupFrames - 1)
    expect(knight.attack?.move.signal).toBe('blue')
    step(world, { aim: knight.position, parry: true })
    expect(world.combat.events.some(({ kind }) => kind === 'parry')).toBe(true)
    expect(player.hp).toBe(config.player.maxHp)
    expect(player.mp).toBeGreaterThanOrEqual(config.magic.mpCost)
    expect(player.instantFrames).toBeGreaterThan(0)
    expect(player.parryProtectionFrames).toBe(config.weapons.sword.parry.protectionFrames - 1)
    expect(knight.posture).toBe(knight.tuning.maxPosture - config.weapons.sword.parry.postureDamage)
    step(world, { aim: knight.position, magic: true })
    until(world, () => player.action?.kind === 'magic')
    expect(player.action).toMatchObject({ kind: 'magic', instant: true })
    until(world, () => knight.attack?.move.signal === 'red' && knight.attack.elapsed === knight.attack.move.windupFrames - 1)
    step(world, { aim: knight.position, parry: true })
    expect(player.hp).toBeLessThan(config.player.maxHp)
    expect(world.combat.events.some(({ kind }) => kind === 'parry')).toBe(false)
  })

  it('精准闪避红砸保命并触发瞬时咏唱', () => {
    const { config, world, knight } = sparringRoom()
    until(world, () => knight.attack?.move.signal === 'red' && knight.attack.elapsed === knight.attack.move.windupFrames - 3)
    const hp = world.combat.player.hp
    step(world, { move: WEST, dodge: true, aim: knight.position })
    frames(world, 2)
    expect(world.combat.events.some(({ kind }) => kind === 'dodge')).toBe(true)
    expect(world.combat.player.hp).toBe(hp)
    expect(world.combat.player.instantFrames).toBe(config.magic.instantFrames)
  })

  it('学徒魔弹可用法杖屏障反弹命中，玩家靠近时学徒撤步', () => {
    const { config, world, knight, mage } = sparringRoom()
    knight.position = { x: 640, y: 220 }
    mage.position = { x: 294, y: 270 }
    setBuild(world.combat, { weapon: 'staff', spell: 'fire', engravings: [] })
    const hp = mage.hp
    until(world, () => world.combat.projectiles.some((shot) => shot.kind === 'room-bolt'
      && advanceProjectile(shot, { center: world.position, radius: config.player.radius }).contact !== undefined))
    step(world, { aim: mage.position, parry: true })
    expect(world.combat.projectiles.some(({ kind }) => kind === 'reflected')).toBe(true)
    until(world, () => mage.hp < hp)
    expect(mage.hp).toBe(hp - config.weapons.staff.parry.reflectionDamage)
    expect(world.combat.player.hp).toBe(config.player.maxHp)

    const next = setup('R2', { x: 270, y: 205 }).world
    const distantMage = next.enemies[1]
    const before = distanceSquared(next.position, distantMage.position)
    frames(next, 12)
    expect(distanceSquared(next.position, distantMage.position)).toBeGreaterThan(before + 200)
    expect(distantMage.attack).toBeNull()
  })

  it('完美弹反侍卫会打断近身学徒前摇并把它短暂震离', () => {
    const { world, knight, mage } = sparringRoom()
    mage.position = { x: 282, y: 266 }
    mage.idleFrames = 18
    until(world, () => knight.attack?.phase === 'windup' && knight.attack.elapsed === knight.attack.move.windupFrames - 1)
    expect(mage.attack?.phase).toBe('windup')
    const before = distanceSquared(world.position, mage.position)
    step(world, { aim: knight.position, parry: true })
    expect(mage.attack).toBeNull()
    expect(mage.shockFrames).toBeGreaterThan(0)
    expect(world.combat.events.some(({ kind }) => kind === 'parryShock')).toBe(true)
    frames(world, 14)
    expect(distanceSquared(world.position, mage.position)).toBeGreaterThan(before + 600)
    expect(world.combat.projectiles.some(({ kind }) => kind === 'room-bolt')).toBe(false)
  })

  it('三敌房两名近战错峰起手，每次攻击后留出令牌间隔', () => {
    const { config, world } = setup('R3', { x: 320, y: 176 })
    config.debug.invincible = true
    const [left, right, mage] = world.enemies
    left.position = { x: 285, y: 176 }
    right.position = { x: 355, y: 176 }
    mage.position = { x: 550, y: 300 }
    const starts: { id: string; frame: number }[] = []
    let priorImpact = -Infinity
    for (let frame = 0; frame < 240; frame++) {
      const prior = [left, right].map(({ attack }) => attack?.phase)
      step(world)
      const threats = [left, right].filter(({ attack }) => attack && attack.phase !== 'recovery')
      expect(threats.length).toBeLessThanOrEqual(1)
      for (const [index, enemy] of [left, right].entries()) {
        if (enemy.attack?.phase === 'recovery' && prior[index] !== 'recovery') priorImpact = frame
        if (enemy.attack?.phase !== 'windup' || enemy.attack.elapsed !== 0) continue
        expect(frame - priorImpact).toBeGreaterThanOrEqual(world.roomCombat.rules.meleeGapFrames)
        starts.push({ id: enemy.id, frame })
      }
    }
    expect(new Set(starts.map(({ id }) => id)).size).toBe(2)
    expect(starts.length).toBeGreaterThan(3)
  })

  it('蓄力穿透命中同一路径的两名敌人，各只扣一次生命', () => {
    const { config, world } = setup('R3', { x: 205, y: 178 })
    config.debug.enemyPaused = true
    setBuild(world.combat, { weapon: 'staff', spell: 'fire', engravings: [] })
    const [first, second, mage] = world.enemies
    first.position = { x: 256, y: 178 }
    second.position = { x: 298, y: 178 }
    const aim = { x: 400, y: 178 }
    step(world, { aim, attackPressed: true, attackHeld: true })
    frames(world, config.weapons.staff.charge.holdFrames + 1, { aim, attackHeld: true })
    step(world, { aim, attackReleased: true })
    frames(world, 150)
    expect(first.hp).toBe(first.tuning.maxHp - config.weapons.staff.charge.damage)
    expect(second.hp).toBe(second.tuning.maxHp - config.weapons.staff.charge.damage)
    expect(mage.hp).toBe(mage.tuning.maxHp)
  })

  it('烈焰挂印独立于其他敌人，普攻消耗印记并引爆', () => {
    const { config, world, knight, mage } = sparringRoom()
    config.debug.enemyPaused = true
    step(world, { aim: knight.position, magic: true })
    until(world, () => knight.mark?.spell === 'fire')
    expect(mage.mark).toBeNull()
    const hpAfterSpell = knight.hp
    until(world, () => world.combat.player.action === null)
    swing(world, knight.position)
    expect(knight.mark).toBeNull()
    expect(knight.hp).toBe(hpAfterSpell - config.weapons.sword.attack.damage - config.spells.fire.burstDamage)
  })

  it('墙体隔断敌人视线、近战和双向魔弹', () => {
    const { config, world } = setup('R2', { x: 293, y: 130 })
    const [knight, mage] = world.enemies
    knight.position = { x: 529, y: 130 }
    mage.position = { x: 541, y: 130 }
    config.player.moveSpeed = 1200
    frames(world, 45, { move: { x: 1, y: 0 } })
    expect(world.position.x).toBe(302)
    expect(mage.attack).toBeNull()
    expect(knight.attack).toBeNull()
    mage.position = { x: 408, y: 167 }
    world.combat.player.position = { x: 408, y: 106 }
    step(world, { aim: mage.position, magic: true })
    frames(world, 110)
    expect(mage.hp).toBe(mage.tuning.maxHp)
    expect(world.combat.projectiles).toHaveLength(0)

    const boltRoom = setup('R2', { x: 280, y: 130 }).world
    const [otherKnight, caster] = boltRoom.enemies
    otherKnight.position = { x: 645, y: 320 }
    caster.position = { x: 220, y: 130 }
    until(boltRoom, () => boltRoom.combat.projectiles.some(({ kind }) => kind === 'room-bolt'))
    frames(boltRoom, 30, { move: SOUTH })
    let traveled = false
    for (let i = 0; i < 35; i++) {
      const bolt = boltRoom.combat.projectiles.find(({ kind }) => kind === 'room-bolt')
      if (!bolt) break
      expect(bolt.position.x).toBeLessThan(305)
      if (bolt.position.x > 270) traveled = true
      step(boltRoom)
    }
    expect(traveled).toBe(true)
    expect(boltRoom.combat.projectiles).toHaveLength(0)
  })

  it('断印守卫两次蓝斩之间有预告，第二轮用红色突刺推进', () => {
    const { config, world } = setup('R4', { x: 553, y: 181 })
    config.debug.invincible = true
    const [warden] = world.enemies
    until(world, () => warden.attack?.phase === 'follow-up')
    expect(warden.attack?.move.signal).toBe('blue')
    expect(warden.attack?.hits).toBe(1)
    until(world, () => warden.attack?.phase === 'recovery')
    expect(warden.attack?.hits).toBe(2)
    until(world, () => warden.attack?.phase === 'lunge')
    expect(warden.attack?.move.signal).toBe('red')
    const before = warden.position.x
    until(world, () => warden.attack?.phase === 'recovery')
    expect(warden.position.x).toBeGreaterThan(before + 10)
  })
})

describe('M7 房间生命周期', () => {
  it('房间最多三名敌人，数据刷怪点均避开墙体', () => {
    const { world } = setup('R1')
    for (const room of ['R2', 'R3', 'R4', 'R5'] as const) {
      world.teleport(room)
      expect(world.enemies.length).toBeGreaterThan(0)
      expect(world.enemies.length).toBeLessThanOrEqual(3)
      for (const enemy of world.enemies) {
        expect(isSafePosition(enemy.position, enemy.tuning.radius, world.room.size, world.solids)).toBe(true)
      }
    }
  })

  it('断印守卫倒地后才开放南墙拉闸，记录可跨刷新且永久清除', () => {
    const { config, world } = setup('R4', { x: 522, y: 313 })
    config.debug.enemyPaused = true
    step(world, { interact: true })
    expect(world.isOpen('chapel-grate')).toBe(false)
    expect(world.notice?.text).toContain('守卫看守')
    const [warden] = world.enemies
    world.combat.player.position = { x: warden.position.x + 40, y: warden.position.y }
    config.weapons.sword.attack.damage = warden.tuning.maxHp
    swing(world, warden.position)
    expect(warden.hp).toBe(0)
    expect(world.saveData().defeatedEnemies).toContain('chapel-warden')
    expect(world.notice?.text).toContain('可以安全拉闸')
    const restored = deserializeSave(serializeSave(world.saveData()))!
    const resumed = new WorldState(config, undefined, restored)
    resumed.refreshRoomEnemies()
    expect(resumed.enemies).toHaveLength(0)
    resumed.combat.player.position = { x: 522, y: 313 }
    step(resumed, { interact: true })
    until(resumed, () => resumed.roomId === 'R1', { move: SOUTH })
    until(resumed, () => resumed.fade === 0)
    until(resumed, () => resumed.roomId === 'R4', { move: WEST })
    expect(resumed.position).toEqual({ x: 522, y: 312 })
    expect(resumed.enemies).toHaveLength(0)
  })

  it('离房会清理敌弹和小怪，返回恢复原始刷怪编制', () => {
    const { config, world } = setup('R2')
    config.debug.invincible = true
    const knight = world.enemies[0]
    until(world, () => world.combat.projectiles.some(({ kind }) => kind === 'room-bolt'))
    expect(knight.position).not.toEqual(rooms.R2.enemies![0].position)
    until(world, () => world.roomId === 'R1', { move: SOUTH })
    expect(world.enemies).toHaveLength(0)
    expect(world.combat.projectiles).toHaveLength(0)
    until(world, () => world.fade === 0)
    until(world, () => world.roomId === 'R2', { move: { x: 0, y: -1 } })
    expect(world.enemies.map(({ position }) => position)).toEqual(rooms.R2.enemies!.map(({ position }) => position))
    expect(world.enemies[0].hp).toBe(knight.tuning.maxHp)
  })

  it('在刻痕祭坛休息回满并刷新，败阵后定格重生至该祭坛', () => {
    const { config, world } = setup('R5', { x: 330, y: 210 })
    world.clearRoomEnemies()
    world.combat.player.potions = 0
    world.combat.player.hp = 12
    step(world, { interact: true })
    expect(world.saveData().lastRestId).toBe('stairs-altar')
    expect(world.combat.player.hp).toBe(config.player.maxHp)
    expect(world.combat.player.potions).toBe(config.potion.charges)
    expect(world.enemies).toHaveLength(2)

    world.teleport('R2')
    world.roomCombat.tuning.acolyte_knight.attacks[0].damage = config.player.maxHp
    world.combat.player.mp = 0
    world.combat.player.potions = 0
    until(world, () => world.respawning)
    expect(world.roomId).toBe('R2')
    expect(world.combat.player.hp).toBe(0)
    expect(world.saveData()).toMatchObject({ room: 'R5', lastRestId: 'stairs-altar', deathMarks: 0 })
    frames(world, 10, { move: WEST, dodge: true })
    expect(world.roomId).toBe('R2')
    until(world, () => world.roomId === 'R5')
    expect(world.position).toEqual({ x: 330, y: 210 })
    expect(world.combat.player).toMatchObject({ hp: config.player.maxHp, stamina: config.player.maxStamina, mp: config.player.maxMp, potions: config.potion.charges })
    expect(world.enemies).toHaveLength(2)
  })

  it('R6 保持同一房间和玩家资源，封锁退路，击败双阶段首领后永久解锁', () => {
    const { config, world } = setup('R6', { x: 350, y: 270 })
    config.debug.enemyPaused = true
    world.combat.player.mp = 28
    step(world, { interact: true })
    expect(world.bossActive).toBe(true)
    expect(world.combat.player.mp).toBe(28)
    expect(world.roomId).toBe('R6')
    expect(world.saveData().position).toEqual({ x: 350, y: 270 })
    expect(isSafePosition({ x: 10, y: 270 }, config.player.radius, world.room.size, world.solids)).toBe(false)
    frames(world, 85, { move: WEST })
    expect(world.position.x).toBeGreaterThanOrEqual(rooms.R6.boss!.chamberLeft + config.player.radius)

    const enemy = world.combat.enemy
    config.weapons.sword.attack.damage = config.enemy.maxHp
    world.combat.player.position = { x: enemy.position.x - 38, y: enemy.position.y }
    swing(world, enemy.position)
    expect(enemy.stage).toBe(2)
    expect(enemy.hp).toBeGreaterThan(0)
    until(world, () => enemy.action.phase !== 'transition')
    config.debug.invincible = true
    config.debug.enemyPaused = false
    config.debug.enemyMode = 'chant'
    until(world, () => world.combat.threats.some(({ kind }) => kind === 'zone'))
    expect(world.bossActive).toBe(true)
    expect(world.roomId).toBe('R6')
    config.debug.enemyPaused = true
    world.combat.player.position = { x: enemy.position.x - 38, y: enemy.position.y }
    swing(world, enemy.position)
    expect(world.bossActive).toBe(false)
    expect(world.saveData().defeatedEnemies).toContain('witch-of-twelve-scars')
    expect(world.notice?.text).toContain('圣坛大门已开启')
    until(world, () => world.roomId === 'R5', { move: WEST })
    const resumed = new WorldState(config, undefined, deserializeSave(serializeSave(world.saveData()))!)
    resumed.teleport('R6')
    resumed.combat.player.position = { x: 400, y: 270 }
    step(resumed)
    expect(resumed.bossActive).toBe(false)
    expect(resumed.hasDefeated('witch-of-twelve-scars')).toBe(true)
  })
})
