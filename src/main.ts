import './ui/style.css'
import { createConfig } from './game/config/combat'
import { createCombat, setBuild, stepCombat } from './game/core/combat'
import type { CombatEvent } from './game/core/combat'
import type { Build } from './game/core/build'
import { createFixedStep } from './game/core/fixed-step'
import { createCanvasRenderer } from './game/render/canvas'
import { createDebugPane } from './ui/debug-pane'
import { createHud } from './ui/hud'
import { bindInput } from './ui/input'
import { bindBuildScreen } from './ui/build-screen'

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id)
  if (!result) throw new Error(`缺少界面元素 ${id}`)
  return result as T
}

const canvas = element<HTMLCanvasElement>('arena')
const stage = element('stage')
const pane = element('debug-pane')
const toggle = element<HTMLButtonElement>('debug-toggle')
const opening = element('build-screen')
const battlefield = element('battlefield')
const actions = element('battle-actions')
const controls = element('controls')
const result = element('battle-result')
const resultTitle = element('result-title')
const config = createConfig()
const renderer = createCanvasRenderer(canvas, stage)
const input = bindInput(canvas, renderer.toWorld)
const updateHud = createHud({
  status: element('status'), overlay: element('state-overlay'), view: element('view-size'), potions: element('potions'), instant: element('instant-cast'),
  weapon: element('equipped-weapon'), spell: element('equipped-spell'), slots: element('equipped-engravings'), mark: element('boss-mark'),
})
let combat = createCombat(config)
let fighting = false
let previousFrame: number | undefined
const effects: CombatEvent[] = []
const simulation = createFixedStep(() => {
  stepCombat(combat, input.sample(), config)
  effects.push(...combat.events)
})

function resetClock() {
  previousFrame = undefined
  simulation.reset()
  input.clear()
  effects.length = 0
}

function draw(elapsedSeconds: number, snapCamera = false) {
  renderer.draw(combat, config, effects, elapsedSeconds, snapCamera)
  effects.length = 0
  updateHud(combat, config, renderer.viewLabel())
  if (result.hidden && (combat.enemy.hp === 0 || combat.player.hp === 0)) {
    resultTitle.textContent = combat.enemy.hp === 0 ? '第一阶段试炼胜利' : '试炼失败'
    result.hidden = false
    resultTitle.focus({ preventScroll: true })
  }
}

const syncDebugBuild = createDebugPane(pane, config, (build) => setBuild(combat, build))
const selectOpeningBuild = bindBuildScreen(element<HTMLFormElement>('build-form'), startFight)
selectOpeningBuild(combat.build)

function startFight(build: Build) {
  combat = createCombat(config, build)
  fighting = true
  opening.hidden = true
  battlefield.hidden = false
  actions.hidden = false
  controls.hidden = false
  result.hidden = true
  syncDebugBuild(combat.build)
  resetClock()
  draw(0, true)
  canvas.focus({ preventScroll: true })
}

function openBuildScreen() {
  fighting = false
  selectOpeningBuild(combat.build)
  pane.hidden = true
  toggle.setAttribute('aria-expanded', 'false')
  opening.hidden = false
  battlefield.hidden = true
  actions.hidden = true
  controls.hidden = true
  resetClock()
  opening.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true })
}

function toggleDebug() {
  pane.hidden = !pane.hidden
  toggle.setAttribute('aria-expanded', String(!pane.hidden))
  if (pane.hidden || document.activeElement === toggle) canvas.focus({ preventScroll: true })
}

toggle.addEventListener('click', toggleDebug)
window.addEventListener('keydown', (event) => {
  if (!fighting || event.code !== 'F1') return
  event.preventDefault()
  if (!event.repeat) toggleDebug()
})
element('reset').addEventListener('click', () => startFight(combat.build))
element('retry').addEventListener('click', () => startFight(combat.build))
element('change-build').addEventListener('click', openBuildScreen)
element('result-build').addEventListener('click', openBuildScreen)
document.addEventListener('visibilitychange', resetClock)

function frame(now: number) {
  if (fighting) {
    const elapsed = previousFrame === undefined ? 0 : (now - previousFrame) / 1000
    previousFrame = now
    simulation.advance(elapsed)
    draw(elapsed)
  }
  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)
