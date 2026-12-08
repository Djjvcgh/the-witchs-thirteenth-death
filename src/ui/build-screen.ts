import { engravings, spells, weapons } from '../game/config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../game/config/arsenal'
import { defaultBuild } from '../game/core/build'
import type { Build } from '../game/core/build'

export function bindBuildScreen(form: HTMLFormElement, start: (build: Build) => void) {
  const catalogs = { weapon: weapons, spell: spells, engraving: engravings }
  for (const [group, catalog] of Object.entries(catalogs)) {
    const container = form.querySelector(`#${group}-options`)
    if (!container) throw new Error(`缺少构筑选项 ${group}`)
    for (const [id, { name, detail }] of Object.entries(catalog)) {
      const label = document.createElement('label')
      label.className = 'choice'
      label.dataset.choice = id
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = group
      input.value = id
      input.required = true
      const title = document.createElement('strong')
      title.textContent = name
      const description = document.createElement('span')
      description.textContent = detail
      label.append(input, title, description)
      container.append(label)
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const values = new FormData(form)
    const weapon = values.get('weapon') as WeaponId
    const spell = values.get('spell') as SpellId
    const engraving = values.get('engraving') as EngravingId
    start({ weapon, spell, engravings: [engraving] })
  })

  return (build: Build) => {
    const selected = { weapon: build.weapon, spell: build.spell, engraving: build.engravings[0] ?? defaultBuild.engravings[0] }
    for (const input of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="radio"]'))) {
      input.checked = selected[input.name as keyof typeof selected] === input.value
    }
  }
}
