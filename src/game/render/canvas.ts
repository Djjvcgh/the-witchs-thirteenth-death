import { TICK_HZ } from '../config/combat'
import type { GameConfig } from '../config/combat'
import { spells } from '../config/arsenal'
import { bossMoves } from '../config/boss'
import { bossArea, bossWindupFrames, threatArea } from '../core/boss'
import { arenaSize, playerSector, viewportSize } from '../core/combat'
import type { CombatEvent, CombatState } from '../core/combat'
import { clamp, direction, halfAngle } from '../core/geometry'
import type { Circle, Sector, Vec2 } from '../core/geometry'
import { chargeReady, dodgeInvulnerable, perfectParry } from '../core/player-action'
import type { Projectile } from '../core/projectile'

const colors = { blue: '#77b4ff', red: '#ff6889' }
const elements = { fire: '#ff9e66', frost: '#8bdcff', lightning: '#e8b5ff' }
const impactColors: Record<CombatEvent['kind'], string> = {
  attack: '#f5ebff', charge: '#f5baf8', magic: '#bbb1ff', parry: '#c0f2ff', dodge: '#95ebef', received: '#ffacbf',
  fireBurst: '#ff945e', frostShatter: '#a3eaff', lightningStrike: '#e8b5ff', thunder: '#a9b4ff',
  echo: '#ffb687', shadow: '#aa85e9', reflection: '#8cf6ec',
}
type Flash = CombatEvent & { lifetime: number; remaining: number }

function drawArea(ctx: CanvasRenderingContext2D, area: Circle | Sector, color: string, opacity: number, dashed = false): void {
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
  ctx.globalAlpha = opacity
  ctx.fillStyle = color
  ctx.fill()
  ctx.globalAlpha = 0.9
  ctx.strokeStyle = color
  if (dashed) ctx.setLineDash([3, 2])
  ctx.stroke()
  ctx.restore()
}

function drawGround(ctx: CanvasRenderingContext2D, bounds: Vec2): void {
  ctx.fillStyle = '#211d2b'
  ctx.fillRect(0, 0, bounds.x, bounds.y)
  ctx.fillStyle = '#282234'
  for (let y = 0; y < bounds.y; y += 24) {
    ctx.fillRect(0, y, bounds.x, 1)
    for (let x = y % 48 === 0 ? 0 : 24; x < bounds.x; x += 48) {
      ctx.fillRect(x, y, 1, 24)
    }
  }
  ctx.strokeStyle = '#51445f'
  ctx.strokeRect(0.5, 0.5, bounds.x - 1, bounds.y - 1)
  ctx.strokeStyle = '#3e364e'
  ctx.strokeRect(8.5, 8.5, bounds.x - 17, bounds.y - 17)
  ctx.fillStyle = '#17151e'
  ctx.fillRect(1, 1, bounds.x - 2, 4)
  ctx.fillRect(1, bounds.y - 5, bounds.x - 2, 4)
}

function drawActor(ctx: CanvasRenderingContext2D, position: Vec2, facing: number, radius: number, light: string, dark: string, downed = false): void {
  const x = Math.round(position.x)
  const y = Math.round(position.y)
  ctx.fillStyle = '#100d18'
  ctx.fillRect(x - radius + 1, y - 2, radius * 2 - 2, 6)
  ctx.fillStyle = dark
  if (downed) {
    ctx.fillRect(x - radius, y - 4, radius * 2, 7)
    ctx.fillStyle = light
    ctx.fillRect(x - radius + 3, y - 5, radius * 2 - 6, 3)
    return
  }
  ctx.fillRect(x - radius + 2, y - radius, radius * 2 - 4, radius + 2)
  ctx.fillRect(x - radius, y - radius + 3, radius * 2, radius - 3)
  ctx.fillStyle = light
  ctx.fillRect(x - radius + 3, y - radius - 2, radius * 2 - 6, 5)

  const aim = direction(facing)
  ctx.strokeStyle = light
  ctx.beginPath()
  ctx.moveTo(x + Math.round(aim.x * (radius + 2)) + 0.5, y + Math.round(aim.y * (radius + 2)) + 0.5)
  ctx.lineTo(x + Math.round(aim.x * (radius + 10)) + 0.5, y + Math.round(aim.y * (radius + 10)) + 0.5)
  ctx.stroke()
}

