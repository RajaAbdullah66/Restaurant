import { openDB, type DBSchema } from 'idb'
import { defaultRestaurantSettings, initialRestaurantData, type RestaurantData } from './data'

const databaseName = 'mehfil-restaurant'
const storeName = 'workspace'
const recordKey = 'restaurant-data'

interface RestaurantDatabase extends DBSchema {
  workspace: {
    key: string
    value: RestaurantData
  }
}

const database = openDB<RestaurantDatabase>(databaseName, 1, {
  upgrade(db) {
    db.createObjectStore(storeName)
  },
})

let writeQueue: Promise<void> = Promise.resolve()

export async function loadRestaurantData(): Promise<RestaurantData> {
  const db = await database
  const savedData = await db.get(storeName, recordKey)
  if (!savedData) return initialRestaurantData

  const settings = {
    ...defaultRestaurantSettings,
    ...savedData.settings,
    restaurantName: savedData.settings?.restaurantName === 'Mehfil Restaurant' ||
      savedData.settings?.restaurantName === 'Zakiqa Restaurant Gahri Habibullah'
      ? defaultRestaurantSettings.restaurantName
      : savedData.settings?.restaurantName ?? defaultRestaurantSettings.restaurantName,
  }
  return {
    ...initialRestaurantData,
    ...savedData,
    taxRate: savedData.taxRate ?? initialRestaurantData.taxRate,
    tables: savedData.tables ?? initialRestaurantData.tables,
    selectedTable: savedData.activeOrderId || savedData.cart?.length
      ? savedData.selectedTable ?? ''
      : '',
    closings: (savedData.closings ?? []).map((closing) => ({
      ...closing,
      totalEasypaisa: closing.totalEasypaisa ?? 0,
      totalBank: closing.totalBank ?? closing.totalCard ?? 0,
    })),
    orders: (savedData.orders ?? []).map((order) => ({
      ...order,
      shift: order.shift ?? settings.shift,
    })),
    settings,
    expenses: savedData.expenses ?? initialRestaurantData.expenses,
    menu: (savedData.menu ?? initialRestaurantData.menu).map((item) => {
      const defaultVariants = initialRestaurantData.menu.find((entry) => entry.id === item.id)?.variants
      return !item.variants?.length && defaultVariants?.length
        ? { ...item, variants: defaultVariants }
        : item
    }),
    thankYouMessage: savedData.thankYouMessage ?? initialRestaurantData.thankYouMessage,
  }
}

export function saveRestaurantData(data: RestaurantData): Promise<void> {
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const db = await database
    await db.put(storeName, data, recordKey)
  })
  return writeQueue
}
