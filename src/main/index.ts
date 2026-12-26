import { join } from 'node:path'
import { BrowserWindow, app, components, ipcMain } from 'electron'
import { initStore, readApps, readSettings } from './store'

let launcherWindow: BrowserWindow | null = null

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!launcherWindow) return
    if (launcherWindow.isMinimized()) {
      launcherWindow.restore()
    }
    launcherWindow.focus()
  })

  app.whenReady().then(() => {
    const { settings } = initStore()

    ipcMain.handle('app:get-version', () => app.getVersion())
    ipcMain.handle('store:get-settings', () => readSettings())
    ipcMain.handle('store:get-apps', () => readApps())

    // Initialize Widevine CDM in the background so launcher startup is never blocked.
    void components
      .whenReady()
      .then(() => {
        console.info('[components] Widevine CDM ready:', components.status())
      })
      .catch((error: unknown) => {
        console.error('[components] Failed to initialize components:', error)
      })

    launcherWindow = createLauncherWindow(settings.defaultWindowWidth, settings.defaultWindowHeight)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        const current = readSettings()
        launcherWindow = createLauncherWindow(
          current.defaultWindowWidth,
          current.defaultWindowHeight
        )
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
