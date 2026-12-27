'use strict'

const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, nativeImage, session } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')

const { History } = require('./history')
const { place, ease, gazePoint, fitInside } = require('./follow')
const { describe } = require('./describe')

// ---------------------------------------------------------------------------
// Layout shared with the page (src/renderer/style.css uses the same numbers).
// The mascot sits at the same spot inside the window in both modes, so opening the
// panel grows the window around it instead of making it jump.
// ---------------------------------------------------------------------------
const MASCOT_X = 24 // left edge of the mascot inside the window
const MASCOT_Y = 30 // top edge; the room above is for the little status pill
const FOLLOW_MARGIN = { right: 24, bottom: 30 }
const PANEL_WIDTH = 380
const GAP = 24 // px between the cursor and the mascot
const SIZES = { small: 44, medium: 56, large: 72 }

const DEFAULTS = {
  character: 'tv',
  size: 'medium',
  showMascot: true,
  maxItems: 15,
  hotkeys: { panel: 'Alt+Shift+V', mascot: 'Alt+Shift+M' },
}

const APP_ID = 'com.peekboard.app'
// The name of the entry under Windows' "Run" key. The uninstaller removes the same name.
const LOGIN_NAME = 'Peekboard'

const DEBUG = !app.isPackaged && Boolean(process.env.PEEKBOARD_DEBUG)
const log = (...args) => DEBUG && console.log('[peekboard]', ...args)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// A 100 px window does not need a GPU process; without one the app is much smaller in memory.
app.disableHardwareAcceleration()
// The window is always on top, so it must never be treated as covered and paused.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.commandLine.appendSwitch('disable-http-cache')

app.setAppUserModelId(APP_ID)

// Setup and removal are the app's own job: see install.js.
const setupFlag = app.isPackaged && process.argv.find((arg) => arg === '--install' || arg === '--uninstall')

if (setupFlag) {
  app.whenReady().then(() => require('./install')[setupFlag.slice(2)]())
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => openPanel())
  app.whenReady().then(start)
}

// ---------------------------------------------------------------------------
// State. `history` is the only place copied content lives, and it is never saved.
// ---------------------------------------------------------------------------
let win32
let clip
let win
let hwnd = 0n
let tray
let settings = { ...DEFAULTS }
let history = new History()
let characters = ['tv']
let painted = new Set() // characters that have sprite sheets in vendor/mascots/sm
let paused = false
let activeHotkeys = {}

let mode = 'follow' // or 'panel'
let pos = null // top-left of the mascot on screen, in DIPs (not rounded)
let target = null
let timer = null
let lastTick = 0
let lastMoveAt = 0
let lastCursor = null
let lastBounds = null
let lastGaze = ''
let panelHeight = 240
let previousWindow = 0n
let openedAt = 0

const mascotSize = () => SIZES[settings.size] || SIZES.medium

// ---------------------------------------------------------------------------
// Settings: preferences only. Nothing that was copied is ever written here.
// ---------------------------------------------------------------------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
    settings = { ...DEFAULTS, ...saved, hotkeys: { ...DEFAULTS.hotkeys, ...(saved.hotkeys || {}) } }
  } catch {
    settings = { ...DEFAULTS, hotkeys: { ...DEFAULTS.hotkeys } }
  }
  if (!SIZES[settings.size]) settings.size = DEFAULTS.size
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
  } catch (error) {
    log('could not save settings', error.message)
  }
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------
function start() {
  win32 = require('./win32')
  clip = require('./clipboard')
  loadSettings()
  history = new History({ max: settings.maxItems })
  ensureAutostart()

  // The page's session lives in memory only: no cache, cookies or storage on disk.
  const memory = session.fromPartition('peekboard-memory')
  memory.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  win = new BrowserWindow({
    width: MASCOT_X + mascotSize() + FOLLOW_MARGIN.right,
    height: MASCOT_Y + mascotSize() + FOLLOW_MARGIN.bottom,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    type: 'toolbar', // keeps it out of Alt+Tab
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      session: memory,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
      devTools: DEBUG,
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setIgnoreMouseEvents(true)
  win.setMenu(null)
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.on('blur', () => {
    // Clicking anywhere else closes the panel. Focus can flicker while it opens.
    if (mode === 'panel' && Date.now() - openedAt > 250) closePanel(false)
  })
  win.on('closed', () => app.quit())
  hwnd = win32.hwndOf(win.getNativeWindowHandle())

  wireIpc()
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))

  screen.on('display-metrics-changed', () => (target = null))
  screen.on('display-removed', () => (target = null))
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    win32.unlisten(hwnd)
    history.clear()
  })
}

