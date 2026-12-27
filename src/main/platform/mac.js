'use strict'

const { app, clipboard, systemPreferences } = require('electron')
const { execFile } = require('node:child_process')
const generic = require('./generic')

// NSPasteboard keeps a counter that goes up on every change. Reading it is one cheap call,
// so the clipboard can be checked often without ever reading its content.
let changeCount = null
try {
  const koffi = require('koffi')
  const objc = koffi.load('/usr/lib/libobjc.A.dylib')
  const getClass = objc.func('void *objc_getClass(const char *name)')
  const selector = objc.func('void *sel_registerName(const char *name)')
  const sendForObject = objc.func('objc_msgSend', 'void *', ['void *', 'void *'])
  const sendForNumber = objc.func('objc_msgSend', 'long', ['void *', 'void *'])
  const pasteboard = sendForObject(getClass('NSPasteboard'), selector('generalPasteboard'))
  const count = selector('changeCount')
  if (pasteboard) changeCount = () => Number(sendForNumber(pasteboard, count))
  changeCount()
} catch {
  changeCount = null // fall back to fingerprinting the content
}

const has = (format) => {
  try {
    return clipboard.has(format)
  } catch {
    return false
  }
}

const unescapeXml = (text) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Finder puts copied files on the clipboard as a property list of paths. */
function files() {
  try {
    const plist = clipboard.read('NSFilenamesPboardType')
    const paths = [...plist.matchAll(/<string>([\s\S]*?)<\/string>/g)].map((match) => unescapeXml(match[1]))
    if (paths.length) return paths
    const url = clipboard.read('public.file-url')
    return url.startsWith('file://') ? [decodeURIComponent(new URL(url).pathname)] : []
  } catch {
    return []
  }
}

function writeFiles(paths) {
  const plist =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    `<plist version="1.0"><array>${paths.map((file) => `<string>${escapeXml(file)}</string>`).join('')}</array></plist>`
  try {
    clipboard.writeBuffer('NSFilenamesPboardType', Buffer.from(plist))
    return true
  } catch {
    return false
  }
}

let win = null

module.exports = {
  // A panel can take the keyboard without making Peekboard the active app, so the app
  // you were in stays in front and is still there to paste into.
  windowOptions: { type: 'panel' },

  setup(window) {
    win = window
    if (app.dock) app.dock.hide() // it lives in the menu bar
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  },

  watch(_win, on) {
    setInterval(() => on.poll(), 400)
  },
  changeToken: () => (changeCount ? changeCount() : generic.signature()),

  clip: {
    ...generic.clip,
    // The convention password managers follow on the Mac: nspasteboard.org
    isPrivate: () => has('org.nspasteboard.ConcealedType') || has('org.nspasteboard.TransientType'),
    files,
    writeFiles,
  },

  // The panel never makes Peekboard the active app, so the app in front is still the one
  // you came from. There is nothing to remember and nothing to hand back but the key focus.
  activeWindow: () => 'front',
  isActive: () => true,
  restore() {
    if (win && !win.isDestroyed()) win.blur()
    return true
  },
  modifiersReleased: async () => {
    await generic.sleep(150)
    return true
  },

  /** Cmd+V through System Events. macOS asks once for Accessibility permission. */
  paste() {
    if (!systemPreferences.isTrustedAccessibilityClient(true)) return Promise.resolve(false)
    return new Promise((resolve) => {
      execFile('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down'], (error) => resolve(!error))
    })
  },

  autostartOn: () => app.getLoginItemSettings().openAtLogin,
  setAutostart: (on) => app.setLoginItemSettings({ openAtLogin: on }),

  dispose() {},
}
