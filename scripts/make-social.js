'use strict'

// Renders the Instagram post and the README banner from their HTML to PNG.
// Run with: npm run social   (after "npm run icon" and "npm run shots")

const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const JOBS = [
  { page: 'social/instagram.html', width: 1080, height: 1350, out: 'social/peekboard-instagram.png' },
  { page: 'social/banner.html', width: 1280, height: 640, out: 'docs/banner.png' },
]

app.disableHardwareAcceleration()
// Without this, Chromium notices the window is not visible to anyone and stops painting it.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.whenReady().then(render).catch((error) => {
  console.error(error)
  app.exit(1)
})

async function render() {
  // A window has to be on show to be painted, so this one is shown far off the screen.
  const win = new BrowserWindow({ show: false, x: -2400, y: -2400, width: 400, height: 300, frame: false, skipTaskbar: true, webPreferences: { backgroundThrottling: false } })
  win.showInactive()
  const cdp = win.webContents.debugger
  cdp.attach('1.3')
  for (const { page, width, height, out } of JOBS) {
    if (!fs.existsSync(path.join(root, page))) continue // that page is not kept in this checkout
    await win.loadFile(path.join(root, page))
    // The page is laid out at its real size whatever the size of this PC's screen.
    // (Set after loading: Electron exits if this is sent before there is a page.)
    await cdp.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 400)))')
    const { data } = await cdp.sendCommand('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width, height, scale: 1 },
      captureBeyondViewport: true,
    })
    fs.writeFileSync(path.join(root, out), Buffer.from(data, 'base64'))
    console.log(`${out} written (${width} x ${height})`)
  }
  app.exit(0)
}
