import { join } from 'node:path'
import { BaseWindow, WebContentsView, clipboard, shell } from 'electron'
import type { Event, Input, Session, WebContents } from 'electron'
import type {
  AppSettings,
  ExternalLinkMode,
  TopbarMeta,
  TopbarState,
  WebAppRecord,
  WebAppWindowConfig
} from '../shared/types'
import { getThemeBackgroundColor, readApps, readSettings, writeApps } from './store'

const DEFAULT_MIN_WIDTH = 320
const DEFAULT_MIN_HEIGHT = 240
const SAVE_DEBOUNCE_MS = 300
const AUTH_HOSTS = [
  'accounts.google.com',
  'accounts.youtube.com',
  'gds.google.com',
  'consent.google.com',
  'myaccount.google.com',
  'ogs.google.com'
] as const
const GOOGLE_ACCOUNTS_URL_FILTER = {
  urls: ['https://accounts.google.com/*']
}
const patchedAuthSessions = new WeakSet<Session>()

export interface ManagedAppWindow {
  readonly appId: string
  readonly topbarWebContentsId: number
  app: WebAppRecord
  readonly window: BaseWindow
  readonly topbarView: WebContentsView
  readonly contentView: WebContentsView
  readonly topbarHeight: number
  windowState: WebAppWindowConfig
  saveTimer: NodeJS.Timeout | null
  skipPersist: boolean
  cleanedUp: boolean
}

const managedWindows = new Map<string, ManagedAppWindow>()
const topbarSenderToAppId = new Map<number, string>()

type RunningChangedListener = (runningIds: string[]) => void
let runningChangedListener: RunningChangedListener | null = null

export function setRunningChangedListener(listener: RunningChangedListener | null): void {
  runningChangedListener = listener
}

function notifyRunningChanged(): void {
  if (!runningChangedListener) return
  runningChangedListener(listRunningAppIds())
}

function isHttpOrHttps(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function normalizeHostPattern(entry: string): string {
  const trimmed = entry.trim().toLowerCase()
  if (!trimmed) return ''
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).hostname.toLowerCase()
    }
  } catch {
    // Fall back to raw hostname pattern parsing.
  }
  return trimmed.split('/')[0] ?? ''
}

function matchesHostPattern(hostname: string, pattern: string): boolean {
  if (!pattern) return false
  if (pattern.startsWith('*.')) {
    const base = pattern.slice(2)
    return base.length > 0 && (hostname === base || hostname.endsWith(`.${base}`))
  }
  return hostname === pattern
}

function getFirefoxUserAgent(): string {
  switch (process.platform) {
    case 'win32':
      return 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0'
    case 'darwin':
      return 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0'
    default:
      return 'Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0'
  }
}

function configureGoogleAuthHeaders(targetSession: Session): void {
  if (patchedAuthSessions.has(targetSession)) return
  patchedAuthSessions.add(targetSession)

  const firefoxUserAgent = getFirefoxUserAgent()
  targetSession.webRequest.onBeforeSendHeaders(GOOGLE_ACCOUNTS_URL_FILTER, (details, callback) => {
    const requestHeaders: Record<string, string> = {}
    for (const [key, value] of Object.entries(details.requestHeaders)) {
      const lowerKey = key.toLowerCase()
      if (lowerKey.startsWith('sec-ch-ua') || lowerKey === 'user-agent') {
        continue
      }
      requestHeaders[key] = value
    }
    requestHeaders['User-Agent'] = firefoxUserAgent
    callback({ requestHeaders })
  })
}

function isAllowedNavigationUrl(targetUrl: string, appRecord: WebAppRecord): boolean {
  let target: URL
  try {
    target = new URL(targetUrl)
  } catch {
    return false
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return false
  }

  const targetHost = target.hostname.toLowerCase()
  if (AUTH_HOSTS.some((host) => matchesHostPattern(targetHost, host))) {
    return true
  }

  let appHost = ''
  try {
    appHost = new URL(appRecord.url).hostname.toLowerCase()
  } catch {
    appHost = ''
  }

  if (appHost && targetHost === appHost) {
    return true
  }

  return appRecord.allowedHosts.some((raw) => {
    const pattern = normalizeHostPattern(raw)
    return matchesHostPattern(targetHost, pattern)
  })
}

