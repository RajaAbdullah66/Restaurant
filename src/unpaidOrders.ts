import type { Order } from './data'
import { getExpenseDateKey } from './expensePeriods.ts'

export function getPreviousDayUnpaidOrders(orders: Order[], today: string) {
  return orders
    .filter((order) => {
      const orderDate = getExpenseDateKey(order.createdAt)
      return order.status !== 'paid' &&
        order.status !== 'cancelled' &&
        Boolean(orderDate) &&
        orderDate < today
    })
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
}
