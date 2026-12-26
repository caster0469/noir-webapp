import { join } from 'node:path'
import { BrowserWindow, app, components } from 'electron'
import { registerIpcHandlers } from './ipc'
import { initStore, readApps, readSettings } from './store'
import { launchApp, listRunningAppIds } from './windowManager'

let launcherWindow: BrowserWindow | null = null

function extractAppIdFromArgv(argv: string[]): string | null {
  for (const arg of argv) {
    if (!arg.startsWith('--app-id=')) continue
    const value = arg.slice('--app-id='.length).trim()
    if (value.length > 0) return value
  }
  return null
}

function ensureLauncherWindow(): BrowserWindow {
  if (launcherWindow && !launcherWindow.isDestroyed()) {
    if (launcherWindow.isMinimized()) {
      launcherWindow.restore()
    }
    launcherWindow.show()
    launcherWindow.focus()
    return launcherWindow
  }

  const current = readSettings()
  launcherWindow = createLauncherWindow(current.defaultWindowWidth, current.defaultWindowHeight)
  return launcherWindow
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    const requestedAppId = extractAppIdFromArgv(argv)
    if (requestedAppId && readApps().some((item) => item.id === requestedAppId)) {
      launchApp(requestedAppId)
      return
    }

    ensureLauncherWindow()
  })

  app.whenReady().then(() => {
    const { apps, settings } = initStore()

    registerIpcHandlers(() => launcherWindow)

    // Initialize Widevine CDM in the background so launcher startup is never blocked.
    void components
      .whenReady()
      .then(() => {
        console.info('[components] Widevine CDM ready:', components.status())
      })
      .catch((error: unknown) => {
        console.error('[components] Failed to initialize components:', error)
      })

    const initialAppId = extractAppIdFromArgv(process.argv)
    if (initialAppId && apps.some((item) => item.id === initialAppId)) {
      launchApp(initialAppId)
    } else {
      launcherWindow = createLauncherWindow(
        settings.defaultWindowWidth,
        settings.defaultWindowHeight
      )
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && listRunningAppIds().length === 0) {
        ensureLauncherWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}

function createLauncherWindow(width: number, height: number): BrowserWindow {
  const window = new BrowserWindow({
    width,
    height,
    frame: false,
    backgroundColor: '#0D0D0D',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  window.on('closed', () => {
    if (launcherWindow === window) {
      launcherWindow = null
    }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void window.loadURL(`${rendererUrl}/renderer/index.html`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/renderer/index.html'))
  }

  return window
}
