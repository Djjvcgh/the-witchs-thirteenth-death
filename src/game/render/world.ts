import type { InteractionPoint, RoomConfig, RoomDoor, RoomId, RoomRect } from '../config/world'
import { doorRect, horizontalEdge } from '../core/room-collision'
import type { WorldState } from '../core/world-state'
import { PALETTE } from './palette'
import {
  drawPixelDiamond,
  drawPixelEllipseShadow,
  drawPixelLine,
  drawPixelRing,
  drawPixelSpark,
  stampSprite,
} from './pixel-art'
import { getWorldSpriteBank } from './world-sprites'

interface RoomLight {
  x: number
  y: number
  color: string
  core: string
  glow: string
  radius: number
  phase: number
  flame: boolean
}

interface RoomMote {
  x: number
  y: number
  vx: number
  vy: number
  phase: number
  color: string
  bright: boolean
}

interface WaterRipple {
  x: number
  y: number
  phase: number
  maxR: number
}

interface BakedRoom {
  key: string
  canvas: HTMLCanvasElement
  lights: RoomLight[]
  motes: RoomMote[]
  ripples: WaterRipple[]
}

function hash2d(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000
}

function fillFlagstones(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  width: number,
  height: number,
  tones: readonly string[],
  bevel: string,
  mortar: string,
  tileW = 24,
  tileH = 18,
  crackChance = 0.25,
  seedOffset = 0,
): void {
  ctx.fillStyle = tones[0]
  ctx.fillRect(x0, y0, width, height)
  const rows = Math.ceil(height / tileH) + 1
  const cols = Math.ceil(width / tileW) + 2
  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * Math.floor(tileW / 2)
    const ty = y0 + row * tileH
    for (let col = -1; col < cols; col++) {
      const tx = x0 + col * tileW + offset
      if (tx + tileW < x0 || tx > x0 + width || ty > y0 + height) continue
      const r = hash2d(col + 17 + seedOffset, row + 31 + seedOffset)
      ctx.fillStyle = tones[Math.floor(r * tones.length)]
      ctx.fillRect(tx + 1, ty + 1, tileW - 1, tileH - 1)
      if (r > 0.64) {
        ctx.fillStyle = bevel
        ctx.fillRect(tx + 1, ty + 1, tileW - 2, 1)
      }
      if (r < crackChance) {
        ctx.fillStyle = mortar
        const cx = tx + 4 + Math.floor(hash2d(col + 5 + seedOffset, row + 9) * Math.max(2, tileW - 10))
        const cy = ty + 4 + Math.floor(hash2d(col + 11, row + 3 + seedOffset) * Math.max(2, tileH - 8))
        ctx.fillRect(cx, cy, 3, 1)
        ctx.fillRect(cx + 2, cy + 1, 2, 1)
      }
      ctx.fillStyle = mortar
      ctx.fillRect(tx, ty, tileW, 1)
      ctx.fillRect(tx, ty, 1, tileH)
    }
  }
}

function drawGothicBlock(
  ctx: CanvasRenderingContext2D,
  rect: RoomRect,
  base: string,
  trim: string,
  cap: string,
  mortar: string,
  ruined = false,
  seed = 1,
): void {
  const { x, y, width, height } = rect
  // Cast drop shadow onto floor
  ctx.fillStyle = '#090710'
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.fillRect(x + 2, y + height, width, 6)
  ctx.fillRect(x + width, y + 4, 4, height - 2)
  ctx.restore()

  // Main 3/4 masonry body
  ctx.fillStyle = base
  ctx.fillRect(x, y, width, height)

  // Stone course horizontal lines & vertical joints
  ctx.fillStyle = mortar
  const courseH = 9
  for (let cy = y + courseH; cy < y + height - 4; cy += courseH) {
    ctx.fillRect(x, cy, width, 1)
    const row = Math.floor((cy - y) / courseH)
    const shift = (row % 2) * 8
    for (let cx = x + shift + 12; cx < x + width - 4; cx += 16) {
      ctx.fillRect(cx, cy - courseH, 1, courseH)
    }
  }

  // Top bevel cap & rim
  ctx.fillStyle = trim
  ctx.fillRect(x, y, width, Math.min(5, height))
  ctx.fillStyle = cap
  ctx.fillRect(x, y, width, 2)
  ctx.fillRect(x, y, 2, height)

  // Bottom dark plinth lip
  ctx.fillStyle = mortar
  ctx.fillRect(x, y + height - 4, width, 4)
  ctx.fillStyle = trim
  ctx.fillRect(x + 1, y + height - 5, Math.max(0, width - 2), 1)

  // Optional gothic recessed niches or weathered chips
  if (width >= 48 && height >= 28) {
    const step = 34
    for (let nx = x + 16; nx < x + width - 16; nx += step) {
      ctx.fillStyle = mortar
      ctx.fillRect(nx - 4, y + 8, 9, Math.min(10, height - 14))
      ctx.fillStyle = trim
      ctx.fillRect(nx - 5, y + 8, 1, Math.min(10, height - 14))
      ctx.fillRect(nx + 5, y + 8, 1, Math.min(10, height - 14))
    }
  }

  if (ruined) {
    for (let i = 0; i < Math.floor(width / 16); i++) {
      const rx = x + 4 + Math.floor(hash2d(i + seed, x) * Math.max(2, width - 10))
      const ry = y + Math.floor(hash2d(i, y + seed) * Math.max(2, height - 6))
      ctx.fillStyle = mortar
      ctx.fillRect(rx, ry, 4, 2)
      ctx.fillStyle = cap
      ctx.fillRect(rx, ry - 1, 3, 1)
    }
  }
}

function drawPerimeterWalls(
  ctx: CanvasRenderingContext2D,
  room: RoomConfig,
  depth: number,
  base: string,
  trim: string,
  cap: string,
  mortar: string,
  ferry = false,
): void {
  const { x: w, y: h } = room.size
  const doorGaps = (side: RoomDoor['side']) =>
    room.doors.filter((d) => d.side === side).map((d) => ({ start: d.center - d.width / 2, end: d.center + d.width / 2 }))

  const drawHorizontalEdge = (y: number, side: 'north' | 'south') => {
    const gaps = doorGaps(side).sort((a, b) => a.start - b.start)
    let cursor = 0
    const segments: [number, number][] = []
    for (const g of gaps) {
      if (g.start > cursor) segments.push([cursor, g.start])
      cursor = g.end
    }
    if (cursor < w) segments.push([cursor, w])

    for (const [sx, ex] of segments) {
      const sw = ex - sx
      if (side === 'north') {
        ctx.fillStyle = ferry ? '#07101f' : '#0a0712'
        ctx.fillRect(sx, y + depth, sw, 5)
      } else {
        ctx.fillStyle = ferry ? '#07101f' : '#0a0712'
        ctx.fillRect(sx, y - 3, sw, 3)
      }
      ctx.fillStyle = base
      ctx.fillRect(sx, y, sw, depth)
      ctx.fillStyle = trim
      ctx.fillRect(sx, y, sw, 4)
      ctx.fillStyle = cap
      ctx.fillRect(sx, y, sw, 1)
      ctx.fillStyle = mortar
      ctx.fillRect(sx, y + depth - 1, sw, 1)
      ctx.fillRect(sx, y + Math.floor(depth / 2), sw, 1)

      if (!ferry && side === 'north') {
        for (let ax = sx + 22; ax < ex - 18; ax += 44) {
          ctx.fillStyle = mortar
          ctx.fillRect(ax - 6, y + 6, 12, depth - 7)
          ctx.fillRect(ax - 4, y + 5, 8, 1)
          ctx.fillStyle = trim
          ctx.fillRect(ax - 7, y + 6, 1, depth - 7)
          ctx.fillRect(ax + 6, y + 6, 1, depth - 7)
        }
      } else if (!ferry && side === 'south') {
        for (let bx = sx + 14; bx < ex - 14; bx += 28) {
          ctx.fillStyle = mortar
          ctx.fillRect(bx, y, 7, 2)
        }
      }
    }
  }

  const drawVerticalEdge = (x: number, side: 'west' | 'east') => {
    const gaps = doorGaps(side).sort((a, b) => a.start - b.start)
    let cursor = depth
    const segments: [number, number][] = []
    for (const g of gaps) {
      if (g.start > cursor) segments.push([cursor, g.start])
      cursor = g.end
    }
    if (cursor < h - depth) segments.push([cursor, h - depth])

    for (const [sy, ey] of segments) {
      const sh = ey - sy
      ctx.fillStyle = ferry ? '#07101f' : '#0a0712'
      ctx.fillRect(side === 'west' ? x + depth : x - 4, sy, 4, sh)
      ctx.fillStyle = base
      ctx.fillRect(x, sy, depth, sh)
      ctx.fillStyle = trim
      ctx.fillRect(side === 'west' ? x + depth - 2 : x, sy, 2, sh)
      ctx.fillStyle = cap
      ctx.fillRect(side === 'west' ? x : x + depth - 1, sy, 1, sh)
      ctx.fillStyle = mortar
      for (let by = sy + 14; by < ey - 4; by += 16) ctx.fillRect(x, by, depth, 1)
    }
  }

  drawHorizontalEdge(0, 'north')
  drawHorizontalEdge(h - depth, 'south')
  drawVerticalEdge(0, 'west')
  drawVerticalEdge(w - depth, 'east')
}