/** Characters with a pair of sprite sheets: <name>-directions.webp and <name>-reactions.webp. */
function paintedCharacters() {
  try {
    const files = new Set(fs.readdirSync(path.join(__dirname, '..', '..', 'vendor', 'mascots', 'sm')))
    const names = [...files].filter((file) => file.endsWith('-directions.webp')).map((file) => file.slice(0, -'-directions.webp'.length))
    return new Set(names.filter((name) => files.has(`${name}-reactions.webp`)))
  } catch {
    return new Set()
  }
}

function wireIpc() {
  const on = (channel, handler) =>
    ipcMain.on(channel, (event, ...args) => {
      // A message can still arrive while the app is closing and the window is already gone.
      if (win && !win.isDestroyed() && event.sender === win.webContents) handler(...args)
    })

  on('ready', (names) => {
    const drawn = Array.isArray(names) ? names.filter((name) => typeof name === 'string') : []
    painted = paintedCharacters()
    characters = [...new Set([...painted, ...drawn])].sort()
    characters = [DEFAULTS.character, ...characters.filter((name) => name !== DEFAULTS.character)]
    if (!characters.includes(settings.character)) settings.character = characters.includes(DEFAULTS.character) ? DEFAULTS.character : characters[0]
    registerHotkeys()
    buildTray()
    pushState()
    watchClipboard()
    if (settings.showMascot) showMascot()
    log('ready', { characters: characters.length, hotkeys: activeHotkeys })
  })
  on('icon', (dataUrl) => setTrayIcon(dataUrl))
  on('panel-size', (height) => {
    if (!Number.isFinite(height)) return
    panelHeight = Math.max(120, Math.min(900, Math.ceil(height)))
    if (mode === 'panel') applyPanelBounds()
  })
  on('use', (id, paste) => useItem(id, paste !== false))
  on('remove', (id) => {
    if (history.remove(id)) pushState()
  })
  on('clear', () => clearHistory())
  on('character', (name) => setCharacter(name))
  on('close', () => closePanel(true))
}

// ---------------------------------------------------------------------------
// Talking to the page
// ---------------------------------------------------------------------------
function pushState() {
  if (!win || win.isDestroyed()) return
  win.webContents.send('state', {
    mode,
    size: mascotSize(),
    character: settings.character,
    painted: painted.has(settings.character),
    characters: characters.map((name) => ({ name, painted: painted.has(name) })),
    max: history.max,
    paused,
    hotkey: activeHotkeys.panel || '',
    items: history.list().map(describe),
  })
}

/** Make a character the user's default. It is saved, so it is the one that comes back next time. */
function setCharacter(name) {
  if (!characters.includes(name) || name === settings.character) return
  settings.character = name
  saveSettings()
  pushState()
  buildTray()
}

function notify(text, reaction, tone = 'ok') {
  if (win && !win.isDestroyed()) win.webContents.send('notify', { text, reaction, tone })
}

// ---------------------------------------------------------------------------
// Following the cursor
// ---------------------------------------------------------------------------
function followBounds() {
  return {
    x: Math.round(pos.x) - MASCOT_X,
    y: Math.round(pos.y) - MASCOT_Y,
    width: MASCOT_X + mascotSize() + FOLLOW_MARGIN.right,
    height: MASCOT_Y + mascotSize() + FOLLOW_MARGIN.bottom,
  }
}

function applyBounds(bounds) {
  if (
    lastBounds &&
    lastBounds.x === bounds.x &&
    lastBounds.y === bounds.y &&
    lastBounds.width === bounds.width &&
    lastBounds.height === bounds.height
  ) {
    return
  }
  lastBounds = bounds
  // Always with a size: moving by position alone lets the window drift on scaled displays.
  win.setBounds(bounds, false)
}

