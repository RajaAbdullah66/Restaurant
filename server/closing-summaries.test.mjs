import test from 'node:test'
import assert from 'node:assert/strict'
import { getClosingArchive } from '../src/closingSummaries.ts'

function closing(date, totalSale, overrides = {}) {
  return {
    id: date,
    date,
    shift: 'Daily',
    closedAt: `${date}T22:00:00.000Z`,
    closedBy: 'Owner',
    totalSale,
    totalCash: totalSale,
    totalEasypaisa: 0,
    totalBank: 0,
    totalCard: 0,
    totalExpense: 10,
    cashInHand: totalSale,
    cashierSubmittedAmount: totalSale,
    orderCount: 2,
    bestSeller: { name: 'Karahi', quantity: 2 },
    estimatedItemCost: 20,
    profit: totalSale - 30,
    ...overrides,
  }
}

test('keeps seven recent days daily and groups older closings by calendar week', () => {
  const archive = getClosingArchive([
    closing('2026-11-23', 100),
    closing('2026-11-24', 200),
    closing('2026-11-25', 300),
    closing('2026-11-26', 400),
    closing('2026-11-27', 500),
    closing('2026-11-28', 600),
    closing('2026-11-29', 700),
    closing('2026-11-30', 800),
    closing('2026-12-01', 900),
    closing('2026-12-02', 1000),
  ], new Date(2026, 11, 2, 12))

  assert.deepEqual(archive.recent.map((entry) => entry.date), [
    '2026-12-02',
    '2026-12-01',
    '2026-11-30',
    '2026-11-29',
    '2026-11-28',
    '2026-11-27',
    '2026-11-26',
  ])
  assert.equal(archive.recentWeekRevenue, 4900)
  assert.equal(archive.weekly.length, 1)
  assert.equal(archive.weekly[0].totalSale, 600)
  assert.equal(archive.weekly[0].orderCount, 6)
  assert.equal(archive.weekly[0].bestSeller?.quantity, 6)
})

test('moves 28-day-old closings into month-name summaries while preserving recent daily records', () => {
  const archive = getClosingArchive([
    closing('2026-10-01', 100),
    closing('2026-10-31', 300),
    closing('2026-11-01', 500),
    closing('2026-11-30', 700),
  ], new Date(2026, 11, 2, 12))

  assert.equal(archive.monthly.length, 2)
  assert.equal(archive.monthly[0].label, 'November 2026')
  assert.equal(archive.monthly[0].totalSale, 500)
  assert.equal(archive.monthly[1].label, 'October 2026')
  assert.equal(archive.monthly[1].totalSale, 400)
  assert.equal(archive.recent[0].date, '2026-11-30')
  assert.equal(archive.recent[0].totalSale, 700)
  assert.equal(archive.weekly.length, 0)
})

test('uses the latest saved closing when a date has duplicate shift records', () => {
  const archive = getClosingArchive([
    closing('2026-12-02', 100, { id: 'morning', shift: 'Morning', closedAt: '2026-12-02T10:00:00.000Z' }),
    closing('2026-12-02', 300, { id: 'evening', shift: 'Evening', closedAt: '2026-12-02T20:00:00.000Z' }),
  ], new Date(2026, 11, 2, 22))

  assert.equal(archive.recent.length, 1)
  assert.equal(archive.recent[0].totalSale, 300)
})
