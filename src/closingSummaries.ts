import type { DailyClosing } from './data'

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

const dayMilliseconds = 24 * 60 * 60 * 1000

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

function isMonthArchived(date: Date, today: Date) {
  const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  return Math.floor((today.getTime() - lastDayOfMonth.getTime()) / dayMilliseconds) >= 28
}

function summarizePeriod(
  id: string,
  label: string,
  closings: DailyClosing[],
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

  return {
    id,
    label,
    closingCount: closings.length,
    totalSale: closings.reduce((total, closing) => total + closing.totalSale, 0),
    totalCash: closings.reduce((total, closing) => total + closing.totalCash, 0),
    totalEasypaisa: closings.reduce((total, closing) => total + closing.totalEasypaisa, 0),
    totalBank: closings.reduce((total, closing) => total + closing.totalBank, 0),
    totalExpense: closings.reduce((total, closing) => total + closing.totalExpense, 0),
    estimatedItemCost: closings.reduce((total, closing) => total + closing.estimatedItemCost, 0),
    profit: closings.reduce((total, closing) => total + closing.profit, 0),
    orderCount: closings.reduce((total, closing) => total + (closing.orderCount ?? 0), 0),
    bestSeller: topSeller ? { name: topSeller[0], quantity: topSeller[1] } : null,
    dailyClosings: closings.slice().sort((first, second) => first.date.localeCompare(second.date)),
  }
}

export function getClosingArchive(closings: DailyClosing[], now = new Date()): ClosingArchive {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const latestClosingByDate = new Map<string, DailyClosing>()
  closings
    .slice()
    .sort((first, second) => first.closedAt.localeCompare(second.closedAt))
    .forEach((closing) => latestClosingByDate.set(closing.date, closing))

  const recent: DailyClosing[] = []
  const weeklyIds = new Set<string>()
  const monthlyGroups = new Map<string, DailyClosing[]>()

  for (const closing of latestClosingByDate.values()) {
    const date = parseLocalDate(closing.date)
    const ageInDays = Math.floor((today.getTime() - date.getTime()) / dayMilliseconds)

    if (ageInDays < 7) continue

    if (isMonthArchived(date, today)) {
      const monthId = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const monthClosings = monthlyGroups.get(monthId) ?? []
      monthClosings.push(closing)
      monthlyGroups.set(monthId, monthClosings)
      continue
    }

    if (ageInDays >= 7) weeklyIds.add(getWeekId(date))
  }

  const weekly = [...weeklyIds]
    .map((id) => {
      const weekStart = parseLocalDate(id)
      const weekEnd = new Date(weekStart)
      weekEnd.setDate(weekEnd.getDate() + 6)
      const formatDate = (date: Date) => new Intl.DateTimeFormat('en-PK', {
        day: 'numeric',
        month: 'short',
      }).format(date)
      const entries = [...latestClosingByDate.values()].filter((closing) => (
        getWeekId(parseLocalDate(closing.date)) === id
      ))
      return summarizePeriod(id, `Week · ${formatDate(weekStart)} – ${formatDate(weekEnd)}`, entries)
    })
    .sort((first, second) => second.id.localeCompare(first.id))

  const monthly = [...monthlyGroups.entries()]
    .map(([id, entries]) => {
      const monthStart = parseLocalDate(`${id}-01`)
      const label = new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric' }).format(monthStart)
      const monthClosings = [...latestClosingByDate.values()].filter((closing) => closing.date.startsWith(id))
      return summarizePeriod(id, label, monthClosings.length ? monthClosings : entries)
    })
    .sort((first, second) => second.id.localeCompare(first.id))

  closings.forEach((closing) => {
    const ageInDays = Math.floor((today.getTime() - parseLocalDate(closing.date).getTime()) / dayMilliseconds)
    if (ageInDays < 7) recent.push(closing)
  })

  return {
    recent: recent.sort((first, second) =>
      second.date.localeCompare(first.date) || second.closedAt.localeCompare(first.closedAt),
    ),
    weekly,
    monthly,
    recentWeekRevenue: [...latestClosingByDate.values()].reduce((total, closing) => {
      const ageInDays = Math.floor((today.getTime() - parseLocalDate(closing.date).getTime()) / dayMilliseconds)
      return total + (ageInDays < 7 ? closing.totalSale : 0)
    }, 0),
  }
}