function drawMoonbeam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  slant: number,
  color: string,
  alpha: number,
): void {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w, y)
  ctx.lineTo(x + w + slant, y + h)
  ctx.lineTo(x + slant, y + h)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawCandleStand(ctx: CanvasRenderingContext2D, x: number, y: number, gold: string = PALETTE.tarnishedGold): void {
  ctx.fillStyle = '#0a0712'
  ctx.fillRect(x - 3, y - 3, 7, 6)
  ctx.fillStyle = gold
  ctx.fillRect(x - 2, y - 2, 5, 3)
  ctx.fillStyle = '#e8dfc8'
  ctx.fillRect(x - 1, y - 4, 3, 2)
}

function bakeRoom0Ferry(room: RoomConfig, depth: number): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const f = PALETTE.ferry

  // 1. Deep tranquil starry lake filling entire background
  const waterGrad = ctx.createLinearGradient(0, 0, w, h)
  waterGrad.addColorStop(0, '#071121')
  waterGrad.addColorStop(0.5, f.waterDeep)
  waterGrad.addColorStop(1, '#102542')
  ctx.fillStyle = waterGrad
  ctx.fillRect(0, 0, w, h)

  // Subtle concentric moonlit lake shimmer around east stele (408, 136)
  const moonGrad = ctx.createRadialGradient(408, 136, 12, 408, 136, 165)
  moonGrad.addColorStop(0, 'rgba(186, 224, 255, 0.24)')
  moonGrad.addColorStop(0.45, 'rgba(108, 164, 218, 0.11)')
  moonGrad.addColorStop(1, 'rgba(9, 20, 38, 0)')
  ctx.fillStyle = moonGrad
  ctx.fillRect(0, 0, w, h)

  // Soft water strata & reflected stars in outer margins and water basins
  for (let i = 0; i < 95; i++) {
    const sx = Math.floor(hash2d(i, 7) * (w - 32)) + 16
    const sy = Math.floor(hash2d(i, 19) * (h - 32)) + 16
    const bright = i % 7 === 0
    ctx.fillStyle = bright ? f.moonSoft : f.waterFoam
    ctx.globalAlpha = bright ? 0.65 : 0.32
    ctx.fillRect(sx, sy, bright ? 2 : 1, 1)
  }
  ctx.globalAlpha = 1

  // Horizontal subtle water currents
  for (let y = 20; y < h - 20; y += 10) {
    const rx = Math.floor(hash2d(y, 41) * (w - 90)) + 20
    const rw = 16 + Math.floor(hash2d(y, 53) * 36)
    ctx.fillStyle = f.waterLight
    ctx.globalAlpha = 0.5
    ctx.fillRect(rx, y, rw, 1)
  }
  ctx.globalAlpha = 1

  // 2. Ancient Moonlit Stone Ferry Pier & Narrow Causeway Bridge
  // West arrival terrace (16..182, 34..236), central bridge (182..298, 78..192), east stele terrace (298..464, 34..236)
  const deckZones: RoomRect[] = [
    { x: 16, y: 36, width: 166, height: 198 },
    { x: 182, y: 78, width: 116, height: 114 },
    { x: 298, y: 36, width: 166, height: 198 },
  ]
  for (const z of deckZones) {
    // Water foam lip under stone pier
    ctx.fillStyle = f.waterFoam
    ctx.globalAlpha = 0.35
    ctx.fillRect(z.x - 2, z.y - 2, z.width + 4, z.height + 4)
    ctx.globalAlpha = 1
    fillFlagstones(
      ctx,
      z.x,
      z.y,
      z.width,
      z.height,
      ['#172940', '#1c324d', '#223b59', '#192d45'],
      f.bridgeLight,
      '#0e1c2e',
      22,
      18,
      0.16,
      90,
    )
    // Pale moonlit stone edge trim
    ctx.fillStyle = f.bridgeCap
    ctx.fillRect(z.x, z.y, z.width, 2)
    ctx.fillStyle = '#0d1a2b'
    ctx.fillRect(z.x, z.y + z.height - 3, z.width, 3)
  }

  // Etched silver-blue bridge runner leading from spawn (116,136) straight to stele (408,136)
  ctx.fillStyle = '#254263'
  ctx.fillRect(46, 118, 376, 36)
  ctx.fillStyle = f.bridgeCap
  ctx.globalAlpha = 0.55
  ctx.fillRect(46, 118, 376, 1)
  ctx.fillRect(46, 153, 376, 1)
  ctx.globalAlpha = 0.28
  ctx.fillRect(46, 122, 376, 1)
  ctx.fillRect(46, 149, 376, 1)
  ctx.globalAlpha = 1

  // Crescent & ripple mosaic around the eastern Ferry Stele (408, 136)
  drawPixelRing(ctx, 408, 136, 34, f.bridgeCap, 0.5)
  drawPixelRing(ctx, 408, 136, 24, f.moonSoft, 0.38, true)
  drawPixelRing(ctx, 116, 136, 22, f.bridgeCap, 0.32, true)

  // 3. The 2 interior wall rects (182,38,116,40) & (182,192,116,40) rendered as Starry Lake Cutouts with low Moonlit Balustrades!
  for (const wall of room.walls) {
    // Deep reflection water inside cutout
    ctx.fillStyle = '#081529'
    ctx.fillRect(wall.x, wall.y, wall.width, wall.height)
    ctx.fillStyle = '#0f2542'
    ctx.fillRect(wall.x + 4, wall.y + 4, wall.width - 8, wall.height - 8)
    // Reflected stars & pale moon crescent in water
    for (let i = 0; i < 14; i++) {
      const sx = wall.x + 8 + Math.floor(hash2d(i, wall.y) * (wall.width - 16))
      const sy = wall.y + 7 + Math.floor(hash2d(i + 9, wall.x) * (wall.height - 14))
      ctx.fillStyle = i % 3 === 0 ? f.moonCore : f.moonMist
      ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1, 1)
    }
    // Low stone bridge railing along the walkway-facing edge
    const railY = wall.y < h / 2 ? wall.y + wall.height - 6 : wall.y
    ctx.fillStyle = f.bridgeMid
    ctx.fillRect(wall.x, railY, wall.width, 6)
    ctx.fillStyle = f.bridgeCap
    ctx.fillRect(wall.x, railY, wall.width, 2)
    ctx.fillStyle = '#0a1626'
    ctx.fillRect(wall.x, railY + 5, wall.width, 1)
    // Carved balustrade posts
    for (let px = wall.x + 4; px < wall.x + wall.width - 2; px += 22) {
      ctx.fillStyle = f.bridgeLight
      ctx.fillRect(px, railY - 2, 5, 8)
      ctx.fillStyle = f.moonSoft
      ctx.fillRect(px + 1, railY - 2, 3, 1)
    }
  }

  // 4. Perimeter gentle stone pier edge framing the lake horizon
  drawPerimeterWalls(ctx, room, depth, '#14263d', '#243f5e', '#4c7296', '#091424', true)

  // Soft spirit-lantern posts along bridge corners
  const lanternCoords: [number, number][] = [
    [184, 80], [294, 80], [184, 190], [294, 190], [374, 92], [374, 180],
  ]
  const lights: RoomLight[] = lanternCoords.map(([lx, ly], idx) => {
    ctx.fillStyle = '#112238'
    ctx.fillRect(lx - 2, ly - 3, 5, 6)
    ctx.fillStyle = f.bridgeCap
    ctx.fillRect(lx - 1, ly - 2, 3, 3)
    return {
      x: lx,
      y: ly - 1,
      color: f.moonSoft,
      core: f.moonCore,
      glow: f.moonMist,
      radius: 16,
      phase: idx * 1.15,
      flame: false,
    }
  })

  const motes: RoomMote[] = Array.from({ length: 34 }, (_, i) => ({
    x: 20 + hash2d(i * 13, 3) * (w - 40),
    y: 20 + hash2d(i * 17, 11) * (h - 40),
    vx: 2.2 + hash2d(i, 29) * 3.8,
    vy: -1.6 - hash2d(i, 43) * 2.4,
    phase: hash2d(i, 61) * Math.PI * 2,
    color: i % 3 === 0 ? f.moonCore : f.moonSoft,
    bright: i % 4 === 0,
  }))

  const ripples: WaterRipple[] = [
    { x: 215, y: 56, phase: 0.4, maxR: 12 },
    { x: 266, y: 210, phase: 2.3, maxR: 13 },
    { x: 84, y: 24, phase: 1.5, maxR: 10 },
    { x: 400, y: 244, phase: 3.8, maxR: 11 },
  ]

  return { key: 'R0', canvas, lights, motes, ripples }
}

