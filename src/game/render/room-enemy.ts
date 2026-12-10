import { STEP_SECONDS } from '../core/fixed-step'
import { clamp, direction } from '../core/geometry'
import { roomAttackArea } from '../core/room-combat'
import type { RoomEnemy } from '../core/room-combat'
import { PALETTE } from './palette'
import { drawPixelEllipseShadow, drawPixelRing, drawPixelSpark, stampSprite } from './pixel-art'
import { getSpriteBank } from './sprites'
import { drawKnightWeapon, drawMageCenser, drawWardenHalberd, getWorldSpriteBank } from './world-sprites'

export function drawRoomTelegraph(ctx: CanvasRenderingContext2D, enemy: RoomEnemy, time = 0): void {
  const attack = enemy.attack
  if (enemy.hp <= 0 || !attack || attack.phase === 'recovery') return
  const { move } = attack
  const isBlue = move.signal === 'blue'
  const color = isBlue ? PALETTE.signalBlue : PALETTE.signalRed
  const core = isBlue ? PALETTE.signalBlueCore : PALETTE.signalRedCore
  const deep = isBlue ? PALETTE.signalBlueDeep : PALETTE.signalRedDeep
  const phaseFrames = attack.phase === 'windup' ? move.windupFrames : attack.phase === 'lunge' ? move.lungeFrames : move.intervalFrames
  const progress = clamp(attack.elapsed / Math.max(1, phaseFrames), 0, 1)
  const area = roomAttackArea(enemy, attack)
  const cx = Math.round(area.center.x)
  const cy = Math.round(area.center.y)

  ctx.save()
  ctx.translate(cx, cy)

  if (move.shape === 'bolt') {
    // Cold-blue aiming beam & gathering star-candle spark
    ctx.rotate(attack.facing)
    ctx.globalAlpha = 0.16 + progress * 0.22
    ctx.fillStyle = color
    ctx.fillRect(10, -1, move.range - 10, 2)
    ctx.strokeStyle = core
    ctx.globalAlpha = 0.45 + progress * 0.4
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(12, 0)
    ctx.lineTo(move.range, 0)
    ctx.stroke()
    ctx.setLineDash([])
    drawPixelSpark(ctx, 13, 0, 3 + Math.floor(progress * 3), color, '#ffffff')
  } else if ('facing' in area) {
    const lungeBonus = attack.phase === 'windup' ? move.lungeSpeed * move.lungeFrames * STEP_SECONDS : 0
    const radius = area.radius + lungeBonus
    const spread = (area.angleDegrees * Math.PI) / 360
    ctx.rotate(area.facing)

    // Sector body fill
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, radius, -spread, spread)
    ctx.closePath()
    ctx.fillStyle = attack.phase === 'lunge' ? deep : color
    ctx.globalAlpha = attack.phase === 'lunge' ? 0.42 : 0.13 + progress * 0.25
    ctx.fill()

    // Crisp outer rim
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.94
    ctx.lineWidth = attack.phase === 'lunge' ? 2 : 1
    if (attack.phase !== 'lunge') ctx.setLineDash([4, 2])
    ctx.stroke()
    ctx.setLineDash([])

    // Converging inner timing arc showing exact parry/dodge release moment
    const timingR = Math.max(4, Math.round(radius * progress))
    ctx.beginPath()
    ctx.arc(0, 0, timingR, -spread, spread)
    ctx.strokeStyle = core
    ctx.globalAlpha = 0.88
    ctx.lineWidth = enemy.kind === 'seal_warden' ? 2 : 1.5
    ctx.stroke()

    // Forward animated directional chevrons for Warden Crimson Thrust (突刺)
    if (move.lungeFrames > 0) {
      const scroll = (time * 58) % 20
      ctx.strokeStyle = core
      ctx.globalAlpha = 0.55 + progress * 0.4
      ctx.lineWidth = 1
      for (let d = 14 + scroll; d < radius - 8; d += 20) {
        const ch = Math.max(3, Math.min(8, d * Math.sin(spread) * 0.65))
        ctx.beginPath()
        ctx.moveTo(d - 4, -ch)
        ctx.lineTo(d + 2, 0)
        ctx.lineTo(d - 4, ch)
        ctx.stroke()
      }
    }

    // 2nd-beat cadence indicator on Seal Warden double-slash follow-up
    if (attack.phase === 'follow-up') {
      ctx.beginPath()
      ctx.arc(0, 0, Math.max(6, radius - 4), -spread * 0.9, spread * 0.9)
      ctx.strokeStyle = '#ffffff'
      ctx.globalAlpha = 0.65
      ctx.lineWidth = 1
      ctx.stroke()
    }
  } else {
    // Crimson Slam (重砸) — high-contrast red warning circle with converging inner ring & warning spokes
    ctx.beginPath()
    ctx.arc(0, 0, area.radius, 0, Math.PI * 2)
    ctx.fillStyle = deep
    ctx.globalAlpha = 0.18 + progress * 0.3
    ctx.fill()
    ctx.restore()

    drawPixelRing(ctx, cx, cy, area.radius, color, 0.95)
    drawPixelRing(ctx, cx, cy, Math.max(4, area.radius - 2), core, 0.35 + progress * 0.55, true)
    const innerR = Math.max(5, Math.round(area.radius * progress))
    drawPixelRing(ctx, cx, cy, innerR, core, 0.92)

    ctx.save()
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.38 + progress * 0.45
    ctx.lineWidth = 1
    const rot = time * 1.6
    for (let i = 0; i < 4; i++) {
      const a = rot + (i * Math.PI) / 2
      ctx.beginPath()
      ctx.moveTo(Math.round(cx + Math.cos(a) * (area.radius * 0.35)), Math.round(cy + Math.sin(a) * (area.radius * 0.35)))
      ctx.lineTo(Math.round(cx + Math.cos(a) * (area.radius * 0.94)), Math.round(cy + Math.sin(a) * (area.radius * 0.94)))
      ctx.stroke()
    }
    ctx.restore()
    return
  }

  ctx.restore()
}

