import test from 'node:test'
import assert from 'node:assert/strict'
import { formatOrderQuantity, getMenuOrderQuantityStep, roundOrderQuantity, stepOrderQuantity } from '../src/orderQuantity.ts'

test('preserves quantities to three decimal places', () => {
  assert.equal(roundOrderQuantity(0.125), 0.125)
  assert.equal(roundOrderQuantity(1.3754), 1.375)
  assert.equal(formatOrderQuantity(0.125), '0.125')
  assert.equal(formatOrderQuantity(8), '8')
})

test('quantity buttons move in eighth portions and stop at zero', () => {
  assert.equal(stepOrderQuantity(0.125, -1), 0)
  assert.equal(stepOrderQuantity(0.125, 1), 0.25)
  assert.equal(stepOrderQuantity(1, 1), 1.125)
  assert.equal(stepOrderQuantity(2, 1, 0.5), 2.5)
  assert.equal(stepOrderQuantity(2, -1, 1), 1)
})

test('menu quantity steps match Mundi Kabab and serving variants', () => {
  assert.equal(getMenuOrderQuantityStep({ name: 'Chappal Kabab Pao', category: 'Mundi Kabab' }), 0.125)
  assert.equal(getMenuOrderQuantityStep({ name: 'Nihari (Half)', category: 'Breakfast' }), 0.5)
  assert.equal(getMenuOrderQuantityStep({ name: 'Roti', category: 'Tandoor' }), 1)
})
