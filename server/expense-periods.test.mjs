import test from 'node:test'
import assert from 'node:assert/strict'
import { getExpenseFrequency, getExpensesForDate, getExpensesForMonth } from '../src/expensePeriods.ts'

const expenses = [
  { id: 'rent', date: '2026-12-01T10:00:00.000Z', category: 'Rent', frequency: 'monthly', amount: 30000, note: '' },
  { id: 'meat', date: '2026-12-02T10:00:00.000Z', category: 'Sabzi / Gosht', frequency: 'daily', amount: 5000, note: '' },
  { id: 'legacy', date: '2026-12-02T11:00:00.000Z', category: 'Gas', amount: 2000, note: '' },
]

test('daily closing includes expenses only on their recorded date', () => {
  assert.deepEqual(getExpensesForDate(expenses, '2026-12-01').map((expense) => expense.id), ['rent'])
  assert.deepEqual(getExpensesForDate(expenses, '2026-12-02').map((expense) => expense.id), ['meat', 'legacy'])
  assert.equal(getExpenseFrequency(expenses[2]), 'daily')
})

test('monthly reports include each recorded expense once for its month', () => {
  assert.equal(getExpensesForMonth(expenses, '2026-12').reduce((total, expense) => total + expense.amount, 0), 37000)
  assert.deepEqual(getExpensesForMonth(expenses, '2027-01'), [])
})
