'use strict'

// Install and uninstall, done by the app itself:
//   "Peekboard.exe" --install     copy to the user's Programs folder, add shortcuts,
//                                        start with Windows, list under Installed apps
//   "Peekboard.exe" --uninstall   undo all of that
// Everything is per user, so no administrator prompt is needed.

const { app, dialog, shell } = require('electron')
const { execFileSync, spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const NAME = 'Peekboard'
const EXE = `${NAME}.exe`
const APP_ID = 'com.peekboard.app'
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const APPROVED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Peekboard'

const installDir = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', NAME)
const installedExe = () => path.join(installDir(), EXE)
const iconFile = () => path.join(installDir(), 'resources', 'app', 'build', 'icon.ico')
const shortcuts = () => [
  path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${NAME}.lnk`),
  path.join(app.getPath('desktop'), `${NAME}.lnk`),
]

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

function reg(...args) {
  try {
    execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** Close every running copy of the installed app except this process and its helpers. */
function stopInstalledApp() {
  const script =
    `Get-CimInstance Win32_Process -Filter "Name='${EXE}'" | ` +
    `Where-Object { $_.ExecutablePath -eq '${installedExe().replace(/'/g, "''")}' -and ` +
    `$_.ProcessId -ne ${process.pid} -and $_.ParentProcessId -ne ${process.pid} } | ` +
    `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: 'ignore' })
  } catch {
    // Nothing was running, or it could not be stopped; the copy below will say so.
  }
}

function folderSizeKb(dir) {
  let bytes = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) bytes += fs.statSync(path.join(entry.parentPath || entry.path, entry.name)).size
  }
  return Math.round(bytes / 1024)
}

function install() {
  const source = path.dirname(process.execPath)
  const target = installDir()
  try {
    if (!same(source, target)) {
      stopInstalledApp()
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
      fs.mkdirSync(target, { recursive: true })
      // Electron reads inside .asar archives as if they were folders. Here they are just files.
      process.noAsar = true
      fs.cpSync(source, target, { recursive: true, force: true })
      process.noAsar = false
    }

    for (const link of shortcuts()) {
      shell.writeShortcutLink(link, fs.existsSync(link) ? 'replace' : 'create', {
        target: installedExe(),
        cwd: target,
        description: 'A tiny mascot that keeps your last copies until the PC restarts',
        icon: iconFile(),
        iconIndex: 0,
        appUserModelId: APP_ID,
      })
    }

    // Start with Windows.
    reg('add', RUN_KEY, '/v', NAME, '/t', 'REG_SZ', '/d', `"${installedExe()}"`, '/f')
    reg('delete', APPROVED_KEY, '/v', NAME, '/f')

    // Settings > Apps > Installed apps.
    const entry = (name, type, value) => reg('add', UNINSTALL_KEY, '/v', name, '/t', type, '/d', String(value), '/f')
    entry('DisplayName', 'REG_SZ', NAME)
    entry('DisplayVersion', 'REG_SZ', app.getVersion())
    entry('Publisher', 'REG_SZ', NAME)
    entry('DisplayIcon', 'REG_SZ', iconFile())
    entry('InstallLocation', 'REG_SZ', target)
    entry('UninstallString', 'REG_SZ', `"${installedExe()}" --uninstall`)
    entry('NoModify', 'REG_DWORD', 1)
    entry('NoRepair', 'REG_DWORD', 1)
    entry('EstimatedSize', 'REG_DWORD', folderSizeKb(target))

    spawn(installedExe(), [], { detached: true, stdio: 'ignore', cwd: target }).unref()
    if (!process.argv.includes('--quiet')) {
      dialog.showMessageBoxSync({
        type: 'info',
        title: `${NAME} Setup`,
        message: `${NAME} is installed and running.`,
        detail:
          'It starts with Windows and lives in the notification area, next to the clock.\n\n' +
          'Alt+Shift+V opens your clipboard.\n' +
          'To keep its icon always visible, drag it out of the ^ menu onto the taskbar.',
        buttons: ['Done'],
      })
    }
    app.exit(0)
  } catch (error) {
    dialog.showErrorBox(`${NAME} Setup`, `Setup could not finish.\n\n${error.message}`)
    app.exit(1)
  }
}

function uninstall() {
  const quiet = process.argv.includes('--quiet')
  if (!quiet) {
    const choice = dialog.showMessageBoxSync({
      type: 'question',
      title: `Uninstall ${NAME}`,
      message: `Remove ${NAME} from this PC?`,
      detail: 'The app, its shortcuts and its settings will be removed.',
      buttons: ['Uninstall', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
    })
    if (choice !== 0) return app.exit(0)
  }

  stopInstalledApp()
  for (const link of shortcuts()) fs.rmSync(link, { force: true })
  reg('delete', RUN_KEY, '/v', NAME, '/f')
  reg('delete', APPROVED_KEY, '/v', NAME, '/f')
  reg('delete', UNINSTALL_KEY, '/f')
  fs.rmSync(path.join(app.getPath('userData'), 'settings.json'), { force: true })

  // A program cannot delete its own folder while it runs, so a helper does it a moment later.
  // The settings folder goes the same way, because this process still has files open in it.
  const doomed = [installDir(), app.getPath('userData')].map((dir) => `rmdir /s /q "${dir}"`).join(' & ')
  spawn('cmd.exe', ['/d', '/s', '/c', `"ping -n 4 127.0.0.1 >nul & ${doomed}"`], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    windowsVerbatimArguments: true,
    cwd: os.tmpdir(),
  }).unref()
  app.exit(0)
}

module.exports = { install, uninstall, installDir, NAME }
