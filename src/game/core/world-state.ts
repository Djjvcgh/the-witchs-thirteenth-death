import type { GameConfig } from '../config/combat'
import { rooms, shortcuts, worldRules, WORLD_VIEW } from '../config/world'
import type { InteractionPoint, RoomDoor, RoomId, RoomRect, ShortcutId } from '../config/world'
import { createCombat, stepFreePlayer } from './combat'
import type { CombatInput, CombatState } from './combat'
import { STEP_SECONDS } from './fixed-step'
import { clamp, distanceSquared } from './geometry'
import type { Vec2 } from './geometry'
import { isSafePosition, projectileBlocked, reachesDoor, roomSolids, slideInRoom } from './room-collision'
import { newSave } from './save-data'
import type { SaveData } from './save-data'

export interface WorldInput extends CombatInput {
  interact?: boolean
}

type Transition = {
  phase: 'out' | 'in'
  door: RoomDoor
  frames: number
  remaining: number
}

export class WorldState {
  readonly combat: CombatState
  camera: Vec2 = { x: 0, y: 0 }
  solids: readonly RoomRect[] = []
  transition: Transition | null = null
  notice: { text: string; frames: number } | null = null
  private progress: SaveData

  constructor(private config: GameConfig, readonly tuning = { ...worldRules }, save = newSave()) {
    this.progress = { ...save }
    this.combat = createCombat(config, {
      weapon: save.unlockedWeapons[0], spell: save.unlockedSpells[0], engravings: [],
    })
    this.enter(save.room, save.position)
  }

  get roomId() { return this.progress.room }
  get room() { return rooms[this.roomId] }
  get position() { return this.combat.player.position }
  get openShortcuts() { return this.progress.openShortcuts }
  get fade() {
    if (!this.transition) return 0
    const ratio = this.transition.remaining / this.transition.frames
    return this.transition.phase === 'out' ? 1 - ratio : ratio
  }

  get nearest(): InteractionPoint | undefined {
    if (this.transition) return undefined
    let best = Infinity
    let nearest: InteractionPoint | undefined
    for (const point of this.room.points) {
      if (point.kind === 'shortcut_gate' && this.isOpen(point.shortcut)) continue
      const distance = distanceSquared(this.position, point.position)
      if (distance >= best || distance > (point.radius ?? this.tuning.interactionRadius) ** 2) continue
      nearest = point
      best = distance
    }
    return nearest
  }

  saveData(): SaveData {
    return { ...this.progress, position: { ...this.position } }
  }

  isOpen(shortcut: ShortcutId): boolean {
    return this.openShortcuts.includes(shortcut)
  }

  setShortcut(shortcut: ShortcutId, open: boolean): boolean {
    if (open === this.isOpen(shortcut)) return false
    this.progress.openShortcuts = open ? [...this.openShortcuts, shortcut] : this.openShortcuts.filter((id) => id !== shortcut)
    this.refreshSolids()
    if (this.transition?.phase === 'out' && !open && this.transition.door.shortcut === shortcut) this.transition = null
    if (!this.safe(this.position)) {
      const doorway = this.room.doors.find((door) => door.shortcut === shortcut)
      this.place(doorway?.arrival ?? this.room.spawn, this.combat.player.facing)
    }
    return true
  }

  teleport(room: RoomId): void {
    this.transition = null
    this.notice = null
    this.enter(room, rooms[room].spawn)
  }

  // Returns true when a room entry or interaction changes persistent progress.
  step(input: WorldInput): boolean {
    if (this.notice && --this.notice.frames <= 0) this.notice = null
    if (this.transition) return this.advanceTransition()
    let doorway: RoomDoor | undefined
    const radius = this.config.player.radius
    const bounds = this.room.size
    stepFreePlayer(this.combat, input, this.config, (position, motion) => {
      const next = slideInRoom(position, motion, radius, bounds, this.solids)
      doorway = this.room.doors.find((door) => (!door.shortcut || this.isOpen(door.shortcut))
        && reachesDoor(next, motion, radius, bounds, door))
      return next
    }, (start, end, size) => projectileBlocked(start, end, size, bounds, this.solids))
    if (doorway) {
      const frames = Math.max(1, Math.round(this.tuning.transitionFrames))
      this.transition = { phase: 'out', door: doorway, frames, remaining: frames }
    }
    this.follow(1 - Math.exp(-this.tuning.followRate * STEP_SECONDS))
    return input.interact ? this.interact() : false
  }

  private interact(): boolean {
    const point = this.nearest
    if (!point) return false
    this.notice = { text: point.feedback, frames: this.tuning.noticeFrames }
    switch (point.kind) {
      case 'shortcut_lever': {
        const { openingRoom, leverId } = shortcuts[point.shortcut]
        return this.roomId === openingRoom && point.id === leverId && this.setShortcut(point.shortcut, true)
      }
      case 'sanctuary':
      case 'altar':
        this.progress.lastRestId = point.id
        return true
      case 'boss_gate':
        this.place(point.arrival, 0)
        return true
      default:
        return false
    }
  }

  private advanceTransition(): boolean {
    const transition = this.transition!
    if (--transition.remaining > 0) return false
    if (transition.phase === 'in') {
      this.transition = null
      return false
    }
    const { door } = transition
    const destination = rooms[door.destination]
    const entry = destination.doors.find(({ id }) => id === door.id)
    const facing = { north: Math.PI / 2, south: -Math.PI / 2, west: 0, east: Math.PI }
    this.enter(door.destination, entry?.arrival ?? destination.spawn, entry && facing[entry.side])
    this.transition = { ...transition, phase: 'in', remaining: transition.frames }
    return true
  }

  private enter(room: RoomId, position: Vec2, facing = 0): void {
    this.progress.room = room
    this.refreshSolids()
    this.place(position, facing)
  }

  private refreshSolids(): void {
    this.solids = roomSolids(this.room, this.openShortcuts, this.tuning.wallThickness)
  }

  private safe(position: Vec2): boolean {
    return isSafePosition(position, this.config.player.radius, this.room.size, this.solids)
  }

  private place(position: Vec2, facing: number): void {
    const { player, projectiles } = this.combat
    player.position = { ...(this.safe(position) ? position : this.room.spawn) }
    player.facing = facing
    player.action = null
    player.queued = null
    projectiles.length = 0
    this.combat.notice = null
    this.follow(1)
  }

  private follow(weight: number): void {
    for (const axis of ['x', 'y'] as const) {
      const limit = Math.max(0, this.room.size[axis] - WORLD_VIEW[axis])
      const target = clamp(this.position[axis] - WORLD_VIEW[axis] / 2, 0, limit)
      this.camera[axis] = clamp(this.camera[axis] + (target - this.camera[axis]) * weight, 0, limit)
    }
  }
}
