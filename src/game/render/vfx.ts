import { bossMoves } from '../config/boss'
import { TICK_HZ } from '../config/combat'
import type { GameConfig } from '../config/combat'
import { bossArea, bossWindupFrames, threatArea } from '../core/boss'
import { playerSector } from '../core/combat'
import type { CombatEvent, CombatState } from '../core/combat'
import { clamp, direction, halfAngle } from '../core/geometry'
import type { Circle, Sector, Vec2 } from '../core/geometry'
import { chargeReady, dodgeInvulnerable, perfectParry } from '../core/player-action'
import type { Projectile } from '../core/projectile'
import { PALETTE } from './palette'
import { drawPixelDiamond, drawPixelLine, drawPixelRing, drawPixelSpark } from './pixel-art'
import { getSpriteBank, stampTintedCanvas } from './sprites'

export interface PixelParticle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  core?: string
  size: number
  kind: 'pixel' | 'spark' | 'shard' | 'homing'
  targetX?: number
  targetY?: number
}

export interface Afterimage {
  x: number
  y: number
  flipX: boolean
  life: number
  maxLife: number
}

export type FlashEvent = CombatEvent & { lifetime: number; remaining: number }

export const impactColors: Record<CombatEvent['kind'], string> = {
  attack: PALETTE.swordCore,
  charge: PALETTE.chargeAura,
  magic: '#c5b8ff',
  parry: PALETTE.parryPerfect,
  parryShock: '#e2d6ff',
  dodge: PALETTE.dodgeCyan,
  received: PALETTE.signalRed,
  fireBurst: PALETTE.elements.fire.main,
  frostShatter: PALETTE.elements.frost.main,
  lightningStrike: PALETTE.elements.lightning.main,
  thunder: '#9cb5ff',
  echo: PALETTE.echoAmber,
  shadow: PALETTE.shadowViolet,
  reflection: PALETTE.reflectTeal,
}

