import type { GameConfig } from '../config/combat'
import type { RoomId } from '../config/world'
import type { CombatEvent, CombatState } from '../core/combat'
import { chargeReady } from '../core/player-action'
import type { WorldState } from '../core/world-state'

const STORAGE_KEY = 'witch13-audio-muted'

interface AudioSnapshot {
  playerActionKey: string
  chargeReady: boolean
  potions: number
  enemyPhase: string
  enemyStage: 1 | 2
  playerDead: boolean
  enemyDead: boolean
}

interface WorldAudioSnapshot {
  roomId: RoomId
  collectedCount: number
  shortcutsCount: number
  purificationCharges: number
  ferryCount: number
  panelKind: string
  enemyAttacks: Map<string, string>
  enemyPhases: Map<string, string>
  enemyAlive: Map<string, boolean>
}

interface FerryAmbienceHandle {
  gain: GainNode
  oscillators: OscillatorNode[]
  timer: number
}

function readMutedPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function writeMutedPreference(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0')
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export interface SoundEngine {
  unlock(): void
  isMuted(): boolean
  setMuted(muted: boolean): void
  toggleMute(): boolean
  resetSnapshot(state: CombatState, config: GameConfig): void
  sync(state: CombatState, config: GameConfig, events: readonly CombatEvent[]): void
  resetWorldSnapshot(world: WorldState, config: GameConfig): void
  syncWorld(world: WorldState, config: GameConfig, events: readonly CombatEvent[]): void
  stopAmbience(): void
  playUiClick(): void
  playOutcome(kind: 'victory' | 'collapse'): void
}

export function createSoundEngine(): SoundEngine {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let noiseBuffer: AudioBuffer | null = null
  let muted = readMutedPreference()
  let prev: AudioSnapshot | null = null
  let prevWorld: WorldAudioSnapshot | null = null
  let ferryAmbience: FerryAmbienceHandle | null = null
  let wantFerryAmbience = false
  let chimeIndex = 0

  function ensureContext(): AudioContext | null {
    if (muted) return null
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined)
      }
      return ctx.state === 'running' ? ctx : null
    }
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return null
    try {
      ctx = new AudioCtor()
      master = ctx.createGain()
      master.gain.value = 0.28
      master.connect(ctx.destination)

      // Pre-bake 0.5s white noise buffer for crisp whooshes/explosions/thunder
      const length = Math.floor(ctx.sampleRate * 0.5)
      noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined)
      }
      return ctx.state === 'running' ? ctx : null
    } catch {
      return null
    }
  }

  function tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    delay = 0,
  ): void {
    const audio = ensureContext()
    if (!audio || !master) return
    const now = audio.currentTime + delay
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now)
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration)
    }
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.008, duration * 0.2))
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(master)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  function noise(
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1,
    delay = 0,
  ): void {
    const audio = ensureContext()
    if (!audio || !master || !noiseBuffer) return
    const now = audio.currentTime + delay
    const src = audio.createBufferSource()
    src.buffer = noiseBuffer
    const filter = audio.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = q
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now)
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration)
    }
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.01, duration * 0.25))
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    src.start(now)
    src.stop(now + duration + 0.02)
  }

  // ---- Synthesized Dark-Gothic Sound Cues ----

  function playSwordSwing(charged = false): void {
    noise(charged ? 0.22 : 0.12, charged ? 0.36 : 0.24, 'bandpass', charged ? 1600 : 2200, charged ? 320 : 520, 1.8)
    tone('sawtooth', charged ? 440 : 560, charged ? 140 : 220, charged ? 0.2 : 0.09, charged ? 0.16 : 0.1)
    if (charged) {
      tone('triangle', 880, 440, 0.24, 0.16, 0.01)
    }
  }

  function playStaffCast(charged = false): void {
    tone('triangle', charged ? 720 : 880, charged ? 1480 : 1240, charged ? 0.22 : 0.11, charged ? 0.22 : 0.14)
    tone('sine', charged ? 1080 : 1320, charged ? 660 : 880, charged ? 0.25 : 0.12, 0.12, 0.02)
    if (charged) {
      noise(0.18, 0.2, 'highpass', 1800, 700, 1.2)
    }
  }

  function playChargeReady(): void {
    tone('sine', 660, 660, 0.12, 0.13)
    tone('triangle', 990, 1020, 0.2, 0.15, 0.045)
  }

  function playSpellRelease(spell: 'fire' | 'frost' | 'lightning'): void {
    if (spell === 'fire') {
      noise(0.18, 0.3, 'bandpass', 580, 1400, 1.3)
      tone('sawtooth', 220, 120, 0.16, 0.16)
    } else if (spell === 'frost') {
      tone('sine', 1560, 2120, 0.14, 0.15)
      tone('triangle', 1040, 780, 0.18, 0.12, 0.02)
    } else {
      noise(0.1, 0.28, 'highpass', 2400, 1100, 2.5)
      tone('square', 920, 310, 0.1, 0.12)
    }
  }

  function playPerfectParry(): void {
    // Signature crisp gothic steel + cathedral crystal ring!
    tone('triangle', 1318.5, 1318.5, 0.34, 0.28) // E6
    tone('sine', 1975.5, 1975.5, 0.42, 0.22, 0.012) // B6
    tone('sine', 2637, 2580, 0.3, 0.14, 0.025) // E7 shimmer
    tone('sine', 165, 58, 0.16, 0.34) // punchy sub impact
    noise(0.07, 0.26, 'highpass', 3200, 1800, 2.2)
  }

  function playPerfectDodge(): void {
    noise(0.14, 0.24, 'bandpass', 900, 2600, 2.0)
    tone('sine', 740, 1180, 0.16, 0.16)
    tone('triangle', 1480, 1760, 0.16, 0.1, 0.03)
  }

  function playDodgeWhoosh(): void {
    noise(0.11, 0.16, 'bandpass', 1400, 420, 1.5)
  }

  function playHit(heavy = false): void {
    tone('sine', heavy ? 175 : 210, heavy ? 46 : 75, heavy ? 0.18 : 0.1, heavy ? 0.32 : 0.22)
    noise(heavy ? 0.12 : 0.07, heavy ? 0.26 : 0.18, 'lowpass', 1800, 320)
  }

  function playFireBurst(): void {
    tone('sawtooth', 140, 42, 0.32, 0.28)
    noise(0.32, 0.38, 'lowpass', 1600, 180, 0.9)
    tone('triangle', 380, 120, 0.2, 0.18, 0.02)
  }

  function playFrostShatter(): void {
    noise(0.14, 0.24, 'highpass', 2800, 1400, 1.4)
    tone('sine', 2093, 1568, 0.18, 0.18)
    tone('sine', 2793, 2349, 0.22, 0.15, 0.025)
    tone('triangle', 1396, 880, 0.24, 0.16, 0.05)
  }

  function playLightning(wide = false): void {
    noise(wide ? 0.3 : 0.24, 0.34, 'bandpass', 2600, 280, 1.2)
    tone('sawtooth', wide ? 640 : 880, 72, wide ? 0.26 : 0.2, 0.22)
    tone('sine', 120, 44, 0.28, 0.28, 0.03)
  }

  function playEchoBoom(): void {
    tone('sine', 340, 78, 0.24, 0.24)
    tone('triangle', 680, 340, 0.2, 0.15, 0.02)
    noise(0.16, 0.22, 'bandpass', 900, 260, 1.5)
  }

  function playShadowSlash(): void {
    noise(0.15, 0.24, 'bandpass', 2100, 460, 2.2)
    tone('sawtooth', 420, 180, 0.14, 0.16)
  }

  function playReflectionHit(): void {
    tone('sine', 1174, 1760, 0.16, 0.2)
    tone('triangle', 1760, 1318, 0.2, 0.16, 0.03)
  }

  function playPlayerHurt(): void {
    tone('sawtooth', 160, 52, 0.22, 0.3)
    tone('square', 115, 62, 0.16, 0.14, 0.015)
    noise(0.14, 0.24, 'lowpass', 900, 180)
  }

  function playPotionHeal(): void {
    tone('sine', 523.25, 659.25, 0.16, 0.16)
    tone('sine', 659.25, 783.99, 0.2, 0.16, 0.07)
    tone('triangle', 1046.5, 1046.5, 0.28, 0.12, 0.13)
  }

  function playPostureBreak(): void {
    // Deep gothic cathedral stagger crash
    tone('sine', 146.8, 44, 0.52, 0.38)
    tone('triangle', 293.6, 130.8, 0.44, 0.24)
    tone('sine', 880, 440, 0.32, 0.16, 0.02)
    noise(0.24, 0.32, 'bandpass', 1400, 220, 1.1)
  }

  function playPhaseTwoTransition(): void {
    // Ominous dark gothic swell + fractured bell resonance
    tone('sawtooth', 73.4, 110, 0.9, 0.22)
    tone('triangle', 146.8, 138.6, 0.95, 0.22, 0.05)
    tone('sine', 587.3, 440, 0.75, 0.18, 0.12)
    noise(0.45, 0.24, 'bandpass', 420, 1400, 1.6, 0.05)
  }

  function playDeathBell(): void {
    // Solemn tolling cathedral bell (D minor gothic knell)
    tone('sine', 146.83, 145.5, 1.2, 0.3)
    tone('triangle', 293.66, 291, 0.95, 0.18)
    tone('sine', 349.23, 346, 0.8, 0.14, 0.015) // minor third overtone
    tone('sine', 587.33, 582, 0.55, 0.1, 0.02)
  }

  function playVictoryChord(): void {
    tone('triangle', 293.66, 293.66, 0.75, 0.2) // D4
    tone('sine', 440, 440, 0.85, 0.18, 0.08) // A4
    tone('triangle', 587.33, 587.33, 1.0, 0.2, 0.16) // D5
    tone('sine', 739.99, 739.99, 1.1, 0.16, 0.24) // F#5 (Picardy third gothic resolution)
  }

  // ---- Exploration, Room-Enemy & Ethereal Ferry Cues ----

  function playParryShock(): void {
    noise(0.14, 0.28, 'bandpass', 2400, 560, 2.0)
    tone('triangle', 1568, 784, 0.22, 0.2)
    tone('sine', 2349, 1760, 0.24, 0.14, 0.015)
  }

  function playEnemySignal(signal: 'blue' | 'red'): void {
    if (signal === 'blue') {
      tone('triangle', 1046.5, 1396.9, 0.11, 0.1)
      tone('sine', 2093, 1975.5, 0.12, 0.07, 0.015)
    } else {
      tone('sawtooth', 146.8, 110, 0.22, 0.13)
      tone('triangle', 293.6, 220, 0.18, 0.09, 0.02)
    }
  }

  function playEnemyDefeat(elite: boolean): void {
    if (elite) {
      playVictoryChord()
      return
    }
    tone('sine', 165, 58, 0.26, 0.22)
    noise(0.16, 0.18, 'lowpass', 920, 180)
  }

  function playPickup(): void {
    // Luminous sacred relic arpeggio
    tone('sine', 587.33, 587.33, 0.24, 0.15) // D5
    tone('triangle', 739.99, 739.99, 0.26, 0.14, 0.055) // F#5
    tone('sine', 880, 880, 0.3, 0.15, 0.11) // A5
    tone('sine', 1174.66, 1174.66, 0.42, 0.14, 0.17) // D6 shimmer
  }

  function playShortcutOpen(): void {
    // Heavy subterranean iron portcullis grind + lock clunk
    noise(0.38, 0.28, 'bandpass', 360, 180, 1.4)
    tone('sawtooth', 98, 62, 0.38, 0.18)
    tone('triangle', 420, 210, 0.14, 0.2, 0.14)
    tone('sine', 130, 52, 0.28, 0.26, 0.26)
    noise(0.12, 0.22, 'lowpass', 1100, 240, 1.2, 0.26)
  }

  function playAltarRest(tier: 'sanctuary' | 'altar'): void {
    if (tier === 'sanctuary') {
      tone('sine', 392, 392, 0.65, 0.14) // G4
      tone('triangle', 587.33, 587.33, 0.72, 0.13, 0.06) // D5
      tone('sine', 783.99, 783.99, 0.85, 0.11, 0.14) // G5
    } else {
      tone('sine', 220, 220, 0.55, 0.15) // A3
      tone('triangle', 329.63, 329.63, 0.65, 0.12, 0.07) // E4
      tone('sine', 440, 435, 0.6, 0.09, 0.14) // A4
    }
  }

  function playPurify(): void {
    // Ethereal soul cleansing resolution
    tone('sine', 440, 440, 0.7, 0.14)
    tone('sine', 659.25, 659.25, 0.75, 0.14, 0.06)
    tone('triangle', 880, 880, 0.85, 0.14, 0.12)
    tone('sine', 1318.5, 1318.5, 0.95, 0.12, 0.19)
    noise(0.32, 0.1, 'highpass', 2400, 4200, 1.4, 0.05)
  }

  function playMemoryEcho(ferry: boolean): void {
    // Delicate glass wind-chime overtones
    const notes = ferry ? [1046.5, 1318.5, 1567.98, 2093] : [659.25, 880, 1174.66]
    notes.forEach((freq, idx) => {
      tone('sine', freq, freq * 0.996, 0.65, ferry ? 0.08 : 0.09, idx * 0.075)
    })
  }

  function playRoomTransition(toFerry: boolean): void {
    if (toFerry) {
      playMemoryEcho(true)
      return
    }
    noise(0.18, 0.1, 'bandpass', 540, 260, 1.1)
    tone('sine', 165, 130, 0.18, 0.07)
  }

  function playFerryReturn(): void {
    tone('sine', 523.25, 523.25, 0.75, 0.13)
    tone('sine', 659.25, 659.25, 0.85, 0.12, 0.1)
    tone('triangle', 783.99, 783.99, 0.95, 0.12, 0.2)
    tone('sine', 1046.5, 1046.5, 1.1, 0.1, 0.3)
  }

  function stopFerryAmbienceNow(): void {
    if (!ferryAmbience) return
    const handle = ferryAmbience
    ferryAmbience = null
    window.clearInterval(handle.timer)
    if (ctx) {
      const now = ctx.currentTime
      try {
        handle.gain.gain.cancelScheduledValues(now)
        handle.gain.gain.setValueAtTime(Math.max(0.0001, handle.gain.gain.value), now)
        handle.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32)
        for (const osc of handle.oscillators) osc.stop(now + 0.36)
      } catch {
        // Ignore already-stopped oscillator nodes
      }
    }
  }

  function syncFerryAmbience(): void {
    if (!wantFerryAmbience || muted) {
      stopFerryAmbienceNow()
      return
    }
    if (ferryAmbience) return
    const audio = ensureContext()
    if (!audio || !master) return
    const now = audio.currentTime
    const padGain = audio.createGain()
    padGain.gain.setValueAtTime(0.0001, now)
    padGain.gain.linearRampToValueAtTime(0.075, now + 1.2)
    padGain.connect(master)

    // Ultra-gentle Dsus2 moonlit harmonic drone (D4, A4, E5) + slow breath LFO
    const freqs = [293.66, 440, 659.25]
    const weights = [0.42, 0.34, 0.18]
    const oscillators: OscillatorNode[] = []
    freqs.forEach((f, idx) => {
      const osc = audio.createOscillator()
      const sub = audio.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now)
      sub.gain.setValueAtTime(weights[idx], now)
      osc.connect(sub)
      sub.connect(padGain)
      osc.start(now)
      oscillators.push(osc)
    })

    const lfo = audio.createOscillator()
    const lfoGain = audio.createGain()
    lfo.type = 'sine'
    lfo.frequency.setValueAtTime(0.16, now)
    lfoGain.gain.setValueAtTime(0.018, now)
    lfo.connect(lfoGain)
    lfoGain.connect(padGain.gain)
    lfo.start(now)
    oscillators.push(lfo)

    // Periodic delicate moon-bell wind-chime shimmer
    const pentatonic = [1174.66, 1318.5, 1479.98, 1760, 1975.5]
    const timer = window.setInterval(() => {
      if (muted || !wantFerryAmbience) return
      const freq = pentatonic[chimeIndex++ % pentatonic.length]
      tone('sine', freq, freq * 0.998, 1.35, 0.036)
    }, 3400)

    ferryAmbience = { gain: padGain, oscillators, timer }
  }

  function snapshotWorld(world: WorldState): WorldAudioSnapshot {
    const enemyAttacks = new Map<string, string>()
    const enemyPhases = new Map<string, string>()
    const enemyAlive = new Map<string, boolean>()
    for (const enemy of world.enemies) {
      enemyAttacks.set(enemy.id, enemy.attack ? `${enemy.attack.move.signal}:${enemy.attack.phase}` : 'none')
      enemyPhases.set(enemy.id, enemy.action.phase)
      enemyAlive.set(enemy.id, enemy.hp > 0)
    }
    return {
      roomId: world.roomId,
      collectedCount: world.progression.collectedItems.length,
      shortcutsCount: world.openShortcuts.length,
      purificationCharges: world.progression.purificationCharges,
      ferryCount: world.progression.ferryCount,
      panelKind: world.panel ? `${world.panel.kind}:${world.panel.kind === 'rest' ? world.panel.tier : ''}` : 'none',
      enemyAttacks,
      enemyPhases,
      enemyAlive,
    }
  }

  function snapshot(state: CombatState, config: GameConfig): AudioSnapshot {
    const a = state.player.action
    return {
      playerActionKey: a ? `${a.kind}:${a.phase}` : 'none',
      chargeReady: chargeReady(a, config),
      potions: state.player.potions,
      enemyPhase: state.enemy.action.phase,
      enemyStage: state.enemy.stage,
      playerDead: state.player.hp === 0,
      enemyDead: state.enemy.hp === 0,
    }
  }

  return {
    unlock() {
      if (!muted) {
        ensureContext()
        syncFerryAmbience()
      }
    },

    isMuted() {
      return muted
    },

    setMuted(next: boolean) {
      muted = next
      writeMutedPreference(muted)
      if (!muted) ensureContext()
      syncFerryAmbience()
    },

    toggleMute() {
      muted = !muted
      writeMutedPreference(muted)
      if (!muted) {
        ensureContext()
        tone('sine', 660, 880, 0.08, 0.12)
      }
      syncFerryAmbience()
      return muted
    },

    stopAmbience() {
      wantFerryAmbience = false
      stopFerryAmbienceNow()
    },

    resetSnapshot(state: CombatState, config: GameConfig) {
      prev = snapshot(state, config)
    },

    resetWorldSnapshot(world: WorldState, config: GameConfig) {
      prev = snapshot(world.combat, config)
      prevWorld = snapshotWorld(world)
      wantFerryAmbience = world.roomId === 'R0'
      syncFerryAmbience()
    },

    syncWorld(world: WorldState, config: GameConfig, events: readonly CombatEvent[]) {
      const curr = snapshotWorld(world)
      wantFerryAmbience = world.roomId === 'R0'
      syncFerryAmbience()

      if (!prevWorld) {
        prevWorld = curr
        prev = snapshot(world.combat, config)
        return
      }

      if (!muted) {
        if (curr.roomId !== prevWorld.roomId) {
          if (curr.ferryCount > prevWorld.ferryCount) playFerryReturn()
          else playRoomTransition(curr.roomId === 'R0')
        }
        if (curr.collectedCount > prevWorld.collectedCount) playPickup()
        if (curr.shortcutsCount > prevWorld.shortcutsCount) playShortcutOpen()
        if (curr.purificationCharges < prevWorld.purificationCharges) playPurify()

        if (curr.panelKind !== prevWorld.panelKind && curr.panelKind !== 'none') {
          if (curr.panelKind === 'rest:sanctuary') playAltarRest('sanctuary')
          else if (curr.panelKind === 'rest:altar') playAltarRest('altar')
          else if (curr.panelKind.startsWith('memory:')) playMemoryEcho(world.roomId === 'R0')
          else if (curr.panelKind.startsWith('ferry:')) playMemoryEcho(true)
          else if (curr.panelKind.startsWith('journal:')) tone('triangle', 520, 380, 0.045, 0.08)
        }

        // Room-enemy cues (outside Boss arena and outside peaceful R0)
        if (world.roomId !== 'R0' && !world.bossVisible) {
          for (const enemy of world.enemies) {
            const prevAtk = prevWorld.enemyAttacks.get(enemy.id) ?? 'none'
            const currAtk = curr.enemyAttacks.get(enemy.id) ?? 'none'
            if (currAtk !== prevAtk && currAtk.endsWith(':windup')) {
              playEnemySignal(currAtk.startsWith('blue') ? 'blue' : 'red')
            }
            const prevPhase = prevWorld.enemyPhases.get(enemy.id)
            if (enemy.action.phase === 'vulnerable' && prevPhase !== 'vulnerable') {
              playPostureBreak()
            }
            const wasAlive = prevWorld.enemyAlive.get(enemy.id)
            if (wasAlive && enemy.hp === 0) {
              playEnemyDefeat(enemy.permanent)
            }
          }
        }
      }

      prevWorld = curr
      if (world.roomId !== 'R0') this.sync(world.combat, config, events)
      else prev = snapshot(world.combat, config)
    },

    sync(state: CombatState, config: GameConfig, events: readonly CombatEvent[]) {
      const curr = snapshot(state, config)
      if (!prev) {
        prev = curr
        return
      }

      if (!muted) {
        // 1. State transition cues (read-only diffing)
        if (curr.playerActionKey !== prev.playerActionKey) {
          const a = state.player.action
          if (a?.phase === 'active') {
            if (a.kind === 'attack') {
              if (a.weapon === 'sword') playSwordSwing(false)
              else playStaffCast(false)
            } else if (a.kind === 'charge') {
              if (a.weapon === 'sword') playSwordSwing(true)
              else playStaffCast(true)
            } else if (a.kind === 'magic') {
              playSpellRelease(a.spell)
            } else if (a.kind === 'dodge') {
              playDodgeWhoosh()
            }
          }
        }

        if (curr.chargeReady && !prev.chargeReady) {
          playChargeReady()
        }

        if (curr.potions < prev.potions) {
          playPotionHeal()
        }

        if (curr.enemyPhase === 'vulnerable' && prev.enemyPhase !== 'vulnerable') {
          playPostureBreak()
        }

        if (curr.enemyStage === 2 && prev.enemyStage === 1) {
          playPhaseTwoTransition()
        }

        if (curr.playerDead && !prev.playerDead) {
          playDeathBell()
        } else if (curr.enemyDead && !prev.enemyDead) {
          playVictoryChord()
        }

        // 2. Direct CombatEvent cues
        for (const event of events) {
          switch (event.kind) {
            case 'attack': playHit(false); break
            case 'charge': playHit(true); break
            case 'magic': playHit(false); break
            case 'parry': playPerfectParry(); break
            case 'parryShock': playParryShock(); break
            case 'dodge': playPerfectDodge(); break
            case 'received': playPlayerHurt(); break
            case 'fireBurst': playFireBurst(); break
            case 'frostShatter': playFrostShatter(); break
            case 'lightningStrike': playLightning(false); break
            case 'thunder': playLightning(true); break
            case 'echo': playEchoBoom(); break
            case 'shadow': playShadowSlash(); break
            case 'reflection': playReflectionHit(); break
          }
        }
      }

      prev = curr
    },

    playUiClick() {
      if (muted) return
      tone('triangle', 520, 380, 0.045, 0.08)
    },

    playOutcome(kind) {
      if (muted) return
      if (kind === 'collapse') playDeathBell()
      else playVictoryChord()
    },
  }
}
