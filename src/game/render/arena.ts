import type { Vec2 } from '../core/geometry'
import { PALETTE } from './palette'
import { drawPixelRing, drawPixelSpark } from './pixel-art'

interface Brazier {
  x: number
  y: number
  phase: number
}

interface DustMote {
  x: number
  y: number
  speedX: number
  speedY: number
  phase: number
  warm: boolean
}

function hash2d(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000
}

export class GothicArenaRenderer {
  private cache: HTMLCanvasElement | null = null
  private cachedW = 0
  private cachedH = 0
  private braziers: Brazier[] = []
  private motes: DustMote[] = []

  private bake(width: number, height: number): void {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false

    // 1. Base obsidian stone fill
    ctx.fillStyle = PALETTE.stoneDarkest
    ctx.fillRect(0, 0, width, height)

    // 2. Weathered 3/4 cathedral flagstones (low-contrast dark purple-charcoal)
    const tileW = 24
    const tileH = 18
    const tones = [PALETTE.stoneDarkest, PALETTE.stoneDark, PALETTE.stoneMid, '#191425']
    for (let row = 0; row * tileH < height; row++) {
      const offset = (row % 2) * (tileW / 2)
      for (let col = -1; col * tileW < width + tileW; col++) {
        const tx = col * tileW + offset
        const ty = row * tileH
        const r = hash2d(col + 17, row + 31)
        ctx.fillStyle = tones[Math.floor(r * tones.length)]
        ctx.fillRect(tx + 1, ty + 1, tileW - 1, tileH - 1)

        // Subtle top-left bevel highlight on some stones
        if (r > 0.62) {
          ctx.fillStyle = PALETTE.stoneLight
          ctx.fillRect(tx + 1, ty + 1, tileW - 2, 1)
        }
        // Subtle weathered pit/crack pixels
        if (r < 0.28) {
          ctx.fillStyle = PALETTE.mortar
          const cx = tx + 4 + Math.floor(hash2d(col + 5, row + 9) * (tileW - 10))
          const cy = ty + 4 + Math.floor(hash2d(col + 11, row + 3) * (tileH - 8))
          ctx.fillRect(cx, cy, 3, 1)
          ctx.fillRect(cx + 2, cy + 1, 2, 1)
        }
        // Dark mortar joints
        ctx.fillStyle = PALETTE.mortar
        ctx.fillRect(tx, ty, tileW, 1)
        ctx.fillRect(tx, ty, 1, tileH)
      }
    }

    // 3. Subtle dark stone aisle carpet / runner leading horizontally through the altar
    const cx = Math.floor(width / 2)
    const cy = Math.floor(height / 2)
    const runnerHalfH = 26
    ctx.fillStyle = '#1d1426'
    ctx.fillRect(14, cy - runnerHalfH, width - 28, runnerHalfH * 2)
    ctx.fillStyle = '#281c36'
    ctx.fillRect(14, cy - runnerHalfH, width - 28, 1)
    ctx.fillRect(14, cy + runnerHalfH - 1, width - 28, 1)
    ctx.fillStyle = '#231830'
    ctx.fillRect(14, cy - runnerHalfH + 3, width - 28, 1)
    ctx.fillRect(14, cy + runnerHalfH - 4, width - 28, 1)

    // 4. Central 12-Scar Gothic Ritual Circle (deliberately low-contrast so combat tells dominate)
    const outerR = Math.round(Math.min(width, height) * 0.34)
    const midR = Math.round(outerR * 0.78)
    const innerR = Math.round(outerR * 0.42)

    // Subtle darkened altar slab interior
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2)
    ctx.fillStyle = '#15101f'
    ctx.globalAlpha = 0.55
    ctx.fill()
    ctx.restore()

    drawPixelRing(ctx, cx, cy, outerR, PALETTE.ritualLine, 0.9)
    drawPixelRing(ctx, cx, cy, outerR - 3, PALETTE.ritualFaint, 0.85)
    drawPixelRing(ctx, cx, cy, midR, PALETTE.ritualLine, 0.75)
    drawPixelRing(ctx, cx, cy, innerR, PALETTE.ritualFaint, 0.8)