function bakeRoom1Sanctuary(room: RoomConfig, depth: number, grateOpen: boolean): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R1

  fillFlagstones(ctx, 0, 0, w, h, p.floor, p.bevel, p.mortar, 24, 18, 0.24, 10)

  // Central sanctuary stone aisle leading north to R2 & west toward shortcut
  ctx.fillStyle = '#22182b'
  ctx.fillRect(212, depth, 56, h - depth * 2)
  ctx.fillRect(depth, 152, 232, 44)
  ctx.fillStyle = '#332540'
  ctx.fillRect(212, depth, 1, h - depth * 2)
  ctx.fillRect(268, depth, 1, h - depth * 2)

  // Warm sanctuary golden mandala inlaid around (240, 174) & sanctuary altar (270, 174)
  const scx = 254
  const scy = 174
  drawPixelRing(ctx, scx, scy, 44, '#3a2c47', 0.85)
  drawPixelRing(ctx, scx, scy, 38, PALETTE.tarnishedGold, 0.35, true)
  drawPixelRing(ctx, scx, scy, 24, '#352642', 0.8)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    drawPixelLine(
      ctx,
      scx + Math.cos(a) * 26,
      scy + Math.sin(a) * 26,
      scx + Math.cos(a) * 42,
      scy + Math.sin(a) * 42,
      '#3f2e4a',
      1,
    )
  }

  // Diagonal high cathedral window moonlight shafts
  drawMoonbeam(ctx, 186, 16, 46, 132, 34, p.moon, 0.08)
  drawMoonbeam(ctx, 250, 16, 38, 118, 30, p.moon, 0.065)

  // West grate threshold atmosphere (rusted shadow when locked, soft teal-gold guide when open)
  if (grateOpen) {
    const g = ctx.createRadialGradient(20, 174, 4, 20, 174, 54)
    g.addColorStop(0, 'rgba(122, 217, 195, 0.2)')
    g.addColorStop(1, 'rgba(122, 217, 195, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 120, 74, 108)
  }

  for (const wall of room.walls) {
    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, false, 11)
  }
  drawPerimeterWalls(ctx, room, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)

  // Warm sanctuary candle stands framing the nave & altar
  const candles: [number, number][] = [
    [164, 72], [316, 72], [164, 224], [316, 224], [202, 28], [278, 28],
  ]
  const lights: RoomLight[] = candles.map(([cx, cy], idx) => {
    drawCandleStand(ctx, cx, cy, PALETTE.antiqueGold)
    return {
      x: cx,
      y: cy - 3,
      color: PALETTE.candleMid,
      core: PALETTE.candleCore,
      glow: '#a6533c',
      radius: 20,
      phase: idx * 1.4,
      flame: true,
    }
  })

  const motes: RoomMote[] = Array.from({ length: 20 }, (_, i) => ({
    x: 24 + hash2d(i * 9, 5) * (w - 48),
    y: 24 + hash2d(i * 13, 17) * (h - 48),
    vx: (hash2d(i, 31) - 0.5) * 3.5,
    vy: -2.0 - hash2d(i, 47) * 2.5,
    phase: hash2d(i, 59) * Math.PI * 2,
    color: i % 3 === 0 ? PALETTE.candleCore : p.moon,
    bright: i % 4 === 0,
  }))

  return { key: `R1:${grateOpen}`, canvas, lights, motes, ripples: [] }
}

function bakeRoom2Gallery(room: RoomConfig, depth: number): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R2

  fillFlagstones(ctx, 0, 0, w, h, p.floor, p.bevel, p.mortar, 26, 18, 0.36, 20)

  // Moonlit fractured stone corridor runner (north-south + east relic wing)
  ctx.fillStyle = '#1b2036'
  ctx.fillRect(212, depth, 56, h - depth * 2)
  ctx.fillRect(240, 168, 300, 44)
  ctx.fillStyle = '#2d3659'
  ctx.fillRect(212, depth, 1, h - depth * 2)
  ctx.fillRect(268, depth, 1, h - depth * 2)

  // Scattered collapsed rubble pebbles & fallen column fragments
  for (let i = 0; i < 42; i++) {
    const rx = 28 + Math.floor(hash2d(i, 73) * (w - 56))
    const ry = 28 + Math.floor(hash2d(i, 89) * (h - 56))
    const rw = 2 + Math.floor(hash2d(i, 97) * 4)
    const rh = 2 + Math.floor(hash2d(i, 101) * 3)
    ctx.fillStyle = p.mortar
    ctx.fillRect(rx, ry + 1, rw + 1, rh)
    ctx.fillStyle = p.wallTrim
    ctx.fillRect(rx, ry, rw, rh - 1)
    ctx.fillStyle = p.wallCap
    ctx.fillRect(rx, ry, Math.max(1, rw - 1), 1)
  }

  // Sweeping cold silver moonlight beams pouring across broken gallery walls!
  drawMoonbeam(ctx, 180, 16, 62, 220, 58, p.moon, 0.085)
  drawMoonbeam(ctx, 360, 16, 54, 210, 52, p.moon, 0.075)
  drawMoonbeam(ctx, 495, 16, 60, 235, 48, p.moon, 0.095)
  // Crisp moonlight floor patches
  ctx.save()
  ctx.globalAlpha = 0.08
  ctx.fillStyle = p.moon
  ctx.fillRect(216, 174, 82, 58)
  ctx.fillRect(466, 164, 72, 52)
  ctx.restore()

  for (const wall of room.walls) {
    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, true, 22)
  }
  drawPerimeterWalls(ctx, room, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)

  const candles: [number, number][] = [
    [200, 326], [280, 326], [200, 32], [280, 32], [556, 174],
  ]
  const lights: RoomLight[] = candles.map(([cx, cy], idx) => {
    drawCandleStand(ctx, cx, cy, '#7c8eb3')
    return {
      x: cx,
      y: cy - 3,
      color: '#a8c8f5',
      core: '#e8f4ff',
      glow: '#3a578a',
      radius: 17,
      phase: idx * 1.3,
      flame: true,
    }
  })

  const motes: RoomMote[] = Array.from({ length: 28 }, (_, i) => ({
    x: 24 + hash2d(i * 11, 21) * (w - 48),
    y: 24 + hash2d(i * 19, 37) * (h - 48),
    vx: 1.5 + hash2d(i, 51) * 3.0,
    vy: -1.8 - hash2d(i, 67) * 2.2,
    phase: hash2d(i, 79) * Math.PI * 2,
    color: i % 3 === 0 ? '#e3f0ff' : p.accent,
    bright: i % 5 === 0,
  }))

  return { key: 'R2', canvas, lights, motes, ripples: [] }
}

