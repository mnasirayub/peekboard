'use strict'

const { app } = require('electron')
const { execFileSync } = require('node:child_process')
const win32 = require('../win32')

const { CF } = win32
const LOGIN_NAME = 'Peekboard' // the uninstaller removes the same name
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const APPROVED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'
const RICH = { html: 'HTML Format', rtf: 'Rich Text Format' }

let hwnd = 0n

function reg(...args) {
  try {
    execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

module.exports = {
  windowOptions: { type: 'toolbar' }, // keeps it out of Alt+Tab

  setup(win) {
    hwnd = win32.hwndOf(win.getNativeWindowHandle())
  },

  // Windows says when the clipboard changes, so there is nothing to poll.
  watch(win, on) {
    win32.listen(hwnd)
    win.hookWindowMessage(win32.WM_CLIPBOARDUPDATE, () => on.changed())
  },
  changeToken: () => win32.sequence(),

  clip: {
    isPrivate: () =>
      win32.hasFormat('ExcludeClipboardContentFromMonitorProcessing') || win32.readDword('CanIncludeInClipboardHistory') === 0,
    files: () => (win32.hasFormat(CF.HDROP) ? win32.readFiles() : []),
    textBytes: () => win32.formatSize(CF.UNICODETEXT),
    richBytes: (kind) => win32.formatSize(RICH[kind]),
    hasImage: () => win32.hasFormat(CF.DIB) || win32.hasFormat(CF.DIBV5) || win32.hasFormat(CF.BITMAP),
    imageBytes: () => win32.formatSize(CF.DIB),
    writeFiles: (paths) => win32.writeFiles(hwnd, paths),
  },

  activeWindow() {
    const front = BigInt(win32.foreground())
    return front === hwnd ? null : front || null
  },
  isActive: (token) => token != null && BigInt(win32.foreground()) === token,
  restore: (token) => token != null && win32.focus(token),
  modifiersReleased: () => win32.modifiersReleased(),
  paste: () => win32.sendPaste(),

  autostartOn: () => reg('query', RUN_KEY, '/v', LOGIN_NAME),
  setAutostart(on) {
    if (!on) return reg('delete', RUN_KEY, '/v', LOGIN_NAME, '/f')
    // Quoted, because the path has spaces. Unpackaged, "the app" is electron.exe plus this folder.
    const command = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`
    reg('delete', APPROVED_KEY, '/v', LOGIN_NAME, '/f') // forget an earlier "disabled" in Task Manager
    return reg('add', RUN_KEY, '/v', LOGIN_NAME, '/t', 'REG_SZ', '/d', command, '/f')
  },

  dispose() {
    win32.unlisten(hwnd)
  },
}
