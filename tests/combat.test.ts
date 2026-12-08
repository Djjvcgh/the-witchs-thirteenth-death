import { describe, expect, test } from 'vitest'
import { createConfig } from '../src/game/config/combat'
import type { BossMove } from '../src/game/config/boss'
import { arenaSize, createCombat, stepCombat } from '../src/game/core/combat'
import type { CombatInput } from '../src/game/core/combat'
import { damagePosture } from '../src/game/core/combat-effects'

function practice(withImpacts = false) {
  const config = createConfig()
  config.enemy.maxHp = 180
  config.stamina.regenPerSecond = 0
  config.enemy.moveSpeed = 0
  config.spells.fire.speed = 6000
  config.weapons.sword.charge.speed = 6000
  config.debug.enemyPaused = true
  if (!withImpacts) {
    for (const impact of Object.values(config.impact)) {
      impact.hitstopFrames = 0
      impact.knockbackDistance = 0
    }
  }
  const state = createCombat(config, { weapon: 'sword', spell: 'fire', engravings: [] })
  const { player, enemy } = state

  function tick(input: Partial<CombatInput> = {}, frames = 1) {
    for (let frame = 0; frame < frames; frame++) stepCombat(state, { move: { x: 0, y: 0 }, ...input }, config)
  }

  function untilFree() {
    for (let frame = 0; player.action && frame < 180; frame++) tick()
    expect(player.action).toBeNull()
  }

  function tap(aim = enemy.position) {
    tick({ attackPressed: true, attackReleased: true, aim })
    tick({}, config.weapons.sword.attack.windupFrames)
  }

  function charge() {
    tick({ attackPressed: true, attackHeld: true, aim: enemy.position })
    tick({ attackHeld: true }, config.weapons.sword.charge.holdFrames - 1)
    tick({ attackReleased: true })
    tick({}, config.weapons.sword.charge.windupFrames)
  }

  function incoming(move: BossMove, framesBeforeImpact: number) {
    config.debug.enemyPaused = false
    config.debug.enemyMode = move
    tick({}, config.enemy.idleFrames + config.enemy.moves[move].windupFrames - framesBeforeImpact)
  }

  return { config, state, player, enemy, tick, untilFree, tap, charge, incoming }
}

describe('动作响应与取消', () => {
  test('左键按下立即起前摇，短按只命中一次且普攻不耗精', () => {
    const { player, enemy, config, tick, untilFree, tap } = practice()
    tick({ attackPressed: true, attackHeld: true, aim: enemy.position })
    expect(player.action).toMatchObject({ kind: 'attack', phase: 'windup' })
    tick({ attackReleased: true })
    tick({}, config.weapons.sword.attack.windupFrames - 2)
    expect(enemy.hp).toBe(180)
    tick()
    expect(enemy.hp).toBe(162)
    untilFree()
    expect(enemy.hp).toBe(162)
    tap({ x: 0, y: player.position.y })
    expect(enemy.hp).toBe(162)
    expect(player.stamina).toBe(100)
  })

  test('超过普攻前摇仍持续按住时保持蓄力，达到阈值松手才扣精', () => {
    const { player, enemy, config, tick } = practice()
    tick({ attackPressed: true, attackHeld: true, aim: enemy.position })
    tick({ attackHeld: true }, config.weapons.sword.charge.holdFrames - 1)
    expect(enemy.hp).toBe(180)
    expect(player.stamina).toBe(100)
    tick({ attackReleased: true })
    expect(player.action).toMatchObject({ kind: 'charge', phase: 'windup' })
    expect(player.stamina).toBe(70)
    tick({}, config.weapons.sword.charge.windupFrames)
    expect(enemy.hp).toBe(144)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 40)
  })

  test('长按阈值前一帧松手，已走完前摇的普攻同帧命中', () => {
    const { player, enemy, config, tick } = practice()
    tick({ attackPressed: true, attackHeld: true, aim: enemy.position })
    tick({ attackHeld: true }, config.weapons.sword.charge.holdFrames - 2)
    tick({ attackReleased: true })
    expect(enemy.hp).toBe(162)
    expect(player.stamina).toBe(100)
  })

  test.each(['dodge', 'parry'] as const)('普攻前摇、判定和前半后摇锁住 %s，后半后摇接受缓冲取消', (defense) => {
    const { player, enemy, config, tick } = practice()
    config.input.bufferFrames = 2
    const command = { [defense]: true }
    tick({ attackPressed: true, attackReleased: true, aim: enemy.position })
    tick(command)
    expect(player.action).toMatchObject({ kind: 'attack', phase: 'windup' })
    tick({}, config.weapons.sword.attack.windupFrames - 2)
    tick(command)
    expect(player.action).toMatchObject({ kind: 'attack', phase: 'active' })
    tick({}, config.weapons.sword.attack.activeFrames - 1)
    tick(command)
    expect(player.action).toMatchObject({ kind: 'attack', phase: 'recovery' })
    const cancelFrame = Math.ceil(config.weapons.sword.attack.recoveryFrames / 2)
    tick({}, cancelFrame - 2)
    tick(command)
    expect(player.action).toMatchObject({ kind: 'attack', phase: 'recovery' })
    tick()
    expect(player.action?.kind).toBe(defense)
    expect(enemy.hp).toBe(162)
  })

  test('闪避起步仅扣一次精力并按固定方向位移', () => {
    const { player, config, tick } = practice()
    const start = player.position.x
    tick({ dodge: true, move: { x: -1, y: 0 } })
    expect(player.stamina).toBe(78)
    tick({}, config.dodge.frames - 1)
    expect(player.position.x).toBeCloseTo(start - 265 * 16 / 60)
    expect(player.stamina).toBe(78)
  })
})

