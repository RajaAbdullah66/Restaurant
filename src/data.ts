import { menuCatalog } from './menuCatalog'

export const categoryNames = [
  'Breakfast',
  'Lunch / Dinner',
  'Karahi',
  'Platter',
  'BBQ',
  'Drinks',
  'Sides',
] as const

export type MenuCategory = string

export type MenuItem = {
  id: string
  name: string
  category: MenuCategory
  price: number
  unitCost: number
  emoji: string
  available: boolean
  recipe?: Record<string, number>
  variants?: MenuVariant[]
  platterContents?: PlatterComponentDefinition[]
}

export type MenuVariant = {
  id: string
  name: string
  price: number
  unitCost: number
  recipeMultiplier: number
}

export type PlatterComponentDefinition = {
  id: string
  name: string
  menuItemId?: string
  quantity: number
  cashierSetsQuantity?: boolean
}

export type PlatterComponentSelection = {
  id: string
  name: string
  menuItemId?: string
  baseName?: string
  baseMenuItemId?: string
  quantity: number
  includedQuantity: number | null
  baseUnitPrice: number
  unitPrice: number
}

export type CartEntry = {
  lineId?: string
  menuItemId: string
  quantity: number
  price?: number
  platterContents?: PlatterComponentSelection[]
}

export type InventoryMovement = {
  id: string
  date: string
  change: number
  note: string
}

export type InventoryItem = {
  name: string
  unit: string
  stock: number
  alertThreshold: number
  unitCost: number
  history: InventoryMovement[]
}

export type Order = {
  id: string
  number: string
  orderType: 'Dine-in' | 'Takeaway' | 'Delivery'
  table: string
  hall?: string
  items: Array<{
    lineId?: string
    menuItemId: string
    name: string
    emoji: string
    price: number
    platterBasePrice?: number
    unitCost: number
    quantity: number
    recipe?: Record<string, number>
    platterContents?: PlatterComponentSelection[]
  }>
  customerName?: string
  customerPhone?: string
  deliveryAddress?: string
  subtotal: number
  discount: number
  tax?: number
  taxRate?: number
  total: number
  status: 'pending' | 'preparing' | 'ready' | 'served' | 'billed' | 'paid' | 'cancelled'
  paymentMethod?: 'Cash' | 'Easypaisa' | 'Bank' | 'Account' | 'Card'
  shift?: RestaurantSettings['shift']
  submittedBy?: string
  submittedByRole?: 'owner' | 'cashier' | 'waiter' | 'kitchen'
  kitchenSentItems?: Array<{ lineId: string; quantity: number; contents: string }>
  kitchenUpdate?: boolean
  kitchenNotice?: 'table-moved'
  previousTable?: string
  createdAt: string
  paidAt?: string
  updatedAt: string
}

export function pruneCompletedOrdersOlderThanOneWeek(orders: Order[], now = Date.now()): Order[] {
  const cutoff = now - 7 * 24 * 60 * 60 * 1000
  return orders.filter((order) => {
    if (order.status !== 'paid' && order.status !== 'cancelled') return true

    const completedAt = order.status === 'paid'
      ? order.paidAt ?? order.updatedAt ?? order.createdAt
      : order.updatedAt ?? order.createdAt
    const timestamp = Date.parse(completedAt)
    return !Number.isFinite(timestamp) || timestamp >= cutoff
  })
}

export type ExpenseCategory = 'Rent' | 'Staff Salary' | 'Sabzi / Gosht' | 'Gas' | 'Other'

export type Expense = {
  id: string
  date: string
  category: ExpenseCategory
  frequency?: 'daily' | 'monthly'
  title?: string
  amount: number
  note: string
}

export type DailyClosing = {
  id: string
  date: string
  shift: RestaurantSettings['shift'] | 'Daily'
  closedAt: string
  closedBy: string
  totalSale: number
  totalCash: number
  totalEasypaisa: number
  totalBank: number
  totalCard: number
  totalExpense: number
  cashInHand: number
  cashierSubmittedAmount: number
  orderCount?: number
  bestSeller?: { name: string; quantity: number } | null
  soldItems?: { name: string; quantity: number }[]
  estimatedItemCost: number
  profit: number
}

export type LedgerPayment = {
  id: string
  amount: number
  date: string
  note: string
}

export type CreditDebitEntry = {
  id: string
  type: 'credit' | 'debit'
  personName: string
  amount: number
  date: string
  note: string
  payments: LedgerPayment[]
}

export type RestaurantSettings = {
  restaurantName: string
  address: string
  phone: string
  shift: 'Morning' | 'Evening'
  printerSize: '80mm' | '58mm'
  cashierSubmittedAmount: number
  thankYouMessage: string
}

export type RestaurantData = {
  menu: MenuItem[]
  orders: Order[]
  tables: string[]
  halls: string[]
  tableHalls: Record<string, string>
  closings: DailyClosing[]
  cart: CartEntry[]
  orderType: Order['orderType']
  selectedTable: string
  discount: number
  taxRate: number
  activeOrderId: string | null
  deliveryDetails: { name: string; phone: string; address: string }
  thankYouMessage: string
  expenses: Expense[]
  creditDebit: CreditDebitEntry[]
  settings: RestaurantSettings
}

export const defaultRestaurantSettings: RestaurantSettings = {
  restaurantName: 'Zaiqa Restaurant Gahri Habibullah',
  address: '',
  phone: '',
  shift: 'Morning',
  printerSize: '80mm',
  cashierSubmittedAmount: 0,
  thankYouMessage: 'Shukriya, dobara tashreef layein!',
}

export const defaultExpenses: Expense[] = []

export const initialRestaurantData: RestaurantData = {
  tables: [],
  halls: ['Main Hall'],
  tableHalls: {},
  menu: menuCatalog,
  orders: [],
  closings: [],
  cart: [],
  orderType: 'Dine-in',
  selectedTable: '',
  discount: 0,
  taxRate: 0,
  activeOrderId: null,
  deliveryDetails: { name: '', phone: '', address: '' },
  thankYouMessage: defaultRestaurantSettings.thankYouMessage,
  expenses: defaultExpenses,
  creditDebit: [],
  settings: defaultRestaurantSettings,
}
