import { contextBridge, ipcRenderer } from 'electron'
import type { NoirApi } from '../shared/types'

const noirApi: NoirApi = {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  getSettings: () => ipcRenderer.invoke('store:get-settings'),
  getApps: () => ipcRenderer.invoke('store:get-apps')
}

contextBridge.exposeInMainWorld('noirApi', noirApi)
