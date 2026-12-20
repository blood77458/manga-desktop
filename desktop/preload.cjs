const { contextBridge, ipcRenderer } = require('electron')
const api = {}
for (const key of [
  'mcpResult',
  'mcpMode',
  'list',
  'trashedBooks',
  'trashBook',
  'restoreBook',
  'purgeBook',
  'open',
  'save',
  'history',
  'version',
  'ilStatus',
  'classifyLora',
  'ilHints',
  'ilImport',
  'models',
  'selectLanguage',
  'pathSettings',
  'showModel',
  'install',
  'pause',
  'styleLibrary',
  'saveStyle',
  'removeStyle',
  'jobs',
  'submit',
  'control',
  'importImage',
  'asPage',
  'exportFile',
  'exportProof',
  'attachProof',
  'backup',
  'restore',
  'folder',
  'diagnose',
  'quit',
])
  api[key] = (...args) => ipcRenderer.invoke(key, ...args)
api.on = (key, fn) => {
  if (!['task', 'closing', 'mcp'].includes(key)) return
  const f = (_, payload) => fn(payload)
  ipcRenderer.on(key, f)
  return () => ipcRenderer.off(key, f)
}
contextBridge.exposeInMainWorld('studio', api)