function bakeRoom3Courtyard(room: RoomConfig, depth: number): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R3

  fillFlagstones(ctx, 0, 0, w, h, p.floor, p.bevel, p.mortar, 22, 18, 0.28, 30)

  // Central octagonal belfry courtyard stone plaza around (320, 176)
  drawPixelRing(ctx, 320, 176, 62, '#28334d', 0.85)
  drawPixelRing(ctx, 320, 176, 54, '#1f2840', 0.85)
  drawPixelRing(ctx, 320, 176, 30, '#2a3552', 0.7, true)

  // Directional branch visual cues:
  // West wing -> damp teal puddles & cold cyan glow toward R4 Flooded Chapel
  const westGrad = ctx.createRadialGradient(24, 176, 8, 24, 176, 130)
  westGrad.addColorStop(0, 'rgba(77, 163, 184, 0.22)')
  westGrad.addColorStop(1, 'rgba(77, 163, 184, 0)')
  ctx.fillStyle = westGrad
  ctx.fillRect(0, 60, 165, 235)
  // Shallow spillover puddles near west arch
  ctx.save()
  ctx.globalAlpha = 0.45
  ctx.fillStyle = '#18384a'
  ctx.fillRect(22, 152, 64, 46)
  ctx.fillRect(86, 166, 32, 24)
  ctx.fillStyle = '#4e8ca1'
  ctx.fillRect(32, 160, 26, 1)
  ctx.fillRect(62, 184, 22, 1)
  ctx.restore()

  // East wing -> warm crimson-gold runner & amber-red candle glow toward R5 Rift Steps
  const eastGrad = ctx.createRadialGradient(w - 24, 176, 8, w - 24, 176, 135)
  eastGrad.addColorStop(0, 'rgba(199, 80, 108, 0.22)')
  eastGrad.addColorStop(1, 'rgba(199, 80, 108, 0)')
  ctx.fillStyle = eastGrad
  ctx.fillRect(w - 170, 60, 170, 235)
  ctx.fillStyle = '#291522'
  ctx.fillRect(468, 154, w - depth - 468, 44)
  ctx.fillStyle = '#632c41'
  ctx.fillRect(468, 154, w - depth - 468, 1)
  ctx.fillRect(468, 197, w - depth - 468, 1)

  // Interior walls: walls[0] (228,52,184,65) is the iconic Fallen Bell & Plinth Landmark!
  for (let i = 0; i < room.walls.length; i++) {
    const wall = room.walls[i]
    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, i > 0, 31 + i)
    if (i === 0) {
      // Draw the massive cracked bronze Fallen Cathedral Bell resting on the northern plinth!
      const bx = wall.x + Math.floor(wall.width / 2)
      const by = wall.y + 32
      // Shattered impact crater dark recess
      ctx.fillStyle = '#0c0f1a'
      ctx.fillRect(bx - 36, by - 14, 72, 34)
      // Bell dome (weathered bronze + antique verdigris rim)
      ctx.fillStyle = '#382e29'
      ctx.fillRect(bx - 24, by - 16, 48, 28)
      ctx.fillStyle = '#5c4b3c'
      ctx.fillRect(bx - 20, by - 14, 40, 22)
      ctx.fillStyle = '#856e52'
      ctx.fillRect(bx - 14, by - 12, 22, 16)
      ctx.fillStyle = '#b89b6e'
      ctx.fillRect(bx - 11, by - 10, 10, 6)
      // Wide bell flare rim
      ctx.fillStyle = '#473a32'
      ctx.fillRect(bx - 28, by + 10, 56, 7)
      ctx.fillStyle = '#755f4a'
      ctx.fillRect(bx - 26, by + 10, 52, 3)
      ctx.fillStyle = '#3c6e6a' // subtle verdigris patina
      ctx.fillRect(bx + 10, by + 11, 12, 2)
      ctx.fillRect(bx - 20, by - 6, 4, 8)
      // Dramatic jagged crack across bell face
      drawPixelLine(ctx, bx - 4, by - 11, bx + 2, by - 2, '#0c0a12', 2)
      drawPixelLine(ctx, bx + 2, by - 2, bx - 3, by + 9, '#0c0a12', 2)
      drawPixelLine(ctx, bx + 2, by - 2, bx + 8, by + 5, '#120f1a', 1)
      // Bell crown & broken iron chains draping left/right
      ctx.fillStyle = '#292226'
      ctx.fillRect(bx - 6, by - 20, 12, 5)
      drawPixelLine(ctx, bx - 26, by + 14, wall.x + 14, wall.y + wall.height - 6, '#5c5563', 2)
      drawPixelLine(ctx, bx + 26, by + 14, wall.x + wall.width - 18, wall.y + wall.height - 8, '#5c5563', 2)
    }
  }

  drawPerimeterWalls(ctx, room, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)

  // Branch lanterns: left = cool cyan-teal, right = crimson-gold, center = pale belfry bronze
  const lights: RoomLight[] = [
    { x: 40, y: 138, color: '#78d2e6', core: '#e3fbff', glow: '#296e85', radius: 22, phase: 0.4, flame: true },
    { x: 40, y: 214, color: '#78d2e6', core: '#e3fbff', glow: '#296e85', radius: 22, phase: 1.9, flame: true },
    { x: w - 40, y: 138, color: '#f27874', core: '#ffe8d6', glow: '#992d47', radius: 22, phase: 2.7, flame: true },
    { x: w - 40, y: 214, color: '#f27874', core: '#ffe8d6', glow: '#992d47', radius: 22, phase: 4.1, flame: true },
    { x: 254, y: 122, color: PALETTE.candleMid, core: PALETTE.candleCore, glow: '#785038', radius: 18, phase: 3.3, flame: true },
    { x: 386, y: 122, color: PALETTE.candleMid, core: PALETTE.candleCore, glow: '#785038', radius: 18, phase: 5.0, flame: true },
  ]
  for (const l of lights) drawCandleStand(ctx, l.x, l.y + 3, l.x < 100 ? '#5c8a96' : l.x > w - 100 ? '#a85a68' : PALETTE.tarnishedGold)

  const motes: RoomMote[] = Array.from({ length: 24 }, (_, i) => {
    const mx = 24 + hash2d(i * 11, 41) * (w - 48)
    return {
      x: mx,
      y: 24 + hash2d(i * 17, 53) * (h - 48),
      vx: (hash2d(i, 61) - 0.5) * 3.2,
      vy: -1.6 - hash2d(i, 71) * 2.2,
      phase: hash2d(i, 83) * Math.PI * 2,
      color: mx < 220 ? '#85d6e6' : mx > 420 ? '#f2859c' : '#a8b6d9',
      bright: i % 5 === 0,
    }
  })

  return {
    key: 'R3',
    canvas,
    lights,
    motes,
    ripples: [{ x: 54, y: 174, phase: 0.7, maxR: 11 }],
  }
}

function bakeRoom4Chapel(room: RoomConfig, depth: number, grateOpen: boolean): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R4

  // 1. Submerged dark teal-slate flagstones
  fillFlagstones(ctx, 0, 0, w, h, p.floor, p.bevel, p.mortar, 24, 18, 0.2, 40)

  // Shallow translucent water sheet covering flooded nave & side aisles
  ctx.fillStyle = p.waterTint
  ctx.globalAlpha = 0.42
  ctx.fillRect(depth, depth, w - depth * 2, h - depth * 2)
  ctx.globalAlpha = 1

  // Slightly raised damp stone walkways (east entrance, central altar nave, south lever dais)
  const paths: RoomRect[] = [
    { x: 468, y: 148, width: 156, height: 58 },
    { x: 492, y: 206, width: 62, height: 138 },
    { x: 266, y: 150, width: 114, height: 80 },
  ]
  for (const path of paths) {
    fillFlagstones(ctx, path.x, path.y, path.width, path.height, ['#142430', '#182b38', '#1d3442'], '#2d5166', '#0c161f', 20, 16, 0.14, 45)
    ctx.fillStyle = '#3b6a7d'
    ctx.globalAlpha = 0.45
    ctx.fillRect(path.x, path.y, path.width, 1)
    ctx.fillRect(path.x, path.y + path.height - 1, path.width, 1)
    ctx.globalAlpha = 1
  }

  // Subtle submerged water caustic streaks & inverted reflections below interior arcades
  ctx.save()
  ctx.globalAlpha = 0.24
  for (let i = 0; i < 36; i++) {
    const cx = 24 + Math.floor(hash2d(i, 113) * (w - 60))
    const cy = 24 + Math.floor(hash2d(i, 127) * (h - 48))
    ctx.fillStyle = i % 2 === 0 ? p.ripple : '#336578'
    ctx.fillRect(cx, cy, 10 + (i % 14), 1)
  }
  ctx.restore()

  // Mechanical iron chain channel connecting chapel-lever (522,313) straight to south grate (522,344)
  ctx.fillStyle = '#0c151c'
  ctx.fillRect(519, 312, 6, 36)
  ctx.fillStyle = grateOpen ? PALETTE.grate.openGlow : PALETTE.grate.rustLight
  for (let cy = 315; cy < 346; cy += 4) ctx.fillRect(521, cy, 2, 2)

  // Interior walls: submerged chapel arcades & broken stone pews + mossy pulpit
  for (let i = 0; i < room.walls.length; i++) {
    const wall = room.walls[i]
    // Soft water reflection cast directly underneath each wall
    ctx.save()
    ctx.globalAlpha = 0.22
    ctx.fillStyle = '#2c5b6e'
    ctx.fillRect(wall.x + 4, wall.y + wall.height + 4, wall.width - 8, 12)
    ctx.restore()

    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, true, 41 + i)
    // Broken chapel pew planks & damp moss along the two long colonnade walls
    if (wall.width > 200) {
      for (let px = wall.x + 14; px < wall.x + wall.width - 18; px += 36) {
        ctx.fillStyle = '#2d4d46' // damp moss
        ctx.fillRect(px, wall.y + 3, 12, 3)
        ctx.fillStyle = '#382a2a' // weathered submerged pew wood
        ctx.fillRect(px + 4, wall.y + wall.height - 12, 22, 6)
        ctx.fillStyle = '#543f3d'
        ctx.fillRect(px + 4, wall.y + wall.height - 12, 22, 1)
      }
    }
  }

  drawPerimeterWalls(ctx, room, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)

  const lights: RoomLight[] = [
    { x: 586, y: 138, color: '#82e0d4', core: '#e6fffb', glow: '#296b6b', radius: 22, phase: 0.6, flame: true },
    { x: 586, y: 214, color: '#82e0d4', core: '#e6fffb', glow: '#296b6b', radius: 22, phase: 2.1, flame: true },
    { x: 486, y: 312, color: grateOpen ? '#7ef0d0' : '#f09d78', core: '#fff2db', glow: grateOpen ? '#2b7a6b' : '#7a3c35', radius: 20, phase: 3.4, flame: true },
    { x: 558, y: 312, color: grateOpen ? '#7ef0d0' : '#f09d78', core: '#fff2db', glow: grateOpen ? '#2b7a6b' : '#7a3c35', radius: 20, phase: 4.6, flame: true },
    { x: 162, y: 176, color: '#7cc7e6', core: '#e0f8ff', glow: '#245873', radius: 20, phase: 1.2, flame: true },
  ]
  for (const l of lights) drawCandleStand(ctx, l.x, l.y + 3, '#4e787d')

  const motes: RoomMote[] = Array.from({ length: 22 }, (_, i) => ({
    x: 24 + hash2d(i * 7, 131) * (w - 48),
    y: 24 + hash2d(i * 13, 149) * (h - 48),
    vx: (hash2d(i, 157) - 0.5) * 2.5,
    vy: -1.4 - hash2d(i, 163) * 1.8,
    phase: hash2d(i, 173) * Math.PI * 2,
    color: i % 3 === 0 ? '#a8f0e2' : p.ripple,
    bright: i % 4 === 0,
  }))

  const ripples: WaterRipple[] = [
    { x: 112, y: 184, phase: 0.2, maxR: 15 },
    { x: 248, y: 146, phase: 1.7, maxR: 14 },
    { x: 382, y: 208, phase: 3.1, maxR: 16 },
    { x: 168, y: 312, phase: 4.5, maxR: 13 },
    { x: 422, y: 316, phase: 2.4, maxR: 14 },
    { x: 320, y: 44, phase: 5.2, maxR: 12 },
  ]

  return { key: `R4:${grateOpen}`, canvas, lights, motes, ripples }
}