export function drawDebugArea(
  ctx: CanvasRenderingContext2D,
  area: Circle | Sector,
  color: string,
  opacity: number,
  dashed = false,
): void {
  const x = Math.round(area.center.x)
  const y = Math.round(area.center.y)
  ctx.save()
  ctx.beginPath()
  if ('facing' in area) {
    const spread = halfAngle(area.angleDegrees)
    ctx.moveTo(x, y)
    ctx.arc(x, y, area.radius, area.facing - spread, area.facing + spread)
    ctx.closePath()
  } else {
    ctx.arc(x, y, area.radius, 0, Math.PI * 2)
  }
  if (opacity > 0) {
    ctx.globalAlpha = opacity
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.globalAlpha = 0.92
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  if (dashed) ctx.setLineDash([3, 2])
  ctx.stroke()
  ctx.restore()
}

export function drawDebugLane(
  ctx: CanvasRenderingContext2D,
  position: Vec2,
  facing: number,
  length: number,
  halfWidth: number,
  color: string,
): void {
  ctx.save()
  ctx.translate(Math.round(position.x), Math.round(position.y))
  ctx.rotate(facing)
  ctx.globalAlpha = 0.14
  ctx.fillStyle = color
  ctx.fillRect(0, -halfWidth, length, 2 * halfWidth)
  ctx.globalAlpha = 0.92
  ctx.strokeStyle = color
  ctx.setLineDash([4, 3])
  ctx.strokeRect(0, -halfWidth, length, 2 * halfWidth)
  ctx.restore()
}

function drawCrescentArc(
  ctx: CanvasRenderingContext2D,
  center: Vec2,
  radius: number,
  facing: number,
  angleDegrees: number,
  outerColor: string,
  coreColor: string,
  alpha: number,
  thickness = 5,
): void {
  const spread = halfAngle(angleDegrees)
  const cx = Math.round(center.x)
  const cy = Math.round(center.y)
  ctx.save()
  ctx.globalAlpha = alpha
  // Outer sweeping blade arc
  ctx.beginPath()
  ctx.arc(cx, cy, Math.max(2, radius - 1), facing - spread, facing + spread)
  ctx.strokeStyle = outerColor
  ctx.lineWidth = thickness
  ctx.lineCap = 'butt'
  ctx.stroke()
  // Razor white-silver edge highlight
  ctx.beginPath()
  ctx.arc(cx, cy, radius, facing - spread * 0.9, facing + spread * 0.9)
  ctx.strokeStyle = coreColor
  ctx.lineWidth = Math.max(1, Math.floor(thickness / 2))
  ctx.stroke()
  ctx.restore()
}

function drawSignalLane(
  ctx: CanvasRenderingContext2D,
  position: Vec2,
  facing: number,
  length: number,
  halfWidth: number,
  color: string,
  coreColor: string,
  progress: number,
  time: number,
): void {
  ctx.save()
  ctx.translate(Math.round(position.x), Math.round(position.y))
  ctx.rotate(facing)
  // Soft corridor fill
  ctx.globalAlpha = 0.12 + progress * 0.16
  ctx.fillStyle = color
  ctx.fillRect(0, -halfWidth, length, halfWidth * 2)
  // Crisp dashed borders
  ctx.globalAlpha = 0.95
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.setLineDash([5, 3])
  ctx.strokeRect(0, -halfWidth, length, halfWidth * 2)
  ctx.setLineDash([])
  // Animated directional chevrons along the corridor
  const scroll = (time * 55) % 24
  ctx.strokeStyle = coreColor
  ctx.globalAlpha = 0.45 + progress * 0.45
  for (let d = 14 + scroll; d < length - 8; d += 24) {
    const ch = Math.max(3, halfWidth * 0.55)
    ctx.beginPath()
    ctx.moveTo(d - 4, -ch)
    ctx.lineTo(d + 2, 0)
    ctx.lineTo(d - 4, ch)
    ctx.stroke()
  }
  ctx.restore()
}

export function drawBossTelegraph(
  ctx: CanvasRenderingContext2D,
  enemy: CombatState['enemy'],
  config: GameConfig,
  time: number,
): void {
  const { action, position } = enemy
  if (!('move' in action) || action.phase === 'recovery') return
  const { move, facing } = action
  const isBlue = bossMoves[move].signal === 'blue'
  const color = isBlue ? PALETTE.signalBlue : PALETTE.signalRed
  const core = isBlue ? PALETTE.signalBlueCore : PALETTE.signalRedCore
  const deep = isBlue ? PALETTE.signalBlueDeep : PALETTE.signalRedDeep
  const winding = action.phase === 'windup'
  const progress = clamp(action.elapsed / bossWindupFrames(action, config), 0, 1)

  if (move === 'volley') {
    const tuning = config.enemy.moves.volley
    if (winding) {
      drawSignalLane(ctx, position, facing, tuning.range, tuning.radius, color, core, progress, time)
    }
    const r = config.enemy.radius + 5 + Math.round(progress * 6)
    drawPixelRing(ctx, position.x, position.y, r, color, 0.92)
    drawPixelRing(ctx, position.x, position.y, r + 3, core, 0.45, true)
    // Orbiting starlight reticles
    for (let i = 0; i < 4; i++) {
      const a = time * 4 + (i * Math.PI) / 2
      drawPixelSpark(ctx, position.x + Math.cos(a) * r, position.y + Math.sin(a) * r, 2, color, core)
    }
    return
  }

  if (move === 'dash' && winding) {
    const tuning = config.enemy.moves.dash
    const chill = enemy.mark?.spell === 'frost' ? config.spells.frost.slowScale : 1
    const width = Math.max(5, tuning.radius * Math.sin(Math.min(Math.PI / 2, halfAngle(tuning.angleDegrees))))
    const len = (tuning.speed * chill / TICK_HZ) * tuning.activeFrames + tuning.radius
    const locked = action.elapsed > Math.floor(tuning.windupFrames * tuning.trackingRatio)
    drawSignalLane(ctx, position, facing, len, width, locked ? core : color, '#ffffff', progress, time)
    // Highlight lock-on ring around boss when tracking locks
    drawPixelRing(ctx, position.x, position.y, config.enemy.radius + 6 - Math.round(progress * 4), locked ? core : color, 0.95)
    return
  }

  const area = bossArea(position, move, facing, config)
  const cx = Math.round(area.center.x)
  const cy = Math.round(area.center.y)

  if ('facing' in area) {
    const spread = halfAngle(area.angleDegrees)
    // Sector body fill
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.arc(cx, cy, area.radius, area.facing - spread, area.facing + spread)
    ctx.closePath()
    ctx.globalAlpha = winding ? 0.14 + progress * 0.24 : 0.48
    ctx.fillStyle = winding ? color : deep
    ctx.fill()

    // Crisp outer rim
    ctx.globalAlpha = 0.95
    ctx.strokeStyle = color
    ctx.lineWidth = winding ? 1 : 2
    if (winding) ctx.setLineDash([4, 2])
    ctx.stroke()
    ctx.setLineDash([])

    if (winding) {
      // Converging inner timing arc showing exact release moment!
      const timingR = Math.max(4, Math.round(area.radius * progress))
      ctx.beginPath()
      ctx.arc(cx, cy, timingR, area.facing - spread, area.facing + spread)
      ctx.strokeStyle = core
      ctx.globalAlpha = 0.85
      ctx.lineWidth = move === 'cleave' ? 2 : 1
      ctx.stroke()
    } else {
      // Active impact sweeping crescent slash!
      drawCrescentArc(ctx, area.center, area.radius - 2, area.facing, area.angleDegrees, color, core, 0.95, move === 'cleave' ? 7 : 5)
      if (move === 'cleave') {
        drawCrescentArc(ctx, area.center, area.radius * 0.65, area.facing, area.angleDegrees * 0.9, deep, color, 0.7, 3)
      }
    }
    ctx.restore()
  } else {
    // Forbidden Chant (禁忌咏唱) — dramatic Crimson Gothic Ritual AOE
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, area.radius, 0, Math.PI * 2)
    ctx.fillStyle = winding ? deep : color
    ctx.globalAlpha = winding ? 0.18 + progress * 0.28 : 0.56
    ctx.fill()
    ctx.restore()

    drawPixelRing(ctx, cx, cy, area.radius, color, 0.96)
    drawPixelRing(ctx, cx, cy, area.radius - 2, core, winding ? 0.35 + progress * 0.5 : 0.95, winding)

    // Converging danger ring + gothic ritual spokes
    const innerR = Math.max(6, Math.round(area.radius * (winding ? progress : 0.85)))
    drawPixelRing(ctx, cx, cy, innerR, core, winding ? 0.85 : 0.95)
    ctx.save()
    ctx.strokeStyle = color
    ctx.globalAlpha = winding ? 0.35 + progress * 0.45 : 0.85
    ctx.lineWidth = 1
    const rot = time * (winding ? 1.4 : 4)
    for (let i = 0; i < 6; i++) {
      const a = rot + (i * Math.PI) / 3
      const r1 = area.radius * 0.35
      const r2 = area.radius * 0.95
      ctx.beginPath()
      ctx.moveTo(Math.round(cx + Math.cos(a) * r1), Math.round(cy + Math.sin(a) * r1))
      ctx.lineTo(Math.round(cx + Math.cos(a) * r2), Math.round(cy + Math.sin(a) * r2))
      ctx.stroke()
    }
    ctx.restore()
  }
}

