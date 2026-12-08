// ============================================================================
// IMPORTS
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Bot, Download, Eye, Activity, Coffee, Minus, Moon, MoreHorizontal, Package, Play, Plus, Power, ShieldCheck, ScrollText, SlidersHorizontal, Square, Sun, Timer, X, Zap } from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Dropdown,
  Input,
  Label,
  Modal,
  RadioGroup,
  SectionLabel,
  Tooltip,
  WarningHint,
} from '@/components/ui'
import type { DropdownEntry } from '@/components/ui'
import { APP_MAX_WIDTH, APP_NAME, APP_VERSION } from '@/constants/app.constants'
import type { AutomationMode, AutomationStatus } from '@/types/automation.types'
import { cn } from '@/utils/cn'
import { formatDuration, parseTimerInput, timerToSeconds } from '@/utils/format'
import useAutomation from '@/hooks/useAutomation'
import useActivityLog from '@/hooks/useActivityLog'
import useConstantWatch from '@/hooks/useConstantWatch'
import usePrerequisites from '@/hooks/usePrerequisites'
import useTheme from '@/hooks/useTheme'
import useSound from '@/hooks/useSound'

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

interface ModeOption {
  value: AutomationMode
  label: string
  tooltip: React.ReactNode
}

interface PostStopSnapshot {
  screenLock: boolean
  shutdown: boolean
}

// ============================================================================
// CONSTANTS
// ============================================================================

const NO_TIMER_TOOLTIP = (
  <>
    No stop timer set. Automation will run indefinitely until manually stopped.
  </>
)

const MODE_OPTIONS: ModeOption[] = [
  {
    value: 'basic',
    label: 'Basic',
    tooltip: (
      <>
        Switching multiple files or tabs within the last opened app.
      </>
    ),
  },
  {
    value: 'advanced',
    label: 'Advanced',
    tooltip: (
      <>
        Switching multiple files or tabs across multiple applications.
      </>
    ),
  },
]

const SCREEN_LOCK_TOOLTIP = (
  <>
    Locks the screen when automation stops. Must be enabled before Shutdown can be selected.
  </>
)

const SHUTDOWN_TOOLTIP = (
  <>
    Shuts down the system after automation ends. Requires Screen Lock to be enabled first. Locks the screen first, then shows a 30-second shutdown countdown. You can cancel anytime.
  </>
)

const EXPORT_LOG_TOOLTIP = (
  <>
    Export activity log to a file.
    <br />
    Saves the raw log content as-is.
  </>
)

type WatchRhythmLevel = 'steady' | 'active' | 'aggressive'

const RHYTHM_DEFAULT_BURSTS: Record<WatchRhythmLevel, number> = {
  steady: 1,
  active: 2,
  aggressive: 3,
}

const RHYTHM_RANGE_LIMITS: Record<WatchRhythmLevel, { min: number; max: number }> = {
  steady: { min: 1, max: 3 },
  active: { min: 2, max: 4 },
  aggressive: { min: 3, max: 5 },
}

const WATCH_RHYTHM_OPTIONS: { value: WatchRhythmLevel; label: string; tooltip: React.ReactNode }[] = [
  {
    value: 'steady',
    label: 'Steady',
    tooltip: <>1–3 bursts per idle window. Always available.</>,
  },
  {
    value: 'active',
    label: 'Active',
    tooltip: <>2–4 bursts per idle window. Unlocks at a 4+ min threshold.</>,
  },
  {
    value: 'aggressive',
    label: 'Aggressive',
    tooltip: <>3–5 bursts per idle window. Unlocks at a 7+ min threshold.</>,
  },
]

const HUMAN_PAUSES_TOOLTIP = (
  <>
    Occasionally stays quiet for one cycle, like you stepped away. The pause
    is never longer than about a third past your threshold. May briefly show
    you as away.
  </>
)

const WATCH_THRESHOLD_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
  value: String(n),
  label: String(n),
}))

const WATCH_INTENSITY_OPTIONS: { value: 'light' | 'medium' | 'high'; label: string; tooltip: React.ReactNode }[] = [
  {
    value: 'light',
    label: 'Light',
    tooltip: (
      <>
        Invisible mouse jiggle only — the cursor moves 2–3 px and straight back.
        Nothing on screen changes.
      </>
    ),
  },
  {
    value: 'medium',
    label: 'Medium',
    tooltip: (
      <>
        Mouse jiggle plus a small 1–2 notch scroll now and then.
      </>
    ),
  },
  {
    value: 'high',
    label: 'High',
    tooltip: (
      <>
        Jiggle + small scroll + harmless key taps (arrow keys, F15/F16).
        Never real clicks, never lone modifier keys.
      </>
    ),
  },
]

const START_COUNTDOWN_SECONDS = 10

const DOT_DECORATION = (
  <div className="flex-shrink-0 grid grid-cols-4 gap-[3.5px] opacity-[0.18]" aria-hidden>
    {Array.from({ length: 12 }).map((_, i) => (
      <span key={i} className="w-[3px] h-[3px] rounded-full bg-editorial-muted block" />
    ))}
  </div>
)

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

const getWatchStatusBadge = (enabled: boolean, phase: 'watching' | 'burst') => {
  if (!enabled) return { label: 'Off', variant: 'neutral' as const }
  if (phase === 'burst') return { label: 'Bursting', variant: 'warning' as const }
  return { label: 'Watching', variant: 'running' as const }
}

