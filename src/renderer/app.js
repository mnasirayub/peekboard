'use strict'

/* global clip, PeekMascot */

const mascot = document.getElementById('mascot')
const pill = document.getElementById('pill')
const card = document.getElementById('card')
const list = document.getElementById('list')
const empty = document.getElementById('empty')
const count = document.getElementById('count')
const clearButton = document.getElementById('clear')
const pickButton = document.getElementById('pick')
const chars = document.getElementById('chars')

const ICONS = {
  text: '<svg viewBox="0 0 16 16"><path d="M3 4h10M3 8h10M3 12h6"/></svg>',
  files: '<svg viewBox="0 0 16 16"><path d="M4 1.5h5l3 3v10H4zM9 1.5v3h3"/></svg>',
  image: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="m2.5 11 3.5-3.5 3 3 2-2 2.5 2.5"/></svg>',
}

// The 600 px sheets: plenty for a mascot this size, and a third of the memory of the full ones.
const SHEETS = '../../vendor/mascots/sm'
// The mascot's box inside the window. src/main/main.js and style.css use the same numbers.
const MASCOT_X = 24
const MASCOT_Y = 30
// A painted character fills only the middle of its sprite cell, so its element is drawn
// larger and shifted until the artwork sits on the box.
const ART = { scale: 1.6, centreX: 0.52, centreY: 0.43 }

let state = { mode: 'follow', size: 56, character: '', painted: false, max: 15, items: [], paused: false, hotkey: '' }
let selected = 0
let view = 'items' // or 'mascots'
let trying = 0 // index of the mascot being tried on
let pillTimer = 0

// --- Where the mascot looks ------------------------------------------------
// peek-mascot follows `pointermove` on the window. The real pointer is rarely over this
// little window, so the main process reports the cursor and it is replayed here. Real
// pointer events are kept away from the mascot so the two do not fight.
for (const type of ['pointermove', 'pointerleave']) {
  window.addEventListener(type, (event) => event.isTrusted && event.stopImmediatePropagation(), true)
}
clip.on('gaze', (x, y) => {
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }))
})

// --- Status pill and reactions ----------------------------------------------
clip.on('notify', ({ text, reaction, tone }) => {
  if (reaction) mascot.react(reaction, 1000)
  pill.textContent = text
  pill.className = tone === 'warn' ? 'show warn' : 'show'
  clearTimeout(pillTimer)
  pillTimer = setTimeout(() => (pill.className = tone === 'warn' ? 'warn' : ''), 1500)
})

