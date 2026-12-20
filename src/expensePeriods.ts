import type { Expense } from './data'

export function getExpenseFrequency(expense: Expense): 'daily' | 'monthly' {
  return expense.frequency === 'monthly' ? 'monthly' : 'daily'
}

export function getExpenseDateKey(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getExpensesForDate(expenses: Expense[], date: string) {
  return expenses.filter((expense) => getExpenseDateKey(expense.date) === date)
}

export function getExpensesForMonth(expenses: Expense[], month: string) {
  return expenses.filter((expense) => getExpenseDateKey(expense.date).startsWith(`${month}-`))
}
