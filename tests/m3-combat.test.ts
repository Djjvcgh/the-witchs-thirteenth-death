import { describe, expect, test } from 'vitest'
import { bossMoveIds, bossMoves } from '../src/game/config/boss'
import type { BossMove } from '../src/game/config/boss'
import { createConfig } from '../src/game/config/combat'
import { chooseBossMove } from '../src/game/core/boss'
import { defaultBuild, spellCost } from '../src/game/core/build'
import type { Build } from '../src/game/core/build'
import { createCombat, setBuild, stepCombat } from '../src/game/core/combat'
import type { CombatInput } from '../src/game/core/combat'

function trial(build: Partial<Build> = {}, distance = 43) {
  const config = createConfig()
  config.enemy.maxHp = 180
  config.debug.enemyPaused = true
  const state = createCombat(config, { ...defaultBuild, engravings: [], ...build })
  const { player, enemy } = state
  player.position = { x: 220, y: 180 }
  enemy.position = { x: 220 + distance, y: 180 }
  const events: string[] = []
  for (const impact of Object.values(config.impact)) {
    impact.hitstopFrames = 0
    impact.knockbackDistance = 0
  }

  function tick(frames = 1, input: Partial<CombatInput> = {}) {
    for (let frame = 0; frame < frames; frame++) {
      stepCombat(state, { move: { x: 0, y: 0 }, aim: enemy.position, ...input }, config)
      events.push(...state.events.map(({ kind }) => kind))
    }
  }

  function finish() {
    for (let frame = 0; frame < 240 && (player.action || state.projectiles.some((shot) => shot.kind !== 'boss')); frame++) tick()
    expect(player.action).toBeNull()
  }

  function tap() {
    tick(1, { attackPressed: true, attackReleased: true })
    finish()
  }

  function charge() {
    tick(1, { attackPressed: true, attackHeld: true })
    tick(config.weapons[state.build.weapon].charge.holdFrames - 1, { attackHeld: true })
    tick(1, { attackReleased: true })
    finish()
  }

  function cast() {
    tick(1, { magic: true })
    finish()
  }

  function incoming(move: BossMove, frames: number) {
    config.debug.enemyPaused = false
    config.debug.enemyMode = move
    for (let frame = 0; frame < Math.max(config.enemy.idleFrames, config.enemy.pressureIdleFrames) && enemy.action.phase === 'idle'; frame++) tick()
    expect(enemy.action).toMatchObject({ phase: 'windup', move })
    tick(config.enemy.moves[move].windupFrames - frames)
  }

  return { config, state, player, enemy, events, tick, finish, tap, charge, cast, incoming }
}

