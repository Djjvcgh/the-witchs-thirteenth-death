import type { GameConfig } from '../config/m1'
import { arenaSize, enemyArea, playerSector, viewportSize } from '../core/combat'
import type { CombatState } from '../core/combat'
import { clamp, direction, halfAngle } from '../core/geometry'
import type { Circle, Sector, Vec2 } from '../core/geometry'

const colors = { blue: '#77b4ff', red: '#ff6889' }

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

function drawActor(ctx: CanvasRenderingContext2D, position: Vec2, facing: number, radius: number, light: string, dark: string): void {
  const x = Math.round(position.x)
  const y = Math.round(position.y)
  ctx.fillStyle = '#100d18'
  ctx.fillRect(x - radius + 1, y - 2, radius * 2 - 2, 6)
  ctx.fillStyle = dark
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

export function createCanvasRenderer(canvas: HTMLCanvasElement, stage: HTMLElement) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法初始化 Canvas 2D')
  const ctx = context
  const camera = { x: 0, y: 0 }
  const origin = { x: 0, y: 0 }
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
    draw(state: CombatState, config: GameConfig, elapsed: number, snapCamera = false): void {
      const view = viewportSize(config)
      if (canvas.width !== view.x || canvas.height !== view.y) {
        canvas.width = view.x
        canvas.height = view.y
        resize()
      }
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

      ctx.save()
      ctx.translate(-origin.x, -origin.y)
      drawGround(ctx, bounds)

      const action = enemy.action
      const telegraph = action.phase !== 'idle' && enemy.hp > 0 && player.hp > 0
      if (telegraph) {
        const area = enemyArea(enemy.position, action.move, action.facing, config)
        const fraction = clamp(action.elapsed / config[action.move].windupFrames, 0, 1)
        const alpha = action.phase === 'windup' ? 0.14 + 0.2 * fraction : 0.5
        drawArea(ctx, area, colors[action.move], alpha, action.phase === 'windup')
      }

      if (player.effect) {
        const effect = player.effect
        if ('area' in effect) {
          drawArea(ctx, effect.area, effect.kind === 'charge' ? '#ecb6ff' : '#ddd1f0', 0.24)
        } else if (effect.kind === 'magic') {
          const aim = direction(effect.facing)
          ctx.fillStyle = '#a7a6ff'
          ctx.fillRect(Math.round(player.position.x + aim.x * 17) - 2, Math.round(player.position.y + aim.y * 17) - 2, 5, 5)
        } else {
          ctx.fillStyle = '#e89d9c'
          ctx.fillRect(Math.round(player.position.x) - 2, Math.round(player.position.y) - 18, 5, 7)
        }
      }
      if (player.parry) drawArea(ctx, playerSector(player, config.parry, player.parry.facing), '#ade6ec', 0.11, true)

      const enemyBehindPlayer = enemy.position.y < player.position.y
      const drawEnemy = () => {
        const light = enemy.hp === 0 ? '#625b6a' : telegraph ? colors[action.move] : '#caa2dc'
        drawActor(ctx, enemy.position, action.phase === 'idle' ? Math.PI : action.facing, config.enemy.radius, light, '#624575')
      }
      if (enemyBehindPlayer) drawEnemy()
      const charging = player.heldFrames >= config.charge.holdFrames
      const light = player.hp === 0 ? '#625b6a' : charging ? '#efb6fa' : '#efe6df'
      drawActor(ctx, player.position, player.facing, config.player.radius, light, player.dodge ? '#536591' : '#81738f')
      if (!enemyBehindPlayer) drawEnemy()

      if (config.debug.shapes) {
        drawArea(ctx, { center: player.position, radius: config.player.radius }, '#85ddbb', 0.05)
        drawArea(ctx, { center: enemy.position, radius: config.enemy.radius }, '#ddacfb', 0.05)
        const params = charging ? config.charge : config.attack
        drawArea(ctx, playerSector(player, params), '#e5d6fc', 0, true)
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
