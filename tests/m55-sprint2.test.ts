import { expect, test } from 'vitest'
import type { SpellId } from '../src/game/config/arsenal'
import type { BossMove } from '../src/game/config/boss'
import { createConfig } from '../src/game/config/combat'
import type { Build } from '../src/game/core/build'
import { createCombat, setBuild, stepCombat } from '../src/game/core/combat'
import type { CombatInput } from '../src/game/core/combat'
import { angleTo } from '../src/game/core/geometry'
import { phaseFrames } from '../src/game/core/player-action'

function duel(build: Partial<Build>, marks = 0, distance = 43) {
  const config = createConfig()
  config.debug.enemyPaused = true
  config.stamina.regenPerSecond = 0
  for (const impact of Object.values(config.impact)) {
    impact.hitstopFrames = 0
    impact.knockbackDistance = 0
  }
  const state = createCombat(config, { weapon: 'sword', spell: 'fire', engravings: [], ...build }, undefined, marks)
  const { enemy, player } = state
  player.position = { x: 200, y: 180 }
  enemy.position = { x: 200 + distance, y: 180 }
  const events: string[] = []

  function tick(input: Partial<CombatInput> = {}, frames = 1) {
    for (let frame = 0; frame < frames; frame++) {
      stepCombat(state, { move: { x: 0, y: 0 }, aim: enemy.position, ...input }, config)
      events.push(...state.events.map(({ kind }) => kind))
    }
  }
  function windup(move: BossMove, frames = 1) {
    config.debug.enemyPaused = false
    enemy.action = { phase: 'windup', move, elapsed: config.enemy.moves[move].windupFrames - frames,
      facing: angleTo(enemy.position, player.position, Math.PI), contacted: false }
  }
  function preciseDodge() {
    windup('arc', 4)
    tick({ dodge: true })
    tick({}, 3)
    config.debug.enemyPaused = true
    expect(events).toContain('dodge')
  }
  function mark(spell: SpellId, remaining = 120) {
    enemy.mark = { spell, remaining }
  }
  function tap() {
    tick({ attackPressed: true, attackReleased: true })
    tick({}, config.weapons[state.build.weapon].attack.windupFrames + (state.build.weapon === 'staff' ? 7 : 0))
  }
  function charge(holdFrames: number, aim = enemy.position) {
    tick({ attackPressed: true, attackHeld: true, aim })
    tick({ attackHeld: true, aim }, holdFrames - 1)
    tick({ attackReleased: true, aim })
    expect(player.action?.kind).toBe('charge')
    tick({ aim }, config.weapons[state.build.weapon].charge.windupFrames + 11)
  }
  function finish() {
    for (let frame = 0; player.action && frame < 120; frame++) tick()
    expect(player.action).toBeNull()
  }
  return { config, state, enemy, player, events, tick, windup, preciseDodge, mark, tap, charge, finish }
}

test.each(['sword', 'staff'] as const)('基础残影用 %s 触发烈焰、聚魔回魔和限定近战的猩红', (weapon) => {
  const { player, enemy, events, preciseDodge, mark, tick } = duel({ weapon, engravings: ['shadow', 'mana', 'crimson'] })
  player.hp = 50
  player.mp = 0
  mark('fire')
  preciseDodge()
  tick({}, 25)
  expect(enemy.hp).toBe(559)
  expect(enemy.mark).toBeNull()
  expect(events).toEqual(expect.arrayContaining(['shadow', 'fireBurst']))
  expect(player.mp).toBe(16)
  expect(player.hp).toBe(weapon === 'sword' ? 54 : 50)
  expect(enemy.posture).toBe(160)
})

test('基础残影保留冰霜印记，且不触发蓄力专属的碎甲', () => {
  const { enemy, mark, preciseDodge, tick } = duel({ engravings: ['shadow', 'sunder'] })
  mark('frost')
  preciseDodge()
  tick({}, 25)
  expect(enemy.hp).toBe(583)
  expect(enemy.mark?.spell).toBe('frost')
  expect(enemy.posture).toBe(160)
})