export function drawBossThreats(
  ctx: CanvasRenderingContext2D,
  state: CombatState,
  config: GameConfig,
  time: number,
): void {
  const bank = getSpriteBank()
  for (const threat of state.threats) {
    const area = threatArea(threat, config)
    if (threat.kind === 'zone') {
      const { intervalFrames, durationFrames } = config.enemy.phaseTwo.zone
      const pulse = clamp(1 - threat.nextPulse / intervalFrames, 0, 1)
      const fade = clamp(threat.remaining / 30, 0.25, 1)
      const cx = Math.round(threat.position.x)
      const cy = Math.round(threat.position.y)

      // Dark violet corruption floor pool
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, area.radius, 0, Math.PI * 2)
      ctx.fillStyle = PALETTE.zoneDeep
      ctx.globalAlpha = (0.34 + pulse * 0.18) * fade
      ctx.fill()
      ctx.restore()

      // Jagged corruption border & inner pulsing tick ring
      drawPixelRing(ctx, cx, cy, area.radius, PALETTE.zoneMain, 0.92 * fade)
      drawPixelRing(ctx, cx, cy, area.radius - 2, PALETTE.bossShadowRim, (0.35 + pulse * 0.5) * fade, true)
      drawPixelRing(ctx, cx, cy, Math.max(4, Math.round(area.radius * (0.2 + pulse * 0.76))), PALETTE.zoneCore, 0.72 * fade)
      // Remaining lifetime arc indicator
      const remainR = Math.max(3, Math.round(area.radius * clamp(threat.remaining / durationFrames, 0, 1)))
      drawPixelRing(ctx, cx, cy, remainR, PALETTE.zoneMain, 0.45 * fade, true)

      // Bubbling dark miasma sparks
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + time * 1.2
        const dist = area.radius * (0.35 + ((i * 37) % 50) / 100)
        const bx = cx + Math.cos(a) * dist
        const by = cy + Math.sin(a) * dist - ((time * 14 + i * 7) % 10)
        drawPixelSpark(ctx, bx, by, 1, i % 2 === 0 ? PALETTE.zoneCore : PALETTE.signalRed)
      }
    } else {
      // Phase 2 Crimson Shadow Phantom Slash (残影追斩 — 绯红仅可闪避)
      const pressure = clamp(1 - threat.remaining / config.enemy.phaseTwo.shadow.delayFrames, 0, 1)
      if ('facing' in area) {
        const spread = halfAngle(area.angleDegrees)
        const cx = Math.round(area.center.x)
        const cy = Math.round(area.center.y)
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, area.radius, area.facing - spread, area.facing + spread)
        ctx.closePath()
        ctx.fillStyle = PALETTE.signalRed
        ctx.globalAlpha = 0.14 + pressure * 0.36
        ctx.fill()
        ctx.strokeStyle = PALETTE.signalRed
        ctx.globalAlpha = 0.95
        ctx.setLineDash([4, 2])
        ctx.stroke()
        ctx.setLineDash([])
        // Converging timing arc
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(4, Math.round(area.radius * pressure)), area.facing - spread, area.facing + spread)
        ctx.strokeStyle = PALETTE.signalRedCore
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.restore()
      }
      const flip = Math.cos(threat.facing) < 0
      stampTintedCanvas(
        ctx,
        flip ? bank.bossShadowFlip : bank.bossShadow,
        threat.position.x,
        threat.position.y,
        bank.bossP2.impact.anchorX,
        bank.bossP2.impact.anchorY,
        flip,
        0.5 + pressure * 0.4,
      )
      drawPixelRing(ctx, threat.position.x, threat.position.y, config.enemy.radius + 4 + Math.round(pressure * 8), PALETTE.bossShadowRim, 0.85)
    }
  }
}

