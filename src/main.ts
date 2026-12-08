import './ui/style.css'
import { createSoundEngine } from './game/audio/sound'
import { createConfig } from './game/config/combat'
import { jumpToBossPhaseTwo, setBuild } from './game/core/combat'
import type { CombatEvent } from './game/core/combat'
import { createFixedStep } from './game/core/fixed-step'
import { Run } from './game/core/run'
import { createCanvasRenderer } from './game/render/canvas'
import { createDebugPane } from './ui/debug-pane'
import { createHud } from './ui/hud'
import { bindInput } from './ui/input'
import { bindBuildScreen, buildSummary } from './ui/build-screen'

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id)
  if (!result) throw new Error(`缺少界面元素 ${id}`)
  return result as T
}

const canvas = element<HTMLCanvasElement>('arena')
const stage = element('stage')
const pane = element('debug-pane')
const toggle = element<HTMLButtonElement>('debug-toggle')
const audioToggle = element<HTMLButtonElement>('audio-toggle')
const opening = element('build-screen')
const battlefield = element('battlefield')
const actions = element('battle-actions')
const controls = element('controls')
const result = element('battle-result')
const resultTitle = element('result-title')
const resultSeal = element('result-seal')
const retry = element('retry')
const newRun = element('new-run')
const config = createConfig()
const renderer = createCanvasRenderer(canvas, stage)
const sound = createSoundEngine()
const input = bindInput(canvas, renderer.toWorld)
const updateHud = createHud({
  status: element('status'), overlay: element('state-overlay'), view: element('view-size'), potions: element('potions'), instant: element('instant-cast'),
  weapon: element('equipped-weapon'), spell: element('equipped-spell'), slots: element('equipped-engravings'), mark: element('boss-mark'),
  deathMarks: element('death-marks'), damageBonus: element('damage-bonus'), bossStage: element('boss-stage'),
  threats: element('boss-threats'), potionVials: element('potion-vials'),
})
const run = new Run(config)
let previousFrame: number | undefined
const effects: CombatEvent[] = []
const simulation = createFixedStep(() => {
  if (run.screen.kind !== 'battle') return
  run.step(input.sample())
  effects.push(...run.combat.events)
})

function syncAudioButton() {
  const muted = sound.isMuted()
  audioToggle.textContent = muted ? '音效 关' : '音效 开'
  audioToggle.setAttribute('aria-pressed', String(muted))
}
syncAudioButton()

function unlockAudioOnce() {
  sound.unlock()
}
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true })
window.addEventListener('keydown', unlockAudioOnce, { passive: true })
audioToggle.addEventListener('click', () => {
  sound.toggleMute()
  syncAudioButton()
})

function resetClock() {
  previousFrame = undefined
  simulation.reset()
  input.clear()
  effects.length = 0
}

function draw(elapsedSeconds: number, snapCamera = false) {
  renderer.draw(run.combat, config, effects, elapsedSeconds, snapCamera)
  sound.sync(run.combat, config, effects)
  effects.length = 0
  updateHud(run.combat, config, renderer.viewLabel())
}

const syncDebug = createDebugPane(pane, config, {
  changeBuild: (build) => setBuild(run.combat, build),
  setMarks: (marks) => run.practiceMarks(marks),
  jumpToPhaseTwo: () => jumpToBossPhaseTwo(run.combat, config),
})
const selectBuild = bindBuildScreen(element<HTMLFormElement>('build-form'), config, (loadout, engraving, replace) => {
  sound.unlock()
  sound.playUiClick()
  if (run.screen.kind === 'opening' && engraving) run.start({ ...loadout, engravings: [engraving] })
  else if (!run.evolve(loadout, engraving, replace)) return
  showBattle()
})
selectBuild(run.combat.build, 0)

function showBattle() {
  opening.hidden = true
  battlefield.hidden = false
  actions.hidden = false
  controls.hidden = false
  result.hidden = true
  delete result.dataset.outcome
  syncDebug(run.combat.build, run.combat.deathMarks)
  resetClock()
  sound.resetSnapshot(run.combat, config)
  draw(0, true)
  canvas.focus({ preventScroll: true })
}

function closeDebug() {
  pane.hidden = true
  toggle.setAttribute('aria-expanded', 'false')
}

function openBuildScreen() {
  const evolutions = run.screen.kind === 'evolution' ? run.screen.choices : undefined
  selectBuild(run.combat.build, run.combat.deathMarks, evolutions)
  closeDebug()
  opening.hidden = false
  battlefield.hidden = true
  actions.hidden = true
  controls.hidden = true
  resetClock()
  const target = evolutions ? '#evolution-options input' : '#weapon-options input:checked'
  opening.querySelector<HTMLInputElement>(target)?.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function showResult() {
  const collapse = run.screen.kind === 'collapse'
  closeDebug()
  actions.hidden = true
  result.dataset.outcome = collapse ? 'collapse' : 'victory'
  resultSeal.textContent = collapse ? '✦ 第十三次轮回崩坏 ✦' : '✦ 试炼终结 · 破晓刻痕 ✦'
  resultTitle.textContent = collapse ? '第十三次死亡 · 轮回崩坏' : '十二刻痕的魔女 · 胜利'
  element('result-deaths').textContent = `本轮死亡 ${run.deaths} 次`
  element('result-build').textContent = buildSummary(run.combat.build)
  newRun.textContent = collapse ? '确认并重新选配' : '开启新轮回'
  retry.hidden = collapse
  result.hidden = false
  sound.playOutcome(collapse ? 'collapse' : 'victory')
  resultTitle.focus({ preventScroll: true })
  resetClock()
}

function showOutcome() {
  if (run.screen.kind === 'evolution') openBuildScreen()
  if (run.screen.kind === 'victory' || run.screen.kind === 'collapse') showResult()
}

function toggleDebug() {
  pane.hidden = !pane.hidden
  toggle.setAttribute('aria-expanded', String(!pane.hidden))
  if (pane.hidden || document.activeElement === toggle) canvas.focus({ preventScroll: true })
}

toggle.addEventListener('click', () => {
  sound.playUiClick()
  toggleDebug()
})
window.addEventListener('keydown', (event) => {
  if (run.screen.kind !== 'battle' || event.code !== 'F1') return
  event.preventDefault()
  if (!event.repeat) toggleDebug()
})
function retryBattle() {
  sound.playUiClick()
  run.retry()
  showBattle()
}
element('reset').addEventListener('click', retryBattle)
retry.addEventListener('click', retryBattle)
newRun.addEventListener('click', () => {
  sound.playUiClick()
  run.reset()
  openBuildScreen()
})
document.addEventListener('visibilitychange', resetClock)

function frame(now: number) {
  if (run.screen.kind === 'battle') {
    const elapsed = previousFrame === undefined ? 0 : (now - previousFrame) / 1000
    previousFrame = now
    simulation.advance(elapsed)
    draw(elapsed)
    showOutcome()
  }
  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)
