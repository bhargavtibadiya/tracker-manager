// ============================================================================
// IMPORTS
// ============================================================================

import { app, BrowserWindow, Menu, nativeImage, Notification } from 'electron'
import type { NativeImage } from 'electron'
import path from 'path'
import { fileURLToPath } from 'url'
import { getAppIcon, getAppIconPath, getWindowsWindowIcon } from './core/app-icon.js'
import { registerIpcHandlers } from './core/ipc.js'
import { cleanupOnExit } from './core/automation.js'
import { cleanupConstantWatch } from './core/constant-watch.js'
import { createTray, destroyTray } from './core/tray.js'
import { configureAutoLaunch, shouldStartHidden } from './core/startup.js'
import { APP_NAME } from '../src/constants/app.constants.js'

// ============================================================================
// CONSTANTS
// ============================================================================

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const APP_WIDTH = 425
const APP_MIN_WIDTH = 425
const APP_MAX_WIDTH = 425
const APP_HEIGHT = 840
const APP_MIN_HEIGHT = 840
const APP_MAX_HEIGHT = 840
const WINDOWS_APP_USER_MODEL_ID = 'com.AutoX.app'

const BACKGROUND_NOTIFICATION_TITLE = APP_NAME
const BACKGROUND_NOTIFICATION_BODY_WIN =
  'Application is running in the background. To exit completely, right-click the tray icon and select Exit.'
const BACKGROUND_NOTIFICATION_BODY_MAC =
  'Application is running in the background. To exit completely, click the menu bar icon and select Exit.'

// Must be set before app.whenReady() so Windows groups the taskbar entry
// under our AppUserModelID and uses the window icon we provide.
if (process.platform === 'win32') {
  app.setAppUserModelId(WINDOWS_APP_USER_MODEL_ID)
}

// ============================================================================
// STATE
// ============================================================================

let mainWindow: BrowserWindow | null = null

/**
 * Set to true before app.quit() so the window `close` handler allows the
 * quit to proceed instead of hiding to tray.
 */
let isQuitting = false

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

function applyAppIcon(): void {
  const icon = getAppIcon()
  if (icon.isEmpty()) return

  if (process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(icon)
  }
}

/** Apply window icon without crashing if the asset is missing or unsupported. */
function setWindowIconSafe(win: BrowserWindow, icon: NativeImage | string): void {
  try {
    if (typeof icon === 'string') {
      const image = nativeImage.createFromPath(icon)
      if (image.isEmpty()) return
      win.setIcon(image)
      return
    }
    if (!icon.isEmpty()) {
      win.setIcon(icon)
    }
  } catch {
    // macOS cannot load .ico paths — ignore and keep the default window icon
  }
}

/** Toast when the window is hidden to tray instead of quitting. */
function showBackgroundRunningNotification(): void {
  if (!Notification.isSupported()) return

  const iconPath =
    process.platform === 'win32'
      ? getWindowsWindowIcon() ?? getAppIconPath() ?? undefined
      : getAppIconPath() ?? undefined

  const body =
    process.platform === 'darwin'
      ? BACKGROUND_NOTIFICATION_BODY_MAC
      : BACKGROUND_NOTIFICATION_BODY_WIN

  const notification = new Notification({
    title: BACKGROUND_NOTIFICATION_TITLE,
    body,
    icon: iconPath,
    silent: true,
  })
  notification.show()
}

function removeApplicationMenu(): void {
  Menu.setApplicationMenu(null)
}

