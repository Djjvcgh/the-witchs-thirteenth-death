import { engravings, mutations, spells, weapons } from '../game/config/arsenal'
import { findMemory } from '../game/config/lore'
import { MAX_DEATH_MARKS } from '../game/config/run'
import type { Build } from '../game/core/build'
import type { WorldPanel, WorldState } from '../game/core/world-state'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  if (className) element.className = className
  return element
}

function button(id: string, text: string, action: () => void) {
  const element = node('button', text)
  element.id = id
  element.type = 'button'
  element.addEventListener('click', action)
  return element
}

function picker<T extends string>(
  id: string, label: string, ids: readonly T[], selected: T, catalog: Record<T, { name: string; detail: string }>,
  change: (id: T) => void,
) {
  const field = node('div', '', 'world-pick')
  const heading = node('label', label)
  heading.htmlFor = id
  const select = node('select')
  select.id = id
  select.append(...ids.map((key) => new Option(catalog[key].name, key, key === selected, key === selected)))
  select.addEventListener('change', () => change(select.value as T))
  field.append(heading, select, node('small', catalog[selected].detail))
  return field
}

export function bindWorldPanels(
  dialog: HTMLDialogElement, getWorld: () => WorldState | null,
  onCommit: () => void, onFocusChange: (open: boolean) => void,
  onClickSound?: () => void,
) {
  const title = node('h2')
  title.id = 'world-dialog-title'
  const close = button('world-dialog-close', '关闭', closePanel)
  const header = node('header', '', 'world-dialog-header')
  header.append(title, close)
  const content = node('div', '', 'world-dialog-content')
  dialog.append(header, content)
  let shown: WorldPanel | null = null

  function closePanel() {
    onClickSound?.()
    getWorld()?.closePanel()
    sync()
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    closePanel()
  })

  function commit(action: () => boolean) {
    if (!action()) return
    onClickSound?.()
    onCommit()
    sync(true)
  }

  function drawRest(world: WorldState, tier: 'sanctuary' | 'altar') {
    const progress = world.progression
    const { equipped } = progress
    const { effectiveCracks, foldedCracks, occupied, hpPercent } = world.soul
    title.textContent = tier === 'sanctuary' ? '安魂圣所' : '刻痕祭坛'
    const summary = node('p', `刻印槽 ${equipped.engravings.length} / ${progress.engravingSlots} · 死痕 ${progress.deathMarks} + 折印 ${foldedCracks} · 裂隙 ${effectiveCracks} / ${MAX_DEATH_MARKS}（异化占用 ${occupied}） · 生命上限 ${hpPercent}%`, 'world-panel-status')
    const fields = node('div', '', 'world-pickers')
    const equip = (build: Build) => commit(() => world.equip(build))
    fields.append(
      picker('altar-weapon', '武器', progress.unlockedWeapons, equipped.weapon, weapons, (weapon) => equip({ ...equipped, weapon })),
      picker('altar-spell', '魔法', progress.unlockedSpells, equipped.spell, spells, (spell) => equip({ ...equipped, spell })),
    )
    const list = node('div', '', 'world-engraving-list')
    for (const id of progress.unlockedEngravings) {
      const active = equipped.engravings.includes(id)
      const mutated = Boolean(equipped.mutations?.includes(id))
      const count = equipped.mutations?.length ?? 0
      const preview = world.soulFor(count + 1)
      const item = node('article', '', 'world-engraving')
      const actions = node('div', '', 'actions')
      const slot = button(`altar-equip-${id}`, `${active ? '卸下' : '装备'} ${engravings[id].name}`, () => equip({
        ...equipped,
        engravings: active ? equipped.engravings.filter((entry) => entry !== id) : [...equipped.engravings, id],
        mutations: equipped.mutations?.filter((entry) => entry !== id),
      }))
      slot.disabled = !active && equipped.engravings.length >= progress.engravingSlots
      const mutation = button(`altar-mutate-${id}`, mutated ? '褪回基础态' : `异化 ${engravings[id].name}`, () => equip({
        ...equipped, mutations: mutated ? equipped.mutations?.filter((entry) => entry !== id) : [...(equipped.mutations ?? []), id],
      }))
      mutation.disabled = !active
      actions.append(slot, mutation)
      item.dataset.mutated = String(mutated)
      item.append(
        node('h3', mutated ? `${engravings[id].name} · ${mutations[id].name}` : engravings[id].name),
        node('p', mutated ? mutations[id].detail : engravings[id].detail),
        node('small', `${mutations[id].name} · 占用 ${world.soulTuning.cracksPerMutation} 道 · ${mutations[id].cost}`),
      )
      if (active && !mutated) item.append(node('small', `启用后折印 ${preview.foldedCracks} 道，生命上限 ${preview.hpPercent}%`))
      item.append(actions)
      list.append(item)
    }
    if (!list.childElementCount) list.append(node('p', '尚未获得基础刻印。沿途遗物可以解锁刻印。'))
    content.append(summary)
    if (tier === 'sanctuary') {
      const section = node('section', '', 'world-purify')
      const actions = node('div', '', 'actions')
      const purify = button('altar-purify', '灵魂净化', () => commit(() => world.purify()))
      purify.disabled = progress.purificationCharges === 0 || (!progress.deathMarks && !equipped.mutations?.length)
      actions.append(purify)
      section.append(node('h3', `安魂余烬 ${progress.purificationCharges}`),
        node('p', progress.purificationCharges > 0
          ? '消耗 1 份安魂余烬，清除全部死痕并将激活的异化褪回基础态。'
          : '首次击败断印守卫或十二刻痕的魔女可获得安魂余烬。'),
        actions)
      content.append(section)
    }
    content.append(fields, list)
  }

  function drawJournal(world: WorldState) {
    title.textContent = '记忆录'
    const progress = world.progression
    const status = node('section', '', 'world-journal-status')
    status.append(
      node('h3', `渡岸 ${progress.ferryCount} 次`),
      node('p', `武器　${progress.unlockedWeapons.map((id) => weapons[id].name).join('、')}`),
      node('p', `魔法　${progress.unlockedSpells.map((id) => spells[id].name).join('、')}`),
      node('p', `刻印槽 ${progress.engravingSlots}　${progress.unlockedEngravings.map((id) => engravings[id].name).join('、') || '尚未获得刻印'}`),
      node('p', `区域进度　${[
        world.hasDefeated('chapel-warden') && '击败断印守卫',
        world.isOpen('chapel-grate') && '开启铁栅捷径',
        world.hasDefeated('witch-of-twelve-scars') && '废弃复生圣堂已通关',
      ].filter(Boolean).join(' · ') || '探索中'}`),
    )
    const list = node('div', '', 'world-memories')
    for (const id of progress.readMemories) {
      const memory = findMemory(id)
      if (!memory) continue
      const entry = node('details')
      entry.append(node('summary', `${memory.title} · ${memory.source}`), node('p', memory.text))
      list.append(entry)
    }
    if (!list.childElementCount) list.append(node('p', '触碰记忆残响或阅读碑文后，碎片会收录在这里。'))
    content.append(status, list)
  }

  function sync(refresh = false) {
    const world = getWorld()
    const panel = world?.panel ?? null
    if (!refresh && shown === panel) return
    shown = panel
    if (!world || !panel) {
      if (dialog.open) {
        dialog.close()
        onFocusChange(false)
      }
      return
    }
    const focused = dialog.contains(document.activeElement) ? document.activeElement?.id : undefined
    dialog.dataset.panel = panel.kind
    if (panel.kind === 'rest') dialog.dataset.tier = panel.tier
    else delete dialog.dataset.tier
    if (panel.kind === 'memory' || panel.kind === 'ferry') {
      dialog.dataset.realm = world.roomId === 'R0' ? 'ferry' : 'mortal'
    } else {
      delete dialog.dataset.realm
    }
    content.replaceChildren()
    if (panel.kind === 'rest') drawRest(world, panel.tier)
    if (panel.kind === 'journal') drawJournal(world)
    if (panel.kind === 'memory') {
      title.textContent = panel.memory.title
      content.append(node('p', panel.memory.source, 'world-panel-status'), node('p', panel.memory.text, 'world-memory-text'))
    }
    if (panel.kind === 'ferry') {
      title.textContent = '渡口石碑'
      const actions = node('div', '', 'actions')
      actions.append(button('ferry-return', '重返现世', () => commit(() => world.returnFromFerry())))
      content.append(node('p', '回到安魂圣所，闭合已裂开的封印。激活的异化会褪回基础态。', 'world-memory-text'), actions)
    }
    if (!dialog.open) {
      dialog.showModal()
      onFocusChange(true)
      close.focus({ preventScroll: true })
    } else if (focused) {
      const target = document.getElementById(focused)
      if (target instanceof HTMLButtonElement && target.disabled) close.focus({ preventScroll: true })
      else target?.focus({ preventScroll: true })
    }
  }
  return sync
}
