// ============================================================================
// IMPORTS
// ============================================================================

import { execSync, spawn } from 'child_process'
import type { ChildProcess } from 'child_process'
import fs from 'fs'
import path from 'path'
import { app, powerMonitor } from 'electron'
import type { BrowserWindow } from 'electron'
import { devLog } from './dev-logger.js'
import { writeLog } from './logger.js'
import { detectPythonBinary, getScriptsDir } from './python-deps.js'
import { registerWatchToggle, updateTrayWatch } from './tray.js'
import { IPC_CHANNELS } from './types.js'
import type {
  ConstantWatchConfig,
  ConstantWatchConfigureResult,
  ConstantWatchStatusPayload,
  WatchIntensity,
  WatchPhase,
  WatchRhythm,
} from './types.js'

// ============================================================================
// CONSTANTS
// ============================================================================

/** How often the OS idle timer is sampled while the watch is enabled. */
const POLL_INTERVAL_MS = 2000

/** Burst length is randomized per burst inside this range (seconds). */
const BURST_MIN_SECONDS = 8
const BURST_MAX_SECONDS = 22

/**
 * Margin after a burst during which an idle-timer reset is attributed to our
 * own simulated input rather than real user activity.
 */
const OWN_INPUT_MARGIN_MS = 30000

/** Chance that a window is fully skipped when Human pauses is on. */
const HUMAN_PAUSE_PROBABILITY = 0.1

/** A skipped window's silence is capped: the next window's first burst must
 *  start within this fraction of the threshold. */
const HUMAN_PAUSE_SILENCE_CAP = 0.33

const SCRIPT_FILE = 'constant_watch.py'

const SETTINGS_FILE = 'ui-settings.json'

const VALID_INTENSITIES: readonly WatchIntensity[] = ['light', 'medium', 'high']
const VALID_RHYTHMS: readonly WatchRhythm[] = ['steady', 'active', 'aggressive']

/** Static per-level burst-count ranges: [min, default, max]. */
const RHYTHM_RANGES: Record<WatchRhythm, { min: number; def: number; max: number }> = {
  steady: { min: 1, def: 1, max: 3 },
  active: { min: 2, def: 2, max: 4 },
  aggressive: { min: 3, def: 3, max: 5 },
}

const DEFAULT_CONFIG: ConstantWatchConfig = {
  enabled: false,
  idleThresholdMinutes: 5,
  intensity: 'medium',
  rhythm: 'steady',
  burstsPerWindow: 1,
  humanPauses: false,
}

// ============================================================================
// STATE
// ============================================================================

let _config: ConstantWatchConfig = { ...DEFAULT_CONFIG }
let _phase: WatchPhase = 'watching'
let _idleSeconds = 0
let _lastBurstAt: string | null = null
let _error: string | null = null
let _notice: string | null = null

/** Wall-clock ms when real idleness last began (window anchor). */
let _idleAnchor: number | null = null
/** Wall-clock ms of the start of the window the current schedule belongs to. */
let _scheduleWindowStart = 0
/**
 * The next burst's fire time, decided ONCE — at window start for the first
 * burst, and at the moment a burst fires for the one after it. Never
 * recomputed between those decisions; null when the window has no burst
 * left (all fired, or the window was skipped by Human pauses).
 */
let _nextBurstAt: number | null = null
/** How many bursts of the current window have already fired. */
let _burstsFiredInWindow = 0
/** True when the current window is intentionally quiet (Human pauses). */
let _windowSkipped = false
/** Wall-clock ms when the last burst was fired (0 = none yet). */
let _lastBurstFiredAt = 0

let _pollTimer: ReturnType<typeof setInterval> | null = null
let _burstChild: ChildProcess | null = null
let _burstKilledByUs = false

let _getWindow: (() => BrowserWindow | null) | null = null

// ============================================================================
// UTILITY FUNCTIONS — Persisted settings (shares ui-settings.json with tray)
// ============================================================================

function settingsPath(): string {
  return path.join(app.getPath('userData'), SETTINGS_FILE)
}

function readSettingsFile(): Record<string, unknown> {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) as Record<string, unknown>
  } catch {
    return {}
  }
}