function shouldOpenExternally(mode: ExternalLinkMode): boolean {
  return mode === 'default-browser' || mode === 'external'
}

function syncViewBounds(entry: ManagedAppWindow): void {
  if (entry.window.isDestroyed()) return
  const { width, height } = entry.window.getContentBounds()
  const safeWidth = Math.max(0, Math.round(width))
  const safeHeight = Math.max(0, Math.round(height))
  const barHeight = Math.min(entry.topbarHeight, safeHeight)

  if (!entry.topbarView.webContents.isDestroyed()) {
    entry.topbarView.setBounds({ x: 0, y: 0, width: safeWidth, height: barHeight })
  }
  if (!entry.contentView.webContents.isDestroyed()) {
    entry.contentView.setBounds({
      x: 0,
      y: barHeight,
      width: safeWidth,
      height: Math.max(0, safeHeight - barHeight)
    })
  }
}

function getTopbarState(entry: ManagedAppWindow): TopbarState {
  const windowAlive = !entry.window.isDestroyed()
  const contentAlive = !entry.contentView.webContents.isDestroyed()
  const history = contentAlive ? entry.contentView.webContents.navigationHistory : null

  return {
    alwaysOnTop: windowAlive ? entry.window.isAlwaysOnTop() : Boolean(entry.windowState.alwaysOnTop),
    maximized: windowAlive ? entry.window.isMaximized() : Boolean(entry.windowState.maximized),
    canGoBack: history ? history.canGoBack() : false,
    canGoForward: history ? history.canGoForward() : false
  }
}

function sendTopbarState(entry: ManagedAppWindow): void {
  if (entry.topbarView.webContents.isDestroyed()) return
  entry.topbarView.webContents.send('topbar:state-change', getTopbarState(entry))
}

function captureWindowState(entry: ManagedAppWindow): void {
  if (entry.window.isDestroyed()) return
  const maximized = entry.window.isMaximized()
  const bounds = maximized ? entry.window.getNormalBounds() : entry.window.getBounds()

  entry.windowState = {
    width: Math.max(DEFAULT_MIN_WIDTH, Math.round(bounds.width)),
    height: Math.max(DEFAULT_MIN_HEIGHT, Math.round(bounds.height)),
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    maximized,
    alwaysOnTop: entry.window.isAlwaysOnTop()
  }
}

function persistWindowState(entry: ManagedAppWindow, lastOpenedAt?: string): void {
  try {
    const apps = readApps()
    const index = apps.findIndex((item) => item.id === entry.appId)
    if (index === -1) return

    const updated: WebAppRecord = {
      ...apps[index],
      window: { ...entry.windowState },
      ...(lastOpenedAt ? { lastOpenedAt } : {})
    }
    apps[index] = updated
    entry.app = updated
    writeApps(apps)
  } catch (error) {
    console.error(`[windowManager] Failed to persist window state for ${entry.appId}:`, error)
  }
}

function schedulePersistWindowState(entry: ManagedAppWindow): void {
  if (entry.saveTimer) {
    clearTimeout(entry.saveTimer)
  }
  entry.saveTimer = setTimeout(() => {
    entry.saveTimer = null
    persistWindowState(entry)
  }, SAVE_DEBOUNCE_MS)
}

function getCurrentContentUrl(entry: ManagedAppWindow): string {
  if (!entry.contentView.webContents.isDestroyed()) {
    const current = entry.contentView.webContents.getURL()
    if (current) return current
  }
  return entry.app.url
}

function handleNavigationBlock(targetUrl: string, appRecord: WebAppRecord): void {
  if (isHttpOrHttps(targetUrl) && shouldOpenExternally(appRecord.externalLinkMode)) {
    void shell.openExternal(targetUrl)
  }
}

