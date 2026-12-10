import { bossMoves } from '../config/boss'
import { TICK_HZ } from '../config/combat'
import type { GameConfig } from '../config/combat'
import { arenaSize, playerSector, viewportSize } from '../core/combat'
import type { CombatEvent, CombatState } from '../core/combat'
import { combatStats } from '../core/death-marks'
import { clamp, direction } from '../core/geometry'
import type { Vec2 } from '../core/geometry'
import { chargeReady } from '../core/player-action'
import { GothicArenaRenderer } from './arena'
import { PALETTE } from './palette'
import { drawPixelEllipseShadow, drawPixelRing, drawPixelSpark } from './pixel-art'
import { drawBossRelic, drawPlayerWeapon, getSpriteBank, stampSprite } from './sprites'
import {
  ParticlePool,
  drawBossTelegraph,
  drawBossThreats,
  drawDebugArea,
  drawDebugLane,
  drawDelayedEffects,
  drawImpactFlash,
  drawPlayerActionVfx,
  drawProjectileVfx,
} from './vfx'
import type { FlashEvent } from './vfx'
import { WORLD_VIEW } from '../config/world'
import type { WorldState } from '../core/world-state'
import { drawWorldDebug, drawWorldLayout, drawWorldVignette } from './world'
import { drawRoomEnemy, drawRoomTelegraph } from './room-enemy'

function drawBossElementalAura(
  ctx: CanvasRenderingContext2D,
  enemy: CombatState['enemy'],
  config: GameConfig,
  time: number,
): void {
  if (!enemy.mark || enemy.hp <= 0) return
  const { spell, remaining } = enemy.mark
  const pal = PALETTE.elements[spell]
  const ex = enemy.position.x
  const ey = enemy.position.y
  const maxFrames = config.spells[spell].markFrames
  const ratio = clamp(remaining / Math.max(1, maxFrames), 0, 1)

  // Subtle foot-level elemental aura
  if (spell === 'fire') {
    drawPixelRing(ctx, ex, ey, config.enemy.radius + 3, pal.main, 0.42, true)
    for (let i = 0; i < 3; i++) {
      const a = time * 3.5 + i * 2.1
      const rise = (time * 18 + i * 5) % 14
      ctx.fillStyle = i === 0 ? pal.core : pal.main
      ctx.fillRect(Math.round(ex + Math.cos(a) * 11), Math.round(ey - rise), 1, 2)
    }
  } else if (spell === 'frost') {
    drawPixelRing(ctx, ex, ey, config.enemy.radius + 4, pal.main, 0.55)
    for (let i = 0; i < 4; i++) {
      const a = time * 1.4 + (i * Math.PI) / 2
      drawPixelSpark(ctx, ex + Math.cos(a) * (config.enemy.radius + 3), ey + Math.sin(a) * 6, 1, pal.core)
    }
  } else {
    drawPixelRing(ctx, ex, ey, config.enemy.radius + 4, pal.main, 0.48, true)
    const a = time * 12
    drawPixelSpark(ctx, ex + Math.cos(a) * 12, ey - 10 + Math.sin(a * 1.7) * 8, 2, pal.main, '#ffffff')
  }

  // Crisp pixel emblem + compact duration bar floating above Boss crown
  const bank = getSpriteBank()
  const bob = Math.round(Math.sin(time * 5.5))
  const iconX = Math.round(ex)
  const iconY = Math.round(ey) - 39 + bob
  stampSprite(ctx, bank.emblems[spell], iconX, iconY)

  const barW = 14
  const fillW = Math.max(1, Math.round(barW * ratio))
  ctx.fillStyle = '#0c0814'
  ctx.fillRect(iconX - Math.floor(barW / 2) - 1, iconY + 7, barW + 2, 3)
  ctx.fillStyle = pal.deep
  ctx.fillRect(iconX - Math.floor(barW / 2), iconY + 8, barW, 1)
  ctx.fillStyle = pal.core
  ctx.fillRect(iconX - Math.floor(barW / 2), iconY + 8, fillW, 1)
}