function loadPersistedConfig(): void {
  const raw = readSettingsFile()['constantWatch'] as Partial<ConstantWatchConfig> | undefined
  if (!raw) return
  _config = {
    enabled: raw.enabled === true,
    idleThresholdMinutes:
      typeof raw.idleThresholdMinutes === 'number' &&
      raw.idleThresholdMinutes >= 1 &&
      raw.idleThresholdMinutes <= 10
        ? Math.round(raw.idleThresholdMinutes)
        : DEFAULT_CONFIG.idleThresholdMinutes,
    intensity:
      typeof raw.intensity === 'string' && VALID_INTENSITIES.includes(raw.intensity as WatchIntensity)
        ? (raw.intensity as WatchIntensity)
        : DEFAULT_CONFIG.intensity,
    rhythm:
      typeof raw.rhythm === 'string' && VALID_RHYTHMS.includes(raw.rhythm as WatchRhythm)
        ? (raw.rhythm as WatchRhythm)
        : DEFAULT_CONFIG.rhythm,
    burstsPerWindow:
      typeof raw.burstsPerWindow === 'number' && raw.burstsPerWindow >= 1
        ? Math.round(raw.burstsPerWindow)
        : DEFAULT_CONFIG.burstsPerWindow,
    humanPauses: raw.humanPauses === true,
  }
}

function persistConfig(): void {
  try {
    const existing = readSettingsFile()
    fs.writeFileSync(
      settingsPath(),
      JSON.stringify({ ...existing, constantWatch: _config }, null, 2),
    )
  } catch {
    // best effort: the in-memory state still applies for this session
  }
}

// ============================================================================
// UTILITY FUNCTIONS — Rhythm gating + fit check
// ============================================================================

/** Rhythm levels available at a given idle threshold (minutes). */
function allowedRhythms(thresholdMinutes: number): WatchRhythm[] {
  const allowed: WatchRhythm[] = ['steady']
  if (thresholdMinutes >= 4) allowed.push('active')
  if (thresholdMinutes >= 7) allowed.push('aggressive')
  return allowed
}

/** Highest burst count that fits the window: one 60s slice per burst. */
function fitCap(thresholdMinutes: number): number {
  return Math.max(1, thresholdMinutes)
}

function rhythmLabel(rhythm: WatchRhythm): string {
  return rhythm.charAt(0).toUpperCase() + rhythm.slice(1)
}

/**
 * Clamp a candidate config into a valid one for the threshold.
 * Returns the sanitized fields plus a user-facing note when something was
 * stepped down.
 */
function sanitizeConfig(config: ConstantWatchConfig): { config: ConstantWatchConfig; notice: string | null } {
  const threshold = Math.round(config.idleThresholdMinutes)
  const allowed = allowedRhythms(threshold)

  let rhythm = config.rhythm
  let notice: string | null = null
  if (!allowed.includes(rhythm)) {
    rhythm = allowed[allowed.length - 1]
    notice = `Rhythm lowered to ${rhythmLabel(rhythm)}, not available below a ${
      rhythm === 'active' ? 7 : 4
    }-min threshold.`
  }

  const range = RHYTHM_RANGES[rhythm]
  const cap = Math.min(range.max, fitCap(threshold))
  const burstsPerWindow = Math.min(Math.max(Math.round(config.burstsPerWindow), range.min), cap)

  return {
    config: { ...config, idleThresholdMinutes: threshold, rhythm, burstsPerWindow },
    notice,
  }
}

// ============================================================================
// UTILITY FUNCTIONS — Status push
// ============================================================================

function buildStatusPayload(): ConstantWatchStatusPayload {
  const now = Date.now()
  const nextBurstInSeconds =
    _config.enabled && _phase === 'watching' && _nextBurstAt !== null
      ? Math.max(0, Math.round((_nextBurstAt - now) / 1000))
      : null
  const windowT = _config.idleThresholdMinutes * 60 * 1000
  const quietStretch =
    _config.enabled &&
    _windowSkipped &&
    _nextBurstAt === null &&
    now >= _scheduleWindowStart &&
    now < _scheduleWindowStart + windowT
  return {
    ..._config,
    phase: _phase,
    idleSeconds: _idleSeconds,
    lastBurstAt: _lastBurstAt,
    nextBurstInSeconds,
    quietStretch,
    notice: _notice,
    error: _error,
  }
}

