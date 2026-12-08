import { MAX_CATCH_UP_TICKS, TICK_HZ } from '../config/combat'

export const STEP_SECONDS = 1 / TICK_HZ

export function createFixedStep(step: () => void) {
  let pendingTicks = 0

  return {
    advance(elapsedSeconds: number): void {
      if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return

      // Drop excess wall-clock time after a suspended or stalled tab.
      pendingTicks = Math.min(pendingTicks + elapsedSeconds * TICK_HZ, MAX_CATCH_UP_TICKS)
      while (pendingTicks + 1e-9 >= 1) {
        pendingTicks = Math.max(0, pendingTicks - 1)
        step()
      }
    },
    reset(): void {
      pendingTicks = 0
    },
  }
}
