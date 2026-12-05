import { openDB, type DBSchema } from 'idb'
import {
  defaultRestaurantSettings,
  initialRestaurantData,
  pruneCompletedOrdersOlderThanOneWeek,
  type RestaurantData,
} from './data'

const databaseName = 'mehfil-restaurant'
const storeName = 'workspace'
const recordKey = 'restaurant-data'
export const clientDataResetKey = 'zaiqa-client-data-reset-v1'
export const menuCatalogSeedKey = 'zaiqa-pdf-menu-seed-v1'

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

export async function prepareClientDataReset(): Promise<void> {
  if (window.localStorage.getItem(clientDataResetKey) === 'done') return

  await saveRestaurantData(initialRestaurantData)
  window.localStorage.removeItem('mehfil-accounts')
  window.localStorage.removeItem('mehfil-inventory')
  const syncStateKeys: string[] = []
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index)
    if (key && (
      key === 'mehfil-sync-revision' ||
      key === 'mehfil-sync-fingerprint' ||
      key.startsWith('mehfil-sync-revision-supabase-') ||
      key.startsWith('mehfil-sync-fingerprint-supabase-')
    )) {
      syncStateKeys.push(key)
    }
  }
  syncStateKeys.forEach((key) => window.localStorage.removeItem(key))
  window.localStorage.setItem(clientDataResetKey, 'done')
}

export async function loadRestaurantData(): Promise<RestaurantData> {
  const db = await database
  const savedData = await db.get(storeName, recordKey)
  if (!savedData) {
    window.localStorage.setItem(menuCatalogSeedKey, 'done')
    return initialRestaurantData
  }

  const savedMenu = savedData.menu ?? initialRestaurantData.menu
  const seedEmptyMenu = window.localStorage.getItem(menuCatalogSeedKey) !== 'done' &&
    savedMenu.length === 0
  const menu = seedEmptyMenu ? initialRestaurantData.menu : savedMenu

  const settings = {
    ...defaultRestaurantSettings,
    ...savedData.settings,
    restaurantName: savedData.settings?.restaurantName === 'Mehfil Restaurant' ||
      savedData.settings?.restaurantName === 'Zakiqa Restaurant Gahri Habibullah'
      ? defaultRestaurantSettings.restaurantName
      : savedData.settings?.restaurantName ?? defaultRestaurantSettings.restaurantName,
  }
  const halls = savedData.halls?.length ? savedData.halls : initialRestaurantData.halls
  const tableHalls = savedData.tableHalls ?? initialRestaurantData.tableHalls
  const restaurantData = {
    ...initialRestaurantData,
    ...savedData,
    halls,
    tableHalls,
    deliveryDetails: savedData.deliveryDetails ?? initialRestaurantData.deliveryDetails,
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
    orders: pruneCompletedOrdersOlderThanOneWeek((savedData.orders ?? []).map((order) => ({
      ...order,
      ...(order.orderType === 'Dine-in'
        ? { hall: order.hall ?? tableHalls[order.table] ?? halls[0] ?? 'Main Hall' }
        : {}),
      shift: order.shift ?? settings.shift,
    }))),
    settings,
    expenses: savedData.expenses ?? initialRestaurantData.expenses,
    creditDebit: savedData.creditDebit ?? initialRestaurantData.creditDebit,
    menu: menu.map((item) => {
      const defaultItem = initialRestaurantData.menu.find((entry) => entry.id === item.id)
      return {
        ...item,
        ...(!item.variants?.length && defaultItem?.variants?.length ? { variants: defaultItem.variants } : {}),
        ...(!item.platterContents?.length && defaultItem?.platterContents?.length
          ? { platterContents: defaultItem.platterContents }
          : {}),
      }
    }),
    thankYouMessage: savedData.thankYouMessage ?? initialRestaurantData.thankYouMessage,
  }
  if (seedEmptyMenu) await db.put(storeName, { ...savedData, menu }, recordKey)
  window.localStorage.setItem(menuCatalogSeedKey, 'done')
  return restaurantData
}

export function saveRestaurantData(data: RestaurantData): Promise<void> {
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const db = await database
    await db.put(storeName, data, recordKey)
  })
  return writeQueue
}