function attachShortcutHandler(target: WebContents, entry: ManagedAppWindow): void {
  target.on('before-input-event', (event: Event, input: Input) => {
    if (input.type !== 'keyDown' || input.isComposing) return

    const key = input.key.toLowerCase()
    const hasPrimary = input.control || input.meta

    if (hasPrimary && !input.alt && !input.shift && key === 'l') {
      event.preventDefault()
      copyCurrentUrl(entry, true)
      return
    }

    if ((hasPrimary && !input.alt && !input.shift && key === 'r') || (!hasPrimary && !input.alt && key === 'f5')) {
      event.preventDefault()
      reloadApp(entry)
      return
    }

    if (input.alt && !hasPrimary && !input.shift && key === 'arrowleft') {
      event.preventDefault()
      navBack(entry)
      return
    }

    if (input.alt && !hasPrimary && !input.shift && key === 'arrowright') {
      event.preventDefault()
      navForward(entry)
    }
  })
}

function loadTopbar(topbarView: WebContentsView, appId: string): void {
  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void topbarView.webContents.loadURL(`${rendererUrl}/topbar/index.html?id=${encodeURIComponent(appId)}`)
  } else {
    void topbarView.webContents.loadFile(join(__dirname, '../renderer/topbar/index.html'), {
      query: { id: appId }
    })
  }
}

function resolveInitialWindowState(
  appRecord: WebAppRecord,
  defaultWidth: number,
  defaultHeight: number
): WebAppWindowConfig {
  const rawWidth = appRecord.window?.width
  const rawHeight = appRecord.window?.height
  const rawX = appRecord.window?.x
  const rawY = appRecord.window?.y

  const width =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth) && rawWidth > 0
      ? Math.max(DEFAULT_MIN_WIDTH, Math.round(rawWidth))
      : defaultWidth
  const height =
    typeof rawHeight === 'number' && Number.isFinite(rawHeight) && rawHeight > 0
      ? Math.max(DEFAULT_MIN_HEIGHT, Math.round(rawHeight))
      : defaultHeight

  const state: WebAppWindowConfig = {
    width,
    height,
    maximized: Boolean(appRecord.window?.maximized),
    alwaysOnTop: Boolean(appRecord.window?.alwaysOnTop)
  }

  if (typeof rawX === 'number' && Number.isFinite(rawX) && typeof rawY === 'number' && Number.isFinite(rawY)) {
    state.x = Math.round(rawX)
    state.y = Math.round(rawY)
  }

  return state
}

