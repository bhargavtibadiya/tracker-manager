// ============================================================================
// IMPORTS
// ============================================================================

// (no imports — pure type/const definitions shared across electron modules)

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export type AutomationMode = 'basic' | 'advanced'
export type AutomationStatus = 'running' | 'stopped' | 'error'
export type StopReason = 'manual' | 'timer' | 'escape'

export interface StartPayload {
  mode: AutomationMode
  durationSeconds: number
  shutdown: boolean
  /** Optional: close the Upwork tracker on stop. Defaults to false when omitted. */
  closeTracker?: boolean
}

export interface StopPayload {
  reason: StopReason
  elapsedSeconds: number
}

export interface StatusPayload {
  status: AutomationStatus
}

export interface ErrorPayload {
  message: string
}

export interface LogEntryPayload {
  entry: string
}

export interface ExportLogResult {
  success: boolean
  path?: string
  error?: string
}

export interface PrerequisitesCheckResult {
  ready: boolean
  pythonFound: boolean
  pythonBin?: string
  missingModules: string[]
  message?: string
}

export interface PrerequisitesInstallResult {
  success: boolean
  error?: string
}

export interface TrayStopPayload {
  reason?: StopReason
}

export interface TrayTimerPayload {
  remainingSeconds: number | null
  hasNoTimer: boolean
}

// ── Constant Watch ────────────────────────────────────────────────────────────

export type WatchIntensity = 'light' | 'medium' | 'high'
export type WatchPhase = 'watching' | 'burst'
export type WatchRhythm = 'steady' | 'active' | 'aggressive'

export interface ConstantWatchConfig {
  enabled: boolean
  idleThresholdMinutes: number
  intensity: WatchIntensity
  rhythm: WatchRhythm
  burstsPerWindow: number
  humanPauses: boolean
}

export interface ConstantWatchStatusPayload extends ConstantWatchConfig {
  phase: WatchPhase
  idleSeconds: number
  lastBurstAt: string | null
  nextBurstInSeconds: number | null
  quietStretch: boolean
  notice: string | null
  error: string | null
}

export interface ConstantWatchConfigureResult {
  success: boolean
  error?: string
  notice?: string
}

// ============================================================================
// CONSTANTS
// ============================================================================

export const IPC_CHANNELS = {
  // Renderer → Main
  AUTOMATION_START: 'automation:start',
  AUTOMATION_STOP: 'automation:stop',
  LOG_EXPORT: 'log:export',
  LOG_GET_ENTRIES: 'log:get-entries',    // Renderer asks Main for full log on mount
  PREREQUISITES_CHECK: 'prerequisites:check',
  PREREQUISITES_INSTALL: 'prerequisites:install',
  APP_MODE_CHANGED: 'app:mode-changed',
  POST_STOP_SHUTDOWN: 'post-stop:shutdown',       // Renderer asks Main to execute OS shutdown
  POST_STOP_SCREEN_LOCK: 'post-stop:screen-lock', // Renderer asks Main to lock the screen
  // Main → Renderer
  AUTOMATION_STATUS: 'automation:status',
  AUTOMATION_ERROR: 'automation:error',
  LOG_NEW_ENTRY: 'log:new-entry',
  DEV_LOG_GET_ENTRIES: 'dev-log:get-entries', // Renderer asks Main for buffered dev log
  DEV_LOG_NEW_ENTRY: 'dev-log:new-entry',     // Main pushes live dev log entries
  TRAY_REQUEST_START: 'tray:request-start',
  TRAY_REQUEST_STOP: 'tray:request-stop',
  TRAY_REQUEST_START_PRESET: 'tray:request-start-preset',          // Main → Renderer: start with N hours
  TRAY_SET_SCREEN_LOCK: 'tray:set-screen-lock',                    // Main → Renderer: toggle screen lock pref
  TRAY_SET_SHUTDOWN: 'tray:set-shutdown',                          // Main → Renderer: toggle shutdown pref
  TRAY_POST_STOP_OPTIONS_CHANGED: 'tray:post-stop-options-changed', // Renderer → Main: sync pref changes
  TRAY_TIMER_UPDATED: 'tray:timer-updated',                         // Renderer → Main: sync remaining timer for tooltip
  TRAY_ACTIVE_TAB: 'tray:active-tab-changed',                       // Renderer → Main: tray icon/left-click follows the visible tab
  CONSTANT_WATCH_CONFIGURE: 'constant-watch:configure',             // Renderer → Main: apply watch config (invoke)
  CONSTANT_WATCH_GET_STATE: 'constant-watch:get-state',             // Renderer → Main: current watch state (invoke)
  CONSTANT_WATCH_STATUS: 'constant-watch:status',                   // Main → Renderer: live watch state push
} as const
