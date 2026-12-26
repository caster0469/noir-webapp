import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import { app, ipcMain, session } from 'electron'
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import type {
  AppIconMode,
  DeleteAppOptions,
  ExternalLinkMode,
  UpsertWebAppInput,
  WebAppRecord
} from '../shared/types'
import { removeShortcut, syncShortcut } from './shortcutManager'
import { readApps, readSettings, writeApps } from './store'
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
  setRunningChangedListener,
  syncRunningAppRecord,
  toggleMaximizeApp,
  togglePin
} from './windowManager'
import type { ManagedAppWindow } from './windowManager'

const MIN_WINDOW_WIDTH = 320
const MIN_WINDOW_HEIGHT = 240
const DEFAULT_APP_WIDTH = 1200
const DEFAULT_APP_HEIGHT = 800
const VALID_ICON_MODES = new Set<AppIconMode>(['favicon', 'initial'])
const VALID_EXTERNAL_LINK_MODES = new Set<ExternalLinkMode>([
  'default-browser',
  'external',
  'in-app',
  'ask'
])

function requireLauncherSender(
  event: IpcMainInvokeEvent,
  getLauncherWindow: () => BrowserWindow | null
): BrowserWindow {
  const launcher = getLauncherWindow()
  if (!launcher || launcher.isDestroyed() || event.sender.id !== launcher.webContents.id) {
    throw new Error('Unauthorized launcher IPC sender')
  }
  return launcher
}

function requireTopbarEntry(event: IpcMainInvokeEvent): ManagedAppWindow {
  const entry = getManagedAppByTopbarSender(event.sender)
  if (!entry) {
    throw new Error('Unauthorized topbar IPC sender')
  }
  return entry
}

