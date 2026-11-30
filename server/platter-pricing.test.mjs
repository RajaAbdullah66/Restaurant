import test from 'node:test'
import assert from 'node:assert/strict'
import { getPlatterComponentSurcharge, getPlatterSurcharge } from '../src/platterPricing.ts'

test('equal or cheaper swaps do not change the included platter price', () => {
  assert.equal(getPlatterComponentSurcharge({
    quantity: 2,
    includedQuantity: 2,
    baseUnitPrice: 70,
    unitPrice: 25,
  }), 0)
})

test('upgrades charge the price difference and extra quantities charge full menu price', () => {
  assert.equal(getPlatterComponentSurcharge({
    quantity: 3,
    includedQuantity: 2,
    baseUnitPrice: 25,
    unitPrice: 70,
  }), 160)
})

test('cashier-set included quantities only charge upgrade differences; added extras are charged', () => {
  assert.equal(getPlatterComponentSurcharge({
    quantity: 2,
    includedQuantity: null,
    baseUnitPrice: 25,
    unitPrice: 70,
  }), 90)
  assert.equal(getPlatterSurcharge([
    { quantity: 0, includedQuantity: 1, baseUnitPrice: 50, unitPrice: 100 },
    { quantity: 2, includedQuantity: 0, baseUnitPrice: 0, unitPrice: 25 },
  ]), 50)
})
