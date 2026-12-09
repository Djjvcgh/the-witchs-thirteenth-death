import { expect, test } from 'vitest'
import type { EngravingId, WeaponId } from '../src/game/config/arsenal'
import type { BossMove } from '../src/game/config/boss'
import { createConfig } from '../src/game/config/combat'
import { createCombat, jumpToBossPhaseTwo, stepCombat } from '../src/game/core/combat'
import type { CombatInput, CombatState } from '../src/game/core/combat'
import { angleTo } from '../src/game/core/geometry'

function duel(id?: EngravingId, mutated = false, weapon: WeaponId = 'sword', marks = 0) {
  const config = createConfig()
  config.debug.enemyPaused = true
  config.stamina.regenPerSecond = 0
  for (const impact of Object.values(config.impact)) {
    impact.hitstopFrames = 0
    impact.knockbackDistance = 0
  }
  const state = createCombat(config, { weapon, spell: 'fire', engravings: id ? [id] : [], mutations: id && mutated ? [id] : [] }, undefined, marks)
  const { enemy, player } = state
  const tick = (input: Partial<CombatInput> = {}, frames = 1) => {
    for (let frame = 0; frame < frames; frame++) stepCombat(state, { aim: enemy.position, move: { x: 0, y: 0 }, ...input }, config)
  }
  const windup = (move: BossMove, before = 1) => {
    config.debug.enemyPaused = false
    enemy.action = { phase: 'windup', move, elapsed: config.enemy.moves[move].windupFrames - before, facing: angleTo(enemy.position, player.position, 0), contacted: false }
  }
  const tap = () => {
    tick({ attackPressed: true, attackReleased: true })
    tick({}, config.weapons.sword.attack.windupFrames)
  }
  const enterPhaseTwo = () => {
    jumpToBossPhaseTwo(state, config)
    tick({}, config.enemy.phaseTwo.transitionFrames)
  }
  return { config, state, enemy, player, tick, windup, tap, enterPhaseTwo }
}

test.each([false, true])('雷鸣异化=%s，无印记时保留基础电击、削架势与弹反耗精', (mutated) => {
  const hit = duel('thunder', mutated, 'staff')
  hit.windup('arc')
  hit.tick({ parry: true })
  expect(hit.enemy.hp).toBe(hit.config.enemy.maxHp - 13)
  expect(hit.enemy.posture).toBe(hit.config.enemy.maxPosture - 69)
  expect(hit.player.hp).toBe(100)
  expect(hit.player.stamina).toBe(100)

  const miss = duel('thunder', mutated, 'staff')
  miss.tick({ parry: true })
  miss.tick({}, miss.config.weapons.staff.parry.activeFrames)
  expect(miss.player.stamina).toBe(82)
})

test.each([false, true])('残影异化=%s，精准闪避后的实际延迟伤害和魔法复制', (mutated) => {
  const { tick, windup, enemy, player, config } = duel('shadow', mutated)
  windup('arc', 4)
  tick({ dodge: true })
  tick({}, 3)
  expect(player.hp).toBe(100)
  expect(player.stamina).toBe(78)
  config.debug.enemyPaused = true
  tick({}, 24)
  expect(enemy.hp).toBe(config.enemy.maxHp)
  tick()
  expect(enemy.hp).toBe(config.enemy.maxHp - (mutated ? 9 : 17))
  expect(enemy.mark?.spell).toBe(mutated ? 'fire' : undefined)
  tick({}, 21)
  expect(enemy.hp).toBe(config.enemy.maxHp - (mutated ? 18 : 17))
})

test.each([false, true])('猩红异化=%s，近战回血、血瓶代价和侵蚀后的血上限', (mutated) => {
  const { tap, tick, player, config } = duel('crimson', mutated, 'sword', 12)
  player.hp = 44
  tap()
  expect(player.hp).toBe(mutated ? 47 : 48)
  tick({}, 30)
  player.hp = 10
  tick({ potion: true })
  tick({}, config.potion.windupFrames)
  expect(player.hp).toBeCloseTo(mutated ? 10 : 29.76)
  expect(player.potions).toBe(mutated ? 0 : 1)

  const staff = duel('crimson', mutated, 'staff')
  staff.player.hp = 44
  staff.tick({ attackPressed: true, attackReleased: true })
  staff.tick({}, 30)
  expect(staff.enemy.hp).toBe(staff.config.enemy.maxHp - 9)
  expect(staff.player.hp).toBe(mutated ? 47 : 44)
})