describe('精准闪避与完美弹反', () => {
  test.each(['arc', 'chant'] as const)('闪避精准窗抵挡 %s 并回少量魔力、开启瞬时咏唱', (move) => {
    const { player, enemy, config, tick, incoming } = practice()
    player.mp = 0
    incoming(move, 3)
    tick({ dodge: true, move: { x: 1, y: 0 } })
    tick({}, 2)
    expect(player.hp).toBe(100)
    expect(player.mp).toBe(8)
    expect(player.instantFrames).toBe(config.magic.instantFrames)
    expect(enemy.posture).toBe(config.enemy.maxPosture)
  })

  test.each([[1, 68], [2, 100], [12, 68]])('绯红命中在闪避第 %i 帧时按无敌边界结算', (frames, hp) => {
    const { player, tick, incoming } = practice()
    player.mp = 0
    incoming('chant', frames)
    tick({ dodge: true, move: { x: 1, y: 0 } })
    tick({}, frames - 1)
    expect(player.hp).toBe(hp)
    expect(player.mp).toBe(0)
    expect(player.instantFrames).toBe(0)
  })

  test('闪避从绯红判定外经过时不产生精准奖励', () => {
    const { player, config, tick, incoming } = practice()
    player.mp = 0
    config.enemy.moves.chant.radius = 20
    incoming('chant', 3)
    tick({ dodge: true, move: { x: -1, y: 0 } })
    tick({}, 2)
    expect(player.hp).toBe(100)
    expect(player.mp).toBe(0)
    expect(player.instantFrames).toBe(0)
  })

  test('完美弹反免伤、打断、削架势和回精，改高施法成本后仍回足一次施法', () => {
    const { player, enemy, config, tick, incoming, untilFree } = practice()
    player.mp = 0
    player.stamina = 50
    config.magic.mpCost = 37
    config.weapons.sword.parry.mpGain = 4
    incoming('arc', 3)
    tick({ parry: true, aim: enemy.position })
    tick({}, 2)
    expect(player.hp).toBe(100)
    expect(player.mp).toBe(37)
    expect(player.stamina).toBe(82)
    expect(player.instantFrames).toBe(150)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 40)
    expect(enemy.action.phase).toBe('parried')
    untilFree()
    expect(player.stamina).toBe(82)
    tick({ magic: true, aim: enemy.position })
    expect(player.mp).toBe(0)
    expect(enemy.hp).toBe(161)
  })

  test.each([
    { move: 'arc', frames: 11, facingEnemy: true, hp: 82 },
    { move: 'arc', frames: 3, facingEnemy: false, hp: 82 },
    { move: 'chant', frames: 3, facingEnemy: true, hp: 68 },
  ] as const)('$move 弹反错时、错向或招式不可弹反时承伤并只扣一次精力', ({ move, frames, facingEnemy, hp }) => {
    const { player, enemy, config, tick, incoming, untilFree } = practice()
    incoming(move, frames)
    tick({ parry: true, aim: facingEnemy ? enemy.position : { x: 0, y: player.position.y } })
    untilFree()
    expect(player.hp).toBe(hp)
    expect(player.stamina).toBe(82)
    expect(player.instantFrames).toBe(0)
    expect(enemy.posture).toBe(config.enemy.maxPosture)
  })
})

