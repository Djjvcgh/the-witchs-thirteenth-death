import { ENGRAVING_SLOTS, engravings, spells, weapons } from '../config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../config/arsenal'
import type { GameConfig } from '../config/combat'
import { createEnemyConfig, WORLD_COMBAT } from '../config/enemies'
import { defeatRewards, rewards, soulRules } from '../config/exploration'
import { memoryAt } from '../config/lore'
import type { Memory } from '../config/lore'
import { MAX_DEATH_MARKS } from '../config/run'
import { rooms, shortcuts, worldRules, WORLD_VIEW } from '../config/world'
import type { BossEncounter, InteractionPoint, RoomDoor, RoomId, RoomRect, ShortcutId } from '../config/world'
import type { Build } from './build'
import { createCombat, setBuild, stepCombat } from './combat'
import type { CombatInput, CombatState } from './combat'
import { clampDeathMarks, explorationSoul } from './death-marks'
import { STEP_SECONDS } from './fixed-step'
import { clamp, distanceSquared } from './geometry'
import type { Vec2 } from './geometry'
import { doorRect, isSafePosition, reachesDoor, roomSolids } from './room-collision'
import { RoomCombat } from './room-combat'
import { newSave } from './save-data'
import type { SaveData } from './save-data'
import { canEquip, claimDefeatReward, claimReward, savedBuild } from './world-progress'

export interface WorldInput extends CombatInput {
  interact?: boolean
}

type Transition = { frames: number; remaining: number } & ({ phase: 'out'; door: RoomDoor } | { phase: 'in' })

export type WorldPanel =
  | { kind: 'rest'; tier: 'sanctuary' | 'altar' }
  | { kind: 'memory'; memory: Memory }
  | { kind: 'journal' | 'ferry' }

export class WorldState {
  readonly combat: CombatState
  bossActive = false
  bossVisible = false
  camera: Vec2 = { x: 0, y: 0 }
  solids: readonly RoomRect[] = []
  transition: Transition | null = null
  notice: { text: string; frames: number } | null = null
  panel: WorldPanel | null = null
  private progress: SaveData
  private bossIntro = 0
  private bossIntroFrames = 1
  private respawnRemaining = 0
  private ferryPending = false

  constructor(
    private config: GameConfig, readonly tuning = { ...worldRules }, save = newSave(),
    readonly roomCombat = new RoomCombat(createEnemyConfig(), { ...WORLD_COMBAT }),
    readonly soulTuning = { ...soulRules },
  ) {
    this.progress = { ...save, equipped: savedBuild(save, save.equipped) }
    this.combat = createCombat(config, this.progress.equipped, undefined, save.deathMarks)
    this.combat.soulRules = soulTuning
    this.combat.player.hp = this.soul.maxHp
    this.enter(save.room, save.position)
  }

  get roomId() { return this.progress.room }
  get room() { return rooms[this.roomId] }
  get position() { return this.combat.player.position }
  get enemies() { return this.roomCombat.enemies }
  get respawning() { return this.respawnRemaining > 0 }
  get openShortcuts() { return this.progress.openShortcuts }
  get progression(): Readonly<SaveData> { return this.progress }
  get soul() {
    return this.soulFor(this.combat.build.mutations?.length ?? 0)
  }

  soulFor(mutations: number) {
    return explorationSoul(this.progress.deathMarks, mutations, this.config.player.maxHp, this.soulTuning)
  }

  get fade() {
    if (this.respawning && this.ferryPending) return clamp(1 - this.respawnRemaining / this.soulTuning.ferryFadeFrames, 0, 1)
    if (this.bossIntro > 0) return this.bossIntro / this.bossIntroFrames
    if (!this.transition) return 0
    const ratio = this.transition.remaining / this.transition.frames
    return this.transition.phase === 'out' ? 1 - ratio : ratio
  }