describe('元素印记', () => {
  test.each(['attack', 'charge'] as const)('烈焰命中施加印记，武器 %s 引爆且只触发一次', (action) => {
    const { enemy, events, cast, tap, charge } = trial()
    cast()
    expect(enemy.mark).toMatchObject({ spell: 'fire' })
    expect(enemy.hp).toBe(161)
    if (action === 'attack') tap()
    else charge()
    const expected = action === 'attack' ? 119 : 101
    expect(enemy.hp).toBe(expected)
    expect(enemy.mark).toBeNull()
    tap()
    expect(enemy.hp).toBe(expected - 18)
    expect(events.filter((kind) => kind === 'fireBurst')).toHaveLength(1)
  })

  test('射偏无法施加印记，印记会到期', () => {
    const { enemy, config, tick, cast, finish } = trial()
    tick(1, { magic: true, aim: { x: 0, y: 180 } })
    finish()
    expect(enemy.mark).toBeNull()
    config.spells.fire.markFrames = 70
    cast()
    expect(enemy.mark?.spell).toBe('fire')
    tick(70)
    expect(enemy.mark).toBeNull()
  })

  test('冰霜降低接近和突刺速度，普攻保留印记，蓄力粉碎再扣架势', () => {
    const normal = trial({}, 120)
    const chilled = trial({ spell: 'frost' }, 120)
    chilled.cast()
    expect(chilled.enemy.mark?.spell).toBe('frost')
    for (const fight of [normal, chilled]) {
      fight.config.debug.enemyPaused = false
      fight.tick(10)
    }
    expect(340 - normal.enemy.position.x).toBeCloseTo(10 * 88 / 60)
    expect(340 - chilled.enemy.position.x).toBeCloseTo(10 * 88 / 60 * 0.48)
    for (const fight of [normal, chilled]) {
      fight.incoming('dash', 1)
    }
    const normalStart = normal.enemy.position.x
    const chilledStart = chilled.enemy.position.x
    normal.tick()
    chilled.tick()
    expect(normalStart - normal.enemy.position.x).toBeCloseTo(415 / 60)
    expect(chilledStart - chilled.enemy.position.x).toBeCloseTo(415 / 60 * 0.48)
    chilled.config.debug.enemyPaused = true
    chilled.enemy.position = { x: 263, y: 180 }
    chilled.tap()
    expect(chilled.enemy.mark?.spell).toBe('frost')
    expect(chilled.enemy.posture).toBe(chilled.config.enemy.maxPosture)
    chilled.charge()
    expect(chilled.enemy.mark).toBeNull()
    expect(chilled.enemy.posture).toBe(chilled.config.enemy.maxPosture - 76)
    expect(chilled.events).toContain('frostShatter')
  })

  test.each(['parry', 'dodge'] as const)('雷电印记由 %s 触发落雷并继续存续', (defense) => {
    const { enemy, events, cast, incoming, tick } = trial({ spell: 'lightning' })
    cast()
    expect(enemy.hp).toBe(162)
    expect(enemy.mark?.spell).toBe('lightning')
    incoming(defense === 'parry' ? 'arc' : 'chant', 3)
    tick(1, defense === 'parry' ? { parry: true } : { dodge: true, move: { x: 1, y: 0 } })
    tick(2)
    expect(events).toContain('lightningStrike')
    expect(enemy.hp).toBe(141)
    expect(enemy.mark?.spell).toBe('lightning')
  })
})

describe('基础灵魂刻印与选配', () => {
  test('热切构筑最多保留三枚不同刻印', () => {
    const { state } = trial({ engravings: ['mana', 'mana', 'echo', 'shadow', 'sunder'] })
    expect(state.build.engravings).toEqual(['mana', 'echo', 'shadow'])
    setBuild(state, { weapon: 'staff', spell: 'lightning', engravings: ['thunder', 'thunder', 'crimson'] })
    expect(state.build).toEqual({ weapon: 'staff', spell: 'lightning', engravings: ['thunder', 'crimson'] })
  })

  test('雷鸣与雷电落雷同一弹反独立结算，额外削架势', () => {
    const { config, enemy, events, cast, incoming, tick } = trial({ spell: 'lightning', engravings: ['thunder'] })
    cast()
    incoming('arc', 3)
    tick(1, { parry: true })
    tick(2)
    expect(events).toEqual(expect.arrayContaining(['thunder', 'lightningStrike']))
    expect(enemy.hp).toBe(128)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 69)
  })

  test('残影在精准闪避后延迟追击', () => {
    const { enemy, events, incoming, tick } = trial({ engravings: ['shadow'] })
    incoming('chant', 3)
    tick(1, { dodge: true, move: { x: 1, y: 0 } })
    tick(2)
    expect(enemy.hp).toBe(180)
    tick(24)
    expect(enemy.hp).toBe(180)
    tick()
    expect(enemy.hp).toBe(163)
    expect(events).toContain('shadow')
  })

  test.each([['sword', 54, 22], ['staff', 50, 12]] as const)('猩红和聚魔在 %s 的回血与回魔分开结算', (weapon, hp, mp) => {
    const { player, tap } = trial({ weapon, engravings: ['crimson', 'mana'] })
    player.hp = 50
    player.mp = 0
    tap()
    expect(player.hp).toBe(hp)
    expect(player.mp).toBe(mp)
    expect(player.stamina).toBe(100)
  })

  test('回响在主动施法后延迟爆炸，独立于元素直击', () => {
    const { enemy, config, tick, events } = trial({ engravings: ['echo'] })
    tick(1, { magic: true })
    tick(config.magic.windupFrames + 10)
    expect(enemy.hp).toBe(161)
    tick(22)
    expect(enemy.hp).toBe(161)
    tick()
    expect(enemy.hp).toBe(143)
    expect(events).toContain('echo')
  })

  test('碎甲只在蓄力时额外破架势，能与冰霜粉碎同次命中叠加', () => {
    const { config, enemy, cast, tap, charge } = trial({ spell: 'frost', engravings: ['sunder'] })
    cast()
    tap()
    expect(enemy.posture).toBe(config.enemy.maxPosture)
    charge()
    expect(enemy.posture).toBe(config.enemy.maxPosture - 100)
  })
})