function bakeRoom5RiftSteps(room: RoomConfig, depth: number): BakedRoom {
  const { x: w, y: h } = room.size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R5

  fillFlagstones(ctx, 0, 0, w, h, p.floor, p.bevel, p.mortar, 24, 18, 0.3, 50)

  // Vertical stepped stone risers ascending west -> east
  const stepXs = [108, 224, 384, 476, 560, 636]
  for (const sx of stepXs) {
    ctx.fillStyle = '#0c0610'
    ctx.fillRect(sx - 3, depth, 3, h - depth * 2)
    ctx.fillStyle = '#382142'
    ctx.fillRect(sx, depth, 2, h - depth * 2)
    ctx.fillStyle = '#4e2f5c'
    ctx.fillRect(sx + 2, depth, 1, h - depth * 2)
  }

  // Deep crimson-plum ceremonial runner with tarnished gold trim leading to R6 boss door (east, y=118)
  ctx.fillStyle = '#2d1224'
  ctx.fillRect(depth, 198, 430, 46)
  ctx.fillRect(408, 96, 46, 148)
  ctx.fillRect(408, 96, w - depth - 408, 46)
  ctx.fillStyle = p.gold
  ctx.globalAlpha = 0.52
  ctx.fillRect(depth, 200, 430, 1)
  ctx.fillRect(depth, 241, 430, 1)
  ctx.fillRect(410, 98, w - depth - 410, 1)
  ctx.fillRect(410, 139, w - depth - 410, 1)
  ctx.globalAlpha = 1

  // Glowing arcane soul-rift cracks across the eastern upper landing
  const fissures: [number, number, number, number][] = [
    [470, 74, 512, 92],
    [512, 92, 548, 80],
    [522, 168, 568, 190],
    [568, 190, 616, 178],
    [310, 162, 344, 182],
  ]
  for (const [x0, y0, x1, y1] of fissures) {
    drawPixelLine(ctx, x0, y0, x1, y1, '#47132c', 3)
    drawPixelLine(ctx, x0, y0, x1, y1, p.accent, 1)
  }

  // Ominous crimson-violet boss approach glow spilling from the east archway (w-16, 118)
  const bossGlow = ctx.createRadialGradient(w - 16, 118, 10, w - 16, 118, 115)
  bossGlow.addColorStop(0, 'rgba(227, 100, 134, 0.28)')
  bossGlow.addColorStop(0.55, 'rgba(130, 38, 96, 0.12)')
  bossGlow.addColorStop(1, 'rgba(23, 14, 27, 0)')
  ctx.fillStyle = bossGlow
  ctx.fillRect(w - 140, 16, 140, 220)

  // Imposing gothic archway stone piers framing east boss entrance
  ctx.fillStyle = '#331c3d'
  ctx.fillRect(w - 30, 72, 14, 14)
  ctx.fillRect(w - 30, 150, 14, 14)
  ctx.fillStyle = p.gold
  ctx.fillRect(w - 29, 73, 12, 2)
  ctx.fillRect(w - 29, 151, 12, 2)

  for (const wall of room.walls) {
    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, false, 52)
  }
  drawPerimeterWalls(ctx, room, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)

  // Flanking dark-gold candelabras along the stepped aisle & boss doorway
  const candelabra: [number, number][] = [
    [94, 184], [94, 258], [286, 168], [374, 168],
    [454, 80], [454, 154], [658, 76], [658, 158],
  ]
  const lights: RoomLight[] = candelabra.map(([cx, cy], idx) => {
    drawCandleStand(ctx, cx, cy, p.gold)
    const nearBoss = cx > 600
    return {
      x: cx,
      y: cy - 3,
      color: nearBoss ? '#ff698f' : '#f29a63',
      core: nearBoss ? '#ffdce6' : PALETTE.candleCore,
      glow: nearBoss ? '#991f4a' : '#8f383e',
      radius: nearBoss ? 24 : 19,
      phase: idx * 1.1,
      flame: true,
    }
  })

  const motes: RoomMote[] = Array.from({ length: 26 }, (_, i) => ({
    x: 24 + hash2d(i * 11, 181) * (w - 48),
    y: 24 + hash2d(i * 17, 193) * (h - 48),
    vx: (hash2d(i, 197) - 0.5) * 3.5,
    vy: -2.4 - hash2d(i, 211) * 2.8,
    phase: hash2d(i, 223) * Math.PI * 2,
    color: i % 3 === 0 ? p.accent : PALETTE.candleMid,
    bright: i % 4 === 0,
  }))

  return { key: 'R5', canvas, lights, motes, ripples: [] }
}