test.each([false, true])('回响异化=%s，每次施法只续挂一枚已消耗的印记', (mutated) => {
  const { player, enemy, events, tick, tap, finish } = duel({
    engravings: mutated ? ['echo', 'mana'] : ['echo'],
    mutations: mutated ? ['echo', 'mana'] : [],
  })
  player.mp = 30
  player.instantFrames = 150
  tick({ magic: true })
  tick({}, mutated ? 15 : 26)
  expect(enemy.mark?.spell).toBe('fire')
  tap()
  expect(enemy.mark).toBeNull()
  tick({}, mutated ? 12 : 1)
  expect(enemy.mark?.spell).toBe('fire')
  finish()
  tap()
  expect(enemy.mark).toBeNull()
  tick({}, 22)
  expect(enemy.mark).toBeNull()
  expect(events.filter((event) => event === 'echo')).toHaveLength(mutated ? 2 : 1)
})

test('回响仅追踪施法后消耗的印记', () => {
  const { enemy, events, mark, tap, tick, finish } = duel({ spell: 'frost', engravings: ['echo'] })
  mark('fire')
  tap()
  finish()
  tick({ magic: true })
  tick({}, 65)
  expect(events).toContain('echo')
  expect(enemy.mark?.spell).toBe('frost')
})

test('蓄力粉碎本次施法的冰霜后，回响命中可续挂冰霜', () => {
  const { config, enemy, player, charge, tick, finish } = duel({ spell: 'frost', engravings: ['echo'] })
  config.engravings.echo.delayFrames = 80
  player.instantFrames = 150
  tick({ magic: true })
  finish()
  charge(27)
  expect(enemy.mark).toBeNull()
  expect(enemy.posture).toBe(84)
  tick({}, 30)
  expect(enemy.mark?.spell).toBe('frost')
})

test('聚魔仅在命中前满魔时免费挂印，冷却内的武器命中只回魔', () => {
  const { player, enemy, events, tick, tap, finish } = duel({ engravings: ['mana', 'echo'] })
  player.mp = 38
  tap()
  expect(player.mp).toBe(60)
  expect(enemy.mark).toBeNull()
  finish()
  tap()
  expect(player.mp).toBe(60)
  expect(enemy.mark?.spell).toBe('fire')
  expect(player.manaMarkCooldown).toBe(180)
  finish()
  tap()
  expect(enemy.mark).toBeNull()
  expect(events).toContain('fireBurst')
  finish()
  tick({}, player.manaMarkCooldown - 7)
  tap()
  expect(enemy.mark).toBeNull()
  finish()
  tap()
  expect(enemy.mark?.spell).toBe('fire')
  expect(events).not.toContain('echo')
})

test('基础雷鸣完美弹反延长已有印记 90 帧，最多回到初始时长', () => {
  const { enemy, player, tick, mark, windup } = duel({ engravings: ['thunder'] })
  mark('frost', 60)
  windup('arc')
  tick({ parry: true })
  expect(enemy.mark).toEqual({ spell: 'frost', remaining: 149 })
  expect(enemy.posture).toBe(91)
  mark('frost', 295)
  windup('arc')
  tick({ parry: true })
  expect(player.hp).toBe(100)
  expect(enemy.mark).toEqual({ spell: 'frost', remaining: 300 })
})

test.each([[60, 0, 3, 18], [59, 0, 4, 17], [75, 4, 4, 17]])(
  '基础猩红在 %i 血 / %i 死痕时为魔剑提供 %i 吸血及 %i 帧收招', (hp, marks, heal, recovery) => {
    const { player, config, tick, tap } = duel({ engravings: ['crimson'] }, marks)
    player.hp = hp
    tap()
    expect(player.hp).toBe(hp + heal)
    tick({}, config.weapons.sword.attack.activeFrames)
    expect(player.action?.phase).toBe('recovery')
    expect(phaseFrames(player.action!, config)).toBe(recovery)
  },
)