describe('法杖与首领压制', () => {
  test('法杖普攻受最大射程限制，施射前摇和后摇显著减速', () => {
    const near = trial({ weapon: 'staff' }, 125)
    near.tap()
    expect(near.enemy.hp).toBe(171)
    const far = trial({ weapon: 'staff' }, 195)
    far.tap()
    expect(far.enemy.hp).toBe(180)
    expect(far.state.projectiles).toHaveLength(0)
    const { player, tick, config } = trial({ weapon: 'staff' }, 90)
    const start = player.position.x
    tick(1, { attackPressed: true, attackReleased: true, move: { x: -1, y: 0 } })
    tick(9, { move: { x: -1, y: 0 } })
    expect(player.action?.phase).toBe('windup')
    expect(start - player.position.x).toBeCloseTo(10 * 108 / 60 * 0.16)
    tick(config.weapons.staff.attack.windupFrames + config.weapons.staff.attack.activeFrames - 9)
    expect(player.action?.phase).toBe('recovery')
    const end = player.position.x
    tick(10, { move: { x: -1, y: 0 } })
    expect(end - player.position.x).toBeCloseTo(10 * 108 / 60 * 0.16)
  })

  test('蓄力穿透弹越过首领且只造成一次伤害', () => {
    const { player, enemy, state, config, tick, finish } = trial({ weapon: 'staff' }, 95)
    tick(1, { attackPressed: true, attackHeld: true })
    tick(config.weapons.staff.charge.holdFrames - 1, { attackHeld: true })
    tick(1, { attackReleased: true })
    tick(config.weapons.staff.charge.windupFrames + 13)
    expect(enemy.hp).toBe(158)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 22)
    expect(player.stamina).toBe(68)
    expect(state.projectiles.find((shot) => shot.kind === 'weapon')?.position.x).toBeGreaterThan(enemy.position.x)
    finish()
    expect(enemy.hp).toBe(158)
  })

  test('法杖低耗魔，完美屏障同帧生效并将星屑独立反弹伤害、削架势', () => {
    const { config, state, player, enemy, events, cast, incoming, tick } = trial({ weapon: 'staff' }, 74)
    cast()
    expect(player.mp).toBe(46)
    expect(spellCost('sword', config)).toBe(20)
    player.mp = 0
    config.magic.mpCost = 50
    config.weapons.staff.parry.mpGain = 3
    config.enemy.moveSpeed = 0
    incoming('volley', 1)
    tick(11)
    expect(player.hp).toBe(100)
    tick(1, { parry: true })
    expect(player.hp).toBe(100)
    expect(player.mp).toBe(35)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 22)
    expect(enemy.action).toMatchObject({ phase: 'impact', move: 'volley' })
    expect(state.projectiles.some((shot) => shot.kind === 'reflected')).toBe(true)
    tick(18)
    expect(enemy.hp).toBe(137)
    expect(enemy.posture).toBe(config.enemy.maxPosture - 24)
    expect(events).toContain('reflection')
  })

  test('五招信号为三蓝两红，远距离将压力集中在连射与突刺', () => {
    expect(bossMoveIds.map((id) => [bossMoves[id].name, bossMoves[id].signal])).toEqual([
      ['月弧斩', 'blue'], ['星屑连射', 'blue'], ['瞬步突刺', 'blue'], ['迟暮之刃', 'red'], ['禁忌咏唱', 'red'],
    ])
    const config = createConfig()
    function pressureAt(distance: number) {
      return Array.from({ length: 100 }, (_, i) => chooseBossMove(distance, (i + 0.5) / 100, config))
        .filter((move) => move === 'dash' || move === 'volley').length
    }
    expect(pressureAt(43)).toBe(45)
    expect(pressureAt(160)).toBe(94)
  })

  test('距离持续过远时首领真实选出突刺并快速推进', () => {
    const { config, enemy, tick } = trial({}, 210)
    config.debug.enemyPaused = false
    config.enemy.far.volley = 0
    config.enemy.far.chant = 0
    tick(config.enemy.pressureIdleFrames - 1)
    expect(enemy.action.phase).toBe('idle')
    tick()
    expect(enemy.action).toMatchObject({ phase: 'windup', move: 'dash', elapsed: 0 })
    const start = enemy.position.x
    tick(config.enemy.moves.dash.windupFrames + 11)
    expect(start - enemy.position.x).toBeGreaterThan(70)
  })

  test.each([[0, 0], [0.3, 9], [0.6, 18]])('瞬步突刺追踪比例 %d 时，第 %i 帧后锁住预警方向', (ratio, lastTrackingFrame) => {
    const { config, player, enemy, incoming, tick } = trial({}, 150)
    config.enemy.moveSpeed = 0
    config.enemy.moves.dash.trackingRatio = ratio
    incoming('dash', 30)
    tick(lastTrackingFrame, { move: { x: 0, y: 1 } })
    const facing = Math.atan2(player.position.y - enemy.position.y, player.position.x - enemy.position.x)
    expect(enemy.action).toMatchObject({ phase: 'windup', elapsed: lastTrackingFrame, facing })
    tick(30 - lastTrackingFrame, { move: { x: 0, y: 1 } })
    expect(enemy.action).toMatchObject({ phase: 'impact', facing })
  })

  test('星屑后续弹沿玩家的横移方向提前瞄准', () => {
    const { config, state, player, enemy, incoming, tick } = trial({}, 130)
    config.enemy.moveSpeed = 0
    incoming('volley', 1)
    tick()
    expect(state.projectiles[0].facing).toBe(Math.PI)
    tick(19, { move: { x: 0, y: 1 } })
    const followUp = state.projectiles[1]
    expect(followUp.kind).toBe('boss')
    const crossingY = enemy.position.y + (player.position.x - enemy.position.x) * Math.tan(followUp.facing)
    expect(crossingY - player.position.y).toBeGreaterThan(15)
    expect(crossingY - player.position.y).toBeLessThan(22)
  })

  test('星屑连射按间隔发射三枚，迟暮与咏唱不能被弹反', () => {
    const ranged = trial({}, 260)
    ranged.config.enemy.moveSpeed = 0
    ranged.incoming('volley', 1)
    ranged.tick()
    expect(ranged.state.projectiles).toHaveLength(1)
    ranged.tick(18)
    expect(ranged.state.projectiles).toHaveLength(1)
    ranged.tick()
    expect(ranged.state.projectiles).toHaveLength(2)
    ranged.tick(19)
    expect(ranged.state.projectiles).toHaveLength(3)
    for (const move of ['cleave', 'chant'] as const) {
      const fight = trial({ weapon: 'staff' })
      fight.incoming(move, 1)
      fight.tick(1, { parry: true })
      expect(fight.player.hp).toBe(68)
      expect(fight.enemy.action.phase).toBe('impact')
    }
  })
})