function bakeRoom6Forehall(room: RoomConfig, depth: number): BakedRoom {
  const { x: w, y: h } = room.size
  const chamberLeft = room.boss?.chamberLeft ?? 389
  const canvas = document.createElement('canvas')
  canvas.width = chamberLeft
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  const p = PALETTE.rooms.R6

  // Forehall matches M5 obsidian cathedral stone exactly for a seamless transition into GothicArenaRenderer
  fillFlagstones(ctx, 0, 0, chamberLeft, h, p.floor, p.bevel, p.mortar, 24, 18, 0.25, 60)

  // Ceremonial carpet aligned identically with M5 arena horizontal runner at cy = 270
  const cy = Math.floor(h / 2)
  ctx.fillStyle = '#21142b'
  ctx.fillRect(depth, cy - 30, chamberLeft - depth, 60)
  ctx.fillStyle = PALETTE.tarnishedGold
  ctx.globalAlpha = 0.55
  ctx.fillRect(depth, cy - 28, chamberLeft - depth, 1)
  ctx.fillRect(depth, cy + 27, chamberLeft - depth, 1)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#2d1b3b'
  ctx.fillRect(depth, cy - 24, chamberLeft - depth, 1)
  ctx.fillRect(depth, cy + 23, chamberLeft - depth, 1)

  // Subtle etched XII-scar vestibule seal in front of the sanctum gate
  drawPixelRing(ctx, 314, cy, 24, PALETTE.ritualLine, 0.8)
  drawPixelRing(ctx, 314, cy, 16, PALETTE.ritualGlow, 0.55, true)

  // Interior walls inside forehall (including the partition piers at x=365)
  for (const wall of room.walls) {
    if (wall.x >= chamberLeft) continue
    drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, false, 62)
  }

  // Forehall perimeter (north, south, west)
  const foreConfig: RoomConfig = { ...room, size: { x: chamberLeft, y: h } }
  drawPerimeterWalls(ctx, foreConfig, depth, p.wallBase, p.wallTrim, p.wallCap, p.mortar)
  // Clear right-side perimeter wall of forehall so it opens seamlessly into the Boss Arena!
  fillFlagstones(ctx, chamberLeft - depth, depth, depth, h - depth * 2, p.floor, p.bevel, p.mortar, 24, 18, 0.2, 63)
  for (const wall of room.walls) {
    if (wall.x + wall.width > chamberLeft - depth && wall.x < chamberLeft) {
      drawGothicBlock(ctx, wall, p.wallBase, p.wallTrim, p.wallCap, p.mortar, false, 64)
    }
  }

  const braziers: [number, number][] = [
    [134, 212], [134, 326], [280, 212], [280, 326], [352, 214], [352, 324],
  ]
  const lights: RoomLight[] = braziers.map(([bx, by], idx) => {
    drawCandleStand(ctx, bx, by, PALETTE.antiqueGold)
    return {
      x: bx,
      y: by - 3,
      color: idx >= 4 ? '#f5769c' : PALETTE.candleMid,
      core: idx >= 4 ? '#ffe0ec' : PALETTE.candleCore,
      glow: idx >= 4 ? '#942654' : PALETTE.candleGlow,
      radius: 21,
      phase: idx * 1.25,
      flame: true,
    }
  })

  const motes: RoomMote[] = Array.from({ length: 16 }, (_, i) => ({
    x: 20 + hash2d(i * 9, 233) * (chamberLeft - 44),
    y: 24 + hash2d(i * 13, 241) * (h - 48),
    vx: (hash2d(i, 251) - 0.5) * 3.0,
    vy: -2.0 - hash2d(i, 257) * 2.4,
    phase: hash2d(i, 263) * Math.PI * 2,
    color: i % 3 === 0 ? PALETTE.candleMid : '#8775ab',
    bright: i % 4 === 0,
  }))

  return { key: 'R6', canvas, lights, motes, ripples: [] }
}

const roomCache = new Map<RoomId, BakedRoom>()

function getBakedRoom(world: WorldState): BakedRoom {
  const id = world.roomId
  const grateOpen = world.isOpen('chapel-grate')
  const key = id === 'R1' || id === 'R4' ? `${id}:${grateOpen}` : id
  const existing = roomCache.get(id)
  if (existing && existing.key === key) return existing

  const depth = world.tuning.wallThickness
  let baked: BakedRoom
  switch (id) {
    case 'R0': baked = bakeRoom0Ferry(world.room, depth); break
    case 'R1': baked = bakeRoom1Sanctuary(world.room, depth, grateOpen); break
    case 'R2': baked = bakeRoom2Gallery(world.room, depth); break
    case 'R3': baked = bakeRoom3Courtyard(world.room, depth); break
    case 'R4': baked = bakeRoom4Chapel(world.room, depth, grateOpen); break
    case 'R5': baked = bakeRoom5RiftSteps(world.room, depth); break
    case 'R6': baked = bakeRoom6Forehall(world.room, depth); break
  }
  roomCache.set(id, baked)
  return baked
}

function drawDoor(ctx: CanvasRenderingContext2D, world: WorldState, door: RoomDoor, time: number): void {
  const { size } = world.room
  const depth = world.tuning.wallThickness
  const { x, y, width, height } = doorRect(size, door, depth)
  const locked = world.bossActive || (door.shortcut !== undefined && !world.isOpen(door.shortcut))
  const isHorizontal = horizontalEdge(door.side)

  if (locked) {
    // Heavy rusted gothic iron portcullis + diagonal chains
    ctx.fillStyle = PALETTE.grate.rustDark
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = PALETTE.grate.rustMid
    ctx.fillRect(x + 1, y + 1, width - 2, height - 2)
    if (isHorizontal) {
      for (let bx = x + 4; bx < x + width - 2; bx += 7) {
        ctx.fillStyle = '#0d080c'
        ctx.fillRect(bx - 1, y, 4, height)
        ctx.fillStyle = PALETTE.grate.rustLight
        ctx.fillRect(bx, y + 1, 2, height - 2)
      }
      ctx.fillStyle = PALETTE.grate.chain
      ctx.fillRect(x, y + Math.floor(height / 2) - 1, width, 2)
    } else {
      for (let by = y + 4; by < y + height - 2; by += 7) {
        ctx.fillStyle = '#0d080c'
        ctx.fillRect(x, by - 1, width, 4)
        ctx.fillStyle = PALETTE.grate.rustLight
        ctx.fillRect(x + 1, by, width - 2, 2)
      }
      ctx.fillStyle = PALETTE.grate.chain
      ctx.fillRect(x + Math.floor(width / 2) - 1, y, 2, height)
      // Crossed padlock seal at center
      const mx = Math.round(x + width / 2)
      const my = Math.round(y + height / 2)
      ctx.fillStyle = '#140b10'
      ctx.fillRect(mx - 4, my - 4, 8, 8)
      ctx.fillStyle = world.bossActive ? PALETTE.signalRed : '#b87668'
      ctx.fillRect(mx - 2, my - 2, 4, 4)
    }
  } else {
    // Open gothic archway with subtle guiding threshold glow
    const glowColor = door.shortcut ? PALETTE.grate.openGlow
      : door.destination === 'R6' ? PALETTE.signalRed
        : door.destination === 'R4' ? '#6cc7d9'
          : PALETTE.antiqueGold
    ctx.fillStyle = '#0b0812'
    ctx.fillRect(x, y, width, height)
    const pulse = 0.24 + 0.12 * Math.sin(time * 2.8 + door.center * 0.05)
    ctx.save()
    ctx.globalAlpha = pulse
    ctx.fillStyle = glowColor
    ctx.fillRect(x + 2, y + 2, width - 4, height - 4)
    ctx.restore()

    // Carved stone arch jambs flanking the doorway
    ctx.fillStyle = '#4e3f66'
    if (isHorizontal) {
      ctx.fillRect(x, y, 3, height)
      ctx.fillRect(x + width - 3, y, 3, height)
      ctx.fillStyle = glowColor
      ctx.globalAlpha = 0.65
      ctx.fillRect(x + 4, door.side === 'north' ? y + height - 2 : y + 1, width - 8, 1)
      // Raised portcullis teeth when shortcut is opened
      if (door.shortcut) {
        ctx.fillStyle = PALETTE.grate.openGlow
        for (let bx = x + 7; bx < x + width - 6; bx += 8) ctx.fillRect(bx, y + 1, 2, 3)
      }
    } else {
      ctx.fillRect(x, y, width, 3)
      ctx.fillRect(x, y + height - 3, width, 3)
      ctx.fillStyle = glowColor
      ctx.globalAlpha = 0.65
      ctx.fillRect(door.side === 'west' ? x + width - 2 : x + 1, y + 4, 1, height - 8)
      if (door.shortcut) {
        ctx.fillStyle = PALETTE.grate.openGlow
        for (let by = y + 7; by < y + height - 6; by += 8) ctx.fillRect(x + 1, by, 3, 2)
      }
    }
    ctx.globalAlpha = 1
  }

  // Clean dark-gothic destination tag pill
  const label = world.bossActive ? '战斗封锁' : locked ? '反锁铁栅' : door.destination
  const labelX = isHorizontal ? door.center : door.side === 'west' ? depth + 24 : size.x - depth - 24
  const labelY = isHorizontal ? (door.side === 'north' ? depth + 12 : size.y - depth - 12) : door.center - door.width / 2 - 2

  ctx.font = 'bold 9px "Microsoft YaHei", system-ui, sans-serif'
  const textW = Math.ceil(ctx.measureText(label).width)
  const pillW = textW + 10
  const pillH = 13
  const px = Math.round(labelX - pillW / 2)
  const py = Math.round(labelY - pillH / 2)

  ctx.fillStyle = 'rgba(12, 9, 20, 0.82)'
  ctx.fillRect(px, py, pillW, pillH)
  ctx.strokeStyle = locked ? '#8f4c58' : door.shortcut ? '#5db8a6' : '#6b5678'
  ctx.lineWidth = 1
  ctx.strokeRect(px + 0.5, py + 0.5, pillW - 1, pillH - 1)

  ctx.fillStyle = locked ? '#f0b2a8' : door.shortcut ? '#a6f0df' : '#ebd9b5'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, Math.round(labelX), Math.round(labelY + 0.5))
  ctx.textBaseline = 'alphabetic'
}

