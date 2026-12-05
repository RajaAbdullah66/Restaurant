import test from 'node:test'
import assert from 'node:assert/strict'
import { getKitchenSentItems, getKitchenTicketUpdate } from '../src/kitchenTickets.ts'

const item = (menuItemId, quantity, lineId = menuItemId) => ({
  lineId,
  menuItemId,
  name: menuItemId,
  emoji: '',
  price: 100,
  unitCost: 25,
  quantity,
})

const order = (items, kitchenSentItems) => ({
  id: 'order-1',
  number: '#001',
  orderType: 'Dine-in',
  table: 'Table 1',
  items,
  subtotal: items.reduce((total, entry) => total + entry.price * entry.quantity, 0),
  discount: 0,
  total: 0,
  status: 'pending',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
  ...(kitchenSentItems ? { kitchenSentItems } : {}),
})

test('prints only new lines and quantity increases when extending a sent order', () => {
  const previous = order([item('karahi', 1), item('naan', 2)])
  const current = order([item('karahi', 1), item('naan', 3), item('raita', 1)])
  const update = getKitchenTicketUpdate(previous, current)

  assert.deepEqual(update?.items.map(({ menuItemId, quantity }) => [menuItemId, quantity]), [
    ['naan', 1],
    ['raita', 1],
  ])
  assert.equal(update?.kitchenUpdate, true)
})

test('does not print an empty ticket when the order has no new items', () => {
  const saved = order([item('karahi', 1)])
  const previous = { ...saved, kitchenSentItems: getKitchenSentItems(saved) }

  assert.equal(getKitchenTicketUpdate(previous, saved), null)
})

test('prints the full order on the initial kitchen send', () => {
  const current = order([item('karahi', 1), item('naan', 2)])
  const update = getKitchenTicketUpdate(undefined, current)

  assert.deepEqual(update?.items.map(({ menuItemId, quantity }) => [menuItemId, quantity]), [
    ['karahi', 1],
    ['naan', 2],
  ])
  assert.equal(update?.kitchenUpdate, false)
})

test('prints the full platter line when its selected contents change', () => {
  const previous = order([{
    ...item('platter', 1),
    platterContents: [{ id: 'naan', name: 'Naan', quantity: 2 }],
  }])
  const current = order([{
    ...item('platter', 1),
    platterContents: [{ id: 'naan', name: 'Naan', quantity: 1 }],
  }], getKitchenSentItems(previous))

  const update = getKitchenTicketUpdate(previous, current)
  assert.equal(update?.items.length, 1)
  assert.equal(update?.items[0].quantity, 1)
  assert.equal(update?.items[0].platterContents?.[0].quantity, 1)
})
