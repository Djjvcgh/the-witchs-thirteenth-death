import { spells, weapons } from '../game/config/arsenal'
import type { GameConfig } from '../game/config/combat'
import { rooms, worldRules } from '../game/config/world'
import type { RoomId } from '../game/config/world'
import { newSave, serializeSave } from '../game/core/save-data'
import { WorldState } from '../game/core/world-state'
import type { WorldInput } from '../game/core/world-state'
import type { createCanvasRenderer } from '../game/render/canvas'
import { createLocalSave } from '../game/storage/local-save'
import { createWorldDebugPane } from './debug-pane'

type Elements = {
  start: HTMLButtonElement
  resume: HTMLButtonElement
  restart: HTMLButtonElement
  savedRoom: HTMLElement
  banner: HTMLElement
  prompt: HTMLElement
  promptLabel: HTMLElement
  notice: HTMLElement
  resources: HTMLElement
  view: HTMLElement
  debug: HTMLElement
}

function setText(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text
}

export function mountExplorationUi() {
  document.getElementById('audio-toggle')?.insertAdjacentHTML('afterend',
    '<button id="return-title" class="audio-btn" type="button" hidden>返回标题</button>')
  document.getElementById('build-screen')?.insertAdjacentHTML('beforebegin', `
    <section class="title-screen build-screen" id="title-screen" aria-label="选择游戏模式">
      <div class="title-modes">
        <article class="title-mode">
          <h2>踏入圣堂</h2>
          <p>箱庭探索</p>
          <p id="saved-room" hidden></p>
          <div class="actions">
            <button id="start-exploration" type="button">踏入圣堂</button>
            <button id="continue-exploration" type="button" hidden>继续探索</button>
            <button id="restart-exploration" type="button" hidden>重新开始</button>
          </div>
        </article>
        <article class="title-mode">
          <h2>旧梦演武</h2>
          <p>单 Boss 速战</p>
          <div class="actions"><button id="start-practice" type="button">选择构筑</button></div>
        </article>
      </div>
    </section>`)
  document.getElementById('stage')?.insertAdjacentHTML('beforebegin',
    '<div id="world-resources" class="world-resources" hidden aria-label="探索资源"></div>')
  document.getElementById('arena')?.insertAdjacentHTML('afterend', `
    <div id="room-banner" class="room-banner" role="status" hidden></div>
    <div id="world-prompt" class="world-prompt" hidden><kbd>F</kbd> <span id="world-prompt-label"></span></div>`)
  document.getElementById('instant-cast')?.insertAdjacentHTML('afterend',
    '<span id="world-notice" role="status" hidden></span>')
  document.getElementById('debug-pane')?.insertAdjacentHTML('afterbegin',
    '<div id="combat-debug"></div><div id="world-debug" hidden></div>')
  document.querySelector('#controls .legend')?.insertAdjacentHTML('beforebegin',
    '<span id="world-control" hidden><kbd>F</kbd> 交互</span>')
}

export function createExploration(
  elements: Elements, config: GameConfig, renderer: ReturnType<typeof createCanvasRenderer>,
) {
  const storage = createLocalSave()
  const tuning = { ...worldRules }
  let saved = storage.read()
  let world: WorldState | null = null
  let lastSnapshot = ''
  let saveCountdown = tuning.autosaveFrames
  let shownRoom: RoomId | undefined
  let bannerAnimation: Animation | undefined
  let storageMessage = ''

  function persist() {
    if (!world) return
    const snapshot = world.saveData()
    const encoded = serializeSave(snapshot)
    if (encoded === lastSnapshot) return
    if (storage.write(snapshot)) {
      saved = snapshot
      lastSnapshot = encoded
      storageMessage = ''
    } else {
      storageMessage = '本地存档不可用'
    }
  }

  const debug = {
    shapes: false,
    teleport(room: RoomId) {
      if (!world) return
      world.teleport(room)
      persist()
    },
    setGrate(open: boolean) {
      if (!world) return
      world.setShortcut('chapel-grate', open)
      world.notice = { text: open ? '铁栅捷径已解锁' : '铁栅捷径已重置', frames: tuning.noticeFrames }
      persist()
    },
    clearSave() {
      if (!world) return
      if (!storage.clear()) {
        storageMessage = '无法清空本地存档'
        return
      }
      saved = null
      world = new WorldState(config, tuning)
      lastSnapshot = serializeSave(world.saveData())
      storageMessage = ''
      world.notice = { text: '已清空本地存档', frames: tuning.noticeFrames }
    },
  }

  createWorldDebugPane(elements.debug, tuning, debug)
  return {
    showTitle() {
      elements.start.hidden = Boolean(saved)
      elements.resume.hidden = !saved
      elements.restart.hidden = !saved
      elements.savedRoom.hidden = !saved
      if (saved) setText(elements.savedRoom, `上次停留 · ${rooms[saved.room].name}`)
      return saved ? elements.resume : elements.start
    },
    start(resume: boolean) {
      world = new WorldState(config, tuning, resume && saved ? saved : newSave())
      shownRoom = undefined
      lastSnapshot = ''
      saveCountdown = tuning.autosaveFrames
      storageMessage = ''
      persist()
    },
    leave() {
      persist()
      world = null
      bannerAnimation?.cancel()
      elements.banner.hidden = true
      elements.prompt.hidden = true
    },
    persist,
    step(input: WorldInput) {
      if (!world) return
      if (world.step(input) || --saveCountdown <= 0) {
        saveCountdown = tuning.autosaveFrames
        persist()
      }
    },
    draw(elapsed: number, snap = false) {
      if (!world) return
      const roomChanged = shownRoom !== world.roomId
      renderer.drawWorld(world, config, elapsed, debug.shapes, snap || roomChanged)
      if (roomChanged) {
        shownRoom = world.roomId
        setText(elements.banner, `${world.roomId} · ${world.room.name}`)
        elements.banner.hidden = false
        bannerAnimation?.cancel()
        bannerAnimation = elements.banner.animate([
          { opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 },
        ], { duration: 2800, fill: 'both' })
      }
      const point = world.nearest
      elements.prompt.hidden = !point
      if (point) setText(elements.promptLabel, point.name)
      setText(elements.notice, storageMessage || world.notice?.text || '')
      setText(elements.view, renderer.viewLabel())
      const { player, build } = world.combat
      setText(elements.resources, `${weapons[build.weapon].name} · ${spells[build.spell].name}　生命 ${Math.ceil(player.hp)}　精力 ${Math.ceil(player.stamina)}　魔力 ${Math.ceil(player.mp)}　血瓶 ${player.potions}`)
    },
  }
}
