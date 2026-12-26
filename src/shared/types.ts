export type ExternalLinkMode = 'external' | 'in-app' | 'ask'

export type AppTheme = 'noir-dark' | 'noir-light'

export interface WebAppWindowConfig {
  width: number
  height: number
  x?: number
  y?: number
  maximized?: boolean
}

export interface WebAppRecord {
  id: string
  name: string
  url: string
  allowedHosts: string[]
  category: string
  icon: string | null
  window: WebAppWindowConfig
  isolateSession: boolean
  osShortcut: boolean
  externalLinkMode: ExternalLinkMode
  createdAt: string
  lastOpenedAt: string | null
}

export interface AppSettings {
  theme: AppTheme
  topbarHeight: 28
  defaultWindowWidth: number
  defaultWindowHeight: number
  monochromeIcons: boolean
  hardwareAcceleration: boolean
  language: 'ja'
}

export interface NoirApi {
  readonly platform: string
  getAppVersion: () => Promise<string>
  getSettings: () => Promise<AppSettings>
  getApps: () => Promise<WebAppRecord[]>
}