describe('施法、易伤与血瓶', () => {
  test('常规施法前摇结束才生效和耗魔；精准闪避后瞬发同帧生效并保留完整后摇', () => {
    const { player, enemy, config, tick, incoming, untilFree } = practice()
    tick({ magic: true, aim: enemy.position })
    tick({}, config.magic.windupFrames - 1)
    expect(enemy.hp).toBe(180)
    expect(player.mp).toBe(60)
    tick()
    expect(enemy.hp).toBe(161)
    expect(player.mp).toBe(40)
    untilFree()

    incoming('chant', 3)
    tick({ dodge: true, move: { x: 1, y: 0 } })
    tick({}, 2)
    untilFree()
    config.debug.enemyPaused = true
    expect(player.mp).toBe(48)
    tick({ magic: true, aim: enemy.position })
    expect(player.instantFrames).toBe(0)
    expect(player.mp).toBe(28)
    expect(enemy.hp).toBe(142)
    tick({}, config.magic.activeFrames - 1)
    tick({ dodge: true })
    expect(player.action).toMatchObject({ kind: 'magic', phase: 'recovery' })
    tick({}, config.magic.recoveryFrames - 1)
    expect(player.action).toMatchObject({ kind: 'magic', phase: 'recovery' })
    tick()
    expect(player.action).toBeNull()
    expect(player.stamina).toBe(78)
  })

  test('过期的瞬时咏唱机会恢复常规前摇', () => {
    const { player, enemy, config, tick, incoming, untilFree } = practice()
    config.magic.instantFrames = 25
    incoming('chant', 3)
    tick({ dodge: true, move: { x: 1, y: 0 } })
    tick({}, 2)
    untilFree()
    config.debug.enemyPaused = true
    tick({}, player.instantFrames)
    tick({ magic: true, aim: enemy.position })
    expect(player.action).toMatchObject({ kind: 'magic', phase: 'windup' })
    expect(enemy.hp).toBe(180)
    expect(player.mp).toBe(60)
  })

  test('在瞬时咏唱窗最后一帧缓冲施法，闪避结束后仍以瞬发结算', () => {
    const { player, enemy, config, tick, incoming } = practice()
    config.magic.instantFrames = 11
    incoming('chant', 3)
    tick({ dodge: true, move: { x: 1, y: 0 } })
    tick({}, 12)
    expect(player.instantFrames).toBe(1)
    tick({ magic: true, aim: enemy.position })
    expect(player.action?.kind).toBe('dodge')
    expect(player.instantFrames).toBe(0)
    tick({}, 3)
    expect(player.action).toMatchObject({ kind: 'magic', phase: 'active', instant: true })
    expect(enemy.hp).toBe(161)
    expect(player.mp).toBe(40)
  })

  test('架势归零打断前兆，易伤放大斩击与魔法，倒地结束回满架势', () => {
    const { state, enemy, config, tick, charge, tap, untilFree } = practice()
    config.debug.enemyPaused = false
    config.enemy.phaseTwo.thresholdPercent = 0
    config.enemy.moves.arc.windupFrames = 160
    tick({}, config.enemy.idleFrames)
    expect(enemy.action.phase).toBe('windup')
    damagePosture(state, config.enemy.maxPosture - 40, config)
    charge()
    expect(enemy.hp).toBe(144)
    expect(enemy.posture).toBe(0)
    expect(enemy.action).toMatchObject({ phase: 'vulnerable', elapsed: 0 })
    untilFree()
    tap()
    expect(enemy.hp).toBeCloseTo(119.7)
    untilFree()
    tick({ magic: true, aim: enemy.position })
    tick({}, config.magic.windupFrames)
    expect(enemy.hp).toBeCloseTo(94.05)
    tick({}, config.enemy.vulnerableFrames - enemy.action.elapsed - 1)
    expect(enemy.action.phase).toBe('vulnerable')
    expect(enemy.posture).toBe(0)
    tick()
    expect(enemy.action.phase).toBe('idle')
    expect(enemy.posture).toBe(config.enemy.maxPosture)
  })

  test('弹反削空架势时直接进入倒地易伤', () => {
    const { state, enemy, config, tick, incoming } = practice()
    incoming('arc', 3)
    damagePosture(state, config.enemy.maxPosture - 40, config)
    tick({ parry: true, aim: enemy.position })
    tick({}, 2)
    expect(enemy.posture).toBe(0)
    expect(enemy.action.phase).toBe('vulnerable')
  })

  test('血瓶限两口，前摇减速且禁止主动取消，完成才治疗与扣次数', () => {
    const { player, state, config, tick, untilFree } = practice()
    player.hp = 30
    const x = player.position.x
    tick({ potion: true, move: { x: -1, y: 0 } })
    tick({ dodge: true, move: { x: -1, y: 0 } })
    tick({ move: { x: -1, y: 0 } }, config.potion.windupFrames - 2)
    expect(player.action).toMatchObject({ kind: 'potion', phase: 'windup' })
    expect(x - player.position.x).toBeCloseTo(42 * 108 * 0.22 / 60)
    expect(player.potions).toBe(2)
    expect(player.hp).toBe(30)
    expect(player.stamina).toBe(100)
    tick()
    expect(player.hp).toBe(68)
    expect(player.potions).toBe(1)
    untilFree()
    tick({ potion: true })
    tick({}, config.potion.windupFrames)
    expect(player.hp).toBe(100)
    expect(player.potions).toBe(0)
    untilFree()
    tick({ potion: true })
    expect(player.action).toBeNull()
    expect(state.notice?.text).toBe('血瓶已用尽')
    expect(createCombat(config).player.potions).toBe(2)
  })

  test('喝药前摇受击会中断，不治疗也不扣血瓶', () => {
    const { player, tick, incoming } = practice()
    player.hp = 75
    incoming('arc', 8)
    tick({ potion: true })
    tick({}, 7)
    expect(player.action).toBeNull()
    expect(player.hp).toBe(57)
    expect(player.potions).toBe(2)
    tick({}, 45)
    expect(player.hp).toBe(57)
  })
})

