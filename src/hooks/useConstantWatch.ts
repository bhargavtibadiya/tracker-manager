// ============================================================================
// IMPORTS
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

type WatchIntensity = 'light' | 'medium' | 'high'
type WatchPhase = 'watching' | 'burst'

export interface ConstantWatchState {
  enabled: boolean
  idleThresholdMinutes: number
  intensity: WatchIntensity
  phase: WatchPhase
  idleSeconds: number
  lastBurstAt: string | null
  error: string | null
}

export interface ConstantWatchConfigInput {
  enabled: boolean
  idleThresholdMinutes: number
  intensity: WatchIntensity
}

interface ConfigureResult {
  success: boolean
  error?: string
}

// ============================================================================
// CONSTANTS
// ============================================================================

const DEFAULT_STATE: ConstantWatchState = {
  enabled: false,
  idleThresholdMinutes: 5,
  intensity: 'medium',
  phase: 'watching',
  idleSeconds: 0,
  lastBurstAt: null,
  error: null,
}

const hasElectronAPI = (): boolean =>
  typeof window !== 'undefined' && window.electronAPI?.constantWatch !== undefined

// ============================================================================
// CUSTOM HOOKS
// ============================================================================

/**
 * Bridges the Constant Watch screen to the Electron constant-watch IPC layer.
 *
 * On mount:  hydrates from the persisted state in Main (getState).
 * At runtime: mirrors live state pushed from Main (poll ticks + changes).
 * `configure` validates in Main, persists to ui-settings.json and starts /
 * stops the idle poller. Gracefully no-ops outside Electron (browser dev).
 */
const useConstantWatch = () => {
  const [state, setState] = useState<ConstantWatchState>(DEFAULT_STATE)
  /** True once the initial Main-side state has been loaded. */
  const hydratedRef = useRef(false)

  // ── Hydrate + subscribe ───────────────────────────────────────────────────
  useEffect(() => {
    if (!hasElectronAPI()) return

    window.electronAPI!.constantWatch
      .getState()
      .then((snapshot) => {
        hydratedRef.current = true
        setState(snapshot)
      })
      .catch(() => {
        hydratedRef.current = true
      })

    const unsubscribe = window.electronAPI!.constantWatch.onStatus((payload) => {
      hydratedRef.current = true
      setState(payload)
    })

    return unsubscribe
  }, [])

  // ── Actions ───────────────────────────────────────────────────────────────
  const configure = useCallback(async (config: ConstantWatchConfigInput): Promise<ConfigureResult> => {
    // Optimistic local update so the UI responds immediately
    setState((prev) => ({ ...prev, ...config }))
    if (!hasElectronAPI()) return { success: true }
    try {
      const result = await window.electronAPI!.constantWatch.configure(config)
      if (!result.success && result.error) {
        setState((prev) => ({ ...prev, error: result.error ?? null }))
      }
      return result
    } catch (err) {
      return { success: false, error: String(err) }
    }
  }, [])

  return { state, hydrated: hydratedRef.current, configure }
}

export default useConstantWatch
