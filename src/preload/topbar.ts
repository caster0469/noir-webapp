import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { AppSettings, TopbarApi, TopbarState } from '../shared/types'

const topbarApi: TopbarApi = {
  platform: process.platform,
  getMeta: () => ipcRenderer.invoke('app:get-meta'),
  navBack: () => ipcRenderer.invoke('app:nav-back'),
  navForward: () => ipcRenderer.invoke('app:nav-forward'),
  reload: () => ipcRenderer.invoke('app:reload'),
  togglePin: () => ipcRenderer.invoke('app:toggle-pin'),
  copyUrl: () => ipcRenderer.invoke('app:copy-url'),
  openExternal: () => ipcRenderer.invoke('app:open-external'),
  minimize: () => ipcRenderer.invoke('app:win-minimize'),
  toggleMaximize: () => ipcRenderer.invoke('app:win-toggle-maximize'),
  close: () => ipcRenderer.invoke('app:win-close'),
  onUrlCopied: (listener) => {
    const handler = (): void => {
      listener()
    }
    ipcRenderer.on('topbar:url-copied', handler)
    return () => {
      ipcRenderer.removeListener('topbar:url-copied', handler)
    }
  },
  onStateChange: (listener) => {
    const handler = (_event: IpcRendererEvent, state: TopbarState): void => {
      listener(state)
    }
    ipcRenderer.on('topbar:state-change', handler)
    return () => {
      ipcRenderer.removeListener('topbar:state-change', handler)
    }
  },
  onSettingsChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, settings: AppSettings): void => {
      listener(settings)
    }
    ipcRenderer.on('settings:changed', handler)
    return () => {
      ipcRenderer.removeListener('settings:changed', handler)
    }
  }
}

contextBridge.exposeInMainWorld('topbarApi', topbarApi)
