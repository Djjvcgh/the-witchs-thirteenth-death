import type { GameConfig } from '../config/combat'
import type { CombatEvent, CombatState } from '../core/combat'
import { chargeReady } from '../core/player-action'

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
  playUiClick(): void
  playOutcome(kind: 'victory' | 'collapse'): void
}

export function createSoundEngine(): SoundEngine {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let noiseBuffer: AudioBuffer | null = null
  let muted = readMutedPreference()
  let prev: AudioSnapshot | null = null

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
      if (!muted) ensureContext()
    },

    isMuted() {
      return muted
    },

    setMuted(next: boolean) {
      muted = next
      writeMutedPreference(muted)
      if (!muted) ensureContext()
    },

    toggleMute() {
      muted = !muted
      writeMutedPreference(muted)
      if (!muted) {
        ensureContext()
        tone('sine', 660, 880, 0.08, 0.12)
      }
      return muted
    },

    resetSnapshot(state: CombatState, config: GameConfig) {
      prev = snapshot(state, config)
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