const formatIdleClock = (totalSeconds: number): string => {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

const SectionIcon = ({ children }: { children: ReactNode }) => (
  <div className="w-7 h-7 rounded-editorial flex items-center justify-center bg-editorial-secondary text-editorial-primary flex-shrink-0">
    {children}
  </div>
)

// ============================================================================
// MAIN COMPONENT
// ============================================================================

const App = () => {
  // ============================================================================
  // STATE - Core Data
  // ============================================================================
  const [status, setStatus] = useState<AutomationStatus>('stopped')
  const [mode, setMode] = useState<AutomationMode>('basic')
  const [timerHours, setTimerHours] = useState('0')
  const [timerMinutes, setTimerMinutes] = useState('0')
  const [screenLock, setScreenLock] = useState(false)
  const [shutdownAfterStop, setShutdownAfterStop] = useState(false)

  /** Post-stop choices locked when a run starts — shown read-only while active. */
  const [lockedPostStopOptions, setLockedPostStopOptions] = useState<{
    screenLock: boolean
    shutdown: boolean
  } | null>(null)

  // ============================================================================
  // STATE - UI Control
  // ============================================================================

  /** Captures start payload at countdown-begin time so the effect can use it safely. */
  const startPayloadRef = useRef<{
    mode: AutomationMode
    durationSeconds: number
    screenLock: boolean
    shutdown: boolean
  } | null>(null)

  /**
   * Wall-clock timestamp (ms) when the automation transitioned to 'running'.
   * Used to compute elapsed/remaining from real time instead of counting
   * setInterval ticks, which Chromium throttles when the window is hidden.
   */
  const runStartTimeRef = useRef<number | null>(null)
  /** Total duration (seconds) captured when automation starts. */
  const runTotalSecondsRef = useRef<number>(0)

  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null)
  const [showIndefiniteModal, setShowIndefiniteModal] = useState(false)
  const [showShutdownModal, setShowShutdownModal] = useState(false)
  const [shutdownCountdown, setShutdownCountdown] = useState(30)
  const [showScreenLockModal, setShowScreenLockModal] = useState(false)
  const [screenLockCountdown, setScreenLockCountdown] = useState(10)
  /** When true, screen lock countdown is followed by the shutdown countdown. */
  const [pendingShutdownAfterLock, setPendingShutdownAfterLock] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'main' | 'watch'>('main')
  const [showLogOverlay, setShowLogOverlay] = useState(false)
  const [watchSetupError, setWatchSetupError] = useState<string | null>(null)
  const [showPrereqSuccessModal, setShowPrereqSuccessModal] = useState(false)
  const [showPrereqFailureModal, setShowPrereqFailureModal] = useState(false)
  const [prereqFailureMessage, setPrereqFailureMessage] = useState<string | null>(null)

  // ============================================================================
  // CUSTOM HOOKS - IPC Bridge
  // ============================================================================

  const handleIpcStatus = useCallback((ipcStatus: 'running' | 'stopped' | 'error') => {
    setStatus((prev) => {
      if (ipcStatus === 'running') return 'running'
      if (ipcStatus === 'error') return 'error'
      // 'stopped' from IPC: only update if we're not already stopped
      if (ipcStatus === 'stopped' && prev !== 'stopped') return 'stopped'
      return prev
    })
  }, [])

  const handleIpcError = useCallback((message: string) => {
    setErrorMessage(message)
  }, [])

  const { start: automationStart, stop: automationStop } = useAutomation({
    onStatus: handleIpcStatus,
    onError: handleIpcError,
  })

  const { entries: logEntries, exportLog } = useActivityLog()
  const { isDark, cycleTheme } = useTheme()
  const { state: watchState, configure: configureWatch } = useConstantWatch()

  const handlePrereqInstallSuccess = useCallback(() => {
    setShowPrereqSuccessModal(true)
  }, [])

  const handlePrereqInstallFailure = useCallback((message: string) => {
    setPrereqFailureMessage(message)
    setShowPrereqFailureModal(true)
  }, [])

  const {
    status: prereqStatus,
    isReady: prerequisitesReady,
    install: installPrerequisites,
  } = usePrerequisites({
    onInstallSuccess: handlePrereqInstallSuccess,
    onInstallFailure: handlePrereqInstallFailure,
  })

  const { playStartEnd, playSecondBeep } = useSound()

  const applyWatchConfig = useCallback(
    (patch: Partial<{
      enabled: boolean
      idleThresholdMinutes: number
      intensity: 'light' | 'medium' | 'high'
      rhythm: WatchRhythmLevel
      burstsPerWindow: number
      humanPauses: boolean
    }>) => {
      setWatchSetupError(null)
      void configureWatch({
        enabled: watchState.enabled,
        idleThresholdMinutes: watchState.idleThresholdMinutes,
        intensity: watchState.intensity,
        rhythm: watchState.rhythm,
        burstsPerWindow: watchState.burstsPerWindow,
        humanPauses: watchState.humanPauses,
        ...patch,
      }).then((result) => {
        if (!result.success) setWatchSetupError(result.error ?? 'Could not apply the constant watch settings.')
      })
    },
    [configureWatch, watchState],
  )

  const handleWatchEnableChange = useCallback(
    (enabled: boolean) => {
      if (enabled && !prerequisitesReady) {
        setWatchSetupError('Requirements not met. Click the package icon in the header to install.')
        return
      }
      applyWatchConfig({ enabled })
    },
    [applyWatchConfig, prerequisitesReady],
  )

  const watchStatusBadge = useMemo(
    () => getWatchStatusBadge(watchState.enabled, watchState.phase),
    [watchState.enabled, watchState.phase],
  )

  const watchError = watchState.error ?? watchSetupError

  const watchRhythmOptions = useMemo(
    () =>
      WATCH_RHYTHM_OPTIONS.map((option) => ({
        ...option,
        disabled:
          (option.value === 'active' && watchState.idleThresholdMinutes < 4) ||
          (option.value === 'aggressive' && watchState.idleThresholdMinutes < 7),
      })),
    [watchState.idleThresholdMinutes],
  )

  const burstStepBounds = useMemo(() => {
    const limits = RHYTHM_RANGE_LIMITS[watchState.rhythm]
    return { min: limits.min, max: Math.min(limits.max, Math.max(1, watchState.idleThresholdMinutes)) }
  }, [watchState.rhythm, watchState.idleThresholdMinutes])

  const handleRhythmChange = useCallback(
    (rhythm: WatchRhythmLevel) => {
      applyWatchConfig({ rhythm, burstsPerWindow: RHYTHM_DEFAULT_BURSTS[rhythm] })
    },
    [applyWatchConfig],
  )

  const handleBurstStep = useCallback(
    (delta: 1 | -1) => {
      const next = Math.min(
        Math.max(watchState.burstsPerWindow + delta, burstStepBounds.min),
        burstStepBounds.max,
      )
      if (next !== watchState.burstsPerWindow) applyWatchConfig({ burstsPerWindow: next })
    },
    [applyWatchConfig, watchState.burstsPerWindow, burstStepBounds],
  )

  const rhythmSummary = `${watchState.rhythm.charAt(0).toUpperCase() + watchState.rhythm.slice(1)} · ${watchState.burstsPerWindow} burst${watchState.burstsPerWindow === 1 ? '' : 's'}/window`

  const nextBurstDisplay = useMemo(() => {
    if (!watchState.enabled) return '—'
    if (watchState.quietStretch) return 'Quiet stretch (Human pauses)'
    if (watchState.nextBurstInSeconds === null) return '—'
    return `~${formatIdleClock(watchState.nextBurstInSeconds)}`
  }, [watchState.enabled, watchState.quietStretch, watchState.nextBurstInSeconds])

  // ============================================================================
  // COMPUTED VALUES
  // ============================================================================
  const parsedHours = useMemo(() => parseTimerInput(timerHours), [timerHours])
  const parsedMinutes = useMemo(() => parseTimerInput(timerMinutes), [timerMinutes])
  const totalTimerSeconds = useMemo(
    () => timerToSeconds(parsedHours, parsedMinutes),
    [parsedHours, parsedMinutes],
  )
  const hasNoTimer = totalTimerSeconds === 0
  const isRunning = status === 'running'
  const isCountdown = status === 'countdown'
  const isActive = isRunning || isCountdown
  const controlsDisabled = isActive
  const timerDisabled = hasNoTimer && !isActive

  const remainingDisplay = useMemo(() => {
    if (!isRunning) return null
    if (hasNoTimer) return 'No limit set'
    if (remainingSeconds === null) return '—'
    return formatDuration(remainingSeconds)
  }, [isRunning, hasNoTimer, remainingSeconds])

  const displayScreenLock = lockedPostStopOptions?.screenLock ?? screenLock
  const displayShutdownAfterStop = lockedPostStopOptions?.shutdown ?? shutdownAfterStop

  const footerStatus = useMemo(() => {
    if (status === 'running') return { label: 'Running', color: 'bg-editorial-success' }
    if (status === 'countdown') return { label: 'Starting', color: 'bg-editorial-warning' }
    if (status === 'error') return { label: 'Error', color: 'bg-editorial-error' }
    return { label: 'Ready', color: 'bg-editorial-success' }
  }, [status])

  const screenLockModalDescription = useMemo(() => {
    if (pendingShutdownAfterLock) {
      return `Screen will lock in ${screenLockCountdown} seconds, then a 30-second shutdown countdown will begin...`
    }
    return `Screen will lock in ${screenLockCountdown} seconds...`
  }, [pendingShutdownAfterLock, screenLockCountdown])

  // ============================================================================
  // FUNCTIONS - Event Handlers
  // ============================================================================
  const beginPostStopSequence = useCallback((options: PostStopSnapshot) => {
    if (options.shutdown) {
      // Lock first, then shutdown — screen lock countdown always runs before shutdown.
      setPendingShutdownAfterLock(true)
      setScreenLockCountdown(10)
      setShowScreenLockModal(true)
      return
    }

    if (options.screenLock) {
      setPendingShutdownAfterLock(false)
      setScreenLockCountdown(10)
      setShowScreenLockModal(true)
    }
  }, [])

  const resolvePostStopOptions = useCallback((): PostStopSnapshot => {
    return lockedPostStopOptions ?? { screenLock, shutdown: shutdownAfterStop }
  }, [lockedPostStopOptions, screenLock, shutdownAfterStop])
  const beginCountdown = useCallback((overrideDurationSeconds?: number) => {
    const durationSecs = overrideDurationSeconds ?? totalTimerSeconds

    const postStopSnapshot = {
      screenLock,
      shutdown: shutdownAfterStop,
    }

    // Capture the current config so the countdown effect can read it safely
    startPayloadRef.current = {
      mode,
      durationSeconds: durationSecs,
      screenLock: postStopSnapshot.screenLock,
      shutdown: postStopSnapshot.shutdown,
    }
    setLockedPostStopOptions(postStopSnapshot)
    setErrorMessage(null)
    setStatus('countdown')
    setCountdownSeconds(START_COUNTDOWN_SECONDS)
    setElapsedSeconds(0)
    setRemainingSeconds(durationSecs === 0 ? null : durationSecs)
  }, [mode, totalTimerSeconds, screenLock, shutdownAfterStop])

  const handleStartClick = useCallback(() => {
    if (isActive) return

    if (!prerequisitesReady) {
      setErrorMessage('Requirements not met. Click the package icon in the header to install.')
      return
    }

    if (hasNoTimer) {
      setShowIndefiniteModal(true)
      return
    }

    beginCountdown()
  }, [isActive, prerequisitesReady, hasNoTimer, beginCountdown])

  const handleStartPreset = useCallback((hours: number) => {
    if (isActive) return
    if (!prerequisitesReady) {
      setErrorMessage('Requirements not met. Click the package icon in the header to install.')
      return
    }
    // Update the timer display so the UI reflects what was started
    setTimerHours(String(hours))
    setTimerMinutes('0')
    // Pass the duration directly — bypasses UI state which may not have updated yet
    beginCountdown(hours * 3600)
  }, [isActive, prerequisitesReady, beginCountdown])

  const handleConfirmIndefinite = useCallback(() => {
    setShowIndefiniteModal(false)
    beginCountdown()
  }, [beginCountdown])

  const handleStopClick = useCallback((reason: 'manual' | 'timer' | 'escape' = 'manual') => {
    if (!isActive) return

    // Only send IPC stop if Python was actually started
    if (isRunning) {
      automationStop({ reason, elapsedSeconds })
    }

    playStartEnd()
    setStatus('stopped')
    setCountdownSeconds(null)
    setRemainingSeconds(null)

    const postStopOptions = resolvePostStopOptions()
    setLockedPostStopOptions(null)
    beginPostStopSequence(postStopOptions)
  }, [isActive, isRunning, elapsedSeconds, resolvePostStopOptions, beginPostStopSequence, automationStop, playStartEnd])

  const handleCancelShutdown = useCallback(() => {
    setShowShutdownModal(false)
    setShutdownCountdown(30)
  }, [])

  const handleCancelScreenLock = useCallback(() => {
    setShowScreenLockModal(false)
    setScreenLockCountdown(10)
    setPendingShutdownAfterLock(false)
  }, [])

  const handleExportLog = useCallback(async () => {
    await exportLog()
  }, [exportLog])

  const handleClosePrereqSuccessModal = useCallback(() => {
    setShowPrereqSuccessModal(false)
  }, [])

  const handleClosePrereqFailureModal = useCallback(() => {
    setShowPrereqFailureModal(false)
    setPrereqFailureMessage(null)
  }, [])

  const handlePrereqInstallClick = useCallback(() => {
    void installPrerequisites()
  }, [installPrerequisites])

  // ============================================================================
  // HEADER CONTROLS - Play/stop for the active tab's feature + options menu
  // ============================================================================
  const featureActive = activeTab === 'watch' ? watchState.enabled : isActive

  const handleFeatureToggle = useCallback(() => {
    if (activeTab === 'watch') {
      handleWatchEnableChange(!watchState.enabled)
      return
    }
    if (isActive) handleStopClick()
    else handleStartClick()
  }, [activeTab, watchState.enabled, isActive, handleWatchEnableChange, handleStopClick, handleStartClick])

  const featureToggleTooltip =
    activeTab === 'watch'
      ? watchState.enabled
        ? 'Constant Watch: Watching — click to stop'
        : 'Constant Watch: Stopped — click to start'
      : isActive
        ? 'Automation: Running — click to stop'
        : 'Automation: Stopped — click to start'

  const prereqMenuLabel = useMemo(() => {
    switch (prereqStatus) {
      case 'ready':
        return 'Requirements ready'
      case 'checking':
        return 'Checking requirements…'
      case 'installing':
        return 'Installing requirements…'
      case 'no_python':
        return 'Python required'
      default:
        return 'Install requirements'
    }
  }, [prereqStatus])

  const headerMenuItems: DropdownEntry[] = [
    {
      key: 'requirements',
      label: prereqMenuLabel,
      icon: <Package size={14} strokeWidth={2} />,
      disabled: prereqStatus !== 'missing' || isActive,
      onSelect: handlePrereqInstallClick,
    },
    { type: 'separator', key: 'sep-1' },
    {
      key: 'activity-log',
      label: 'Activity log',
      icon: <ScrollText size={14} strokeWidth={2} />,
      onSelect: () => setShowLogOverlay(true),
    },
    {
      key: 'appearance',
      label: 'Appearance',
      hint: isDark ? 'Dark' : 'Light',
      icon: isDark ? <Moon size={14} strokeWidth={2} /> : <Sun size={14} strokeWidth={2} />,
      onSelect: cycleTheme,
    },
  ]

  // ============================================================================
  // EFFECTS - Countdown Timer
  // ============================================================================
  useEffect(() => {
    if (!isCountdown || countdownSeconds === null || countdownSeconds <= 0) return
    playSecondBeep()
  }, [isCountdown, countdownSeconds, playSecondBeep])

  useEffect(() => {
    if (!isCountdown || countdownSeconds === null) return

    if (countdownSeconds <= 0) {
      // Spawn the Python script via Electron IPC
      if (startPayloadRef.current) {
        const { mode: payloadMode, durationSeconds, shutdown } = startPayloadRef.current
        automationStart({ mode: payloadMode, durationSeconds, shutdown })
      }
      setStatus('running') // Optimistic — confirmed via IPC onStatus callback
      setCountdownSeconds(null)
      playStartEnd()
      return
    }

    const timerId = window.setTimeout(() => {
      setCountdownSeconds((prev) => (prev !== null ? prev - 1 : null))
    }, 1000)

    return () => window.clearTimeout(timerId)
  }, [isCountdown, countdownSeconds, automationStart, playStartEnd])

  // ============================================================================
  // EFFECTS - Running Timers
  // ============================================================================
  useEffect(() => {
    if (!isRunning) {
      runStartTimeRef.current = null
      return
    }

    // Anchor elapsed to wall-clock time so the timer stays accurate even
    // when the window is hidden to tray and Chromium throttles setInterval.
    runStartTimeRef.current = Date.now()
    runTotalSecondsRef.current = totalTimerSeconds

    const update = () => {
      if (!runStartTimeRef.current) return
      const elapsed = Math.floor((Date.now() - runStartTimeRef.current) / 1000)
      setElapsedSeconds(elapsed)
      if (!hasNoTimer) {
        setRemainingSeconds(Math.max(0, runTotalSecondsRef.current - elapsed))
      }
    }

    // Poll at 500 ms — still resolves to whole-second values but catches
    // the exact expiry moment within half a second even if throttled to 1 Hz.
    const timerId = window.setInterval(update, 500)
    return () => window.clearInterval(timerId)
  }, [isRunning, hasNoTimer, totalTimerSeconds])

  useEffect(() => {
    if (isRunning && !hasNoTimer && remainingSeconds === 0) {
      automationStop({ reason: 'timer', elapsedSeconds })
      playStartEnd()
      setStatus('stopped')
      setCountdownSeconds(null)
      const postStopOptions = resolvePostStopOptions()
      setLockedPostStopOptions(null)
      beginPostStopSequence(postStopOptions)
    }
  }, [isRunning, hasNoTimer, remainingSeconds, resolvePostStopOptions, beginPostStopSequence, elapsedSeconds, automationStop, playStartEnd])

  // ============================================================================
  // EFFECTS - Shutdown Countdown
  // ============================================================================
  useEffect(() => {
    if (!showShutdownModal) return

    if (shutdownCountdown <= 0) {
      setShowShutdownModal(false)
      window.electronAPI?.postStop?.executeShutdown()
      return
    }

    const timerId = window.setTimeout(() => {
      setShutdownCountdown((prev) => prev - 1)
    }, 1000)

    return () => window.clearTimeout(timerId)
  }, [showShutdownModal, shutdownCountdown])

  // ============================================================================
  // EFFECTS - Screen Lock Countdown
  // ============================================================================
  useEffect(() => {
    if (!showScreenLockModal) return

    if (screenLockCountdown <= 0) {
      setShowScreenLockModal(false)
      window.electronAPI?.postStop?.lockScreen()

      if (pendingShutdownAfterLock) {
        setPendingShutdownAfterLock(false)
        setShutdownCountdown(30)
        setShowShutdownModal(true)
      }
      return
    }

    const timerId = window.setTimeout(() => {
      setScreenLockCountdown((prev) => prev - 1)
    }, 1000)

    return () => window.clearTimeout(timerId)
  }, [showScreenLockModal, screenLockCountdown, pendingShutdownAfterLock])

  // ============================================================================
  // EFFECTS - Tray IPC subscriptions
  // We use refs to avoid re-subscribing every time the callbacks change.
  // The refs always point to the latest handler without the effect re-running.
  // ============================================================================
  const handleStartClickRef = useRef(handleStartClick)
  const handleStopClickRef = useRef(handleStopClick)
  const handleStartPresetRef = useRef(handleStartPreset)

  useEffect(() => { handleStartClickRef.current = handleStartClick }, [handleStartClick])
  useEffect(() => { handleStopClickRef.current = handleStopClick }, [handleStopClick])
  useEffect(() => { handleStartPresetRef.current = handleStartPreset }, [handleStartPreset])

  useEffect(() => {
    if (!window.electronAPI?.tray) return

    const unsubStart = window.electronAPI.tray.onRequestStart(() => {
      handleStartClickRef.current()
    })
    const unsubStop = window.electronAPI.tray.onRequestStop((payload) => {
      handleStopClickRef.current(payload?.reason ?? 'manual')
    })
    const unsubPreset = window.electronAPI.tray.onRequestStartPreset(({ hours }) => {
      handleStartPresetRef.current(hours)
    })
    // Tray checkbox clicked: sync back into React state
    const unsubScreenLock = window.electronAPI.tray.onSetScreenLock(({ value }) => {
      setScreenLock(value)
      if (!value) setShutdownAfterStop(false)
    })
    const unsubShutdown = window.electronAPI.tray.onSetShutdown(({ value }) => {
      // Shutdown depends on Screen Lock — the tray only allows toggling it when
      // Screen Lock is already enabled, so we just mirror the value here.
      setShutdownAfterStop(value)
    })

    return () => {
      unsubStart()
      unsubStop()
      unsubPreset()
      unsubScreenLock()
      unsubShutdown()
    }
  }, []) // stable — subscribes once, uses refs for latest handlers

  // ============================================================================
  // EFFECTS - Mode sync to tray
  // ============================================================================
  useEffect(() => {
    window.electronAPI?.tray?.notifyModeChanged(mode)
  }, [mode])

  // ============================================================================
  // EFFECTS - Active tab sync to tray (icon + left-click follow the tab)
  // ============================================================================
  useEffect(() => {
    window.electronAPI?.tray?.notifyActiveTab?.(activeTab)
  }, [activeTab])

  // ============================================================================
  // EFFECTS - Post-stop options sync to tray
  // ============================================================================
  useEffect(() => {
    window.electronAPI?.tray?.notifyPostStopOptionsChanged(screenLock, shutdownAfterStop)
  }, [screenLock, shutdownAfterStop])

  // ============================================================================
  // EFFECTS - Remaining timer sync to tray tooltip
  // ============================================================================
  useEffect(() => {
    if (!isRunning) return
    window.electronAPI?.tray?.notifyTimerUpdated(remainingSeconds, hasNoTimer)
  }, [isRunning, remainingSeconds, hasNoTimer])

  // ============================================================================
  // RENDER - Main Component
  // ============================================================================
  return (
    <div className="h-full w-full flex justify-center bg-editorial-base overflow-hidden">
      <div
        className="w-full h-full flex flex-col relative overflow-hidden"
        style={{ maxWidth: APP_MAX_WIDTH }}
      >
        {/* Header */}
        <header className="relative z-20 flex-shrink-0 border-b border-editorial-border bg-editorial-base px-2.5 py-3 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            {/* <h1 className="font-display  text-2xl sm:text-4xl font-light text-editorial-text-primary leading-none truncate">
              {APP_NAME}
            </h1> */}

            {/* Tab Bar */}
            <div className="flex-shrink-0 flex items-center bg-editorial-base">
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-full"
                style={{ background: 'var(--color-bg-secondary)' }}
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('main')}
                  className={cn(
                    'flex items-center gap-1 px-2 py-1 rounded-full font-body text-[10px] font-bold tracking-wider transition-all duration-200 select-none',
                    activeTab === 'main'
                      ? 'bg-editorial-surface text-editorial-text-primary'
                      : 'text-editorial-muted hover:text-editorial-text-secondary',
                  )}
                  style={activeTab === 'main' ? { boxShadow: '0 1px 4px rgba(44,24,16,0.10)' } : undefined}
                >
                  <SlidersHorizontal size={11} strokeWidth={2.5} />
                  Automation
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('watch')}
                  className={cn(
                    'flex items-center gap-1 px-2 py-1 rounded-full font-body text-[10px] font-bold tracking-wider transition-all duration-200 select-none',
                    activeTab === 'watch'
                      ? 'bg-editorial-surface text-editorial-text-primary'
                      : 'text-editorial-muted hover:text-editorial-text-secondary',
                  )}
                  style={activeTab === 'watch' ? { boxShadow: '0 1px 4px rgba(44,24,16,0.10)' } : undefined}
                >
                  <Eye size={11} strokeWidth={2.5} />
                  Constant Watch
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {/* Play/stop — shows state and toggles the feature on the active tab */}
              <Tooltip content={featureToggleTooltip} maxWidth={220} placement="bottom">
                <button
                  type="button"
                  onClick={handleFeatureToggle}
                  aria-label={featureToggleTooltip}
                  className={cn(
                    'inline-flex items-center justify-center w-7 h-7 rounded-editorial border-[1.5px]',
                    'transition-colors duration-150',
                    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
                    featureActive
                      ? 'border-editorial-error text-editorial-error hover:bg-editorial-error-bg'
                      : 'border-editorial-primary text-editorial-primary hover:bg-editorial-secondary',
                  )}
                >
                  {featureActive ? (
                    <Square size={12} strokeWidth={2} fill="currentColor" />
                  ) : (
                    <Play size={13} strokeWidth={2} fill="currentColor" />
                  )}
                </button>
              </Tooltip>

              {/* Everything else — requirements, activity log, appearance */}
              <Dropdown
                trigger={<MoreHorizontal size={15} strokeWidth={2} />}
                ariaLabel="More options"
                items={headerMenuItems}
              />
            </div>
          </div>
        </header>



        {/* Main Content */}
        <main className="flex-1 p-3 sm:p-4 min-h-0 flex flex-col gap-3 sm:gap-4 overflow-y-auto">
          {activeTab === 'main' && (
            <>
              {/* Mode Selector */}
              <Card padding="sm">
                <div className="border-b border-editorial-border pb-1 mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <SectionIcon><Bot size={13} strokeWidth={1.75} /></SectionIcon>
                      <SectionLabel bordered={false} className="mb-0 pb-0">Automation Mode</SectionLabel>
                    </div>
                    {DOT_DECORATION}
                  </div>
                </div>
                <RadioGroup
                  name="automation-mode"
                  value={mode}
                  options={MODE_OPTIONS}
                  onChange={setMode}
                  disabled={controlsDisabled}
                  layout="inline"
                />
              </Card>

              {/* Timer Configuration */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Timer size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Stop Timer</SectionLabel>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasNoTimer && (
                      <Tooltip content={NO_TIMER_TOOLTIP} maxWidth={240} placement="auto">
                        <WarningHint aria-label="No timer set warning" />
                      </Tooltip>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="timer-hours">Hours</Label>
                    <Input
                      id="timer-hours"
                      type="number"
                      min={0}
                      max={99}
                      value={timerHours}
                      onChange={(event) => setTimerHours(event.target.value)}
                      disabled={controlsDisabled}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <Label htmlFor="timer-minutes">Minutes</Label>
                    <Input
                      id="timer-minutes"
                      type="number"
                      min={0}
                      max={59}
                      value={timerMinutes}
                      onChange={(event) => setTimerMinutes(event.target.value)}
                      disabled={controlsDisabled}
                      placeholder="0"
                    />
                  </div>
                </div>
              </Card>

              {/* Options */}
              <Card
                padding="sm"
                className={cn('transition-opacity duration-300', timerDisabled && 'opacity-50')}
              >
                <div className="flex items-center justify-between gap-2 mb-4 border-b border-editorial-border pb-2">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Power size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">After Timer Ends</SectionLabel>
                  </div>
                  {timerDisabled ? (
                    <span className="font-body text-[9px] font-bold uppercase tracking-widest text-editorial-muted select-none">
                      Set a timer first
                    </span>
                  ) : DOT_DECORATION}
                </div>
                <div className={cn('flex flex-wrap gap-x-5 gap-y-3 py-1', timerDisabled && 'pointer-events-none')}>
                  <Checkbox
                    label="Screen Lock"
                    tooltip={SCREEN_LOCK_TOOLTIP}
                    checked={displayScreenLock}
                    disabled={timerDisabled}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                      const checked = event.target.checked
                      setScreenLock(checked)
                      // Uncheck Shutdown when Screen Lock is disabled — shutdown requires it
                      if (!checked) setShutdownAfterStop(false)
                    }}
                    readOnly={isActive}
                  />
                  <Checkbox
                    label="Shutdown"
                    tooltip={SHUTDOWN_TOOLTIP}
                    checked={displayShutdownAfterStop}
                    disabled={timerDisabled || !displayScreenLock}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                      // Shutdown is only selectable once Screen Lock is enabled
                      setShutdownAfterStop(event.target.checked)
                    }}
                    readOnly={isActive}
                  />
                </div>
              </Card>

              {/* Controls */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-5">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Zap size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Controls</SectionLabel>
                  </div>
                  {DOT_DECORATION}
                </div>
                {errorMessage && (
                  <Alert variant="error" title="Error" className="!mb-2">
                    {errorMessage}
                  </Alert>
                )}
                <div className="grid grid-cols-2 gap-3 w-full">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    className="w-full"
                    onClick={handleStartClick}
                    disabled={isActive}
                  >
                    Start
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    fullWidth
                    className="w-full"
                    onClick={() => handleStopClick()}
                    disabled={!isActive}
                  >
                    Stop
                  </Button>
                </div>

                {isRunning && (
                  <div className="mt-4 pt-4 border-t border-editorial-border grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                        Running
                      </p>
                      <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                        {formatDuration(elapsedSeconds)}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                        Remaining
                      </p>
                      <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                        {remainingDisplay}
                      </p>
                    </div>
                  </div>
                )}
              </Card>
            </>
          )}

          {activeTab === 'watch' && (
            <>
              {/* Constant Watch — enable */}
              <Card padding="sm">
                <div className="border-b border-editorial-border pb-1 mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <SectionIcon><Eye size={13} strokeWidth={1.75} /></SectionIcon>
                      <SectionLabel bordered={false} className="mb-0 pb-0">Constant Watch</SectionLabel>
                    </div>
                    {DOT_DECORATION}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 w-full py-1">
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    className="w-full"
                    onClick={() => handleWatchEnableChange(true)}
                    disabled={watchState.enabled}
                  >
                    Start
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    fullWidth
                    className="w-full"
                    onClick={() => handleWatchEnableChange(false)}
                    disabled={!watchState.enabled}
                  >
                    Stop
                  </Button>
                </div>
                <p className="mt-3 font-body text-xs text-editorial-muted leading-relaxed">
                  Simulates a short burst of harmless input when your Mac sits idle past the
                  threshold, so apps never see you as away. Bursts pause as soon as you
                  touch the keyboard or mouse.
                </p>
              </Card>

              {/* Idle Threshold */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Timer size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Idle Threshold</SectionLabel>
                  </div>
                  <span className="font-body text-[9px] font-bold uppercase tracking-widest text-editorial-muted select-none">
                    Minutes idle before a burst
                  </span>
                </div>
                <RadioGroup
                  name="watch-threshold"
                  value={String(watchState.idleThresholdMinutes)}
                  options={WATCH_THRESHOLD_OPTIONS}
                  onChange={(value) => applyWatchConfig({ idleThresholdMinutes: Number(value) })}
                  layout="inline"
                />
              </Card>

              {/* Activity Intensity */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Zap size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Activity Intensity</SectionLabel>
                  </div>
                  {DOT_DECORATION}
                </div>
                <RadioGroup
                  name="watch-intensity"
                  value={watchState.intensity}
                  options={WATCH_INTENSITY_OPTIONS}
                  onChange={(value) => applyWatchConfig({ intensity: value })}
                  layout="inline"
                />
                <p className="mt-3 font-body text-xs text-editorial-muted leading-relaxed">
                  Each burst runs a random 8–22 seconds with small pauses between actions,
                  at random moments that never cross your threshold. Never real clicks,
                  never lone modifier keys.
                </p>
              </Card>

              {/* Rhythm */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-4">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><Activity size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Rhythm</SectionLabel>
                  </div>
                  <span className="font-body text-[9px] font-bold uppercase tracking-widest text-editorial-muted select-none">
                    Active 4+ min · Aggressive 7+ min
                  </span>
                </div>
                <RadioGroup
                  name="watch-rhythm"
                  value={watchState.rhythm}
                  options={watchRhythmOptions}
                  onChange={handleRhythmChange}
                  layout="inline"
                />
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="font-body text-xs text-editorial-muted leading-relaxed flex-1 min-w-0">
                    How often it acts while you're away. More bursts = shorter quiet
                    stretches, still fully random.
                  </p>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleBurstStep(-1)}
                      disabled={watchState.burstsPerWindow <= burstStepBounds.min}
                      aria-label="Fewer bursts per window"
                      className={cn(
                        'inline-flex items-center justify-center w-7 h-7 rounded-editorial border-[1.5px]',
                        'transition-colors duration-150',
                        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
                        'border-editorial-border text-editorial-muted hover:bg-editorial-secondary hover:text-editorial-text-primary',
                        'disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-editorial-muted',
                      )}
                    >
                      <Minus size={13} strokeWidth={2.5} />
                    </button>
                    <span className="font-body text-sm font-semibold text-editorial-text-primary tabular-nums whitespace-nowrap text-center select-none">
                      {watchState.burstsPerWindow} / window
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBurstStep(1)}
                      disabled={watchState.burstsPerWindow >= burstStepBounds.max}
                      aria-label="More bursts per window"
                      className={cn(
                        'inline-flex items-center justify-center w-7 h-7 rounded-editorial border-[1.5px]',
                        'transition-colors duration-150',
                        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
                        'border-editorial-border text-editorial-muted hover:bg-editorial-secondary hover:text-editorial-text-primary',
                        'disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-editorial-muted',
                      )}
                    >
                      <Plus size={13} strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
              </Card>

              {/* Human Pauses */}
              <Card padding="sm">
                <div className="border-b border-editorial-border pb-1 mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <SectionIcon><Coffee size={13} strokeWidth={1.75} /></SectionIcon>
                      <SectionLabel bordered={false} className="mb-0 pb-0">Human Pauses</SectionLabel>
                    </div>
                    {DOT_DECORATION}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-3 py-1">
                  <Checkbox
                    label="Allow quiet stretches"
                    tooltip={HUMAN_PAUSES_TOOLTIP}
                    checked={watchState.humanPauses}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      applyWatchConfig({ humanPauses: event.target.checked })
                    }
                  />
                </div>
                <p className="mt-3 font-body text-xs text-editorial-muted leading-relaxed">
                  About 1 in 10 windows stays completely quiet, like you stepped away. The pause is
                  never longer than roughly a third past your threshold. May briefly show you as away.
                </p>
              </Card>

              {/* Status */}
              <Card padding="sm">
                <div className="flex items-center justify-between gap-2 border-b border-editorial-border pb-2 mb-5">
                  <div className="flex items-center gap-2.5">
                    <SectionIcon><ShieldCheck size={13} strokeWidth={1.75} /></SectionIcon>
                    <SectionLabel bordered={false} className="mb-0 pb-0">Status</SectionLabel>
                  </div>
                  <Badge variant={watchStatusBadge.variant}>{watchStatusBadge.label}</Badge>
                </div>
                {watchError && (
                  <Alert variant="error" title="Error" className="!mb-2">
                    {watchError}
                  </Alert>
                )}
                {watchState.notice && !watchError && (
                  <Alert variant="warning" title="Adjusted" className="!mb-2">
                    {watchState.notice}
                  </Alert>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                      Idle for
                    </p>
                    <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                      {watchState.enabled ? `${formatIdleClock(watchState.idleSeconds)} of ${watchState.idleThresholdMinutes} min` : '—'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                      Last burst
                    </p>
                    <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                      {watchState.lastBurstAt ?? '—'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                      Rhythm
                    </p>
                    <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                      {rhythmSummary}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="font-body text-[10px] font-bold uppercase tracking-label text-editorial-muted mb-1">
                      Next burst
                    </p>
                    <p className="font-body text-sm sm:text-base text-editorial-text-primary truncate">
                      {nextBurstDisplay}
                    </p>
                  </div>
                </div>
              </Card>
            </>
          )}
        </main>

        {/* Footer */}
        <footer className="flex-shrink-0 flex items-center justify-between px-4 sm:px-5 py-2 border-t border-editorial-border bg-editorial-base">
          <div className="flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-editorial-muted" strokeWidth={2} />
            <span className="font-body text-[14px] text-editorial-muted">
              {APP_NAME}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-body text-[14px] text-editorial-disabled">{APP_VERSION}</span>
            <div className="flex items-center gap-1.5">
              <span className={cn('w-2 h-2 rounded-full flex-shrink-0', footerStatus.color)} />
              <span className="font-body text-[12px] text-editorial-muted">{footerStatus.label}</span>
            </div>
          </div>
        </footer>

        {/* Activity Log Overlay */}
        {showLogOverlay && (
          <div className="absolute inset-0 z-30 flex flex-col bg-editorial-base">
            <header className="relative z-20 flex-shrink-0 border-b border-editorial-border bg-editorial-base px-4 sm:px-5 py-3 sm:py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <SectionIcon><ScrollText size={13} strokeWidth={1.75} /></SectionIcon>
                  <SectionLabel bordered={false} className="mb-0 pb-0">Activity Log</SectionLabel>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Tooltip content={EXPORT_LOG_TOOLTIP} maxWidth={220} placement="bottom">
                    <button
                      type="button"
                      onClick={handleExportLog}
                      aria-label="Export activity log"
                      className={cn(
                        'inline-flex items-center justify-center w-8 h-8 rounded-editorial',
                        'text-editorial-muted hover:text-editorial-text-primary hover:bg-editorial-secondary',
                        'transition-colors duration-150',
                        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
                      )}
                    >
                      <Download size={16} strokeWidth={2} />
                    </button>
                  </Tooltip>
                  <Tooltip content="Close activity log" maxWidth={220} placement="bottom">
                    <button
                      type="button"
                      onClick={() => setShowLogOverlay(false)}
                      aria-label="Close activity log"
                      className={cn(
                        'inline-flex items-center justify-center w-7 h-7 rounded-editorial border-[1.5px]',
                        'transition-colors duration-150',
                        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
                        'border-editorial-border text-editorial-muted hover:bg-editorial-secondary hover:text-editorial-text-primary',
                      )}
                    >
                      <X size={15} strokeWidth={2} />
                    </button>
                  </Tooltip>
                </div>
              </div>
            </header>
            <main className="flex-1 p-3 sm:p-4 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto rounded-editorial bg-editorial-surface border border-editorial-border">
                {logEntries.length === 0 ? (
                  <p className="p-4 font-body text-sm text-editorial-muted text-center">
                    No activity recorded yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-editorial-border">
                    {logEntries.map((entry) => (
                      <li
                        key={entry}
                        className="px-3 py-2 font-body text-xs text-editorial-text-secondary hover:bg-editorial-secondary transition-colors duration-150"
                      >
                        {entry}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </main>
          </div>
        )}

        {/* Countdown Overlay */}
        {isCountdown && countdownSeconds !== null && (
          <div
            className="absolute bottom-10 right-5 flex flex-row items-end gap-2 pointer-events-none select-none"
            aria-live="polite"
          >
            <span className="font-body text-[10px] font-bold uppercase tracking-eyebrow text-editorial-muted opacity-70 mb-[5px]">
              Starting in
            </span>
            <span className="font-body text-[38px] font-bold leading-none text-editorial-primary opacity-80 tabular-nums inline-block w-[4.5rem] text-right">
              {countdownSeconds}s
            </span>
          </div>
        )}

        {/* Indefinite Timer Warning Modal */}
        <Modal
          isOpen={showIndefiniteModal}
          onClose={() => setShowIndefiniteModal(false)}
          eyebrow="Confirm Start"
          title="Run Without Timer?"
          description="No stop timer set. Automation will run indefinitely until manually stopped."
          confirmLabel="Start Anyway"
          cancelLabel="Go Back"
          onConfirm={handleConfirmIndefinite}
        />

        {/* Screen Lock Countdown Modal */}
        <Modal
          isOpen={showScreenLockModal}
          onClose={handleCancelScreenLock}
          eyebrow="Screen Lock"
          title="Locking Screen"
          description={screenLockModalDescription}
          confirmLabel="Cancel"
          cancelLabel="Dismiss"
          onConfirm={handleCancelScreenLock}
          showActions
        />

        {/* Shutdown Countdown Modal */}
        <Modal
          isOpen={showShutdownModal}
          onClose={handleCancelShutdown}
          eyebrow="System Shutdown"
          title="Shutting Down"
          description={`System shutting down in ${shutdownCountdown} seconds...`}
          confirmLabel="Cancel Shutdown"
          cancelLabel="Dismiss"
          onConfirm={handleCancelShutdown}
          showActions
        />

        {/* Prerequisites Success Modal */}
        <Modal
          isOpen={showPrereqSuccessModal}
          onClose={handleClosePrereqSuccessModal}
          eyebrow="Setup"
          title="Requirements Installed"
          description="Python packages are ready. You can start automation now."
          confirmLabel="Done"
          cancelLabel="Close"
          onConfirm={handleClosePrereqSuccessModal}
        />

        {/* Prerequisites Failure Modal */}
        <Modal
          isOpen={showPrereqFailureModal}
          onClose={handleClosePrereqFailureModal}
          eyebrow="Setup"
          title="Installation Failed"
          description={prereqFailureMessage ?? 'Could not install Python requirements.'}
          confirmLabel="Close"
          cancelLabel="Dismiss"
          onConfirm={handleClosePrereqFailureModal}
        />
      </div>
    </div>
  )
}

export default App
