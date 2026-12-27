'use strict'

const { app, clipboard } = require('electron')
const { execFile, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { fileURLToPath, pathToFileURL } = require('node:url')
const generic = require('./generic')

// xdotool does the two things an X11 app cannot do for itself: say which window has the
// keyboard, and type into it. Without it Peekboard still works; it just cannot paste for you.
let xdotool = null
try {
  execFileSync('xdotool', ['version'], { stdio: 'ignore' })
  xdotool = (...args) => {
    try {
      return execFileSync('xdotool', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 1500 }).trim()
    } catch {
      return ''
    }
  }
} catch {
  xdotool = null
}

const read = (format) => {
  try {
    return clipboard.readBuffer(format).toString('utf8')
  } catch {
    return ''
  }
}

/** File managers offer copied files as a list of file:// addresses. */
function files() {
  const formats = generic.formats()
  const format = ['x-special/gnome-copied-files', 'text/uri-list'].find((name) => formats.includes(name))
  if (!format) return []
  const paths = []
  for (const line of read(format).split(/\r?\n/)) {
    if (!line.startsWith('file://')) continue
    try {
      paths.push(fileURLToPath(line.trim()))
    } catch {
      // not a local file
    }
  }
  return paths
}

function writeFiles(paths) {
  const uris = paths.map((file) => pathToFileURL(file).href)
  try {
    clipboard.writeBuffer('x-special/gnome-copied-files', Buffer.from(`copy\n${uris.join('\n')}`))
    return true
  } catch {
    return false
  }
}

const autostartFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'peekboard.desktop')

module.exports = {
  windowOptions: { type: 'toolbar' },

  setup() {},

  // X11 has no "clipboard changed" message, so the content is fingerprinted now and then.
  watch(_win, on) {
    setInterval(() => on.poll(), 700)
  },
  changeToken: () => generic.signature(),

  clip: {
    ...generic.clip,
    // KDE's convention, which KeePassXC and others follow.
    isPrivate: () => generic.formats().includes('x-kde-passwordManagerHint') && read('x-kde-passwordManagerHint').trim() === 'secret',
    files,
    writeFiles,
  },

  activeWindow: () => (xdotool && xdotool('getactivewindow')) || null,
  isActive: (token) => Boolean(xdotool && token && xdotool('getactivewindow') === token),
  restore: (token) => Boolean(xdotool && token && (xdotool('windowactivate', '--sync', token), true)),
  modifiersReleased: async () => {
    await generic.sleep(120)
    return true
  },
  paste() {
    if (!xdotool) return Promise.resolve(false)
    return new Promise((resolve) => {
      execFile('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], (error) => resolve(!error))
    })
  },

  autostartOn: () => fs.existsSync(autostartFile()),
  setAutostart(on) {
    const file = autostartFile()
    if (!on) return fs.rmSync(file, { force: true })
    // An AppImage is mounted somewhere new on every run; APPIMAGE is the file itself.
    const target = process.env.APPIMAGE || process.execPath
    const exec = app.isPackaged ? `"${target}"` : `"${target}" "${app.getAppPath()}"`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(
      file,
      ['[Desktop Entry]', 'Type=Application', 'Name=Peekboard', 'Comment=Your clipboard, with a face', `Exec=${exec}`, 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n'),
    )
  },

  dispose() {},
}