export function drawPlayerActionVfx(
  ctx: CanvasRenderingContext2D,
  state: CombatState,
  config: GameConfig,
  time: number,
): void {
  const { player } = state
  const action = player.action

  // Instant Cast ready astral-cyan rune ring around player
  if (player.instantFrames > 0) {
    const r = config.player.radius + 8
    drawPixelRing(ctx, player.position.x, player.position.y, r, PALETTE.instantCyan, 0.9)
    drawPixelRing(ctx, player.position.x, player.position.y, r + 3, PALETTE.signalBlueCore, 0.42, true)
    for (let i = 0; i < 4; i++) {
      const a = time * 5.2 + (i * Math.PI) / 2
      drawPixelSpark(ctx, player.position.x + Math.cos(a) * r, player.position.y + Math.sin(a) * r, 1, PALETTE.instantCyan, '#ffffff')
    }
  }

  if (!action) return
  const { kind, phase, facing } = action

  if (kind === 'dodge') {
    if (dodgeInvulnerable(action, config)) {
      drawPixelRing(ctx, player.position.x, player.position.y, config.player.radius + 4, PALETTE.dodgeCyan, 0.78)
    }
    return
  }

  if (phase === 'recovery') return

  if (kind === 'potion') {
    const x = Math.round(player.position.x)
    const y = Math.round(player.position.y) - 18
    const rise = (time * 24) % 8
    const color = phase === 'active' ? '#ffd6e2' : PALETTE.crimsonHeal
    drawPixelSpark(ctx, x - 4, y - rise, 1, color, '#ffffff')
    drawPixelSpark(ctx, x + 4, y - ((rise + 4) % 8), 1, color, '#ffffff')
    if (phase === 'active') {
      drawPixelRing(ctx, player.position.x, player.position.y, config.player.radius + 9, '#ff9bb4', 0.88)
    }
    return
  }

  if (phase === 'active') {
    if (kind === 'attack' && action.weapon === 'sword') {
      const sector = playerSector(player, config.weapons.sword.attack, facing)
      // Subtle slash fill + crisp layered eclipse crescent arc
      ctx.save()
      const spread = halfAngle(sector.angleDegrees)
      ctx.beginPath()
      ctx.moveTo(Math.round(sector.center.x), Math.round(sector.center.y))
      ctx.arc(Math.round(sector.center.x), Math.round(sector.center.y), sector.radius, facing - spread, facing + spread)
      ctx.closePath()
      ctx.fillStyle = PALETTE.swordDeep
      ctx.globalAlpha = 0.22
      ctx.fill()
      ctx.restore()
      drawCrescentArc(ctx, sector.center, sector.radius - 1, facing, sector.angleDegrees, PALETTE.swordMain, PALETTE.swordCore, 0.96, 5)
    } else if (kind === 'parry') {
      const tuning = config.weapons[action.weapon].parry
      const perfect = perfectParry(action, config)
      const color = perfect ? PALETTE.parryPerfect : PALETTE.parryGuard
      const core = perfect ? '#ffffff' : '#9fb8c7'

      if (action.weapon === 'staff') {
        // Hexagonal Starlight Runic Barrier!
        const cx = Math.round(player.position.x)
        const cy = Math.round(player.position.y) - 4
        const r = config.player.radius + 8
        ctx.save()
        ctx.beginPath()
        for (let i = 0; i < 6; i++) {
          const a = facing + (i * Math.PI) / 3
          const px = Math.round(cx + Math.cos(a) * r)
          const py = Math.round(cy + Math.sin(a) * r)
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.closePath()
        ctx.fillStyle = color
        ctx.globalAlpha = perfect ? 0.2 : 0.08
        ctx.fill()
        ctx.strokeStyle = color
        ctx.globalAlpha = perfect ? 0.98 : 0.65
        ctx.lineWidth = perfect ? 2 : 1
        ctx.stroke()
        ctx.restore()
        drawPixelRing(ctx, player.position.x, player.position.y - 4, r + 3, core, perfect ? 0.65 : 0.28, true)
      } else {
        // Eclipse Sword Parry Ward Arc
        drawCrescentArc(ctx, player.position, config.player.radius + 10, facing, tuning.angleDegrees * 0.72, color, core, perfect ? 0.95 : 0.55, perfect ? 3 : 2)
      }
      // Subtle directional parry coverage hint
      drawDebugArea(ctx, playerSector(player, tuning, facing), color, perfect ? 0.09 : 0.04, true)
    }
    return
  }

  // Windup visual cues
  const aim = direction(facing)
  const reach = config.player.radius + 11
  const tx = player.position.x + aim.x * reach
  const ty = player.position.y - 5 + aim.y * reach
  const windColor = kind === 'magic' ? PALETTE.elements[action.spell].main : impactColors[kind]
  drawPixelSpark(ctx, tx, ty, 3, windColor, '#ffffff')
  if (kind === 'charge' || chargeReady(action, config)) {
    const pulseR = reach + Math.round(Math.sin(time * 22) * 1.5)
    drawPixelRing(ctx, player.position.x, player.position.y, pulseR, PALETTE.chargeAura, 0.85)
    drawPixelRing(ctx, player.position.x, player.position.y, pulseR - 3, '#ffffff', 0.4, true)
  }
}

export function drawProjectileVfx(ctx: CanvasRenderingContext2D, shot: Projectile, time: number, debug: boolean): void {
  const r = shot.radius
  const x = Math.round(shot.position.x)
  const y = Math.round(shot.position.y)
  const dir = direction(shot.facing)

  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(shot.facing)

  if (shot.kind === 'weapon' && shot.weapon === 'sword') {
    // Eclipse Sword Advancing Crescent Sword Wave (蓄力剑气)
    ctx.strokeStyle = PALETTE.swordDeep
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.arc(-r * 0.5, 0, r + 1, -1.18, 1.18)
    ctx.stroke()

    ctx.strokeStyle = PALETTE.chargeAura
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(-r * 0.45, 0, r, -1.12, 1.12)
    ctx.stroke()

    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(-r * 0.35, 0, r - 0.5, -0.9, 0.9)
    ctx.stroke()
  } else if (shot.kind === 'weapon' && shot.weapon === 'staff' && shot.action === 'charge') {
    // Starlight Staff Piercing Charge Lance (蓄力穿透光束)
    ctx.fillStyle = PALETTE.staffDeep
    ctx.fillRect(-r * 4.5, -3, r * 6, 6)
    ctx.fillStyle = PALETTE.chargeAura
    ctx.fillRect(-r * 3.5, -2, r * 5, 4)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-r * 2, -1, r * 3.5, 2)
    drawPixelSpark(ctx, r * 1.3, 0, 3, PALETTE.chargeAura, '#ffffff')
  } else if (shot.kind === 'weapon' && shot.weapon === 'staff') {
    // Starlight Staff Bolt (星辉魔弹)
    ctx.fillStyle = PALETTE.staffDeep
    ctx.fillRect(-r - 4, -1, r + 3, 2)
    drawPixelDiamond(ctx, 0, 0, Math.max(3, Math.round(r)), PALETTE.staffMain, '#ffffff')
    drawPixelSpark(ctx, 0, 0, Math.max(3, Math.round(r) + 1), PALETTE.staffMain, '#ffffff')
  } else if (shot.kind === 'reflected') {
    // Barrier Reflected Star-Shard (反弹星屑)
    ctx.fillStyle = '#2eb8ac'
    ctx.fillRect(-r * 3.5, -2, r * 4.5, 4)
    ctx.fillStyle = PALETTE.reflectTeal
    ctx.fillRect(-r * 2, -2, r * 3.2, 4)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-r, -1, r * 2.2, 2)
    drawPixelSpark(ctx, r, 0, 3, PALETTE.reflectTeal, '#ffffff')
  } else if (shot.kind === 'boss' || shot.kind === 'room-bolt') {
    // Boss Cold-Blue Star-Shard Volley (星屑连射 — 冷蓝可弹反!)
    ctx.fillStyle = PALETTE.signalBlueDeep
    ctx.fillRect(-r * 2.8, -2, r * 3, 4)
    drawPixelDiamond(ctx, 0, 0, Math.max(3, Math.round(r) + 1), PALETTE.signalBlue, PALETTE.signalBlueCore)
    drawPixelSpark(ctx, 0, 0, Math.max(3, Math.round(r) + 2), PALETTE.signalBlue, '#ffffff')
  } else if (shot.kind === 'spell') {
    const pal = PALETTE.elements[shot.spell]
    if (shot.spell === 'fire') {
      // Pixel Fireball with jagged ember tail
      ctx.fillStyle = pal.deep
      ctx.fillRect(-r * 2.6, -2, r * 2.4, 4)
      drawPixelDiamond(ctx, 0, 0, Math.max(3, Math.round(r) + 1), pal.deep)
      drawPixelDiamond(ctx, 0, 0, Math.max(2, Math.round(r)), pal.main, pal.core)
    } else if (shot.spell === 'frost') {
      // Faceted Ice Crystal Lance
      ctx.fillStyle = pal.deep
      ctx.beginPath()
      ctx.moveTo(r + 4, 0)
      ctx.lineTo(0, -r - 1)
      ctx.lineTo(-r - 5, 0)
      ctx.lineTo(0, r + 1)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = pal.main
      ctx.beginPath()
      ctx.moveTo(r + 2, 0)
      ctx.lineTo(0, -r + 1)
      ctx.lineTo(-r - 2, 0)
      ctx.lineTo(0, r - 1)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = pal.core
      ctx.fillRect(-2, -1, 5, 2)
    } else {
      // Crackling Lightning Bolt
      const jag = Math.sin(time * 40 + x) > 0 ? 2 : -2
      drawPixelLine(ctx, -r * 3.5, jag, -r, -jag, pal.deep, 3)
      drawPixelLine(ctx, -r, -jag, r + 2, 0, pal.main, 2)
      drawPixelLine(ctx, -r * 2.5, jag * 0.5, r + 1, 0, pal.core, 1)
      drawPixelSpark(ctx, r, 0, 3, pal.main, '#ffffff')
    }
  }
  ctx.restore()

  // Subtle pixel trail dot behind moving shots
  const tailColor = shot.kind === 'boss' || shot.kind === 'room-bolt' ? PALETTE.signalBlue
    : shot.kind === 'spell' ? PALETTE.elements[shot.spell].main
      : shot.kind === 'reflected' ? PALETTE.reflectTeal : PALETTE.staffMain
  ctx.fillStyle = tailColor
  ctx.fillRect(Math.round(shot.position.x - dir.x * (r + 5)), Math.round(shot.position.y - dir.y * (r + 5)), 1, 1)

  if (debug) drawPixelRing(ctx, shot.position.x, shot.position.y, r, tailColor, 0.72)
}