// --- Tray icon: the current character's face ---------------------------------
function sendIcon(name, painted) {
  const image = new Image()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const done = () => clip.send('icon', canvas.toDataURL('image/png'))

  if (painted) {
    // The middle cell of the 3x3 sheet faces the viewer; take the artwork out of it.
    image.onload = () => {
      const cell = image.naturalWidth / 3
      canvas.getContext('2d').drawImage(image, cell * 1.2, cell * 1.08, cell * 0.64, cell * 0.64, 0, 0, 96, 96)
      done()
    }
    image.src = `${SHEETS}/${name}-directions.webp`
    return
  }

  const hidden = '<style>.ec,.ez,.mh,.mo,.heart,.spark,.zzz{display:none}</style>'
  const svg = PeekMascot.renderSvg(PeekMascot.getCharacter(name))
    .replace('<svg ', '<svg width="120" height="120" ')
    .replace('>', '>' + hidden)
  image.onload = () => {
    // Crop to the head: the shoulders are lost at 16 px anyway.
    canvas.getContext('2d').drawImage(image, 8, 4, 104, 104, 0, 0, 96, 96)
    done()
  }
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

// --- The list ---------------------------------------------------------------
function ago(at) {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds / 3600)}h ago`
}

function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function row(item, index) {
  const li = element('li')
  li.id = `item-${item.id}`
  li.setAttribute('role', 'option')
  li.dataset.id = item.id

  li.append(element('span', 'slot', index < 9 ? String(index + 1) : '·'))

  const kind = element('span', 'kind')
  if (item.kind === 'image' && item.thumb) {
    const img = new Image()
    img.src = item.thumb
    img.alt = ''
    kind.append(img)
  } else {
    kind.innerHTML = ICONS[item.kind] || ICONS.text
  }
  li.append(kind)

  const what = element('span', 'what')
  what.append(element('b', '', item.title), element('small', '', `${item.meta} · ${ago(item.at)}`))
  li.append(what)

  const drop = element('button', 'drop', '×')
  drop.type = 'button'
  drop.tabIndex = -1
  drop.title = 'Remove (Delete)'
  drop.setAttribute('aria-label', `Remove ${item.title}`)
  li.append(drop)
  return li
}

function select(index, scroll = true) {
  const rows = list.children
  if (!rows.length) {
    selected = 0
    list.removeAttribute('aria-activedescendant')
    return
  }
  selected = (index + rows.length) % rows.length
  for (let i = 0; i < rows.length; i++) rows[i].setAttribute('aria-selected', String(i === selected))
  list.setAttribute('aria-activedescendant', rows[selected].id)
  // Scroll the list only. scrollIntoView would also scroll the page, and in the small
  // follow window that pushes the mascot half out of view.
  if (scroll && state.mode === 'panel') {
    const row = rows[selected]
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight
  }
}

function render() {
  const { items, max, paused } = state
  list.replaceChildren(...items.map(row))
  empty.hidden = items.length > 0
  clearButton.hidden = items.length === 0
  count.textContent = `${items.length} of ${max}${paused ? ' · paused' : ''} · gone on restart`
  select(Math.min(selected, Math.max(0, items.length - 1)))
}

function reportHeight() {
  // Top of the card + the card + room for its shadow.
  clip.send('panel-size', card.offsetTop + card.offsetHeight + 18)
}

/** Show a character on the mascot. Used for the saved one and for trying others on. */
function wear(name, painted) {
  const size = painted ? Math.round(state.size * ART.scale) : state.size
  mascot.style.left = `${Math.round(MASCOT_X + state.size / 2 - size * (painted ? ART.centreX : 0.5))}px`
  mascot.style.top = `${Math.round(MASCOT_Y + state.size / 2 - size * (painted ? ART.centreY : 0.5))}px`
  if (painted) mascot.setAttribute('sheets', SHEETS)
  else mascot.removeAttribute('sheets')
  mascot.setAttribute('size', size)
  mascot.setAttribute('character', name)
}

// --- Choosing a mascot --------------------------------------------------------
function renderMascots() {
  const all = state.characters || []
  chars.replaceChildren(
    ...all.map(({ name }, index) => {
      const li = element('li', name === state.character ? 'current' : '', name.replace(/-/g, ' '))
      li.id = `mascot-${index}`
      li.setAttribute('role', 'option')
      li.dataset.index = index
      return li
    }),
  )
  document.body.dataset.view = view
  if (view === 'mascots') tryOn(Math.min(trying, all.length - 1))
}

function tryOn(index) {
  const all = state.characters || []
  if (!all.length) return
  trying = (index + all.length) % all.length
  for (const li of chars.children) li.setAttribute('aria-selected', String(Number(li.dataset.index) === trying))
  const li = chars.children[trying]
  chars.setAttribute('aria-activedescendant', li.id)
  const top = li.offsetTop - chars.offsetTop
  if (top < chars.scrollTop) chars.scrollTop = top - 8
  else if (top + li.offsetHeight > chars.scrollTop + chars.clientHeight) chars.scrollTop = top + li.offsetHeight - chars.clientHeight + 8
  wear(all[trying].name, all[trying].painted)
}

function showView(next) {
  view = next
  document.body.dataset.view = view
  if (view === 'mascots') {
    tryOn(Math.max(0, (state.characters || []).findIndex(({ name }) => name === state.character)))
    chars.focus({ preventScroll: true })
  } else {
    wear(state.character, state.painted) // put the saved one back on
    list.focus({ preventScroll: true })
  }
  reportHeight()
}

function chooseMascot(index) {
  const choice = (state.characters || [])[index]
  if (!choice) return
  clip.send('character', choice.name)
  mascot.react('delighted', 900)
  showView('items')
  wear(choice.name, choice.painted) // until the saved state arrives
}

pickButton.addEventListener('click', () => showView(view === 'mascots' ? 'items' : 'mascots'))
chars.addEventListener('mousemove', (event) => {
  const li = event.target.closest('li')
  if (li && Number(li.dataset.index) !== trying) tryOn(Number(li.dataset.index))
})
chars.addEventListener('click', (event) => {
  const li = event.target.closest('li')
  if (li) chooseMascot(Number(li.dataset.index))
})

clip.on('state', (next) => {
  const opening = next.mode === 'panel' && state.mode !== 'panel'
  const characterChanged = next.character !== state.character
  state = next

  document.documentElement.style.setProperty('--size', `${state.size}px`)
  wear(state.character, state.painted)
  if (characterChanged) sendIcon(state.character, state.painted)
  if (next.mode !== 'panel') view = 'items'
  renderMascots()

  if (opening) selected = 0
  render()
  document.body.dataset.mode = state.mode
  reportHeight()
  window.scrollTo(0, 0)
  if (opening) {
    list.scrollTop = 0
    list.focus({ preventScroll: true })
  }
})

// --- Mouse ------------------------------------------------------------------
const idOf = (target) => {
  const li = target.closest('li')
  return li ? Number(li.dataset.id) : null
}

list.addEventListener('mousemove', (event) => {
  const li = event.target.closest('li')
  if (li) select([...list.children].indexOf(li), false)
})

list.addEventListener('click', (event) => {
  const id = idOf(event.target)
  if (id == null) return
  if (event.target.closest('.drop')) clip.send('remove', id)
  else clip.send('use', id, !event.shiftKey)
})

clearButton.addEventListener('click', () => clip.send('clear'))

// The window is a little bigger than the card. A click on the empty part means "outside".
document.addEventListener('mousedown', (event) => {
  if (state.mode === 'panel' && (event.target === document.body || event.target === document.documentElement)) {
    clip.send('close')
  }
})

// --- Keyboard ---------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  if (state.mode !== 'panel') return
  if (view === 'mascots') {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4, Tab: event.shiftKey ? -1 : 1 }[event.key]
    if (step) tryOn(trying + step)
    else if (event.key === 'Enter') chooseMascot(trying)
    else if (event.key === 'Escape' || event.key.toLowerCase() === 'm') showView('items')
    else return
    event.preventDefault()
    return
  }
  const { items } = state
  const current = items[selected]
  const key = event.key
  let handled = true

  if (key === 'Escape') clip.send('close')
  else if (key.toLowerCase() === 'm' && !event.ctrlKey && !event.metaKey && !event.altKey) showView('mascots')
  else if (key === 'ArrowDown' || (key === 'Tab' && !event.shiftKey)) select(selected + 1)
  else if (key === 'ArrowUp' || key === 'Tab') select(selected - 1)
  else if (key === 'Home' || key === 'PageUp') select(0)
  else if (key === 'End' || key === 'PageDown') select(items.length - 1)
  else if (key === 'Enter' && current) clip.send('use', current.id, !event.shiftKey)
  else if (key.toLowerCase() === 'c' && (event.ctrlKey || event.metaKey) && current) clip.send('use', current.id, false)
  else if ((key === 'Delete' || key === 'Backspace') && event.shiftKey) clip.send('clear')
  else if ((key === 'Delete' || key === 'Backspace') && current) clip.send('remove', current.id)
  else if (/^[1-9]$/.test(key) && !event.ctrlKey && !event.metaKey && !event.altKey && items[key - 1]) clip.send('use', items[key - 1].id, true)
  else handled = false

  if (handled) event.preventDefault()
})

clip.send('ready', PeekMascot.characterNames())
