import type { Vec2 } from '../core/geometry'
import type { EnemyKind } from './enemies'

export const WORLD_VIEW = { x: 480, y: 270 }
export const START_ROOM = 'R1'
export const roomIds = ['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6'] as const
export type RoomId = typeof roomIds[number]
export const shortcutIds = ['chapel-grate'] as const
export type ShortcutId = typeof shortcutIds[number]

export interface RoomRect {
  x: number
  y: number
  width: number
  height: number
}

export interface RoomDoor {
  id: string
  side: 'north' | 'south' | 'west' | 'east'
  center: number
  width: number
  destination: RoomId
  // Safe position inside this endpoint when entering from its reciprocal door.
  arrival: Vec2
  shortcut?: ShortcutId
}

interface Point {
  id: string
  name: string
  position: Vec2
  feedback: string
  radius?: number
}

export type InteractionPoint = Point & (
  | { kind: 'sanctuary' | 'altar' | 'pickup' | 'ferry_stele' }
  | { kind: 'memory'; afterDefeat?: string }
  | { kind: 'shortcut_lever' | 'shortcut_gate'; shortcut: ShortcutId }
  | { kind: 'boss_gate' }
)

export interface EnemySpawn {
  id: string
  kind: EnemyKind
  position: Vec2
  permanent?: boolean
}

export interface BossEncounter {
  id: string
  entrance: Vec2
  position: Vec2
  chamberLeft: number
  gate: RoomRect
}

export interface RoomConfig {
  name: string
  size: Vec2
  spawn: Vec2
  walls: readonly RoomRect[]
  doors: readonly RoomDoor[]
  points: readonly InteractionPoint[]
  enemies?: readonly EnemySpawn[]
  boss?: BossEncounter
  hazards?: readonly RoomRect[]
}

export const worldRules = {
  wallThickness: 16,
  transitionFrames: 10,
  interactionRadius: 34,
  noticeFrames: 145,
  followRate: 10,
  autosaveFrames: 60,
}

export const shortcuts = {
  'chapel-grate': { openingRoom: 'R4', leverId: 'chapel-lever', guardId: 'chapel-warden' },
} as const satisfies Record<ShortcutId, { openingRoom: RoomId; leverId: string; guardId: string }>

