import { ENGRAVING_SLOTS, engravings } from '../config/arsenal'
import type { EngravingId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'
import { EVOLUTION_CHOICES, MAX_DEATH_MARKS } from '../config/run'
import { defaultBuild } from './build'
import type { Build } from './build'
import { createCombat, setDeathMarks, stepCombat } from './combat'
import type { CombatInput } from './combat'

export type Evolution = { id: EngravingId; kind: 'new' | 'mutation' }
type Screen = { kind: 'opening' | 'battle' | 'victory' | 'collapse' }
  | { kind: 'evolution'; choices: readonly Evolution[] }

const engravingIds = Object.keys(engravings) as EngravingId[]

function rollEvolutions(build: Build, random: () => number): Evolution[] {
  const pool = engravingIds.filter((id) => !build.mutations?.includes(id))
  const choices: Evolution[] = []
  while (choices.length < EVOLUTION_CHOICES) {
    const [id] = pool.splice(Math.floor(random() * pool.length), 1)
    choices.push({ id, kind: build.engravings.includes(id) ? 'mutation' : 'new' })
  }
  return choices
}

export class Run {
  combat
  screen: Screen = { kind: 'opening' }
  deaths = 0

  constructor(private config: GameConfig, private random = Math.random) {
    this.combat = createCombat(config)
  }

  start(build: Build) {
    if (this.screen.kind !== 'opening') return
    this.enterBattle({ ...build, mutations: [], engravings: [build.engravings[0] ?? defaultBuild.engravings[0]] }, 0)
  }

  step(input: CombatInput) {
    if (this.screen.kind !== 'battle') return
    const { combat, config } = this
    stepCombat(combat, input, config)
    if (combat.player.hp === 0) {
      this.deaths++
      if (combat.deathMarks === MAX_DEATH_MARKS && !config.debug.keepAtDeathCap) {
        this.screen = { kind: 'collapse' }
      } else {
        combat.deathMarks = Math.min(MAX_DEATH_MARKS, combat.deathMarks + 1)
        this.screen = { kind: 'evolution', choices: rollEvolutions(combat.build, this.random) }
      }
    } else if (combat.enemy.hp === 0) {
      this.screen = { kind: 'victory' }
    }
  }

  evolve({ weapon, spell }: Pick<Build, 'weapon' | 'spell'>, selection: EngravingId | null, replace?: EngravingId) {
    if (this.screen.kind !== 'evolution') return false
    const { combat } = this
    const chosen = this.screen.choices.find(({ id }) => id === selection)
    const build = { ...combat.build, weapon, spell }
    if (chosen?.kind === 'mutation') {
      build.mutations = [...(build.mutations ?? []), chosen.id]
    } else if (chosen) {
      if (build.engravings.length < ENGRAVING_SLOTS) {
        build.engravings = [...build.engravings, chosen.id]
      } else {
        if (!replace || !build.engravings.includes(replace)) return false
        build.engravings = build.engravings.map((id) => id === replace ? chosen.id : id)
      }
    } else if (selection !== null) {
      return false
    }
    this.enterBattle(build, combat.deathMarks)
    return true
  }

  retry() {
    if (this.screen.kind === 'battle' || this.screen.kind === 'victory') this.enterBattle(this.combat.build, this.combat.deathMarks)
  }

  practiceMarks(marks: number) {
    if (this.screen.kind !== 'battle') return
    setDeathMarks(this.combat, marks, this.config)
    this.deaths = this.combat.deathMarks
  }

  reset() {
    if (this.screen.kind !== 'collapse' && this.screen.kind !== 'victory') return
    this.combat = createCombat(this.config)
    this.screen = { kind: 'opening' }
    this.deaths = 0
  }

  private enterBattle(build: Build, marks: number) {
    this.combat = createCombat(this.config, build, undefined, marks)
    this.screen = { kind: 'battle' }
  }
}
