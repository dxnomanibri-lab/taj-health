'use strict';
const { contextBridge, ipcRenderer } = require('electron');

let quitHandler = null;
ipcRenderer.on('before-quit', async () => {
  try { if (quitHandler) await quitHandler(); } catch (e) { /* */ }
  ipcRenderer.send('flushed');
});

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  post: (url, body, timeoutMs) => ipcRenderer.invoke('post', url, body, timeoutMs),
  saveFile: (name, bytes) => ipcRenderer.invoke('saveFile', name, bytes),
  printHtml: (html, opts) => ipcRenderer.invoke('printHtml', html, opts),
  autoBackup: (json) => ipcRenderer.invoke('autoBackup', json),
  saveReport: (html, fileName, ym) => ipcRenderer.invoke('saveReport', html, fileName, ym),
  openBackups: () => ipcRenderer.invoke('openBackups'),
  info: () => ipcRenderer.invoke('info'),
  onBeforeQuit: (cb) => { quitHandler = cb; },
});