function placeFor(cursor) {
  const area = screen.getDisplayNearestPoint(cursor).bounds
  return place(cursor, area, { size: mascotSize(), gap: GAP, lead: MASCOT_Y, prev: target })
}

function tick() {
  timer = null
  if (!win || win.isDestroyed()) return
  if (mode === 'follow' && !settings.showMascot) return

  const now = performance.now()
  const dt = now - lastTick
  lastTick = now

  const cursor = screen.getCursorScreenPoint()
  const moved = !lastCursor || cursor.x !== lastCursor.x || cursor.y !== lastCursor.y
  if (moved) {
    lastCursor = cursor
    lastMoveAt = now
  }

  let settled = true
  if (mode === 'follow') {
    if (moved || !target) target = placeFor(cursor)
    pos = ease(pos, target, dt)
    settled = pos.x === target.x && pos.y === target.y
    applyBounds(followBounds())
  }

  // Tell the mascot where the cursor is, in the page's own coordinates.
  const size = mascotSize()
  const origin = lastBounds || win.getBounds()
  const gaze = gazePoint({ x: pos.x + size / 2, y: pos.y + size / 2 }, cursor)
  const message = `${gaze.x - origin.x},${gaze.y - origin.y}`
  if (moved && message !== lastGaze) {
    lastGaze = message
    win.webContents.send('gaze', gaze.x - origin.x, gaze.y - origin.y)
  }

  // Full speed while something is moving, a slow heartbeat while the mouse rests.
  const busy = !settled || now - lastMoveAt < 400
  timer = setTimeout(tick, busy ? 16 : 80)
}

function run() {
  if (timer) return
  lastTick = performance.now()
  timer = setTimeout(tick, 0)
}

function showMascot() {
  const cursor = screen.getCursorScreenPoint()
  target = placeFor(cursor)
  pos = { x: target.x, y: target.y }
  lastBounds = null
  applyBounds(followBounds())
  win.setIgnoreMouseEvents(true)
  win.showInactive()
  win.setAlwaysOnTop(true, 'screen-saver')
  run()
}