export function launchApp(appId: string): boolean {
  const existing = managedWindows.get(appId)
  if (existing && !existing.window.isDestroyed()) {
    if (existing.window.isMinimized()) {
      existing.window.restore()
    }
    existing.window.show()
    existing.window.focus()
    return true
  }

  const apps = readApps()
  const appRecord = apps.find((item) => item.id === appId)
  if (!appRecord) {
    console.warn(`[windowManager] App not found: ${appId}`)
    return false
  }

  const settings = readSettings()
  const topbarHeight = settings.topbarHeight
  const initialState = resolveInitialWindowState(
    appRecord,
    settings.defaultWindowWidth,
    settings.defaultWindowHeight
  )

  const backgroundColor = getThemeBackgroundColor(settings.theme)

  const baseWindow = new BaseWindow({
    width: initialState.width,
    height: initialState.height,
    ...(initialState.x !== undefined && initialState.y !== undefined
      ? { x: initialState.x, y: initialState.y }
      : {}),
    minWidth: DEFAULT_MIN_WIDTH,
    minHeight: DEFAULT_MIN_HEIGHT,
    frame: false,
    backgroundColor,
    alwaysOnTop: Boolean(initialState.alwaysOnTop),
    show: false
  })

  const topbarView = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/topbar.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  topbarView.setBackgroundColor(backgroundColor)

  const contentView = new WebContentsView({
    webPreferences: {
      ...(appRecord.isolateSession ? { partition: `persist:app-${appRecord.id}` } : {}),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true
    }
  })
  const contentSession = contentView.webContents.session
  configureGoogleAuthHeaders(contentSession)
  contentView.setBackgroundColor(backgroundColor)

  baseWindow.contentView.addChildView(contentView)
  baseWindow.contentView.addChildView(topbarView)

  const topbarWebContentsId = topbarView.webContents.id
  const entry: ManagedAppWindow = {
    appId: appRecord.id,
    topbarWebContentsId,
    app: appRecord,
    window: baseWindow,
    topbarView,
    contentView,
    topbarHeight,
    windowState: initialState,
    saveTimer: null,
    skipPersist: false,
    cleanedUp: false
  }

  managedWindows.set(appRecord.id, entry)
  topbarSenderToAppId.set(topbarWebContentsId, appRecord.id)
  notifyRunningChanged()

  syncViewBounds(entry)

  // Keep topbar isolated from unexpected navigation or popups.
  topbarView.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })
  topbarView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  // Restrict contentView navigation to the app host, allowedHosts, and auth hosts.
  contentView.webContents.on('will-navigate', (details) => {
    if (isAllowedNavigationUrl(details.url, entry.app)) return
    details.preventDefault()
    handleNavigationBlock(details.url, entry.app)
  })
  contentView.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedNavigationUrl(url, entry.app)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            session: contentSession
          }
        }
      }
    }
    handleNavigationBlock(url, entry.app)
    return { action: 'deny' }
  })

  // Keep navigation button enabled states in sync with contentView history.
  const notifyState = (): void => sendTopbarState(entry)
  contentView.webContents.on('did-navigate', notifyState)
  contentView.webContents.on('did-navigate-in-page', notifyState)
  contentView.webContents.on('did-finish-load', notifyState)

  attachShortcutHandler(topbarView.webContents, entry)
  attachShortcutHandler(contentView.webContents, entry)

  baseWindow.on('resize', () => {
    syncViewBounds(entry)
    captureWindowState(entry)
    schedulePersistWindowState(entry)
  })

  baseWindow.on('move', () => {
    captureWindowState(entry)
    schedulePersistWindowState(entry)
  })

  baseWindow.on('maximize', () => {
    syncViewBounds(entry)
    captureWindowState(entry)
    schedulePersistWindowState(entry)
    sendTopbarState(entry)
  })

  baseWindow.on('unmaximize', () => {
    syncViewBounds(entry)
    captureWindowState(entry)
    schedulePersistWindowState(entry)
    sendTopbarState(entry)
  })

  baseWindow.on('enter-full-screen', () => {
    syncViewBounds(entry)
  })

  baseWindow.on('leave-full-screen', () => {
    syncViewBounds(entry)
  })

  baseWindow.on('always-on-top-changed', () => {
    captureWindowState(entry)
    schedulePersistWindowState(entry)
    sendTopbarState(entry)
  })

  baseWindow.on('closed', () => {
    cleanupManagedEntry(entry)
  })

  loadTopbar(topbarView, appRecord.id)
  if (isHttpOrHttps(appRecord.url)) {
    void contentView.webContents.loadURL(appRecord.url)
  }

  persistWindowState(entry, new Date().toISOString())

  if (initialState.maximized) {
    baseWindow.maximize()
  }
  baseWindow.show()
  baseWindow.focus()
  syncViewBounds(entry)
  captureWindowState(entry)

  return true
}

export function listRunningAppIds(): string[] {
  return Array.from(managedWindows.keys())
}

export function syncRunningAppRecord(updated: WebAppRecord): void {
  const entry = managedWindows.get(updated.id)
  if (!entry || entry.window.isDestroyed()) return
  entry.app = updated
}

export function getManagedAppByTopbarSender(sender: WebContents): ManagedAppWindow | undefined {
  const appId = topbarSenderToAppId.get(sender.id)
  if (!appId) return undefined
  const entry = managedWindows.get(appId)
  if (!entry || entry.window.isDestroyed()) return undefined
  if (entry.topbarView.webContents.id !== sender.id) return undefined
  return entry
}

export function broadcastSettingsChanged(settings: AppSettings): void {
  const backgroundColor = getThemeBackgroundColor(settings.theme)
  for (const entry of managedWindows.values()) {
    if (!entry.window.isDestroyed()) {
      entry.window.setBackgroundColor(backgroundColor)
    }
    if (!entry.topbarView.webContents.isDestroyed()) {
      entry.topbarView.setBackgroundColor(backgroundColor)
      entry.topbarView.webContents.send('settings:changed', settings)
    }
    if (!entry.contentView.webContents.isDestroyed()) {
      entry.contentView.setBackgroundColor(backgroundColor)
    }
  }
}