function drawBossPhaseTwoHalo(
  ctx: CanvasRenderingContext2D,
  enemy: CombatState['enemy'],
  time: number,
  vulnerable: boolean,
): void {
  if (enemy.stage !== 2 || enemy.hp <= 0) return
  const ex = enemy.position.x
  const ey = enemy.position.y - 16
  const alpha = vulnerable ? 0.28 : 0.72
  drawPixelRing(ctx, ex, ey, 16, PALETTE.bossPhase2Glow, alpha * 0.65, true)
  // 12 orbiting soul-scar motes honoring "Witch of Twelve Scars"
  const radiusX = vulnerable ? 14 : 18
  const radiusY = vulnerable ? 6 : 9
  for (let i = 0; i < 12; i++) {
    const a = time * (vulnerable ? 0.8 : 1.9) + (i / 12) * Math.PI * 2
    const sx = ex + Math.cos(a) * radiusX
    const sy = ey + Math.sin(a) * radiusY
    ctx.fillStyle = i % 3 === 0 ? '#ffd4e6' : i % 2 === 0 ? PALETTE.bossPhase2Glow : PALETTE.zoneCore
    ctx.fillRect(Math.round(sx), Math.round(sy), i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1)
  }
}

function drawPlayerActor(
  ctx: CanvasRenderingContext2D, state: CombatState, config: GameConfig,
  clock: number, moved: number, walkAccum: number, hitFlash = false,
): void {
  const { player } = state
  const bank = getSpriteBank()
  const downed = player.hp === 0
  const facing = player.action?.facing ?? player.facing
  const flipX = Math.cos(facing) < 0
  const charging = chargeReady(player.action, config) || player.action?.kind === 'charge'
  const act = player.action

  // Ground shadow
  drawPixelEllipseShadow(ctx, player.position.x, player.position.y + 2, downed ? 10 : 8, 3, '#080510', 0.68)

  // Subtle directional aim pip on ground so exact mouse heading is always crystal clear
  if (!downed) {
    const aim = direction(facing)
    const ax = player.position.x + aim.x * (config.player.radius + 7)
    const ay = player.position.y + aim.y * (config.player.radius + 7)
    ctx.fillStyle = state.build.weapon === 'staff' ? PALETTE.staffMain : PALETTE.swordMain
    ctx.fillRect(Math.round(ax) - 1, Math.round(ay), 3, 1)
    ctx.fillRect(Math.round(ax), Math.round(ay) - 1, 1, 3)
  }

  // Select player pose frame
  const sprite = downed ? bank.player.downed
    : act?.kind === 'dodge' ? bank.player.dodge
      : act?.kind === 'parry' ? bank.player.parry
        : act?.kind === 'potion' ? bank.player.potion
          : act?.kind === 'attack' || act?.kind === 'charge' || act?.kind === 'magic' ? bank.player.attack
            : moved > 0.25 ? (Math.floor(walkAccum) % 2 === 0 ? bank.player.walk0 : bank.player.walk1)
              : Math.floor(clock * 2.5) % 2 === 0 ? bank.player.idle0 : bank.player.idle1

  const weaponMode = charging ? 'chargeReady'
    : act?.kind === 'parry' ? 'parry'
      : act?.kind === 'magic' ? 'magic'
        : (act?.kind === 'attack' || act?.kind === 'charge') ? (act.phase === 'active' ? 'active' : 'windup')
          : 'idle'
  const spellColor = PALETTE.elements[state.build.spell].main
  const weaponBehind = Math.sin(facing) < 0

  if (!downed && act?.kind !== 'potion' && act?.kind !== 'dodge' && weaponBehind) {
    drawPlayerWeapon(ctx, player.position.x, player.position.y, facing, state.build.weapon, weaponMode, clock, spellColor)
  }

  stampSprite(ctx, sprite, player.position.x, player.position.y, flipX, hitFlash)

  if (!downed && act?.kind !== 'potion' && act?.kind !== 'dodge' && !weaponBehind) {
    drawPlayerWeapon(ctx, player.position.x, player.position.y, facing, state.build.weapon, weaponMode, clock, spellColor)
  }
}

