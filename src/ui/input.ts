import type { CombatInput } from '../game/core/combat'
import type { Vec2 } from '../game/core/geometry'

const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD'])
const actionKeys = { Space: 'dodge', KeyE: 'magic', KeyQ: 'magic', KeyR: 'potion' } as const

export function bindInput(canvas: HTMLCanvasElement, toWorld: (point: Vec2) => Vec2) {
  const keys = new Set<string>()
  let point: Vec2 | undefined
  let attackHeld = false
  let actions: Pick<CombatInput, 'attackPressed' | 'attackReleased' | 'parry' | 'dodge' | 'magic' | 'potion'> = {}

  function clear() {
    keys.clear()
    actions = {}
    attackHeld = false
  }

  window.addEventListener('keydown', (event) => {
    const element = event.target
    if (element instanceof HTMLElement && element.closest('button, input, select, textarea, [contenteditable], #debug-pane')) return
    if (event.ctrlKey || event.altKey || event.metaKey) return

    const action = actionKeys[event.code as keyof typeof actionKeys]
    if (!action && !movementKeys.has(event.code)) return
    event.preventDefault()
    if (action && !event.repeat) actions[action] = true
    if (movementKeys.has(event.code)) keys.add(event.code)
  })
  window.addEventListener('keyup', (event) => keys.delete(event.code))
  window.addEventListener('blur', clear)
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof HTMLElement && event.target.closest('button, #debug-pane')) clear()
  })

  function track(event: MouseEvent) {
    if (event.target instanceof HTMLElement && event.target.closest('#debug-pane, button')) return
    point = { x: event.clientX, y: event.clientY }
  }

  window.addEventListener('mousemove', (event) => {
    track(event)
    if (!(event.buttons & 1)) attackHeld = false
  })
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    track(event)
    if (event.button === 0) {
      attackHeld = true
      actions.attackPressed = true
    }
    if (event.button === 2) actions.parry = true
  })
  window.addEventListener('mouseup', (event) => {
    if (event.button !== 0 || !attackHeld) return
    track(event)
    attackHeld = false
    actions.attackReleased = true
  })
  canvas.addEventListener('contextmenu', (event) => event.preventDefault())

  return {
    sample(): CombatInput {
      const input = {
        move: { x: Number(keys.has('KeyD')) - Number(keys.has('KeyA')), y: Number(keys.has('KeyS')) - Number(keys.has('KeyW')) },
        aim: point && toWorld(point),
        attackHeld,
        ...actions,
      }
      actions = {}
      return input
    },
    clear,
  }
}
