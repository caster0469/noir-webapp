export type ExternalLinkMode = 'default-browser' | 'external' | 'in-app' | 'ask'

export type AppTheme = 'noir-dark' | 'noir-light'

export type AppIconMode = 'favicon' | 'initial'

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
  iconMode?: AppIconMode
  monochromeIcon?: boolean
  window: WebAppWindowConfig
  isolateSession: boolean
  osShortcut: boolean
  externalLinkMode: ExternalLinkMode
  createdAt: string
  lastOpenedAt: string | null
}

export interface UpsertWebAppInput {
  id?: string
  name: string
  url: string
  allowedHosts?: string[]
  category?: string
  icon?: string | null
  iconMode?: AppIconMode
  monochromeIcon?: boolean
  window?: Partial<WebAppWindowConfig>
  isolateSession?: boolean
  osShortcut?: boolean
  externalLinkMode?: ExternalLinkMode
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

export type UpdateSettingsInput = Partial<
  Pick<
    AppSettings,
    | 'theme'
    | 'defaultWindowWidth'
    | 'defaultWindowHeight'
    | 'monochromeIcons'
    | 'hardwareAcceleration'
  >
>

export interface ConfigExportResult {
  canceled: boolean
  filePath?: string
}

export interface ConfigImportResult {
  canceled: boolean
  apps?: WebAppRecord[]
  settings?: AppSettings
  error?: string
}

export interface DeleteAppOptions {
  clearSessionData: boolean
}

export interface NoirApi {
  readonly platform: string
  getAppVersion: () => Promise<string>
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: UpdateSettingsInput) => Promise<AppSettings>
  exportConfig: () => Promise<ConfigExportResult>
  importConfig: () => Promise<ConfigImportResult>
  getApps: () => Promise<WebAppRecord[]>
  listApps: () => Promise<WebAppRecord[]>
  upsertApp: (input: UpsertWebAppInput) => Promise<WebAppRecord>
  deleteApp: (id: string, options: DeleteAppOptions) => Promise<WebAppRecord[]>
  listRunningApps: () => Promise<string[]>
  launchApp: (appId: string) => Promise<boolean>
  minimizeWindow: () => Promise<void>
  toggleMaximizeWindow: () => Promise<boolean>
  closeWindow: () => Promise<void>
  onRunningChanged: (listener: (runningIds: string[]) => void) => () => void
  onSettingsChanged: (listener: (settings: AppSettings) => void) => () => void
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
  theme: AppTheme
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
  onSettingsChanged: (listener: (settings: AppSettings) => void) => () => void
}