function drawRing(ctx: CanvasRenderingContext2D, position: Vec2, radius: number, stroke: string, opacity: number, width = 1): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(Math.round(position.x), Math.round(position.y), radius, 0, Math.PI * 2)
  ctx.strokeStyle = stroke
  ctx.globalAlpha = opacity
  ctx.lineWidth = width
  ctx.stroke()
  ctx.restore()
}

function drawLane(ctx: CanvasRenderingContext2D, position: Vec2, facing: number, length: number, halfWidth: number, color: string): void {
  ctx.save()
  ctx.translate(Math.round(position.x), Math.round(position.y))
  ctx.rotate(facing)
  ctx.globalAlpha = 0.16
  ctx.fillStyle = color
  ctx.fillRect(0, -halfWidth, length, 2 * halfWidth)
  ctx.globalAlpha = 0.95
  ctx.strokeStyle = color
  ctx.setLineDash([5, 4])
  ctx.strokeRect(0, -halfWidth, length, 2 * halfWidth)
  ctx.restore()
}

function drawBossTell(ctx: CanvasRenderingContext2D, enemy: CombatState['enemy'], config: GameConfig): void {
  const { action, position } = enemy
  if (!('move' in action) || action.phase === 'recovery') return
  const { move, facing } = action
  const color = colors[bossMoves[move].signal]
  const winding = action.phase === 'windup'
  const progress = clamp(action.elapsed / bossWindupFrames(action, config), 0, 1)
  if (move === 'volley') {
    if (winding) drawLane(ctx, position, facing, config.enemy.moves.volley.range, config.enemy.moves.volley.radius, color)
    drawRing(ctx, position, config.enemy.radius + 5 + progress * 5, color, 0.9, 2)
  } else if (move === 'dash' && winding) {
    const tuning = config.enemy.moves.dash
    const chill = enemy.mark?.spell === 'frost' ? config.spells.frost.slowScale : 1
    const width = tuning.radius * Math.sin(Math.min(Math.PI / 2, halfAngle(tuning.angleDegrees)))
    drawLane(ctx, position, facing, tuning.speed * chill / TICK_HZ * tuning.activeFrames + tuning.radius, width, color)
  } else {
    const area = bossArea(position, move, facing, config)
    drawArea(ctx, area, color, winding ? 0.12 + 0.26 * progress : 0.53, winding)
    if (move === 'chant') drawRing(ctx, position, area.radius * 0.65, color, winding ? 0.25 + 0.6 * progress : 0.9, 2)
  }
}

