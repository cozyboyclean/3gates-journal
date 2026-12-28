'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  load: () => ipcRenderer.sendSync('journal:load'),
  save: text => ipcRenderer.invoke('journal:save', text),
  saveSync: text => ipcRenderer.sendSync('journal:saveSync', text),
  saveFile: (filename, data) => ipcRenderer.invoke('file:save', filename, data),
  openDataFolder: () => ipcRenderer.invoke('folder:open'),
  saveImage: (filename, dataUrl) => ipcRenderer.invoke('image:save', filename, dataUrl),
  copyImage: dataUrl => ipcRenderer.invoke('image:copy', dataUrl),
  setTheme: t => ipcRenderer.invoke('theme:set', t),
  pathFor: file => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  addMedia: src => ipcRenderer.invoke('media:add', src),
  deleteMedia: files => ipcRenderer.invoke('media:delete', files),
  ai: { // Claude reviews. The key goes in once and never comes back out to the page.
    status: () => ipcRenderer.invoke('ai:status'),
    setKey: key => ipcRenderer.invoke('ai:setKey', key),
    clearKey: () => ipcRenderer.invoke('ai:clearKey'),
    review: req => ipcRenderer.invoke('ai:review', req),
    stop: () => ipcRenderer.invoke('ai:stop')
  },
  storage: {
    get: () => ipcRenderer.invoke('storage:get'),
    pickMedia: () => ipcRenderer.invoke('storage:pickMedia'),
    pickBackup: () => ipcRenderer.invoke('storage:pickBackup'),
    backupNow: () => ipcRenderer.invoke('storage:backupNow'),
    stopBackup: () => ipcRenderer.invoke('storage:stopBackup'),
    open: which => ipcRenderer.invoke('storage:open', which),
    onChange: cb => ipcRenderer.on('storage:changed', (e, info, msg) => cb(info, msg))
  }
});
