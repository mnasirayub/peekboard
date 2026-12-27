'use strict'

// Pure geometry for the mascot. Everything is in screen DIPs, as Electron reports them.

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))

/**
 * One axis of `place`. The mascot prefers the far side of the cursor (right, below) and
 * swaps to the near side when it would leave the screen. Once swapped it stays swapped
 * until there is `slack` px to spare, so it does not flicker when the cursor rides the edge.
 */
function axis(cursor, min, max, size, gap, lead, previous, slack) {
  const room = max - (cursor + gap + size)
  let side = room >= (previous < 0 ? slack : 0) ? 1 : -1
  if (side < 0 && cursor - gap - size < min + lead) {
    // Neither side fits (a very small screen): take whichever has more space.
    side = max - cursor >= cursor - min ? 1 : -1
  }
  const position = side > 0 ? cursor + gap : cursor - gap - size
  return { side, position: clamp(position, min + lead, max - size) }
}

/**
 * Where the mascot's box (top-left corner) belongs for a cursor position.
 * `area` is the screen the cursor is on; `pad` is kept free at every edge and `lead` is
 * extra room kept free above the mascot. `prev` is the result of the previous call.
 */
function place(cursor, area, { size, gap, pad = 4, lead = 0, slack = 40, prev } = {}) {
  const x = axis(cursor.x, area.x + pad, area.x + area.width - pad, size, gap, 0, prev ? prev.h : 1, slack)
  const y = axis(cursor.y, area.y + pad, area.y + area.height - pad, size, gap, Math.max(0, lead - pad), prev ? prev.v : 1, slack)
  return { x: x.position, y: y.position, h: x.side, v: y.side }
}

/**
 * Move `pos` towards `target` with an exponential lag, so the mascot trails the cursor
 * instead of being glued to it. Independent of frame rate. Lands exactly when close.
 */
function ease(pos, target, dt, tau = 90) {
  if (!pos || dt > 1000) return { x: target.x, y: target.y }
  const k = 1 - Math.exp(-dt / tau)
  const step = (from, to) => {
    const next = from + (to - from) * k
    return Math.abs(to - next) < 0.5 ? to : next
  }
  return { x: step(pos.x, target.x), y: step(pos.y, target.y) }
}

/**
 * peek-mascot turns the head fully only for a pointer about 260 px away, which suits a
 * web page. Here the cursor is always close, so the point it is told about is pushed out
 * along the same direction: the head turns fully from `full` px away, and less inside that.
 */
function gazePoint(centre, cursor, { reach = 300, full = 60 } = {}) {
  const dx = cursor.x - centre.x
  const dy = cursor.y - centre.y
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return { x: centre.x, y: centre.y }
  const scale = (reach * Math.min(1, distance / full)) / distance
  return { x: Math.round(centre.x + dx * scale), y: Math.round(centre.y + dy * scale) }
}

/** Slide a box back inside an area without changing its size. */
function fitInside(box, area) {
  return {
    x: clamp(box.x, area.x, area.x + area.width - box.width),
    y: clamp(box.y, area.y, area.y + area.height - box.height),
    width: box.width,
    height: box.height,
  }
}

module.exports = { place, ease, gazePoint, fitInside }