  get nearest(): InteractionPoint | undefined {
    if (this.transition || this.bossActive || this.respawning || this.panel) return undefined
    let best = Infinity
    let nearest: InteractionPoint | undefined
    for (const point of this.room.points) {
      if (!this.isPointVisible(point)) continue
      const distance = distanceSquared(this.position, point.position)
      if (distance >= best || distance > (point.radius ?? this.tuning.interactionRadius) ** 2) continue
      nearest = point
      best = distance
    }
    return nearest
  }

  isPointVisible(point: InteractionPoint): boolean {
    if (point.kind === 'shortcut_gate') return !this.isOpen(point.shortcut)
    if (point.kind === 'boss_gate') return !this.bossVisible && (!this.room.boss || !this.hasDefeated(this.room.boss.id))
    if (point.kind === 'pickup') return !this.progress.collectedItems.includes(point.id)
    if (point.kind === 'memory' && point.afterDefeat) return this.hasDefeated(point.afterDefeat)
    return true
  }

  saveData(): SaveData {
    if (this.respawning) {
      if (this.ferryPending) return { ...this.progress, room: 'R0', position: { ...rooms.R0.spawn } }
      const { room, point } = this.checkpoint()
      return { ...this.progress, room, position: { ...point.position } }
    }
    if (this.bossActive) return { ...this.progress, position: { ...this.room.points.find(({ kind }) => kind === 'boss_gate')!.position } }
    return { ...this.progress, position: { ...this.position } }
  }

  isOpen(shortcut: ShortcutId): boolean {
    return this.openShortcuts.includes(shortcut)
  }

  hasDefeated(id: string): boolean {
    return this.progress.defeatedEnemies.includes(id)
  }

  setShortcut(shortcut: ShortcutId, open: boolean): boolean {
    if (open === this.isOpen(shortcut)) return false
    this.progress.openShortcuts = open ? [...this.openShortcuts, shortcut] : this.openShortcuts.filter((id) => id !== shortcut)
    this.refreshSolids()
    if (this.transition?.phase === 'out' && !open && this.transition.door.shortcut === shortcut) this.transition = null
    if (!this.safe(this.position)) {
      const doorway = this.room.doors.find((door) => door.shortcut === shortcut)
      this.place(doorway?.arrival ?? this.room.spawn, this.combat.player.facing)
    }
    return true
  }

  teleport(room: RoomId): void {
    this.transition = null
    this.notice = null
    if (this.respawning) this.restorePlayer()
    this.ferryPending = false
    this.enter(room, rooms[room].spawn)
  }

  closePanel(): void {
    this.panel = null
  }

  toggleJournal(): void {
    if (this.panel?.kind === 'journal') this.closePanel()
    else if (!this.panel && !this.respawning && !this.transition) this.panel = { kind: 'journal' }
  }

  equip(build: Build): boolean {
    if (this.panel?.kind !== 'rest' || !canEquip(this.progress, build)) return false
    const before = this.soul.maxHp
    this.progress.equipped = savedBuild(this.progress, build)
    setBuild(this.combat, this.progress.equipped)
    this.combat.player.hp = Math.min(1, this.combat.player.hp / before) * this.soul.maxHp
    return true
  }

  purify(): boolean {
    if (this.panel?.kind !== 'rest' || this.panel.tier !== 'sanctuary' || !this.progress.purificationCharges
      || (this.progress.deathMarks === 0 && !this.progress.equipped.mutations?.length)) return false
    this.progress.purificationCharges--
    this.restoreSoul()
    this.showNotice('灵魂净化完成 · 封印复原')
    return true
  }

  returnFromFerry(): boolean {
    if (this.roomId !== 'R0' || this.panel?.kind !== 'ferry') return false
    this.progress.ferryCount = Math.min(Number.MAX_SAFE_INTEGER, this.progress.ferryCount + 1)
    this.progress.lastRestId = 'sanctuary'
    this.restoreSoul()
    const { room, point } = this.checkpoint()
    this.enter(room, point.position)
    this.fadeIn(this.soulTuning.ferryFadeFrames)
    this.showNotice('已重返现世 · 安魂圣所')
    return true
  }

