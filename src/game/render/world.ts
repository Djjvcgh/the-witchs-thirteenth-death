import type { InteractionPoint, RoomDoor } from '../config/world'
import { doorRect, horizontalEdge } from '../core/room-collision'
import type { WorldState } from '../core/world-state'

const pointColors: Record<InteractionPoint['kind'], string> = {
  sanctuary: '#ecd6a0',
  altar: '#ecd6a0',
  shortcut_lever: '#7fdac4',
  shortcut_gate: '#edaa96',
  pickup: '#a6dfc5',
  memory: '#bdabf1',
  ferry_stele: '#aad3f2',
  boss_gate: '#edaa96',
}

export function drawWorldLayout(ctx: CanvasRenderingContext2D, world: WorldState, drawChamber?: () => void): void {
  const { room, camera } = world
  ctx.fillStyle = '#191723'
  ctx.fillRect(0, 0, room.size.x, room.size.y)
  ctx.fillStyle = '#262232'
  for (let y = Math.floor(camera.y / 24) * 24; y < room.size.y; y += 24) {
    ctx.fillRect(0, y, room.size.x, 1)
    for (let x = y % 48 === 0 ? 0 : 24; x < room.size.x; x += 48) ctx.fillRect(x, y, 1, 24)
  }
  drawChamber?.()
  for (const { x, y, width, height } of world.solids) {
    ctx.fillStyle = '#2d293a'
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = '#464055'
    ctx.fillRect(x, y, width, 2)
    ctx.fillStyle = '#110e1a'
    ctx.fillRect(x, y + height - 4, width, 4)
  }
  for (const door of room.doors) drawDoor(ctx, world, door)
  if (world.bossActive && room.boss) {
    const { x, y, width, height } = room.boss.gate
    ctx.fillStyle = '#663049'
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = '#c6758f'
    for (let bar = y + 3; bar < y + height; bar += 7) ctx.fillRect(x, bar, width, 2)
  }

  const nearest = world.nearest
  for (const point of room.points) {
    if (point.kind === 'shortcut_gate' && world.isOpen(point.shortcut)) continue
    if (point.kind === 'boss_gate' && (world.bossVisible || world.room.boss && world.hasDefeated(world.room.boss.id))) continue
    const { x, y } = point.position
    const active = nearest === point
    ctx.fillStyle = '#11101a'
    ctx.fillRect(x - 7, y - 7, 14, 14)
    ctx.strokeStyle = pointColors[point.kind]
    ctx.strokeRect(x - 6.5, y - 6.5, 13, 13)
    ctx.fillStyle = pointColors[point.kind]
    ctx.fillRect(x - 2, y - 2, 4, 4)
    if (active) {
      ctx.strokeRect(x - 9.5, y - 9.5, 19, 19)
      ctx.fillStyle = '#f8eede'
      ctx.font = 'bold 11px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('F', x, y - 13)
    }
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, world: WorldState, door: RoomDoor): void {
  const { size } = world.room
  const depth = world.tuning.wallThickness
  const { x, y, width, height } = doorRect(size, door, depth)
  const locked = world.bossActive || door.shortcut && !world.isOpen(door.shortcut)
  ctx.fillStyle = locked ? '#3a2029' : door.shortcut ? '#183832' : '#382d28'
  ctx.fillRect(x, y, width, height)
  ctx.fillStyle = locked ? '#ac756a' : door.shortcut ? '#7fdac4' : '#c5ab76'
  if (locked) {
    for (let bar = y + 3; bar < y + height; bar += 7) ctx.fillRect(x, bar, width, 2)
    ctx.fillRect(x + 6, y, 2, height)
  } else {
    ctx.strokeStyle = ctx.fillStyle
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)
  }
  const labelX = horizontalEdge(door.side) ? door.center : door.side === 'west' ? depth + 26 : size.x - depth - 26
  const labelY = horizontalEdge(door.side) ? door.side === 'north' ? depth + 12 : size.y - depth - 12 : door.center - door.width / 2 + 3
  ctx.font = '10px "Microsoft YaHei", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(world.bossActive ? '战斗封锁' : locked ? '反锁铁栅' : door.destination, labelX, labelY)
  ctx.textBaseline = 'alphabetic'
}

export function drawWorldDebug(ctx: CanvasRenderingContext2D, world: WorldState, radius: number): void {
  ctx.strokeStyle = '#f2aabd'
  for (const { x, y, width, height } of world.solids) ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)
  ctx.strokeStyle = '#76d6f1'
  for (const door of world.room.doors) {
    const { x, y, width, height } = doorRect(world.room.size, door, world.tuning.wallThickness)
    ctx.strokeRect(x + 1.5, y + 1.5, width - 3, height - 3)
    const overlap = horizontalEdge(door.side) ? width : height
    const at = door.side === 'south' ? world.room.size.y - radius
      : door.side === 'east' ? world.room.size.x - radius : radius
    if (horizontalEdge(door.side)) ctx.strokeRect(x + radius, at + 0.5, overlap - radius * 2, 0)
    else ctx.strokeRect(at + 0.5, y + radius, 0, overlap - radius * 2)
  }
  ctx.strokeStyle = '#f7d396'
  for (const point of world.room.points) {
    ctx.beginPath()
    ctx.arc(point.position.x, point.position.y, point.radius ?? world.tuning.interactionRadius, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.strokeStyle = '#9af6d1'
  ctx.strokeRect(world.position.x - radius, world.position.y - radius, radius * 2, radius * 2)
}
