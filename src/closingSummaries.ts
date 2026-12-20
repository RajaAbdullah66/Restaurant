import type { DailyClosing, Expense } from './data'
import { getExpenseDateKey, getExpensesForMonth } from './expensePeriods.ts'

const dayMilliseconds = 24 * 60 * 60 * 1000

export type ClosingPeriodSummary = {
  id: string
  label: string
  closingCount: number
  totalSale: number
  totalCash: number
  totalEasypaisa: number
  totalBank: number
  totalExpense: number
  estimatedItemCost: number
  profit: number
  orderCount: number
  bestSeller: { name: string; quantity: number } | null
  dailyClosings: DailyClosing[]
}

export type ClosingArchive = {
  recent: DailyClosing[]
  weekly: ClosingPeriodSummary[]
  monthly: ClosingPeriodSummary[]
  recentWeekRevenue: number
}

function parseLocalDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function getWeekStart(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const daysSinceMonday = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - daysSinceMonday)
  return start
}

function getWeekId(date: Date) {
  const weekStart = getWeekStart(date)
  return `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`
}

function summarizePeriod(
  id: string,
  label: string,
  closings: DailyClosing[],
  expenses?: Expense[],
): ClosingPeriodSummary {
  const bestSellers = new Map<string, number>()
  closings.forEach((closing) => {
    if (closing.bestSeller) {
      bestSellers.set(
        closing.bestSeller.name,
        (bestSellers.get(closing.bestSeller.name) ?? 0) + closing.bestSeller.quantity,
      )
    }
  })
  const topSeller = [...bestSellers.entries()].sort((first, second) => second[1] - first[1])[0]

  const periodExpenses = expenses && id.length !== 10
    ? getExpensesForMonth(expenses, id)
    : expenses?.filter((expense) => {
        const dateKey = getExpenseDateKey(expense.date)
        if (!dateKey) return false
        return getWeekId(parseLocalDate(dateKey)) === id
      })
  const dailyClosings = expenses
    ? closings.map((closing) => {
        const totalExpense = expenses
          .filter((expense) => getExpenseDateKey(expense.date) === closing.date)
          .reduce((total, expense) => total + expense.amount, 0)
        return {
          ...closing,
          totalExpense,
          profit: closing.totalSale - totalExpense - (closing.estimatedItemCost ?? 0),
        }
      })
    : closings
  const totalSale = closings.reduce((total, closing) => total + closing.totalSale, 0)
  const estimatedItemCost = closings.reduce((total, closing) => total + (closing.estimatedItemCost ?? 0), 0)
  const totalExpense = periodExpenses
    ? periodExpenses.reduce((total, expense) => total + expense.amount, 0)
    : closings.reduce((total, closing) => total + closing.totalExpense, 0)

  return {
    id,
    label,
    closingCount: closings.length,
    totalSale,
    totalCash: closings.reduce((total, closing) => total + closing.totalCash, 0),
    totalEasypaisa: closings.reduce((total, closing) => total + closing.totalEasypaisa, 0),
    totalBank: closings.reduce((total, closing) => total + closing.totalBank, 0),
    totalExpense,
    estimatedItemCost,
    profit: expenses ? totalSale - totalExpense - estimatedItemCost : closings.reduce((total, closing) => total + closing.profit, 0),
    orderCount: closings.reduce((total, closing) => total + (closing.orderCount ?? 0), 0),
    bestSeller: topSeller ? { name: topSeller[0], quantity: topSeller[1] } : null,
    dailyClosings: dailyClosings.slice().sort((first, second) => first.date.localeCompare(second.date)),
  }
}

export function getClosingArchive(closings: DailyClosing[], now = new Date(), expenses?: Expense[]): ClosingArchive {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const latestClosingByDate = new Map<string, DailyClosing>()
  closings
    .slice()
    .sort((first, second) => first.closedAt.localeCompare(second.closedAt))
    .forEach((closing) => latestClosingByDate.set(closing.date, closing))

  const recent = closings.filter((closing) => (
    closing.date >= localDateKey(new Date(today.getTime() - 6 * dayMilliseconds)) &&
    closing.date <= localDateKey(today)
  ))
  const weeklyGroups = new Map<string, DailyClosing[]>()
  const monthlyGroups = new Map<string, DailyClosing[]>()

  for (const closing of latestClosingByDate.values()) {
    const date = parseLocalDate(closing.date)
    const weekId = getWeekId(date)
    const weekClosings = weeklyGroups.get(weekId) ?? []
    weekClosings.push(closing)
    weeklyGroups.set(weekId, weekClosings)

    const monthId = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const monthClosings = monthlyGroups.get(monthId) ?? []
    monthClosings.push(closing)
    monthlyGroups.set(monthId, monthClosings)

  }

  const weekly = [...weeklyGroups.entries()]
    .map(([weekId, weekEntries]) => {
      const weekStart = parseLocalDate(weekId)
      const weekEnd = new Date(weekStart)
      weekEnd.setDate(weekEnd.getDate() + 6)
      const formatDate = (date: Date) => new Intl.DateTimeFormat('en-PK', {
        day: 'numeric',
        month: 'short',
      }).format(date)
      return summarizePeriod(weekId, `Week · ${formatDate(weekStart)} – ${formatDate(weekEnd)}`, weekEntries, expenses)
    })
    .sort((first, second) => second.id.localeCompare(first.id))

  const monthly = [...monthlyGroups.entries()]
    .map(([id, entries]) => {
      const monthStart = parseLocalDate(`${id}-01`)
      const label = new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric' }).format(monthStart)
      return summarizePeriod(id, label, entries, expenses)
    })
    .sort((first, second) => second.id.localeCompare(first.id))

  return {
    recent: recent.sort((first, second) =>
      second.date.localeCompare(first.date) || second.closedAt.localeCompare(first.closedAt),
    ),
    weekly,
    monthly,
    recentWeekRevenue: [...latestClosingByDate.values()].reduce((total, closing) => {
      const isInLastSevenDays = closing.date >= localDateKey(new Date(today.getTime() - 6 * dayMilliseconds)) &&
        closing.date <= localDateKey(today)
      return total + (isInLastSevenDays ? closing.totalSale : 0)
    }, 0),
  }
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