export function drawDelayedEffects(ctx: CanvasRenderingContext2D, state: CombatState, time: number): void {
  const bank = getSpriteBank()
  for (const pending of state.delayed) {
    if (pending.kind === 'echo') {
      const pulse = 0.55 + 0.35 * Math.sin(time * 22)
      drawPixelRing(ctx, pending.position.x, pending.position.y, pending.radius, PALETTE.echoAmber, 0.72, true)
      const innerR = Math.max(3, Math.round(pending.radius * clamp(pending.remaining / 36, 0.15, 0.95)))
      drawPixelRing(ctx, pending.position.x, pending.position.y, innerR, '#fff0d1', pulse)
      drawPixelSpark(ctx, pending.position.x, pending.position.y, 2, PALETTE.echoAmber, '#ffffff')
    } else {
      // Player Shadow Engraving spectral phantom
      stampTintedCanvas(
        ctx,
        bank.playerShadowGhost,
        pending.position.x,
        pending.position.y,
        bank.player.attack.anchorX,
        bank.player.attack.anchorY,
        false,
        0.72,
      )
      drawPixelRing(ctx, pending.position.x, pending.position.y, 9, PALETTE.shadowViolet, 0.65, true)
    }
  }
}

export function drawImpactFlash(
  ctx: CanvasRenderingContext2D,
  flash: FlashEvent,
  bodyRadius: number,
): void {
  const progress = clamp(1 - flash.remaining / flash.lifetime, 0, 1)
  const opacity = 1 - progress
  const color = impactColors[flash.kind]
  const x = Math.round(flash.position.x)
  const y = Math.round(flash.position.y)

  if (flash.kind === 'parryShock') {
    const maxR = flash.radius ?? bodyRadius + 32
    const outerR = Math.max(6, Math.round(maxR * (0.25 + 0.75 * progress)))
    const innerR = Math.max(3, Math.round(maxR * (0.12 + 0.62 * progress)))
    drawPixelRing(ctx, x, y, outerR, PALETTE.parryPerfect, opacity * 0.95)
    drawPixelRing(ctx, x, y, Math.max(2, outerR - 3), '#ffffff', opacity * 0.75, true)
    drawPixelRing(ctx, x, y, innerR, color, opacity * 0.8)
    ctx.save()
    ctx.globalAlpha = opacity * 0.9
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + progress * 0.25
      const r0 = Math.max(4, innerR * 0.75)
      const r1 = outerR + 3
      drawPixelLine(
        ctx,
        x + Math.cos(a) * r0,
        y + Math.sin(a) * r0,
        x + Math.cos(a) * r1,
        y + Math.sin(a) * r1,
        i % 2 === 0 ? '#ffffff' : PALETTE.parryPerfect,
        1,
      )
    }
    ctx.restore()
    return
  }

  if (flash.kind === 'parry') {
    // Signature Perfect Parry Starburst!
    const r = bodyRadius + 6 + Math.round(progress * 26)
    drawPixelRing(ctx, x, y, r, PALETTE.parryPerfect, opacity)
    drawPixelRing(ctx, x, y, Math.max(2, r - 4), '#ffffff', opacity * 0.85)
    const rayLen = 12 + Math.round(progress * 18)
    ctx.save()
    ctx.globalAlpha = opacity
    drawPixelLine(ctx, x - rayLen, y, x + rayLen, y, '#ffffff', 2)
    drawPixelLine(ctx, x, y - rayLen, x, y + rayLen, '#ffffff', 2)
    const diag = Math.round(rayLen * 0.65)
    drawPixelLine(ctx, x - diag, y - diag, x + diag, y + diag, PALETTE.parryPerfect, 1)
    drawPixelLine(ctx, x - diag, y + diag, x + diag, y - diag, PALETTE.parryPerfect, 1)
    ctx.restore()
    return
  }

  if (flash.kind === 'lightningStrike' || flash.kind === 'thunder') {
    const r = flash.radius ?? bodyRadius + 10 + Math.round(progress * 24)
    drawPixelRing(ctx, x, y, r, color, opacity)
    drawPixelRing(ctx, x, y, Math.max(2, r - 3), '#ffffff', opacity * 0.7, true)

    ctx.save()
    ctx.globalAlpha = opacity
    if (flash.kind === 'lightningStrike') {
      // Dramatic vertical sky-to-boss pixel thunderbolt pillar!
      const nodes: [number, number][] = [
        [x + 8, y - 92],
        [x - 7, y - 64],
        [x + 6, y - 42],
        [x - 5, y - 22],
        [x + 3, y - 10],
        [x, y],
      ]
      for (let i = 0; i < nodes.length - 1; i++) {
        const [x0, y0] = nodes[i]
        const [x1, y1] = nodes[i + 1]
        drawPixelLine(ctx, x0, y0, x1, y1, PALETTE.elements.lightning.deep, 5)
        drawPixelLine(ctx, x0, y0, x1, y1, PALETTE.elements.lightning.main, 3)
        drawPixelLine(ctx, x0, y0, x1, y1, '#ffffff', 1)
      }
      // Side lightning branch
      drawPixelLine(ctx, x + 6, y - 42, x + 17, y - 24, PALETTE.elements.lightning.main, 1)
      drawPixelLine(ctx, x - 5, y - 22, x - 15, y - 8, PALETTE.elements.lightning.main, 1)
    } else {
      // Thunder engraving radial electric arcs around player
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + progress * 0.5
        const midR = r * 0.55
        const mx = x + Math.cos(a + 0.18) * midR
        const my = y + Math.sin(a + 0.18) * midR
        const ex = x + Math.cos(a) * r
        const ey = y + Math.sin(a) * r
        drawPixelLine(ctx, x, y, mx, my, color, 2)
        drawPixelLine(ctx, mx, my, ex, ey, '#ffffff', 1)
      }
    }
    ctx.restore()
    return
  }

  if (flash.kind === 'fireBurst') {
    const r = bodyRadius + 12 + Math.round(progress * 26)
    drawPixelRing(ctx, x, y, r, PALETTE.elements.fire.deep, opacity)
    drawPixelRing(ctx, x, y, Math.max(3, r - 4), PALETTE.elements.fire.main, opacity)
    drawPixelRing(ctx, x, y, Math.max(2, Math.round(r * 0.55)), PALETTE.elements.fire.core, opacity * 0.9)
    ctx.save()
    ctx.globalAlpha = opacity
    for (let i = 0; i < 8; i++) {
      const ray = direction((i * Math.PI) / 4 + progress * 0.3)
      const dist = bodyRadius + 10 + progress * 22
      drawPixelDiamond(ctx, x + ray.x * dist, y + ray.y * dist, 2, PALETTE.elements.fire.main, PALETTE.elements.fire.core)
    }
    ctx.restore()
    return
  }

  if (flash.kind === 'frostShatter') {
    const r = bodyRadius + 12 + Math.round(progress * 24)
    drawPixelRing(ctx, x, y, r, PALETTE.elements.frost.main, opacity)
    drawPixelRing(ctx, x, y, Math.max(3, r - 3), PALETTE.elements.frost.core, opacity * 0.9)
    ctx.save()
    ctx.globalAlpha = opacity
    for (let i = 0; i < 7; i++) {
      const ray = direction((i * Math.PI * 2) / 7 + 0.22)
      const dist = bodyRadius + 14 + progress * 26
      const sx = Math.round(x + ray.x * dist)
      const sy = Math.round(y + ray.y * dist)
      ctx.fillStyle = i % 2 === 0 ? PALETTE.elements.frost.core : PALETTE.elements.frost.main
      ctx.beginPath()
      ctx.moveTo(sx, sy - 4)
      ctx.lineTo(sx + 3, sy + 2)
      ctx.lineTo(sx - 3, sy + 3)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    return
  }

  if (flash.kind === 'shadow' && flash.from) {
    // Player Shadow Engraving spectral dash-slash line
    ctx.save()
    ctx.globalAlpha = opacity
    drawPixelLine(ctx, flash.from.x, flash.from.y, x, y, '#592e96', 4)
    drawPixelLine(ctx, flash.from.x, flash.from.y, x, y, PALETTE.shadowViolet, 2)
    drawPixelLine(ctx, flash.from.x, flash.from.y, x, y, '#f4e6ff', 1)
    drawPixelSpark(ctx, x, y, 6, PALETTE.shadowViolet, '#ffffff')
    ctx.restore()
    return
  }

  if (flash.kind === 'echo') {
    const r = flash.radius ?? 34
    drawPixelRing(ctx, x, y, Math.round(r * (0.4 + progress * 0.65)), PALETTE.echoAmber, opacity)
    drawPixelRing(ctx, x, y, Math.round(r * (0.2 + progress * 0.5)), '#fff0d1', opacity * 0.85)
    return
  }

  // Standard hit impact / dodge / received / reflection
  const r = flash.radius ?? bodyRadius + 4 + Math.round(progress * 18)
  drawPixelRing(ctx, x, y, r, color, opacity)
  if (flash.kind === 'charge' || flash.kind === 'reflection') {
    drawPixelSpark(ctx, x, y, 5 + Math.round(progress * 4), color, '#ffffff')
  }
}