export function createCanvasRenderer(canvas: HTMLCanvasElement, stage: HTMLElement) {
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法初始化 Canvas 2D')
  const ctx = context
  const arena = new GothicArenaRenderer()
  const chamber = new GothicArenaRenderer()
  const particles = new ParticlePool()
  const bank = getSpriteBank()

  const camera = { x: 0, y: 0 }
  const origin = { x: 0, y: 0 }
  let flashes: FlashEvent[] = []
  let shake = { lifetime: 0, remaining: 0, amplitude: 0 }
  let scale = 1
  let clock = 0
  let lastPlayerPos: Vec2 = { x: 0, y: 0 }
  let walkAccum = 0
  let dodgeGhostTick = 0
  let prevEnemyPhase = 'idle'
  let prevEnemyStage: 1 | 2 = 1
  let lastWorldPosition: Vec2 | undefined
  let worldFlashes: FlashEvent[] = []
  let worldDodgeGhostTick = 0
  const worldEnemyPositions = new Map<string, Vec2>()
  const worldEnemyPhases = new Map<string, string>()
  const worldEnemyAttacks = new Map<string, string>()

  function resize() {
    scale = Math.max(1, Math.floor(Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height)))
    const canvasW = canvas.width * scale
    const canvasH = canvas.height * scale
    const left = Math.floor((stage.clientWidth - canvasW) / 2)
    const top = Math.floor((stage.clientHeight - canvasH) / 2)
    canvas.style.width = `${canvasW}px`
    canvas.style.height = `${canvasH}px`
    stage.style.setProperty('--canvas-width', `${canvasW}px`)
    stage.style.setProperty('--canvas-height', `${canvasH}px`)
    stage.style.setProperty('--canvas-left', `${left}px`)
    stage.style.setProperty('--canvas-top', `${top}px`)
    canvas.style.left = `${left}px`
    canvas.style.top = `${top}px`
    ctx.imageSmoothingEnabled = false
  }

  resize()
  new ResizeObserver(resize).observe(stage)

  function drawRoom(world: WorldState, bossStage: 1 | 2) {
    const boss = world.room.boss
    drawWorldLayout(ctx, world, clock, boss && (() => {
      ctx.save()
      ctx.translate(boss.chamberLeft, 0)
      chamber.draw(ctx, { x: world.room.size.x - boss.chamberLeft, y: world.room.size.y }, clock, bossStage)
      ctx.restore()
      // Blend open doorway carpet across the 8px arena left-wall lip when boss gate is open
      if (!world.bossActive && world.hasDefeated(boss.id)) {
        const { y, height } = boss.gate
        ctx.fillStyle = '#21142b'
        ctx.fillRect(boss.chamberLeft - 4, y + 14, 18, height - 28)
        ctx.fillStyle = '#2d1b3b'
        ctx.fillRect(boss.chamberLeft - 4, y + 18, 18, 1)
        ctx.fillRect(boss.chamberLeft - 4, y + height - 19, 18, 1)
      }
    }))
  }

  function drawFade(world: WorldState) {
    if (world.fade <= 0) return
    const tone = world.roomId === 'R0' ? '15, 28, 51' : '8, 6, 13'
    ctx.fillStyle = `rgba(${tone}, ${world.fade})`
    ctx.fillRect(0, 0, WORLD_VIEW.x, WORLD_VIEW.y)
  }

  return {
    draw(state: CombatState, config: GameConfig, events: readonly CombatEvent[], elapsed: number, snapCamera = false, world?: WorldState): void {
      const safeElapsed = Math.min(Math.max(elapsed, 0), 0.1)
      const elapsedFrames = safeElapsed * TICK_HZ
      clock += safeElapsed

      if (snapCamera) {
        flashes = []
        particles.clear()
        shake.remaining = 0
        lastPlayerPos = { ...state.player.position }
        prevEnemyPhase = state.enemy.action.phase
        prevEnemyStage = state.enemy.stage
      }

      // Track player walk cycle from displacement (read-only)
      const moved = Math.hypot(state.player.position.x - lastPlayerPos.x, state.player.position.y - lastPlayerPos.y)
      if (moved > 0.15) walkAccum += moved * 0.25
      lastPlayerPos = { ...state.player.position }

      // Emit player dodge afterimage trail
      if (state.player.action?.kind === 'dodge') {
        dodgeGhostTick += elapsedFrames
        if (dodgeGhostTick >= 2.2) {
          dodgeGhostTick = 0
          particles.addAfterimage(state.player.position.x, state.player.position.y, Math.cos(state.player.action.facing) < 0)
        }
      } else {
        dodgeGhostTick = 2.2
      }

      // Reactive bursts on Boss posture break or Phase 2 transition
      if (state.enemy.action.phase === 'vulnerable' && prevEnemyPhase !== 'vulnerable') {
        particles.spawnBurst(state.enemy.position.x, state.enemy.position.y - 12, 22, '#ffd68a', '#ffffff', 1.2, 3.6, 28, 'spark')
      }
      if (state.enemy.stage === 2 && prevEnemyStage === 1) {
        particles.spawnBurst(state.enemy.position.x, state.enemy.position.y - 12, 28, PALETTE.bossPhase2Glow, '#ffe6f2', 1.5, 4.2, 34, 'spark')
      }
      prevEnemyPhase = state.enemy.action.phase
      prevEnemyStage = state.enemy.stage

      for (const flash of flashes) flash.remaining -= elapsedFrames
      flashes = flashes.filter((flash) => flash.remaining > 0)
      shake.remaining = Math.max(0, shake.remaining - elapsedFrames)

      for (const event of events) {
        const lifetime = config.feedback.flashFrames
        if (lifetime > 0) flashes.push({ ...event, lifetime, remaining: lifetime })
        particles.emitForEvent(event, state)
        const amplitude = event.kind in config.impact ? config.impact[event.kind as keyof GameConfig['impact']].shakePixels : 0
        if (amplitude > 0 && config.feedback.shakeFrames > 0) {
          shake = { lifetime: config.feedback.shakeFrames, remaining: config.feedback.shakeFrames, amplitude }
        }
      }

      particles.update(elapsedFrames, state.player.position)

      const view = world ? WORLD_VIEW : viewportSize(config)
      const viewChanged = canvas.width !== view.x || canvas.height !== view.y
      if (viewChanged) {
        canvas.width = view.x
        canvas.height = view.y
      }
      if (viewChanged || snapCamera) resize()
      ctx.imageSmoothingEnabled = false

      const bounds = world?.room.size ?? arenaSize(config)
      const { player, enemy } = state
      const follow = snapCamera ? 1 : 1 - Math.exp(-config.camera.followRate * safeElapsed)
      for (const axis of ['x', 'y'] as const) {
        const limit = bounds[axis] - view[axis]
        const focus = player.position[axis] + (enemy.position[axis] - player.position[axis]) * config.camera.enemyWeight
        const target = clamp(focus - view[axis] / 2, 0, limit)
        camera[axis] = clamp(camera[axis] + (target - camera[axis]) * follow, 0, limit)
        origin[axis] = Math.round(world?.camera[axis] ?? camera[axis])
      }
      if (shake.remaining > 0) {
        const strength = shake.amplitude * shake.remaining / shake.lifetime
        const phase = (shake.lifetime - shake.remaining) * 2.1
        origin.x += Math.round(Math.cos(phase) * strength)
        origin.y += Math.round(Math.sin(phase + 0.6) * strength * 0.6)
      }

      // 1. Background void clear
      ctx.fillStyle = PALETTE.voidBg
      ctx.fillRect(0, 0, view.x, view.y)

      ctx.save()
      ctx.translate(-origin.x, -origin.y)

      // 2. Pre-baked 3/4 Gothic Cathedral Arena & live braziers/dust
      if (world) drawRoom(world, enemy.stage)
      else arena.draw(ctx, bounds, clock, enemy.stage)

      // 3. Floor-layer Boss Threats (Phase 2 erosion zones & crimson shadows)
      drawBossThreats(ctx, state, config, clock)

      // 4. Boss Phase 2 transition shockwave
      const enemyAction = enemy.action
      if (enemyAction.phase === 'transition') {
        const progress = clamp(enemyAction.elapsed / config.enemy.phaseTwo.transitionFrames, 0, 1)
        const waveR = config.enemy.radius + 10 + Math.round(58 * progress)
        drawPixelRing(ctx, enemy.position.x, enemy.position.y, waveR, PALETTE.bossPhase2Glow, 1 - progress * 0.65)
        drawPixelRing(ctx, enemy.position.x, enemy.position.y, Math.max(4, waveR - 6), '#ffd6ee', 0.85 - progress * 0.5, true)
        drawPixelRing(ctx, enemy.position.x, enemy.position.y, config.enemy.radius + 8, '#ffffff', 0.9)
      }

      // 5. Boss active cold-blue / crimson-red telegraphs
      const telegraph = 'move' in enemyAction && enemyAction.phase !== 'recovery' && enemy.hp > 0 && player.hp > 0
      if (telegraph) drawBossTelegraph(ctx, enemy, config, clock)

      // 6. Player action ground/sector VFX, dodge afterimages & delayed engravings
      particles.drawAfterimages(ctx)
      drawPlayerActionVfx(ctx, state, config, clock)
      drawDelayedEffects(ctx, state, clock)

      // 7. Y-sorted 3/4 characters (Player & Witch of Twelve Scars)
      const drawBossActor = () => {
        const downed = enemy.hp === 0
        const vulnerable = !downed && enemyAction.phase === 'vulnerable'
        const hitFlash = flashes.some((e) => e.target === 'enemy' && e.remaining > e.lifetime * 0.55)
        const facing = 'facing' in enemyAction ? enemyAction.facing : Math.atan2(player.position.y - enemy.position.y, player.position.x - enemy.position.x)
        const flipX = Math.cos(facing) < 0
        const set = enemy.stage === 2 ? bank.bossP2 : bank.bossP1

        // Ground shadow
        drawPixelEllipseShadow(ctx, enemy.position.x, enemy.position.y + 3, vulnerable || downed ? 15 : 13, 5, '#080510', 0.72)

        // Phase 2 soul-fissure aura behind body
        drawBossPhaseTwoHalo(ctx, enemy, clock, vulnerable)

        // Pick pose sprite
        const sprite = downed ? set.downed
          : vulnerable ? set.vulnerable
            : enemyAction.phase === 'parried' ? set.parried
              : enemyAction.phase === 'windup' || enemyAction.phase === 'transition' ? set.windup
                : enemyAction.phase === 'impact' ? set.impact
                  : Math.floor(clock * 2.6) % 2 === 0 ? set.idle0 : set.idle1

        // Subtle bob when idle/floating
        const bobY = (!downed && !vulnerable && enemyAction.phase === 'idle') ? Math.round(Math.sin(clock * 3.2)) : 0
        const signal = telegraph ? bossMoves[enemyAction.move].signal : null
        const relicBehind = Math.sin(facing) < 0

        if (!downed && relicBehind) {
          drawBossRelic(ctx, enemy.position.x, enemy.position.y + bobY, facing, enemy.stage, signal, enemyAction.phase, clock)
        }

        stampSprite(ctx, sprite, enemy.position.x, enemy.position.y + bobY, flipX, hitFlash)

        if (!downed && !relicBehind) {
          drawBossRelic(ctx, enemy.position.x, enemy.position.y + bobY, facing, enemy.stage, signal, enemyAction.phase, clock)
        }

        // Unmistakable golden stagger stars/halo when Boss posture is broken (vulnerable)
        if (vulnerable) {
          const haloY = enemy.position.y - 24
          drawPixelRing(ctx, enemy.position.x, haloY, 10, '#f5c77a', 0.75, true)
          for (let i = 0; i < 3; i++) {
            const a = clock * 4.5 + (i * Math.PI * 2) / 3
            drawPixelSpark(ctx, enemy.position.x + Math.cos(a) * 10, haloY + Math.sin(a) * 4, 2, '#ffd88a', '#ffffff')
          }
        }

        // Crisp telegraph glint on Boss eyes/crown for instant signal clarity
        if (signal && !hitFlash) {
          const glintColor = signal === 'blue' ? PALETTE.signalBlue : PALETTE.signalRed
          const glintCore = signal === 'blue' ? PALETTE.signalBlueCore : PALETTE.signalRedCore
          drawPixelSpark(ctx, enemy.position.x, enemy.position.y - 25 + bobY, 3, glintColor, glintCore)
        }

        // Elemental mark aura & pixel icon above Boss
        drawBossElementalAura(ctx, enemy, config, clock)
      }

      const drawPlayer = () => drawPlayerActor(ctx, state, config, clock, moved, walkAccum,
        flashes.some((e) => e.target === 'player' && e.remaining > e.lifetime * 0.55))

      if (enemy.position.y < player.position.y) {
        drawBossActor()
        drawPlayer()
      } else {
        drawPlayer()
        drawBossActor()
      }

      // 8. Projectiles, Impact Flashes & Pixel Particles
      for (const shot of state.projectiles) drawProjectileVfx(ctx, shot, clock, config.debug.shapes)
      for (const flash of flashes) drawImpactFlash(ctx, flash, config[flash.target].radius)
      particles.drawParticles(ctx)

      ctx.restore()

      // 9. Atmospheric screen-space cathedral vignette (gentle, never obscures center action)
      const { maxHp } = combatStats(state, config)
      const lowHp = player.hp > 0 && player.hp / Math.max(1, maxHp) <= 0.34
      arena.drawVignette(ctx, view, enemy.stage, lowHp)

      // 10. F1 Debug Hitboxes & Shapes Overlay — ALWAYS drawn LAST on top so nothing ever masks them!
      if (config.debug.shapes) {
        ctx.save()
        ctx.translate(-origin.x, -origin.y)
        if (world) drawWorldDebug(ctx, world, config.player.radius)
        drawDebugArea(ctx, { center: player.position, radius: config.player.radius }, '#85ddbb', 0.08)
        drawDebugArea(ctx, { center: enemy.position, radius: config.enemy.radius }, '#ddacfb', 0.08)
        const facing = player.action?.facing ?? player.facing
        const charging = chargeReady(player.action, config) || player.action?.kind === 'charge'
        if (state.build.weapon === 'staff' || charging) {
          const tuning = charging ? config.weapons[state.build.weapon].charge : config.weapons.staff.attack
          drawDebugLane(ctx, player.position, facing, tuning.range, tuning.radius, '#e5d6fc')
        } else {
          drawDebugArea(ctx, playerSector(player, config.weapons.sword.attack), '#e5d6fc', 0, true)
        }
        ctx.restore()
      }
    },

    drawWorld(world: WorldState, config: GameConfig, events: readonly CombatEvent[], elapsed: number, snap = false): void {
      if (world.bossVisible) {
        this.draw(world.combat, config, events, elapsed, snap, world)
        drawFade(world)
        return
      }
      const seconds = Math.min(Math.max(elapsed, 0), 0.1)
      const elapsedFrames = seconds * TICK_HZ
      clock += seconds
      if (canvas.width !== WORLD_VIEW.x || canvas.height !== WORLD_VIEW.y) {
        canvas.width = WORLD_VIEW.x
        canvas.height = WORLD_VIEW.y
        resize()
      } else if (snap) resize()
      ctx.imageSmoothingEnabled = false

      const moved = snap || !lastWorldPosition ? 0 : Math.hypot(
        world.position.x - lastWorldPosition.x, world.position.y - lastWorldPosition.y,
      )
      lastWorldPosition = { ...world.position }
      if (moved > 0.15) walkAccum += moved * 0.25

      if (snap) {
        worldFlashes = []
        particles.clear()
        shake.remaining = 0
        worldEnemyPositions.clear()
        worldEnemyPhases.clear()
        worldEnemyAttacks.clear()
      }

      // Player dodge afterimage trail during exploration combat
      if (world.combat.player.action?.kind === 'dodge') {
        worldDodgeGhostTick += elapsedFrames
        if (worldDodgeGhostTick >= 2.2) {
          worldDodgeGhostTick = 0
          particles.addAfterimage(world.position.x, world.position.y, Math.cos(world.combat.player.action.facing) < 0)
        }
      } else {
        worldDodgeGhostTick = 2.2
      }

      // Observe room-enemy state transitions for crisp read-only VFX bursts
      const enemyMoved = new Map<string, boolean>()
      for (const enemy of world.enemies) {
        const prevPos = worldEnemyPositions.get(enemy.id)
        const dist = prevPos ? Math.hypot(enemy.position.x - prevPos.x, enemy.position.y - prevPos.y) : 0
        enemyMoved.set(enemy.id, dist > 0.12)
        worldEnemyPositions.set(enemy.id, { ...enemy.position })

        const prevPhase = worldEnemyPhases.get(enemy.id)
        if (enemy.action.phase === 'vulnerable' && prevPhase !== 'vulnerable') {
          particles.spawnBurst(enemy.position.x, enemy.position.y - 10, 18, '#ffd68a', '#ffffff', 1.1, 3.2, 24, 'spark')
        }
        worldEnemyPhases.set(enemy.id, enemy.action.phase)

        // Candle mage retreat blue wisp & Knight heavy slam shock dust
        if (enemy.kind === 'candle_mage' && enemy.retreatFrames > 0 && Math.floor(clock * 30) % 2 === 0) {
          particles.spawnBurst(enemy.position.x, enemy.position.y - 4, 2, PALETTE.signalBlue, '#d9f4ff', 0.4, 1.4, 14, 'pixel')
        }
        const attackKey = enemy.attack ? `${enemy.attack.move.name}:${enemy.attack.phase}` : 'none'
        const prevAttackKey = worldEnemyAttacks.get(enemy.id)
        if (enemy.kind === 'acolyte_knight' && prevAttackKey === '重砸:windup' && attackKey === '重砸:recovery') {
          particles.spawnBurst(enemy.position.x, enemy.position.y, 16, PALETTE.signalRed, PALETTE.signalRedCore, 1.2, 3.2, 22, 'pixel')
        }
        worldEnemyAttacks.set(enemy.id, attackKey)
      }

      for (const flash of worldFlashes) flash.remaining -= elapsedFrames
      worldFlashes = worldFlashes.filter((flash) => flash.remaining > 0)
      shake.remaining = Math.max(0, shake.remaining - elapsedFrames)
      const lifetime = config.feedback.flashFrames
      for (const event of events) {
        if (lifetime > 0) worldFlashes.push({ ...event, lifetime, remaining: lifetime })
        particles.emitForEvent(event, world.combat)
        const amplitude = event.kind in config.impact ? config.impact[event.kind as keyof GameConfig['impact']].shakePixels : 0
        if (amplitude > 0 && config.feedback.shakeFrames > 0) {
          shake = { lifetime: config.feedback.shakeFrames, remaining: config.feedback.shakeFrames, amplitude }
        }
      }
      particles.update(elapsedFrames, world.position)

      origin.x = Math.round(world.camera.x)
      origin.y = Math.round(world.camera.y)
      if (shake.remaining > 0) {
        const strength = (shake.amplitude * shake.remaining) / shake.lifetime
        const phase = (shake.lifetime - shake.remaining) * 2.1
        origin.x += Math.round(Math.cos(phase) * strength)
        origin.y += Math.round(Math.sin(phase + 0.6) * strength * 0.6)
      }

      ctx.fillStyle = world.roomId === 'R0' ? PALETTE.ferry.waterDeep : PALETTE.voidBg
      ctx.fillRect(0, 0, WORLD_VIEW.x, WORLD_VIEW.y)

      ctx.save()
      ctx.translate(-origin.x, -origin.y)
      drawRoom(world, 1)
      for (const enemy of world.enemies) drawRoomTelegraph(ctx, enemy, clock)
      particles.drawAfterimages(ctx)
      drawPlayerActionVfx(ctx, world.combat, config, clock)
      drawDelayedEffects(ctx, world.combat, clock)
      const inFront = (flash: FlashEvent) => flash.remaining > flash.lifetime * 0.45
      const enemies = [...world.enemies].sort((a, b) => a.position.y - b.position.y)
      const actor = (enemy: typeof enemies[number]) => drawRoomEnemy(
        ctx,
        enemy,
        worldFlashes.some((flash) => flash.enemyId === enemy.id && inFront(flash)),
        clock,
        enemyMoved.get(enemy.id) ?? false,
      )
      for (const enemy of enemies) if (enemy.position.y < world.position.y) actor(enemy)
      drawPlayerActor(ctx, world.combat, config, clock, moved, walkAccum,
        worldFlashes.some((flash) => flash.kind === 'received' && inFront(flash)))
      for (const enemy of enemies) if (enemy.position.y >= world.position.y) actor(enemy)
      for (const shot of world.combat.projectiles) drawProjectileVfx(ctx, shot, clock, config.debug.shapes)
      for (const flash of worldFlashes) drawImpactFlash(ctx, flash,
        world.enemies.find((enemy) => enemy.id === flash.enemyId)?.tuning.radius ?? config.player.radius)
      particles.drawParticles(ctx)
      if (config.debug.shapes) drawWorldDebug(ctx, world, config.player.radius)
      ctx.restore()

      const lowHp = world.combat.player.hp > 0 && world.combat.player.hp / Math.max(1, world.soul.maxHp) <= 0.34
      drawWorldVignette(ctx, WORLD_VIEW.x, WORLD_VIEW.y, world.roomId, lowHp)
      drawFade(world)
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