function pushStatus(): void {
  _getWindow?.()?.webContents.send(IPC_CHANNELS.CONSTANT_WATCH_STATUS, buildStatusPayload())
}

function formatBurstTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

// ============================================================================
// UTILITY FUNCTIONS — Burst scheduling
// ============================================================================

/**
 * Decide ONE burst's fire time. Burst times are decided lazily: the first
 * burst when its window starts, each following burst only at the moment the
 * previous one fires. A decided time is never recomputed in between — the
 * countdown the user sees always counts down to a fixed target.
 *
 * The window is split into N equal slices and burst i fires at a random
 * moment inside its own slice, clamped so the longest possible burst still
 * ends before the window closes — the pattern is never evenly spaced and
 * never crosses the idle threshold.
 */
function decideBurst(windowStart: number, burstIndex: number, afterSkip: boolean): number {
  const T = _config.idleThresholdMinutes * 60 * 1000
  const N = _config.burstsPerWindow
  const burstMaxMs = BURST_MAX_SECONDS * 1000

  const sliceStart = windowStart + (burstIndex * T) / N
  const sliceEnd = windowStart + ((burstIndex + 1) * T) / N
  const lo = sliceStart + 1000
  let hi = Math.min(sliceEnd, windowStart + T) - burstMaxMs - 2000
  if (afterSkip && burstIndex === 0) {
    // Cap total silence after a skipped window at ~1.33x the threshold.
    hi = Math.min(hi, windowStart + HUMAN_PAUSE_SILENCE_CAP * T - burstMaxMs - 2000)
  }
  return hi <= lo ? lo : lo + Math.random() * (hi - lo)
}

/**
 * Start a new window and decide ONLY its first burst. When Human pauses
 * rolls a skip (~1 in 10) the window gets no bursts at all; the NEXT window
 * is then started with its first burst forced into the first third of the
 * window, so total silence stays under ~1.33x the threshold.
 */
function startWindow(windowStart: number, afterSkip: boolean): void {
  _scheduleWindowStart = windowStart
  _burstsFiredInWindow = 0

  if (_config.humanPauses && !afterSkip && Math.random() < HUMAN_PAUSE_PROBABILITY) {
    _windowSkipped = true
    _nextBurstAt = null
    devLog('INFO', 'constant-watch: window skipped (human pause)')
    return
  }
  _windowSkipped = false
  _nextBurstAt = decideBurst(windowStart, 0, afterSkip)
  devLog('INFO', `constant-watch: burst 1/${_config.burstsPerWindow} decided, fires in ${Math.round((_nextBurstAt - windowStart) / 1000)}s`)
}

function resetSchedule(): void {
  _idleAnchor = null
  _scheduleWindowStart = 0
  _nextBurstAt = null
  _burstsFiredInWindow = 0
  _windowSkipped = false
  _lastBurstFiredAt = 0
}

// ============================================================================
// UTILITY FUNCTIONS — Burst process
// ============================================================================

function killBurstChild(): void {
  if (!_burstChild) return
  _burstKilledByUs = true
  const pid = _burstChild.pid
  try {
    if (process.platform === 'win32' && pid) {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' })
    } else {
      _burstChild.kill('SIGTERM')
    }
  } catch {
    // Process may already be gone
  }
  _burstChild = null
}

/**
 * Fire one burst of simulated activity. Length is randomized per burst
 * (8-22s); the Python script exits on its own when done.
 */