test.each([false, true])('聚魔异化=%s，实测武器回魔、施法耗魔、弹反回魔底线', (mutated) => {
  const { tap, tick, player } = duel('mana', mutated)
  player.mp = 0
  tap()
  expect(player.mp).toBe(22)
  tick({}, 30)
  player.mp = 60
  player.instantFrames = 30
  tick({ magic: true })
  expect(player.mp).toBe(mutated ? 50 : 40)

  const parry = duel('mana', mutated, 'staff')
  parry.player.mp = 0
  parry.config.weapons.staff.parry.mpGain = 0
  parry.windup('arc')
  parry.tick({ parry: true })
  expect(parry.player.mp).toBe(14)
})

test.each([false, true])('回响异化=%s，延迟爆炸逐段造成伤害', (mutated) => {
  const { tick, player, enemy, config } = duel('echo', mutated)
  player.instantFrames = 30
  tick({ magic: true })
  tick({}, 26)
  expect(player.action).toBeNull()
  expect(enemy.hp).toBe(config.enemy.maxHp - 19)
  tick({}, 7)
  expect(enemy.hp).toBe(config.enemy.maxHp - (mutated ? 31 : 37))
  tick({}, 19)
  expect(enemy.hp).toBe(config.enemy.maxHp - (mutated ? 43 : 37))
  expect(player.action).toBeNull()
})

test.each([false, true])('碎甲异化=%s，蓄力按不同门槛出招并保留基础削架势', (mutated) => {
  const { tick, player, enemy, config } = duel('sunder', mutated)
  tick({ attackPressed: true, attackHeld: true })
  tick({ attackHeld: true }, (mutated ? 21 : config.weapons.sword.charge.holdFrames) - 1)
  tick({ attackReleased: true })
  expect(player.stamina).toBe(70)
  tick({}, 15)
  expect(enemy.posture).toBe(config.enemy.maxPosture - 64)
})

test('恰好半血留在一阶段，实际命中跌破半血才切换且清除旧招', () => {
  const { state, enemy, player, tick, tap, windup, config } = duel()
  enemy.hp = 300
  tick()
  expect(enemy.stage).toBe(1)
  windup('chant', 8)
  tap()
  expect(enemy.hp).toBe(282)
  expect(enemy.stage).toBe(2)
  expect(enemy.action.phase).toBe('transition')
  tick({}, config.enemy.phaseTwo.transitionFrames)
  expect(enemy.action.phase).toBe('idle')
  expect(player.hp).toBe(100)
  expect(state.threats).toHaveLength(0)
})

test('过量伤害仍进入二阶段，转阶段期间无法跳过，结束后可以击败', () => {
  const { enemy, config, tick, tap } = duel()
  config.weapons.sword.attack.damage = 1000
  tap()
  expect(enemy.hp).toBe(1)
  expect(enemy.action.phase).toBe('transition')
  tick({}, 24)
  tap()
  expect(enemy.hp).toBe(1)
  tick({}, config.enemy.phaseTwo.transitionFrames)
  tap()
  expect(enemy.hp).toBe(0)
})

test('F1 跳转与自然转阶段共享规则，并清除在途星屑', () => {
  const { state, enemy, config, player, tick, windup } = duel()
  windup('volley')
  tick()
  expect(state.projectiles.some(({ kind }) => kind === 'boss')).toBe(true)
  jumpToBossPhaseTwo(state, config)
  expect(enemy).toMatchObject({ hp: 299, stage: 2, action: { phase: 'transition', elapsed: 0 } })
  expect(state.projectiles).toHaveLength(0)
  tick({}, 3)
  jumpToBossPhaseTwo(state, config)
  expect(enemy.action.elapsed).toBe(3)
  tick({}, config.enemy.phaseTwo.transitionFrames - 3)
  expect(enemy.action.phase).toBe('idle')
  expect(player.hp).toBe(100)
})

