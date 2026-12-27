'use strict'

// A separate program with a text box, for the self-test to paste into. It prints READY
// its window handle, READY when the box has the caret, and VALUE:<text> whenever the text changes.

const { app, BrowserWindow } = require('electron')

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 420, height: 200, x: 80, y: 80, title: 'selftest target' })
  await win.loadURL('data:text/html,<title>selftest target</title><textarea id=t autofocus style="width:100%;height:100%"></textarea>')
  win.focus()
  win.webContents.focus()
  await win.webContents.executeJavaScript('document.getElementById("t").focus()')
  if (process.env.PEEKBOARD_DEBUG) {
    const t0 = Date.now()
    win.on('focus', () => console.log('T focus', Date.now() - t0))
    win.on('blur', () => console.log('T blur', Date.now() - t0))
    win.webContents.on('before-input-event', (_e, input) => console.log('T key', input.type, input.key, input.control ? 'ctrl' : '', Date.now() - t0))
  }
  const handle = win.getNativeWindowHandle()
  console.log('HWND:' + (handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0)))
  console.log('READY')
  let last = ''
  setInterval(async () => {
    const value = await win.webContents.executeJavaScript('document.getElementById("t").value')
    if (value !== last) console.log('VALUE:' + (last = value))
  }, 60)
})