test('基础猩红对法杖和远距离魔剑剑气均不吸血', () => {
  const staff = duel({ weapon: 'staff', engravings: ['crimson'] }, 4)
  staff.player.hp = 30
  staff.tap()
  expect(staff.player.hp).toBe(30)
  expect(staff.enemy.hp).toBeLessThan(600)
  const sword = duel({ engravings: ['crimson'] }, 4, 80)
  sword.player.hp = 30
  sword.charge(27)
  expect(sword.player.hp).toBe(30)
  expect(sword.enemy.hp).toBeLessThan(600)
})

test('基础碎甲命中倒地首领返还一半耗精，且只加速下一次实际蓄力', () => {
  const { enemy, player, charge, tap, finish, tick } = duel({ engravings: ['sunder'] })
  enemy.action = { phase: 'vulnerable', elapsed: 0 }
  enemy.posture = 0
  charge(27)
  expect(player.stamina).toBe(85)
  finish()
  tap()
  finish()
  charge(21, { x: 0, y: 180 })
  expect(player.stamina).toBe(55)
  finish()
  tick({ attackPressed: true, attackHeld: true })
  tick({ attackHeld: true }, 20)
  tick({ attackReleased: true })
  expect(player.action?.kind).toBe('attack')
})

test('幻影夺舍的双残影分别复制魔法，精准闪避结束可立即再滚', () => {
  const { enemy, player, events, preciseDodge, tick } = duel({ engravings: ['shadow'], mutations: ['shadow'] })
  preciseDodge()
  tick({}, 12)
  tick({ dodge: true, move: { x: -1, y: 0 } })
  expect(player.action?.kind).toBe('dodge')
  tick({}, 12)
  expect(enemy.mark?.spell).toBe('fire')
  expect(enemy.hp).toBe(591)
  tick({}, 22)
  expect(events.filter((event) => event === 'shadow')).toHaveLength(2)
  expect(enemy.hp).toBe(582)
  expect(enemy.mark).toMatchObject({ spell: 'fire' })
})

test('幻影夺舍的普通闪避结束后禁止连滚 30 帧', () => {
  const { player, events, tick } = duel({ engravings: ['shadow'], mutations: ['shadow'] })
  tick({ dodge: true })
  tick({}, 15)
  tick({ dodge: true })
  expect(player.action).toBeNull()
  expect(player.stamina).toBe(78)
  tick({}, 29)
  tick({ dodge: true })
  expect(player.action?.kind).toBe('dodge')
  expect(events).not.toContain('shadow')
})

test('禁咒回响禁止站桩读条，完美弹反后瞬发并两段削架势', () => {
  const { state, enemy, player, events, tick, windup, config } = duel({ engravings: ['echo'], mutations: ['echo'] })
  tick({ magic: true })
  expect(player.action).toBeNull()
  expect(player.mp).toBe(60)
  expect(state.notice?.text).toContain('需要瞬时咏唱')
  windup('arc')
  tick({ parry: true })
  config.debug.enemyPaused = true
  tick({ magic: true })
  tick({}, 33)
  expect(enemy.posture).toBe(110)
  tick({}, 19)
  expect(enemy.posture).toBe(100)
  expect(events.filter((event) => event === 'echo')).toHaveLength(2)
})

test('魔力过载瞬发返半蓝且 15 帧后可接普攻，实际命中不反噬', () => {
  const { player, enemy, tick } = duel({ engravings: ['mana'], mutations: ['mana'] })
  player.instantFrames = 150
  tick({ magic: true })
  expect(player.mp).toBe(50)
  tick({}, 14)
  expect(player.action?.kind).toBe('magic')
  tick({ attackPressed: true })
  expect(player.action?.kind).toBe('attack')
  expect(enemy.mark?.spell).toBe('fire')
  expect(player.hp).toBe(100)
})

