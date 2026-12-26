import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { AppSettings, AppTheme, WebAppRecord } from '../shared/types'

const APPS_FILE_NAME = 'apps.json'
const SETTINGS_FILE_NAME = 'settings.json'
const MIN_WINDOW_WIDTH = 320
const MIN_WINDOW_HEIGHT = 240

export const DEFAULT_APPS: WebAppRecord[] = []

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'noir-dark',
  topbarHeight: 28,
  defaultWindowWidth: 1120,
  defaultWindowHeight: 720,
  monochromeIcons: true,
  hardwareAcceleration: true,
  language: 'ja'
}

function getStorePath(fileName: string): string {
  return join(app.getPath('userData'), fileName)
}

function writeJsonAtomic<T>(filePath: string, data: T): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.tmp`
  writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8')
  renameSync(tempPath, filePath)
}

function readJsonOrDefault<T>(filePath: string, fallback: T): T {
  if (!existsSync(filePath)) {
    writeJsonAtomic(filePath, fallback)
    return fallback
  }

  try {
    const raw = readFileSync(filePath, 'utf-8')
    return JSON.parse(raw) as T
  } catch (error) {
    console.error(`[store] Failed to read ${filePath}, falling back to defaults:`, error)
    return fallback
  }
}

function normalizeTheme(raw: unknown, fallback: AppTheme): AppTheme {
  if (raw === 'noir-dark' || raw === 'dark') return 'noir-dark'
  if (raw === 'noir-light' || raw === 'light') return 'noir-light'
  return fallback
}

export function getThemeBackgroundColor(theme: AppTheme): string {
  return theme === 'noir-light' ? '#F5F5F5' : '#0D0D0D'
}

export function normalizeSettings(raw: unknown, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}

  const rawWidth = input['defaultWindowWidth']
  const rawHeight = input['defaultWindowHeight']

  const defaultWindowWidth =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth) && rawWidth > 0
      ? Math.max(MIN_WINDOW_WIDTH, Math.round(rawWidth))
      : base.defaultWindowWidth

  const defaultWindowHeight =
    typeof rawHeight === 'number' && Number.isFinite(rawHeight) && rawHeight > 0
      ? Math.max(MIN_WINDOW_HEIGHT, Math.round(rawHeight))
      : base.defaultWindowHeight

  return {
    theme: normalizeTheme(input['theme'], base.theme),
    topbarHeight: 28,
    defaultWindowWidth,
    defaultWindowHeight,
    monochromeIcons:
      typeof input['monochromeIcons'] === 'boolean'
        ? input['monochromeIcons']
        : base.monochromeIcons,
    hardwareAcceleration:
      typeof input['hardwareAcceleration'] === 'boolean'
        ? input['hardwareAcceleration']
        : base.hardwareAcceleration,
    language: 'ja'
  }
}

export function readSettingsBeforeReady(): Partial<AppSettings> | null {
  try {
    const filePath = getStorePath(SETTINGS_FILE_NAME)
    if (!existsSync(filePath)) return null
    const raw = readFileSync(filePath, 'utf-8')
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Partial<AppSettings>
  } catch (error) {
    console.error('[store] Failed to read settings before app ready:', error)
    return null
  }
}

export function readApps(): WebAppRecord[] {
  const data = readJsonOrDefault<unknown>(getStorePath(APPS_FILE_NAME), DEFAULT_APPS)
  return Array.isArray(data) ? (data as WebAppRecord[]) : DEFAULT_APPS
}

export function writeApps(apps: WebAppRecord[]): void {
  writeJsonAtomic(getStorePath(APPS_FILE_NAME), apps)
}

export function readSettings(): AppSettings {
  const data = readJsonOrDefault<unknown>(getStorePath(SETTINGS_FILE_NAME), DEFAULT_SETTINGS)
  return normalizeSettings(data, DEFAULT_SETTINGS)
}

export function writeSettings(settings: AppSettings): void {
  writeJsonAtomic(getStorePath(SETTINGS_FILE_NAME), settings)
}

export function initStore(): { apps: WebAppRecord[]; settings: AppSettings } {
  return {
    apps: readApps(),
    settings: readSettings()
  }
}
