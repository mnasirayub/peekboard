'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { History, MB } = require('../src/main/history')

const text = (s, bytes = s.length * 2) => ({ kind: 'text', key: 't:' + s, text: s, bytes })

test('newest copy is first', () => {
  const h = new History()
  h.add(text('a'))
  h.add(text('b'))
  assert.deepEqual(h.list().map((i) => i.text), ['b', 'a'])
})

test('the oldest copy leaves when the queue is full', () => {
  const h = new History({ max: 3 })
  for (const s of ['a', 'b', 'c']) h.add(text(s))
  const result = h.add(text('d'))
  assert.equal(result.added, true)
  assert.deepEqual(result.evicted.map((i) => i.text), ['a'])
  assert.deepEqual(h.list().map((i) => i.text), ['d', 'c', 'b'])
})

test('holds 15 by default', () => {
  const h = new History()
  for (let i = 0; i < 40; i++) h.add(text('item' + i))
  assert.equal(h.size, 15)
  assert.equal(h.list()[0].text, 'item39')
  assert.equal(h.list()[14].text, 'item25')
})

test('anything over 100 MB is refused and nothing is evicted for it', () => {
  const h = new History({ max: 2 })
  h.add(text('a'))
  h.add(text('b'))
  const result = h.add(text('huge', 100 * MB + 1))
  assert.deepEqual(result, { added: false, reason: 'too-big' })
  assert.deepEqual(h.list().map((i) => i.text), ['b', 'a'])
  assert.equal(h.add(text('edge', 100 * MB)).added, true)
})

test('copying the same thing again moves it to the front instead of duplicating', () => {
  const h = new History({ max: 3 })
  for (const s of ['a', 'b', 'c']) h.add(text(s))
  const id = h.list()[2].id
  const result = h.add(text('a'))
  assert.equal(result.duplicate, true)
  assert.deepEqual(result.evicted, [])
  assert.deepEqual(h.list().map((i) => i.text), ['a', 'c', 'b'])
  assert.equal(h.list()[0].id, id)
})

test('empty items are ignored', () => {
  const h = new History()
  assert.deepEqual(h.add(null), { added: false, reason: 'empty' })
  assert.deepEqual(h.add({ kind: 'text', bytes: 0 }), { added: false, reason: 'empty' })
  assert.equal(h.size, 0)
})

test('touch, remove, get and clear', () => {
  const h = new History()
  for (const s of ['a', 'b', 'c']) h.add(text(s))
  const [c, b, a] = h.list()
  assert.equal(h.touch(a.id).text, 'a')
  assert.deepEqual(h.list().map((i) => i.text), ['a', 'c', 'b'])
  assert.equal(h.remove(c.id), true)
  assert.equal(h.remove(999), false)
  assert.equal(h.get(b.id).text, 'b')
  assert.equal(h.get(c.id), undefined)
  h.clear()
  assert.equal(h.size, 0)
})

test('lowering the limit drops the oldest; the limit stays between 1 and 15', () => {
  const h = new History()
  for (let i = 0; i < 15; i++) h.add(text('i' + i))
  assert.equal(h.setMax(10).length, 5)
  assert.equal(h.size, 10)
  assert.equal(h.list()[9].text, 'i5')
  h.setMax(99)
  assert.equal(h.max, 15)
  h.setMax(0)
  assert.equal(h.max, 1)
})

test('list hands out a copy, so callers cannot reorder the queue', () => {
  const h = new History()
  h.add(text('a'))
  h.list().pop()
  assert.equal(h.size, 1)
})
