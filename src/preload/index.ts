import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { DeleteAppOptions, NoirApi, UpsertWebAppInput } from '../shared/types'

const noirApi: NoirApi = {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  getSettings: () => ipcRenderer.invoke('store:get-settings'),
  getApps: () => ipcRenderer.invoke('store:get-apps'),
  listApps: () => ipcRenderer.invoke('apps:list'),
  upsertApp: (input: UpsertWebAppInput) => ipcRenderer.invoke('apps:upsert', input),
  deleteApp: (id: string, options: DeleteAppOptions) =>
    ipcRenderer.invoke('apps:delete', id, options),
  listRunningApps: () => ipcRenderer.invoke('app:list-running'),
  launchApp: (appId: string) => ipcRenderer.invoke('app:launch', appId),
  minimizeWindow: () => ipcRenderer.invoke('launcher:win-minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('launcher:win-toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('launcher:win-close'),
  onRunningChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, runningIds: string[]): void => {
      listener(runningIds)
    }
    ipcRenderer.on('app:running-changed', handler)
    return () => {
      ipcRenderer.removeListener('app:running-changed', handler)
    }
  }
}

contextBridge.exposeInMainWorld('noirApi', noirApi)
