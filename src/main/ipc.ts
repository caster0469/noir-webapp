import { app, ipcMain } from 'electron'
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import { readApps, readSettings } from './store'
import {
  closeApp,
  copyCurrentUrl,
  getManagedAppByTopbarSender,
  getTopbarMeta,
  launchApp,
  listRunningAppIds,
  minimizeApp,
  navBack,
  navForward,
  openCurrentInExternal,
  reloadApp,
  toggleMaximizeApp,
  togglePin
} from './windowManager'
import type { ManagedAppWindow } from './windowManager'

function requireLauncherSender(
  event: IpcMainInvokeEvent,
  getLauncherWindow: () => BrowserWindow | null
): void {
  const launcher = getLauncherWindow()
  if (!launcher || launcher.isDestroyed() || event.sender.id !== launcher.webContents.id) {
    throw new Error('Unauthorized launcher IPC sender')
  }
}

function requireTopbarEntry(event: IpcMainInvokeEvent): ManagedAppWindow {
  const entry = getManagedAppByTopbarSender(event.sender)
  if (!entry) {
    throw new Error('Unauthorized topbar IPC sender')
  }
  return entry
}

export function registerIpcHandlers(getLauncherWindow: () => BrowserWindow | null): void {
  // Launcher channels
  ipcMain.handle('app:get-version', (event) => {
    requireLauncherSender(event, getLauncherWindow)
    return app.getVersion()
  })
  ipcMain.handle('store:get-settings', (event) => {
    requireLauncherSender(event, getLauncherWindow)
    return readSettings()
  })
  ipcMain.handle('store:get-apps', (event) => {
    requireLauncherSender(event, getLauncherWindow)
    return readApps()
  })
  ipcMain.handle('app:list-running', (event) => {
    requireLauncherSender(event, getLauncherWindow)
    return listRunningAppIds()
  })
  ipcMain.handle('app:launch', (event, appId: unknown) => {
    requireLauncherSender(event, getLauncherWindow)
    if (typeof appId !== 'string' || appId.trim().length === 0) {
      return false
    }
    return launchApp(appId)
  })

  // Topbar-only channels (verified against managed topbarView.webContents)
  ipcMain.handle('app:get-meta', (event) => {
    const entry = requireTopbarEntry(event)
    return getTopbarMeta(entry)
  })
  ipcMain.handle('app:nav-back', (event) => {
    const entry = requireTopbarEntry(event)
    navBack(entry)
  })
  ipcMain.handle('app:nav-forward', (event) => {
    const entry = requireTopbarEntry(event)
    navForward(entry)
  })
  ipcMain.handle('app:reload', (event) => {
    const entry = requireTopbarEntry(event)
    reloadApp(entry)
  })
  ipcMain.handle('app:toggle-pin', (event) => {
    const entry = requireTopbarEntry(event)
    return togglePin(entry)
  })
  ipcMain.handle('app:copy-url', (event) => {
    const entry = requireTopbarEntry(event)
    return copyCurrentUrl(entry, true)
  })
  ipcMain.handle('app:open-external', async (event) => {
    const entry = requireTopbarEntry(event)
    await openCurrentInExternal(entry)
  })
  ipcMain.handle('app:win-minimize', (event) => {
    const entry = requireTopbarEntry(event)
    minimizeApp(entry)
  })
  ipcMain.handle('app:win-toggle-maximize', (event) => {
    const entry = requireTopbarEntry(event)
    return toggleMaximizeApp(entry)
  })
  ipcMain.handle('app:win-close', (event) => {
    const entry = requireTopbarEntry(event)
    closeApp(entry)
  })
}