    // 12 radial clock/scar notches echoing "The Witch's Thirteenth Death / Twelve Scars"
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 - Math.PI / 2
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const sx = Math.round(cx + cos * (midR + 2))
      const sy = Math.round(cy + sin * (midR + 2))
      const ex = Math.round(cx + cos * (outerR - 4))
      const ey = Math.round(cy + sin * (outerR - 4))
      ctx.fillStyle = i % 3 === 0 ? PALETTE.ritualGlow : PALETTE.ritualLine
      const steps = Math.max(Math.abs(ex - sx), Math.abs(ey - sy), 1)
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(sx + (ex - sx) * s / steps)
        const py = Math.round(sy + (ey - sy) * s / steps)
        ctx.fillRect(px, py, 1, 1)
      }
      // Small gothic rune dot between outer and mid ring
      const rx = Math.round(cx + cos * ((midR + outerR) / 2))
      const ry = Math.round(cy + sin * ((midR + outerR) / 2))
      if (i % 3 === 0) {
        ctx.fillStyle = PALETTE.ritualGlow
        ctx.fillRect(rx - 1, ry - 1, 3, 3)
        ctx.fillStyle = PALETTE.stoneDarkest
        ctx.fillRect(rx, ry, 1, 1)
      }
    }

    // Inner gothic diamond star etched into altar center
    ctx.strokeStyle = PALETTE.ritualFaint
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const px = Math.round(cx + Math.cos(a) * innerR) + 0.5
      const py = Math.round(cy + Math.sin(a) * innerR) + 0.5
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.stroke()

    // 5. 3/4 Perspective Gothic Stone Walls & Broken Pillar Buttresses
    // Top cathedral wall facade (14px thick + cast shadow below)
    ctx.fillStyle = PALETTE.wallShadow
    ctx.fillRect(0, 14, width, 6)
    ctx.fillStyle = PALETTE.wallBase
    ctx.fillRect(0, 0, width, 14)
    // Wall stone bricks on top facade
    ctx.fillStyle = PALETTE.wallTrim
    ctx.fillRect(0, 0, width, 3)
    ctx.fillStyle = PALETTE.wallCap
    ctx.fillRect(0, 0, width, 1)
    ctx.fillStyle = PALETTE.mortar
    ctx.fillRect(0, 13, width, 1)
    ctx.fillRect(0, 7, width, 1)
    // Pointed gothic arch niches along top wall
    const archSpacing = 56
    for (let ax = 28; ax < width - 24; ax += archSpacing) {
      ctx.fillStyle = '#120e1b'
      ctx.fillRect(ax - 7, 5, 14, 8)
      ctx.fillRect(ax - 5, 4, 10, 1)
      ctx.fillRect(ax - 3, 3, 6, 1)
      ctx.fillStyle = PALETTE.wallTrim
      ctx.fillRect(ax - 8, 5, 1, 8)
      ctx.fillRect(ax + 7, 5, 1, 8)
    }

    // Left & Right stone wall ledges (8px thick + inner floor shadow)
    ctx.fillStyle = PALETTE.wallShadow
    ctx.fillRect(8, 14, 4, height - 22)
    ctx.fillRect(width - 12, 14, 4, height - 22)

    ctx.fillStyle = PALETTE.wallBase
    ctx.fillRect(0, 14, 8, height - 14)
    ctx.fillRect(width - 8, 14, 8, height - 14)
    ctx.fillStyle = PALETTE.wallCap
    ctx.fillRect(0, 0, 1, height)
    ctx.fillRect(width - 1, 0, 1, height)
    ctx.fillStyle = PALETTE.wallTrim
    ctx.fillRect(7, 14, 1, height - 22)
    ctx.fillRect(width - 8, 14, 1, height - 22)

    // Bottom gothic parapet wall lip (8px thick)
    ctx.fillStyle = PALETTE.wallShadow
    ctx.fillRect(8, height - 11, width - 16, 3)
    ctx.fillStyle = PALETTE.wallBase
    ctx.fillRect(0, height - 8, width, 8)
    ctx.fillStyle = PALETTE.wallCap
    ctx.fillRect(0, height - 8, width, 1)
    ctx.fillStyle = PALETTE.wallTrim
    ctx.fillRect(0, height - 7, width, 2)
    // Crenellation notches along bottom parapet
    for (let bx = 18; bx < width - 18; bx += 32) {
      ctx.fillStyle = PALETTE.stoneDarkest
      ctx.fillRect(bx, height - 8, 8, 2)
    }

    // Carved gothic stone pillar buttresses along perimeter corners & midpoints
    const drawPillar = (px: number, py: number) => {
      ctx.fillStyle = PALETTE.wallShadow
      ctx.fillRect(px - 6, py + 2, 14, 9)
      ctx.fillStyle = '#130e1d'
      ctx.fillRect(px - 6, py - 6, 12, 12)
      ctx.fillStyle = PALETTE.wallTrim
      ctx.fillRect(px - 5, py - 5, 10, 10)
      ctx.fillStyle = PALETTE.wallCap
      ctx.fillRect(px - 5, py - 5, 10, 2)
      ctx.fillRect(px - 5, py - 5, 2, 10)
      ctx.fillStyle = '#1a1426'
      ctx.fillRect(px - 3, py - 2, 6, 6)
    }

    const pillarCoords: [number, number][] = [
      [8, 10],
      [width - 8, 10],
      [8, height - 8],
      [width - 8, height - 8],
      [Math.floor(width * 0.28), 10],
      [Math.floor(width * 0.72), 10],
      [Math.floor(width * 0.28), height - 8],
      [Math.floor(width * 0.72), height - 8],
      [8, cy],
      [width - 8, cy],
    ]
    for (const [px, py] of pillarCoords) drawPillar(px, py)

    // Perimeter gothic iron braziers (on corner & mid-top pillars)
    this.braziers = [
      { x: 11, y: 12, phase: 0.4 },
      { x: width - 11, y: 12, phase: 1.7 },
      { x: Math.floor(width * 0.28), y: 12, phase: 2.9 },
      { x: Math.floor(width * 0.72), y: 12, phase: 4.1 },
      { x: 11, y: height - 10, phase: 5.2 },
      { x: width - 11, y: height - 10, phase: 3.3 },
    ]
    for (const b of this.braziers) {
      ctx.fillStyle = '#0e0a15'
      ctx.fillRect(b.x - 3, b.y - 2, 6, 5)
      ctx.fillStyle = PALETTE.tarnishedGold
      ctx.fillRect(b.x - 2, b.y - 1, 4, 2)
    }

    // Deterministic ambient cathedral ash/dust motes
    this.motes = Array.from({ length: 22 }, (_, i) => ({
      x: hash2d(i * 7, 13) * (width - 28) + 14,
      y: hash2d(i * 11, 29) * (height - 28) + 14,
      speedX: (hash2d(i, 41) - 0.5) * 4.5,
      speedY: -2.2 - hash2d(i, 53) * 3.5,
      phase: hash2d(i, 71) * Math.PI * 2,
      warm: i % 4 === 0,
    }))

    this.cache = canvas
    this.cachedW = width
    this.cachedH = height
  }

  draw(ctx: CanvasRenderingContext2D, bounds: Vec2, time: number, bossStage: 1 | 2): void {
    if (!this.cache || this.cachedW !== bounds.x || this.cachedH !== bounds.y) {
      this.bake(bounds.x, bounds.y)
    }
    if (this.cache) ctx.drawImage(this.cache, 0, 0)

    // Subtle Phase 2 altar pulse on the central 12-scar ritual circle (kept very low alpha!)
    if (bossStage === 2) {
      const cx = Math.floor(bounds.x / 2)
      const cy = Math.floor(bounds.y / 2)
      const outerR = Math.round(Math.min(bounds.x, bounds.y) * 0.34)
      const pulse = 0.08 + 0.06 * Math.sin(time * 2.6)
      drawPixelRing(ctx, cx, cy, outerR, PALETTE.bossPhase2Glow, pulse)
      drawPixelRing(ctx, cx, cy, Math.round(outerR * 0.78), PALETTE.zoneMain, pulse * 0.85)
    }

    // Flickering gothic perimeter braziers
    for (const b of this.braziers) {
      const flicker = Math.sin(time * 11 + b.phase) + Math.sin(time * 19 + b.phase * 1.7) * 0.5
      const glowR = 14 + Math.round(flicker * 1.5)
      ctx.save()
      ctx.globalAlpha = 0.11 + flicker * 0.02
      ctx.fillStyle = bossStage === 2 ? '#8f2d5e' : PALETTE.candleGlow
      ctx.beginPath()
      ctx.arc(b.x, b.y - 2, glowR, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      const flameH = flicker > 0.2 ? 4 : 3
      const sway = flicker > 0.4 ? 1 : flicker < -0.4 ? -1 : 0
      ctx.fillStyle = bossStage === 2 ? '#e65598' : PALETTE.candleMid
      ctx.fillRect(b.x - 1, b.y - flameH, 3, flameH - 1)
      ctx.fillRect(b.x + sway, b.y - flameH - 1, 1, 2)
      ctx.fillStyle = bossStage === 2 ? '#ffd9ec' : PALETTE.candleCore
      ctx.fillRect(b.x, b.y - 2, 1, 2)
    }

    // Gentle cathedral floating dust / ember motes (very subtle, never noisy)
    const innerW = bounds.x - 28
    const innerH = bounds.y - 28
    for (const mote of this.motes) {
      const mx = 14 + (((mote.x - 14 + time * mote.speedX) % innerW) + innerW) % innerW
      const my = 14 + (((mote.y - 14 + time * mote.speedY) % innerH) + innerH) % innerH
      const alpha = 0.14 + 0.14 * Math.sin(time * 2.4 + mote.phase)
      if (alpha <= 0.06) continue
      ctx.save()
      ctx.globalAlpha = alpha
      if (mote.warm && bossStage === 2) {
        drawPixelSpark(ctx, mx, my, 1, PALETTE.bossPhase2Glow)
      } else {
        ctx.fillStyle = mote.warm ? PALETTE.candleMid : '#7a6c99'
        ctx.fillRect(Math.round(mx), Math.round(my), 1, 1)
      }
      ctx.restore()
    }
  }

  drawVignette(ctx: CanvasRenderingContext2D, view: Vec2, bossStage: 1 | 2, lowHp: boolean): void {
    // Crisp, gentle screen-space dark gothic vignette (leaves center 100% clear)
    ctx.save()
    const cx = view.x / 2
    const cy = view.y / 2
    const grad = ctx.createRadialGradient(cx, cy, view.y * 0.36, cx, cy, view.x * 0.64)
    grad.addColorStop(0, 'rgba(8, 6, 14, 0)')
    grad.addColorStop(0.75, 'rgba(8, 6, 14, 0.14)')
    grad.addColorStop(1, lowHp ? 'rgba(62, 10, 26, 0.48)' : bossStage === 2 ? 'rgba(24, 6, 26, 0.42)' : 'rgba(8, 6, 14, 0.36)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, view.x, view.y)
    ctx.restore()
  }
}