function setMascotVisible(visible) {
  settings.showMascot = visible
  saveSettings()
  if (mode === 'follow') {
    if (visible) showMascot()
    else win.hide()
  }
  buildTray()
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------
function applyPanelBounds() {
  const wanted = {
    x: Math.round(pos.x) - MASCOT_X,
    y: Math.round(pos.y) - MASCOT_Y,
    width: PANEL_WIDTH,
    height: panelHeight,
  }
  const area = screen.getDisplayNearestPoint({ x: Math.round(pos.x), y: Math.round(pos.y) }).workArea
  const bounds = fitInside(wanted, area)
  // If the panel had to slide to fit the screen, the mascot went with it.
  pos = { x: bounds.x + MASCOT_X, y: bounds.y + MASCOT_Y }
  applyBounds(bounds)
}

function openPanel() {
  if (!win || win.isDestroyed() || mode === 'panel') return
  const front = BigInt(win32.foreground())
  previousWindow = front === hwnd ? 0n : front

  if (!pos || !settings.showMascot) {
    target = placeFor(screen.getCursorScreenPoint())
    pos = { x: target.x, y: target.y }
  }
  mode = 'panel'
  openedAt = Date.now()
  lastBounds = null
  applyPanelBounds()
  win.setIgnoreMouseEvents(false)
  pushState()
  win.show()
  win.focus()
  win.webContents.focus()
  win.setAlwaysOnTop(true, 'screen-saver')
  run()
  log('panel opened', { focused: win.isFocused() })
}

function closePanel(giveFocusBack) {
  if (mode !== 'panel') return
  mode = 'follow'
  win.setIgnoreMouseEvents(true)
  pushState()
  if (giveFocusBack && !win32.focus(previousWindow)) win.blur()
  if (settings.showMascot) {
    target = null
    lastBounds = null
    applyBounds(followBounds())
    run()
  } else {
    win.hide()
  }
  log('panel closed')
}

function togglePanel() {
  if (mode === 'panel') closePanel(true)
  else openPanel()
}

// ---------------------------------------------------------------------------
// The clipboard
// ---------------------------------------------------------------------------
let lastSequence = -1
let checking = false
let checkTimer = null
let firstCheck = true
let frozen = false // development only: the screenshot script stops all capturing

function watchClipboard() {
  win32.listen(hwnd)
  win.hookWindowMessage(win32.WM_CLIPBOARDUPDATE, () => scheduleCheck())
  // Windows tells us about every change; this slow poll only covers a missed message.
  setInterval(checkClipboard, 2000)
  checkClipboard()
}

function scheduleCheck() {
  // Programs often put several formats on the clipboard one after another.
  clearTimeout(checkTimer)
  checkTimer = setTimeout(checkClipboard, 70)
}

async function checkClipboard() {
  if (checking) return
  const sequence = win32.sequence()
  if (sequence === lastSequence) return
  lastSequence = sequence
  const quiet = firstCheck
  firstCheck = false
  if (paused || frozen) return

  checking = true
  try {
    const result = await clip.capture()
    if (win32.sequence() !== sequence) return // changed again while we were reading
    if (!result) return
    if (result.skip === 'too-big') {
      log('skipped: over 100 MB')
      if (!quiet) notify('Over 100 MB', 'dizzy', 'warn')
      return
    }
    if (result.skip) return log('skipped:', result.skip)

    const added = history.add(result.item)
    if (!added.added) return
    log('kept', result.item.kind, result.item.bytes, 'bytes;', history.size, 'in queue; evicted', added.evicted.length)
    pushState()
    if (!quiet) notify(`${history.size}/${history.max}`, 'sparkle')
  } catch (error) {
    log('capture failed', error)
  } finally {
    checking = false
    if (win32.sequence() !== lastSequence) scheduleCheck()
  }
}

async function useItem(id, paste) {
  const item = history.get(id)
  if (!item) return
  const result = clip.write(item, hwnd)
  // Our own write must not come back in as a new copy.
  lastSequence = win32.sequence()
  if (!result.ok) {
    notify(result.reason === 'missing' ? 'File is gone' : 'Clipboard busy', 'dizzy', 'warn')
    return
  }
  history.touch(id)

  const destination = previousWindow
  closePanel(true)
  notify(paste && destination ? 'Pasted' : 'Copied', 'heart')
  if (!paste || !destination) return

  // Windows hands the keyboard back a moment after it is asked to. Ctrl+V is only typed
  // once the window we came from really has it again, so it can never land elsewhere.
  let back = false
  for (let waited = 0; waited < 600 && !back; waited += 15) {
    back = BigInt(win32.foreground()) === destination
    if (!back) await sleep(15)
  }
  const released = await win32.modifiersReleased()
  // Being the foreground window is not yet having the caret back in the text box: give
  // the other program a moment to finish taking the keyboard.
  await sleep(120)
  const sent = back && released && BigInt(win32.foreground()) === destination && win32.sendPaste()
  log('paste', item.kind, { back, released, sent })
}

function clearHistory() {
  if (!history.size) return
  history.clear()
  pushState()
  notify('Cleared', 'surprised')
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts and the tray
// ---------------------------------------------------------------------------
function registerHotkeys() {
  globalShortcut.unregisterAll()
  activeHotkeys = {}
  const actions = { panel: togglePanel, mascot: () => setMascotVisible(!settings.showMascot) }
  for (const [name, action] of Object.entries(actions)) {
    const accelerator = settings.hotkeys[name]
    if (!accelerator) continue
    try {
      if (globalShortcut.register(accelerator, action)) activeHotkeys[name] = accelerator
      else log('shortcut is taken by another program:', accelerator)
    } catch (error) {
      log('bad shortcut in settings.json:', accelerator, error.message)
    }
  }
}

function setTrayIcon(dataUrl) {
  if (!tray || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png')) return
  const source = nativeImage.createFromDataURL(dataUrl)
  if (source.isEmpty()) return
  const icon = nativeImage.createEmpty()
  for (const scaleFactor of [1, 1.25, 1.5, 2, 3]) {
    const px = Math.round(16 * scaleFactor)
    icon.addRepresentation({
      scaleFactor,
      width: px,
      height: px,
      buffer: source.resize({ width: px, height: px, quality: 'best' }).toPNG(),
    })
  }
  tray.setImage(icon)
}

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const APPROVED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'

function reg(...args) {
  try {
    execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const autostartOn = () => reg('query', RUN_KEY, '/v', LOGIN_NAME)

function setAutostart(on) {
  if (!on) return reg('delete', RUN_KEY, '/v', LOGIN_NAME, '/f')
  // Quoted, because the path has spaces. Unpackaged, "the app" is electron.exe plus this folder.
  const command = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`
  reg('delete', APPROVED_KEY, '/v', LOGIN_NAME, '/f') // forget an earlier "disabled" in Task Manager
  return reg('add', RUN_KEY, '/v', LOGIN_NAME, '/t', 'REG_SZ', '/d', command, '/f')
}

/**
 * The installed app starts with Windows from its first run. The choice is recorded, so
 * turning it off in the tray stays off. A copy run from source never signs itself up.
 */
function ensureAutostart() {
  if (!app.isPackaged || settings.autostartDecided) return
  setAutostart(true)
  settings.autostartDecided = true
  saveSettings()
}

function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createEmpty())
    tray.on('click', () => togglePanel())
  }
  const hotkey = activeHotkeys.panel
  tray.setToolTip(`Peekboard${hotkey ? ` (${hotkey})` : ''}${paused ? ' - paused' : ''}`)

  const radio = (label, checked, click) => ({ label, type: 'radio', checked, click })
  const pick = (key, value) => () => {
    settings[key] = value
    saveSettings()
    if (key === 'maxItems') history.setMax(value)
    target = null
    lastBounds = null
    pushState()
    if (mode === 'follow' && settings.showMascot && pos) applyBounds(followBounds())
    buildTray()
  }

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open clipboard', accelerator: hotkey, click: () => openPanel() },
      { type: 'separator' },
      {
        label: 'Pause copying',
        type: 'checkbox',
        checked: paused,
        click: (item) => {
          paused = item.checked
          pushState()
          buildTray()
        },
      },
      { label: 'Clear everything', click: () => clearHistory() },
      { type: 'separator' },
      {
        label: 'Show mascot',
        type: 'checkbox',
        checked: settings.showMascot,
        accelerator: activeHotkeys.mascot,
        click: (item) => setMascotVisible(item.checked),
      },
      {
        label: 'Character',
        submenu: characters.map((name) =>
          radio(name[0].toUpperCase() + name.slice(1), settings.character === name, () => setCharacter(name)),
        ),
      },
      {
        label: 'Size',
        submenu: Object.keys(SIZES).map((name) =>
          radio(name[0].toUpperCase() + name.slice(1), settings.size === name, pick('size', name)),
        ),
      },
      {
        label: 'Keep',
        submenu: [10, 15].map((count) => radio(`Last ${count} copies`, history.max === count, pick('maxItems', count))),
      },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: autostartOn(),
        click: (item) => {
          setAutostart(item.checked)
          settings.autostartDecided = true
          saveSettings()
        },
      },
      { label: 'Quit', click: () => app.quit() },
    ]),
  )
}

// ---------------------------------------------------------------------------
// Development only: `npm run selftest` drives the real app end to end.
// ---------------------------------------------------------------------------
if (!app.isPackaged && process.env.PEEKBOARD_SELFTEST) {
  app.whenReady().then(() =>
    require(process.env.PEEKBOARD_SELFTEST_MODE === 'shots' ? '../../scripts/make-shots' : '../../scripts/selftest')({
      freeze: () => (frozen = true),
      history: () => history,
      window: () => win,
      view: () => ({ mode, pos, panelHeight, hotkeys: activeHotkeys, size: mascotSize(), character: settings.character, characters }),
      openPanel,
      closePanel,
      useItem,
    }),
  )
}
