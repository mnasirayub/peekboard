'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { place, ease, gazePoint, fitInside } = require('../src/main/follow')

const screen = { x: 0, y: 0, width: 1920, height: 1080 }
const opts = { size: 56, gap: 24 }

test('sits below and to the right of the cursor when there is room', () => {
  const p = place({ x: 500, y: 400 }, screen, opts)
  assert.deepEqual(p, { x: 524, y: 424, h: 1, v: 1 })
})

test('moves to the left near the right edge and above near the bottom edge', () => {
  const p = place({ x: 1900, y: 1070 }, screen, opts)
  assert.equal(p.h, -1)
  assert.equal(p.v, -1)
  assert.equal(p.x, 1900 - 24 - 56)
  assert.equal(p.y, 1070 - 24 - 56)
})

test('always stays fully on the screen it is on', () => {
  const second = { x: -1280, y: 200, width: 1280, height: 720 }
  for (const area of [screen, second]) {
    for (let x = area.x; x < area.x + area.width; x += 37) {
      for (let y = area.y; y < area.y + area.height; y += 41) {
        const p = place({ x, y }, area, { ...opts, lead: 26 })
        assert.ok(p.x >= area.x && p.x + 56 <= area.x + area.width, `x at ${x},${y}`)
        assert.ok(p.y >= area.y + 26 && p.y + 56 <= area.y + area.height, `y at ${x},${y}`)
      }
    }
  }
})

test('does not flip back and forth when the cursor rides the edge', () => {
  const edge = 1920 - 4 - 24 - 56 // last x where the right side still fits
  let p = place({ x: edge + 1, y: 400 }, screen, opts)
  assert.equal(p.h, -1)
  p = place({ x: edge - 5, y: 400 }, screen, { ...opts, prev: p })
  assert.equal(p.h, -1, 'held just inside the edge')
  p = place({ x: edge - 60, y: 400 }, screen, { ...opts, prev: p })
  assert.equal(p.h, 1, 'returns once clearly clear')
})

test('ease closes most of the gap over time and lands exactly', () => {
  let pos = { x: 0, y: 0 }
  const target = { x: 100, y: -50 }
  pos = ease(pos, target, 16)
  assert.ok(pos.x > 5 && pos.x < 40)
  for (let i = 0; i < 80; i++) pos = ease(pos, target, 16)
  assert.deepEqual(pos, target)
})

test('ease jumps straight there after a long pause or the first frame', () => {
  assert.deepEqual(ease(null, { x: 9, y: 9 }, 16), { x: 9, y: 9 })
  assert.deepEqual(ease({ x: 0, y: 0 }, { x: 9, y: 9 }, 5000), { x: 9, y: 9 })
})

test('gaze is exaggerated so a nearby cursor still turns the head fully', () => {
  const g = gazePoint({ x: 100, y: 100 }, { x: 160, y: 100 })
  assert.deepEqual(g, { x: 400, y: 100 })
  const near = gazePoint({ x: 100, y: 100 }, { x: 100, y: 110 })
  assert.equal(near.x, 100)
  assert.ok(near.y > 110 && near.y < 400)
  assert.deepEqual(gazePoint({ x: 5, y: 5 }, { x: 5, y: 5 }), { x: 5, y: 5 })
})

test('fitInside keeps a box of a given size within an area', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 }
  assert.deepEqual(fitInside({ x: 1800, y: 900, width: 360, height: 400 }, area), {
    x: 1560, y: 640, width: 360, height: 400,
  })
  assert.deepEqual(fitInside({ x: -50, y: -50, width: 360, height: 400 }, area), {
    x: 0, y: 0, width: 360, height: 400,
  })
})