  debugSetMarks(marks: number): void {
    const before = this.soul.maxHp
    this.setMarks(marks)
    this.combat.player.hp = Math.min(1, this.combat.player.hp / before) * this.soul.maxHp
  }

  debugAdjustPurification(amount: number): void {
    this.progress.purificationCharges = clamp(this.progress.purificationCharges + amount, 0, Number.MAX_SAFE_INTEGER)
  }

  debugUnlockAll(): void {
    this.progress = {
      ...this.progress, unlockedWeapons: Object.keys(weapons) as WeaponId[],
      unlockedSpells: Object.keys(spells) as SpellId[], unlockedEngravings: Object.keys(engravings) as EngravingId[],
      engravingSlots: ENGRAVING_SLOTS,
    }
  }

  debugTriggerFerry(): void {
    if (this.roomId === 'R0' || this.respawning) return
    this.closePanel()
    this.transition = null
    this.setMarks(MAX_DEATH_MARKS)
    this.combat.player.hp = 0
    this.startRespawn()
  }

  clearRoomEnemies(): void {
    if (this.bossActive) {
      const gate = this.room.points.find(({ kind }) => kind === 'boss_gate')
      this.leaveBoss()
      if (gate) this.place(gate.position, 0)
    }
    this.roomCombat.populate([], [])
    this.clearAttacks()
  }

  refreshRoomEnemies(): void {
    if (this.bossActive && this.room.boss) this.startBoss(this.room.boss)
    else {
      this.clearAttacks()
      this.roomCombat.populate(this.room.enemies ?? [], this.progress.defeatedEnemies)
    }
  }

  // Returns true when a room entry or interaction changes persistent progress.
  step(input: WorldInput): boolean {
    this.combat.events.length = 0
    if (this.panel) {
      if (this.panel.kind === 'memory' && input.interact) this.closePanel()
      return false
    }
    if (this.notice && --this.notice.frames <= 0) this.notice = null
    if (this.respawnRemaining > 0) return --this.respawnRemaining === 0 && this.respawn()
    if (this.transition) return this.advanceTransition()
    if (this.bossActive) return this.stepBoss(input, this.room.boss!)
    const actions = this.roomId === 'R0' ? { move: input.move, aim: input.aim } : input
    const motion = this.roomCombat.step(this.combat, actions, this.config, { bounds: this.room.size, walls: this.solids })
    let changed = false
    for (const enemy of this.enemies) {
      if (enemy.hp === 0 && enemy.permanent && this.recordDefeat(enemy.id)) {
        const reward = rewards[defeatRewards[enemy.id]]
        this.showNotice(`已击败${enemy.tuning.name}${reward ? ` · 可以安全拉闸 · ${reward.message}` : ''}`)
        changed = true
      }
    }
    if (this.combat.player.hp === 0) return this.startRespawn()
    if (!motion) return changed
    const boss = this.room.boss
    if (boss && this.position.x >= boss.chamberLeft + this.config.player.radius && !this.progress.defeatedEnemies.includes(boss.id)) {
      return this.startBoss(boss)
    }
    const doorway = this.room.doors.find((door) => (!door.shortcut || this.isOpen(door.shortcut))
      && reachesDoor(this.position, motion, this.config.player.radius, this.room.size, door))
    if (doorway) {
      const frames = Math.max(1, Math.round(this.tuning.transitionFrames))
      this.transition = { phase: 'out', door: doorway, frames, remaining: frames }
    }
    this.follow(1 - Math.exp(-this.tuning.followRate * STEP_SECONDS))
    return (input.interact && this.interact()) || changed
  }

