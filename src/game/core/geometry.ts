export interface Vec2 {
  x: number
  y: number
}

export interface Circle {
  center: Vec2
  radius: number
}

export interface Sector extends Circle {
  facing: number
  angleDegrees: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

export function distanceSquared(a: Vec2, b: Vec2): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

export function direction(angle: number): Vec2 {
  return { x: Math.cos(angle), y: Math.sin(angle) }
}

export function angleTo(origin: Vec2, target: Vec2, fallback: number): number {
  if (target.x === origin.x && target.y === origin.y) return fallback
  return Math.atan2(target.y - origin.y, target.x - origin.x)
}

export function segmentCircleContact(start: Vec2, end: Vec2, circle: Circle): Vec2 | undefined {
  const ox = start.x - circle.center.x
  const oy = start.y - circle.center.y
  const c = ox * ox + oy * oy - circle.radius * circle.radius
  if (c <= 0) return start
  const dx = end.x - start.x
  const dy = end.y - start.y
  const a = dx * dx + dy * dy
  const b = ox * dx + oy * dy
  const discriminant = b * b - a * c
  if (a === 0 || b >= 0 || discriminant < 0) return undefined
  const time = (-b - Math.sqrt(discriminant)) / a
  return time <= 1 ? { x: start.x + time * dx, y: start.y + time * dy } : undefined
}

export function halfAngle(angleDegrees: number): number {
  return angleDegrees * Math.PI / 360
}

export function circlesOverlap(a: Circle, b: Circle): boolean {
  return distanceSquared(a.center, b.center) <= (a.radius + b.radius) ** 2
}

export function sectorOverlapsCircle(sector: Sector, target: Circle): boolean {
  if (!circlesOverlap(sector, target)) return false

  const dx = target.center.x - sector.center.x
  const dy = target.center.y - sector.center.y
  const facing = direction(sector.facing)
  const angleFromFacing = Math.atan2(facing.x * dy - facing.y * dx, facing.x * dx + facing.y * dy)
  const spread = halfAngle(sector.angleDegrees)

  // Inside the angular span, the nearest point lies on the same radial line.
  if (Math.abs(angleFromFacing) <= spread) return true

  // Outside the span, the nearest point is on one of the two finite radial edges.
  return [-spread, spread].some((offset) => {
    const edge = direction(sector.facing + offset)
    const projection = clamp(dx * edge.x + dy * edge.y, 0, sector.radius)
    return (dx - projection * edge.x) ** 2 + (dy - projection * edge.y) ** 2 <= target.radius ** 2
  })
}