export const rooms: Record<RoomId, RoomConfig> = {
  R0: {
    name: '彼岸渡口', size: WORLD_VIEW, spawn: { x: 116, y: 136 },
    walls: [
      { x: 182, y: 38, width: 116, height: 40 },
      { x: 182, y: 192, width: 116, height: 40 },
    ],
    doors: [],
    points: [
      { id: 'ferry-memory', kind: 'memory', name: '水边的等候', position: { x: 174, y: 136 }, feedback: '水边的等候' },
      { id: 'ferry-ferryman', kind: 'memory', name: '摆渡人的灯', position: { x: 241, y: 106 }, feedback: '摆渡人的灯' },
      { id: 'ferry-bloom', kind: 'memory', name: '留给明日', position: { x: 307, y: 154 }, feedback: '留给明日' },
      { id: 'ferry-stele', kind: 'ferry_stele', name: '渡口石碑', position: { x: 408, y: 136 }, feedback: '渡口石碑 · 可重返现世' },
    ],
  },
  R1: {
    name: '废弃复生圣堂 · 安魂圣所', size: WORLD_VIEW, spawn: { x: 240, y: 174 },
    walls: [
      { x: 128, y: 53, width: 30, height: 65 },
      { x: 322, y: 53, width: 30, height: 65 },
      { x: 128, y: 215, width: 30, height: 24 },
      { x: 322, y: 215, width: 30, height: 24 },
    ],
    doors: [
      { id: 'sanctuary-gallery', side: 'north', center: 240, width: 64, destination: 'R2', arrival: { x: 240, y: 48 } },
      { id: 'chapel-sanctuary', side: 'west', center: 174, width: 60, destination: 'R4', arrival: { x: 48, y: 174 }, shortcut: 'chapel-grate' },
    ],
    points: [
      { id: 'sanctuary', kind: 'sanctuary', name: '安魂圣所', position: { x: 270, y: 174 }, feedback: '已记录安魂圣所' },
      { id: 'sanctuary-grate', kind: 'shortcut_gate', name: '反锁铁栅', position: { x: 27, y: 174 }, feedback: '此门从另一侧紧锁', shortcut: 'chapel-grate' },
      { id: 'sanctuary-register', kind: 'memory', name: '圣堂名簿', position: { x: 353, y: 164 }, feedback: '圣堂名簿' },
    ],
  },
  R2: {
    name: '坍塌月光回廊', size: { x: 720, y: 360 }, spawn: { x: 240, y: 312 },
    enemies: [
      { id: 'gallery-knight', kind: 'acolyte_knight', position: { x: 240, y: 234 } },
      { id: 'gallery-mage', kind: 'candle_mage', position: { x: 292, y: 205 } },
    ],
    walls: [
      { x: 72, y: 116, width: 103, height: 42 },
      { x: 310, y: 116, width: 208, height: 38 },
      { x: 374, y: 231, width: 177, height: 50 },
      { x: 584, y: 82, width: 55, height: 82 },
    ],
    doors: [
      { id: 'sanctuary-gallery', side: 'south', center: 240, width: 64, destination: 'R1', arrival: { x: 240, y: 312 } },
      { id: 'gallery-courtyard', side: 'north', center: 240, width: 62, destination: 'R3', arrival: { x: 240, y: 48 } },
    ],
    points: [
      { id: 'gallery-memory', kind: 'memory', name: '月光残响', position: { x: 267, y: 240 }, feedback: '月光残响' },
      { id: 'gallery-relic', kind: 'pickup', name: '残影刻印', position: { x: 496, y: 188 }, feedback: '获得刻印「残影」' },
    ],
  },
  R3: {
    name: '钟楼前庭', size: { x: 640, y: 360 }, spawn: { x: 320, y: 312 },
    enemies: [
      { id: 'courtyard-knight-west', kind: 'acolyte_knight', position: { x: 247, y: 210 } },
      { id: 'courtyard-knight-east', kind: 'acolyte_knight', position: { x: 395, y: 210 } },
      { id: 'courtyard-mage', kind: 'candle_mage', position: { x: 344, y: 141 } },
    ],
    walls: [
      { x: 228, y: 52, width: 184, height: 65 },
      { x: 120, y: 234, width: 105, height: 40 },
      { x: 425, y: 234, width: 105, height: 40 },
    ],
    doors: [
      { id: 'gallery-courtyard', side: 'south', center: 320, width: 62, destination: 'R2', arrival: { x: 320, y: 312 } },
      { id: 'courtyard-chapel', side: 'west', center: 176, width: 64, destination: 'R4', arrival: { x: 48, y: 176 } },
      { id: 'courtyard-stairs', side: 'east', center: 176, width: 64, destination: 'R5', arrival: { x: 592, y: 176 } },
    ],
    points: [
      { id: 'courtyard-memory', kind: 'memory', name: '钟楼残响', position: { x: 320, y: 141 }, feedback: '钟楼残响 · 左通浸水礼拜堂，右通裂隙长阶' },
      { id: 'courtyard-frost', kind: 'pickup', name: '冰霜魔法', position: { x: 527, y: 133 }, feedback: '领悟魔法「冰霜」' },
      { id: 'courtyard-mana', kind: 'pickup', name: '聚魔刻印', position: { x: 147, y: 161 }, feedback: '获得刻印「聚魔」' },
    ],
  },
  R4: {
    name: '浸水礼拜堂', size: { x: 640, y: 360 }, spawn: { x: 592, y: 176 },
    enemies: [{ id: 'chapel-warden', kind: 'seal_warden', position: { x: 511, y: 181 }, permanent: true }],
    walls: [
      { x: 178, y: 72, width: 286, height: 48 },
      { x: 178, y: 235, width: 286, height: 56 },
      { x: 88, y: 230, width: 44, height: 52 },
    ],
    doors: [
      { id: 'courtyard-chapel', side: 'east', center: 176, width: 64, destination: 'R3', arrival: { x: 592, y: 176 } },
      { id: 'chapel-sanctuary', side: 'south', center: 522, width: 60, destination: 'R1', arrival: { x: 522, y: 312 }, shortcut: 'chapel-grate' },
    ],
    points: [
      { id: 'chapel-lever', kind: 'shortcut_lever', name: '铁栅拉闸', position: { x: 522, y: 313 }, feedback: '已开启铁栅捷径 · 可往返安魂圣所', shortcut: 'chapel-grate' },
      { id: 'chapel-relic', kind: 'pickup', name: '星辉法杖', position: { x: 320, y: 212 }, feedback: '获得「星辉法杖」' },
      { id: 'chapel-lightning', kind: 'pickup', name: '雷电魔法', position: { x: 116, y: 146 }, feedback: '领悟魔法「雷电」' },
      { id: 'chapel-crimson', kind: 'pickup', name: '猩红刻印', position: { x: 228, y: 317 }, feedback: '获得刻印「猩红」' },
    ],
  },
  R5: {
    name: '裂隙长阶', size: { x: 720, y: 420 }, spawn: { x: 48, y: 222 },
    enemies: [
      { id: 'stairs-knight', kind: 'acolyte_knight', position: { x: 581, y: 220 } },
      { id: 'stairs-mage', kind: 'candle_mage', position: { x: 617, y: 145 } },
    ],
    walls: [
      { x: 124, y: 50, width: 150, height: 82 },
      { x: 103, y: 284, width: 212, height: 56 },
      { x: 484, y: 256, width: 136, height: 79 },
    ],
    doors: [
      { id: 'courtyard-stairs', side: 'west', center: 222, width: 64, destination: 'R3', arrival: { x: 48, y: 222 } },
      { id: 'stairs-altar', side: 'east', center: 118, width: 64, destination: 'R6', arrival: { x: 672, y: 118 } },
    ],
    points: [
      { id: 'stairs-altar', kind: 'altar', name: '刻痕祭坛', position: { x: 330, y: 210 }, feedback: '已记录刻痕祭坛' },
      { id: 'stairs-inscription', kind: 'memory', name: '长阶碑文', position: { x: 577, y: 157 }, feedback: '长阶碑文 · 东侧通往十二刻痕圣坛' },
      { id: 'stairs-sunder', kind: 'pickup', name: '碎甲刻印', position: { x: 231, y: 250 }, feedback: '获得刻印「碎甲」' },
    ],
  },
  R6: {
    name: '十二刻痕圣坛', size: { x: 960, y: 540 }, spawn: { x: 48, y: 270 },
    boss: {
      id: 'witch-of-twelve-scars', entrance: { x: 426, y: 270 }, position: { x: 620, y: 270 },
      chamberLeft: 389, gate: { x: 365, y: 225, width: 24, height: 90 },
    },
    walls: [
      { x: 145, y: 156, width: 124, height: 46 },
      { x: 145, y: 338, width: 124, height: 46 },
      { x: 365, y: 16, width: 24, height: 209 },
      { x: 365, y: 315, width: 24, height: 209 },
    ],
    doors: [
      { id: 'stairs-altar', side: 'west', center: 270, width: 64, destination: 'R5', arrival: { x: 48, y: 270 } },
    ],
    points: [
      { id: 'boss-gate', kind: 'boss_gate', name: '开启首领门', position: { x: 350, y: 270 }, feedback: '十二刻痕的魔女 · 首领战开始' },
      { id: 'witch-memory', kind: 'memory', name: '未赴的约', position: { x: 822, y: 270 }, feedback: '未赴的约', afterDefeat: 'witch-of-twelve-scars' },
    ],
  },
}
