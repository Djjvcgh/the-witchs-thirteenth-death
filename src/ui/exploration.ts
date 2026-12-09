import { spells, weapons } from '../game/config/arsenal'
import type { SoundEngine } from '../game/audio/sound'
import type { GameConfig } from '../game/config/combat'
import { TICK_HZ } from '../game/config/combat'
import { createEnemyConfig, WORLD_COMBAT } from '../game/config/enemies'
import { rooms, worldRules } from '../game/config/world'
import type { RoomId } from '../game/config/world'
import { newSave, serializeSave } from '../game/core/save-data'
import { setBuild } from '../game/core/combat'
import type { CombatEvent } from '../game/core/combat'
import { RoomCombat } from '../game/core/room-combat'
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

function roomMeter(kind: string, label: string) {
  return `<div class="meter ${kind}" data-world-meter="${kind}">
    <label for="world-${kind}">${label}</label><span></span><progress id="world-${kind}" max="1" value="1"></progress>
  </div>`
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
  document.getElementById('stage')?.insertAdjacentHTML('beforebegin', `
    <section id="world-resources" class="world-resources hud" hidden aria-label="探索资源">
      <div class="world-loadout"><span id="world-loadout"></span><span id="world-instant" hidden></span></div>
      ${roomMeter('hp', '生命')}${roomMeter('stamina', '精力')}${roomMeter('mp', '魔力')}
      ${roomMeter('target-hp', '魔女生命')}${roomMeter('posture', '魔女架势')}
      <div class="potions"><span class="potions-label">血瓶</span><span id="world-potion-count"></span>
      <div class="potions-row"><span class="potion-vials" id="world-vials" aria-hidden="true"></span><kbd>R</kbd></div></div>
    </section>`)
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
  sound: SoundEngine,
) {
  const storage = createLocalSave()
  const tuning = { ...worldRules }
  const combat = new RoomCombat(createEnemyConfig(), { ...WORLD_COMBAT })
  const effects: CombatEvent[] = []
  const drawHud = bindWorldHud(elements.resources, config)
  let saved = storage.read()
  let world: WorldState | null = null
  let lastSnapshot = ''
  let saveCountdown = tuning.autosaveFrames
  let shownRoom: RoomId | undefined
  let bannerAnimation: Animation | undefined
  let storageMessage = ''
  let shownBoss = false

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
    weapon: 'sword' as keyof typeof weapons,
    changeWeapon(weapon: keyof typeof weapons) {
      if (world) setBuild(world.combat, { ...world.combat.build, weapon })
    },
    clearEnemies() {
      world?.clearRoomEnemies()
    },
    respawnEnemies() {
      world?.refreshRoomEnemies()
    },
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
      world = new WorldState(config, tuning, newSave(), combat)
      debug.weapon = world.combat.build.weapon
      syncWeapon()
      lastSnapshot = serializeSave(world.saveData())
      storageMessage = ''
      world.notice = { text: '已清空本地存档', frames: tuning.noticeFrames }
    },
  }

  const syncWeapon = createWorldDebugPane(elements.debug, tuning, config, combat, debug)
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
      world = new WorldState(config, tuning, resume && saved ? saved : newSave(), combat)
      debug.weapon = world.combat.build.weapon
      syncWeapon()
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
      const changed = world.step(input)
      effects.push(...world.combat.events)
      if (changed || --saveCountdown <= 0) {
        saveCountdown = tuning.autosaveFrames
        persist()
      }
    },
    draw(elapsed: number, snap = false) {
      if (!world) return
      const roomChanged = shownRoom !== world.roomId
      const snapCombat = snap || roomChanged || shownBoss !== world.bossVisible
      if (snapCombat) sound.resetSnapshot(world.combat, config)
      shownBoss = world.bossVisible
      renderer.drawWorld(world, config, effects, elapsed, snapCombat)
      sound.sync(world.combat, config, effects)
      effects.length = 0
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
      const bossTransition = world.bossActive && world.combat.enemy.action.phase === 'transition'
      setText(elements.notice, storageMessage || (bossTransition ? '十二刻痕的魔女进入第二阶段'
        : world.notice?.text || world.combat.notice?.text || ''))
      setText(elements.view, renderer.viewLabel())
      drawHud(world)
    },
  }
}

function bindWorldHud(container: HTMLElement, config: GameConfig) {
  const get = <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector)!
  const meters = Array.from(container.querySelectorAll<HTMLElement>('[data-world-meter]')).map((row) => ({
    row, label: row.querySelector('span')!, bar: row.querySelector('progress')!,
  }))
  const loadout = get('#world-loadout')
  const instant = get('#world-instant')
  const potions = get('#world-potion-count')
  const vials = get('#world-vials')
  let shownVials = ''
  return (world: WorldState) => {
    const { build, player, enemy } = world.combat
    const values = [
      [player.hp, config.player.maxHp], [player.stamina, config.player.maxStamina], [player.mp, config.player.maxMp],
      [enemy.hp, config.enemy.maxHp], [enemy.posture, config.enemy.maxPosture],
    ]
    meters.forEach(({ row, label, bar }, index) => {
      row.hidden = index >= 3 && !world.bossVisible
      if (row.hidden) return
      const [value, max] = values[index]
      if (bar.max !== max) bar.max = max
      if (bar.value !== value) bar.value = value
      setText(label, `${Math.ceil(value)} / ${max}`)
    })
    meters[0].row.dataset.low = String(player.hp <= config.player.maxHp * 0.34)
    meters[3].row.dataset.stage = String(enemy.stage)
    meters[4].row.dataset.vulnerable = String(enemy.action.phase === 'vulnerable')
    setText(loadout, `${weapons[build.weapon].name} · ${spells[build.spell].name}${world.bossVisible ? `　十二刻痕的魔女 · 第${enemy.stage === 2 ? '二' : '一'}阶段` : ''}`)
    instant.hidden = player.instantFrames <= 0
    if (!instant.hidden) setText(instant, `瞬时咏唱 ${(player.instantFrames / TICK_HZ).toFixed(1)} 秒 · E / Q`)
    setText(potions, `${player.potions} 口`)
    const current = `${player.potions}/${config.potion.charges}`
    if (current !== shownVials) {
      shownVials = current
      vials.replaceChildren(...Array.from({ length: config.potion.charges }, (_, index) => {
        const vial = document.createElement('span')
        vial.className = `vial ${index < player.potions ? 'filled' : 'empty'}`
        return vial
      }))
    }
  }
}
