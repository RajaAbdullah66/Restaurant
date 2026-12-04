import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateDiscountForCustomerTotal, calculateOrderTotal } from '../src/orderPricing.ts'

test('calculates amount and percentage discounts against subtotal and tax', () => {
  assert.equal(calculateOrderTotal(1000, 250, 0), 750)
  assert.equal(calculateOrderTotal(1000, 250, 10), 825)
})

test('derives the nearest valid discount from the customer payment amount', () => {
  const discount = calculateDiscountForCustomerTotal(1000, 10, 550)
  assert.equal(discount, 500)
  assert.equal(calculateOrderTotal(1000, discount, 10), 550)
})