function drawImpact(ctx: CanvasRenderingContext2D, flash: Flash, bodyRadius: number): void {
  const progress = 1 - flash.remaining / flash.lifetime
  const opacity = 1 - progress
  const color = impactColors[flash.kind]
  const { position } = flash
  const x = Math.round(position.x)
  const y = Math.round(position.y)
  const radial = flash.kind === 'fireBurst' || flash.kind === 'frostShatter'
  drawRing(ctx, position, flash.radius ?? bodyRadius + (radial ? 11 : 4) + progress * 20, color, opacity, 2)

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 2
  if (flash.kind === 'lightningStrike' || flash.kind === 'thunder') {
    ctx.beginPath()
    ctx.moveTo(x + 6, y - 45)
    ctx.lineTo(x - 5, y - 24)
    ctx.lineTo(x + 4, y - 25)
    ctx.lineTo(x, y)
    ctx.stroke()
  } else if (radial) {
    const distance = bodyRadius + 16 + progress * 24
    for (let i = 0; i < 7; i++) {
      const ray = direction(i * Math.PI * 2 / 7 + (flash.kind === 'fireBurst' ? 0 : 0.22))
      const tipX = Math.round(x + ray.x * distance)
      const tipY = Math.round(y + ray.y * distance)
      if (flash.kind === 'fireBurst') ctx.fillRect(tipX - 2, tipY - 3, 4, 6)
      else {
        ctx.beginPath()
        ctx.moveTo(tipX, tipY - 5)
        ctx.lineTo(tipX + 4, tipY + 3)
        ctx.lineTo(tipX - 3, tipY + 5)
        ctx.closePath()
        ctx.fill()
      }
    }
  } else if (flash.kind === 'shadow' && flash.from) {
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.moveTo(Math.round(flash.from.x), Math.round(flash.from.y))
    ctx.lineTo(x, y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawProjectile(ctx: CanvasRenderingContext2D, shot: Projectile, debug: boolean): void {
  const r = shot.radius
  const piercing = shot.kind === 'weapon' && shot.weapon === 'staff' && shot.action === 'charge'
  const wave = shot.kind === 'weapon' && shot.weapon === 'sword'
  const color = shot.kind === 'spell' ? elements[shot.spell] : shot.kind === 'boss' ? colors.blue : shot.kind === 'reflected' ? '#8cf6ec'
    : wave ? '#ebb9fd' : '#bdb4ff'
  ctx.save()
  ctx.translate(Math.round(shot.position.x), Math.round(shot.position.y))
  ctx.rotate(shot.facing)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  if (wave) {
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(-r * 0.5, 0, r, -1.17, 1.17)
    ctx.stroke()
  } else if (piercing || shot.kind === 'reflected' || (shot.kind === 'spell' && shot.spell === 'lightning')) {
    ctx.fillRect(-r * 3, -2, r * 4, 4)
    ctx.fillStyle = '#fbf8ff'
    ctx.fillRect(-r, -1, r * 2, 2)
  } else {
    ctx.beginPath()
    ctx.moveTo(r + 2, 0)
    ctx.lineTo(0, -r)
    ctx.lineTo(-r - 3, 0)
    ctx.lineTo(0, r)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fbf8ff'
    ctx.fillRect(-1, -1, 3, 3)
  }
  ctx.restore()
  if (debug) drawRing(ctx, shot.position, r, color, 0.48)
}

function drawAction(ctx: CanvasRenderingContext2D, state: CombatState, config: GameConfig): void {
  const { player } = state
  const action = player.action
  if (!action) return
  const { kind, phase, facing } = action
  if (kind === 'dodge') {
    if (dodgeInvulnerable(action, config)) drawRing(ctx, player.position, config.player.radius + 4, '#95ebef', 0.6)
    return
  }
  if (phase === 'recovery') return

  if (kind === 'potion') {
    const x = Math.round(player.position.x)
    const y = Math.round(player.position.y) - config.player.radius - 7
    ctx.fillStyle = phase === 'active' ? '#ffddcf' : '#e7939b'
    ctx.fillRect(x - 2, y - 2, 5, 6)
    ctx.fillRect(x - 1, y - 4, 3, 2)
  } else if (phase === 'active') {
    if (kind === 'attack' && action.weapon === 'sword') {
      drawArea(ctx, playerSector(player, config.weapons.sword.attack, facing), impactColors.attack, 0.22)
    } else if (kind === 'parry') {
      const tuning = config.weapons[action.weapon].parry
      const color = perfectParry(action, config) ? '#c0f2ff' : '#70939a'
      if (action.weapon === 'staff') {
        drawRing(ctx, player.position, config.player.radius + 7, color, 0.95, 2)
        drawRing(ctx, player.position, config.player.radius + 11, color, 0.52)
      }
      drawArea(ctx, playerSector(player, tuning, facing), color, 0.12, true)
    }
  } else {
    const aim = direction(facing)
    const reach = config.player.radius + 11
    const x = Math.round(player.position.x + aim.x * reach)
    const y = Math.round(player.position.y + aim.y * reach)
    ctx.fillStyle = kind === 'magic' ? elements[action.spell] : impactColors[kind]
    ctx.fillRect(x - 2, y - 2, 5, 5)
    if (kind === 'charge' || chargeReady(action, config)) drawRing(ctx, player.position, reach, '#eca9f5', 0.75)
  }
}

export function createCanvasRenderer(canvas: HTMLCanvasElement, stage: HTMLElement) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法初始化 Canvas 2D')
  const ctx = context
  const camera = { x: 0, y: 0 }
  const origin = { x: 0, y: 0 }
  let flashes: Flash[] = []
  let shake = { lifetime: 0, remaining: 0, amplitude: 0 }
  let scale = 1

  function resize() {
    scale = Math.max(1, Math.floor(Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height)))
    canvas.style.width = `${canvas.width * scale}px`
    canvas.style.height = `${canvas.height * scale}px`
    canvas.style.left = `${Math.floor((stage.clientWidth - canvas.width * scale) / 2)}px`
    canvas.style.top = `${Math.floor((stage.clientHeight - canvas.height * scale) / 2)}px`
    ctx.imageSmoothingEnabled = false
  }

  resize()
  new ResizeObserver(resize).observe(stage)

  return {
    draw(state: CombatState, config: GameConfig, events: readonly CombatEvent[], elapsed: number, snapCamera = false): void {
      const elapsedFrames = elapsed * TICK_HZ
      if (snapCamera) {
        flashes = []
        shake.remaining = 0
      }
      for (const flash of flashes) flash.remaining -= elapsedFrames
      flashes = flashes.filter((flash) => flash.remaining > 0)
      shake.remaining = Math.max(0, shake.remaining - elapsedFrames)
      for (const event of events) {
        const lifetime = config.feedback.flashFrames
        if (lifetime > 0) flashes.push({ ...event, lifetime, remaining: lifetime })
        const amplitude = event.kind in config.impact ? config.impact[event.kind as keyof GameConfig['impact']].shakePixels : 0
        if (amplitude > 0 && config.feedback.shakeFrames > 0) {
          shake = { lifetime: config.feedback.shakeFrames, remaining: config.feedback.shakeFrames, amplitude }
        }
      }

      const view = viewportSize(config)
      const viewChanged = canvas.width !== view.x || canvas.height !== view.y
      if (viewChanged) {
        canvas.width = view.x
        canvas.height = view.y
      }
      if (viewChanged || snapCamera) resize()
      const bounds = arenaSize(config)
      const { player, enemy } = state
      const follow = snapCamera ? 1 : 1 - Math.exp(-config.camera.followRate * elapsed)
      for (const axis of ['x', 'y'] as const) {
        const limit = bounds[axis] - view[axis]
        const focus = player.position[axis] + (enemy.position[axis] - player.position[axis]) * config.camera.enemyWeight
        const target = clamp(focus - view[axis] / 2, 0, limit)
        camera[axis] = clamp(camera[axis] + (target - camera[axis]) * follow, 0, limit)
        origin[axis] = Math.round(camera[axis])
      }
      if (shake.remaining > 0) {
        const strength = shake.amplitude * shake.remaining / shake.lifetime
        const phase = (shake.lifetime - shake.remaining) * 2.1
        origin.x += Math.round(Math.cos(phase) * strength)
        origin.y += Math.round(Math.sin(phase + 0.6) * strength * 0.6)
      }

      ctx.fillStyle = '#0d0c12'
      ctx.fillRect(0, 0, view.x, view.y)
      ctx.save()
      ctx.translate(-origin.x, -origin.y)
      drawGround(ctx, bounds)

      const action = enemy.action
      for (const threat of state.threats) {
        const area = threatArea(threat, config)
        if (threat.kind === 'zone') {
          const { intervalFrames, durationFrames } = config.enemy.phaseTwo.zone
          const pulse = clamp(1 - threat.nextPulse / intervalFrames, 0, 1)
          drawArea(ctx, area, '#ba70f1', 0.22 + pulse * 0.16)
          drawRing(ctx, threat.position, area.radius * (0.25 + pulse * 0.64), '#d3a1ff', 0.6)
          drawRing(ctx, threat.position, area.radius * clamp(threat.remaining / durationFrames, 0, 1), '#a95be5', 0.5)
        } else {
          const pressure = clamp(1 - threat.remaining / config.enemy.phaseTwo.shadow.delayFrames, 0, 1)
          drawArea(ctx, area, '#ff779d', 0.12 + pressure * 0.42, true)
          drawActor(ctx, threat.position, threat.facing, config.enemy.radius, '#f4a4d2', '#5b4168')
          drawRing(ctx, threat.position, config.enemy.radius + 4 + pressure * 8, '#ff8abf', 0.8)
        }
      }
      if (action.phase === 'transition') {
        const progress = action.elapsed / config.enemy.phaseTwo.transitionFrames
        drawRing(ctx, enemy.position, config.enemy.radius + 12 + 48 * progress, '#e9a3fb', 1 - progress * 0.6, 2)
        drawRing(ctx, enemy.position, config.enemy.radius + 7, '#ffd6ff', 0.9, 2)
      }
      const telegraph = 'move' in action && action.phase !== 'recovery' && enemy.hp > 0 && player.hp > 0
      if (telegraph) drawBossTell(ctx, enemy, config)

      drawAction(ctx, state, config)
      if (player.instantFrames > 0) {
        drawRing(ctx, player.position, config.player.radius + 8, '#86d9ff', 0.9, 2)
        drawRing(ctx, player.position, config.player.radius + 12, '#86d9ff', 0.34)
      }
      for (const flash of flashes) {
        drawImpact(ctx, flash, config[flash.target].radius)
      }
      for (const pending of state.delayed) {
        if (pending.kind === 'echo') drawRing(ctx, pending.position, pending.radius, '#ffb687', 0.46)
        else drawActor(ctx, pending.position, 0, config.player.radius, '#b989ee', '#4a3764')
      }

      const enemyBehindPlayer = enemy.position.y < player.position.y
      const drawEnemy = () => {
        const downed = enemy.hp === 0 || action.phase === 'vulnerable'
        const flash = flashes.some((event) => event.target === 'enemy' && event.remaining > event.lifetime / 2)
        const light = flash ? '#fff3ff' : downed ? '#f2c291' : telegraph ? colors[bossMoves[action.move].signal]
          : action.phase === 'parried' ? '#a0dbf5' : enemy.stage === 2 ? '#f3a5d3' : '#caa2dc'
        drawActor(ctx, enemy.position, telegraph ? action.facing : Math.PI, config.enemy.radius, light, downed ? '#765b76' : '#624575', downed)
        if (!downed) {
          const x = Math.round(enemy.position.x)
          const y = Math.round(enemy.position.y) - config.enemy.radius
          ctx.fillStyle = light
          ctx.fillRect(x - 7, y - 6, 3, 5)
          ctx.fillRect(x + 4, y - 6, 3, 5)
        }
        if (enemy.mark && enemy.hp > 0) {
          ctx.fillStyle = elements[enemy.mark.spell]
          ctx.font = 'bold 10px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(spells[enemy.mark.spell].icon, Math.round(enemy.position.x), Math.round(enemy.position.y) - config.enemy.radius - 12)
        }
      }
      if (enemyBehindPlayer) drawEnemy()
      const charging = chargeReady(player.action, config) || player.action?.kind === 'charge'
      const flash = flashes.some((event) => event.target === 'player' && event.remaining > event.lifetime / 2)
      const staff = state.build.weapon === 'staff'
      const light = player.hp === 0 ? '#625b6a' : flash ? '#fff5f8' : charging ? '#efb6fa' : staff ? '#bac9ff' : '#efe6df'
      const facing = player.action?.facing ?? player.facing
      drawActor(ctx, player.position, facing, config.player.radius, light, player.action?.kind === 'dodge' ? '#536591' : '#81738f')
      if (!enemyBehindPlayer) drawEnemy()
      for (const shot of state.projectiles) drawProjectile(ctx, shot, config.debug.shapes)

      if (config.debug.shapes) {
        drawArea(ctx, { center: player.position, radius: config.player.radius }, '#85ddbb', 0.05)
        drawArea(ctx, { center: enemy.position, radius: config.enemy.radius }, '#ddacfb', 0.05)
        if (staff || charging) {
          const tuning = charging ? config.weapons[state.build.weapon].charge : config.weapons.staff.attack
          drawLane(ctx, player.position, facing, tuning.range, tuning.radius, '#e5d6fc')
        } else {
          drawArea(ctx, playerSector(player, config.weapons.sword.attack), '#e5d6fc', 0, true)
        }
      }
      ctx.restore()
    },

    toWorld(point: Vec2): Vec2 {
      const rect = canvas.getBoundingClientRect()
      return { x: origin.x + (point.x - rect.left) / scale, y: origin.y + (point.y - rect.top) / scale }
    },

    viewLabel(): string {
      return `${canvas.width}×${canvas.height} · ${scale}×`
    },
  }
}
