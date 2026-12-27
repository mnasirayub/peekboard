'use strict'

// A short check that runs the same way on Windows, macOS and Linux, including on build
// servers: the app starts, shows the mascot, and the clipboard queue works.
// It never sends keys, so it is safe to run while the computer is in use.
// It does use the real clipboard, and puts its text back afterwards.  npm run smoke

const { app, clipboard, nativeImage } = require('electron')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const where = `${process.platform} ${process.arch}`
const failures = []
let total = 0

function check(name, ok, detail = '') {
  total++
  if (!ok) failures.push(name)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  // On GitHub Actions a failure also becomes an annotation on the run.
  if (!ok && process.env.GITHUB_ACTIONS) console.log(`::error title=Smoke test (${where})::${name} ${detail}`.replace(/\r?\n/g, ' '))
}

async function until(test, timeout = 6000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (await test()) return true
    await sleep(50)
  }
  return false
}

module.exports = async function smoke(api) {
  const saved = clipboard.readText()
  const guard = setTimeout(() => {
    check('finished within two minutes', false)
    finish()
  }, 120000)

  function finish() {
    clearTimeout(guard)
    try {
      clipboard.writeText(saved)
    } catch {}
    const summary = `${total - failures.length}/${total} passed on ${where}`
    console.log(`\n${summary}`)
    if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Smoke test (${where})::${summary}`)
    app.exit(failures.length ? 1 : 0)
  }

  try {
    const shown = await until(() => api.window() && api.window().isVisible(), 20000)
    check('the mascot window appears', shown)
    await sleep(2500)
    const win = api.window()
    const history = api.history()
    const texts = () => history.list().map((item) => item.text)

    const page = await win.webContents.executeJavaScript(
      `(() => { const m = document.getElementById('mascot'); const r = m.getBoundingClientRect(); const layer = m.shadowRoot.querySelector('.l'); return { scroll: scrollX + scrollY, left: r.left, top: r.top, character: m.getAttribute('character'), sheet: layer ? layer.style.backgroundImage : '', names: PeekMascot.characterNames().length } })()`,
    )
    check('the mascot is drawn from its sheet and sits inside the window', page.scroll === 0 && page.left >= 0 && page.top >= 0 && page.sheet.includes('-directions.webp'), JSON.stringify(page))
    check('every mascot is available', api.view().characters.length === 66, `${api.view().characters.length}`)
    check('the window does not take the keyboard', !win.isFocused())

    history.clear()
    let seen = true
    for (let i = 1; i <= 17 && seen; i++) {
      clipboard.writeText(`smoke copy ${i}`)
      seen = await until(() => texts()[0] === `smoke copy ${i}`)
    }
    check('copied text is noticed', seen, `top is ${texts()[0]}`)
    check('keeps only the newest 15', history.size === 15, `size ${history.size}`)
    check('newest first, oldest pushed out', texts()[0] === 'smoke copy 17' && texts()[14] === 'smoke copy 3', `${texts()[0]} .. ${texts()[14]}`)

    clipboard.writeText('smoke copy 9')
    await until(() => texts()[0] === 'smoke copy 9')
    check('copying the same thing again does not use a second slot', history.size === 15 && texts().filter((text) => text === 'smoke copy 9').length === 1)

    const pixels = Buffer.alloc(64 * 48 * 4, 180)
    clipboard.writeImage(nativeImage.createFromBitmap(pixels, { width: 64, height: 48 }))
    const image = await until(() => history.list()[0].kind === 'image')
    check('a copied image is kept with a thumbnail', image && history.list()[0].width === 64 && String(history.list()[0].thumb).startsWith('data:image/png'), history.list()[0].kind)

    api.openPanel()
    await sleep(900)
    const rows = await win.webContents.executeJavaScript('document.querySelectorAll("#list li").length')
    check('the panel opens and lists every item', api.view().mode === 'panel' && rows === history.size, `${api.view().mode}, ${rows} rows`)
    api.closePanel(false)
    await sleep(300)
    check('the panel closes again', api.view().mode === 'follow')
  } catch (error) {
    check('ran to the end', false, String(error && error.stack))
  }
  finish()
}