export function drawRoomEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: RoomEnemy,
  flash: boolean,
  time = 0,
  moved = false,
): void {
  const worldBank = getWorldSpriteBank()
  const mainBank = getSpriteBank()
  const x = Math.round(enemy.position.x)
  const y = Math.round(enemy.position.y)
  const mage = enemy.kind === 'candle_mage'
  const elite = enemy.kind === 'seal_warden'
  const downed = enemy.hp <= 0
  const vulnerable = !downed && enemy.action.phase === 'vulnerable'
  const parried = !downed && enemy.action.phase === 'parried'
  const facing = enemy.attack?.facing ?? enemy.facing
  const flipX = Math.cos(facing) < 0

  const set = elite ? worldBank.warden : mage ? worldBank.mage : worldBank.knight
  const shadowRx = elite ? 13 : mage ? 8 : 10
  drawPixelEllipseShadow(ctx, x, y + 2, downed ? shadowRx + 2 : shadowRx, elite ? 4 : 3, '#080510', 0.72)

  // Pick pose sprite
  let sprite = Math.floor(time * 2.6 + x * 0.05) % 2 === 0 ? set.idle0 : set.idle1
  if (downed) {
    sprite = set.downed
  } else if (vulnerable) {
    sprite = set.vulnerable
  } else if (parried) {
    sprite = set.parried
  } else if (mage && enemy.retreatFrames > 0) {
    sprite = set.attack
  } else if (enemy.attack) {
    sprite = enemy.attack.phase === 'windup' || enemy.attack.phase === 'follow-up' ? set.windup : set.attack
  } else if (moved) {
    sprite = Math.floor(time * 7.5 + x * 0.1) % 2 === 0 ? set.walk0 : set.walk1
  }

  const activeSignal = !downed && enemy.attack && enemy.attack.phase !== 'recovery' ? enemy.attack.move.signal : null
  const weaponBehind = Math.sin(facing) < 0
  const drawImplement = () => {
    if (downed || vulnerable) return
    if (mage) {
      drawMageCenser(ctx, x, y, facing, activeSignal !== null, time)
    } else if (elite) {
      drawWardenHalberd(ctx, x, y, facing, activeSignal, enemy.attack?.phase ?? 'idle', time)
    } else {
      drawKnightWeapon(ctx, x, y, facing, activeSignal, enemy.attack?.phase ?? 'idle', time)
    }
  }

  // Subtle ambient shock shimmer when pushed back by Parry Shock
  if (enemy.shockFrames > 0 && !downed) {
    drawPixelRing(ctx, x, y - 4, enemy.tuning.radius + 5, '#d8f4ff', 0.85, true)
  }

  // Elemental mark aura at feet
  if (enemy.mark && !downed) {
    const pal = PALETTE.elements[enemy.mark.spell]
    drawPixelRing(ctx, x, y, enemy.tuning.radius + 2, pal.main, 0.7, true)
  }

  if (weaponBehind) drawImplement()
  const bobY = !downed && !vulnerable && !enemy.attack && !moved && mage ? Math.round(Math.sin(time * 3.8 + x)) : 0
  stampSprite(ctx, sprite, x, y + bobY, flipX, flash || enemy.shockFrames > 7)
  if (!weaponBehind) drawImplement()

  if (downed) return

  // Posture-broken golden stagger halo & orbiting stars (consistent with Boss visual language!)
  if (vulnerable) {
    const haloY = y - (elite ? 24 : 20)
    drawPixelRing(ctx, x, haloY, elite ? 9 : 7, '#f5c77a', 0.78, true)
    for (let i = 0; i < 3; i++) {
      const a = time * 4.8 + (i * Math.PI * 2) / 3
      drawPixelSpark(ctx, x + Math.cos(a) * (elite ? 9 : 7), haloY + Math.sin(a) * 3, 2, '#ffd88a', '#ffffff')
    }
  }

  // Retreat smoke cue for Candle Mage
  if (mage && enemy.retreatFrames > 0) {
    const back = direction(facing)
    drawPixelSpark(ctx, x + back.x * 7, y - 4 + back.y * 4, 2, PALETTE.signalBlue, '#d9f4ff')
  }

  // Sleek dark-gothic overhead HP & Posture bars (with antique-gold trim on Seal Warden)
  const width = elite ? 38 : 26
  const left = x - Math.floor(width / 2)
  const top = y - (elite ? 34 : 29)
  ctx.fillStyle = '#0e0a16'
  ctx.fillRect(left - 1, top - 1, width + 2, 8)
  if (elite) {
    ctx.strokeStyle = '#9c7b4d'
    ctx.lineWidth = 1
    ctx.strokeRect(left - 1.5, top - 1.5, width + 3, 9)
  }
  ctx.fillStyle = '#3b1c2d'
  ctx.fillRect(left, top, width, 3)
  ctx.fillStyle = elite ? '#f06c88' : '#c95778'
  ctx.fillRect(left, top, Math.round(width * clamp(enemy.hp / enemy.tuning.maxHp, 0, 1)), 3)
  ctx.fillStyle = '#47361e'
  ctx.fillRect(left, top + 4, width, 2)
  ctx.fillStyle = vulnerable ? '#fff0b8' : '#edd087'
  ctx.fillRect(left, top + 4, Math.round(width * clamp(enemy.posture / enemy.tuning.maxPosture, 0, 1)), 2)

  // Compact elemental emblem beside/above health bar if marked
  if (enemy.mark) {
    stampSprite(ctx, mainBank.emblems[enemy.mark.spell], left - 7, top + 2)
  }

  // High-contrast Blue/Red telegraph glint above health bar
  if (activeSignal) {
    const glint = activeSignal === 'blue' ? PALETTE.signalBlue : PALETTE.signalRed
    const core = activeSignal === 'blue' ? PALETTE.signalBlueCore : PALETTE.signalRedCore
    drawPixelSpark(ctx, x, top - 6, elite ? 5 : 4, glint, core)
  }
}
