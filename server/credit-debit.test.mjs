import test from 'node:test'
import assert from 'node:assert/strict'
import { getCreditDebitSummary } from '../src/creditDebit.ts'

test('tracks outstanding credit/debit and payments made on the selected date', () => {
  const summary = getCreditDebitSummary([
    {
      id: 'credit-1',
      type: 'credit',
      personName: 'Ali',
      amount: 1000,
      date: '2026-12-01T10:00:00.000Z',
      note: '',
      payments: [
        { id: 'payment-1', amount: 250, date: '2026-12-02T08:00:00.000Z', note: '' },
      ],
    },
    {
      id: 'debit-1',
      type: 'debit',
      personName: 'Supplier',
      amount: 600,
      date: '2026-12-02T09:00:00.000Z',
      note: '',
      payments: [
        { id: 'payment-2', amount: 100, date: '2026-12-02T09:30:00.000Z', note: '' },
      ],
    },
  ], '2026-12-02')

  assert.equal(summary.creditOutstanding, 750)
  assert.equal(summary.debitOutstanding, 500)
  assert.equal(summary.creditAddedToday, 0)
  assert.equal(summary.debitAddedToday, 600)
  assert.equal(summary.creditReceivedToday, 250)
  assert.equal(summary.debitPaidToday, 100)
})
