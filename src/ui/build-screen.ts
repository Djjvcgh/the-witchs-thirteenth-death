import { ENGRAVING_SLOTS, engravings, mutations, spells, weapons } from '../game/config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../game/config/arsenal'
import type { GameConfig } from '../game/config/combat'
import { MAX_DEATH_MARKS } from '../game/config/run'
import { defaultBuild } from '../game/core/build'
import type { Build } from '../game/core/build'
import { deathMarkStats } from '../game/core/death-marks'
import type { Evolution } from '../game/core/run'

const choiceGlyphs: Record<string, string> = {
  sword: '☽',
  staff: '✧',
  fire: '炎',
  frost: '霜',
  lightning: '雷',
  thunder: '⚡',
  shadow: '影',
  crimson: '血',
  mana: '魔',
  echo: '响',
  sunder: '破',
  skip: '×',
}

export function engravingName(id: EngravingId, build: Build): string {
  return build.mutations?.includes(id) ? `${engravings[id].name} · ${mutations[id].name}` : engravings[id].name
}

export function buildSummary(build: Build): string {
  return [weapons[build.weapon].name, spells[build.spell].name, ...build.engravings.map((id) => engravingName(id, build))].join(' / ')
}

function choice(group: string, id: string, name: string, detail?: string, cost?: string): HTMLLabelElement {
  const label = document.createElement('label')
  label.className = 'choice'
  label.dataset.choice = id
  const input = document.createElement('input')
  input.type = 'radio'
  input.name = group
  input.value = id
  input.required = true

  const header = document.createElement('div')
  header.className = 'choice-head'
  const glyph = document.createElement('i')
  glyph.className = 'choice-glyph'
  glyph.setAttribute('aria-hidden', 'true')
  glyph.textContent = choiceGlyphs[id] ?? '✦'
  const title = document.createElement('strong')
  title.textContent = name
  header.append(glyph, title)

  if (cost) {
    const tag = document.createElement('em')
    tag.className = 'mutation-tag'
    tag.textContent = '异化侵蚀'
    header.append(tag)
  }

  label.append(input, header)
  if (detail) {
    const description = document.createElement('span')
    description.textContent = detail
    label.append(description)
  }
  if (cost) {
    label.classList.add('mutated')
    const penalty = document.createElement('span')
    penalty.className = 'erosion-cost'
    penalty.textContent = `侵蚀代价 · ${cost}`
    label.append(penalty)
  }
  return label
}

type SubmitBuild = (loadout: Pick<Build, 'weapon' | 'spell'>, engraving: EngravingId | null, replace?: EngravingId) => void

export function bindBuildScreen(form: HTMLFormElement, config: GameConfig, start: SubmitBuild) {
  function item<T extends HTMLElement>(id: string): T {
    const element = form.querySelector<T>(`#${id}`)
    if (!element) throw new Error(`缺少构筑界面元素 ${id}`)
    return element
  }
  const catalogs = { weapon: weapons, spell: spells, engraving: engravings }
  for (const [group, catalog] of Object.entries(catalogs)) {
    item(`${group}-options`).append(...Object.entries(catalog).map(([id, { name, detail }]) => choice(group, id, name, detail)))
  }

  const context = item('build-context')
  const title = item('build-title')
  const opening = item<HTMLFieldSetElement>('opening-engraving')
  const evolution = item('evolution')
  const offers = item('evolution-options')
  const current = item('evolution-build')
  const replacement = item<HTMLFieldSetElement>('replacement')
  const replaceOptions = item('replacement-options')
  const submit = item<HTMLButtonElement>('build-submit')
  const skip = choice('evolution', 'skip', '放弃蜕变')
  skip.classList.add('skip-evolution')
  offers.parentElement?.append(skip)
  let choices: readonly Evolution[] | undefined
  let equipped: Build = defaultBuild

  function updateSelection() {
    const selected = new FormData(form).get('evolution')
    const chosen = choices?.find(({ id }) => id === selected)
    const needsReplacement = chosen?.kind === 'new' && equipped.engravings.length === ENGRAVING_SLOTS
    replacement.hidden = !needsReplacement
    replacement.disabled = !needsReplacement
    const selectedReplacement = replaceOptions.querySelector<HTMLInputElement>('input:checked')
    if (!needsReplacement && selectedReplacement) selectedReplacement.checked = false
    submit.disabled = Boolean(choices && (!selected || (needsReplacement && !selectedReplacement)))
  }

  form.addEventListener('change', updateSelection)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const values = new FormData(form)
    const loadout = { weapon: values.get('weapon') as WeaponId, spell: values.get('spell') as SpellId }
    const selection = values.get(choices ? 'evolution' : 'engraving')
    if (!selection) return
    start(loadout, selection === 'skip' ? null : selection as EngravingId, (values.get('replace') ?? undefined) as EngravingId | undefined)
  })

  return (build: Build, marks: number, evolutions?: readonly Evolution[]) => {
    choices = evolutions
    equipped = build
    form.dataset.mode = choices ? 'evolution' : 'opening'
    const selected = { weapon: build.weapon, spell: build.spell, engraving: build.engravings[0] ?? defaultBuild.engravings[0] }
    form.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach((input) => {
      input.checked = selected[input.name as keyof typeof selected] === input.value
    })
    title.textContent = choices ? '灵魂蜕变' : '选择你的构筑'
    const { maxHp, damageBonusPercent } = deathMarkStats(marks, config)
    context.textContent = `死痕 ${marks} / ${MAX_DEATH_MARKS} · 生命上限 ${Number(maxHp.toFixed(2))} · 全伤害 +${Number(damageBonusPercent.toFixed(2))}%`
    opening.hidden = Boolean(choices)
    opening.disabled = Boolean(choices)
    evolution.hidden = !choices
    skip.querySelector('input')!.disabled = !choices
    current.textContent = `当前构筑 · ${buildSummary(build)}`
    offers.replaceChildren(...(choices ?? []).map(({ id, kind }) => kind === 'mutation'
      ? choice('evolution', id, `${engravings[id].name} · ${mutations[id].name}`, mutations[id].detail, mutations[id].cost)
      : choice('evolution', id, `${engravings[id].name} · 新刻印`, engravings[id].detail)))
    replaceOptions.replaceChildren(...build.engravings.map((id) => choice('replace', id, engravingName(id, build))))
    submit.textContent = choices ? '确认重战' : '开始试炼'
    updateSelection()
  }
}
