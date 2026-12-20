import test from 'node:test'
import assert from 'node:assert/strict'
import { getPreviousDayUnpaidOrders } from '../src/unpaidOrders.ts'

const order = (id, createdAt, status = 'billed') => ({
  id,
  createdAt,
  status,
})

test('lists prior-day unpaid orders without including paid, cancelled, or current-day orders', () => {
  const result = getPreviousDayUnpaidOrders([
    order('yesterday', '2026-12-11T12:00:00+05:00'),
    order('today', '2026-12-12T12:00:00+05:00'),
    order('paid', '2026-12-10T12:00:00+05:00', 'paid'),
    order('cancelled', '2026-12-10T12:00:00+05:00', 'cancelled'),
  ], '2026-12-12')

  assert.deepEqual(result.map((entry) => entry.id), ['yesterday'])
})
