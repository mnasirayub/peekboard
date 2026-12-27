'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// The page gets previews and sends back choices. It never sees what was copied.
const FROM_MAIN = ['state', 'gaze', 'notify']
const TO_MAIN = ['ready', 'panel-size', 'use', 'remove', 'clear', 'close', 'icon', 'character']

contextBridge.exposeInMainWorld('clip', {
  on(channel, listener) {
    if (FROM_MAIN.includes(channel)) ipcRenderer.on(channel, (_event, ...args) => listener(...args))
  },
  send(channel, ...args) {
    if (TO_MAIN.includes(channel)) ipcRenderer.send(channel, ...args)
  },
})
