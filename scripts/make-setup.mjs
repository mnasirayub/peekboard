// Turns release/win-unpacked into release/Peekboard-Setup/ (and a .zip of it):
//   Setup.cmd   double-click to install
//   app/        the app itself; Setup.cmd asks it to install itself
import { cp, rm, writeFile, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const release = fileURLToPath(new URL('../release', import.meta.url))
const setup = path.join(release, 'Peekboard-Setup')
const zip = path.join(release, 'Peekboard-Setup.zip')

await rm(setup, { recursive: true, force: true })
await rm(zip, { force: true })
await mkdir(setup, { recursive: true })
await cp(path.join(release, 'win-unpacked'), path.join(setup, 'app'), { recursive: true })
// Electron's placeholder app; ours is in resources/app.
await rm(path.join(setup, 'app', 'resources', 'default_app.asar'), { force: true })

await writeFile(
  path.join(setup, 'Setup.cmd'),
  ['@echo off', 'rem Installs Peekboard for the current user. No administrator rights needed.', 'start "" "%~dp0app\\Peekboard.exe" --install', ''].join('\r\n'),
)
await writeFile(
  path.join(setup, 'READ ME.txt'),
  [
    'Peekboard',
    '',
    'Double-click Setup.cmd to install. It copies the app to your user Programs folder,',
    'adds Start menu and desktop shortcuts, and starts it with Windows.',
    '',
    'Open the clipboard: Alt+Shift+V.  Show or hide the mascot: Alt+Shift+M.',
    'Uninstall: Settings > Apps > Installed apps > Peekboard.',
    '',
  ].join('\r\n'),
)

// Windows ships bsdtar, which writes .zip when asked to.
execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-cf', zip, '-C', release, 'Peekboard-Setup'], { stdio: 'inherit' })
console.log(`\nSetup folder: ${setup}\nSetup zip:    ${zip}`)