  private interact(): boolean {
    const point = this.nearest
    if (!point) return false
    this.showNotice(point.feedback)
    switch (point.kind) {
      case 'shortcut_lever': {
        const { openingRoom, leverId, guardId } = shortcuts[point.shortcut]
        if (!this.isOpen(point.shortcut) && !this.progress.defeatedEnemies.includes(guardId)) {
          this.showNotice('铁栅拉闸由断印守卫看守')
          return false
        }
        return this.roomId === openingRoom && point.id === leverId && this.setShortcut(point.shortcut, true)
      }
      case 'sanctuary':
      case 'altar':
        this.progress.lastRestId = point.id
        this.restorePlayer()
        this.refreshRoomEnemies()
        this.panel = { kind: 'rest', tier: point.kind }
        return true
      case 'pickup': {
        const updated = claimReward(this.progress, point.id)
        if (updated === this.progress) return false
        this.progress = updated
        this.showNotice(rewards[point.id].message)
        return true
      }
      case 'memory': {
        const memory = memoryAt(point.id, this.progress.ferryCount)
        if (!memory) return false
        this.panel = { kind: 'memory', memory }
        if (this.progress.readMemories.includes(memory.id)) return false
        this.progress.readMemories = [...this.progress.readMemories, memory.id]
        return true
      }
      case 'ferry_stele':
        this.panel = { kind: 'ferry' }
        return false
      case 'boss_gate':
        return this.room.boss ? this.startBoss(this.room.boss) : false
      default:
        return false
    }
  }

  private advanceTransition(): boolean {
    const transition = this.transition!
    if (--transition.remaining > 0) return false
    if (transition.phase === 'in') {
      this.transition = null
      return false
    }
    const { door } = transition
    const destination = rooms[door.destination]
    const entry = destination.doors.find(({ id }) => id === door.id)
    const facing = { north: Math.PI / 2, south: -Math.PI / 2, west: 0, east: Math.PI }
    this.enter(door.destination, entry?.arrival ?? destination.spawn, entry && facing[entry.side])
    this.fadeIn(transition.frames)
    return true
  }

  private enter(room: RoomId, position: Vec2, facing = 0): void {
    this.closePanel()
    this.progress.room = room
    this.leaveBoss()
    this.place(position, facing)
    this.refreshRoomEnemies()
  }

  private refreshSolids(): void {
    const solids = roomSolids(this.room, this.openShortcuts, this.tuning.wallThickness)
    if (this.bossActive) {
      if (this.room.boss) solids.push(this.room.boss.gate)
      for (const door of this.room.doors) solids.push(doorRect(this.room.size, door, this.tuning.wallThickness))
    }
    this.solids = solids
  }

  private safe(position: Vec2): boolean {
    return isSafePosition(position, this.config.player.radius, this.room.size, this.solids)
  }

  private place(position: Vec2, facing: number): void {
    const { player } = this.combat
    player.position = { ...(this.safe(position) ? position : this.room.spawn) }
    player.facing = facing
    this.clearAttacks()
    this.follow(1)
  }

  private clearAttacks(): void {
    const { player } = this.combat
    player.impulse = null
    player.action = null
    player.queued = null
    player.parryProtectionFrames = 0
    this.combat.projectiles.length = 0
    this.combat.threats.length = 0
    this.combat.delayed.length = 0
    this.combat.hitstop = 0
    this.combat.notice = null
  }

  private startBoss(boss: BossEncounter): boolean {
    this.bossActive = true
    this.bossVisible = true
    this.bossIntroFrames = Math.max(1, this.tuning.transitionFrames)
    this.bossIntro = this.bossIntroFrames
    this.combat.enemy = createCombat(this.config, this.combat.build).enemy
    this.combat.enemy.position = { ...boss.position }
    this.refreshSolids()
    this.place(boss.entrance, 0)
    this.showNotice('十二刻痕的魔女 · 首领战开始')
    return true
  }

