import { STEP_SECONDS } from '../core/fixed-step'
import { clamp } from '../core/geometry'
import { roomAttackArea } from '../core/room-combat'
import type { RoomEnemy } from '../core/room-combat'
import { PALETTE } from './palette'
import { drawPixelEllipseShadow, drawPixelRing, drawPixelSpark } from './pixel-art'

export function drawRoomTelegraph(ctx: CanvasRenderingContext2D, enemy: RoomEnemy): void {
  const attack = enemy.attack
  if (enemy.hp <= 0 || !attack || attack.phase === 'recovery') return
  const { move } = attack
  const color = move.signal === 'blue' ? PALETTE.signalBlue : PALETTE.signalRed
  const phaseFrames = attack.phase === 'windup' ? move.windupFrames : attack.phase === 'lunge' ? move.lungeFrames : move.intervalFrames
  const progress = clamp(attack.elapsed / Math.max(1, phaseFrames), 0, 1)
  const area = roomAttackArea(enemy, attack)
  const { x, y } = area.center
  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))
  ctx.strokeStyle = color
  ctx.fillStyle = color
  if (move.shape === 'bolt') {
    ctx.rotate(attack.facing)
    ctx.globalAlpha = 0.29
    ctx.fillRect(0, -1, move.range, 2)
    drawPixelSpark(ctx, 12, 0, 3 + Math.floor(progress * 3), color, '#ffffff')
  } else if ('facing' in area) {
    const radius = area.radius + (attack.phase === 'windup' ? move.lungeSpeed * move.lungeFrames * STEP_SECONDS : 0)
    const spread = area.angleDegrees * Math.PI / 360
    ctx.rotate(area.facing)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, radius, -spread, spread)
    ctx.closePath()
    ctx.globalAlpha = 0.13 + progress * 0.25
    ctx.fill()
    ctx.globalAlpha = 0.85
    ctx.stroke()
  } else {
    ctx.globalAlpha = 0.16 + progress * 0.3
    ctx.beginPath()
    ctx.arc(0, 0, area.radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.85
    ctx.stroke()
  }
  ctx.restore()
}

export function drawRoomEnemy(ctx: CanvasRenderingContext2D, enemy: RoomEnemy, flash: boolean): void {
  const x = Math.round(enemy.position.x)
  const y = Math.round(enemy.position.y)
  const mage = enemy.kind === 'candle_mage'
  const elite = enemy.kind === 'seal_warden'
  const down = enemy.hp <= 0 || enemy.action.phase === 'vulnerable'
  const w = elite ? 12 : 8
  const facing = Math.cos(enemy.attack?.facing ?? enemy.facing) < 0 ? -1 : 1
  const metal = flash ? '#fff5ee' : elite ? '#bd8c71' : '#929eb4'
  const cloak = flash ? '#e7efff' : mage ? '#7868ac' : elite ? '#6b3949' : '#3f486b'
  drawPixelEllipseShadow(ctx, x, y + 1, w + 2, 3, '#090613', 0.7)
  ctx.fillStyle = cloak
  if (down) {
    ctx.fillRect(x - w, y - 5, w * 2, 6)
    if (enemy.hp <= 0) return
    ctx.fillStyle = PALETTE.chargeAura
    drawPixelSpark(ctx, x, y - 9, 3, PALETTE.chargeAura)
  } else {
    ctx.fillRect(x - w + 2, y - 14, (w - 2) * 2, 14)
    ctx.fillStyle = metal
    ctx.fillRect(x - (mage ? 4 : 6), y - 22, mage ? 8 : 12, 8)
    ctx.fillStyle = '#151222'
    ctx.fillRect(x - 4, y - 18, 8, 2)
    if (mage) {
      const staff = x + facing * (w + 3)
      ctx.fillStyle = '#b9aed4'
      ctx.fillRect(staff, y - 22, 2, 22)
      drawPixelSpark(ctx, staff + 1, y - 24, 4, '#8eb5ef', '#e2f2ff')
    } else {
      ctx.fillStyle = metal
      ctx.fillRect(x + facing * w - 1, y - 13, 3, elite ? 20 : 15)
      ctx.fillStyle = cloak
      ctx.fillRect(x - facing * w - 3, y - 12, elite ? 7 : 6, 9)
      if (elite) {
        ctx.fillStyle = '#e7ac7e'
        ctx.fillRect(x - 8, y - 25, 2, 5)
        ctx.fillRect(x + 6, y - 25, 2, 5)
      }
    }
  }

  const width = elite ? 37 : 26
  const left = x - Math.floor(width / 2)
  const top = y - (elite ? 33 : 29)
  ctx.fillStyle = '#130f19'
  ctx.fillRect(left - 1, top - 1, width + 2, 8)
  ctx.fillStyle = '#57334b'
  ctx.fillRect(left, top, width, 3)
  ctx.fillStyle = elite ? '#ec858b' : '#ba627e'
  ctx.fillRect(left, top, Math.round(width * clamp(enemy.hp / enemy.tuning.maxHp, 0, 1)), 3)
  ctx.fillStyle = '#5a492d'
  ctx.fillRect(left, top + 4, width, 2)
  ctx.fillStyle = '#eed18e'
  ctx.fillRect(left, top + 4, Math.round(width * clamp(enemy.posture / enemy.tuning.maxPosture, 0, 1)), 2)
  if (enemy.attack && enemy.attack.phase !== 'recovery') {
    const signal = enemy.attack.move.signal
    drawPixelSpark(ctx, x, top - 5, 4, signal === 'blue' ? PALETTE.signalBlue : PALETTE.signalRed, '#ffffff')
  }
  if (enemy.shockFrames > 0) drawPixelRing(ctx, x, y, w + 4, '#e0d5ff', 0.85, true)
  if (enemy.mark) drawPixelRing(ctx, x, y, w + 1, PALETTE.elements[enemy.mark.spell].main, 0.7, true)
}
