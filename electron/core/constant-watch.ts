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
import { updateTrayWatch } from './tray.js'
import { IPC_CHANNELS } from './types.js'
import type {
  ConstantWatchConfig,
  ConstantWatchConfigureResult,
  ConstantWatchStatusPayload,
  WatchIntensity,
  WatchPhase,
} from './types.js'

// ============================================================================
// CONSTANTS
// ============================================================================

/** How often the OS idle timer is sampled while the watch is enabled. */
const POLL_INTERVAL_MS = 2000

/** Length of one activity burst. The Python script exits on its own after this. */
const BURST_DURATION_SECONDS = 15

const SCRIPT_FILE = 'constant_watch.py'

const SETTINGS_FILE = 'ui-settings.json'

const VALID_INTENSITIES: readonly WatchIntensity[] = ['light', 'medium', 'high']

const DEFAULT_CONFIG: ConstantWatchConfig = {
  enabled: false,
  idleThresholdMinutes: 5,
  intensity: 'medium',
}

// ============================================================================
// STATE
// ============================================================================

let _config: ConstantWatchConfig = { ...DEFAULT_CONFIG }
let _phase: WatchPhase = 'watching'
let _idleSeconds = 0
let _lastBurstAt: string | null = null
let _error: string | null = null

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
// UTILITY FUNCTIONS — Status push
// ============================================================================

function buildStatusPayload(): ConstantWatchStatusPayload {
  return {
    ..._config,
    phase: _phase,
    idleSeconds: _idleSeconds,
    lastBurstAt: _lastBurstAt,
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
 * Fire one burst of simulated activity via the Python burst script.
 * Simulated input resets the OS idle timer, so the next burst only fires
 * after the user has been idle for the threshold again — bursts never run
 * continuously, and real input stops the cycle instantly.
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
    stopPolling()
    pushStatus()
    return
  }

  const scriptsDir = getScriptsDir()
  const scriptPath = path.join(scriptsDir, SCRIPT_FILE)
  _error = null

  try {
    _burstChild = spawn(
      pythonBin,
      [scriptPath, '--intensity', _config.intensity, '--duration', String(BURST_DURATION_SECONDS)],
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
  const idleMinutes = Math.max(1, Math.round(_idleSeconds / 60))
  const intensityLabel = _config.intensity.charAt(0).toUpperCase() + _config.intensity.slice(1)
  const entry = `CONSTANT WATCH — Burst fired (intensity: ${intensityLabel}) after ~${idleMinutes} min idle`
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
    _idleSeconds = powerMonitor.getSystemIdleTime()
    const thresholdSeconds = _config.idleThresholdMinutes * 60
    if (_phase === 'watching' && _idleSeconds >= thresholdSeconds) {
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
  updateTrayWatch(_config.enabled)
  if (_config.enabled) {
    devLog('INFO', `constant-watch: restored enabled state (threshold ${_config.idleThresholdMinutes} min, ${_config.intensity})`)
    startPolling()
  }
}

/** Current state snapshot for renderer hydration. */
export function getConstantWatchState(): ConstantWatchStatusPayload {
  return buildStatusPayload()
}

/**
 * Apply a new watch configuration from the renderer. Validates inputs,
 * persists them, and starts/stops the idle poller + any running burst.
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

  if (enabled && !detectPythonBinary()) {
    _error = 'Python not found. Install the requirements from the header package icon.'
    pushStatus()
    return { success: false, error: _error }
  }

  const wasEnabled = _config.enabled
  _config = { enabled, idleThresholdMinutes: threshold, intensity }
  _error = null
  persistConfig()

  if (enabled && !wasEnabled) {
    _idleSeconds = 0
    startPolling()
  } else if (!enabled && wasEnabled) {
    stopPolling()
    killBurstChild()
    _phase = 'watching'
    _idleSeconds = 0
  } else if (enabled) {
    // Threshold/intensity changed while active — restart the clock so the new
    // threshold applies from now instead of firing immediately on old idle time.
    startPolling()
  }

  updateTrayWatch(enabled)
  devLog(
    'INFO',
    `constant-watch: configured — enabled=${enabled}, threshold=${threshold} min, intensity=${intensity}`,
  )
  pushStatus()
  return { success: true }
}

/** Kill any running burst child. Called from app before-quit. */
export function cleanupConstantWatch(): void {
  stopPolling()
  killBurstChild()
}