test.each(['arc', 'dash'] as const)('二阶段 %s 的残影有独立延迟，命中一次后消散', (move) => {
  const { state, config, tick, windup, player, enterPhaseTwo } = duel()
  enterPhaseTwo()
  windup(move)
  tick({}, 1 + config.enemy.moves[move].activeFrames)
  const hp = player.hp
  expect(hp).toBe(100 - config.enemy.moves[move].damage)
  expect(state.threats).toMatchObject([{ kind: 'shadow', remaining: 28 }])
  tick({}, 27)
  expect(player.hp).toBe(hp)
  tick()
  expect(player.hp).toBe(hp - 12)
  expect(state.threats).toHaveLength(0)
})

test('闪避能穿过绯红残影，屏障无法弹反它', () => {
  for (const dodge of [false, true]) {
    const { windup, enterPhaseTwo, tick, player, config } = duel(undefined, false, 'staff')
    enterPhaseTwo()
    windup('arc')
    tick({}, config.enemy.moves.arc.activeFrames + 25)
    tick(dodge ? { dodge: true } : { parry: true })
    tick({}, 3)
    expect(player.hp).toBe(dodge ? 82 : 70)
  }
})

test('二阶段星屑三连后接绯红延迟重击，弹反其中一发也保留连击', () => {
  const { enemy, player, tick, windup, enterPhaseTwo } = duel(undefined, false, 'staff')
  enterPhaseTwo()
  windup('volley')
  tick({}, 40)
  expect(enemy.action).toMatchObject({ phase: 'windup', move: 'cleave', combo: true, elapsed: 0 })
  tick({}, 47)
  expect(player.hp).toBe(58)
  tick({ parry: true })
  expect(player.hp).toBe(26)
  expect(enemy.action).toMatchObject({ phase: 'impact', move: 'cleave' })

  const defense = duel(undefined, false, 'staff')
  defense.enterPhaseTwo()
  defense.windup('volley')
  defense.tick({}, 3)
  defense.tick({ parry: true })
  defense.tick({}, 2)
  expect(defense.player.hp).toBe(100)
  expect(defense.enemy.action).toMatchObject({ phase: 'impact', move: 'volley' })
  defense.tick({}, 34)
  expect(defense.enemy.action).toMatchObject({ phase: 'windup', move: 'cleave', combo: true, elapsed: 0 })
  defense.tick({}, 7)
  expect(defense.player.hp).toBe(72)
})

test('禁忌咏唱只生成一片侵蚀地面，定期伤害范围内玩家，出圈和到期停止伤害', () => {
  const { config, state, player, windup, tick, enterPhaseTwo } = duel()
  enterPhaseTwo()
  windup('chant')
  tick()
  const inside = player.position
  expect(player.hp).toBe(68)
  expect(state.threats).toMatchObject([{ kind: 'zone', remaining: 210 }])
  tick({}, 36)
  expect(player.hp).toBe(62)
  player.position = { ...inside, x: inside.x - 180 }
  tick({}, 36)
  expect(player.hp).toBe(62)
  player.position = inside
  tick({}, 36)
  expect(player.hp).toBe(56)
  player.position = { ...inside, x: inside.x - 180 }
  config.enemy.idleFrames = 180
  config.enemy.pressureIdleFrames = 180
  tick({}, 102)
  expect(state.threats).toHaveLength(0)
})

test.each([
  [0, 'arc', 5], [0, 'dash', 5], [0, 'volley', 7], [0, 'cleave', 3], [0, 'chant', 3],
  [12, 'arc', 2], [12, 'dash', 2], [12, 'volley', 3], [12, 'cleave', 1], [12, 'chant', 1],
] as const)('%i 层死痕能吃下 %s 的 %i 次命中后仍存活', (marks, move, survivable) => {
  const { state, config, player, tick, windup } = duel(undefined, false, 'sword', marks)
  config.enemy.moves.volley.shots = 1
  const hit = (combat: CombatState) => {
    windup(move)
    tick({}, move === 'volley' ? 8 : 1)
    expect(combat.projectiles).toHaveLength(0)
  }
  for (let i = 0; i < survivable; i++) hit(state)
  expect(player.hp).toBeGreaterThan(0)
  hit(state)
  expect(player.hp).toBe(0)
})
