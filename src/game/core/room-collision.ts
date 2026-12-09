import type { RoomConfig, RoomDoor, RoomRect, ShortcutId } from '../config/world'
import { clamp } from './geometry'
import type { Circle, Vec2 } from './geometry'

const sides = ['north', 'south', 'west', 'east'] as const

export function horizontalEdge(side: RoomDoor['side']): boolean {
  return side === 'north' || side === 'south'
}

function edgeRect(size: Vec2, side: RoomDoor['side'], start: number, length: number, depth: number): RoomRect {
  if (horizontalEdge(side)) {
    return { x: start, y: side === 'north' ? 0 : size.y - depth, width: length, height: depth }
  }
  return { x: side === 'west' ? 0 : size.x - depth, y: start, width: depth, height: length }
}

export function doorRect(size: Vec2, door: RoomDoor, depth: number): RoomRect {
  return edgeRect(size, door.side, door.center - door.width / 2, door.width, depth)
}

export function roomSolids(room: RoomConfig, open: readonly ShortcutId[], depth: number): RoomRect[] {
  const walls = [...room.walls]
  for (const side of sides) {
    const span = horizontalEdge(side) ? room.size.x : room.size.y
    const doors = room.doors.filter((door) => door.side === side).sort((a, b) => a.center - b.center)
    let edge = 0
    for (const door of doors) {
      const start = door.center - door.width / 2
      if (start > edge) walls.push(edgeRect(room.size, side, edge, start - edge, depth))
      if (door.shortcut && !open.includes(door.shortcut)) walls.push(doorRect(room.size, door, depth))
      edge = start + door.width
    }
    if (span > edge) walls.push(edgeRect(room.size, side, edge, span - edge, depth))
  }
  return walls
}

export function isSafePosition(position: Vec2, radius: number, bounds: Vec2, walls: readonly RoomRect[]): boolean {
  return position.x >= radius && position.x <= bounds.x - radius
    && position.y >= radius && position.y <= bounds.y - radius && !walls.some((wall) =>
      position.x > wall.x - radius && position.x < wall.x + wall.width + radius
      && position.y > wall.y - radius && position.y < wall.y + wall.height + radius)
}

export function slideInRoom(
  position: Vec2, motion: Vec2, radius: number, bounds: Vec2, walls: readonly RoomRect[], bodies: readonly Circle[] = [],
): Vec2 {
  const next = { ...position }
  // Sweep one axis at a time so a dash can slide along the surface without skipping a thin wall.
  for (const axis of ['x', 'y'] as const) {
    if (motion[axis] === 0) continue
    const across = axis === 'x' ? 'y' : 'x'
    let target = clamp(next[axis] + motion[axis], radius, bounds[axis] - radius)
    for (const wall of walls) {
      const acrossSize = across === 'x' ? wall.width : wall.height
      if (next[across] <= wall[across] - radius || next[across] >= wall[across] + acrossSize + radius) continue
      const near = wall[axis] - radius
      const far = wall[axis] + (axis === 'x' ? wall.width : wall.height) + radius
      if (next[axis] <= near && target > near) target = near
      if (next[axis] >= far && target < far) target = far
    }
    for (const body of bodies) {
      const spanSquared = (radius + body.radius) ** 2 - (next[across] - body.center[across]) ** 2
      if (spanSquared <= 0) continue
      const span = Math.sqrt(spanSquared)
      const near = body.center[axis] - span
      const far = body.center[axis] + span
      if (next[axis] <= near && target > near) target = near
      if (next[axis] >= far && target < far) target = far
    }
    next[axis] = target
  }
  return next
}

export function projectileBlocked(start: Vec2, end: Vec2, radius: number, bounds: Vec2, walls: readonly RoomRect[]): boolean {
  if (end.x < 0 || end.x > bounds.x || end.y < 0 || end.y > bounds.y) return true
  return walls.some((wall) => {
    let enter = 0
    let leave = 1
    for (const axis of ['x', 'y'] as const) {
      const delta = end[axis] - start[axis]
      const near = wall[axis] - radius - start[axis]
      const far = near + (axis === 'x' ? wall.width : wall.height) + radius * 2
      if (!delta) {
        if (near > 0 || far < 0) return false
        continue
      }
      enter = Math.max(enter, Math.min(near / delta, far / delta))
      leave = Math.min(leave, Math.max(near / delta, far / delta))
      if (enter > leave) return false
    }
    return true
  })
}

export function reachesDoor(position: Vec2, motion: Vec2, radius: number, bounds: Vec2, door: RoomDoor): boolean {
  const along = horizontalEdge(door.side) ? 'x' : 'y'
  const across = along === 'x' ? 'y' : 'x'
  if (Math.abs(position[along] - door.center) > door.width / 2 - radius) return false
  return door.side === 'north' || door.side === 'west'
    ? motion[across] < 0 && position[across] === radius
    : motion[across] > 0 && position[across] === bounds[across] - radius
}