test.each([true, false])('魔力过载的主动魔法落空只反噬一次（瞬发=%s），最低保留 1 HP', (instant) => {
  const { state, player, enemy, tick } = duel({ engravings: ['mana'], mutations: ['mana'] })
  player.hp = instant ? 30 : 6
  if (instant) player.instantFrames = 150
  tick({ magic: true, aim: { x: 0, y: 180 } })
  tick({}, 60)
  expect(state.notice?.text).toContain('落空反噬')
  expect(enemy.hp).toBe(600)
  expect(player.hp).toBe(instant ? 22 : 1)
  tick({}, 90)
  expect(player.hp).toBe(instant ? 22 : 1)
})

const elements = [
  ['fire', 'fireBurst'], ['frost', 'frostShatter'], ['lightning', 'lightningStrike'],
] as const

test.each(elements)('劫雷共鸣弹反直接终结 %s 印记', (spell, event) => {
  const { player, enemy, events, mark, tick, windup } = duel({ engravings: ['thunder'], mutations: ['thunder'] })
  player.mp = 0
  mark(spell)
  windup('arc')
  tick({ parry: true })
  expect(enemy.mark).toBeNull()
  expect(player.mp).toBe(26)
  expect(events.filter((kind) => kind === event)).toHaveLength(spell === 'lightning' ? 2 : 1)
  expect(enemy.hp).toBe(spell === 'fire' ? 563 : spell === 'lightning' ? 545 : 587)
  expect(enemy.posture).toBe(spell === 'frost' ? 55 : 91)
})

test.each(['sword', 'staff'] as const)('劫雷共鸣的 %s 普攻禁回魔，聚魔也不能绕过，蓄力仍回魔', (weapon) => {
  const { player, tap, finish, charge } = duel({ weapon, engravings: ['thunder', 'mana'], mutations: ['thunder'] })
  player.mp = 0
  tap()
  expect(player.mp).toBe(0)
  finish()
  charge(30)
  expect(player.mp).toBe(weapon === 'sword' ? 26 : 14)
})

test.each([false, true])('雷鸣异化=%s，带雷鸣连弹三发保留完整星屑节拍', (mutated) => {
  const { enemy, events, player, tick, windup, mark } = duel({
    weapon: 'staff', engravings: ['thunder'], mutations: mutated ? ['thunder'] : [],
  }, 0, 46)
  windup('volley')
  tick({}, 6)
  for (let shot = 0; shot < 3; shot++) {
    if (mutated) mark('frost')
    tick({ parry: true })
    if (shot < 2) tick({}, 18)
  }
  tick({}, 8)
  expect(events.filter((kind) => kind === 'parry')).toHaveLength(3)
  expect(events.filter((kind) => kind === 'reflection')).toHaveLength(3)
  expect(player.hp).toBe(100)
  expect(enemy.posture).toBeCloseTo(mutated ? 39.25 : 66.25)
})

test('血祭契约封禁血瓶，零魔力可血换瞬发，法杖和烈焰引爆分别吸血', () => {
  const { state, player, enemy, tick, tap } = duel({ weapon: 'staff', engravings: ['crimson'], mutations: ['crimson'] })
  player.hp = 20
  player.mp = 0
  expect(player.potions).toBe(0)
  tick({ potion: true })
  expect(state.notice?.text).toContain('血瓶已封禁')
  expect(player.action).toBeNull()
  player.instantFrames = 150
  tick({ magic: true })
  expect(player.hp).toBe(15)
  expect(player.mp).toBe(0)
  tick({}, 26)
  expect(enemy.mark?.spell).toBe('fire')
  expect(player.hp).toBe(15)
  tap()
  expect(player.hp).toBe(21)
  expect(enemy.mark).toBeNull()
})

test('血祭契约吸血覆盖粉碎和落雷，生命支出最低留 1 HP', () => {
  const { player, mark, charge, finish, windup, tick } = duel({ engravings: ['crimson'], mutations: ['crimson'] })
  player.hp = 20
  mark('frost')
  charge(27)
  expect(player.hp).toBe(26)
  finish()
  mark('lightning')
  windup('arc')
  tick({ parry: true })
  expect(player.hp).toBe(29)
  player.hp = 3
  tick({ magic: true })
  expect(player.hp).toBe(1)
})