function fireBurst(): void {
  const pythonBin = detectPythonBinary()
  if (!pythonBin) {
    _error = 'Python not found. Install the requirements from the header package icon.'
    writeLog(`CONSTANT WATCH — ERROR: ${_error}`)
    devLog('ERROR', `constant-watch: ${_error}`)
    _config.enabled = false
    persistConfig()
    updateTrayWatch(false)
    resetSchedule()
    stopPolling()
    pushStatus()
    return
  }

  const scriptsDir = getScriptsDir()
  const scriptPath = path.join(scriptsDir, SCRIPT_FILE)
  const burstSeconds =
    BURST_MIN_SECONDS + Math.round(Math.random() * (BURST_MAX_SECONDS - BURST_MIN_SECONDS))
  _error = null

  try {
    _burstChild = spawn(
      pythonBin,
      [scriptPath, '--intensity', _config.intensity, '--duration', String(burstSeconds)],
      {
        cwd: scriptsDir,
        windowsHide: true,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    _error = `Failed to start burst: ${msg}`
    writeLog(`CONSTANT WATCH — ERROR: ${_error}`)
    devLog('ERROR', `constant-watch: burst spawn failed: ${msg}`)
    _burstChild = null
    pushStatus()
    return
  }

  _phase = 'burst'
  _lastBurstFiredAt = Date.now()
  const idleMinutes = Math.max(1, Math.round(_idleSeconds / 60))
  const intensityLabel = _config.intensity.charAt(0).toUpperCase() + _config.intensity.slice(1)
  const entry = `CONSTANT WATCH — Burst fired (intensity: ${intensityLabel}, ${burstSeconds}s) after ~${idleMinutes} min idle`
  writeLog(entry)
  _getWindow?.()?.webContents.send(IPC_CHANNELS.LOG_NEW_ENTRY, { entry })
  devLog('INFO', `constant-watch: ${entry}`)
  pushStatus()

  _burstChild.stdout?.on('data', (data: Buffer) => {
    const line = data.toString().trim()
    if (line) devLog('SCRIPT', `[watch] ${line}`)
  })

  _burstChild.stderr?.on('data', (data: Buffer) => {
    const line = data.toString().trim()
    if (line) {
      devLog('STDERR', `[watch] ${line}`)
      const entry = `CONSTANT WATCH — SCRIPT: ${line}`
      writeLog(entry)
      _getWindow?.()?.webContents.send(IPC_CHANNELS.LOG_NEW_ENTRY, { entry })
    }
  })

  _burstChild.on('error', (err) => {
    devLog('ERROR', `constant-watch: burst process error: ${err.message}`)
    _burstChild = null
    _phase = 'watching'
    pushStatus()
  })

  _burstChild.on('exit', (code) => {
    const wasKilled = _burstKilledByUs
    _burstKilledByUs = false
    _burstChild = null
    if (_phase === 'burst') _phase = 'watching'
    if (!wasKilled && code !== 0 && code !== null) {
      devLog('WARN', `constant-watch: burst exited with code ${code}`)
    }
    _lastBurstAt = formatBurstTime(new Date())
    pushStatus()
  })
}

// ============================================================================
// UTILITY FUNCTIONS — Idle polling
// ============================================================================

function stopPolling(): void {
  if (_pollTimer !== null) {
    clearInterval(_pollTimer)
    _pollTimer = null
  }
}

function startPolling(): void {
  stopPolling()
  _pollTimer = setInterval(() => {
    const now = Date.now()
    _idleSeconds = powerMonitor.getSystemIdleTime()
    const lastInputAt = now - _idleSeconds * 1000

    // Real activity detection: an idle-timer reset is ours only when it lines
    // up with a burst we fired moments ago. Anything else re-anchors the
    // window — this is what makes the watch stop instantly on real input.
    const ownRecentInput = _lastBurstFiredAt > 0 && lastInputAt <= _lastBurstFiredAt + OWN_INPUT_MARGIN_MS
    if (!ownRecentInput && (_idleAnchor === null || lastInputAt > _idleAnchor)) {
      _idleAnchor = lastInputAt
      startWindow(_idleAnchor, false)
    }

    // Roll over into the next window once this one has fully elapsed.
    const T = _config.idleThresholdMinutes * 60 * 1000
    if (_scheduleWindowStart > 0 && now >= _scheduleWindowStart + T) {
      startWindow(_scheduleWindowStart + T, _windowSkipped)
    }

    if (_phase === 'watching' && _nextBurstAt !== null && now >= _nextBurstAt) {
      // A burst runs now — decide the NEXT burst's time exactly once, here,
      // and never again until that burst fires.
      _burstsFiredInWindow++
      _nextBurstAt =
        _burstsFiredInWindow < _config.burstsPerWindow
          ? decideBurst(_scheduleWindowStart, _burstsFiredInWindow, false)
          : null
      fireBurst()
    } else {
      pushStatus()
    }
  }, POLL_INTERVAL_MS)
}

// ============================================================================
// EXPORTS
// ============================================================================

/**
 * Initialise the constant-watch module. Loads persisted settings and starts
 * the idle poller when the watch was left enabled. Call once from
 * registerIpcHandlers() after the window exists.
 */
export function initConstantWatch(getWindow: () => BrowserWindow | null): void {
  _getWindow = getWindow
  loadPersistedConfig()
  const { config, notice } = sanitizeConfig(_config)
  _config = config
  _notice = notice
  updateTrayWatch(_config.enabled)

  // Tray left-click toggle: stop when running; when starting from the tray,
  // always use the standard defaults (5 min, Medium, Steady x1, pauses off)
  // rather than whatever the UI last had.
  registerWatchToggle(() => {
    if (_config.enabled) {
      configureConstantWatch({ ..._config, enabled: false })
    } else {
      configureConstantWatch({ ...DEFAULT_CONFIG, enabled: true })
    }
  })
  if (_config.enabled) {
    devLog('INFO', `constant-watch: restored enabled state (threshold ${_config.idleThresholdMinutes} min, ${_config.intensity}, ${_config.rhythm} x${_config.burstsPerWindow})`)
    startPolling()
  }
}

/** Current state snapshot for renderer hydration. */
export function getConstantWatchState(): ConstantWatchStatusPayload {
  return buildStatusPayload()
}

/**
 * Apply a new watch configuration from the renderer. Validates and clamps
 * inputs (rhythm gating, burst fit check), persists them, and starts/stops
 * the idle poller + any running burst.
 */
export function configureConstantWatch(config: ConstantWatchConfig): ConstantWatchConfigureResult {
  const enabled = config.enabled === true
  const threshold = Math.round(config.idleThresholdMinutes)
  const intensity = config.intensity

  if (!Number.isFinite(threshold) || threshold < 1 || threshold > 10) {
    return { success: false, error: 'Idle threshold must be between 1 and 10 minutes.' }
  }
  if (!VALID_INTENSITIES.includes(intensity)) {
    return { success: false, error: 'Intensity must be light, medium or high.' }
  }
  if (!VALID_RHYTHMS.includes(config.rhythm)) {
    return { success: false, error: 'Rhythm must be steady, active or aggressive.' }
  }

  if (enabled && !detectPythonBinary()) {
    _error = 'Python not found. Install the requirements from the header package icon.'
    pushStatus()
    return { success: false, error: _error }
  }

  const wasEnabled = _config.enabled
  const sanitized = sanitizeConfig({ ...config, enabled, idleThresholdMinutes: threshold })
  _config = sanitized.config
  _notice = sanitized.notice
  _error = null
  persistConfig()

  if (enabled && !wasEnabled) {
    _idleSeconds = 0
    resetSchedule()
    startPolling()
  } else if (!enabled && wasEnabled) {
    stopPolling()
    killBurstChild()
    resetSchedule()
    _phase = 'watching'
    _idleSeconds = 0
  } else if (enabled) {
    // Config changed while active — replan from the current idle state so the
    // new threshold/rhythm applies immediately.
    resetSchedule()
    startPolling()
  }

  updateTrayWatch(enabled)
  devLog(
    'INFO',
    `constant-watch: configured — enabled=${enabled}, threshold=${threshold} min, intensity=${intensity}, rhythm=${_config.rhythm} x${_config.burstsPerWindow}, humanPauses=${_config.humanPauses}`,
  )
  pushStatus()
  return { success: true, notice: _notice ?? undefined }
}

/** Kill any running burst child. Called from app before-quit. */
export function cleanupConstantWatch(): void {
  stopPolling()
  killBurstChild()
}