describe('竞技场与打击结算', () => {
  test('蓄力命中冻结玩家和敌人计时，顿帧结束后按配置结算击退', () => {
    const { state, player, enemy, config, tick, charge } = practice(true)
    const oldDistance = Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)
    charge()
    expect(state.events).toEqual([{ kind: 'charge', target: 'enemy', position: enemy.position }])
    expect(state.hitstop).toBe(6)
    config.debug.enemyPaused = false
    const actionFrame = player.action?.frame
    const enemyPosition = enemy.position
    tick({}, config.impact.charge.hitstopFrames)
    expect(player.action?.frame).toBe(actionFrame)
    expect(enemy.action.elapsed).toBe(0)
    expect(enemy.position).toEqual(enemyPosition)
    tick({}, config.feedback.knockbackFrames)
    expect(enemy.action.elapsed).toBe(6)
    expect(Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)).toBeCloseTo(oldDistance + 14)
    expect(enemy.hp).toBe(144)
  })

  test('八向移动归一化，角色圆形足迹留在竞技场内', () => {
    const { player, config, tick } = practice()
    const start = player.position
    tick({ move: { x: -1, y: -1 } }, 60)
    expect(Math.hypot(player.position.x - start.x, player.position.y - start.y)).toBeCloseTo(108)
    tick({ move: { x: -1, y: -1 } }, 300)
    expect(player.position).toEqual({ x: 8, y: 8 })
    config.arena.viewportWidth = 640
    expect(arenaSize(config)).toEqual({ x: 896, y: 504 })
    tick({ move: { x: 1, y: 1 } }, 800)
    expect(player.position).toEqual({ x: 888, y: 496 })
  })

  test('单招练习按选招切换，暂停冻结前兆，无敌开关拦截伤害', () => {
    const { player, enemy, config, tick } = practice()
    config.debug.enemyPaused = false
    tick({}, config.enemy.idleFrames)
    expect(enemy.action).toMatchObject({ phase: 'windup', move: 'arc' })
    config.debug.enemyPaused = true
    tick({}, config.enemy.moves.arc.windupFrames + 10)
    expect(enemy.action).toMatchObject({ phase: 'windup', move: 'arc', elapsed: 0 })
    config.debug.enemyPaused = false
    config.debug.invincible = true
    config.debug.enemyMode = 'chant'
    tick({}, config.enemy.moves.arc.windupFrames + config.enemy.moves.arc.activeFrames + config.enemy.moves.arc.recoveryFrames + config.enemy.idleFrames)
    expect(enemy.action).toMatchObject({ phase: 'windup', move: 'chant' })
    expect(player.hp).toBe(100)
  })
})
