import type { CreditDebitEntry } from './data'

export type CreditDebitSummary = {
  creditOutstanding: number
  debitOutstanding: number
  creditAddedToday: number
  debitAddedToday: number
  creditReceivedToday: number
  debitPaidToday: number
}

function localDateKey(value: string) {
  const date = new Date(value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function getCreditDebitSummary(entries: CreditDebitEntry[], date: string): CreditDebitSummary {
  return entries.reduce<CreditDebitSummary>((summary, entry) => {
    const paid = entry.payments.reduce((total, payment) => total + payment.amount, 0)
    if (entry.type === 'credit') summary.creditOutstanding += Math.max(0, entry.amount - paid)
    else summary.debitOutstanding += Math.max(0, entry.amount - paid)

    if (localDateKey(entry.date) === date) {
      if (entry.type === 'credit') summary.creditAddedToday += entry.amount
      else summary.debitAddedToday += entry.amount
    }

    for (const payment of entry.payments) {
      if (localDateKey(payment.date) !== date) continue
      if (entry.type === 'credit') summary.creditReceivedToday += payment.amount
      else summary.debitPaidToday += payment.amount
    }

    return summary
  }, {
    creditOutstanding: 0,
    debitOutstanding: 0,
    creditAddedToday: 0,
    debitAddedToday: 0,
    creditReceivedToday: 0,
    debitPaidToday: 0,
  })
}