export function getTopbarMeta(entry: ManagedAppWindow): TopbarMeta {
  return {
    id: entry.app.id,
    name: entry.app.name,
    theme: readSettings().theme,
    ...getTopbarState(entry)
  }
}

export function navBack(entry: ManagedAppWindow): void {
  if (entry.contentView.webContents.isDestroyed()) return
  const { navigationHistory } = entry.contentView.webContents
  if (navigationHistory.canGoBack()) {
    navigationHistory.goBack()
  }
}

export function navForward(entry: ManagedAppWindow): void {
  if (entry.contentView.webContents.isDestroyed()) return
  const { navigationHistory } = entry.contentView.webContents
  if (navigationHistory.canGoForward()) {
    navigationHistory.goForward()
  }
}

export function reloadApp(entry: ManagedAppWindow): void {
  if (entry.contentView.webContents.isDestroyed()) return
  entry.contentView.webContents.reload()
}

export function togglePin(entry: ManagedAppWindow): boolean {
  if (entry.window.isDestroyed()) return false
  const next = !entry.window.isAlwaysOnTop()
  entry.window.setAlwaysOnTop(next)
  captureWindowState(entry)
  schedulePersistWindowState(entry)
  sendTopbarState(entry)
  return next
}

export function copyCurrentUrl(entry: ManagedAppWindow, notifyTopbar = false): boolean {
  const url = getCurrentContentUrl(entry)
  if (!url) return false
  clipboard.writeText(url)
  if (notifyTopbar && !entry.topbarView.webContents.isDestroyed()) {
    entry.topbarView.webContents.send('topbar:url-copied')
  }
  return true
}

export async function openCurrentInExternal(entry: ManagedAppWindow): Promise<void> {
  const url = getCurrentContentUrl(entry)
  if (!isHttpOrHttps(url)) return
  await shell.openExternal(url)
}

export function minimizeApp(entry: ManagedAppWindow): void {
  if (entry.window.isDestroyed()) return
  entry.window.minimize()
}

export function toggleMaximizeApp(entry: ManagedAppWindow): boolean {
  if (entry.window.isDestroyed()) return false
  if (entry.window.isMaximized()) {
    entry.window.unmaximize()
  } else {
    entry.window.maximize()
  }
  return entry.window.isMaximized()
}

function cleanupManagedEntry(entry: ManagedAppWindow): void {
  if (entry.cleanedUp) return
  entry.cleanedUp = true

  if (entry.saveTimer) {
    clearTimeout(entry.saveTimer)
    entry.saveTimer = null
  }
  if (!entry.skipPersist) {
    persistWindowState(entry)
  }

  managedWindows.delete(entry.appId)
  topbarSenderToAppId.delete(entry.topbarWebContentsId)
  notifyRunningChanged()

  if (!entry.window.isDestroyed()) {
    try {
      entry.window.contentView.removeChildView(entry.topbarView)
    } catch {
      // View may already be detached.
    }
    try {
      entry.window.contentView.removeChildView(entry.contentView)
    } catch {
      // View may already be detached.
    }
  }

  if (!entry.topbarView.webContents.isDestroyed()) {
    entry.topbarView.webContents.close({ waitForBeforeUnload: false })
  }
  if (!entry.contentView.webContents.isDestroyed()) {
    entry.contentView.webContents.close({ waitForBeforeUnload: false })
  }
}

export function closeApp(appId: string, options?: { force?: boolean }): boolean {
  const entry = managedWindows.get(appId)
  if (!entry) return false

  if (options?.force) {
    entry.skipPersist = true
    cleanupManagedEntry(entry)
    if (!entry.window.isDestroyed()) {
      entry.window.destroy()
    }
    return true
  }

  if (entry.window.isDestroyed()) {
    cleanupManagedEntry(entry)
    return false
  }
  entry.window.close()
  return true
}
