const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vaneDesktop', {
  isDesktop: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('desktop:get-version'),
  getPlatform: () => process.platform,
  showItemInFolder: (fullPath) => ipcRenderer.invoke('desktop:show-item-in-folder', fullPath),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  onUpdateStatus: (callback) => {
    const handler = (_event, value) => callback(value);
    ipcRenderer.on('desktop:update-status', handler);
    return () => ipcRenderer.removeListener('desktop:update-status', handler);
  },
});
