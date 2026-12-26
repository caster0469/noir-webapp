import { existsSync } from 'node:fs'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { app, nativeImage, net, shell } from 'electron'
import type { WebAppRecord } from '../shared/types'

const ICON_FETCH_TIMEOUT_MS = 5000
const MAX_ICON_BYTES = 5 * 1024 * 1024
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

const shortcutGenerations = new Map<string, number>()

function nextGeneration(appId: string): number {
  const next = (shortcutGenerations.get(appId) ?? 0) + 1
  shortcutGenerations.set(appId, next)
  return next
}

function isCurrentGeneration(appId: string, generation: number): boolean {
  return shortcutGenerations.get(appId) === generation
}

function sanitizeId(id: string): string {
  const cleaned = id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
  return cleaned || 'app'
}

function sanitizeWindowsFileName(name: string, fallbackId: string): string {
  let cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')

  if (!cleaned || WINDOWS_RESERVED_NAMES.test(cleaned)) {
    cleaned = sanitizeId(fallbackId)
  }

  if (cleaned.length > 120) {
    cleaned = cleaned.slice(0, 120).replace(/[. ]+$/g, '')
  }

  return cleaned || sanitizeId(fallbackId)
}

function getIconsDir(): string {
  return join(app.getPath('userData'), 'icons')
}

function getIconCachePath(appId: string): string {
  return join(getIconsDir(), `${sanitizeId(appId)}.png`)
}

function getLinuxDesktopPath(appId: string): string {
  const dataHome = process.env['XDG_DATA_HOME'] || join(homedir(), '.local', 'share')
  return join(dataHome, 'applications', `noirwebapp-${sanitizeId(appId)}.desktop`)
}

function getWindowsShortcutDir(): string {
  return join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'NoirWebApp')
}

function getWindowsShortcutPath(appRecord: WebAppRecord): string {
  return join(
    getWindowsShortcutDir(),
    `${sanitizeWindowsFileName(appRecord.name, appRecord.id)}.lnk`
  )
}

function resolveIconSourceUrl(appRecord: WebAppRecord): string | null {
  if (appRecord.iconMode === 'initial') return null

  if (appRecord.icon) {
    try {
      const parsed = new URL(appRecord.icon)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString()
      }
    } catch {
      // Fall back to origin favicon below.
    }
  }

  try {
    const parsedAppUrl = new URL(appRecord.url)
    if (parsedAppUrl.protocol === 'http:' || parsedAppUrl.protocol === 'https:') {
      return `https://${parsedAppUrl.hostname}/favicon.ico`
    }
  } catch {
    return null
  }

  return null
}

function isPngBuffer(buffer: Buffer): boolean {
  return buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, 8).equals(PNG_SIGNATURE)
}

function escapeDesktopValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function escapeDesktopExecArg(value: string): string {
  return value
    .replace(/[\r\n]+/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')
    .replace(/%/g, '%%')
}

async function downloadIconCache(appRecord: WebAppRecord, generation: number): Promise<string | null> {
  const sourceUrl = resolveIconSourceUrl(appRecord)
  if (!sourceUrl) return null

  try {
    const response = await net.fetch(sourceUrl, {
      signal: AbortSignal.timeout(ICON_FETCH_TIMEOUT_MS)
    })
    if (!response.ok) {
      return null
    }

    const rawBuffer = Buffer.from(await response.arrayBuffer())
    if (rawBuffer.length === 0 || rawBuffer.length > MAX_ICON_BYTES) {
      return null
    }

    const image = nativeImage.createFromBuffer(rawBuffer)
    let pngBuffer: Buffer | null = null
    if (!image.isEmpty()) {
      pngBuffer = image.toPNG()
    } else if (isPngBuffer(rawBuffer)) {
      pngBuffer = rawBuffer
    }

    if (!pngBuffer || pngBuffer.length === 0) {
      return null
    }

    if (!isCurrentGeneration(appRecord.id, generation)) {
      return null
    }

    const iconPath = getIconCachePath(appRecord.id)
    await mkdir(getIconsDir(), { recursive: true })
    await writeFile(iconPath, pngBuffer)
    return iconPath
  } catch (error) {
    console.warn(`[shortcutManager] Failed to cache favicon for ${appRecord.id}:`, error)
    return null
  }
}

async function removeIconCache(appId: string): Promise<void> {
  const safeId = sanitizeId(appId)
  const iconsDir = getIconsDir()
  let entries: string[]
  try {
    entries = await readdir(iconsDir)
  } catch {
    return
  }

  await Promise.all(
    entries
      .filter((entry) => entry.startsWith(`${safeId}.`))
      .map((entry) => rm(join(iconsDir, entry), { force: true }).catch(() => undefined))
  )
}

export async function removeShortcut(appRecord: WebAppRecord): Promise<void> {
  nextGeneration(appRecord.id)

  if (process.platform === 'linux') {
    await rm(getLinuxDesktopPath(appRecord.id), { force: true }).catch(() => undefined)
  } else if (process.platform === 'win32') {
    await rm(getWindowsShortcutPath(appRecord), { force: true }).catch(() => undefined)
  }

  await removeIconCache(appRecord.id)
}

export async function syncShortcut(
  appRecord: WebAppRecord,
  previousApp?: WebAppRecord
): Promise<void> {
  if (appRecord.osShortcut === false) {
    if (process.platform === 'win32' && previousApp && previousApp.name !== appRecord.name) {
      await rm(getWindowsShortcutPath(previousApp), { force: true }).catch(() => undefined)
    }
    await removeShortcut(appRecord)
    return
  }

  const generation = nextGeneration(appRecord.id)
  const downloadedIcon = await downloadIconCache(appRecord, generation)

  // Abort if another sync or removeShortcut superseded this run while fetching the icon.
  if (!isCurrentGeneration(appRecord.id, generation)) {
    return
  }

  const fallbackIconPath = getIconCachePath(appRecord.id)
  const cachedIconPath = downloadedIcon ?? (existsSync(fallbackIconPath) ? fallbackIconPath : null)
  const safeId = sanitizeId(appRecord.id)

  if (process.platform === 'linux') {
    const desktopPath = getLinuxDesktopPath(appRecord.id)
    const execTarget = process.env['APPIMAGE'] || process.execPath
    const lines = [
      '[Desktop Entry]',
      'Type=Application',
      `Name=${escapeDesktopValue(appRecord.name)}`,
      `Exec="${escapeDesktopExecArg(execTarget)}" --app-id=${safeId}`,
      ...(cachedIconPath ? [`Icon=${escapeDesktopValue(cachedIconPath)}`] : []),
      `StartupWMClass=noirwebapp-${safeId}`,
      'Categories=Network;'
    ]

    await mkdir(dirname(desktopPath), { recursive: true })
    await writeFile(desktopPath, `${lines.join('\n')}\n`, 'utf-8')
    return
  }

  if (process.platform === 'win32') {
    const shortcutPath = getWindowsShortcutPath(appRecord)
    if (previousApp) {
      const previousPath = getWindowsShortcutPath(previousApp)
      if (previousPath !== shortcutPath) {
        await rm(previousPath, { force: true }).catch(() => undefined)
      }
    }

    await mkdir(getWindowsShortcutDir(), { recursive: true })
    const operation = existsSync(shortcutPath) ? 'replace' : 'create'
    const written = shell.writeShortcutLink(shortcutPath, operation, {
      target: process.execPath,
      args: `--app-id=${appRecord.id}`,
      description: appRecord.name
    })
    if (!written) {
      console.warn(`[shortcutManager] Failed to write Windows shortcut: ${shortcutPath}`)
    }
  }
}