function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    throw new Error('URLを入力してください')
  }
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`

  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    throw new Error('有効なURLを入力してください')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('http:// または https:// のURLのみ登録できます')
  }

  return parsed.toString()
}

function normalizeIconUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function normalizeAllowedHosts(raw: unknown, fallback: string[]): string[] {
  if (raw === undefined) return fallback
  if (!Array.isArray(raw)) return fallback
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

function upsertAppRecord(rawInput: unknown): { record: WebAppRecord; previous?: WebAppRecord } {
  if (!rawInput || typeof rawInput !== 'object') {
    throw new Error('不正なアプリデータです')
  }

  const input = rawInput as Partial<UpsertWebAppInput>
  if (typeof input.url !== 'string') {
    throw new Error('URLを入力してください')
  }
  if (typeof input.name !== 'string' || input.name.trim().length === 0) {
    throw new Error('アプリ名を入力してください')
  }

  const normalizedUrl = normalizeHttpUrl(input.url)
  const normalizedName = input.name.trim()
  const apps = readApps()
  const requestedId = typeof input.id === 'string' && input.id.trim().length > 0 ? input.id.trim() : null
  const existingIndex = requestedId ? apps.findIndex((item) => item.id === requestedId) : -1
  const existing = existingIndex >= 0 ? apps[existingIndex] : undefined

  const rawWidth = input.window?.width
  const rawHeight = input.window?.height
  const width =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth) && rawWidth > 0
      ? Math.max(MIN_WINDOW_WIDTH, Math.round(rawWidth))
      : existing?.window.width ?? DEFAULT_APP_WIDTH
  const height =
    typeof rawHeight === 'number' && Number.isFinite(rawHeight) && rawHeight > 0
      ? Math.max(MIN_WINDOW_HEIGHT, Math.round(rawHeight))
      : existing?.window.height ?? DEFAULT_APP_HEIGHT

  const windowConfig = {
    ...(existing?.window.x !== undefined ? { x: existing.window.x } : {}),
    ...(existing?.window.y !== undefined ? { y: existing.window.y } : {}),
    ...(existing?.window.alwaysOnTop !== undefined
      ? { alwaysOnTop: existing.window.alwaysOnTop }
      : {}),
    width,
    height,
    maximized:
      typeof input.window?.maximized === 'boolean'
        ? input.window.maximized
        : Boolean(existing?.window.maximized)
  }

  const iconMode: AppIconMode =
    typeof input.iconMode === 'string' && VALID_ICON_MODES.has(input.iconMode)
      ? input.iconMode
      : existing?.iconMode ?? 'favicon'

  const monochromeIcon =
    typeof input.monochromeIcon === 'boolean'
      ? input.monochromeIcon
      : existing?.monochromeIcon ?? true

  const icon = input.icon !== undefined ? normalizeIconUrl(input.icon) : existing?.icon ?? null

  const externalLinkMode: ExternalLinkMode =
    typeof input.externalLinkMode === 'string' &&
    VALID_EXTERNAL_LINK_MODES.has(input.externalLinkMode)
      ? input.externalLinkMode
      : existing?.externalLinkMode ?? 'default-browser'

  const record: WebAppRecord = {
    id: existing?.id ?? randomUUID(),
    name: normalizedName,
    url: normalizedUrl,
    allowedHosts: normalizeAllowedHosts(input.allowedHosts, existing?.allowedHosts ?? []),
    category: typeof input.category === 'string' ? input.category.trim() : existing?.category ?? '',
    icon,
    iconMode,
    monochromeIcon,
    window: windowConfig,
    isolateSession:
      typeof input.isolateSession === 'boolean'
        ? input.isolateSession
        : existing?.isolateSession ?? false,
    osShortcut:
      typeof input.osShortcut === 'boolean' ? input.osShortcut : existing?.osShortcut ?? false,
    externalLinkMode,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    lastOpenedAt: existing?.lastOpenedAt ?? null
  }

  if (existingIndex >= 0) {
    apps[existingIndex] = record
  } else {
    apps.push(record)
  }

  writeApps(apps)
  syncRunningAppRecord(record)
  return { record, previous: existing }
}

async function deleteAppRecord(id: string, options: DeleteAppOptions): Promise<WebAppRecord[]> {
  const apps = readApps()
  const target = apps.find((item) => item.id === id)
  if (!target) {
    return apps
  }

  // 1. Force-close running window and destroy its WebContentsViews first to release session locks.
  closeApp(target.id, { force: true })

  // 2. Remove OS launcher shortcut and cached favicon files.
  await removeShortcut(target)

  // 3. Clear isolated partition storage, cache, and directory on disk when requested.
  if (options.clearSessionData === true && target.isolateSession === true) {
    const partitionName = `persist:app-${target.id}`
    try {
      const targetSession = session.fromPartition(partitionName)
      await targetSession.clearStorageData()
      await targetSession.clearCache()
    } catch (error) {
      console.error(`[ipc] Failed to clear session data for ${target.id}:`, error)
    }

    if (basename(target.id) === target.id && target.id !== '.' && target.id !== '..') {
      const partitionsRoot = resolve(join(app.getPath('userData'), 'Partitions'))
      const partitionDir = resolve(join(partitionsRoot, `app-${target.id}`))
      if (partitionDir.startsWith(`${partitionsRoot}${sep}`)) {
        try {
          await rm(partitionDir, { recursive: true, force: true })
        } catch (error) {
          console.error(`[ipc] Failed to remove partition directory for ${target.id}:`, error)
        }
      }
    }
  }

  // 4. Re-read apps.json before writing so concurrent edits to other records are preserved.
  const latestApps = readApps()
  const nextApps = latestApps.filter((item) => item.id !== target.id)
  writeApps(nextApps)
  return nextApps
}

export function registerIpcHandlers(getLauncherWindow: () => BrowserWindow | null): void {
  setRunningChangedListener((runningIds) => {
    const launcher = getLauncherWindow()
    if (!launcher || launcher.isDestroyed() || launcher.webContents.isDestroyed()) return
    launcher.webContents.send('app:running-changed', runningIds)
  })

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
  ipcMain.handle('apps:list', (event) => {
    requireLauncherSender(event, getLauncherWindow)
    return readApps()
  })
  ipcMain.handle('apps:upsert', (event, input: unknown) => {
    requireLauncherSender(event, getLauncherWindow)
    const { record, previous } = upsertAppRecord(input)
    void syncShortcut(record, previous).catch((error: unknown) => {
      console.error(`[ipc] Failed to sync OS shortcut for ${record.id}:`, error)
    })
    return record
  })
  ipcMain.handle('apps:delete', async (event, id: unknown, rawOptions: unknown) => {
    requireLauncherSender(event, getLauncherWindow)
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('削除するアプリIDが不正です')
    }
    const clearSessionData = Boolean(
      rawOptions &&
        typeof rawOptions === 'object' &&
        (rawOptions as Partial<DeleteAppOptions>).clearSessionData === true
    )
    return deleteAppRecord(id.trim(), { clearSessionData })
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
  ipcMain.handle('launcher:win-minimize', (event) => {
    const launcher = requireLauncherSender(event, getLauncherWindow)
    launcher.minimize()
  })
  ipcMain.handle('launcher:win-toggle-maximize', (event) => {
    const launcher = requireLauncherSender(event, getLauncherWindow)
    if (launcher.isMaximized()) {
      launcher.unmaximize()
    } else {
      launcher.maximize()
    }
    return launcher.isMaximized()
  })
  ipcMain.handle('launcher:win-close', (event) => {
    const launcher = requireLauncherSender(event, getLauncherWindow)
    launcher.close()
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
    closeApp(entry.appId)
  })
}