function createWindow(): void {
  const appIcon = getAppIcon()
  const appIconPath = getAppIconPath()
  const windowsIconPath = getWindowsWindowIcon()

  // Windows: absolute .ico path string. macOS/Linux: PNG path or NativeImage only.
  const windowIcon =
    process.platform === 'win32'
      ? windowsIconPath
      : appIconPath ?? (appIcon.isEmpty() ? undefined : appIcon)

  mainWindow = new BrowserWindow({
    width: APP_WIDTH,
    height: APP_HEIGHT,
    minWidth: APP_MIN_WIDTH,
    maxWidth: APP_MAX_WIDTH,
    minHeight: APP_MIN_HEIGHT,
    maxHeight: APP_MAX_HEIGHT,
    maximizable: false,
    autoHideMenuBar: true,
    title: APP_NAME,
    icon: windowIcon,
    // Start hidden when launched at login (--hidden flag)
    show: !shouldStartHidden(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // sandbox: false is required to allow ESM preload scripts.
      // contextIsolation remains true so contextBridge is enforced.
      sandbox: false,
      // Prevent Chromium from throttling timers when the window is hidden
      // to the system tray. Without this, setInterval fires at ~3-5x slower
      // than the requested 1 s interval, causing the elapsed/remaining timers
      // in the renderer to fall far behind real wall-clock time.
      backgroundThrottling: false,
    },
  })

  mainWindow.setMenu(null)
  mainWindow.setMenuBarVisibility(false)

  if (process.platform === 'win32' && windowsIconPath) {
    setWindowIconSafe(mainWindow, windowsIconPath)
  } else if (!appIcon.isEmpty()) {
    setWindowIconSafe(mainWindow, appIcon)
  } else if (appIconPath) {
    setWindowIconSafe(mainWindow, appIconPath)
  }

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return

    // Re-apply on show — Windows sometimes drops the icon when started hidden.
    if (process.platform === 'win32' && windowsIconPath) {
      setWindowIconSafe(mainWindow, windowsIconPath)
    } else if (!appIcon.isEmpty()) {
      setWindowIconSafe(mainWindow, appIcon)
    } else if (appIconPath) {
      setWindowIconSafe(mainWindow, appIconPath)
    }
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // Minimize to tray on close — only fully quit via tray "Exit"
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
      showBackgroundRunningNotification()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// ============================================================================
// APP LIFECYCLE
// ============================================================================

// macOS dock hover label defaults to "Electron" in dev unless set explicitly.
app.setName(APP_NAME)

if (process.platform === 'darwin') {
  app.setAboutPanelOptions({ applicationName: APP_NAME })
}

// ── Single-instance lock ──────────────────────────────────────────────────────
// Only one AutoX instance may run at a time. If a second instance is
// launched, that new process exits immediately (app.quit()) and the OS routes a
// `second-instance` event to the already-running process, which then reveals and
// focuses the existing window (even if it was hidden to the tray or minimized).
const gotSingleInstanceLock = app.requestSingleInstanceLock()

/** Reveal + focus the existing window, restoring it from tray/minimized state. */
function focusExistingWindow(): void {
  if (!mainWindow) {
    // Window was closed to tray and destroyed — recreate it.
    createWindow()
    return
  }

  if (mainWindow.isMinimized()) mainWindow.restore()
  if (!mainWindow.isVisible()) mainWindow.show()

  // Briefly force the window above others so it reliably comes to the
  // foreground on Windows, where focus()/show() alone can be ignored.
  mainWindow.setAlwaysOnTop(true)
  mainWindow.show()
  mainWindow.focus()
  mainWindow.moveTop()
  mainWindow.setAlwaysOnTop(false)
}

if (!gotSingleInstanceLock) {
  // Another instance already owns the lock — quit without creating a window.
  app.quit()
} else {
  app.on('second-instance', () => {
    focusExistingWindow()
  })
}

app.whenReady().then(() => {
  removeApplicationMenu()
  applyAppIcon()

  // Register all IPC handlers before creating the window
  registerIpcHandlers(getMainWindow)

  // Create the main window
  createWindow()

  // Create the system tray icon and context menu
  createTray(getMainWindow)

  // Register the app in the OS startup registry (production only)
  configureAutoLaunch()

  app.on('activate', () => {
    // macOS: re-create window if dock icon is clicked and no windows are open
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
    // Window is hidden (not destroyed) on close: bring it back from the dock.
    // This keeps the app reachable while the menu-bar icon is hidden.
    mainWindow?.show()
  })
})

app.on('before-quit', () => {
  isQuitting = true
  // Kill any running Python child process before exiting
  cleanupOnExit()
  cleanupConstantWatch()
  destroyTray()
})

app.on('window-all-closed', () => {
  // Tray app: keep running in the background on all platforms until the user
  // chooses Exit from the tray menu. The window is hidden, not destroyed, on X.
})
