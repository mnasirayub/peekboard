'use strict'

// End-to-end check of the running app. It uses the real clipboard, so it saves the text
// that was on it and puts that back at the end. Run with: npm run selftest

const { app, clipboard, nativeImage, screen } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const win32 = require('../src/main/win32')

const out = process.env.PEEKBOARD_SELFTEST
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

async function until(test, timeout = 4000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await test()) return true
    await sleep(40)
  }
  return false
}

module.exports = async function selftest(api) {
  const saved = clipboard.readText()
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'peekboard-test-'))
  try {
    await until(() => api.window() && api.window().isVisible())
    await sleep(4000)
    const metrics = () => {
      const all = app.getAppMetrics()
      const total = all.reduce((sum, p) => sum + p.memory.workingSetSize, 0)
      const cpu = all.reduce((sum, p) => sum + p.cpu.percentCPUUsage, 0)
      return `${Math.round(total / 1024)} MB, cpu ${cpu.toFixed(1)}%  [${all.map((p) => `${p.type}:${Math.round(p.memory.workingSetSize / 1024)}MB`).join(' ')}]`
    }
    metrics()
    await sleep(3000)
    console.log(`INFO  idle: ${metrics()}`)
    const history = api.history()
    const win = api.window()
    const texts = () => history.list().map((item) => item.text)
    const shot = async (name) => fs.writeFileSync(path.join(out, name), (await win.capturePage()).toPNG())

    // --- following the cursor
    // The mascot trails a moving mouse, so give it a moment to catch up before measuring.
    let cursor, pos, size, dx, dy
    await until(() => {
      cursor = screen.getCursorScreenPoint()
      ;({ pos, size } = api.view())
      dx = pos.x >= cursor.x ? pos.x - cursor.x : cursor.x - (pos.x + size)
      dy = pos.y >= cursor.y ? pos.y - cursor.y : cursor.y - (pos.y + size)
      return dx >= 0 && dx <= 40 && dy >= 0 && dy <= 80
    }, 5000)
    check('mascot rests a short gap from the cursor', dx >= 0 && dx <= 40 && dy >= 0 && dy <= 80, `gap ${Math.round(dx)},${Math.round(dy)}`)
    const area = screen.getDisplayNearestPoint(cursor).bounds
    check('mascot is fully on screen', pos.x >= area.x && pos.y >= area.y && pos.x + size <= area.x + area.width && pos.y + size <= area.y + area.height)
    check('mascot window does not take focus', !win.isFocused())
    const page = await win.webContents.executeJavaScript(`(() => { const m = document.getElementById('mascot'); const r = m.getBoundingClientRect(); const layer = m.shadowRoot.querySelector('.l'); return { scroll: scrollX + scrollY, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight, character: m.getAttribute('character'), sheet: layer ? layer.style.backgroundImage : '' } })()`)
    check('the page is not scrolled and the whole mascot is inside its window', page.scroll === 0 && page.left >= 0 && page.top >= 0 && page.right <= page.w + 12 && page.bottom <= page.h + 12, JSON.stringify(page))
    check('the mascot shown is the saved one, drawn from its painted sheet', page.character === api.view().character && page.sheet.includes(`${api.view().character}-directions.webp`), page.sheet)
    await shot('1-follow.png')

    // --- text, and the 15 slot queue
    history.clear()
    for (let i = 1; i <= 18; i++) {
      clipboard.writeText(`selftest copy ${i}`)
      await until(() => texts()[0] === `selftest copy ${i}`, 2000)
    }
    check('keeps only the newest 15', history.size === 15, `size ${history.size}`)
    check('newest first, oldest pushed out', texts()[0] === 'selftest copy 18' && texts()[14] === 'selftest copy 4', `${texts()[0]} .. ${texts()[14]}`)

    clipboard.writeText('selftest copy 10')
    await until(() => texts()[0] === 'selftest copy 10')
    check('copying the same thing again does not use a second slot', history.size === 15 && texts().filter((t) => t === 'selftest copy 10').length === 1)

    // --- over 100 MB is refused, just under is kept
    clipboard.writeText('x'.repeat(53 * 1024 * 1024))
    await sleep(1500)
    check('text over 100 MB is refused', texts()[0] === 'selftest copy 10', `top is ${String(texts()[0]).slice(0, 20)}`)
    clipboard.writeText('y'.repeat(40 * 1024 * 1024))
    const kept = await until(() => history.list()[0].text && history.list()[0].text.length === 40 * 1024 * 1024, 8000)
    check('80 MB of text is kept', kept)
    history.remove(history.list()[0].id)

    // --- images
    const pixels = Buffer.alloc(64 * 48 * 4, 200)
    clipboard.writeImage(nativeImage.createFromBitmap(pixels, { width: 64, height: 48 }))
    await until(() => history.list()[0].kind === 'image')
    const image = history.list()[0]
    check('an image is kept with a thumbnail', image.kind === 'image' && image.width === 64 && image.height === 48 && image.thumb.startsWith('data:image/png'))

    // --- files
    const small = path.join(tmp, 'small file.txt')
    fs.writeFileSync(small, 'hello')
    win32.writeFiles(0, [small])
    await until(() => history.list()[0].kind === 'files')
    const files = history.list()[0]
    check('copied files are kept by path', files.kind === 'files' && files.paths[0] === small && files.bytes === 5, JSON.stringify(files.paths))

    const big = path.join(tmp, 'big.bin')
    const handle = fs.openSync(big, 'w')
    fs.ftruncateSync(handle, 101 * 1024 * 1024)
    fs.closeSync(handle)
    win32.writeFiles(0, [big])
    await sleep(1200)
    check('a file over 100 MB is refused', history.list()[0] === files)

    // --- privacy marker used by password managers
    const before = history.size
    clipboard.writeBuffer('ExcludeClipboardContentFromMonitorProcessing', Buffer.from([0]))
    await sleep(600)
    check('content marked private is ignored', history.size === before)

    // --- the panel, and pasting into another window
    // The target is a separate program, as it is in real use.
    const child = spawn(process.execPath, [path.join(__dirname, 'selftest-target.js')], { stdio: ['ignore', 'pipe', 'ignore'] })
    let output = ''
    child.stdout.on('data', (data) => (output += data))
    await until(() => output.includes('READY'), 15000)
    const targetWindow = BigInt(output.match(/HWND:(\d+)/)[1])
    // Windows decides whether a new program may come to the front. If you are using the
    // PC while this runs, it may not, and then pasting would go into YOUR window. So the
    // keyboard checks only run when the test's own window really has the keyboard.
    const targetInFront = async () => {
      if (BigInt(win32.foreground()) !== targetWindow) win32.focus(targetWindow)
      await sleep(400)
      return BigInt(win32.foreground()) === targetWindow
    }
    if (await targetInFront()) {

    api.openPanel()
    await sleep(700)
    check('panel opens and takes the keyboard', api.view().mode === 'panel' && win.isFocused())
    const bounds = win.getBounds()
    const work = screen.getDisplayNearestPoint(cursor).workArea
    check('panel is fully inside the work area', bounds.x >= work.x && bounds.y >= work.y && bounds.x + bounds.width <= work.x + work.width && bounds.y + bounds.height <= work.y + work.height, JSON.stringify(bounds))
    const rows = await win.webContents.executeJavaScript('document.querySelectorAll("#list li").length')
    check('panel lists every item', rows === history.size, `${rows} rows`)
    await shot('2-panel.png')

    // keyboard: Down, Down, then Enter pastes the third item
    const third = history.list()[2]
    for (const keyCode of ['Down', 'Down', 'Enter']) {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
      await sleep(80)
    }
    const pasted = await until(() => output.includes('VALUE:' + third.text), 4000)
    check('arrow keys + Enter paste the chosen item into the other program', pasted, `wanted ${third.text}; target printed ${JSON.stringify(output.slice(-400))}; foreground is target: ${BigInt(win32.foreground()) === targetWindow}`)
    check('panel closes after pasting and the item moves to the front', api.view().mode === 'follow' && history.list()[0] === third)
    check('pasting did not create a duplicate', history.size === before)
    await shot('3-after-paste.png')

    // Escape closes and hands the keyboard back
    if (await targetInFront()) {
    api.openPanel()
    await sleep(400)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await sleep(500)
    check('Escape closes the panel and returns the keyboard', api.view().mode === 'follow' && BigInt(win32.foreground()) === targetWindow)
    }
    } else {
      console.log('SKIP  panel, paste and Escape checks: the test window could not come to the front (the PC is in use)')
    }

    // Delete removes the selected row
    api.openPanel()
    await sleep(400)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Delete' })
    await sleep(300)
    check('Delete removes the selected item', history.size === before - 1)
    api.closePanel(true)
    child.kill()

    // --- choosing a mascot: M, try the next one on, Enter keeps it
    const original = api.view().character
    const expected = api.view().characters[(api.view().characters.indexOf(original) + 1) % api.view().characters.length]
    api.openPanel()
    await sleep(400)
    const press = async (keyCode) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
      await sleep(150)
    }
    await press('M')
    await press('Right')
    const worn = await win.webContents.executeJavaScript('document.getElementById("mascot").getAttribute("character")')
    check('the mascot tries a character on while you browse', worn === expected, `${worn}, expected ${expected}`)
    await shot('4-mascots.png')
    await press('Enter')
    await sleep(300)
    check('Enter makes it the default, and it is saved', api.view().character === expected && JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')).character === expected, api.view().character)
    await win.webContents.executeJavaScript(`clip.send('character', ${JSON.stringify(original)})`)
    await sleep(300)
    check('the original mascot is put back', api.view().character === original)
    api.closePanel(true)

    // --- nothing on disk
    const userData = app.getPath('userData')
    const needle = Buffer.from('selftest copy')
    const wide = Buffer.from('selftest copy', 'utf16le')
    let leaked = ''
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else {
          try {
            const data = fs.readFileSync(full)
            if (data.includes(needle) || data.includes(wide)) leaked = full
          } catch {}
        }
      }
    }
    walk(userData)
    check('no copied text anywhere in the app data folder', !leaked, leaked || userData)

    console.log(`INFO  after the run: ${metrics()}`)
  } catch (error) {
    check('selftest ran to the end', false, error.stack)
  } finally {
    clipboard.writeText(saved)
    fs.rmSync(tmp, { recursive: true, force: true })
    const failed = results.filter((ok) => !ok).length
    console.log(`\n${results.length - failed}/${results.length} passed`)
    app.exit(failed ? 1 : 0)
  }
}