function pickupColor(id: string): { main: string; core: string; deep: string } {
  if (id.includes('frost')) return PALETTE.elements.frost
  if (id.includes('lightning')) return PALETTE.elements.lightning
  if (id.includes('crimson')) return { main: '#ff6e91', core: '#ffe0eb', deep: '#8f2447' }
  if (id.includes('relic') && id.includes('chapel')) return { main: PALETTE.staffMain, core: '#ffffff', deep: PALETTE.staffDeep }
  if (id.includes('sunder')) return { main: '#f2c179', core: '#fff5d6', deep: '#8a5d29' }
  return { main: '#8ae8cc', core: '#ebfff8', deep: '#2d6e5d' }
}

function drawInteractable(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  point: InteractionPoint,
  active: boolean,
  time: number,
): void {
  const bank = getWorldSpriteBank()
  const x = Math.round(point.position.x)
  const y = Math.round(point.position.y)
  const ferry = world.roomId === 'R0'

  if (point.kind === 'sanctuary') {
    // 1. 安魂圣所: Warm golden sacred flame pedestal + sanctuary aura ring
    drawPixelEllipseShadow(ctx, x, y + 4, 11, 4, '#08050f', 0.72)
    const pulse = 0.22 + 0.08 * Math.sin(time * 3.1)
    ctx.save()
    ctx.globalAlpha = pulse
    ctx.fillStyle = '#d99e52'
    ctx.beginPath()
    ctx.arc(x, y - 5, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    drawPixelRing(ctx, x, y + 2, 13, PALETTE.antiqueGold, active ? 0.85 : 0.4, true)
    stampSprite(ctx, bank.props.sanctuary, x, y + 3)
    // Dancing sacred golden-white flame
    const sway = Math.sin(time * 9) > 0.35 ? 1 : Math.sin(time * 9) < -0.35 ? -1 : 0
    ctx.fillStyle = PALETTE.candleMid
    ctx.fillRect(x - 2, y - 13, 5, 4)
    ctx.fillRect(x - 1 + sway, y - 16, 3, 4)
    ctx.fillStyle = PALETTE.candleCore
    ctx.fillRect(x - 1, y - 13, 3, 3)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x, y - 12, 1, 2)
    // Rising golden motes
    for (let i = 0; i < 2; i++) {
      const rise = (time * 12 + i * 7) % 14
      const mx = x + Math.sin(time * 3 + i * 3) * 4
      ctx.fillStyle = i === 0 ? PALETTE.candleCore : PALETTE.antiqueGold
      ctx.fillRect(Math.round(mx), Math.round(y - 14 - rise), 1, 1)
    }
  } else if (point.kind === 'altar') {
    // 2. 刻痕祭坛: Crimson-scar stone pedestal + quiet smoldering crimson fire
    drawPixelEllipseShadow(ctx, x, y + 4, 10, 4, '#08050f', 0.72)
    ctx.save()
    ctx.globalAlpha = 0.2 + 0.08 * Math.sin(time * 3.6)
    ctx.fillStyle = '#c4315c'
    ctx.beginPath()
    ctx.arc(x, y - 4, 19, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    drawPixelRing(ctx, x, y + 2, 12, '#d9577d', active ? 0.85 : 0.38, true)
    stampSprite(ctx, bank.props.altar, x, y + 3)
    const sway = Math.sin(time * 10 + 1) > 0.3 ? 1 : -1
    ctx.fillStyle = '#c92e57'
    ctx.fillRect(x - 2, y - 12, 4, 3)
    ctx.fillStyle = PALETTE.signalRed
    ctx.fillRect(x - 1 + (sway > 0 ? 1 : 0), y - 14, 2, 3)
    ctx.fillStyle = '#ffd6e2'
    ctx.fillRect(x, y - 11, 1, 2)
  } else if (point.kind === 'pickup') {
    // 3. 遗物拾取点: Stone plinth + gently bobbing luminous relic crystal/sigil
    const col = pickupColor(point.id)
    const bob = Math.round(Math.sin(time * 4.2 + x * 0.1) * 2)
    drawPixelEllipseShadow(ctx, x, y + 4, 8, 3, '#08050f', 0.65)
    ctx.save()
    ctx.globalAlpha = 0.2 + 0.08 * Math.sin(time * 4.2)
    ctx.fillStyle = col.main
    ctx.beginPath()
    ctx.arc(x, y - 5 + bob, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    stampSprite(ctx, bank.props.pedestal, x, y + 3)
    drawPixelDiamond(ctx, x, y - 7 + bob, 4, col.deep)
    drawPixelDiamond(ctx, x, y - 7 + bob, 3, col.main, col.core)
    drawPixelSpark(ctx, x, y - 7 + bob, 4 + (Math.sin(time * 7) > 0.3 ? 1 : 0), col.main, '#ffffff')
  } else if (point.kind === 'memory') {
    // 4. 记忆残响 / 碑文: Ethereal star-wisp in R0, lectern/inscription in R1/R5, floating violet wisp elsewhere
    if (ferry) {
      const bob = Math.sin(time * 2.6 + x * 0.05) * 2.5
      const r = 9 + Math.round(Math.sin(time * 2.4 + x) * 2)
      ctx.save()
      ctx.globalAlpha = 0.2 + 0.1 * Math.sin(time * 2.6 + x)
      ctx.fillStyle = PALETTE.ferry.moonSoft
      ctx.beginPath()
      ctx.arc(x, y - 4 + bob, 16, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      drawPixelRing(ctx, x, y - 4 + bob, r, PALETTE.ferry.echoMain, 0.55, true)
      drawPixelSpark(ctx, x, y - 4 + bob, 5, PALETTE.ferry.moonSoft, '#ffffff')
      drawPixelDiamond(ctx, x, y - 4 + bob, 2, PALETTE.ferry.echoMain, '#ffffff')
    } else if (point.id.includes('register') || point.id.includes('inscription')) {
      drawPixelEllipseShadow(ctx, x, y + 4, 8, 3, '#08050f', 0.65)
      stampSprite(ctx, bank.props.lectern, x, y + 3)
      const bob = Math.round(Math.sin(time * 3.8))
      drawPixelSpark(ctx, x, y - 10 + bob, 3, '#c9b3f5', '#ffffff')
    } else {
      const bob = Math.sin(time * 3.4 + x * 0.08) * 2
      drawPixelEllipseShadow(ctx, x, y + 4, 6, 2, '#08050f', 0.5)
      ctx.save()
      ctx.globalAlpha = 0.18 + 0.08 * Math.sin(time * 3.4)
      ctx.fillStyle = '#a88de6'
      ctx.beginPath()
      ctx.arc(x, y - 5 + bob, 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      drawPixelRing(ctx, x, y - 5 + bob, 7, '#bda4f5', 0.45, true)
      drawPixelSpark(ctx, x, y - 5 + bob, 5, '#c6b0fa', '#ffffff')
      ctx.fillStyle = '#a78ce6'
      ctx.fillRect(x, Math.round(y + 1 + bob * 0.4), 1, 3)
    }
  } else if (point.kind === 'shortcut_lever') {
    // 5. 铁栅拉闸: Distinct unpulled (closed/rust) vs pulled (open/teal) mechanical lever
    const open = world.isOpen(point.shortcut)
    drawPixelEllipseShadow(ctx, x, y + 3, 7, 3, '#08050f', 0.65)
    stampSprite(ctx, open ? bank.props.leverOpen : bank.props.leverClosed, x, y + 2)
    drawPixelSpark(ctx, open ? x + 5 : x - 5, y - 6, 2, open ? '#8ef5dc' : '#ff9982', '#ffffff')
  } else if (point.kind === 'shortcut_gate') {
    // Locked grate prompt glint
    const pulse = 2 + (Math.sin(time * 5) > 0 ? 1 : 0)
    drawPixelSpark(ctx, x - 3, y, pulse, '#e89680', '#ffdfd4')
  } else if (point.kind === 'ferry_stele') {
    // 6. 渡口石碑: Towering moonlit monolith with serene radiating moon-white aura
    drawPixelEllipseShadow(ctx, x, y + 5, 11, 4, '#06101f', 0.72)
    const auraR = 24 + Math.round(Math.sin(time * 2.0) * 3)
    ctx.save()
    ctx.globalAlpha = 0.18 + 0.08 * Math.sin(time * 2.2)
    ctx.fillStyle = PALETTE.ferry.moonSoft
    ctx.beginPath()
    ctx.arc(x, y - 7, auraR, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    drawPixelRing(ctx, x, y + 2, 16, PALETTE.ferry.moonSoft, 0.55, true)
    stampSprite(ctx, bank.props.ferryStele, x, y + 4)
    drawPixelSpark(ctx, x, y - 14, 3 + (Math.sin(time * 4) > 0.3 ? 1 : 0), PALETTE.ferry.moonSoft, '#ffffff')
  } else if (point.kind === 'boss_gate') {
    // Ornate sealed boss sanctum door crest before engagement
    const gate = world.room.boss?.gate
    if (gate) {
      ctx.fillStyle = '#1b0f21'
      ctx.fillRect(gate.x, gate.y, gate.width, gate.height)
      ctx.fillStyle = '#361c3d'
      ctx.fillRect(gate.x + 2, gate.y + 2, gate.width - 4, gate.height - 4)
      ctx.fillStyle = PALETTE.antiqueGold
      ctx.fillRect(gate.x + 2, gate.y + 2, 2, gate.height - 4)
      ctx.fillRect(gate.x + gate.width - 4, gate.y + 2, 2, gate.height - 4)
      for (let by = gate.y + 12; by < gate.y + gate.height - 8; by += 14) {
        ctx.fillStyle = '#4e274f'
        ctx.fillRect(gate.x + 5, by, gate.width - 10, 2)
      }
      const gx = Math.round(gate.x + gate.width / 2)
      const gy = Math.round(gate.y + gate.height / 2)
      drawPixelRing(ctx, gx, gy, 9, '#d95782', 0.72)
      drawPixelSpark(ctx, gx, gy, 4, PALETTE.signalRed, '#ffe0ec')
    }
  }

  // Active interactable focus ring & sleek [F] keycap badge
  if (active) {
    const ringColor = ferry ? PALETTE.ferry.moonCore : PALETTE.antiqueGold
    drawPixelRing(ctx, x, y, 14 + Math.round(Math.sin(time * 6) * 1), ringColor, 0.85, true)
    const by = y - (point.kind === 'ferry_stele' || point.kind === 'sanctuary' ? 24 : 20)
    ctx.fillStyle = ferry ? '#0d1f38' : '#161021'
    ctx.fillRect(x - 6, by - 7, 13, 12)
    ctx.strokeStyle = ringColor
    ctx.lineWidth = 1
    ctx.strokeRect(x - 5.5, by - 6.5, 12, 11)
    ctx.fillStyle = ferry ? '#f0faff' : '#fff2d6'
    ctx.font = 'bold 9px ui-monospace, Consolas, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('F', x + 0.5, by - 0.5)
    ctx.textBaseline = 'alphabetic'
  }
}

export function drawWorldLayout(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  time = 0,
  drawChamber?: () => void,
): void {
  const baked = getBakedRoom(world)
  ctx.drawImage(baked.canvas, 0, 0)
  drawChamber?.()

  // Dynamic gentle water ripples (R0 & R4 & R3 west puddle)
  for (const rip of baked.ripples) {
    const progress = ((time * 0.42 + rip.phase) % 1)
    const r = Math.max(2, Math.round(progress * rip.maxR))
    const alpha = (1 - progress) * (world.roomId === 'R0' ? 0.34 : 0.42)
    drawPixelRing(ctx, rip.x, rip.y, r, world.roomId === 'R0' ? PALETTE.ferry.moonSoft : PALETTE.rooms.R4.ripple, alpha)
  }

  // Dynamic R0 water sparkle & slow starlight glints
  if (world.roomId === 'R0') {
    for (let i = 0; i < 12; i++) {
      const shimmer = Math.sin(time * 2.1 + i * 1.3)
      if (shimmer < 0.2) continue
      const sx = 190 + ((i * 29) % 98)
      const sy = i % 2 === 0 ? 46 + (i * 5) % 24 : 202 + (i * 5) % 22
      ctx.save()
      ctx.globalAlpha = (shimmer - 0.2) * 0.65
      ctx.fillStyle = PALETTE.ferry.moonCore
      ctx.fillRect(sx, sy, 3, 1)
      ctx.restore()
    }
  }

  // Dynamic flickering candles, braziers & spirit lanterns
  for (const light of baked.lights) {
    const flicker = Math.sin(time * (light.flame ? 10.5 : 2.6) + light.phase)
      + Math.sin(time * (light.flame ? 18 : 4.1) + light.phase * 1.5) * 0.45
    const glowR = light.radius + Math.round(flicker * 1.5)
    ctx.save()
    ctx.globalAlpha = (light.flame ? 0.13 : 0.16) + flicker * 0.025
    ctx.fillStyle = light.glow
    ctx.beginPath()
    ctx.arc(light.x, light.y, Math.max(4, glowR), 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    if (light.flame) {
      const flameH = flicker > 0.25 ? 4 : 3
      const sway = flicker > 0.45 ? 1 : flicker < -0.45 ? -1 : 0
      ctx.fillStyle = light.color
      ctx.fillRect(light.x - 1, light.y - flameH, 3, flameH - 1)
      ctx.fillRect(light.x + sway, light.y - flameH - 1, 1, 2)
      ctx.fillStyle = light.core
      ctx.fillRect(light.x, light.y - 2, 1, 2)
    } else {
      drawPixelSpark(ctx, light.x, light.y, flicker > 0.3 ? 2 : 1, light.color, light.core)
    }
  }

  // Doors & R6 active Boss Gate Arcane Barrier
  for (const door of world.room.doors) drawDoor(ctx, world, door, time)
  if (world.bossActive && world.room.boss) {
    const { x, y, width, height } = world.room.boss.gate
    ctx.fillStyle = '#240c1f'
    ctx.fillRect(x, y, width, height)
    const pulse = 0.65 + 0.3 * Math.sin(time * 6.5)
    ctx.save()
    ctx.globalAlpha = pulse
    ctx.fillStyle = PALETTE.bossPhase2Glow
    for (let bar = y + 4; bar < y + height - 2; bar += 8) ctx.fillRect(x + 2, bar, width - 4, 2)
    ctx.fillStyle = '#ffd6eb'
    ctx.fillRect(x + Math.floor(width / 2) - 1, y + 2, 2, height - 4)
    ctx.restore()
  }

  // Interactable pixel objects
  const nearest = world.nearest
  for (const point of world.room.points) {
    if (!world.isPointVisible(point)) continue
    drawInteractable(ctx, world, point, nearest === point, time)
  }

  // Lightweight drifting foreground motes (stardust in R0, moon-dust/embers in R1-R6)
  const innerW = Math.max(40, baked.canvas.width - 36)
  const innerH = Math.max(40, baked.canvas.height - 36)
  for (const m of baked.motes) {
    const mx = 18 + (((m.x - 18 + time * m.vx) % innerW) + innerW) % innerW
    const my = 18 + (((m.y - 18 + time * m.vy) % innerH) + innerH) % innerH
    const alpha = (world.roomId === 'R0' ? 0.28 : 0.16) + 0.18 * Math.sin(time * 2.2 + m.phase)
    if (alpha <= 0.05) continue
    ctx.save()
    ctx.globalAlpha = alpha
    if (m.bright && world.roomId === 'R0') {
      drawPixelSpark(ctx, mx, my, 1, m.color, '#ffffff')
    } else {
      ctx.fillStyle = m.color
      ctx.fillRect(Math.round(mx), Math.round(my), 1, 1)
    }
    ctx.restore()
  }
}

export function drawWorldVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  roomId: RoomId,
  lowHp: boolean,
): void {
  ctx.save()
  const cx = width / 2
  const cy = height / 2
  const grad = ctx.createRadialGradient(cx, cy, height * 0.36, cx, cy, width * 0.65)
  if (roomId === 'R0') {
    grad.addColorStop(0, 'rgba(10, 24, 46, 0)')
    grad.addColorStop(0.72, 'rgba(10, 22, 42, 0.12)')
    grad.addColorStop(1, 'rgba(7, 16, 32, 0.4)')
  } else {
    grad.addColorStop(0, 'rgba(8, 6, 14, 0)')
    grad.addColorStop(0.75, 'rgba(8, 6, 14, 0.14)')
    grad.addColorStop(1, lowHp ? 'rgba(68, 12, 28, 0.48)' : 'rgba(8, 6, 14, 0.38)')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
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
    if (!world.isPointVisible(point)) continue
    ctx.beginPath()
    ctx.arc(point.position.x, point.position.y, point.radius ?? world.tuning.interactionRadius, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.strokeStyle = '#9af6d1'
  ctx.strokeRect(world.position.x - radius, world.position.y - radius, radius * 2, radius * 2)
}
