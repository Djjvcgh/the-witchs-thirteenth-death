import './ui/style.css'
import { createConfig } from './game/config/combat'
import { createCombat, stepCombat } from './game/core/combat'
import type { CombatEvent } from './game/core/combat'
import { createFixedStep } from './game/core/fixed-step'
import { createCanvasRenderer } from './game/render/canvas'
import { createDebugPane } from './ui/debug-pane'
import { createHud } from './ui/hud'
import { bindInput } from './ui/input'

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id)
  if (!result) throw new Error(`缺少界面元素 ${id}`)
  return result as T
}

const canvas = element<HTMLCanvasElement>('arena')
const stage = element('stage')
const pane = element('debug-pane')
const toggle = element<HTMLButtonElement>('debug-toggle')
const config = createConfig()
const renderer = createCanvasRenderer(canvas, stage)
const input = bindInput(canvas, renderer.toWorld)
const updateHud = createHud(element('status'), element('state-overlay'), element('view-size'), element('potions'), element('instant-cast'))
let combat = createCombat(config)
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
}

createDebugPane(pane, config)

function toggleDebug() {
  pane.hidden = !pane.hidden
  toggle.setAttribute('aria-expanded', String(!pane.hidden))
  if (pane.hidden || document.activeElement === toggle) canvas.focus({ preventScroll: true })
}

toggle.addEventListener('click', toggleDebug)
window.addEventListener('keydown', (event) => {
  if (event.code !== 'F1') return
  event.preventDefault()
  if (!event.repeat) toggleDebug()
})
element('reset').addEventListener('click', () => {
  combat = createCombat(config)
  resetClock()
  draw(0, true)
  canvas.focus({ preventScroll: true })
})
document.addEventListener('visibilitychange', resetClock)

function frame(now: number) {
  const elapsed = previousFrame === undefined ? 0 : (now - previousFrame) / 1000
  previousFrame = now
  simulation.advance(elapsed)
  draw(elapsed)
  requestAnimationFrame(frame)
}

draw(0, true)
requestAnimationFrame(frame)