  private stepBoss(input: WorldInput, boss: BossEncounter): boolean {
    if (this.bossIntro > 0) {
      this.bossIntro--
      return false
    }
    const thickness = this.tuning.wallThickness
    stepCombat(this.combat, input, this.config, {
      min: { x: boss.chamberLeft, y: thickness },
      max: { x: this.room.size.x - thickness, y: this.room.size.y - thickness },
    })
    this.follow(1 - Math.exp(-this.tuning.followRate * STEP_SECONDS))
    if (this.combat.player.hp === 0) return this.startRespawn()
    if (this.combat.enemy.hp > 0) return false
    this.bossActive = false
    this.refreshSolids()
    const reward = rewards[defeatRewards[boss.id]]
    this.showNotice(`已击败十二刻痕的魔女 · 圣坛大门已开启${reward ? ` · ${reward.message}` : ''}`)
    return this.recordDefeat(boss.id)
  }

  private leaveBoss(): void {
    this.bossActive = false
    this.bossVisible = false
    this.bossIntro = 0
    this.refreshSolids()
  }

  private recordDefeat(id: string): boolean {
    if (this.progress.defeatedEnemies.includes(id)) return false
    this.progress.defeatedEnemies = [...this.progress.defeatedEnemies, id]
    this.progress = claimDefeatReward(this.progress, id)
    return true
  }

  private checkpoint(): { room: RoomId; point: InteractionPoint } {
    for (const room of Object.keys(rooms) as RoomId[]) {
      const point = rooms[room].points.find(({ id }) => id === this.progress.lastRestId)
      if (point) return { room, point }
    }
    return { room: 'R1', point: rooms.R1.points[0] }
  }

  private showNotice(text: string, frames = this.tuning.noticeFrames): void {
    this.notice = { text, frames }
  }

  private startRespawn(): boolean {
    this.clearAttacks()
    this.ferryPending = this.progress.deathMarks === MAX_DEATH_MARKS
    if (!this.ferryPending) this.setMarks(this.progress.deathMarks + 1)
    this.respawnRemaining = Math.max(1, Math.round(this.roomCombat.rules.respawnFrames))
    this.showNotice(this.ferryPending ? '第十三次死亡 · 彼岸正在靠近' : '生命耗尽 · 即将返回上次休息处', this.respawnRemaining)
    return true
  }

  private restorePlayer(): void {
    const { position, facing } = this.combat.player
    this.respawnRemaining = 0
    this.combat.player = createCombat(this.config, this.combat.build).player
    this.combat.player.position = position
    this.combat.player.facing = facing
    this.combat.player.hp = this.soul.maxHp
  }

  private respawn(): boolean {
    this.restorePlayer()
    if (this.ferryPending) {
      this.ferryPending = false
      this.enter('R0', rooms.R0.spawn)
      this.fadeIn(this.soulTuning.ferryFadeFrames)
      this.showNotice('彼岸渡口 · 沿河前行，渡口石碑可送你回去')
      return true
    }
    const { room, point } = this.checkpoint()
    this.enter(room, point.position)
    this.showNotice(`已重生 · ${point.name}`)
    return true
  }

  private setMarks(marks: number): void {
    this.progress.deathMarks = clampDeathMarks(marks)
    this.combat.deathMarks = this.progress.deathMarks
  }

  private restoreSoul(): void {
    this.setMarks(0)
    this.progress.equipped = { ...this.progress.equipped, mutations: [] }
    setBuild(this.combat, this.progress.equipped)
    this.restorePlayer()
  }

  private fadeIn(duration: number): void {
    const frames = Math.max(1, Math.round(duration))
    this.transition = { phase: 'in', frames, remaining: frames }
  }

  private follow(weight: number): void {
    for (const axis of ['x', 'y'] as const) {
      const limit = Math.max(0, this.room.size[axis] - WORLD_VIEW[axis])
      const target = clamp(this.position[axis] - WORLD_VIEW[axis] / 2, 0, limit)
      this.camera[axis] = clamp(this.camera[axis] + (target - this.camera[axis]) * weight, 0, limit)
    }
  }
}
