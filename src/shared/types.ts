export type ExternalLinkMode = 'default-browser' | 'external' | 'in-app' | 'ask'

export type AppTheme = 'noir-dark' | 'noir-light'

export interface WebAppWindowConfig {
  width: number
  height: number
  x?: number
  y?: number
  maximized?: boolean
  alwaysOnTop?: boolean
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

export interface TopbarState {
  alwaysOnTop: boolean
  maximized: boolean
  canGoBack: boolean
  canGoForward: boolean
}

export interface TopbarMeta extends TopbarState {
  id: string
  name: string
}

export interface TopbarApi {
  readonly platform: string
  getMeta: () => Promise<TopbarMeta | null>
  navBack: () => Promise<void>
  navForward: () => Promise<void>
  reload: () => Promise<void>
  togglePin: () => Promise<boolean>
  copyUrl: () => Promise<boolean>
  openExternal: () => Promise<void>
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<boolean>
  close: () => Promise<void>
  onUrlCopied: (listener: () => void) => () => void
  onStateChange: (listener: (state: TopbarState) => void) => () => void
}
