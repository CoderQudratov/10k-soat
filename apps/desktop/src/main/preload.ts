import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridgeApi, TrayAction } from '../shared/desktop-bridge.js';

const api: DesktopBridgeApi = {
  getInfo: () => ipcRenderer.invoke('tenk:get-info'),
  kvGet: (key) => ipcRenderer.invoke('tenk:kv-get', key),
  kvSet: (key, value) => ipcRenderer.invoke('tenk:kv-set', key, value),
  kvDelete: (key) => ipcRenderer.invoke('tenk:kv-delete', key),
  tokensGet: () => ipcRenderer.invoke('tenk:tokens-get'),
  tokensSet: (tokens) => ipcRenderer.invoke('tenk:tokens-set', tokens),
  tokensClear: () => ipcRenderer.invoke('tenk:tokens-clear'),
  syncQueueLoad: () => ipcRenderer.invoke('tenk:sync-queue-load'),
  syncQueueSave: (items) => ipcRenderer.invoke('tenk:sync-queue-save', items),
  cacheGet: (namespace, entityId = 'default') =>
    ipcRenderer.invoke('tenk:cache-get', namespace, entityId),
  cacheSet: (namespace, entityId, data) =>
    ipcRenderer.invoke('tenk:cache-set', namespace, entityId, data),
  cacheClear: () => ipcRenderer.invoke('tenk:cache-clear'),
  clearUserData: () => ipcRenderer.invoke('tenk:clear-user-data'),
  dbStats: () => ipcRenderer.invoke('tenk:db-stats'),
  showNotification: (payload) => ipcRenderer.invoke('tenk:show-notification', payload),
  updateTrayStatus: (payload) => ipcRenderer.invoke('tenk:update-tray-status', payload),
  onTrayAction: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, action: TrayAction) => {
      handler(action);
    };
    ipcRenderer.on('tenk:tray-action', listener);
    return () => {
      ipcRenderer.removeListener('tenk:tray-action', listener);
    };
  },
  openExternal: (url) => ipcRenderer.invoke('tenk:open-external', url),
};

contextBridge.exposeInMainWorld('tenkDesktop', api);
