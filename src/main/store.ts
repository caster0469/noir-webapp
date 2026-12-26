import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import type { AppSettings, WebAppRecord } from '../shared/types'

const APPS_FILE_NAME = 'apps.json'
const SETTINGS_FILE_NAME = 'settings.json'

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

export function readApps(): WebAppRecord[] {
  const data = readJsonOrDefault<unknown>(getStorePath(APPS_FILE_NAME), DEFAULT_APPS)
  return Array.isArray(data) ? (data as WebAppRecord[]) : DEFAULT_APPS
}

export function writeApps(apps: WebAppRecord[]): void {
  writeJsonAtomic(getStorePath(APPS_FILE_NAME), apps)
}

export function readSettings(): AppSettings {
  const data = readJsonOrDefault<Partial<AppSettings>>(
    getStorePath(SETTINGS_FILE_NAME),
    DEFAULT_SETTINGS
  )
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    topbarHeight: 28,
    language: 'ja'
  }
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