export class ParticlePool {
  private particles: PixelParticle[] = []
  private afterimages: Afterimage[] = []
  private seed = 1

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 0x100000000
  }

  clear(): void {
    this.particles.length = 0
    this.afterimages.length = 0
  }

  addAfterimage(x: number, y: number, flipX: boolean): void {
    this.afterimages.push({ x, y, flipX, life: 10, maxLife: 10 })
    if (this.afterimages.length > 10) this.afterimages.shift()
  }

  spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    core: string | undefined,
    speedMin: number,
    speedMax: number,
    lifeFrames: number,
    kind: PixelParticle['kind'] = 'pixel',
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 180) this.particles.shift()
      const angle = this.rand() * Math.PI * 2
      const speed = speedMin + this.rand() * (speedMax - speedMin)
      this.particles.push({
        x: x + (this.rand() - 0.5) * 4,
        y: y + (this.rand() - 0.5) * 4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.15,
        life: lifeFrames * (0.65 + this.rand() * 0.5),
        maxLife: lifeFrames,
        color,
        core,
        size: this.rand() > 0.65 ? 2 : 1,
        kind,
      })
    }
  }

  spawnCrimsonDrain(fromX: number, fromY: number, toX: number, toY: number): void {
    for (let i = 0; i < 6; i++) {
      if (this.particles.length >= 180) this.particles.shift()
      const spread = (this.rand() - 0.5) * 20
      this.particles.push({
        x: fromX + (this.rand() - 0.5) * 10,
        y: fromY - 6 + (this.rand() - 0.5) * 10,
        vx: (this.rand() - 0.5) * 1.4,
        vy: -0.8 + spread * 0.04,
        life: 24 + i * 2,
        maxLife: 34,
        color: PALETTE.crimsonHeal,
        core: '#ffd6e2',
        size: 2,
        kind: 'homing',
        targetX: toX,
        targetY: toY - 6,
      })
    }
  }

  emitForEvent(event: CombatEvent, state: CombatState): void {
    const { x, y } = event.position
    switch (event.kind) {
      case 'attack':
        this.spawnBurst(x, y - 6, 7, PALETTE.swordMain, PALETTE.swordCore, 0.7, 2.2, 16, 'pixel')
        if (state.build.weapon === 'sword' && state.build.engravings.includes('crimson')) {
          this.spawnCrimsonDrain(x, y, state.player.position.x, state.player.position.y)
        }
        break
      case 'charge':
        this.spawnBurst(x, y - 6, 14, PALETTE.chargeAura, '#ffffff', 1.1, 3.2, 22, 'spark')
        if (state.build.weapon === 'sword' && state.build.engravings.includes('crimson')) {
          this.spawnCrimsonDrain(x, y, state.player.position.x, state.player.position.y)
        }
        break
      case 'magic': {
        const pal = PALETTE.elements[state.build.spell]
        this.spawnBurst(x, y - 6, 10, pal.main, pal.core, 0.8, 2.4, 18, 'spark')
        break
      }
      case 'parry':
        this.spawnBurst(x, y - 8, 18, PALETTE.parryPerfect, '#ffffff', 1.4, 3.8, 24, 'spark')
        break
      case 'parryShock':
        this.spawnBurst(x, y - 4, 16, PALETTE.parryPerfect, '#e2d6ff', 1.6, 4.0, 20, 'spark')
        break
      case 'dodge':
        this.spawnBurst(x, y - 6, 10, PALETTE.dodgeCyan, '#ffffff', 0.8, 2.2, 16, 'spark')
        break
      case 'received':
        this.spawnBurst(x, y - 6, 12, PALETTE.signalRed, PALETTE.signalRedCore, 1.0, 2.8, 20, 'pixel')
        break
      case 'fireBurst':
        this.spawnBurst(x, y - 6, 20, PALETTE.elements.fire.main, PALETTE.elements.fire.core, 1.2, 3.4, 24, 'pixel')
        break
      case 'frostShatter':
        this.spawnBurst(x, y - 6, 18, PALETTE.elements.frost.main, PALETTE.elements.frost.core, 1.1, 3.2, 24, 'shard')
        break
      case 'lightningStrike':
      case 'thunder':
        this.spawnBurst(x, y - 6, 18, PALETTE.elements.lightning.main, '#ffffff', 1.3, 3.6, 20, 'spark')
        break
      case 'echo':
        this.spawnBurst(x, y - 4, 16, PALETTE.echoAmber, '#fff0d1', 1.2, 3.2, 22, 'spark')
        break
      case 'shadow':
        this.spawnBurst(x, y - 6, 14, PALETTE.shadowViolet, '#ffffff', 1.0, 2.8, 20, 'spark')
        break
      case 'reflection':
        this.spawnBurst(x, y - 6, 14, PALETTE.reflectTeal, '#ffffff', 1.2, 3.0, 20, 'spark')
        break
    }
  }

  update(elapsedFrames: number, playerPos: Vec2): void {
    const dt = Math.min(elapsedFrames, 3)
    for (const img of this.afterimages) img.life -= dt
    this.afterimages = this.afterimages.filter((img) => img.life > 0)

    for (const p of this.particles) {
      p.life -= dt
      if (p.kind === 'homing') {
        const dx = playerPos.x - p.x
        const dy = (playerPos.y - 6) - p.y
        const dist = Math.max(1, Math.hypot(dx, dy))
        p.vx = p.vx * 0.85 + (dx / dist) * 0.7 * dt
        p.vy = p.vy * 0.85 + (dy / dist) * 0.7 * dt
      } else {
        p.vx *= Math.pow(0.92, dt)
        p.vy *= Math.pow(0.92, dt)
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
    this.particles = this.particles.filter((p) => p.life > 0)
  }

  drawAfterimages(ctx: CanvasRenderingContext2D): void {
    const bank = getSpriteBank()
    for (const img of this.afterimages) {
      const alpha = (img.life / img.maxLife) * 0.5
      stampTintedCanvas(
        ctx,
        img.flipX ? bank.playerDodgeGhostFlip : bank.playerDodgeGhost,
        img.x,
        img.y,
        bank.player.dodge.anchorX,
        bank.player.dodge.anchorY,
        img.flipX,
        alpha,
      )
    }
  }

  drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1)
      ctx.globalAlpha = alpha
      if (p.kind === 'spark') {
        drawPixelSpark(ctx, p.x, p.y, p.size, p.color, p.core)
      } else if (p.kind === 'shard') {
        drawPixelDiamond(ctx, p.x, p.y, p.size, p.color, p.core)
      } else {
        ctx.fillStyle = p.color
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size)
        if (p.core && p.size >= 2) {
          ctx.fillStyle = p.core
          ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1)
        }
      }
    }
    ctx.restore()
  }
}
