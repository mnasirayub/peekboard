'use strict'

// Takes the README screenshots of the real app, filled with made-up copies.
// It never reads the clipboard: capturing is switched off first. Run with: npm run shots

const { app, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const out = process.env.PEEKBOARD_SELFTEST
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function sampleImage() {
  const width = 160
  const height = 90
  const pixels = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      const sun = Math.hypot(x - 112, y - 34) < 16
      const hill = y > 58 + Math.sin(x / 17) * 9
      const [r, g, b] = sun ? [255, 178, 56] : hill ? [52, 66, 122] : [243, 227, 195]
      pixels[at] = b
      pixels[at + 1] = g
      pixels[at + 2] = r
      pixels[at + 3] = 255
    }
  }
  return nativeImage.createFromBitmap(pixels, { width, height }).toDataURL()
}

const text = (value) => ({ kind: 'text', key: 't:' + value, text: value, bytes: value.length * 2 })

module.exports = async function shots(api) {
  try {
    for (let i = 0; i < 100 && !(api.window() && api.window().isVisible()); i++) await sleep(50)
    api.freeze()
    await sleep(1500)
    const win = api.window()
    const history = api.history()
    history.clear()

    // Oldest first; the last one added is at the top of the list.
    const samples = [
      text('SELECT name, plan FROM accounts WHERE active = 1 ORDER BY created_at DESC'),
      text('#FFB238'),
      text('Meeting moved to Thursday at 3 pm. Bring the mockups.'),
      text('const queue = new History({ max: 15 })'),
      { kind: 'files', key: 'f:demo', paths: ['C:\\Users\\you\\Documents\\Q3-report.pdf', 'C:\\Users\\you\\Documents\\budget.xlsx', 'C:\\Users\\you\\Documents\\notes.txt'], bytes: 4_812_000 },
      { kind: 'image', key: 'i:demo', png: Buffer.alloc(0), width: 1920, height: 1080, bytes: 1_240_000, thumb: sampleImage() },
      text('https://github.com/mnasirayub/peekboard'),
    ]
    for (const sample of samples) {
      history.add(sample)
      await sleep(30) // so "just now" times differ a little
    }

    // Twice the pixels, on a transparent background.
    const cdp = win.webContents.debugger
    cdp.attach('1.3')
    await cdp.sendCommand('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
    const shot = async (name) => {
      const { width, height } = win.getContentBounds()
      await cdp.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
      await sleep(350)
      const { data } = await cdp.sendCommand('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(out, name), Buffer.from(data, 'base64'))
      await cdp.sendCommand('Emulation.clearDeviceMetricsOverride')
      console.log('wrote', name)
    }
    const press = async (keyCode) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
      await sleep(200)
    }

    api.openPanel()
    await sleep(900)
    await press('Down')
    await shot('panel.png')

    await press('M')
    for (let i = 0; i < 6; i++) await press('Right')
    await sleep(500)
    await shot('mascots.png')
    await press('Escape')
    api.closePanel(true)
  } catch (error) {
    console.error(error)
  } finally {
    api.history().clear()
    app.exit(0)
  }
}
