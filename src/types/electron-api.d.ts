// ============================================================================
// TYPE DEFINITIONS — window.electronAPI bridge (mirrors electron/preload.ts)
// ============================================================================

type Unsubscribe = () => void

interface AutomationStartPayload {
  mode: 'basic' | 'advanced'
  durationSeconds: number
  shutdown: boolean
}

interface AutomationStopPayload {
  reason: 'manual' | 'timer' | 'escape'
  elapsedSeconds: number
}

interface AutomationStatusPayload {
  status: 'running' | 'stopped' | 'error'
}

interface AutomationErrorPayload {
  message: string
}

interface LogEntryPayload {
  entry: string
}

interface ExportLogResult {
  success: boolean
  path?: string
  error?: string
}

interface PrerequisitesCheckResult {
  ready: boolean
  pythonFound: boolean
  pythonBin?: string
  missingModules: string[]
  message?: string
}

interface PrerequisitesInstallResult {
  success: boolean
  error?: string
}

type WatchIntensity = 'light' | 'medium' | 'high'

type WatchPhase = 'watching' | 'burst'

type WatchRhythm = 'steady' | 'active' | 'aggressive'

interface ConstantWatchConfig {
  enabled: boolean
  idleThresholdMinutes: number
  intensity: WatchIntensity
  rhythm: WatchRhythm
  burstsPerWindow: number
  humanPauses: boolean
}

interface ConstantWatchStatusPayload extends ConstantWatchConfig {
  phase: WatchPhase
  idleSeconds: number
  lastBurstAt: string | null
  nextBurstInSeconds: number | null
  quietStretch: boolean
  notice: string | null
  error: string | null
}

interface ConstantWatchConfigureResult {
  success: boolean
  error?: string
  notice?: string
}

interface ElectronAPI {
  sound: {
    urls: {
      startEnd: string
      secondBeep: string
    }
  }
  automation: {
    start: (payload: AutomationStartPayload) => void
    stop: (payload: AutomationStopPayload) => void
    onStatus: (cb: (payload: AutomationStatusPayload) => void) => Unsubscribe
    onError: (cb: (payload: AutomationErrorPayload) => void) => Unsubscribe
  }
  prerequisites: {
    check: () => Promise<PrerequisitesCheckResult>
    install: () => Promise<PrerequisitesInstallResult>
  }
  log: {
    onNewEntry: (cb: (payload: LogEntryPayload) => void) => Unsubscribe
    getEntries: () => Promise<string[]>
    export: () => Promise<ExportLogResult>
  }
  devLog: {
    getEntries: () => Promise<string[]>
    onNewEntry: (cb: (payload: { entry: string }) => void) => Unsubscribe
  }
  postStop: {
    lockScreen: () => void
    executeShutdown: () => void
  }
  constantWatch: {
    configure: (config: ConstantWatchConfig) => Promise<ConstantWatchConfigureResult>
    getState: () => Promise<ConstantWatchStatusPayload>
    onStatus: (cb: (payload: ConstantWatchStatusPayload) => void) => Unsubscribe
  }
  tray: {
    onRequestStart: (cb: () => void) => Unsubscribe
    onRequestStop: (cb: (payload?: { reason?: 'manual' | 'timer' | 'escape' }) => void) => Unsubscribe
    onRequestStartPreset: (cb: (payload: { hours: number }) => void) => Unsubscribe
    onSetScreenLock: (cb: (payload: { value: boolean }) => void) => Unsubscribe
    onSetShutdown: (cb: (payload: { value: boolean }) => void) => Unsubscribe
    notifyPostStopOptionsChanged: (screenLock: boolean, shutdown: boolean) => void
    notifyModeChanged: (mode: string) => void
    notifyTimerUpdated: (remainingSeconds: number | null, hasNoTimer: boolean) => void
    notifyActiveTab: (tab: 'main' | 'watch') => void
  }
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}

export {}