test('F1 切换血祭契约封存未喝血瓶，回基础态恢复原有数量', () => {
  const { state, player, tick } = duel({ engravings: ['crimson'] })
  player.potions = 1
  tick({ potion: true })
  setBuild(state, { ...state.build, mutations: ['crimson'] })
  expect(player.action).toBeNull()
  expect(player.potions).toBe(0)
  setBuild(state, { ...state.build, mutations: [] })
  expect(player.potions).toBe(1)
})

test.each(elements)('崩魂重压缩短长按并强效终结 %s 印记', (spell, event) => {
  const { enemy, events, mark, charge } = duel({ engravings: ['sunder'], mutations: ['sunder'] })
  mark(spell)
  charge(21)
  expect(enemy.mark).toBeNull()
  expect(events).toContain(event)
  expect(enemy.hp).toBeCloseTo(spell === 'fire' ? 537.6 : spell === 'lightning' ? 540.9 : 564)
  expect(enemy.posture).toBeCloseTo(spell === 'frost' ? 56.4 : spell === 'lightning' ? 84 : 96)
})

test('崩魂重压长按和蓄力动作承伤 1.5 倍，普攻仍可受击且后摇禁止取消', () => {
  const { player, config, tick, windup, finish, tap } = duel({ engravings: ['sunder'], mutations: ['sunder'] })
  windup('arc')
  tick({ attackPressed: true, attackHeld: true })
  expect(player.hp).toBe(73)
  config.debug.enemyPaused = true
  tick({ attackHeld: true }, 20)
  tick({ attackReleased: true })
  expect(player.action?.kind).toBe('charge')
  windup('arc')
  tick()
  expect(player.hp).toBe(46)
  config.debug.enemyPaused = true
  finish()
  tap()
  tick({}, 14)
  expect(player.action?.phase).toBe('recovery')
  windup('arc')
  tick({ parry: true })
  expect(player.action?.kind).toBe('attack')
  expect(player.hp).toBe(28)
})

const burstTrials = [
  { weapon: 'sword', spell: 'fire', engravings: ['echo', 'mana', 'sunder'], mutated: true, moves: ['magic', 'charge', 'charge', 'attack'] },
  { weapon: 'sword', spell: 'fire', engravings: ['echo', 'mana', 'crimson'], mutated: true, moves: ['magic', 'attack'] },
  { weapon: 'sword', spell: 'fire', engravings: ['sunder', 'mana', 'crimson'], mutated: true, moves: ['charge'] },
  { weapon: 'staff', spell: 'lightning', engravings: ['echo', 'mana', 'thunder'], mutated: true, moves: ['magic', 'charge', 'charge', 'attack'] },
  { weapon: 'sword', spell: 'fire', engravings: ['echo', 'mana', 'sunder'], mutated: false, moves: ['magic', 'charge', 'charge', 'attack'] },
] as const

test.each(burstTrials)('$weapon / $engravings 异化=$mutated 在 12 死痕的一次倒地内最多打掉 45% 总生命', (trial) => {
  const { weapon, spell, engravings, mutated, moves } = trial
  const { config, enemy, player, tick } = duel({ weapon, spell, engravings, mutations: mutated ? engravings : [] }, 12, 28)
  enemy.action = { phase: 'vulnerable', elapsed: 0 }
  enemy.posture = 0
  player.instantFrames = 150
  let next = 0
  for (let frame = 0; frame < 200 && enemy.action.phase === 'vulnerable'; frame++) {
    const action = player.action
    if (!action) {
      const move = moves[Math.min(next++, moves.length - 1)]
      tick(move === 'magic' ? { magic: true } : { attackPressed: true, attackHeld: move === 'charge' })
    } else if (action.kind === 'attack' && action.release === null) {
      tick(action.frame >= action.holdFrames ? { attackReleased: true } : { attackHeld: true })
    } else {
      tick()
    }
  }
  const damage = config.enemy.maxHp - enemy.hp
  expect(damage).toBeGreaterThan(100)
  expect(damage).toBeLessThanOrEqual(270)
})
