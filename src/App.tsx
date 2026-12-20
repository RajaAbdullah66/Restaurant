import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  ChefHat,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Coffee,
  CreditCard,
  Cloud,
  Flame,
  LayoutDashboard,
  LogOut,
  Minus,
  Monitor,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  UtensilsCrossed,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import {
  initialRestaurantData,
  pruneCompletedOrdersOlderThanOneWeek,
  type Expense,
  type InventoryItem,
  type DailyClosing,
  type CreditDebitEntry,
  type LedgerPayment,
  type PlatterComponentSelection,
  type MenuCategory,
  type MenuItem,
  type Order,
  type RestaurantData,
  type RestaurantSettings,
} from './data'
import { clientDataResetKey, loadRestaurantData, prepareClientDataReset, saveRestaurantData } from './storage'
import { getPlatterComponentSurcharge, getPlatterSurcharge } from './platterPricing'
import { getClosingArchive, type ClosingPeriodSummary } from './closingSummaries'
import { getExpenseFrequency, getExpensesForDate } from './expensePeriods'
import { getPreviousDayUnpaidOrders } from './unpaidOrders'
import { getCreditDebitSummary } from './creditDebit'
import { calculateDiscountForCustomerTotal, calculateOrderTotal } from './orderPricing'
import { getKitchenSentItems, getKitchenTicketUpdate } from './kitchenTickets'
import { formatOrderQuantity, getMenuOrderQuantityStep, roundOrderQuantity, stepOrderQuantity } from './orderQuantity'
import {
  getSyncFingerprint,
  createSyncPayload,
  getSupabaseSession,
  getSyncStorageKeys,
  loadSyncSettings,
  readServerSnapshot,
  signInToSupabase,
  signOutFromSupabase,
  subscribeToSupabaseSession,
  SyncConflictError,
  type SyncPayload,
  type SyncSettings,
  type SyncSnapshot,
  writeServerSnapshot,
} from './sync'
import './App.css'

type Screen = 'dashboard' | 'pos' | 'kitchen' | 'inventory' | 'menu' | 'expenses' | 'accounts' | 'reports' | 'closing' | 'settings'
type Role = 'owner' | 'cashier' | 'waiter' | 'kitchen'
type PrintMode = 'receipt' | 'kot' | null
type Toast = { title: string; detail: string } | null

type Account = {
  username: string
  password: string
  role: Role
  displayName: string
}

type LicenseState = {
  keyValue: string
  kind: 'trial' | 'lifetime' | 'none'
  expiry: string | null
}

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const defaultLicenseState: LicenseState = {
  keyValue: '',
  kind: 'none',
  expiry: null,
}

const categories = [
  { name: 'All items', icon: UtensilsCrossed },
  { name: 'Breakfast', icon: Coffee },
  { name: 'Lunch / Dinner', icon: UtensilsCrossed },
  { name: 'Karahi', icon: Flame },
  { name: 'Platter', icon: ShoppingBag },
  { name: 'BBQ', icon: ChefHat },
  { name: 'Drinks', icon: Sparkles },
  { name: 'Sides', icon: UtensilsCrossed },
]

function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatCurrency(value: number) {
  return `Rs ${Math.round(value).toLocaleString('en-PK')}`
}

function getOrderTotalBeforeDiscount(order: Order) {
  return calculateOrderTotal(order.subtotal, 0, order.taxRate ?? 0)
}

function formatOrderLocation(order: Order) {
  return order.orderType === 'Dine-in' && order.hall
    ? `${order.hall} · ${order.table}`
    : order.table
}

function getRestaurantPhoneNumbers(value: string) {
  return [...new Set(value.split(/[,\n;|]/).map((phone) => phone.trim()).filter(Boolean))]
}

function getMenuFoodImage(item: Pick<MenuItem, 'name' | 'category'>) {
  const category = item.category.toLocaleLowerCase()
  const name = item.name.toLocaleLowerCase()

  if (/karahi|handi/.test(category) || /karahi|handi/.test(name)) return './food/karahi.svg'
  if (/bbq|kabab/.test(category) || /kabab|tikka|boti|chargha/.test(name)) return './food/bbq.svg'
  if (/platter/.test(category) || /platter/.test(name)) return './food/platter.svg'
  if (/breakfast/.test(category) || /nihari|halwa|channy|puri|paratha|omelette/.test(name)) return './food/breakfast.svg'
  if (/pulao|rice/.test(category) || /pulao|rice|zarda/.test(name)) return './food/rice.svg'
  if (/drink|cold/.test(category) || /chai|drink|kahwa|tea/.test(name)) return './food/drinks.svg'
  if (/tandoor/.test(category) || /naan|roti/.test(name)) return './food/naan.svg'
  if (/side/.test(category) || /raita|salad|chatni|chutney/.test(name)) return './food/sides.svg'
  if (/pakistani food/.test(category)) return './food/curry.svg'
  return './food/karahi.svg'
}

function formatQuantity(value: number) {
  return Number(value.toFixed(2)).toString()
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en-PK', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function playSuccessSound() {
  if (!window.AudioContext) return

  const context = new window.AudioContext()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 660
  gain.gain.setValueAtTime(0.0001, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.035, context.currentTime + 0.025)
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + 0.19)
  oscillator.onended = () => {
    void context.close().catch((error: unknown) => {
      console.error('Could not close the notification audio context.', error)
    })
  }
}

function getMachineId() {
  const storageKey = 'mehfil-machine-id'
  const saved = window.localStorage.getItem(storageKey)
  if (saved) return saved

  const generated = `REST-${Math.floor(Math.random() * 9000 + 1000)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  window.localStorage.setItem(storageKey, generated)
  return generated
}

function loadAccounts() {
  if (window.localStorage.getItem(clientDataResetKey) !== 'done') return []
  try {
    const raw = window.localStorage.getItem('mehfil-accounts')
    if (!raw) return []
    const parsed = JSON.parse(raw) as Account[]
    const activeAccounts = parsed.filter((account) => account.role === 'owner' || account.role === 'cashier')
    return activeAccounts
  } catch (error) {
    console.error('Could not read staff accounts.', error)
    return []
  }
}

function loadLicenseState(): LicenseState {
  try {
    const raw = window.localStorage.getItem('mehfil-license')
    if (!raw) return defaultLicenseState
    const parsed = JSON.parse(raw) as Partial<LicenseState>
    return {
      keyValue: parsed.keyValue ?? '',
      kind: parsed.kind ?? 'none',
      expiry: parsed.expiry ?? null,
    }
  } catch {
    return defaultLicenseState
  }
}

function normalizeLicenseKey(value: string) {
  return value.replace(/[^A-Z0-9]/g, '').toUpperCase().slice(0, 12)
}

function createLicenseStateForMachine(machineId: string, rawKey: string): LicenseState {
  const cleaned = normalizeLicenseKey(rawKey)
  if (!cleaned) return defaultLicenseState

  const machineToken = machineId.replace(/[^A-Z0-9]/g, '').slice(-4).toUpperCase()
  const isValidMachine = cleaned.endsWith(machineToken) && cleaned.length <= 12
  const trialExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

  if (cleaned.startsWith('LIFE') && isValidMachine) {
    return { keyValue: cleaned, kind: 'lifetime', expiry: null }
  }

  if (cleaned.startsWith('TRIAL') && isValidMachine) {
    return { keyValue: cleaned, kind: 'trial', expiry: trialExpiry }
  }

  return defaultLicenseState
}

function App() {
  const machineId = useMemo(() => getMachineId(), [])
  const [screen, setScreen] = useState<Screen>('dashboard')
  const [data, setData] = useState<RestaurantData>(initialRestaurantData)
  const [loginForm, setLoginForm] = useState({ username: '', password: '' })
  const [loginError, setLoginError] = useState('')
  const [firstOwnerForm, setFirstOwnerForm] = useState({ displayName: '', username: '', password: '', confirmPassword: '' })
  const [loggedInUser, setLoggedInUser] = useState<Account | null>(null)
  const [accounts, setAccounts] = useState<Account[]>(loadAccounts)
  const [licenseState, setLicenseState] = useState<LicenseState>(loadLicenseState)
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    if (window.localStorage.getItem(clientDataResetKey) !== 'done') return []
    try {
      const saved = window.localStorage.getItem('mehfil-inventory')
      if (!saved) return []
      const savedInventory = JSON.parse(saved) as InventoryItem[]
      return savedInventory
    } catch (error) {
      console.error('Could not read local inventory.', error)
      return []
    }
  })
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => new Date())
  const [storageError, setStorageError] = useState<string | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [category, setCategory] = useState('All items')
  const [search, setSearch] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Easypaisa' | 'Bank'>('Cash')
  const [platterEditor, setPlatterEditor] = useState<{
    menuItem: MenuItem
    lineId?: string
    contents: PlatterComponentSelection[]
  } | null>(null)
  const [unpaidOrderType, setUnpaidOrderType] = useState<'Takeaway' | 'Delivery' | null>(null)
  const [toast, setToast] = useState<Toast>(null)
  const [printMode, setPrintMode] = useState<PrintMode>(null)
  const [printOrder, setPrintOrder] = useState<Order | null>(null)
  const [pendingBillOrder, setPendingBillOrder] = useState<Order | null>(null)
  const [editingBillOrderId, setEditingBillOrderId] = useState<string | null>(null)
  const [billCopy, setBillCopy] = useState(false)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [syncSettings, setSyncSettings] = useState<SyncSettings>(loadSyncSettings)
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'conflict' | 'error'>('idle')
  const [syncMessage, setSyncMessage] = useState('Set up the restaurant server to sync devices.')
  const [pendingSyncSnapshot, setPendingSyncSnapshot] = useState<SyncSnapshot | null>(null)
  const [supabaseUserEmail, setSupabaseUserEmail] = useState('')
  const [showAddTable, setShowAddTable] = useState(false)
  const [newTableName, setNewTableName] = useState('')
  const [selectedHall, setSelectedHall] = useState('All halls')
  const syncBusy = useRef(false)
  const latestSyncPayload = useRef<SyncPayload | null>(null)

  useEffect(() => {
    let active = true
    prepareClientDataReset()
      .then(() => loadRestaurantData())
      .then((savedData) => {
        if (active) setData(savedData)
      })
      .catch((error: unknown) => {
        console.error('Could not load restaurant data from local storage.', error)
        if (active) {
          setStorageError('Local data could not be opened. Your changes may not be saved.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (loading || storageError) return
    const timer = window.setTimeout(() => {
      saveRestaurantData(data).catch((error: unknown) => {
        console.error('Could not save restaurant data locally.', error)
        setStorageError('Local saving failed. Check this device’s available storage.')
      })
    }, 140)
    return () => window.clearTimeout(timer)
  }, [data, loading, storageError])

  useEffect(() => {
    if (loading) return
    const timer = window.setInterval(() => {
      setData((current) => {
        const orders = pruneCompletedOrdersOlderThanOneWeek(current.orders)
        return orders.length === current.orders.length ? current : { ...current, orders }
      })
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [loading])

  useEffect(() => {
    window.localStorage.setItem('mehfil-inventory', JSON.stringify(inventory))
  }, [inventory])

  useEffect(() => {
    window.localStorage.setItem('mehfil-sync-settings', JSON.stringify(syncSettings))
  }, [syncSettings])

  useEffect(() => {
    if (
      loading ||
      syncSettings.provider !== 'supabase' ||
      !syncSettings.supabaseUrl.trim() ||
      !syncSettings.supabaseAnonKey.trim()
    ) {
      setSupabaseUserEmail('')
      return
    }

    let active = true
    const unsubscribe = subscribeToSupabaseSession(syncSettings, (session) => {
      if (!active) return
      setSupabaseUserEmail(session?.user.email ?? '')
      if (!session) {
        setSyncStatus('idle')
        setSyncMessage('Sign in to Supabase on this device once to enable automatic cloud sync.')
      }
    })
    getSupabaseSession(syncSettings)
      .then((session) => {
        if (!active) return
        setSupabaseUserEmail(session?.user.email ?? '')
        if (!session) {
          setSyncStatus('idle')
          setSyncMessage('Sign in to Supabase on this device once to enable automatic cloud sync.')
        }
      })
      .catch((error: unknown) => {
        console.error('Could not restore the Supabase session.', error)
        if (active) {
          setSupabaseUserEmail('')
          setSyncStatus('error')
          setSyncMessage(error instanceof Error ? error.message : 'Could not restore the Supabase session.')
        }
      })
    return () => {
      active = false
      unsubscribe()
    }
  }, [loading, syncSettings, syncSettings.provider, syncSettings.supabaseUrl, syncSettings.supabaseAnonKey])

  useEffect(() => {
    latestSyncPayload.current = createSyncPayload(data, inventory)
  }, [data, inventory])

  const applyRemoteSnapshot = useCallback((snapshot: SyncSnapshot) => {
    const payload = snapshot.payload
    if (!payload) {
      setSyncStatus('error')
      setSyncMessage('The server has no saved restaurant data to pull.')
      return
    }

    const halls = payload.restaurantData.halls?.length ? payload.restaurantData.halls : initialRestaurantData.halls
    const tableHalls = payload.restaurantData.tableHalls ?? initialRestaurantData.tableHalls
    setData((current) => ({
      ...payload.restaurantData,
      tables: payload.restaurantData.tables ?? initialRestaurantData.tables,
      halls,
      tableHalls,
      closings: payload.restaurantData.closings ?? [],
      creditDebit: payload.restaurantData.creditDebit ?? [],
      orders: pruneCompletedOrdersOlderThanOneWeek((payload.restaurantData.orders ?? []).map((order) => ({
        ...order,
        ...(order.orderType === 'Dine-in'
          ? { hall: order.hall ?? tableHalls[order.table] ?? halls[0] ?? 'Main Hall' }
          : {}),
        shift: order.shift ?? payload.restaurantData.settings?.shift ?? 'Morning',
      }))),
      cart: current.cart,
      orderType: current.orderType,
      selectedTable: current.selectedTable,
      deliveryDetails: current.deliveryDetails,
      discount: current.discount,
      taxRate: current.taxRate,
      activeOrderId: current.activeOrderId,
    }))
    setInventory(payload.inventory)
    const storageKeys = getSyncStorageKeys(syncSettings)
    window.localStorage.setItem(storageKeys.revision, String(snapshot.revision))
    window.localStorage.setItem(storageKeys.fingerprint, getSyncFingerprint(payload))
    setPendingSyncSnapshot(null)
    setSyncStatus('synced')
    setSyncMessage(`Updated from server · revision ${snapshot.revision}`)
  }, [syncSettings])

  const sendLocalSnapshot = useCallback(async (expectedRevision: number, payload: SyncPayload) => {
    const snapshot = await writeServerSnapshot(syncSettings, expectedRevision, payload)
    const storageKeys = getSyncStorageKeys(syncSettings)
    window.localStorage.setItem(storageKeys.revision, String(snapshot.revision))
    window.localStorage.setItem(storageKeys.fingerprint, getSyncFingerprint(payload))
    setPendingSyncSnapshot(null)
    setSyncStatus('synced')
    setSyncMessage(`All devices synced · revision ${snapshot.revision}`)
  }, [syncSettings])

  const syncNow = useCallback(async () => {
    if (syncBusy.current) return
    const syncConfigured = syncSettings.provider === 'local'
      ? Boolean(syncSettings.accessToken.trim())
      : Boolean(syncSettings.supabaseUrl.trim() && syncSettings.supabaseAnonKey.trim())
    if (!syncConfigured) {
      setSyncStatus('idle')
      setSyncMessage(syncSettings.provider === 'local'
        ? 'Enter the sync access token in Settings to connect this device.'
        : 'Enter the Supabase project URL and publishable key in Settings.')
      return
    }
    if (!navigator.onLine) {
      setSyncStatus('idle')
      setSyncMessage('Offline · changes remain saved on this device.')
      return
    }

    syncBusy.current = true
    setSyncStatus('syncing')
    setSyncMessage('Checking for changes…')
    try {
      const currentPayload = latestSyncPayload.current
      if (!currentPayload) return
      const currentFingerprint = getSyncFingerprint(currentPayload)
      const snapshot = await readServerSnapshot(syncSettings)
      const storageKeys = getSyncStorageKeys(syncSettings)
      const rawBaseRevision = window.localStorage.getItem(storageKeys.revision)
      const baseRevision = rawBaseRevision === null ? null : Number(rawBaseRevision)
      const baseFingerprint = window.localStorage.getItem(storageKeys.fingerprint)

      if (snapshot.payload === null && snapshot.revision === 0) {
        if (syncSettings.provider === 'supabase') {
          setPendingSyncSnapshot(snapshot)
          setSyncStatus('conflict')
          setSyncMessage('The Supabase database is empty. Choose “Replace server with this device” to upload this device’s data.')
        } else {
          await sendLocalSnapshot(0, currentPayload)
        }
      } else if (baseRevision === null || baseFingerprint === null) {
        setPendingSyncSnapshot(snapshot)
        setSyncStatus('conflict')
        setSyncMessage('This device is not paired with the saved server data yet. Choose which copy to keep.')
      } else if (snapshot.revision === baseRevision) {
        if (currentFingerprint === baseFingerprint) {
          setSyncStatus('synced')
          setSyncMessage(`All devices synced · revision ${snapshot.revision}`)
        } else {
          await sendLocalSnapshot(snapshot.revision, currentPayload)
        }
      } else if (snapshot.revision > baseRevision && currentFingerprint === baseFingerprint) {
        applyRemoteSnapshot(snapshot)
      } else {
        setPendingSyncSnapshot(snapshot)
        setSyncStatus('conflict')
        setSyncMessage('Both this device and the server changed. Choose which copy to keep.')
      }
    } catch (error) {
      if (error instanceof SyncConflictError) {
        setPendingSyncSnapshot(error.snapshot)
        setSyncStatus('conflict')
        setSyncMessage('A newer server change arrived during sync. Choose which copy to keep.')
      } else {
        console.error('Restaurant data sync failed.', error)
        setSyncStatus('error')
        setSyncMessage(error instanceof Error ? error.message : 'Sync failed. Check the server and access token.')
      }
    } finally {
      syncBusy.current = false
    }
  }, [applyRemoteSnapshot, sendLocalSnapshot, syncSettings])

  const resolveSyncConflict = async (choice: 'server' | 'device') => {
    const snapshot = pendingSyncSnapshot
    if (!snapshot) return

    if (choice === 'server') {
      applyRemoteSnapshot(snapshot)
      return
    }

    const payload = latestSyncPayload.current
    if (!payload) return
    syncBusy.current = true
    setSyncStatus('syncing')
    setSyncMessage('Replacing the server snapshot…')
    try {
      await sendLocalSnapshot(snapshot.revision, payload)
    } catch (error) {
      if (error instanceof SyncConflictError) {
        setPendingSyncSnapshot(error.snapshot)
        setSyncStatus('conflict')
        setSyncMessage('The server changed again. Review the updated conflict before retrying.')
      } else {
        console.error('Could not resolve the restaurant data sync conflict.', error)
        setSyncStatus('error')
        setSyncMessage(error instanceof Error ? error.message : 'Could not resolve the sync conflict.')
      }
    } finally {
      syncBusy.current = false
    }
  }

  const connectSupabase = async (email: string, password: string) => {
    const session = await signInToSupabase(syncSettings, email, password)
    setSupabaseUserEmail(session.user.email ?? email.trim())
    setSyncStatus('idle')
    setSyncMessage('Supabase sign-in successful. Checking shared restaurant data…')
    await syncNow()
  }

  const disconnectSupabase = async () => {
    await signOutFromSupabase(syncSettings)
    setSupabaseUserEmail('')
    setPendingSyncSnapshot(null)
    setSyncStatus('idle')
    setSyncMessage('Signed out of Supabase. This device will keep saving data locally.')
  }

  useEffect(() => {
    if (loading) return
    const localConfigured = syncSettings.provider === 'local' && Boolean(syncSettings.accessToken.trim())
    const supabaseConfigured = syncSettings.provider === 'supabase' &&
      Boolean(syncSettings.supabaseUrl.trim() && syncSettings.supabaseAnonKey.trim() && supabaseUserEmail)
    if (!localConfigured && !supabaseConfigured) return
    const initialSync = window.setTimeout(() => { void syncNow() }, 1200)
    const interval = window.setInterval(() => { void syncNow() }, 30_000)
    const syncWhenActive = () => {
      if (document.visibilityState === 'visible') void syncNow()
    }
    window.addEventListener('online', syncWhenActive)
    window.addEventListener('focus', syncWhenActive)
    document.addEventListener('visibilitychange', syncWhenActive)
    return () => {
      window.clearTimeout(initialSync)
      window.clearInterval(interval)
      window.removeEventListener('online', syncWhenActive)
      window.removeEventListener('focus', syncWhenActive)
      document.removeEventListener('visibilitychange', syncWhenActive)
    }
  }, [loading, supabaseUserEmail, syncSettings, syncNow])

  useEffect(() => {
    const syncConfigured = syncSettings.provider === 'local'
      ? Boolean(syncSettings.accessToken.trim())
      : Boolean(syncSettings.supabaseUrl.trim() && syncSettings.supabaseAnonKey.trim() && supabaseUserEmail)
    if (loading || !syncConfigured || !navigator.onLine) return
    const timer = window.setTimeout(() => { void syncNow() }, 1800)
    return () => window.clearTimeout(timer)
  }, [
    data.menu,
    data.orders,
    data.expenses,
    data.creditDebit,
    data.closings,
    data.settings,
    data.tables,
    data.halls,
    data.tableHalls,
    data.thankYouMessage,
    inventory,
    loading,
    syncSettings.accessToken,
    syncSettings.provider,
    syncSettings.supabaseUrl,
    syncSettings.supabaseAnonKey,
    supabaseUserEmail,
    syncNow,
  ])

  useEffect(() => {
    window.localStorage.setItem('mehfil-accounts', JSON.stringify(accounts))
  }, [accounts])

  useEffect(() => {
    window.localStorage.setItem('mehfil-license', JSON.stringify(licenseState))
  }, [licenseState])

  useEffect(() => {
    setLoginLicenseKey(licenseState.keyValue)
  }, [licenseState.keyValue])

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine)
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as BeforeInstallPromptEvent)
    }

    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)

    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    }
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  const todayKey = localDateKey(now)
  const todaysOrders = useMemo(
    () => data.orders.filter((order) => localDateKey(new Date(order.createdAt)) === todayKey),
    [data.orders, todayKey],
  )
  const todaysPaidOrders = useMemo(
    () => data.orders.filter((order) =>
      order.status === 'paid' && localDateKey(new Date(order.paidAt ?? order.createdAt)) === todayKey,
    ),
    [data.orders, todayKey],
  )
  const todayRevenue = todaysPaidOrders.reduce((sum, order) => sum + order.total, 0)
  const todayCost = todaysPaidOrders.reduce(
    (sum, order) =>
      sum +
      order.items.reduce((itemSum, item) => itemSum + item.unitCost * item.quantity, 0),
    0,
  )
  const todayExpenseTotal = getExpensesForDate(data.expenses, todayKey)
    .reduce((sum, expense) => sum + expense.amount, 0)
  const todayProfit = todayRevenue - todayCost - todayExpenseTotal
  const menuSelections = useMemo(() => data.menu.flatMap((item) => item.variants?.length
    ? item.variants.map((variant) => ({
        ...item,
        id: `${item.id}::${variant.id}`,
        name: `${item.name} (${variant.name})`,
        price: variant.price,
        unitCost: variant.unitCost,
      }))
    : [item]), [data.menu])
  const getCartEntryUnitPrice = (entry: RestaurantData['cart'][number], item?: MenuItem) =>
    (entry.price ?? item?.price ?? 0) + getPlatterSurcharge(entry.platterContents)
  const cartSubtotal = data.cart.reduce((sum, entry) => {
    const item = menuSelections.find((menuItem) => menuItem.id === entry.menuItemId)
    return sum + getCartEntryUnitPrice(entry, item) * entry.quantity
  }, 0)
  const activeOrder = data.orders.find((order) => order.id === data.activeOrderId)
  const canCancelActiveOrder = loggedInUser?.role === 'cashier' &&
    Boolean(data.activeOrderId) &&
    (activeOrder?.status !== 'billed' || editingBillOrderId === activeOrder?.id)
  const unpaidOrders = useMemo(
    () => data.orders.filter((order) => order.status !== 'paid' && order.status !== 'cancelled'),
    [data.orders],
  )
  const billFinalized = activeOrder?.status === 'billed' && editingBillOrderId !== activeOrder.id
  const discount = billFinalized ? activeOrder?.discount ?? 0 : Math.min(Math.max(0, data.discount), cartSubtotal)
  const displayedSubtotal = billFinalized ? activeOrder?.subtotal ?? cartSubtotal : cartSubtotal
  const taxRate = billFinalized ? activeOrder?.taxRate ?? 0 : data.taxRate ?? 0
  const taxAmount = billFinalized
    ? activeOrder?.tax ?? 0
    : Math.round(Math.max(0, displayedSubtotal - discount) * taxRate / 100)
  const cartTotal = billFinalized
    ? activeOrder?.total ?? cartSubtotal - discount + taxAmount
    : cartSubtotal - discount + taxAmount
  const cartCount = data.cart.reduce((sum, entry) => sum + entry.quantity, 0)
  const activeTableOrders = useMemo(() => {
    const ordersByTable = new Map<string, Order>()
    for (const order of data.orders) {
      if (order.orderType !== 'Dine-in' || order.status === 'paid' || order.status === 'cancelled' || !data.tables.includes(order.table)) continue
      const current = ordersByTable.get(order.table)
      if (!current || new Date(order.updatedAt).getTime() > new Date(current.updatedAt).getTime()) {
        ordersByTable.set(order.table, order)
      }
    }
    return ordersByTable
  }, [data.orders, data.tables])
  const occupiedTableCount = activeTableOrders.size
  const visibleHallTables = data.tables.filter((table) =>
    selectedHall === 'All halls' || (data.tableHalls[table] ?? data.halls[0] ?? 'Main Hall') === selectedHall,
  )

  const visibleCategories = useMemo(() => {
    const customCategories = [...new Set(data.menu.map((item) => item.category))]
      .filter((name) => !categories.some((categoryItem) => categoryItem.name === name))
      .map((name) => ({ name, icon: UtensilsCrossed }))
    return [...categories, ...customCategories]
  }, [data.menu])
  const visibleMenu = menuSelections.filter((item) => {
    const matchesCategory = category === 'All items' || item.category === category
    const matchesSearch = `${item.name} ${item.category}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase())
    return item.available && matchesCategory && matchesSearch
  })

  const notify = (title: string, detail: string) => {
    setToast({ title, detail })
    playSuccessSound()
  }

  const updateData = (updater: (current: RestaurantData) => RestaurantData) => {
    setData(updater)
  }

  const saveSettings = async (settings: RestaurantSettings) => {
    const updatedData: RestaurantData = {
      ...data,
      settings,
      thankYouMessage: settings.thankYouMessage,
    }
    try {
      await saveRestaurantData(updatedData)
      setData(updatedData)
      setStorageError(null)
      notify('Settings saved', 'Restaurant details have been saved on this device.')
    } catch (error: unknown) {
      console.error('Could not save restaurant settings.', error)
      setStorageError('Settings could not be saved. Check this device’s available storage.')
      throw error
    }
  }

  const addItem = (item: MenuItem, quantity = 1) => {
    if (billFinalized) return
    if (item.platterContents?.length) {
      setPlatterEditor({
        menuItem: item,
        contents: item.platterContents.map((component) => {
          const menuItem = data.menu.find((entry) => entry.id === component.menuItemId)
          const unitPrice = menuItem?.price ?? 0
          return {
            ...component,
            baseName: component.name,
            baseMenuItemId: component.menuItemId,
            includedQuantity: component.cashierSetsQuantity ? null : component.quantity,
            unitPrice,
            baseUnitPrice: unitPrice,
          }
        }),
      })
      return
    }
    updateData((current) => {
      const existing = current.cart.find((entry) => entry.menuItemId === item.id)
      return {
        ...current,
        cart: existing
          ? current.cart.map((entry) =>
              entry.menuItemId === item.id
                ? { ...entry, quantity: roundOrderQuantity(entry.quantity + quantity) }
                : entry,
            )
          : [...current.cart, { menuItemId: item.id, quantity: roundOrderQuantity(quantity) }],
      }
    })
  }

  const changeMenuCardQuantity = (item: MenuItem, direction: -1 | 1) => {
    if (direction === 1) {
      addItem(item)
      return
    }
    updateData((current) => {
      let index = -1
      for (let cursor = current.cart.length - 1; cursor >= 0; cursor -= 1) {
        if (current.cart[cursor].menuItemId === item.id) {
          index = cursor
          break
        }
      }
      if (index < 0) return current
      return {
        ...current,
        cart: current.cart
          .map((entry, entryIndex) => entryIndex === index
            ? { ...entry, quantity: stepOrderQuantity(entry.quantity, -1, 1) }
            : entry)
          .filter((entry) => entry.quantity > 0),
      }
    })
  }

  const savePlatterContents = (contents: PlatterComponentSelection[]) => {
    if (!platterEditor) return
    if (platterEditor.lineId) {
      updateData((current) => ({
        ...current,
        cart: current.cart.map((entry) => entry.lineId === platterEditor.lineId
          ? { ...entry, platterContents: contents }
          : entry),
      }))
    } else {
      updateData((current) => ({
        ...current,
        cart: [...current.cart, {
          lineId: crypto.randomUUID(),
          menuItemId: platterEditor.menuItem.id,
          quantity: 1,
          platterContents: contents,
        }],
      }))
    }
    setPlatterEditor(null)
  }

  const changeQuantity = (itemId: string, direction: -1 | 1, step: number) => {
    if (billFinalized) return
    updateData((current) => ({
      ...current,
      cart: current.cart
        .map((entry) =>
          (entry.lineId ?? entry.menuItemId) === itemId
            ? { ...entry, quantity: stepOrderQuantity(entry.quantity, direction, step) }
            : entry,
        )
        .filter((entry) => entry.quantity > 0),
    }))
  }

  const setQuantity = (itemId: string, quantity: number) => {
    if (billFinalized || !Number.isFinite(quantity) || quantity <= 0) return
    const roundedQuantity = roundOrderQuantity(quantity)
    if (roundedQuantity <= 0) return
    updateData((current) => ({
      ...current,
      cart: current.cart.map((entry) =>
        (entry.lineId ?? entry.menuItemId) === itemId
          ? { ...entry, quantity: roundedQuantity }
          : entry,
      ),
    }))
  }

  const makeOrder = (
    status: Order['status'],
    payment: Order['paymentMethod'] = 'Cash',
  ): Order | null => {
    if (!data.cart.length) return null
    if (data.orderType === 'Dine-in' && !data.tables.includes(data.selectedTable)) {
      notify('Select a table', 'Add or select an available table before creating this dine-in order.')
      return null
    }
    if (data.orderType === 'Delivery' && (
      !data.deliveryDetails.name.trim() ||
      !data.deliveryDetails.phone.trim() ||
      !data.deliveryDetails.address.trim()
    )) {
      notify('Delivery details required', 'Enter the customer name, contact number, and delivery address.')
      return null
    }
    const items = data.cart.flatMap((entry) => {
      const menuItem = menuSelections.find((item) => item.id === entry.menuItemId)
      return menuItem
        ? [
            {
              ...(entry.lineId ? { lineId: entry.lineId } : {}),
              menuItemId: menuItem.id,
              name: menuItem.name,
              emoji: menuItem.emoji,
              price: getCartEntryUnitPrice(entry, menuItem),
              ...(entry.platterContents ? { platterBasePrice: entry.price ?? menuItem.price } : {}),
              quantity: entry.quantity,
              ...(entry.platterContents ? { platterContents: entry.platterContents } : {}),
              recipe: (() => {
                const [baseId, variantId] = menuItem.id.split('::')
                const base = data.menu.find((item) => item.id === baseId)
                const variant = base?.variants?.find((item) => item.id === variantId)
                if (entry.platterContents) {
                  const recipe = new Map<string, number>()
                  entry.platterContents.forEach((component) => {
                    if (component.quantity <= 0 || !component.menuItemId) return
                    const componentRecipe = data.menu.find((item) => item.id === component.menuItemId)?.recipe
                    Object.entries(componentRecipe ?? {}).forEach(([name, amount]) => {
                      recipe.set(name, (recipe.get(name) ?? 0) + amount * component.quantity)
                    })
                  })
                  return recipe.size ? Object.fromEntries(recipe) : undefined
                }
                const recipe = base?.recipe
                return recipe ? Object.fromEntries(Object.entries(recipe).map(([name, amount]) => [name, (amount ?? 0) * (variant?.recipeMultiplier ?? 1)])) : undefined
              })(),
              unitCost: (() => {
                const [baseId, variantId] = menuItem.id.split('::')
                const base = data.menu.find((item) => item.id === baseId)
                const variant = base?.variants?.find((item) => item.id === variantId)
                const recipe = entry.platterContents
                  ? entry.platterContents.reduce<Record<string, number>>((accumulator, component) => {
                      if (component.quantity <= 0 || !component.menuItemId) return accumulator
                      const componentRecipe = data.menu.find((item) => item.id === component.menuItemId)?.recipe
                      Object.entries(componentRecipe ?? {}).forEach(([name, amount]) => {
                        accumulator[name] = (accumulator[name] ?? 0) + amount * component.quantity
                      })
                      return accumulator
                    }, {})
                  : base?.recipe
                if (!recipe || !Object.keys(recipe).length) return menuItem.unitCost
                const scaledRecipe = entry.platterContents ? recipe : Object.fromEntries(
                  Object.entries(recipe).map(([name, amount]) => [name, amount * (variant?.recipeMultiplier ?? 1)]),
                )
                if (Object.keys(scaledRecipe).some((name) => !inventory.some((ingredient) => ingredient.name === name))) {
                  return menuItem.unitCost
                }
                return Object.entries(scaledRecipe).reduce((cost, [name, amount]) => (
                  cost + amount * (inventory.find((ingredient) => ingredient.name === name)?.unitCost ?? 0)
                ), 0)
              })(),
            },
          ]
        : []
    })
    if (!items.length) return null

    const existing = data.orders.find((order) => order.id === data.activeOrderId)
    const now = new Date().toISOString()
    return {
      id: existing?.id ?? crypto.randomUUID(),
      number:
        existing?.number ??
        `#${String(
          Math.max(0, ...data.orders.map((order) => Number(order.number.slice(1)) || 0)) + 1,
        ).padStart(3, '0')}`,
      orderType: data.orderType,
      table: data.orderType === 'Dine-in' ? data.selectedTable : data.orderType,
      ...(data.orderType === 'Dine-in'
        ? { hall: data.tableHalls[data.selectedTable] ?? data.halls[0] ?? 'Main Hall' }
        : {}),
      items,
      ...(data.orderType === 'Delivery' ? {
        customerName: data.deliveryDetails.name.trim(),
        customerPhone: data.deliveryDetails.phone.trim(),
        deliveryAddress: data.deliveryDetails.address.trim(),
      } : {}),
      subtotal: cartSubtotal,
      discount,
      taxRate: data.taxRate ?? 0,
      tax: Math.round(Math.max(0, cartSubtotal - discount) * (data.taxRate ?? 0) / 100),
      total: cartTotal,
      status:
        status === 'pending' && existing
          ? editingBillOrderId === existing.id
            ? existing.status
            : JSON.stringify(existing.items) === JSON.stringify(items) &&
            existing.customerName === (data.orderType === 'Delivery' ? data.deliveryDetails.name.trim() : undefined) &&
            existing.customerPhone === (data.orderType === 'Delivery' ? data.deliveryDetails.phone.trim() : undefined) &&
            existing.deliveryAddress === (data.orderType === 'Delivery' ? data.deliveryDetails.address.trim() : undefined)
            ? existing.status
            : 'pending'
          : status,
      paymentMethod: status === 'paid' ? payment : undefined,
      shift: existing?.shift ?? data.settings.shift,
      submittedBy: existing?.submittedBy ?? loggedInUser?.displayName,
      submittedByRole: existing?.submittedByRole ?? loggedInUser?.role,
      kitchenSentItems: existing?.kitchenSentItems,
      kitchenUpdate: false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
  }

  const adjustInventory = (itemName: string, amount: number, note: string) => {
    if (!Number.isFinite(amount)) return
    const roundedAmount = Number(amount.toFixed(2))
    setInventory((currentInventory) =>
      currentInventory.map((item) => {
        if (item.name !== itemName) return item

        const appliedChange = Number((roundedAmount < 0 ? Math.max(-item.stock, roundedAmount) : roundedAmount).toFixed(2))
        const nextStock = Number((item.stock + appliedChange).toFixed(2))
        return {
          ...item,
          stock: nextStock,
          history: [
            {
              id: crypto.randomUUID(),
              date: new Date().toISOString(),
              change: appliedChange,
              note,
            },
            ...item.history,
          ].slice(0, 8),
        }
      }),
    )
  }

  const addInventoryItem = (nextItem: Omit<InventoryItem, 'history'>) => {
    const name = nextItem.name.trim()
    const unit = nextItem.unit.trim()
    if (
      !name ||
      !unit ||
      !Number.isFinite(nextItem.stock) ||
      !Number.isFinite(nextItem.alertThreshold) ||
      !Number.isFinite(nextItem.unitCost) ||
      nextItem.stock < 0 ||
      nextItem.alertThreshold < 0 ||
      nextItem.unitCost < 0
    ) {
      notify('Invalid inventory item', 'Enter a name, unit, and non-negative stock, threshold, and unit cost.')
      return false
    }
    if (inventory.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      notify('Item already exists', `${name} is already in your inventory.`)
      return false
    }

    const stock = Number(nextItem.stock.toFixed(2))
    setInventory((currentInventory) => [
      ...currentInventory,
      {
        name,
        unit,
        stock,
        alertThreshold: Number(nextItem.alertThreshold.toFixed(2)),
        unitCost: Number(nextItem.unitCost.toFixed(2)),
        history: [{
          id: crypto.randomUUID(),
          date: new Date().toISOString(),
          change: stock,
          note: 'Initial stock',
        }],
      },
    ])
    notify('Inventory item added', `${name} is ready to track.`)
    return true
  }

  const deleteInventoryItem = (itemName: string) => {
    const item = inventory.find((entry) => entry.name === itemName)
    if (!item) return
    const linkedRecipes = data.menu.filter((menuItem) =>
      Object.prototype.hasOwnProperty.call(menuItem.recipe ?? {}, itemName),
    )
    const recipeNote = linkedRecipes.length
      ? ` It will also be removed from ${linkedRecipes.length} menu recipe${linkedRecipes.length === 1 ? '' : 's'}.`
      : ''
    if (!window.confirm(
      `Remove ${itemName} and its current stock (${formatQuantity(item.stock)} ${item.unit}) from inventory?${recipeNote} Existing orders will remain unchanged.`,
    )) return

    setInventory((currentInventory) => currentInventory.filter((entry) => entry.name !== itemName))
    if (linkedRecipes.length) {
      updateData((current) => ({
        ...current,
        menu: current.menu.map((menuItem) => {
          if (!Object.prototype.hasOwnProperty.call(menuItem.recipe ?? {}, itemName)) return menuItem
          const recipe = Object.fromEntries(
            Object.entries(menuItem.recipe ?? {}).filter(([ingredient]) => ingredient !== itemName),
          )
          return { ...menuItem, recipe: Object.keys(recipe).length ? recipe : undefined }
        }),
      }))
    }
    notify('Inventory item removed', `${itemName} was removed from stock and linked recipes.`)
  }

  const updateInventoryUnitCost = (itemName: string, unitCost: number) => {
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      notify('Invalid unit cost', 'Enter a non-negative cost per inventory unit.')
      return false
    }
    const roundedCost = Number(unitCost.toFixed(2))
    setInventory((currentInventory) => currentInventory.map((item) =>
      item.name === itemName ? { ...item, unitCost: roundedCost } : item,
    ))
    notify('Unit cost updated', `${itemName}: ${formatCurrency(roundedCost)} per unit.`)
    return true
  }

  const addCreditDebitEntry = (entry: CreditDebitEntry) => {
    if (!entry.personName.trim() || !Number.isFinite(entry.amount) || entry.amount <= 0) {
      notify('Entry details required', 'Enter a name and an amount greater than zero.')
      return false
    }
    updateData((current) => ({ ...current, creditDebit: [entry, ...current.creditDebit] }))
    notify(entry.type === 'credit' ? 'Credit recorded' : 'Debit recorded', `${entry.personName} · ${formatCurrency(entry.amount)}`)
    return true
  }

  const updateCreditDebitEntry = (entry: CreditDebitEntry) => {
    const paidAmount = entry.payments.reduce((total, payment) => total + payment.amount, 0)
    if (!entry.personName.trim() || !Number.isFinite(entry.amount) || entry.amount < paidAmount) {
      notify('Invalid entry', 'The amount must be at least as much as the payments already recorded.')
      return false
    }
    updateData((current) => ({
      ...current,
      creditDebit: current.creditDebit.map((savedEntry) => savedEntry.id === entry.id ? entry : savedEntry),
    }))
    notify('Entry updated', `${entry.personName} · ${formatCurrency(entry.amount)}`)
    return true
  }

  const deleteCreditDebitEntry = (entryId: string) => {
    const entry = data.creditDebit.find((item) => item.id === entryId)
    if (!entry || !window.confirm(`Delete the ${entry.type} entry for ${entry.personName}? Payment history will also be removed.`)) return
    updateData((current) => ({
      ...current,
      creditDebit: current.creditDebit.filter((item) => item.id !== entryId),
    }))
    notify('Entry deleted', `${entry.personName}'s ledger entry was removed.`)
  }

  const addCreditDebitPayment = (entryId: string, payment: LedgerPayment) => {
    const entry = data.creditDebit.find((item) => item.id === entryId)
    if (!entry) return false
    const paidAmount = entry.payments.reduce((total, item) => total + item.amount, 0)
    if (!Number.isFinite(payment.amount) || payment.amount <= 0 || paidAmount + payment.amount > entry.amount) {
      notify('Invalid payment amount', `Enter an amount up to the outstanding ${formatCurrency(Math.max(0, entry.amount - paidAmount))}.`)
      return false
    }
    updateData((current) => ({
      ...current,
      creditDebit: current.creditDebit.map((item) => item.id === entryId
        ? { ...item, payments: [...item.payments, payment] }
        : item),
    }))
    notify(entry.type === 'credit' ? 'Customer payment recorded' : 'Supplier payment recorded', `${entry.personName} · ${formatCurrency(payment.amount)}`)
    return true
  }

  const getOrderConsumption = (order: Order | undefined, inventoryName: string) => {
    if (!order || order.status === 'cancelled') return 0
    return order.items.reduce((sum, orderItem) => {
      const recipe = orderItem.recipe
      return sum + (recipe?.[inventoryName] ?? 0) * orderItem.quantity
    }, 0)
  }

  const applyInventoryDeduction = (order: Order, previousOrder?: Order) => {
    setInventory((currentInventory) =>
      currentInventory.map((item) => {
        const stockChange = getOrderConsumption(previousOrder, item.name) - getOrderConsumption(order, item.name)

        if (!stockChange) return item
        if (previousOrder?.status === 'billed' && stockChange > 0) return item

        const roundedChange = Number(stockChange.toFixed(2))
        if (!roundedChange) return item
        const nextStock = Number((item.stock + roundedChange).toFixed(2))
        return {
          ...item,
          stock: nextStock,
          history: [
            {
              id: crypto.randomUUID(),
              date: new Date().toISOString(),
              change: roundedChange,
              note: `${roundedChange > 0 ? 'Restocked from' : 'Deducted for'} order ${order.number}`,
            },
            ...item.history,
          ].slice(0, 8),
        }
      }),
    )
  }

  const saveOrder = (order: Order, clearCart: boolean): boolean => {
    const previousOrder = data.orders.find((savedOrder) => savedOrder.id === order.id)
    const stockShortage = inventory.find((item) => {
      const change = getOrderConsumption(previousOrder, item.name) - getOrderConsumption(order, item.name)
      return change < 0 && item.stock + change < 0
    })
    if (stockShortage) {
      notify('Not enough stock', `${stockShortage.name} is insufficient. Add stock or update the recipe.`)
      return false
    }
    applyInventoryDeduction(order, previousOrder)
    updateData((current) => ({
      ...current,
      orders: current.orders.some((savedOrder) => savedOrder.id === order.id)
        ? current.orders.map((savedOrder) =>
            savedOrder.id === order.id ? order : savedOrder,
          )
        : [order, ...current.orders],
      activeOrderId: clearCart ? null : order.id,
      cart: clearCart ? [] : current.cart,
      deliveryDetails: clearCart ? { name: '', phone: '', address: '' } : current.deliveryDetails,
      discount: clearCart ? 0 : current.discount,
      taxRate: clearCart ? 0 : current.taxRate,
      selectedTable: clearCart ? '' : current.selectedTable,
    }))
    return true
  }

  const applyOwnerBillDiscount = (orderId: string, discount: number) => {
    if (loggedInUser?.role !== 'owner') {
      notify('Owner access required', 'Only the Owner account can adjust an unpaid bill.')
      return false
    }
    const order = data.orders.find((savedOrder) => savedOrder.id === orderId)
    if (!order || order.status !== 'billed') {
      notify('Bill unavailable', 'Only a generated unpaid bill can be adjusted.')
      return false
    }
    const safeDiscount = Math.round(Math.min(order.subtotal, Math.max(0, discount)) * 100) / 100
    const taxRate = order.taxRate ?? 0
    const tax = Math.round((order.subtotal - safeDiscount) * taxRate / 100)
    const updatedOrder: Order = {
      ...order,
      discount: safeDiscount,
      tax,
      total: order.subtotal - safeDiscount + tax,
      updatedAt: new Date().toISOString(),
    }
    updateData((current) => ({
      ...current,
      orders: current.orders.map((savedOrder) => savedOrder.id === orderId ? updatedOrder : savedOrder),
    }))
    notify('Bill adjusted', `${order.number} · discount ${formatCurrency(safeDiscount)} · new total ${formatCurrency(updatedOrder.total)}. It will sync when a connection is available.`)
    return true
  }

  const printKitchenTicket = (order: Order) => {
    setPrintOrder(order)
    setPrintMode('kot')
    setBillCopy(false)
  }

  const confirmPrintDocument = () => {
    if (!printOrder || !printMode) return
    if (pendingBillOrder && !saveOrder(pendingBillOrder, false)) return
    if (pendingBillOrder) {
      setEditingBillOrderId(null)
      notify('Bill generated', `${pendingBillOrder.number} · ${formatCurrency(pendingBillOrder.total)}. Rates are now locked.`)
      setPendingBillOrder(null)
    }
    const paperClass = data.settings.printerSize === '58mm'
      ? 'printing-receipt-58mm'
      : 'printing-receipt-80mm'
    const cleanup = () => {
      document.body.classList.remove(paperClass)
      setPrintOrder(null)
      setPrintMode(null)
      setPendingBillOrder(null)
      setBillCopy(false)
    }
    document.body.classList.add(paperClass)
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
  }

  const cancelPrintPreview = () => {
    setPrintOrder(null)
    setPrintMode(null)
    setPendingBillOrder(null)
    setBillCopy(false)
  }

  const sendOrderToKitchen = () => {
    if (billFinalized) return
    const order = makeOrder('pending')
    if (!order) return
    const previousOrder = data.orders.find((savedOrder) => savedOrder.id === order.id)
    const ticketUpdate = getKitchenTicketUpdate(previousOrder, order)
    const savedOrder: Order = { ...order, kitchenSentItems: getKitchenSentItems(order) }
    if (!saveOrder(savedOrder, false)) return
    if (!ticketUpdate) {
      notify('Order updated', `${order.number} has no new kitchen items to print.`)
      return
    }
    notify(previousOrder ? 'Order extended' : 'Order sent to kitchen', `${order.number} · ${order.hall ? `${order.hall} · ` : ''}${order.table}.`)
    printKitchenTicket(ticketUpdate)
  }

  const createWaiterOrder = () => {
    const order = makeOrder('pending')
    if (!order) return
    const savedOrder: Order = { ...order, kitchenSentItems: getKitchenSentItems(order) }
    if (!saveOrder(savedOrder, true)) return
    notify('Order sent to kitchen', `${order.number} · ${formatOrderLocation(order)}. Cashier can now open and bill it.`)
    printKitchenTicket(savedOrder)
    setMobileCartOpen(false)
  }

  const generateBill = () => {
    if (billFinalized) return
    const order = makeOrder('billed')
    if (!order) return
    setBillCopy(false)
    setPrintOrder(order)
    setPrintMode('receipt')
    setPendingBillOrder(order)
  }

  const markOrderPaid = () => {
    const order = data.orders.find((savedOrder) => savedOrder.id === data.activeOrderId)
    if (!order || order.status === 'paid' || order.status === 'cancelled') return
    if (order.status !== 'billed' || editingBillOrderId === order.id) {
      notify('Generate the bill first', 'Confirm the latest bill before recording payment.')
      return
    }
    const updatedOrder = makeOrder('paid', paymentMethod)
    if (!updatedOrder) return
    if (!window.confirm(`Confirm receipt of ${formatCurrency(updatedOrder.total)} by ${paymentMethod}?`)) return
    const paidAt = new Date().toISOString()
    const paidOrder: Order = { ...updatedOrder, status: 'paid', paymentMethod, paidAt, updatedAt: paidAt }
    if (!saveOrder(paidOrder, true)) return
    notify('Payment recorded', `${order.number} · ${paymentMethod} · ${formatCurrency(updatedOrder.total)}`)
  }

  const startNewOrder = () => {
    if (editingBillOrderId && editingBillOrderId === data.activeOrderId) {
      notify('Bill edits not saved', 'Confirm the revised bill or cancel bill edits before starting another order.')
      return
    }
    if (!data.cart.length && !data.activeOrderId) return
    setEditingBillOrderId(null)
    updateData((current) => ({
      ...current,
      cart: [],
      activeOrderId: null,
      discount: 0,
      taxRate: 0,
      selectedTable: '',
      deliveryDetails: { name: '', phone: '', address: '' },
    }))
  }

  const startOrderAtTable = (table: string) => {
    if (editingBillOrderId && editingBillOrderId === data.activeOrderId) {
      notify('Bill edits not saved', 'Confirm the revised bill or cancel bill edits before starting another table order.')
      return
    }
    if (data.cart.length) {
      if (!window.confirm(`Save the current order as a separate kitchen ticket, then start another order at ${table}?`)) return
      const currentOrder = makeOrder('pending')
      if (!currentOrder) return
      const previousOrder = data.orders.find((savedOrder) => savedOrder.id === currentOrder.id)
      const ticketUpdate = getKitchenTicketUpdate(previousOrder, currentOrder)
      const savedOrder: Order = { ...currentOrder, kitchenSentItems: getKitchenSentItems(currentOrder) }
      if (!saveOrder(savedOrder, true)) return
      if (ticketUpdate) printKitchenTicket(ticketUpdate)
      notify(previousOrder ? 'Order extended' : 'Order sent to kitchen', `${currentOrder.number} · ${formatOrderLocation(currentOrder)}.`)
    }

    updateData((current) => ({
      ...current,
      orderType: 'Dine-in',
      selectedTable: table,
      activeOrderId: null,
      cart: [],
      discount: 0,
      taxRate: 0,
      deliveryDetails: { name: '', phone: '', address: '' },
    }))
    setEditingBillOrderId(null)
    setScreen('pos')
    setMobileCartOpen(true)
    notify('New party order', `A separate order can now be entered for ${table}.`)
  }

  const moveActiveOrderToTable = (targetTable: string) => {
    const order = data.orders.find((savedOrder) => savedOrder.id === data.activeOrderId)
    if (!order || order.orderType !== 'Dine-in' || order.status === 'paid' || order.status === 'cancelled') return
    if (targetTable === order.table || activeTableOrders.has(targetTable)) {
      notify('Table unavailable', 'Choose a different free table for this order.')
      return
    }
    const hall = data.tableHalls[targetTable] ?? data.halls[0] ?? 'Main Hall'
    const previousLocation = formatOrderLocation(order)
    if (!window.confirm(`Move ${order.number} from ${previousLocation} to ${hall} · ${targetTable}?`)) return

    const movedOrder = { ...order, table: targetTable, hall, updatedAt: new Date().toISOString() }
    updateData((current) => ({
      ...current,
      selectedTable: targetTable,
      orders: current.orders.map((savedOrder) => savedOrder.id === order.id
        ? movedOrder
        : savedOrder),
    }))
    setSelectedHall(hall)
    notify('Table changed', `${order.number} is now at ${hall} · ${targetTable}.`)
    printKitchenTicket({
      ...movedOrder,
      items: [],
      kitchenUpdate: true,
      kitchenNotice: 'table-moved',
      previousTable: previousLocation,
    })
  }

  const cancelActiveOrder = () => {
    const existing = data.orders.find((order) => order.id === data.activeOrderId)
    if (!existing || existing.status === 'paid' || existing.status === 'cancelled') return
    const stockNote = existing.status === 'billed'
      ? ' Ingredients already sent to the kitchen will remain deducted from stock.'
      : ' This will release the table and restore its recipe stock.'
    if (!window.confirm(`Cancel ${existing.number}?${stockNote}`)) return
    const cancelled = { ...existing, status: 'cancelled' as const, updatedAt: new Date().toISOString() }
    if (!saveOrder(cancelled, true)) return
    notify('Order cancelled', `${existing.number} · ${existing.table}`)
  }

  const openOrder = (order: Order) => {
    if (order.status === 'paid') {
      notify('Already paid', `${order.number} was paid by ${order.paymentMethod ?? 'the recorded payment method'}.`)
      return
    }
    if (order.status === 'cancelled') {
      notify('Order cancelled', `${order.number} is cancelled and cannot be billed.`)
      return
    }
    if (editingBillOrderId && editingBillOrderId === data.activeOrderId && data.activeOrderId !== order.id) {
      notify('Bill edits not saved', 'Confirm the revised bill or cancel bill edits before opening another order.')
      return
    }
    if (data.cart.length && data.activeOrderId !== order.id) {
      const continueSelection = window.confirm('This will replace the current unsaved order with the selected order. Continue?')
      if (!continueSelection) return
    }
    updateData((current) => ({
      ...current,
      activeOrderId: order.id,
      orderType: order.orderType,
      selectedTable:
        order.orderType === 'Dine-in' && data.tables.includes(order.table)
          ? order.table
          : current.selectedTable,
      cart: order.items.map((item) => ({
        ...(item.lineId ? { lineId: item.lineId } : {}),
        menuItemId: item.menuItemId,
        quantity: item.quantity,
        price: item.platterBasePrice ?? item.price,
        ...(item.platterContents ? { platterContents: item.platterContents } : {}),
      })),
      deliveryDetails: {
        name: order.customerName ?? '',
        phone: order.customerPhone ?? '',
        address: order.deliveryAddress ?? '',
      },
      discount: order.discount,
      taxRate: order.taxRate ?? 0,
    }))
    setEditingBillOrderId(null)
    setScreen('pos')
    setMobileCartOpen(true)
    notify('Order opened', `${order.number} · ${formatOrderLocation(order)}`)
  }

  const addTableByName = (name: string) => {
    const tableName = name.trim()
    if (!tableName) {
      notify('Table name required', 'Enter a name for the new table.')
      return false
    }
    if (data.tables.some((table) => table.toLocaleLowerCase() === tableName.toLocaleLowerCase())) {
      notify('Table already exists', 'Choose a name that is not already in use.')
      return false
    }

    const hall = data.halls[0] ?? 'Main Hall'
    updateData((current) => ({
      ...current,
      tables: [...current.tables, tableName],
      tableHalls: { ...current.tableHalls, [tableName]: hall },
    }))
    notify('Table added', `${tableName} is ready for orders in ${hall}.`)
    return true
  }

  const addHallByName = (name: string) => {
    const hallName = name.trim()
    if (!hallName) {
      notify('Hall name required', 'Enter a name for the new hall.')
      return false
    }
    if (data.halls.some((hall) => hall.toLocaleLowerCase() === hallName.toLocaleLowerCase())) {
      notify('Hall already exists', 'Choose a name that is not already in use.')
      return false
    }
    updateData((current) => ({ ...current, halls: [...current.halls, hallName] }))
    notify('Hall added', `${hallName} is ready for table assignment.`)
    return true
  }

  const assignTableHall = (tableName: string, hallName: string) => {
    if (!data.halls.includes(hallName)) return
    updateData((current) => ({
      ...current,
      tableHalls: { ...current.tableHalls, [tableName]: hallName },
      orders: current.orders.map((order) => order.orderType === 'Dine-in' &&
        order.table === tableName &&
        order.status !== 'paid' &&
        order.status !== 'cancelled'
        ? { ...order, hall: hallName }
        : order),
    }))
  }

  const removeTableByName = (tableName: string) => {
    if (activeTableOrders.has(tableName)) {
      notify('Table is in use', 'Pay or cancel its active order before removing this table.')
      return
    }
    if (!window.confirm(`Remove ${tableName}? Past order records will be kept.`)) return
    updateData((current) => ({
      ...current,
      tables: current.tables.filter((table) => table !== tableName),
      tableHalls: Object.fromEntries(Object.entries(current.tableHalls).filter(([table]) => table !== tableName)),
      selectedTable: current.selectedTable === tableName ? current.tables.find((table) => table !== tableName) ?? '' : current.selectedTable,
    }))
    notify('Table removed', `${tableName} is no longer available for new orders.`)
  }

  const addTable = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!addTableByName(newTableName)) return
    setNewTableName('')
    setShowAddTable(false)
  }

  const selectTable = (table: string) => {
    const existingOrder = activeTableOrders.get(table)
    if (existingOrder) {
      openOrder(existingOrder)
      return
    }

    const isCurrentDraft =
      data.cart.length > 0 &&
      !data.activeOrderId &&
      data.orderType === 'Dine-in' &&
      data.selectedTable === table
    if (isCurrentDraft) {
      setScreen('pos')
      return
    }

    if (editingBillOrderId && editingBillOrderId === data.activeOrderId) {
      notify('Bill edits not saved', 'Confirm the revised bill or cancel bill edits before switching orders.')
      return
    }

    if (data.cart.length && (data.activeOrderId || data.selectedTable !== table || data.orderType !== 'Dine-in')) {
      const continueSelection = window.confirm('Start a new order at this free table? The current unsaved order will be cleared.')
      if (!continueSelection) return
    }

    updateData((current) => ({
      ...current,
      orderType: 'Dine-in',
      selectedTable: table,
      activeOrderId: null,
      cart: [],
      discount: 0,
      deliveryDetails: { name: '', phone: '', address: '' },
    }))
    setScreen('pos')
    setMobileCartOpen(false)
  }

  const displayName = new Intl.DateTimeFormat('en-PK', { weekday: 'long' }).format(
    now,
  )

  const licenseStatus = useMemo(() => {
    const value = normalizeLicenseKey(licenseState.keyValue)
    if (!value) {
      return { valid: false, expired: false, warning: false, message: 'No valid license key entered.' }
    }

    const machineToken = machineId.replace(/[^A-Z0-9]/g, '').slice(-4).toUpperCase()
    const isLifetime = value.startsWith('LIFE') && value.endsWith(machineToken) && value.length <= 12
    const isTrial = value.startsWith('TRIAL') && value.endsWith(machineToken) && value.length <= 12

    if (!isLifetime && !isTrial) {
      return { valid: false, expired: false, warning: false, message: 'This key is not for this PC.' }
    }

    if (isLifetime) {
      return { valid: true, expired: false, warning: false, message: 'Lifetime key active.' }
    }

    if (!licenseState.expiry) {
      return { valid: false, expired: true, warning: false, message: 'License expired, contact developer.' }
    }

    const expiresAt = new Date(licenseState.expiry)
    const expired = expiresAt.getTime() <= Date.now()
    const daysLeft = Math.ceil((expiresAt.getTime() - Date.now()) / 86400000)
    const warning = !expired && daysLeft <= 5

    return {
      valid: !expired,
      expired,
      warning,
      message: expired
        ? 'License expired, contact developer.'
        : `License expires in ${Math.max(daysLeft, 0)} days.`,
    }
  }, [licenseState, machineId])

  const [loginLicenseKey, setLoginLicenseKey] = useState(licenseState.keyValue)

  const allowedScreens: Record<Role, Screen[]> = {
    owner: ['dashboard', 'inventory', 'menu', 'accounts', 'reports', 'closing', 'settings'],
    cashier: ['pos', 'inventory', 'menu', 'expenses', 'accounts', 'reports', 'closing', 'settings'],
    waiter: [],
    kitchen: [],
  }

  const handleInstallApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const result = await installPrompt.userChoice
    if (result.outcome === 'accepted') {
      notify('App installed', 'Zaiqa is ready to launch from your device.')
    }
    setInstallPrompt(null)
  }

  const handleLogin = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoginError('')

    if (!licenseStatus.valid) {
      notify('License required', 'Enter a valid machine key before signing in.')
      return
    }

    const account = accounts.find(
      (savedAccount) => savedAccount.username.toLowerCase() === loginForm.username.trim().toLowerCase(),
    )

    if (!account) {
      setLoginError('Invalid username. Check the username and try again.')
      return
    }

    if (account.password !== loginForm.password) {
      setLoginError('Invalid password. The password you entered is incorrect.')
      return
    }

    setLoggedInUser(account)
    setScreen(account.role === 'owner' ? 'dashboard' : 'pos')
    notify('Welcome back', `${account.displayName} signed in.`)
  }

  const handleCreateFirstOwner = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (accounts.length > 0) {
      notify('Owner account already exists', 'Sign in with the existing restaurant account.')
      return
    }

    const username = firstOwnerForm.username.trim()
    const password = firstOwnerForm.password
    if (!username || password.length < 8) {
      notify('Account details required', 'Enter a username and a password with at least 8 characters.')
      return
    }
    if (password !== firstOwnerForm.confirmPassword) {
      notify('Passwords do not match', 'Re-enter the same password in both fields.')
      return
    }

    const owner: Account = {
      username,
      password,
      role: 'owner',
      displayName: firstOwnerForm.displayName.trim() || username,
    }
    setAccounts([owner])
    setLoggedInUser(owner)
    setScreen('dashboard')
    notify('Owner account created', 'Your restaurant account is ready.')
  }

  const handleLogout = () => {
    if (data.cart.length && !window.confirm('Sign out and clear the unsaved order draft? Sent orders will remain saved.')) return
    updateData((current) => ({
      ...current,
      cart: [],
      activeOrderId: null,
      discount: 0,
      selectedTable: '',
      deliveryDetails: { name: '', phone: '', address: '' },
    }))
    setLoggedInUser(null)
    setLoginForm({ username: '', password: '' })
    notify('Signed out', 'You have safely logged out.')
  }

  const activateLicenseFromLogin = () => {
    const nextState = createLicenseStateForMachine(machineId, loginLicenseKey)
    setLicenseState(nextState)
    if (nextState.kind === 'none') {
      notify('Invalid key', 'Use a valid 12-character key for this PC.')
    } else {
      notify('License activated', nextState.kind === 'lifetime' ? 'Lifetime key accepted.' : 'Trial key accepted.')
    }
  }

  const handleAddAccount = (nextAccount: Account) => {
    const normalizedUsername = nextAccount.username.trim()
    if (!normalizedUsername || !nextAccount.password.trim()) return

    setAccounts((current) => {
      const existingIndex = current.findIndex(
        (account) => account.username.toLowerCase() === normalizedUsername.toLowerCase(),
      )

      if (existingIndex >= 0) {
        return current.map((account, index) =>
          index === existingIndex ? { ...account, ...nextAccount, username: normalizedUsername } : account,
        )
      }

      return [
        ...current,
        {
          ...nextAccount,
          username: normalizedUsername,
          displayName: nextAccount.displayName || nextAccount.username,
        },
      ]
    })
  }

  const handleDeleteAccount = (username: string) => {
    if (username.toLowerCase() === 'owner') return
    setAccounts((current) => current.filter((account) => account.username !== username))
  }

  const handleChangeOwnPassword = (currentPassword: string, nextPassword: string) => {
    if (!loggedInUser || !nextPassword.trim()) return false
    const accountKey = loggedInUser.username.toLowerCase()
    const currentAccount = accounts.find((account) => account.username.toLowerCase() === accountKey)
    if (!currentAccount || currentAccount.password !== currentPassword) return false

    const updatedAccount = { ...currentAccount, password: nextPassword }
    setAccounts((current) => current.map((account) =>
      account.username.toLowerCase() === accountKey ? updatedAccount : account,
    ))
    setLoggedInUser(updatedAccount)
    return true
  }

  const canViewScreen = (target: Screen) => !loggedInUser || allowedScreens[loggedInUser.role].includes(target)

  useEffect(() => {
    if (loggedInUser && !canViewScreen(screen)) {
      setScreen(allowedScreens[loggedInUser.role][0])
    }
  }, [loggedInUser, screen])

  if (loading) {
    return (
      <div className="loading-screen" aria-label="Loading restaurant system">
        <div className="loading-mark">
          <UtensilsCrossed size={27} strokeWidth={2.2} />
        </div>
        <div className="loading-title">Zaiqa <span>Restaurant</span></div>
        <div className="loading-track"><span /></div>
        <p>Getting your restaurant ready</p>
        <div className="loading-brand">Developed by Devqueld AI</div>
      </div>
    )
  }

  if (!loggedInUser) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="login-brand">
            <span className="brand-mark"><UtensilsCrossed size={21} /></span>
            <div>
              <strong>{data.settings.restaurantName.split(' ')[0] || 'Zaiqa'}</strong>
              <small>Restaurant OS</small>
            </div>
          </div>

          {!licenseStatus.valid && accounts.length === 0 && (
            <div className="license-tagline">
              <span>Machine code</span>
              <strong>{machineId}</strong>
            </div>
          )}
          <div className={`login-license-badge ${licenseStatus.valid ? 'good' : licenseStatus.warning ? 'warn' : 'bad'}`}>
            {licenseStatus.message}
          </div>

          <div className="login-head">
            <div className="eyebrow"><span className="eyebrow-dot" /> {accounts.length ? 'STAFF LOGIN' : 'FIRST-TIME SETUP'}</div>
            <h1>{accounts.length ? 'Sign in to continue' : 'Create the owner account'}</h1>
            <p>{accounts.length ? 'Enter your restaurant username and password.' : 'Set up the restaurant owner login. No sample account is provided.'}</p>
          </div>
          {loginError && <p className="login-error" role="alert">{loginError}</p>}

          {!licenseStatus.valid && (
            <div className="license-gate">
              <label>
                <span>Activation key</span>
                <input
                  value={loginLicenseKey}
                  onChange={(event) => setLoginLicenseKey(event.target.value)}
                  placeholder="TRIALXK92"
                  maxLength={12}
                />
              </label>
              <button type="button" className="primary-button login-button" onClick={activateLicenseFromLogin}>Activate key</button>
            </div>
          )}

          {licenseStatus.valid && accounts.length === 0 && (
            <form className="login-form" onSubmit={handleCreateFirstOwner}>
              <label>
                <span>Owner name</span>
                <input
                  value={firstOwnerForm.displayName}
                  onChange={(event) => setFirstOwnerForm((current) => ({ ...current, displayName: event.target.value }))}
                  placeholder="Your name"
                  autoComplete="name"
                />
              </label>
              <label>
                <span>Create username</span>
                <input
                  required
                  value={firstOwnerForm.username}
                  onChange={(event) => setFirstOwnerForm((current) => ({ ...current, username: event.target.value }))}
                  placeholder="Choose a username"
                  autoComplete="username"
                />
              </label>
              <label>
                <span>Create password</span>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={firstOwnerForm.password}
                  onChange={(event) => setFirstOwnerForm((current) => ({ ...current, password: event.target.value }))}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
              </label>
              <label>
                <span>Confirm password</span>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={firstOwnerForm.confirmPassword}
                  onChange={(event) => setFirstOwnerForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                  placeholder="Enter password again"
                  autoComplete="new-password"
                />
              </label>
              <button type="submit" className="primary-button login-button">Create owner account</button>
            </form>
          )}

          {licenseStatus.valid && accounts.length > 0 && (
            <form className="login-form" onSubmit={handleLogin}>
              <label>
                <span>Username</span>
                <input
                  required
                  value={loginForm.username}
                  onChange={(event) => {
                    setLoginForm((current) => ({ ...current, username: event.target.value }))
                    setLoginError('')
                  }}
                  placeholder="Enter username"
                  autoComplete="username"
                />
              </label>
              <label>
                <span>Password</span>
                <input
                  required
                  type="password"
                  value={loginForm.password}
                  onChange={(event) => {
                    setLoginForm((current) => ({ ...current, password: event.target.value }))
                    setLoginError('')
                  }}
                  placeholder="Enter password"
                  autoComplete="current-password"
                />
              </label>

              <button type="submit" className="primary-button login-button">Login</button>
            </form>
          )}

          <div className="login-meta">
            <span>Protected by local access</span>
            <div className="login-meta-actions">
              {installPrompt && (
                <button type="button" className="inline-install-button" onClick={handleInstallApp}>Install app</button>
              )}
              <strong>Developed by Devqueld AI</strong>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const navButtons = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, allowed: allowedScreens[loggedInUser.role].includes('dashboard') },
    { key: 'pos', label: 'Point of sale', icon: ShoppingCart, allowed: allowedScreens[loggedInUser.role].includes('pos') },
    { key: 'inventory', label: 'Inventory', icon: ShoppingBag, allowed: allowedScreens[loggedInUser.role].includes('inventory') },
    { key: 'menu', label: 'Menu', icon: UtensilsCrossed, allowed: allowedScreens[loggedInUser.role].includes('menu') },
    { key: 'expenses', label: 'Expenses', icon: CircleDollarSign, allowed: allowedScreens[loggedInUser.role].includes('expenses') },
    { key: 'accounts', label: 'Credit / Debit', icon: Wallet, allowed: allowedScreens[loggedInUser.role].includes('accounts') },
    { key: 'reports', label: 'Reports', icon: BarChart3, allowed: allowedScreens[loggedInUser.role].includes('reports') },
    { key: 'closing', label: 'Closing', icon: CircleDollarSign, allowed: allowedScreens[loggedInUser.role].includes('closing') },
    { key: 'settings', label: 'Settings', icon: Monitor, allowed: allowedScreens[loggedInUser.role].includes('settings') },
  ]
  const mobileNavOrder = ['dashboard', 'pos', 'reports', 'inventory', 'menu', 'expenses', 'accounts', 'closing', 'settings']
  const mobileNavItems = navButtons
    .filter((item) => item.allowed)
    .sort((first, second) => mobileNavOrder.indexOf(first.key) - mobileNavOrder.indexOf(second.key))
  const mobilePrimaryItems = mobileNavItems.slice(0, 3)
  const mobileMoreItems = mobileNavItems.slice(3)
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand-lockup" type="button" onClick={() => setScreen(allowedScreens[loggedInUser.role][0])}>
          <span className="brand-mark"><UtensilsCrossed size={21} /></span>
          <span className="brand-copy">
            <strong>Zaiqa</strong>
            <small>RESTAURANT</small>
          </span>
        </button>

        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navButtons
            .filter((item) => item.allowed)
            .map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.key}
                  className={`nav-item ${screen === item.key ? 'active' : ''}`}
                  onClick={() => setScreen(item.key as Screen)}
                  type="button"
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                  {screen === item.key && <span className="nav-active-dot" />}
                </button>
              )
            })}
        </nav>

        <div className="sidebar-bottom">
          <div className="device-card">
            <div className="device-icon"><Monitor size={16} /></div>
            <div>
              <strong>{loggedInUser.displayName}</strong>
              <span>{loggedInUser.role.toUpperCase()}</span>
            </div>
            <span className="device-status" />
          </div>
          <button className="logout-button" type="button" onClick={handleLogout} aria-label="Log out" title="Log out">
            <LogOut size={17} /><span>Log out</span>
          </button>
          <p className="sidebar-brand">Developed by Devqueld AI</p>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <span>{data.settings.restaurantName}</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{navButtons.find((item) => item.key === screen)?.label ?? 'Restaurant workspace'}</strong>
          </div>
          <div className="topbar-actions">
            <div className={`connection-pill ${online ? 'is-online' : 'is-offline'}`}>
              {online ? <Wifi size={14} /> : <WifiOff size={14} />}
              <span>{online ? 'Online · saved locally' : 'Offline · saved locally'}</span>
            </div>
            <div className="avatar">{loggedInUser.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="profile-name">
              <strong>{loggedInUser.displayName}</strong>
              <span>{loggedInUser.role[0].toUpperCase() + loggedInUser.role.slice(1)} account</span>
            </div>
            <button className="topbar-mobile-logout" type="button" onClick={handleLogout} aria-label="Log out" title="Log out">
              <LogOut size={15} />
              <span>Log out</span>
            </button>
          </div>
        </header>

        {storageError && (
          <div className="storage-alert" role="alert">
            <span>{storageError}</span>
            <button type="button" onClick={() => setStorageError(null)} aria-label="Dismiss storage warning">
              <X size={15} />
            </button>
          </div>
        )}

        {screen === 'dashboard' ? (
          <Dashboard
            dayName={displayName}
            now={now}
            todayRevenue={todayRevenue}
            todayProfit={todayProfit}
            todayExpenseTotal={todayExpenseTotal}
            todaysOrders={todaysOrders}
            todaysPaidOrders={todaysPaidOrders}
            orders={data.orders}
            menu={data.menu}
            inventory={inventory}
            onNavigate={() => setScreen(canViewScreen('pos') ? 'pos' : 'reports')}
            onInventory={() => setScreen('inventory')}
            onOpenOrder={(order) => {
              if (order.status === 'paid') {
                notify('Already paid', `${order.number} · ${order.paymentMethod ?? 'Payment recorded'}`)
                return
              }
              if (canViewScreen('pos')) openOrder(order)
              else {
                setScreen('reports')
                notify('Order recorded', `${order.number} · ${formatOrderLocation(order)} · ${order.status}. Open Reports for the full order history.`)
              }
            }}
            canCreateOrders={canViewScreen('pos')}
            isOwner={loggedInUser.role === 'owner'}
            onApplyOwnerDiscount={applyOwnerBillDiscount}
          />
        ) : screen === 'inventory' ? (
          <InventoryPanel
            inventory={inventory}
            onAdjustInventory={(itemName, amount, note) => adjustInventory(itemName, amount, note)}
            onAddInventoryItem={addInventoryItem}
            onUpdateUnitCost={updateInventoryUnitCost}
            onDeleteInventoryItem={deleteInventoryItem}
          />
        ) : screen === 'kitchen' ? (
          <KitchenDisplay
            orders={data.orders}
            onAdvanceStatus={(orderId, status) => {
              updateData((current) => ({
                ...current,
                orders: current.orders.map((order) =>
                  order.id === orderId ? { ...order, status, updatedAt: new Date().toISOString() } : order,
                ),
              }))
            }}
          />
        ) : screen === 'menu' ? (
          <MenuManagerPanel
            menu={data.menu}
            inventory={inventory}
            onAddInventoryItem={addInventoryItem}
            onUpdateMenu={(nextMenu) => updateData((current) => ({ ...current, menu: nextMenu }))}
          />
        ) : screen === 'expenses' ? (
          <ExpensePanel
            expenses={data.expenses}
            onAddExpense={(expense) => updateData((current) => ({ ...current, expenses: [expense, ...current.expenses] }))}
            onDeleteExpense={(expenseId) => updateData((current) => ({
              ...current,
              expenses: current.expenses.filter((item) => item.id !== expenseId),
            }))}
          />
        ) : screen === 'accounts' ? (
          <CreditDebitPanel
            entries={data.creditDebit}
            orders={data.orders}
            today={localDateKey(now)}
            onAdd={addCreditDebitEntry}
            onUpdate={updateCreditDebitEntry}
            onDelete={deleteCreditDebitEntry}
            onAddPayment={addCreditDebitPayment}
            onOpenOrder={openOrder}
          />
        ) : screen === 'reports' ? (
          <ReportsPanel
            orders={data.orders}
            expenses={data.expenses}
            menu={data.menu}
            closings={data.closings}
            creditDebit={data.creditDebit}
            restaurantName={data.settings.restaurantName}
            now={now}
            onOpenOrder={(order) => {
              if (order.status === 'paid') {
                notify('Already paid', `${order.number} · ${order.paymentMethod ?? 'Payment recorded'}`)
              } else if (canViewScreen('pos')) {
                openOrder(order)
              } else {
                notify('Unpaid order', `${order.number} needs a cashier to open and collect payment.`)
              }
            }}
            onPrintOrderCopy={(order) => {
              setPrintOrder(order)
              setPrintMode('receipt')
              setBillCopy(true)
            }}
          />
        ) : screen === 'closing' ? (
          <DailyClosingPanel
            orders={data.orders}
            expenses={data.expenses}
            closings={data.closings}
            creditDebit={data.creditDebit}
            closedBy={loggedInUser.displayName}
            now={now}
            onClose={(closing) => {
              updateData((current) => ({ ...current, closings: [closing, ...current.closings] }))
              notify('Shift closed', 'Closing report saved in Reports.')
              setScreen('reports')
            }}
          />
        ) : screen === 'settings' ? (
          <SettingsPanel
            settings={data.settings}
            accounts={accounts}
            tables={data.tables}
            canManageAccounts={loggedInUser.role === 'owner'}
            syncSettings={syncSettings}
            syncStatus={syncStatus}
            syncMessage={syncMessage}
            supabaseUserEmail={supabaseUserEmail}
            pendingSyncSnapshot={pendingSyncSnapshot}
            onAddAccount={handleAddAccount}
            onDeleteAccount={handleDeleteAccount}
            onChangeOwnPassword={handleChangeOwnPassword}
            onAddTable={addTableByName}
            onRemoveTable={removeTableByName}
            halls={data.halls}
            tableHalls={data.tableHalls}
            onAddHall={addHallByName}
            onAssignTableHall={assignTableHall}
            onSyncSettingsChange={setSyncSettings}
            onSupabaseSignIn={connectSupabase}
            onSupabaseSignOut={disconnectSupabase}
            onResolveSyncConflict={(choice) => { void resolveSyncConflict(choice) }}
            onSave={saveSettings}
          />
        ) : (
          <section className="screen-content pos-content">
            <div className="page-heading pos-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> QUICK SERVICE</div>
                <h1>Let’s take an order</h1>
                <p>Tap a dish to add it. Your order is saved on this device.</p>
              </div>
              <div className="service-time"><Clock3 size={15} /> {now.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</div>
            </div>

            <section className="pos-unpaid-top" aria-label="Unpaid orders grouped by order type">
              <div className="pos-unpaid-top-heading">
                <h2>Unpaid bills · grouped by service</h2>
                <span>{unpaidOrders.length}</span>
              </div>
              {unpaidOrders.length ? (
                <div className="unpaid-order-groups">
                  {(['Dine-in', 'Takeaway', 'Delivery'] as const).map((type) => {
                    const ordersOfType = unpaidOrders.filter((order) => order.orderType === type)
                    if (!ordersOfType.length) return null
                    return (
                      <section className="unpaid-order-group" key={type}>
                        <h3>{type === 'Dine-in' ? 'Table orders' : `${type} orders`} · {ordersOfType.length}</h3>
                        <div className="pos-unpaid-top-list">
                          {ordersOfType.map((order) => (
                            <button className="unpaid-order-row" key={order.id} type="button" onClick={() => openOrder(order)}>
                              <span>
                                <strong>{type === 'Dine-in' ? formatOrderLocation(order) : order.customerName || type}</strong>
                                <small>{type === 'Delivery'
                                  ? `${order.customerPhone ?? 'No phone'} · ${order.status} · ${formatTime(order.createdAt)}`
                                  : `${order.items.length} dishes · ${order.status} · ${formatTime(order.createdAt)}`}
                                  {order.discount > 0 && ` · Bill ${formatCurrency(getOrderTotalBeforeDiscount(order))} · Discount ${formatCurrency(order.discount)} · Due ${formatCurrency(order.total)}`}</small>
                              </span>
                              <strong>{formatCurrency(order.total)}</strong>
                            </button>
                          ))}
                        </div>
                      </section>
                    )
                  })}
                </div>
              ) : <p className="empty-box">No unpaid orders.</p>}
            </section>

            <section className="table-service-board" aria-label="Table status and unpaid orders">
              <div className="table-service-heading">
                <div>
                  <div className="eyebrow"><span className="eyebrow-dot" /> TABLE SERVICE</div>
                  <h2>Table status</h2>
                  <p>Select any table to open its order or start a new one.</p>
                </div>
                <div className="table-service-controls">
                  <div className="table-service-summary">
                    <span className="table-legend free"><i /> {data.tables.length - occupiedTableCount} Free</span>
                    <span className="table-legend occupied"><i /> {occupiedTableCount} Reserved</span>
                  </div>
                  {loggedInUser.role === 'cashier' && <button
                    className="add-table-button"
                    type="button"
                    onClick={() => setShowAddTable((visible) => !visible)}
                  >
                    <Plus size={15} /> Add table
                  </button>}
                  {(['Takeaway', 'Delivery'] as const).map((type) => {
                    const count = data.orders.filter((order) =>
                      order.orderType === type && order.status !== 'paid' && order.status !== 'cancelled',
                    ).length
                    return <button
                      key={type}
                      className={`add-table-button ${unpaidOrderType === type ? 'selected' : ''}`}
                      type="button"
                      onClick={() => setUnpaidOrderType((current) => current === type ? null : type)}
                    >
                      {type} orders · {count}
                    </button>
                  })}
                </div>
              </div>
              <div className="hall-filter" role="group" aria-label="Filter tables by hall">
                {['All halls', ...data.halls].map((hall) => (
                  <button
                    key={hall}
                    type="button"
                    className={selectedHall === hall ? 'selected' : ''}
                    onClick={() => setSelectedHall(hall)}
                  >{hall}</button>
                ))}
              </div>
              {showAddTable && loggedInUser.role === 'cashier' && (
                <form className="add-table-form" onSubmit={addTable}>
                  <label>
                    <span>New table name</span>
                    <input
                      autoFocus
                      maxLength={40}
                      value={newTableName}
                      onChange={(event) => setNewTableName(event.target.value)}
                      placeholder={`Table ${data.tables.length + 1}`}
                    />
                  </label>
                  <button className="primary-button" type="submit">Save table</button>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => { setShowAddTable(false); setNewTableName('') }}
                  >
                    Cancel
                  </button>
                </form>
              )}
              <div className="table-service-grid">
                {visibleHallTables.map((table) => {
                  const index = data.tables.indexOf(table)
                  const order = activeTableOrders.get(table)
                  const tableOrderCount = data.orders.filter((entry) =>
                    entry.orderType === 'Dine-in' &&
                    entry.table === table &&
                    !['paid', 'cancelled'].includes(entry.status),
                  ).length
                  const isSelected = data.orderType === 'Dine-in' && data.selectedTable === table
                  const tableStatus = order?.status ?? 'free'
                  const itemCount = order?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0
                  return (
                    <div className="service-table-group" key={table}>
                      <button
                        type="button"
                        className={`service-table-card ${tableStatus === 'free' ? 'free' : `occupied status-${tableStatus}`} ${isSelected ? 'selected' : ''}`}
                        onClick={() => selectTable(table)}
                        aria-label={order
                          ? `${table}, ${tableOrderCount} active orders, latest status ${order.status}. Open latest order`
                          : `${table}, free. Start new order`}
                      >
                        <span className="service-table-top">
                          <span className="service-table-number">{String(index + 1).padStart(2, '0')}</span>
                          <span className={`service-table-state ${order ? 'occupied' : 'free'}`}>
                            <i /> {order ? `${tableOrderCount} active` : 'Free'}
                          </span>
                        </span>
                        <strong>{table}</strong>
                        <span className="service-table-hall">{data.tableHalls[table] ?? data.halls[0] ?? 'Main Hall'}</span>
                        {order ? (
                          <>
                            <span className="service-table-order">Latest · {order.status}</span>
                            <span className="service-table-total">{formatCurrency(order.total)}</span>
                            <small>{itemCount} items · unpaid</small>
                          </>
                        ) : (
                          <>
                            <span className="service-table-order">Ready for guests</span>
                            <span className="service-table-total">—</span>
                            <small>Tap to take an order</small>
                          </>
                        )}
                      </button>
                      {tableOrderCount > 0 && (
                        <button className="table-new-party-button" type="button" onClick={() => startOrderAtTable(table)}>
                          <Plus size={13} /> New party order
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              {unpaidOrderType && (
                <div className="unpaid-orders-list">
                  <h3>Unpaid {unpaidOrderType.toLowerCase()} orders</h3>
                  {data.orders.filter((order) =>
                    order.orderType === unpaidOrderType && order.status !== 'paid' && order.status !== 'cancelled',
                  ).length ? data.orders.filter((order) =>
                    order.orderType === unpaidOrderType && order.status !== 'paid' && order.status !== 'cancelled',
                  ).map((order) => (
                    <button className="unpaid-order-row" key={order.id} type="button" onClick={() => openOrder(order)}>
                      <span>
                        <strong>{order.customerName || order.orderType}</strong>
                        <small>{order.orderType === 'Delivery'
                          ? `${order.customerPhone ?? 'No phone'} · ${order.status} · ${formatTime(order.createdAt)}`
                          : `${order.items.length} dishes · ${order.status} · ${formatTime(order.createdAt)}`}
                          {order.discount > 0 && ` · Bill ${formatCurrency(getOrderTotalBeforeDiscount(order))} · Discount ${formatCurrency(order.discount)} · Due ${formatCurrency(order.total)}`}</small>
                      </span>
                      <span className="unpaid-order-amount">
                        <strong>{formatCurrency(order.total)}</strong>
                        {order.discount > 0 && <small>Bill {formatCurrency(getOrderTotalBeforeDiscount(order))} − {formatCurrency(order.discount)}</small>}
                      </span>
                    </button>
                  )) : <p className="empty-box">No unpaid {unpaidOrderType.toLowerCase()} orders.</p>}
                </div>
              )}
            </section>

            <div className="pos-layout">
              <section className="menu-column" aria-label="Menu items">
                <div className="menu-toolbar">
                  <div className="category-tabs" role="tablist" aria-label="Menu categories">
                    {visibleCategories.map((item) => {
                      const Icon = item.icon
                      return (
                        <button
                          key={item.name}
                          className={`category-tab ${category === item.name ? 'selected' : ''}`}
                          type="button"
                          role="tab"
                          aria-selected={category === item.name}
                          onClick={() => setCategory(item.name)}
                        >
                          <Icon size={15} />
                          {item.name}
                        </button>
                      )
                    })}
                  </div>
                  <label className="search-field menu-search">
                    <Search size={16} />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Find a dish..."
                      aria-label="Search menu"
                    />
                    {search && (
                      <button type="button" onClick={() => setSearch('')} aria-label="Clear search">
                        <X size={14} />
                      </button>
                    )}
                  </label>
                </div>

                <div className="menu-grid">
                  {visibleMenu.map((item, index) => {
                    const cartQuantity = data.cart
                      .filter((entry) => entry.menuItemId === item.id)
                      .reduce((sum, entry) => sum + entry.quantity, 0)
                    return (
                      <article
                        key={item.id}
                        className={`menu-card menu-tone-${index % 6}`}
                      >
                        <button
                          type="button"
                          className="menu-card-select"
                          onClick={() => addItem(item)}
                          aria-label={`Add ${item.name}, ${formatCurrency(item.price)}`}
                        >
                          <span className="menu-card-art">
                            <img
                              className="menu-food-image"
                              src={getMenuFoodImage(item)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                            <span className="menu-emoji">{item.emoji}</span>
                            {cartQuantity > 0 && (
                              <span
                                className="item-quantity-badge"
                                aria-label={`${formatOrderQuantity(cartQuantity)} ${item.name} selected`}
                              >{formatOrderQuantity(cartQuantity)}</span>
                            )}
                          </span>
                          <span className="menu-card-copy">
                            <span className="menu-category-label">{item.category}</span>
                            <strong>{item.name}</strong>
                            <span className="menu-price">{formatCurrency(item.price)}</span>
                          </span>
                        </button>
                        <div className="menu-card-stepper" aria-label={`Adjust ${item.name} quantity by one`}>
                          <button
                            type="button"
                            disabled={cartQuantity <= 0}
                            onClick={() => changeMenuCardQuantity(item, -1)}
                            aria-label={`Remove one ${item.name}`}
                          ><Minus size={13} /></button>
                          <span>{formatOrderQuantity(cartQuantity)}</span>
                          <button
                            type="button"
                            onClick={() => addItem(item)}
                            aria-label={`Add one ${item.name}`}
                          ><Plus size={13} /></button>
                        </div>
                      </article>
                    )
                  })}
                </div>
                {visibleMenu.length === 0 && (
                  <div className="empty-menu">
                    <span className="empty-menu-icon"><Search size={21} /></span>
                    <strong>No dishes found</strong>
                    <span>Try another search or category.</span>
                    <button type="button" onClick={() => { setSearch(''); setCategory('All items') }}>Show all dishes</button>
                  </div>
                )}
              </section>

              <aside className={`order-panel ${mobileCartOpen ? 'mobile-open' : ''}`} aria-label="Current order">
                <div className="order-panel-header">
                  <div>
                    <div className="order-overline">YOUR ORDER</div>
                    <h2>{data.activeOrderId ? 'Continue order' : 'New order'}</h2>
                  </div>
                  <div className="order-count">{formatOrderQuantity(cartCount)} {cartCount === 1 ? 'item' : 'items'}</div>
                  {cartCount > 0 && (
                    <button className="mobile-cart-close" type="button" onClick={() => setMobileCartOpen(false)} aria-label="Close order">
                      <X size={18} />
                    </button>
                  )}
                </div>

                <div className="order-type-switch" role="group" aria-label="Order type">
                  {(['Dine-in', 'Takeaway', 'Delivery'] as const).map((type) => (
                    <button
                      key={type}
                      className={data.orderType === type ? 'selected' : ''}
                      type="button"
                      disabled={Boolean(data.activeOrderId) && data.orderType !== type}
                      onClick={() => updateData((current) => ({
                        ...current,
                        orderType: type,
                        selectedTable: type === 'Dine-in' ? current.selectedTable : type,
                      }))}
                    >
                      {type === 'Dine-in' ? <UtensilsCrossed size={14} /> : type === 'Takeaway' ? <ShoppingBag size={14} /> : <ArrowUpRight size={14} />}
                      {type}
                    </button>
                  ))}
                </div>

                {data.orderType === 'Dine-in' && (
                  <section className="pos-table-picker" aria-label="Select a table">
                    <span className="field-label">SELECT TABLE · REQUIRED</span>
                    <div className="hall-filter compact" role="group" aria-label="Filter tables by hall">
                      {['All halls', ...data.halls].map((hall) => (
                        <button
                          key={hall}
                          type="button"
                          className={selectedHall === hall ? 'selected' : ''}
                          onClick={() => setSelectedHall(hall)}
                        >{hall}</button>
                      ))}
                    </div>
                    <div className="pos-table-list">
                      {visibleHallTables.map((table) => {
                        const tableOrder = activeTableOrders.get(table)
                        const tableOrderCount = data.orders.filter((entry) =>
                          entry.orderType === 'Dine-in' &&
                          entry.table === table &&
                          !['paid', 'cancelled'].includes(entry.status),
                        ).length
                        return (
                          <div className="pos-table-option" key={table}>
                            <button
                              className={`${data.selectedTable === table && !data.activeOrderId ? 'selected' : ''} ${tableOrder ? 'occupied' : ''}`}
                              type="button"
                              onClick={() => selectTable(table)}
                            >
                              <span>{table}</span>
                              <small>{tableOrder ? `${tableOrderCount} active · latest ${tableOrder.status}` : 'Free'}</small>
                            </button>
                            {tableOrderCount > 0 && (
                              <button className="pos-table-new-order" type="button" onClick={() => startOrderAtTable(table)}>
                                <Plus size={12} /> New order
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )}

                <div className="pos-unpaid-shortcuts">
                  {(['Takeaway', 'Delivery'] as const).map((type) => {
                    const count = data.orders.filter((order) =>
                      order.orderType === type && order.status !== 'paid' && order.status !== 'cancelled',
                    ).length
                    return <button
                      key={type}
                      className={unpaidOrderType === type ? 'selected' : ''}
                      type="button"
                      onClick={() => setUnpaidOrderType((current) => current === type ? null : type)}
                    >{type} · {count}</button>
                  })}
                </div>
                {unpaidOrderType && (
                  <div className="unpaid-orders-list pos-unpaid-list">
                    <h3>Unpaid {unpaidOrderType.toLowerCase()}</h3>
                    {data.orders.filter((order) =>
                      order.orderType === unpaidOrderType && order.status !== 'paid' && order.status !== 'cancelled',
                    ).map((order) => (
                      <button className="unpaid-order-row" key={order.id} type="button" onClick={() => openOrder(order)}>
                        <span>
                          <strong>{order.number}</strong>
                          <small>{order.orderType === 'Delivery' ? `${order.customerName ?? 'Delivery'} · ${order.customerPhone ?? 'No phone'} · ${order.status}` : order.status}</small>
                        </span>
                        <strong>{formatCurrency(order.total)}</strong>
                      </button>
                    ))}
                    {!data.orders.some((order) =>
                      order.orderType === unpaidOrderType && order.status !== 'paid' && order.status !== 'cancelled',
                    ) && <p className="empty-box">No unpaid {unpaidOrderType.toLowerCase()} orders.</p>}
                  </div>
                )}

                {data.orderType !== 'Dine-in' && (
                  <div className="order-location">
                    <span className="location-dot" />
                    <span>{data.orderType === 'Delivery' ? 'Home delivery' : 'Takeaway counter'}</span>
                    <Check size={15} />
                  </div>
                )}

                {data.orderType === 'Dine-in' && data.activeOrderId && (
                  <label className="move-table-field">
                    <span>Move this order to a free table</span>
                    <select value="" onChange={(event) => {
                      if (event.target.value) moveActiveOrderToTable(event.target.value)
                    }}>
                      <option value="">Current: {activeOrder?.hall ?? data.tableHalls[data.selectedTable] ?? 'Main Hall'} · {data.selectedTable}</option>
                      {data.tables.filter((table) => table !== data.selectedTable && !activeTableOrders.has(table)).map((table) => (
                        <option key={table} value={table}>{data.tableHalls[table] ?? data.halls[0] ?? 'Main Hall'} · {table}</option>
                      ))}
                    </select>
                  </label>
                )}

                {data.orderType === 'Delivery' && (
                  <section className="delivery-customer-fields" aria-label="Delivery customer information">
                    <strong>Delivery customer · all fields required</strong>
                    <label>
                      <span>Customer name</span>
                      <input
                        required
                        aria-required="true"
                        value={data.deliveryDetails.name}
                        disabled={billFinalized}
                        onChange={(event) => updateData((current) => ({
                          ...current,
                          deliveryDetails: { ...current.deliveryDetails, name: event.target.value },
                        }))}
                        placeholder="Customer name"
                      />
                    </label>
                    <label>
                      <span>Contact number</span>
                      <input
                        required
                        aria-required="true"
                        type="tel"
                        value={data.deliveryDetails.phone}
                        disabled={billFinalized}
                        onChange={(event) => updateData((current) => ({
                          ...current,
                          deliveryDetails: { ...current.deliveryDetails, phone: event.target.value },
                        }))}
                        placeholder="03xx xxxxxxx"
                      />
                    </label>
                    <label>
                      <span>Delivery address</span>
                      <textarea
                        required
                        aria-required="true"
                        rows={2}
                        value={data.deliveryDetails.address}
                        disabled={billFinalized}
                        onChange={(event) => updateData((current) => ({
                          ...current,
                          deliveryDetails: { ...current.deliveryDetails, address: event.target.value },
                        }))}
                        placeholder="House, street, landmark"
                      />
                    </label>
                  </section>
                )}

                <div className="order-items">
                  {data.cart.length === 0 ? (
                    <div className="empty-order">
                      <div className="empty-order-icon"><ShoppingCart size={22} /></div>
                      <strong>Your order is empty</strong>
                      <span>Tap any dish to add it here</span>
                    </div>
                  ) : (
                    data.cart.map((entry) => {
                      const item = menuSelections.find((menuItem) => menuItem.id === entry.menuItemId)
                      if (!item) return null
                      return (
                        <div className="order-line" key={entry.lineId ?? entry.menuItemId}>
                          <span className="order-line-emoji">{item.emoji}</span>
                          <div className="order-line-copy">
                            <strong>{item.name}</strong>
                            {billFinalized ? (
                              <span>{formatCurrency(activeOrder?.items.find((savedItem) => (savedItem.lineId ?? savedItem.menuItemId) === (entry.lineId ?? entry.menuItemId))?.price ?? getCartEntryUnitPrice(entry, item))} each</span>
                            ) : (
                              <label className="cart-price-edit">
                                <span>Rs</span>
                                <input
                                  aria-label={`Unit price for ${item.name}`}
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={getCartEntryUnitPrice(entry, item)}
                                  onChange={(event) => {
                                    const price = Number(event.target.value)
                                    if (!Number.isFinite(price) || price < 0) return
                                    updateData((current) => ({
                                      ...current,
                                      cart: current.cart.map((cartEntry) => (cartEntry.lineId ?? cartEntry.menuItemId) === (entry.lineId ?? entry.menuItemId)
                                        ? { ...cartEntry, price: Math.max(0, price - getPlatterSurcharge(cartEntry.platterContents)) }
                                        : cartEntry),
                                    }))
                                  }}
                                />
                              </label>
                            )}
                            {entry.platterContents && (
                              <>
                                <span className="platter-order-contents">
                                  {entry.platterContents.filter((component) => component.quantity > 0)
                                    .map((component) => `${component.quantity}× ${component.name}`).join(' · ') || 'Contents removed'}
                                </span>
                                {!billFinalized && (
                                  <button
                                    type="button"
                                    className="platter-edit-button"
                                    onClick={() => {
                                      const platter = data.menu.find((menuItem) => menuItem.id === entry.menuItemId)
                                      if (platter) setPlatterEditor({ menuItem: platter, lineId: entry.lineId, contents: entry.platterContents ?? [] })
                                    }}
                                  >Customize platter</button>
                                )}
                              </>
                            )}
                          </div>
                          <OrderQuantityControl
                            key={`${data.activeOrderId ?? 'new'}-${entry.lineId ?? item.id}`}
                            quantity={entry.quantity}
                            step={getMenuOrderQuantityStep(item)}
                            disabled={billFinalized}
                            itemName={item.name}
                            onStep={(direction) => changeQuantity(entry.lineId ?? item.id, direction, getMenuOrderQuantityStep(item))}
                            onChange={(quantity) => setQuantity(entry.lineId ?? item.id, quantity)}
                          />
                            <strong className="order-line-total">{formatCurrency(((billFinalized
                              ? activeOrder?.items.find((savedItem) => (savedItem.lineId ?? savedItem.menuItemId) === (entry.lineId ?? entry.menuItemId))?.price
                              : undefined) ?? getCartEntryUnitPrice(entry, item)) * entry.quantity)}</strong>
                        </div>
                      )
                    })
                  )}
                </div>

                <div className="order-calculation">
                  <div className="total-row"><span>Subtotal</span><strong>{formatCurrency(displayedSubtotal)}</strong></div>
                  {discount > 0 && (
                    <div className="total-row discount-row">
                      <span>Discount{displayedSubtotal ? ` · ${(discount / displayedSubtotal * 100).toFixed(2)}%` : ''}</span>
                      <strong>− {formatCurrency(discount)}</strong>
                    </div>
                  )}
                  {loggedInUser.role !== 'waiter' && (
                    <label className="discount-field">
                      <span>Discount amount (Rs)</span>
                      <span className="discount-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max={cartSubtotal}
                          step="0.01"
                          value={billFinalized ? discount : data.discount || ''}
                          placeholder="0"
                          disabled={billFinalized}
                          aria-label="Discount amount"
                          onChange={(event) => {
                            const amount = Number(event.target.value)
                            updateData((current) => ({
                              ...current,
                              discount: Number.isFinite(amount) ? Math.min(cartSubtotal, Math.max(0, amount)) : 0,
                            }))
                          }}
                        />
                      </span>
                    </label>
                  )}
                  {loggedInUser.role !== 'waiter' && (
                    <label className="discount-field">
                      <span>Discount (%)</span>
                      <span className="discount-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={cartSubtotal ? (discount / cartSubtotal * 100).toFixed(2) : ''}
                          placeholder="0"
                          disabled={billFinalized}
                          aria-label="Discount percentage"
                          onChange={(event) => {
                            const percent = Number(event.target.value)
                            updateData((current) => ({
                              ...current,
                              discount: Number.isFinite(percent)
                                ? Math.round(cartSubtotal * Math.min(100, Math.max(0, percent))) / 100
                                : 0,
                            }))
                          }}
                        />
                      </span>
                    </label>
                  )}
                  {loggedInUser.role !== 'waiter' && (
                    <label className="discount-field">
                      <span>Tax (%)</span>
                      <span className="discount-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={taxRate || ''}
                          placeholder="0"
                          disabled={billFinalized}
                          aria-label="Optional tax percentage"
                          onChange={(event) => {
                            const amount = Number(event.target.value)
                            updateData((current) => ({
                              ...current,
                              taxRate: Number.isFinite(amount) ? Math.min(100, Math.max(0, amount)) : 0,
                            }))
                          }}
                        />
                      </span>
                    </label>
                  )}
                  {taxAmount > 0 && <div className="total-row"><span>Tax · {taxRate}%</span><strong>{formatCurrency(taxAmount)}</strong></div>}
                  <div className="grand-total"><span>Total due</span><strong>{formatCurrency(cartTotal)}</strong></div>
                </div>

                {loggedInUser.role !== 'waiter' && <div className="payment-selector">
                  <span className="field-label">PAYMENT METHOD</span>
                  <div className="payment-options">
                    <button
                      type="button"
                      className={paymentMethod === 'Cash' ? 'selected' : ''}
                      onClick={() => setPaymentMethod('Cash')}
                    ><Wallet size={15} /> Cash</button>
                    <button
                      type="button"
                      className={paymentMethod === 'Easypaisa' ? 'selected' : ''}
                      onClick={() => setPaymentMethod('Easypaisa')}
                    ><CreditCard size={15} /> Easypaisa</button>
                    <button
                      type="button"
                      className={paymentMethod === 'Bank' ? 'selected' : ''}
                      onClick={() => setPaymentMethod('Bank')}
                    ><CreditCard size={15} /> Bank</button>
                  </div>
                </div>}

                <div className="order-actions">
                  {loggedInUser.role === 'waiter' ? (
                    <button className="kot-button" type="button" onClick={createWaiterOrder} disabled={cartCount === 0}>
                      <ChefHat size={16} /> Create KOT &amp; send to kitchen
                    </button>
                  ) : <button
                    className="kot-button"
                    type="button"
                    onClick={sendOrderToKitchen}
                    disabled={cartCount === 0 || billFinalized}
                  >
                    <ChefHat size={16} /> Send KOT to kitchen
                  </button>}
                  {loggedInUser.role === 'cashier' && !billFinalized && <button className="bill-button" type="button" onClick={generateBill} disabled={cartCount === 0 || !data.activeOrderId} title={!data.activeOrderId ? 'Send the order to the kitchen first' : 'Generate and print the bill'}>
                    <span>{data.activeOrderId ? 'Generate bill' : 'Send order first'}</span><span>{formatCurrency(cartTotal)} <ArrowUpRight size={15} /></span>
                  </button>}
                  {loggedInUser.role === 'cashier' && activeOrder?.status === 'billed' && !billFinalized && (
                    <button className="new-order-button" type="button" onClick={() => {
                      setPrintOrder(activeOrder)
                      setPrintMode('receipt')
                      setBillCopy(true)
                    }}>
                      <Printer size={15} /> Print bill copy
                    </button>
                  )}
                  {loggedInUser.role === 'cashier' && activeOrder?.status === 'billed' && billFinalized && (
                    <button className="new-order-button" type="button" onClick={() => setEditingBillOrderId(activeOrder.id)}>
                      Edit unpaid bill
                    </button>
                  )}
                  {loggedInUser.role === 'cashier' && activeOrder?.status === 'billed' && !billFinalized && (
                    <button className="new-order-button" type="button" onClick={() => openOrder(activeOrder)}>
                      Cancel bill edits
                    </button>
                  )}
                  {loggedInUser.role === 'cashier' && data.activeOrderId && (
                    <button className="bill-button" type="button" onClick={markOrderPaid} disabled={activeOrder?.status !== 'billed' || editingBillOrderId === activeOrder?.id}>
                      <span>Mark paid · {paymentMethod}</span><span>{formatCurrency(cartTotal)} <Check size={15} /></span>
                    </button>
                  )}
                  {(data.cart.length > 0 || data.activeOrderId) && (
                    <div className={`order-action-pair ${canCancelActiveOrder ? '' : 'single'}`}>
                      {canCancelActiveOrder && (
                        <button className="new-order-button cancel-order-button" type="button" onClick={cancelActiveOrder}>Cancel order</button>
                      )}
                      <button className="new-order-button start-new-order-button" type="button" onClick={startNewOrder}>
                        Start new order
                      </button>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </section>
        )}

        <footer className="app-footer">
          <span>Made for smooth service, from first chai to last call.</span>
          <strong>Developed by Devqueld AI</strong>
        </footer>
        {mobileMenuOpen && (
          <>
            <button
              className="mobile-nav-backdrop"
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div id="mobile-more-menu" className="mobile-more-menu" role="group" aria-label="More navigation">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.key}
                    className={screen === item.key ? 'active' : ''}
                    type="button"
                    onClick={() => {
                      setScreen(item.key as Screen)
                      setMobileCartOpen(false)
                      setMobileMenuOpen(false)
                    }}
                  >
                    <Icon size={19} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
              <button className="mobile-more-logout" type="button" onClick={handleLogout}>
                <LogOut size={19} />
                <span>Log out</span>
              </button>
            </div>
          </>
        )}
        <nav className={`mobile-nav ${mobileMoreItems.length === 0 ? 'compact' : ''}`} aria-label="Mobile navigation">
          {mobilePrimaryItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.key}
                className={screen === item.key ? 'active' : ''}
                type="button"
                aria-current={screen === item.key ? 'page' : undefined}
                onClick={() => {
                  setScreen(item.key as Screen)
                  setMobileCartOpen(false)
                  setMobileMenuOpen(false)
                }}
              >
                <Icon size={19} />
                <span>{item.key === 'pos' ? 'POS' : item.key === 'kitchen' ? 'Kitchen' : item.label}</span>
                {item.key === 'pos' && cartCount > 0 && <i>{formatOrderQuantity(cartCount)}</i>}
              </button>
            )
          })}
          {mobileMoreItems.length > 0 ? (
            <button
              className={mobileMenuOpen || mobileMoreItems.some((item) => item.key === screen) ? 'active' : ''}
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-more-menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={19} />
              <span>More</span>
            </button>
          ) : (
            <button className="mobile-logout-button" type="button" onClick={handleLogout}>
              <LogOut size={19} />
              <span>Log out</span>
            </button>
          )}
        </nav>
        {screen === 'pos' && cartCount > 0 && !mobileCartOpen && (
          <button className="mobile-view-cart" type="button" onClick={() => setMobileCartOpen(true)}>
            <span><ShoppingCart size={17} /> View order · {formatOrderQuantity(cartCount)}</span>
            <strong>{formatCurrency(cartTotal)}</strong>
          </button>
        )}
      </main>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-check"><Check size={17} /></span>
          <span><strong>{toast.title}</strong><small>{toast.detail}</small></span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}

      {platterEditor && (
        <PlatterCustomizer
          item={platterEditor.menuItem}
          menu={data.menu}
          contents={platterEditor.contents}
          isEditing={Boolean(platterEditor.lineId)}
          onSave={savePlatterContents}
          onClose={() => setPlatterEditor(null)}
        />
      )}

      {printOrder && printMode && (
        <div className="print-preview-backdrop">
          <section className="print-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="print-preview-title">
            <header className="print-preview-header">
              <div>
                <span>PRINT CONFIRMATION</span>
                <h2 id="print-preview-title">{printMode === 'kot' ? 'Kitchen order ticket' : billCopy ? 'Customer bill · copy' : 'Customer bill'}</h2>
                <p>{pendingBillOrder
                  ? 'Review the complete bill before locking it. Cancel leaves the order unchanged.'
                  : billCopy
                    ? 'This is a copy of the same bill; it will not create another order or payment.'
                    : 'Review the complete document. The next screen lets you print, save as PDF, or cancel.'}</p>
              </div>
              <button type="button" className="mobile-cart-close" onClick={cancelPrintPreview} aria-label="Close print preview">
                <X size={18} />
              </button>
            </header>
            <div className="print-preview-scroll">
              <div className="print-preview-sheet">
                <ReceiptDocument
                  order={printOrder}
                  mode={printMode}
                  isCopy={billCopy}
                  settings={data.settings}
                  thankYouMessage={data.thankYouMessage}
                />
              </div>
            </div>
            <footer className="print-preview-actions">
              <button type="button" className="secondary-button" onClick={cancelPrintPreview}>Cancel</button>
              <button type="button" className="primary-button" onClick={confirmPrintDocument}>
                <Printer size={15} /> {pendingBillOrder ? 'Confirm bill & Print / Save PDF' : 'Print / Save PDF'}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  )
}

function ReceiptDocument({
  order,
  mode,
  isCopy,
  settings,
  thankYouMessage,
}: {
  order: Order
  mode: Exclude<PrintMode, null>
  isCopy: boolean
  settings: RestaurantSettings
  thankYouMessage: string
}) {
  const isKitchenTicket = mode === 'kot'
  const phoneNumbers = getRestaurantPhoneNumbers(settings.phone)
  return (
    <section className={`print-document receipt-${settings.printerSize} ${mode}`} aria-label={isKitchenTicket ? 'Kitchen order ticket' : 'Customer receipt'}>
      <div className="print-brand">{settings.restaurantName.toUpperCase()}</div>
      <div className="print-subtitle">{isKitchenTicket
        ? order.kitchenNotice === 'table-moved'
          ? 'TABLE CHANGE NOTICE'
          : order.kitchenUpdate ? 'KITCHEN ORDER TICKET · ADDITIONAL ITEMS' : 'KITCHEN ORDER TICKET'
        : isCopy ? 'CUSTOMER RECEIPT · COPY' : 'CUSTOMER RECEIPT'}</div>
      <div className="print-rule" />
      <div className="print-meta"><span>Order {order.number}</span><span>{formatTime(order.createdAt)}</span></div>
      <div className="print-meta"><span>{order.orderType}</span><span>{formatOrderLocation(order)}</span></div>
      {isKitchenTicket && order.kitchenNotice === 'table-moved' && order.previousTable && (
        <div className="print-meta"><strong>Moved from</strong><span>{order.previousTable}</span></div>
      )}
      {order.orderType === 'Delivery' && (
        <div className="print-delivery-details">
          {order.customerName && <div className="print-delivery-row"><strong>Customer</strong><span>{order.customerName}</span></div>}
          {order.customerPhone && <div className="print-delivery-row"><strong>Phone</strong><span>{order.customerPhone}</span></div>}
          {order.deliveryAddress && <div className="print-delivery-row"><strong>Address</strong><span>{order.deliveryAddress}</span></div>}
        </div>
      )}
      <div className="print-rule" />
      {order.items.map((item) => (
        <div className="print-order-item" key={item.lineId ?? item.menuItemId}>
          <div className="print-line">
            <span>{formatOrderQuantity(item.quantity)} × {item.name}</span>
            {!isKitchenTicket && <span>{formatCurrency(item.price * item.quantity)}</span>}
          </div>
          {isKitchenTicket && item.platterContents?.some((component) => component.quantity > 0) && (
            <div className="print-component-heading">PLATTER CONTENTS</div>
          )}
          {item.platterContents?.filter((component) => component.quantity > 0).map((component) => (
            <div className={`print-component-line ${isKitchenTicket ? 'kitchen-component-line' : ''}`} key={component.id}>
              <span>{isKitchenTicket ? `- ${component.quantity} × ${component.name}` : `${component.quantity} × ${component.name}`}</span>
              {!isKitchenTicket && getPlatterComponentSurcharge(component) > 0 && (
                <span>+{formatCurrency(getPlatterComponentSurcharge(component))}</span>
              )}
            </div>
          ))}
        </div>
      ))}
      {!isKitchenTicket && (
        <>
          <div className="print-rule" />
          {(order.tax ?? 0) > 0 && <div className="print-meta"><span>Tax{order.taxRate ? ` · ${order.taxRate}%` : ''}</span><span>{formatCurrency(order.tax ?? 0)}</span></div>}
          <div className="print-total"><span>Total</span><strong>{formatCurrency(order.total)}</strong></div>
          {order.status === 'paid' && <div className="print-meta"><span>Paid by</span><span>{order.paymentMethod === 'Account' || order.paymentMethod === 'Card' ? 'Bank' : order.paymentMethod}</span></div>}
          <p className="print-thanks">{thankYouMessage}</p>
          {phoneNumbers.length > 0 && <div className="print-phone">Phone: {phoneNumbers.join(' · ')}</div>}
        </>
      )}
    </section>
  )
}

function OrderQuantityControl({
  quantity,
  step,
  disabled,
  itemName,
  onStep,
  onChange,
}: {
  quantity: number
  step: number
  disabled: boolean
  itemName: string
  onStep: (direction: -1 | 1) => void
  onChange: (quantity: number) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="quantity-control">
      <button type="button" disabled={disabled} onClick={() => {
        const nextQuantity = stepOrderQuantity(quantity, -1, step)
        if (inputRef.current) inputRef.current.value = String(nextQuantity)
        onStep(-1)
      }} aria-label={`Reduce ${itemName} by ${formatOrderQuantity(step)}`}>
        <Minus size={13} />
      </button>
      <input
        ref={inputRef}
        className="quantity-input"
        type="number"
        min="0.001"
        step="0.001"
        defaultValue={formatOrderQuantity(quantity)}
        disabled={disabled}
        aria-label={`Quantity for ${itemName}`}
        onChange={(event) => {
          const value = event.currentTarget.value
          const quantityValue = Number(value)
          if (value.trim() && Number.isFinite(quantityValue) && quantityValue > 0) onChange(quantityValue)
        }}
        onBlur={(event) => {
          const quantityValue = Number(event.currentTarget.value)
          if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
            event.currentTarget.value = String(quantity)
            return
          }
          const rounded = roundOrderQuantity(quantityValue)
          event.currentTarget.value = String(rounded)
          onChange(rounded)
        }}
      />
      <button type="button" disabled={disabled} onClick={() => {
        const nextQuantity = stepOrderQuantity(quantity, 1, step)
        if (inputRef.current) inputRef.current.value = String(nextQuantity)
        onStep(1)
      }} aria-label={`Increase ${itemName} by ${formatOrderQuantity(step)}`}>
        <Plus size={13} />
      </button>
    </div>
  )
}

function KitchenDisplay({
  orders,
  onAdvanceStatus,
}: {
  orders: Order[]
  onAdvanceStatus: (orderId: string, status: Order['status']) => void
}) {
  const kitchenOrders = orders.filter(
    (order) => order.status === 'pending' || order.status === 'preparing' || order.status === 'ready',
  )

  return (
    <section className="screen-content kitchen-content">
      <div className="page-heading pos-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> KITCHEN DISPLAY</div>
          <h1>Live orders board</h1>
          <p>Track the rush and change each ticket by a single tap.</p>
        </div>
        <div className="service-time"><Clock3 size={15} /> {new Date().toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</div>
      </div>

      <div className="kitchen-grid">
        {kitchenOrders.length === 0 ? (
          <div className="kitchen-empty">
            <span>🍽️</span>
            <strong>No active kitchen tickets</strong>
            <small>New tickets appear here when the restaurant data syncs.</small>
          </div>
        ) : (
          kitchenOrders.map((order) => (
            <article
              key={order.id}
              className={`kitchen-card status-${order.status}`}
            >
              <div className="kitchen-card-top">
                <div>
                  <small>{order.number}</small>
                  <strong>{formatOrderLocation(order)}</strong>
                </div>
                <span>{order.status}</span>
              </div>

              {order.orderType === 'Delivery' && (
                <div className="kitchen-delivery-details">
                  <strong>{order.customerName} · {order.customerPhone}</strong>
                  <span>{order.deliveryAddress}</span>
                </div>
              )}

              <ul className="kitchen-items">
                {order.items.map((item) => (
                  <Fragment key={`${order.id}-${item.lineId ?? item.menuItemId}`}>
                    <li>
                      <span>{formatOrderQuantity(item.quantity)}×</span>
                      <strong>{item.name}</strong>
                    </li>
                    {item.platterContents?.filter((component) => component.quantity > 0).map((component) => (
                      <li className="kitchen-platter-component" key={`${item.lineId ?? item.menuItemId}-${component.id}`}>
                        <span>{component.quantity}×</span>
                        <strong>{component.name}</strong>
                      </li>
                    ))}
                  </Fragment>
                ))}
              </ul>

              <div className="kitchen-actions">
                {order.status === 'pending' && (
                  <button type="button" onClick={() => onAdvanceStatus(order.id, 'preparing')}>Preparing</button>
                )}
                {order.status === 'preparing' && (
                  <button type="button" onClick={() => onAdvanceStatus(order.id, 'ready')}>Ready</button>
                )}
                {order.status === 'ready' && (
                  <button type="button" onClick={() => onAdvanceStatus(order.id, 'served')}>Served</button>
                )}
                {order.status === 'served' && (
                  <button type="button" className="muted" disabled>Served</button>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  )
}

function InventoryPanel({
  inventory,
  onAdjustInventory,
  onAddInventoryItem,
  onUpdateUnitCost,
  onDeleteInventoryItem,
}: {
  inventory: InventoryItem[]
  onAdjustInventory: (name: string, amount: number, note: string) => void
  onAddInventoryItem: (item: Omit<InventoryItem, 'history'>) => boolean
  onUpdateUnitCost: (name: string, unitCost: number) => boolean
  onDeleteInventoryItem: (name: string) => void
}) {
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [unitCosts, setUnitCosts] = useState<Record<string, string>>({})
  const [showLowStockOnly, setShowLowStockOnly] = useState(false)
  const [newItem, setNewItem] = useState({ name: '', unit: 'kg', stock: '0', alertThreshold: '1', unitCost: '0' })
  const [addItemError, setAddItemError] = useState('')
  const lowStock = inventory.filter((item) => item.stock <= item.alertThreshold)
  const totalStockValue = inventory.reduce((sum, item) => sum + item.stock * item.unitCost, 0)
  const visibleInventory = showLowStockOnly ? lowStock : inventory
  const addItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = newItem.name.trim()
    const unit = newItem.unit.trim()
    const stock = Number(newItem.stock)
    const alertThreshold = Number(newItem.alertThreshold)
    const unitCost = Number(newItem.unitCost)
    if (!name || !unit || ![stock, alertThreshold, unitCost].every(Number.isFinite) || stock < 0 || alertThreshold < 0 || unitCost < 0) {
      setAddItemError('Enter an item name and unit, with valid non-negative quantities and cost.')
      return
    }
    if (inventory.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setAddItemError('An inventory item with this name already exists.')
      return
    }
    if (onAddInventoryItem({ name, unit, stock, alertThreshold, unitCost })) {
      setNewItem({ name: '', unit: 'kg', stock: '0', alertThreshold: '1', unitCost: '0' })
      setAddItemError('')
    }
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> INVENTORY</div>
          <h1>Ingredient control</h1>
          <p>Track stock, low alerts, and live kitchen consumption.</p>
        </div>
        <div className="service-time"><ShoppingBag size={15} /> {formatCurrency(totalStockValue)}</div>
      </div>

      <div className="inventory-highlight-row">
        <div className="inventory-stat-card">
          <span>Total stock value</span>
          <strong>{formatCurrency(totalStockValue)}</strong>
        </div>
        <button
          type="button"
          className={`inventory-stat-card inventory-stat-card-button warning ${showLowStockOnly ? 'selected' : ''}`}
          aria-label={`${lowStock.length} low stock items. ${showLowStockOnly ? 'Show all inventory' : 'Show low stock items'}.`}
          aria-pressed={showLowStockOnly}
          onClick={() => setShowLowStockOnly((show) => !show)}
        >
          <span>{showLowStockOnly ? 'Low stock items · showing list' : 'Low stock alerts · click to view'}</span>
          <strong>{lowStock.length}</strong>
        </button>
      </div>

      <form className="panel form-panel inventory-add-panel" onSubmit={addItem}>
        <div className="panel-heading-row">
          <div>
            <h2>Add inventory item</h2>
            <p>Create a new ingredient or supply to track its stock and value.</p>
          </div>
        </div>
        <div className="form-grid">
          <label className="full-span">
            <span>Item name</span>
            <input required maxLength={60} value={newItem.name} onChange={(event) => setNewItem((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Yogurt" />
          </label>
          <label>
            <span>Unit</span>
            <input required maxLength={16} value={newItem.unit} onChange={(event) => setNewItem((current) => ({ ...current, unit: event.target.value }))} placeholder="kg, L, pcs" />
          </label>
          <label>
            <span>Starting stock</span>
            <input required type="number" min="0" step="0.01" value={newItem.stock} onChange={(event) => setNewItem((current) => ({ ...current, stock: event.target.value }))} />
          </label>
          <label>
            <span>Low-stock alert at</span>
            <input required type="number" min="0" step="0.01" value={newItem.alertThreshold} onChange={(event) => setNewItem((current) => ({ ...current, alertThreshold: event.target.value }))} />
          </label>
          <label>
            <span>Cost per unit (Rs)</span>
            <input required type="number" min="0" step="0.01" value={newItem.unitCost} onChange={(event) => setNewItem((current) => ({ ...current, unitCost: event.target.value }))} />
          </label>
        </div>
        <div className="settings-actions">
          <button className="primary-button" type="submit"><Plus size={15} /> Add inventory item</button>
        </div>
        {addItemError && <p className="sync-message error" role="alert">{addItemError}</p>}
      </form>

      <div className="inventory-grid">
        {visibleInventory.length === 0 ? (
          <div className="empty-box">
            {showLowStockOnly ? 'No low stock ingredients right now.' : 'No inventory items yet.'}
          </div>
        ) : visibleInventory.map((item) => (
          <article key={item.name} className={`inventory-card ${item.stock <= item.alertThreshold ? 'low' : ''}`}>
            <div className="inventory-card-top">
              <span>{item.name}</span>
              <span className="inventory-card-status">
                {item.stock <= item.alertThreshold && <strong>Low stock</strong>}
                <button type="button" className="chip danger" onClick={() => onDeleteInventoryItem(item.name)}>
                  Remove
                </button>
              </span>
            </div>
            <div className="inventory-card-body">
              <h3>{formatQuantity(item.stock)} {item.unit}</h3>
              <small>Critical: {formatQuantity(item.alertThreshold)} {item.unit}</small>
            </div>
            <div className="inventory-bar">
              <span style={{ width: `${Math.min(100, (item.stock / (item.alertThreshold * 2)) * 100)}%` }} />
            </div>
            <div className="inventory-cost-editor">
              <label>
                <span>Cost per {item.unit} (Rs)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label={`Cost per ${item.unit} for ${item.name}`}
                  value={unitCosts[item.name] ?? String(item.unitCost)}
                  onChange={(event) => setUnitCosts((current) => ({ ...current, [item.name]: event.target.value }))}
                />
              </label>
              <button type="button" className="secondary" disabled={
                (unitCosts[item.name] ?? String(item.unitCost)).trim() === '' ||
                !Number.isFinite(Number(unitCosts[item.name] ?? item.unitCost)) ||
                Number(unitCosts[item.name] ?? item.unitCost) < 0
              } onClick={() => {
                const enteredCost = unitCosts[item.name] ?? String(item.unitCost)
                const unitCost = Number(enteredCost)
                if (enteredCost.trim() !== '' && onUpdateUnitCost(item.name, unitCost)) {
                  setUnitCosts((current) => ({ ...current, [item.name]: String(unitCost) }))
                }
              }}>Save cost</button>
            </div>
            <div className="inventory-actions">
              <input
                type="number"
                min="0"
                step="0.01"
                aria-label={`Quantity of ${item.name}`}
                placeholder="Qty"
                value={quantities[item.name] ?? ''}
                onChange={(event) => setQuantities((current) => ({ ...current, [item.name]: event.target.value }))}
              />
              <button type="button" onClick={() => {
                const amount = Number(quantities[item.name])
                if (amount > 0) onAdjustInventory(item.name, amount, 'Manual stock added')
              }}>+ Add</button>
              <button type="button" className="secondary" onClick={() => {
                const amount = Number(quantities[item.name])
                if (amount > 0) onAdjustInventory(item.name, -amount, 'Manual stock usage')
              }}>− Use</button>
              <button type="button" className="secondary" onClick={() => {
                const amount = Number(quantities[item.name])
                if (quantities[item.name] !== undefined && amount >= 0) onAdjustInventory(item.name, amount - item.stock, 'Manual stock count correction')
              }}>Set</button>
            </div>
            <div className="inventory-history">
              {item.history.slice(0, 3).map((entry) => (
                <span key={entry.id} className={entry.change >= 0 ? 'positive' : 'negative'}>
                  {entry.change >= 0 ? '+' : ''}{formatQuantity(entry.change)} {entry.note}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function MenuRecipeEditor({
  recipe,
  inventory,
  onChange,
  onAddInventoryItem,
}: {
  recipe: Record<string, number>
  inventory: InventoryItem[]
  onChange: (nextRecipe: Record<string, number>) => void
  onAddInventoryItem: (item: Omit<InventoryItem, 'history'>) => boolean
}) {
  const [existingIngredient, setExistingIngredient] = useState('')
  const [existingAmount, setExistingAmount] = useState('')
  const [newIngredient, setNewIngredient] = useState({ name: '', unit: 'kg', amount: '' })
  const [error, setError] = useState('')
  const recipeEntries = Object.entries(recipe).filter(([, amount]) => Number(amount) > 0)
  const availableIngredients = inventory.filter((item) => !recipeEntries.some(([name]) => name === item.name))

  const addIngredientToRecipe = (name: string, amount: number) => {
    if (recipeEntries.some(([entryName]) => entryName === name)) {
      setError(`${name} is already in this recipe.`)
      return false
    }
    onChange({ ...recipe, [name]: amount })
    setError('')
    return true
  }

  const addExistingIngredient = () => {
    const amount = Number(existingAmount)
    if (!existingIngredient || !Number.isFinite(amount) || amount <= 0) {
      setError('Choose an ingredient and enter an amount greater than zero.')
      return
    }
    if (addIngredientToRecipe(existingIngredient, amount)) {
      setExistingIngredient('')
      setExistingAmount('')
    }
  }

  const createIngredient = () => {
    const name = newIngredient.name.trim()
    const unit = newIngredient.unit.trim()
    const amount = Number(newIngredient.amount)
    if (!name || !unit || !Number.isFinite(amount) || amount <= 0) {
      setError('Enter an ingredient name, unit, and recipe amount greater than zero.')
      return
    }

    const existing = inventory.find((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    if (existing) {
      if (addIngredientToRecipe(existing.name, amount)) {
        setNewIngredient({ name: '', unit: 'kg', amount: '' })
      }
      return
    }

    if (!onAddInventoryItem({ name, unit, stock: 0, alertThreshold: 1, unitCost: 0 })) {
      setError(`${name} could not be added. Check the inventory list and try again.`)
      return
    }
    if (addIngredientToRecipe(name, amount)) {
      setNewIngredient({ name: '', unit: 'kg', amount: '' })
    }
  }

  const updateAmount = (name: string, value: string) => {
    const amount = Number(value)
    if (!value || !Number.isFinite(amount) || amount <= 0) {
      const nextRecipe = { ...recipe }
      delete nextRecipe[name]
      onChange(nextRecipe)
      return
    }
    onChange({ ...recipe, [name]: amount })
  }

  const removeIngredient = (name: string) => {
    const nextRecipe = { ...recipe }
    delete nextRecipe[name]
    onChange(nextRecipe)
  }

  return (
    <div className="recipe-editor-content">
      <p>Amounts are per full serving. New ingredients start with zero stock; add stock later from Inventory before selling dishes that use them.</p>
      {recipeEntries.length > 0 ? (
        <div className="recipe-ingredient-list">
          {recipeEntries.map(([name, amount]) => {
            const inventoryItem = inventory.find((item) => item.name === name)
            return (
              <div key={name} className="recipe-ingredient-row">
                <div>
                  <strong>{name}</strong>
                  <small>{inventoryItem?.unit ?? 'unit'} per full serving</small>
                </div>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  aria-label={`${name} amount per full serving`}
                  onChange={(event) => updateAmount(name, event.target.value)}
                />
                <button type="button" className="chip danger" onClick={() => removeIngredient(name)}>
                  Remove
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="recipe-empty">No ingredients added yet.</p>
      )}

      <div className="form-grid recipe-ingredient-form">
        <label>
          <span>Add existing ingredient</span>
          <select value={existingIngredient} onChange={(event) => setExistingIngredient(event.target.value)}>
            <option value="">Choose ingredient</option>
            {availableIngredients.map((item) => (
              <option key={item.name} value={item.name}>{item.name} ({item.unit})</option>
            ))}
          </select>
        </label>
        <label>
          <span>Amount per full serving</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={existingAmount}
            onChange={(event) => setExistingAmount(event.target.value)}
            placeholder="e.g. 0.25"
          />
        </label>
        <button type="button" className="secondary recipe-add-button" disabled={!availableIngredients.length} onClick={addExistingIngredient}>
          Add ingredient
        </button>
      </div>

      <div className="recipe-new-ingredient">
        <strong>Create a new ingredient</strong>
        <div className="form-grid">
          <label>
            <span>Ingredient name</span>
            <input value={newIngredient.name} onChange={(event) => setNewIngredient((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Chicken" />
          </label>
          <label>
            <span>Unit</span>
            <input value={newIngredient.unit} onChange={(event) => setNewIngredient((current) => ({ ...current, unit: event.target.value }))} placeholder="kg, g, litre, piece" />
          </label>
          <label>
            <span>Amount per full serving</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={newIngredient.amount}
              onChange={(event) => setNewIngredient((current) => ({ ...current, amount: event.target.value }))}
              placeholder="e.g. 1"
            />
          </label>
          <button type="button" className="secondary recipe-add-button" onClick={createIngredient}>
            Create & add to recipe
          </button>
        </div>
      </div>
      {error && <p className="form-hint recipe-error" role="alert">{error}</p>}
    </div>
  )
}

function MenuManagerPanel({
  menu,
  inventory,
  onAddInventoryItem,
  onUpdateMenu,
}: {
  menu: MenuItem[]
  inventory: InventoryItem[]
  onAddInventoryItem: (item: Omit<InventoryItem, 'history'>) => boolean
  onUpdateMenu: (nextMenu: MenuItem[]) => void
}) {
  const [form, setForm] = useState({
    name: '',
    category: 'Karahi' as MenuCategory,
    price: '0',
    emoji: '🍲',
    halfPrice: '',
    fullPrice: '',
  })
  const [recipe, setRecipe] = useState<Record<string, string>>({})
  const [editingPrice, setEditingPrice] = useState<{ id: string; value: string } | null>(null)
  const [editingVariants, setEditingVariants] = useState<{
    id: string
    variants: Array<{ id: string; name: string; price: string; unitCost: number; recipeMultiplier: number }>
  } | null>(null)
  const [liveMenuCategory, setLiveMenuCategory] = useState('All categories')
  const [liveMenuSearch, setLiveMenuSearch] = useState('')
  const liveMenuCategories = [...new Set(menu.map((item) => item.category))].sort((first, second) => first.localeCompare(second))
  const visibleLiveMenu = menu.filter((item) =>
    (liveMenuCategory === 'All categories' || item.category === liveMenuCategory) &&
    `${item.name} ${item.category}`.toLocaleLowerCase().includes(liveMenuSearch.toLocaleLowerCase().trim()),
  )

  const addMenuItem = () => {
    const price = Number(form.price)
    const enteredCategory = form.category.trim()
    if (!form.name.trim() || !enteredCategory || price <= 0 || Boolean(form.halfPrice) !== Boolean(form.fullPrice)) return
    const category = menu.find((item) => item.category.toLocaleLowerCase() === enteredCategory.toLocaleLowerCase())?.category ?? enteredCategory
    const recipeValues = Object.fromEntries(
      Object.entries(recipe).filter(([, amount]) => Number(amount) > 0).map(([name, amount]) => [name, Number(amount)]),
    )
    const variants = [
      form.halfPrice ? { id: 'half', name: 'Half', price: Number(form.halfPrice), unitCost: Math.round(price * 0.21), recipeMultiplier: 0.5 } : null,
      form.fullPrice ? { id: 'full', name: 'Full', price: Number(form.fullPrice), unitCost: Math.round(price * 0.42), recipeMultiplier: 1 } : null,
    ].filter((variant): variant is NonNullable<typeof variant> => Boolean(variant && variant.price > 0))
    const nextItem: MenuItem = {
      id: `${form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
      name: form.name.trim(),
      category,
      price,
      unitCost: Math.max(10, Math.round(price * 0.42)),
      emoji: form.emoji || '🍽️',
      available: true,
      ...(Object.keys(recipeValues).length ? { recipe: recipeValues } : {}),
      ...(variants.length ? { variants } : {}),
    }
    onUpdateMenu([...menu, nextItem])
    setForm({ name: '', category: 'Karahi', price: '0', emoji: '🍲', halfPrice: '', fullPrice: '' })
    setRecipe({})
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> MENU MANAGEMENT</div>
          <h1>Menu & pricing</h1>
          <p>Maintain dishes, category placement, and live availability.</p>
        </div>
      </div>

      <div className="module-layout">
        <div className="panel form-panel menu-add-panel">
          <h2>Add menu item</h2>
          <div className="form-grid">
            <label>
              <span>Dish name</span>
              <input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
            </label>
            <label>
              <span>Category</span>
              <input
                list="menu-category-options"
                value={form.category}
                onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                placeholder="Type an existing or new category"
              />
              <datalist id="menu-category-options">
                {[...new Set(menu.map((item) => item.category))].map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </label>
            <label>
              <span>Price</span>
              <input type="number" value={form.price} onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} />
            </label>
            <label>
              <span>Emoji</span>
              <input value={form.emoji} onChange={(event) => setForm((current) => ({ ...current, emoji: event.target.value }))} />
            </label>
            <label>
              <span>Half price (optional)</span>
              <input type="number" min="1" value={form.halfPrice} onChange={(event) => setForm((current) => ({ ...current, halfPrice: event.target.value }))} />
            </label>
            <label>
              <span>Full price (optional)</span>
              <input type="number" min="1" value={form.fullPrice} onChange={(event) => setForm((current) => ({ ...current, fullPrice: event.target.value }))} />
            </label>
          </div>
          <details className="recipe-editor">
            <summary>Optional inventory recipe (amount used per full serving)</summary>
            <MenuRecipeEditor
              recipe={Object.fromEntries(
                Object.entries(recipe).filter(([, amount]) => Number(amount) > 0).map(([name, amount]) => [name, Number(amount)]),
              )}
              inventory={inventory}
              onChange={(nextRecipe) => setRecipe(Object.fromEntries(
                Object.entries(nextRecipe).map(([name, amount]) => [name, String(amount)]),
              ))}
              onAddInventoryItem={onAddInventoryItem}
            />
          </details>
          {Boolean(form.halfPrice) !== Boolean(form.fullPrice) && <p className="form-hint">Enter both Half and Full prices, or leave both blank.</p>}
          <button className="primary-button" type="button" onClick={addMenuItem} disabled={!form.name.trim() || !form.category.trim() || Number(form.price) <= 0 || Boolean(form.halfPrice) !== Boolean(form.fullPrice)}>Add item</button>
        </div>

        <div className="panel list-panel menu-live-panel">
          <h2>Live menu</h2>
          <label className="search-field menu-search menu-live-search">
            <Search size={16} />
            <input
              value={liveMenuSearch}
              onChange={(event) => setLiveMenuSearch(event.target.value)}
              placeholder="Search dish or category..."
              aria-label="Search live menu"
            />
            {liveMenuSearch && (
              <button type="button" onClick={() => setLiveMenuSearch('')} aria-label="Clear live menu search">
                <X size={14} />
              </button>
            )}
          </label>
          <div className="menu-live-categories" aria-label="Filter live menu by category">
            <button
              type="button"
              className={liveMenuCategory === 'All categories' ? 'selected' : ''}
              onClick={() => setLiveMenuCategory('All categories')}
            >All categories</button>
            {liveMenuCategories.map((categoryName) => (
              <button
                type="button"
                key={categoryName}
                className={liveMenuCategory === categoryName ? 'selected' : ''}
                onClick={() => setLiveMenuCategory(categoryName)}
              >{categoryName}</button>
            ))}
          </div>
          <div className="stack-list">
            {visibleLiveMenu.map((item) => (
              <div key={item.id} className="menu-list-entry">
                <div className="stack-row">
                  <span className="stack-emoji">{item.emoji}</span>
                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.category} · {item.price > 0 ? formatCurrency(item.price) : 'Price not set'}{item.variants?.length ? ` · ${item.variants.map((variant) => `${variant.name} ${formatCurrency(variant.price)}`).join(' / ')}` : ''}</small>
                  </div>
                  {item.variants?.length ? editingVariants?.id === item.id ? (
                    <>
                      {editingVariants.variants.map((variant) => (
                        <div key={variant.id} className="menu-variant-editor">
                          <input
                            aria-label={`${variant.name} variant name for ${item.name}`}
                            value={variant.name}
                            onChange={(event) => setEditingVariants((current) => current && ({
                              ...current,
                              variants: current.variants.map((entry) => entry.id === variant.id ? { ...entry, name: event.target.value } : entry),
                            }))}
                          />
                          <input
                            type="number"
                            min="1"
                            aria-label={`${variant.name} price for ${item.name}`}
                            value={variant.price}
                            onChange={(event) => setEditingVariants((current) => current && ({
                              ...current,
                              variants: current.variants.map((entry) => entry.id === variant.id ? { ...entry, price: event.target.value } : entry),
                            }))}
                          />
                        </div>
                      ))}
                      <button type="button" className="chip success" disabled={editingVariants.variants.some((variant) => !variant.name.trim() || !Number.isFinite(Number(variant.price)) || Number(variant.price) <= 0)} onClick={() => {
                        const variants = editingVariants.variants.map((variant) => ({ ...variant, price: Number(variant.price) }))
                        const baseVariant = variants.find((variant) => variant.id === 'full') ?? variants[0]
                        onUpdateMenu(menu.map((entry) => entry.id === item.id ? {
                          ...entry,
                          price: baseVariant?.price ?? entry.price,
                          unitCost: baseVariant?.unitCost ?? entry.unitCost,
                          variants,
                        } : entry))
                        setEditingVariants(null)
                      }}>Save sizes</button>
                      <button type="button" className="chip" onClick={() => setEditingVariants(null)}>Cancel</button>
                    </>
                  ) : (
                    <button type="button" className="chip" onClick={() => setEditingVariants({
                      id: item.id,
                      variants: item.variants?.map((variant) => ({ ...variant, price: String(variant.price) })) ?? [],
                    })}>Edit sizes</button>
                  ) : editingPrice?.id === item.id ? (
                    <>
                      <input
                        type="number"
                        min="1"
                        aria-label={`New price for ${item.name}`}
                        value={editingPrice.value}
                        onChange={(event) => setEditingPrice({ id: item.id, value: event.target.value })}
                      />
                      <button type="button" className="chip success" disabled={!Number.isFinite(Number(editingPrice.value)) || Number(editingPrice.value) <= 0} onClick={() => {
                        const price = Number(editingPrice.value)
                        if (price > 0) onUpdateMenu(menu.map((entry) => entry.id === item.id ? { ...entry, price, available: true } : entry))
                        setEditingPrice(null)
                      }}>Save price</button>
                    </>
                  ) : (
                    <button type="button" className="chip" onClick={() => setEditingPrice({ id: item.id, value: String(item.price || '') })}>Edit price</button>
                  )}
                  <button
                    type="button"
                    className={item.available ? 'chip success' : 'chip muted'}
                    disabled={item.price <= 0}
                    onClick={() => onUpdateMenu(menu.map((entry) => entry.id === item.id ? { ...entry, available: !entry.available } : entry))}
                  >
                    {item.price <= 0 ? 'Set price first' : item.available ? 'Available' : 'Out of stock'}
                  </button>
                  <button
                    type="button"
                    className="chip danger"
                    onClick={() => onUpdateMenu(menu.filter((entry) => entry.id !== item.id))}
                  >
                    Delete
                  </button>
                </div>
                <details className="recipe-editor menu-recipe-editor">
                  <summary>Edit recipe · {Object.values(item.recipe ?? {}).filter((amount) => amount > 0).length} ingredients</summary>
                  <MenuRecipeEditor
                    recipe={item.recipe ?? {}}
                    inventory={inventory}
                    onChange={(nextRecipe) => onUpdateMenu(menu.map((entry) => entry.id === item.id ? {
                      ...entry,
                      recipe: Object.keys(nextRecipe).length ? nextRecipe : undefined,
                    } : entry))}
                    onAddInventoryItem={onAddInventoryItem}
                  />
                </details>
              </div>
            ))}
            {!visibleLiveMenu.length && <div className="empty-box">No menu items match this search.</div>}
          </div>
        </div>
      </div>
    </section>
  )
}

function PlatterCustomizer({
  item,
  menu,
  contents,
  isEditing,
  onSave,
  onClose,
}: {
  item: MenuItem
  menu: MenuItem[]
  contents: PlatterComponentSelection[]
  isEditing: boolean
  onSave: (contents: PlatterComponentSelection[]) => void
  onClose: () => void
}) {
  const [addonItemId, setAddonItemId] = useState('')
  const [draftContents, setDraftContents] = useState(contents)
  const availableItems = menu.filter((menuItem) =>
    menuItem.available && menuItem.price > 0 && !menuItem.platterContents?.length && menuItem.category !== 'Platter',
  )
  const surcharge = getPlatterSurcharge(draftContents)

  const updateComponent = (componentId: string, update: Partial<PlatterComponentSelection>) => {
    setDraftContents((current) => current.map((component) =>
      component.id === componentId ? { ...component, ...update } : component,
    ))
  }

  const replaceComponent = (componentId: string, menuItemId: string) => {
    const component = draftContents.find((entry) => entry.id === componentId)
    if (menuItemId === '__manual__' && component) {
      updateComponent(componentId, {
        name: component.baseName ?? component.name,
        menuItemId: component.baseMenuItemId,
        unitPrice: component.baseUnitPrice,
      })
      return
    }
    const replacement = availableItems.find((menuItem) => menuItem.id === menuItemId)
    if (!replacement) return
    updateComponent(componentId, {
      name: replacement.name,
      menuItemId: replacement.id,
      unitPrice: replacement.price,
    })
  }

  const addExtra = () => {
    const menuItem = availableItems.find((entry) => entry.id === addonItemId)
    if (!menuItem) return
    setDraftContents((current) => [...current, {
      id: crypto.randomUUID(),
      name: menuItem.name,
      menuItemId: menuItem.id,
      quantity: 1,
      includedQuantity: 0,
      baseUnitPrice: 0,
      unitPrice: menuItem.price,
    }])
    setAddonItemId('')
  }

  return (
    <div className="platter-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        className="platter-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="platter-dialog-title"
      >
        <header className="platter-dialog-header">
          <div>
            <span>PLATTER CUSTOMIZATION</span>
            <h2 id="platter-dialog-title">{item.name}</h2>
            <p>Included items can be removed or swapped before sending to kitchen.</p>
          </div>
          <button type="button" className="mobile-cart-close" aria-label="Close platter customization" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="platter-dialog-body">
          {draftContents.map((component) => (
            <div className={`platter-component-editor ${component.quantity === 0 ? 'removed' : ''}`} key={component.id}>
              <div className="platter-component-name">
                <strong>{component.name}</strong>
                <small>
                  {component.includedQuantity === null
                    ? component.quantity === 0 ? 'Set included quantity or remove' : 'Included amount · cashier sets'
                    : component.includedQuantity > 0
                      ? `Included · ${component.includedQuantity}`
                      : 'Extra item · charged'}
                </small>
              </div>
              <select
                aria-label={`Replace ${component.name}`}
                value={component.menuItemId === component.baseMenuItemId
                  ? '__manual__'
                  : component.menuItemId ?? '__manual__'}
                onChange={(event) => replaceComponent(component.id, event.target.value)}
              >
                {component.includedQuantity !== 0 && (
                  <option value="__manual__">{component.baseName ?? component.name} (included)</option>
                )}
                {component.menuItemId && !availableItems.some((menuItem) => menuItem.id === component.menuItemId) && (
                  <option value={component.menuItemId}>{component.name} (current)</option>
                )}
                {availableItems.map((menuItem) => (
                  <option value={menuItem.id} key={menuItem.id}>
                    {menuItem.name} · {formatCurrency(menuItem.price)}
                  </option>
                ))}
              </select>
              <label className="platter-quantity-field">
                <span>Qty</span>
                <div className="platter-quantity-control">
                  <button
                    type="button"
                    disabled={component.quantity === 0}
                    aria-label={`Remove one ${component.name}`}
                    onClick={() => updateComponent(component.id, { quantity: component.quantity - 1 })}
                  ><Minus size={12} /></button>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    aria-label={`${component.name} quantity`}
                    value={component.quantity}
                    onChange={(event) => updateComponent(component.id, {
                      quantity: Math.max(0, Math.floor(Number(event.target.value) || 0)),
                    })}
                  />
                  <button
                    type="button"
                    aria-label={`Add one ${component.name}`}
                    onClick={() => updateComponent(component.id, { quantity: component.quantity + 1 })}
                  ><Plus size={12} /></button>
                </div>
              </label>
              <button
                type="button"
                className="chip danger"
                disabled={component.quantity === 0}
                onClick={() => updateComponent(component.id, { quantity: 0 })}
              >Remove</button>
              {getPlatterComponentSurcharge(component) > 0 && (
                <small className="platter-component-charge">
                  Extra {formatCurrency(getPlatterComponentSurcharge(component))}
                </small>
              )}
            </div>
          ))}

          <div className="platter-add-extra">
            <label>
              <span>Add an extra menu item</span>
              <select value={addonItemId} onChange={(event) => setAddonItemId(event.target.value)}>
                <option value="">Choose an extra item</option>
                {availableItems.map((menuItem) => (
                  <option value={menuItem.id} key={menuItem.id}>
                    {menuItem.name} · {formatCurrency(menuItem.price)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="secondary" disabled={!addonItemId} onClick={addExtra}>
              <Plus size={14} /> Add extra
            </button>
          </div>
          <p className="platter-pricing-note">
            Swaps keep the platter price for equal/lower-priced items; higher-priced swaps add the difference. Added extras use their menu price.
          </p>
        </div>

        <footer className="platter-dialog-footer">
          <span>
            <small>Platter total</small>
            <strong>{formatCurrency(item.price + surcharge)}</strong>
            {surcharge > 0 && <small>Includes {formatCurrency(surcharge)} customization</small>}
          </span>
          <div>
            <button type="button" className="secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="primary-button" onClick={() => onSave(draftContents)}>
              {isEditing ? 'Save changes' : 'Add to order'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

function ExpensePanel({
  expenses,
  onAddExpense,
  onDeleteExpense,
}: {
  expenses: Expense[]
  onAddExpense: (expense: Expense) => void
  onDeleteExpense: (expenseId: string) => void
}) {
  const [form, setForm] = useState({
    category: 'Rent' as Expense['category'],
    frequency: 'daily' as NonNullable<Expense['frequency']>,
    title: '',
    amount: '0',
    note: '',
  })

  const addExpense = () => {
    if (Number(form.amount) <= 0) return
    if (form.category === 'Other' && !form.title.trim()) return
    onAddExpense({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      category: form.category,
      frequency: form.frequency,
      title: form.title.trim() || form.category,
      amount: Number(form.amount),
      note: form.note.trim() || 'General expense',
    })
    setForm({ category: 'Rent', frequency: 'daily', title: '', amount: '0', note: '' })
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> EXPENSES</div>
          <h1>Expense log</h1>
          <p>Record daily operating costs and one-time monthly expenses.</p>
        </div>
      </div>

      <div className="module-layout">
        <div className="panel form-panel">
          <h2>Add expense</h2>
          <div className="form-grid">
            <label>
              <span>Category</span>
              <select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as Expense['category'] }))}>
                {['Rent', 'Staff Salary', 'Sabzi / Gosht', 'Gas', 'Other'].map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Expense period</span>
              <select value={form.frequency} onChange={(event) => setForm((current) => ({ ...current, frequency: event.target.value as NonNullable<Expense['frequency']> }))}>
                <option value="daily">Daily</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
            <label>
              <span>Amount</span>
              <input type="number" min="1" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} />
            </label>
            <label>
              <span>{form.category === 'Other' ? 'Expense name (required)' : 'Expense name'}</span>
              <input required={form.category === 'Other'} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="e.g. Water delivery" />
            </label>
            <label className="full-span">
              <span>Note</span>
              <input value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} placeholder="Shop rent, meat order, gas refill..." />
            </label>
          </div>
          {form.frequency === 'monthly' && (
            <p className="settings-note">Counted once on the date you save it. It is not automatically repeated next month.</p>
          )}
          <button
            className="primary-button"
            type="button"
            onClick={addExpense}
            disabled={Number(form.amount) <= 0 || (form.category === 'Other' && !form.title.trim())}
          >Save expense</button>
        </div>

        <div className="panel list-panel">
          <h2>Recent expenses</h2>
          <div className="stack-list">
            {expenses.length === 0 ? (
              <div className="empty-box">No expense records yet.</div>
            ) : (
              expenses.slice(0, 8).map((expense) => (
                <div key={expense.id} className="stack-row expense-row">
                  <span className="stack-tag">{expense.category}</span>
                  <div>
                    <strong>{formatCurrency(expense.amount)}</strong>
                    <small>{expense.title ?? expense.note} · {getExpenseFrequency(expense)} · {expense.note}</small>
                  </div>
                  <button type="button" className="chip danger" onClick={() => onDeleteExpense(expense.id)}>Remove</button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function CreditDebitPanel({
  entries,
  orders,
  today,
  onAdd,
  onUpdate,
  onDelete,
  onAddPayment,
  onOpenOrder,
}: {
  entries: CreditDebitEntry[]
  orders: Order[]
  today: string
  onAdd: (entry: CreditDebitEntry) => boolean
  onUpdate: (entry: CreditDebitEntry) => boolean
  onDelete: (entryId: string) => void
  onAddPayment: (entryId: string, payment: LedgerPayment) => boolean
  onOpenOrder: (order: Order) => void
}) {
  const [form, setForm] = useState({
    type: 'credit' as CreditDebitEntry['type'],
    personName: '',
    amount: '',
    date: today,
    note: '',
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [paymentEntryId, setPaymentEntryId] = useState<string | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentNote, setPaymentNote] = useState('')
  const summary = getCreditDebitSummary(entries, today)
  const sortedEntries = entries.slice().sort((first, second) => second.date.localeCompare(first.date))
  const previousUnpaidOrders = useMemo(() => getPreviousDayUnpaidOrders(orders, today), [orders, today])
  const groupedEntries = (type: CreditDebitEntry['type']) => {
    const people = new Map<string, CreditDebitEntry[]>()
    sortedEntries.filter((entry) => entry.type === type).forEach((entry) => {
      const personEntries = people.get(entry.personName) ?? []
      personEntries.push(entry)
      people.set(entry.personName, personEntries)
    })
    return [...people.entries()].sort(([first], [second]) => first.localeCompare(second))
  }

  const saveEntry = () => {
    const amount = Number(form.amount)
    if (!form.personName.trim() || !Number.isFinite(amount) || amount <= 0 || !form.date) return
    const existing = entries.find((entry) => entry.id === editingId)
    const entry: CreditDebitEntry = {
      id: existing?.id ?? crypto.randomUUID(),
      type: form.type,
      personName: form.personName.trim(),
      amount: Number(amount.toFixed(2)),
      date: new Date(`${form.date}T12:00:00`).toISOString(),
      note: form.note.trim(),
      payments: existing?.payments ?? [],
    }
    const saved = existing ? onUpdate(entry) : onAdd(entry)
    if (!saved) return
    setEditingId(null)
    setForm({ type: 'credit', personName: '', amount: '', date: today, note: '' })
  }

  const editEntry = (entry: CreditDebitEntry) => {
    setEditingId(entry.id)
    setForm({
      type: entry.type,
      personName: entry.personName,
      amount: String(entry.amount),
      date: localDateKey(new Date(entry.date)),
      note: entry.note,
    })
  }

  const addPayment = (entry: CreditDebitEntry) => {
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0) return
    if (!onAddPayment(entry.id, {
      id: crypto.randomUUID(),
      amount: Number(amount.toFixed(2)),
      date: new Date().toISOString(),
      note: paymentNote.trim(),
    })) return
    setPaymentEntryId(null)
    setPaymentAmount('')
    setPaymentNote('')
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> CUSTOMER & SUPPLIER LEDGER</div>
          <h1>Credit / Debit</h1>
          <p>Track customer credit, amounts the restaurant owes, and partial or full settlements.</p>
        </div>
      </div>

      <div className="report-grid ledger-summary-grid">
        <div className="report-card"><span>Customers owe restaurant</span><strong>{formatCurrency(summary.creditOutstanding)}</strong></div>
        <div className="report-card"><span>Restaurant owes others</span><strong>{formatCurrency(summary.debitOutstanding)}</strong></div>
        <div className="report-card"><span>Credit added today</span><strong>{formatCurrency(summary.creditAddedToday)}</strong></div>
        <div className="report-card"><span>Debit added today</span><strong>{formatCurrency(summary.debitAddedToday)}</strong></div>
      </div>

      <div className="module-layout ledger-layout">
        <div className="panel form-panel">
          <h2>{editingId ? 'Edit ledger entry' : 'Add credit or debit'}</h2>
          <div className="form-grid">
            <label>
              <span>Entry type</span>
              <select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as CreditDebitEntry['type'] }))}>
                <option value="credit">Credit · customer owes restaurant</option>
                <option value="debit">Debit · restaurant owes other</option>
              </select>
            </label>
            <label>
              <span>Customer / supplier name</span>
              <input value={form.personName} onChange={(event) => setForm((current) => ({ ...current, personName: event.target.value }))} placeholder="Enter person's name" />
            </label>
            <label>
              <span>Amount (Rs)</span>
              <input type="number" min="1" step="0.01" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} placeholder="0" />
            </label>
            <label>
              <span>Date</span>
              <input type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} />
            </label>
            <label className="full-span">
              <span>Note (optional)</span>
              <input value={form.note} onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))} placeholder="Order, supplier purchase, or other detail" />
            </label>
          </div>
          <div className="settings-actions">
            <button type="button" className="primary-button" disabled={!form.personName.trim() || Number(form.amount) <= 0} onClick={saveEntry}>
              {editingId ? 'Save changes' : 'Add entry'}
            </button>
            {editingId && <button type="button" className="secondary-button" onClick={() => {
              setEditingId(null)
              setForm({ type: 'credit', personName: '', amount: '', date: today, note: '' })
            }}>Cancel edit</button>}
          </div>
          <p className="ledger-help">Credit means a customer must pay the restaurant. Debit means the restaurant must pay the named person. Payments reduce the outstanding balance.</p>
        </div>

        <div className="panel list-panel">
          <h2>Ledger entries</h2>
          <div className="stack-list ledger-entry-list">
            {sortedEntries.length ? (['credit', 'debit'] as const).map((type) => {
              const people = groupedEntries(type)
              if (!people.length) return null
              return (
                <section className={`ledger-category-group ${type}`} key={type}>
                  <h3>{type === 'credit' ? 'Credit · customers who owe the restaurant' : 'Debit · people the restaurant owes'}</h3>
                  {people.map(([personName, personEntries]) => (
                    <div className="ledger-person-group" key={`${type}-${personName}`}>
                      <h4>{personName}</h4>
                      {personEntries.map((entry) => {
                        const paid = entry.payments.reduce((total, payment) => total + payment.amount, 0)
                        const balance = Math.max(0, entry.amount - paid)
                        const paymentEditorOpen = paymentEntryId === entry.id
                        return (
                          <article className={`ledger-entry ${entry.type}`} key={entry.id}>
                            <div className="ledger-entry-heading">
                              <span className={`ledger-kind ${entry.type}`}>{entry.type === 'credit' ? 'Credit · to receive' : 'Debit · to pay'}</span>
                              <span className="ledger-entry-date">{new Date(entry.date).toLocaleDateString('en-PK')}</span>
                            </div>
                            <p>{entry.note || 'No note added'}</p>
                            <div className="ledger-entry-totals">
                              <span>Amount <strong>{formatCurrency(entry.amount)}</strong></span>
                              <span>Paid <strong>{formatCurrency(paid)}</strong></span>
                              <span>Balance <strong>{formatCurrency(balance)}</strong></span>
                            </div>
                            {entry.payments.length > 0 && (
                              <details className="ledger-payment-history">
                                <summary>Payment history · {entry.payments.length}</summary>
                                {entry.payments.map((payment) => (
                                  <div className="ledger-payment-row" key={payment.id}>
                                    <span>{new Date(payment.date).toLocaleDateString('en-PK')} · {payment.note || 'Payment'}</span>
                                    <strong>{formatCurrency(payment.amount)}</strong>
                                  </div>
                                ))}
                              </details>
                            )}
                            {paymentEditorOpen && balance > 0 && (
                              <div className="ledger-payment-form">
                                <label>
                                  <span>Payment amount · max {formatCurrency(balance)}</span>
                                  <input type="number" min="1" max={balance} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} />
                                </label>
                                <label>
                                  <span>Note (optional)</span>
                                  <input value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} placeholder="Cash received / sent" />
                                </label>
                                <button className="primary-button" type="button" disabled={Number(paymentAmount) <= 0 || Number(paymentAmount) > balance} onClick={() => addPayment(entry)}>Record payment</button>
                              </div>
                            )}
                            <div className="ledger-entry-actions">
                              {balance > 0 && <button type="button" className="secondary-button" onClick={() => {
                                setPaymentEntryId(paymentEditorOpen ? null : entry.id)
                                setPaymentAmount('')
                                setPaymentNote('')
                              }}>{paymentEditorOpen ? 'Close payment' : entry.type === 'credit' ? 'Record received' : 'Record paid'}</button>}
                              <button type="button" className="secondary-button" onClick={() => editEntry(entry)}>Edit</button>
                              <button type="button" className="chip danger" onClick={() => onDelete(entry.id)}>Delete</button>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  ))}
                </section>
              )
            }) : <div className="empty-box">No credit or debit entries yet.</div>}
          </div>
        </div>
      </div>
      <div className="panel list-panel previous-unpaid-bills">
        <h2>Unpaid bills from earlier days</h2>
        <p>Open a saved order to generate its bill, edit an unpaid bill, or record payment.</p>
        <div className="stack-list">
          {previousUnpaidOrders.length ? previousUnpaidOrders.map((order) => (
            <button type="button" className="unpaid-order-row" key={order.id} onClick={() => onOpenOrder(order)}>
              <span>
                <strong>{order.orderType === 'Dine-in' ? formatOrderLocation(order) : order.customerName || order.orderType}</strong>
                <small>{order.orderType} · {order.status} · {new Date(order.createdAt).toLocaleDateString('en-PK')} · {order.items.length} dishes</small>
              </span>
              <span className="unpaid-order-amount">
                <strong>{formatCurrency(order.total)}</strong>
                <small>Open bill</small>
              </span>
            </button>
          )) : <div className="empty-box">No unpaid orders from earlier days.</div>}
        </div>
      </div>
    </section>
  )
}

function ReportsPanel({
  orders,
  expenses,
  menu,
  closings,
  creditDebit,
  restaurantName,
  now,
  onOpenOrder,
  onPrintOrderCopy,
}: {
  orders: Order[]
  expenses: Expense[]
  menu: MenuItem[]
  closings: DailyClosing[]
  creditDebit: CreditDebitEntry[]
  restaurantName: string
  now: Date
  onOpenOrder: (order: Order) => void
  onPrintOrderCopy: (order: Order) => void
}) {
  const [selectedDate, setSelectedDate] = useState(localDateKey(now))
  const [selectedClosing, setSelectedClosing] = useState<DailyClosing | null>(null)
  const [selectedArchiveReport, setSelectedArchiveReport] = useState<ClosingPeriodSummary | null>(null)
  const [printPreview, setPrintPreview] = useState<{
    title: string
    subtitle: string
    rows: { label: string; value: string }[]
    items?: { name: string; quantity: number }[]
  } | null>(null)
  const closingArchive = getClosingArchive(closings, now, expenses)
  const ledgerSummary = getCreditDebitSummary(creditDebit, selectedDate)
  const start = new Date(`${selectedDate}T00:00:00`)
  const periodEnd = new Date(start)
  periodEnd.setDate(periodEnd.getDate() + 1)
  const inPeriod = (value: string) => new Date(value) >= start && new Date(value) < periodEnd
  const periodOrders = orders.filter((order) =>
    inPeriod(order.createdAt) || (order.status === 'paid' && inPeriod(order.paidAt ?? order.createdAt)),
  )
  const paidOrders = orders.filter((order) => order.status === 'paid' && inPeriod(order.paidAt ?? order.createdAt))
  const periodExpenses = getExpensesForDate(expenses, selectedDate)
  const totalSales = paidOrders.reduce((sum, order) => sum + order.total, 0)
  const totalCash = paidOrders.filter((order) => order.paymentMethod === 'Cash').reduce((sum, order) => sum + order.total, 0)
  const totalEasypaisa = paidOrders.filter((order) => order.paymentMethod === 'Easypaisa').reduce((sum, order) => sum + order.total, 0)
  const totalBank = paidOrders.filter((order) => order.paymentMethod === 'Bank' || order.paymentMethod === 'Account' || order.paymentMethod === 'Card').reduce((sum, order) => sum + order.total, 0)
  const totalExpense = periodExpenses.reduce((sum, expense) => sum + expense.amount, 0)
  const itemCost = paidOrders.reduce((sum, order) => sum + order.items.reduce((subtotal, item) => subtotal + item.unitCost * item.quantity, 0), 0)
  const menuCount = menu.filter((item) => item.available).length
  const periodLabel = selectedDate === localDateKey(now) ? 'Today' : selectedDate
  const periodClosings = closingArchive.recent
  const displayedClosing = selectedClosing?.date === selectedDate ? selectedClosing : null
  const getSoldItemBreakdown = (closing: DailyClosing) => {
    if (closing.soldItems?.length) return closing.soldItems
    const counts = new Map<string, number>()
    orders
      .filter((order) => order.status === 'paid' && localDateKey(new Date(order.paidAt ?? order.createdAt)) === closing.date)
      .forEach((order) => order.items.forEach((item) => {
        counts.set(item.name, (counts.get(item.name) ?? 0) + item.quantity)
      }))
    return [...counts.entries()].map(([name, quantity]) => ({ name, quantity }))
      .sort((first, second) => second.quantity - first.quantity)
  }
  const closingOrderCount = displayedClosing?.orderCount ?? orders.filter((order) =>
    order.status !== 'cancelled' && localDateKey(new Date(order.createdAt)) === selectedDate,
  ).length
  const barLabels = ['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p']
  const salesBars = barLabels.map((label, index) => {
    const sales = paidOrders.reduce((sum, order) => {
      const created = new Date(order.paidAt ?? order.createdAt)
      const bucket = Math.min(7, Math.floor(created.getHours() / 3))
      return sum + (bucket === index ? order.total : 0)
    }, 0)
    return { label, sales }
  })
  const maxPeriodSales = Math.max(1, ...salesBars.map((bar) => bar.sales))
  const printReport = () => {
    setPrintPreview({
      title: `${periodLabel} report`,
      subtitle: `Summary for ${selectedDate}`,
      rows: [
        { label: 'Total sales', value: formatCurrency(totalSales) },
        { label: 'Paid orders', value: String(paidOrders.length) },
        { label: 'Cash', value: formatCurrency(totalCash) },
        { label: 'Easypaisa', value: formatCurrency(totalEasypaisa) },
        { label: 'Bank', value: formatCurrency(totalBank) },
        { label: 'Expenses', value: formatCurrency(totalExpense) },
        { label: 'Profit / loss', value: formatCurrency(totalSales - totalExpense - itemCost) },
        { label: 'Credit added', value: formatCurrency(ledgerSummary.creditAddedToday) },
        { label: 'Debit added', value: formatCurrency(ledgerSummary.debitAddedToday) },
      ],
    })
  }

  const printClosingSummary = () => {
    if (!displayedClosing) return
    setPrintPreview({
      title: `Daily closing · ${displayedClosing.date}`,
      subtitle: `Closed by ${displayedClosing.closedBy} at ${formatTime(displayedClosing.closedAt)}`,
      rows: [
        { label: 'Orders', value: String(closingOrderCount) },
        { label: 'Total sales', value: formatCurrency(displayedClosing.totalSale) },
        { label: 'Cash', value: formatCurrency(displayedClosing.totalCash) },
        { label: 'Cash submitted', value: formatCurrency(displayedClosing.cashierSubmittedAmount) },
        { label: 'Easypaisa', value: formatCurrency(displayedClosing.totalEasypaisa) },
        { label: 'Bank', value: formatCurrency(displayedClosing.totalBank) },
        { label: 'Expenses', value: formatCurrency(displayedClosing.totalExpense) },
        { label: 'Cash in hand', value: formatCurrency(displayedClosing.cashInHand) },
        { label: 'Profit / loss', value: formatCurrency(displayedClosing.profit) },
      ],
      items: getSoldItemBreakdown(displayedClosing),
    })
  }

  const confirmPrintSummary = () => {
    const cleanup = () => {
      document.body.classList.remove('printing-report-summary')
      setPrintPreview(null)
    }
    document.body.classList.add('printing-report-summary')
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
  }

  const printArchiveReport = () => {
    const cleanup = () => document.body.classList.remove('printing-archive-report')
    document.body.classList.add('printing-archive-report')
    window.addEventListener('afterprint', cleanup, { once: true })
    window.print()
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> REPORTS</div>
          <h1>Sales & closing reports</h1>
          <p>Review any day’s sales, profit, payment channels, and order details.</p>
        </div>
        <div className="report-controls">
          <label><span>Report date</span><input type="date" value={selectedDate} onChange={(event) => { setSelectedDate(event.target.value || localDateKey(now)); setSelectedClosing(null) }} /></label>
          <button type="button" className="primary-button" onClick={printReport}><Printer size={15} /> Print report</button>
        </div>
      </div>

      <div className="report-grid">
        <div className="report-card"><span>{periodLabel} sales</span><strong>{formatCurrency(totalSales)}</strong></div>
        <div className="report-card"><span>{periodLabel} expenses</span><strong>{formatCurrency(totalExpense)}</strong></div>
        <div className="report-card"><span>Profit / loss</span><strong>{formatCurrency(totalSales - totalExpense - itemCost)}</strong></div>
        <div className="report-card"><span>Cash</span><strong>{formatCurrency(totalCash)}</strong></div>
        <div className="report-card"><span>Easypaisa</span><strong>{formatCurrency(totalEasypaisa)}</strong></div>
        <div className="report-card"><span>Bank</span><strong>{formatCurrency(totalBank)}</strong></div>
        <div className="report-card"><span>Credit added</span><strong>{formatCurrency(ledgerSummary.creditAddedToday)}</strong></div>
        <div className="report-card"><span>Debit added</span><strong>{formatCurrency(ledgerSummary.debitAddedToday)}</strong></div>
      </div>

      <div className="panel list-panel report-list">
        <h2>{periodLabel} order details · {periodOrders.length} orders</h2>
        <div className="recent-table-wrap">
          {periodOrders.length ? <table className="recent-table">
            <thead><tr><th>ORDER / TIME</th><th>TABLE / TYPE</th><th>ITEMS</th><th>DISCOUNT</th><th>STATUS</th><th>PAYMENT</th><th>TOTAL</th><th>PRINT</th></tr></thead>
            <tbody>{periodOrders.map((order) => (
              <tr key={order.id} className="order-row-clickable" onClick={() => onOpenOrder(order)}>
                <td><strong className="order-number">{order.number}</strong><br /><small>Order {formatTime(order.createdAt)}{order.paidAt ? ` · Paid ${formatTime(order.paidAt)}` : ''}</small></td>
                <td>{formatOrderLocation(order)} · {order.orderType}</td>
                <td className="recent-items">{order.items.map((item) => `${formatOrderQuantity(item.quantity)} × ${item.name}`).join(', ')}</td>
                <td>{formatCurrency(order.discount)}</td>
                <td><span className={`status-pill ${order.status === 'paid' ? 'paid' : order.status === 'cancelled' ? 'cancelled' : 'unpaid'}`}>{order.status}</span></td>
                <td>{order.paymentMethod === 'Account' || order.paymentMethod === 'Card' ? 'Bank' : order.paymentMethod ?? '—'}</td>
                <td><strong>{formatCurrency(order.total)}</strong></td>
                <td>{(order.status === 'billed' || order.status === 'paid') && (
                  <button type="button" className="report-print-copy" onClick={(event) => {
                    event.stopPropagation()
                    onPrintOrderCopy(order)
                  }}><Printer size={13} /> Copy</button>
                )}</td>
              </tr>
            ))}</tbody>
          </table> : <div className="empty-box">No orders on {selectedDate}.</div>}
        </div>
      </div>

      <div className="panel list-panel report-list">
        <h2>{periodLabel} sales graph</h2>
        <div className="report-bars" role="img" aria-label={`${periodLabel} paid sales graph`}>
          {salesBars.map((bar) => (
            <div className="report-bar-column" key={bar.label} title={`${bar.label}: ${formatCurrency(bar.sales)}`}>
              <span className="report-bar-value">{bar.sales ? formatCurrency(bar.sales) : ''}</span>
              <span className="report-bar-track"><i style={{ height: `${Math.max(bar.sales ? 5 : 0, bar.sales / maxPeriodSales * 100)}%` }} /></span>
              <small>{bar.label}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="panel list-panel report-list">
        <h2>{periodLabel} cashflow summary</h2>
        <div className="stack-list">
          <div className="stack-row"><div><strong>Menu items live</strong><small>{menuCount} available dishes</small></div><span className="stack-tag">Live</span></div>
          <div className="stack-row"><div><strong>Paid orders</strong><small>{paidOrders.length} completed bills</small></div><span className="stack-tag">{paidOrders.length}</span></div>
          <div className="stack-row"><div><strong>Profit / loss</strong><small>Sales − expenses − recipe cost</small></div><span className="stack-tag">{formatCurrency(totalSales - totalExpense - itemCost)}</span></div>
          <div className="stack-row"><div><strong>Credit added</strong><small>Customer balances created on {selectedDate}</small></div><span className="stack-tag">{formatCurrency(ledgerSummary.creditAddedToday)}</span></div>
          <div className="stack-row"><div><strong>Debit added</strong><small>Restaurant balances created on {selectedDate}</small></div><span className="stack-tag">{formatCurrency(ledgerSummary.debitAddedToday)}</span></div>
          <div className="stack-row"><div><strong>Credit received today</strong><small>Customer repayments</small></div><span className="stack-tag">{formatCurrency(ledgerSummary.creditReceivedToday)}</span></div>
          <div className="stack-row"><div><strong>Debit paid today</strong><small>Supplier / other repayments</small></div><span className="stack-tag">{formatCurrency(ledgerSummary.debitPaidToday)}</span></div>
          {periodExpenses.slice(0, 5).map((expense) => (
            <div className="stack-row" key={expense.id}><div><strong>{expense.title ?? expense.category}</strong><small>{expense.category} · {getExpenseFrequency(expense)} · {new Date(expense.date).toLocaleDateString()}</small></div><span className="stack-tag">{formatCurrency(expense.amount)}</span></div>
          ))}
        </div>
      </div>
      <div className="panel list-panel report-list">
        <h2>Saved closings</h2>
        <div className="saved-closing-layout">
          <div className="saved-week-revenue">
            <span>Last 7 days revenue</span>
            <strong>{formatCurrency(closingArchive.recentWeekRevenue)}</strong>
            <small>From saved daily closings</small>
          </div>
          <div className="stack-list">
            <h3>Daily closings · last 7 days</h3>
            {periodClosings.length ? periodClosings.map((closing) => (
              <div className="saved-closing-item" key={closing.id}>
                <button type="button" className="stack-row saved-closing-row" onClick={() => {
                  setSelectedClosing((current) => current?.id === closing.id ? null : closing)
                  setSelectedDate(closing.date)
                }}>
                  <div><strong>{closing.date} · Daily closing · {formatTime(closing.closedAt)}</strong><small>Closed by {closing.closedBy} · Cash {formatCurrency(closing.totalCash)} · Easypaisa {formatCurrency(closing.totalEasypaisa)} · Bank {formatCurrency(closing.totalBank)}</small></div>
                  <span className="closing-totals">
                    <span>Revenue {formatCurrency(closing.totalSale)}</span>
                    <span>Profit {formatCurrency(closing.profit)}</span>
                  </span>
                </button>
                {selectedClosing?.id === closing.id && (
                  <div className="saved-closing-summary inline-saved-closing-summary">
                    <div className="panel-heading">
                      <div><h2>Closing details · {closing.date}</h2><p>Closed by {closing.closedBy} at {formatTime(closing.closedAt)}</p></div>
                      <button type="button" className="primary-button" onClick={printClosingSummary}><Printer size={15} /> Print closing</button>
                    </div>
                    <div className="report-grid">
                      <div className="report-card"><span>Orders</span><strong>{closing.orderCount ?? 0}</strong></div>
                      <div className="report-card"><span>Sales</span><strong>{formatCurrency(closing.totalSale)}</strong></div>
                      <div className="report-card"><span>Cash</span><strong>{formatCurrency(closing.totalCash)}</strong></div>
                      <div className="report-card"><span>Cash submitted</span><strong>{formatCurrency(closing.cashierSubmittedAmount)}</strong></div>
                      <div className="report-card"><span>Easypaisa</span><strong>{formatCurrency(closing.totalEasypaisa)}</strong></div>
                      <div className="report-card"><span>Bank</span><strong>{formatCurrency(closing.totalBank)}</strong></div>
                      <div className="report-card"><span>Expenses</span><strong>{formatCurrency(closing.totalExpense)}</strong></div>
                      <div className="report-card"><span>Cash in hand</span><strong>{formatCurrency(closing.cashInHand)}</strong></div>
                      <div className="report-card"><span>Profit / loss</span><strong>{formatCurrency(closing.profit)}</strong></div>
                    </div>
                    <div className="closing-sold-items">
                      <h3>Items sold · preview only</h3>
                      {getSoldItemBreakdown(closing).length ? getSoldItemBreakdown(closing).map((item) => (
                        <div className="stack-row" key={item.name}><strong>{item.name}</strong><span className="stack-tag">{formatOrderQuantity(item.quantity)}</span></div>
                      )) : <p>No item sales recorded for this closing.</p>}
                    </div>
                  </div>
                )}
              </div>
            )) : <div className="empty-box">No saved closings in the last 7 days.</div>}
          </div>
        </div>
      </div>
      <div className="panel list-panel report-list">
        <h2>Weekly reports</h2>
        <div className="stack-list">
          {closingArchive.weekly.length ? closingArchive.weekly.map((summary) => (
            <button type="button" className="stack-row archived-closing-row archive-preview-trigger" key={summary.id} onClick={() => setSelectedArchiveReport(summary)}>
              <div><strong>{summary.label}</strong><small>{summary.closingCount} daily closings · {summary.orderCount} orders · Expenses {formatCurrency(summary.totalExpense)}</small></div>
              <span className="closing-totals">
                <span>Revenue {formatCurrency(summary.totalSale)}</span>
                <span>Profit {formatCurrency(summary.profit)}</span>
              </span>
              <span className="archive-preview-hint">Open full weekly report →</span>
            </button>
          )) : <div className="empty-box">Weekly reports appear after the first daily closing.</div>}
        </div>
      </div>
      <div className="panel list-panel report-list">
        <h2>Monthly reports</h2>
        <div className="stack-list">
          {closingArchive.monthly.length ? closingArchive.monthly.map((summary) => (
            <button type="button" className="stack-row archived-closing-row archive-preview-trigger" key={summary.id} onClick={() => setSelectedArchiveReport(summary)}>
              <div><strong>{summary.label}</strong><small>{summary.closingCount} daily closings · {summary.orderCount} orders · Expenses {formatCurrency(summary.totalExpense)}</small></div>
              <span className="closing-totals">
                <span>Revenue {formatCurrency(summary.totalSale)}</span>
                <span>Profit {formatCurrency(summary.profit)}</span>
              </span>
              <span className="archive-preview-hint">Open full monthly report →</span>
            </button>
          )) : <div className="empty-box">Monthly reports appear after the first daily closing.</div>}
        </div>
      </div>
      {selectedArchiveReport && createPortal(
        <div className="archive-report-backdrop">
          <section className="archive-report-preview" role="dialog" aria-modal="true" aria-labelledby="archive-report-title">
            <header className="archive-report-heading">
              <div>
                <strong className="archive-report-print-brand">{restaurantName}</strong>
                <span>FULL PERIOD REPORT</span>
                <h2 id="archive-report-title">{selectedArchiveReport.label}</h2>
                <p>{selectedArchiveReport.closingCount} saved daily closings · {selectedArchiveReport.orderCount} orders</p>
              </div>
              <button type="button" className="mobile-cart-close archive-report-close" onClick={() => setSelectedArchiveReport(null)} aria-label="Close report preview"><X size={18} /></button>
            </header>
            <div className="archive-report-scroll">
              <div className="report-grid archive-report-metrics">
                <div className="report-card"><span>Total sales</span><strong>{formatCurrency(selectedArchiveReport.totalSale)}</strong></div>
                <div className="report-card"><span>Cash</span><strong>{formatCurrency(selectedArchiveReport.totalCash)}</strong></div>
                <div className="report-card"><span>Easypaisa</span><strong>{formatCurrency(selectedArchiveReport.totalEasypaisa)}</strong></div>
                <div className="report-card"><span>Bank</span><strong>{formatCurrency(selectedArchiveReport.totalBank)}</strong></div>
                <div className="report-card"><span>Expenses</span><strong>{formatCurrency(selectedArchiveReport.totalExpense)}</strong></div>
                <div className="report-card"><span>Profit / loss</span><strong>{formatCurrency(selectedArchiveReport.profit)}</strong></div>
              </div>
              <div className="archive-report-day-list">
                <h3>Daily closing details</h3>
                <div className="recent-table-wrap">
                  <table className="recent-table archive-report-table">
                    <thead><tr><th>DATE</th><th>ORDERS</th><th>SALES</th><th>CASH</th><th>EASYPAISA</th><th>BANK</th><th>EXPENSE</th><th>PROFIT</th></tr></thead>
                    <tbody>{selectedArchiveReport.dailyClosings.map((closing) => (
                      <tr key={closing.id}>
                        <td>{closing.date}</td>
                        <td>{closing.orderCount ?? 0}</td>
                        <td>{formatCurrency(closing.totalSale)}</td>
                        <td>{formatCurrency(closing.totalCash)}</td>
                        <td>{formatCurrency(closing.totalEasypaisa)}</td>
                        <td>{formatCurrency(closing.totalBank)}</td>
                        <td>{formatCurrency(closing.totalExpense)}</td>
                        <td>{formatCurrency(closing.profit)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            </div>
            <footer className="archive-report-actions">
              <button type="button" className="secondary-button" onClick={() => setSelectedArchiveReport(null)}>Cancel</button>
              <button type="button" className="primary-button" onClick={printArchiveReport}><Printer size={15} /> Print / Save PDF</button>
            </footer>
          </section>
        </div>,
        document.body,
      )}
      {printPreview && (
        <div className="archive-report-backdrop">
          <section className="archive-report-preview report-summary-confirmation" role="dialog" aria-modal="true" aria-labelledby="report-summary-title">
            <header className="archive-report-heading">
              <div>
                <span>PRINT SUMMARY PREVIEW</span>
                <h2 id="report-summary-title">{printPreview.title}</h2>
                <p>{printPreview.subtitle}</p>
              </div>
              <button type="button" className="mobile-cart-close archive-report-close" onClick={() => setPrintPreview(null)} aria-label="Close print preview"><X size={18} /></button>
            </header>
            <div className="report-summary-content">
              <div className="report-summary-preview-rows">
                {printPreview.rows.map((row) => (
                  <div className="stack-row" key={row.label}>
                    <strong>{row.label}</strong><span className="stack-tag">{row.value}</span>
                  </div>
                ))}
              </div>
              {printPreview.items && (
                <div className="report-summary-preview-items">
                  <h3>Items sold · preview only · not printed</h3>
                  {printPreview.items.length ? printPreview.items.map((item) => (
                    <div className="stack-row" key={item.name}><strong>{item.name}</strong><span>{formatOrderQuantity(item.quantity)}</span></div>
                  )) : <p>No item sales recorded for this closing.</p>}
                </div>
              )}
            </div>
            <footer className="archive-report-actions">
              <button type="button" className="secondary-button" onClick={() => setPrintPreview(null)}>Cancel</button>
              <button type="button" className="primary-button" onClick={confirmPrintSummary}><Printer size={15} /> Confirm &amp; Print / Save PDF</button>
            </footer>
          </section>
        </div>
      )}
      {printPreview && (
        <section className="report-print-summary">
          <div className="report-print-brand">{restaurantName}</div>
          <h1>{printPreview.title}</h1>
          <p>{printPreview.subtitle}</p>
          <table>
            <tbody>{printPreview.rows.map((row) => (
              <tr key={row.label}><th>{row.label}</th><td>{row.value}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </section>
  )
}

function SettingsPanel({
  settings,
  accounts,
  tables,
  canManageAccounts,
  syncSettings,
  syncStatus,
  syncMessage,
  supabaseUserEmail,
  pendingSyncSnapshot,
  onAddAccount,
  onDeleteAccount,
  onChangeOwnPassword,
  onAddTable,
  onRemoveTable,
  halls,
  tableHalls,
  onAddHall,
  onAssignTableHall,
  onSyncSettingsChange,
  onSupabaseSignIn,
  onSupabaseSignOut,
  onResolveSyncConflict,
  onSave,
}: {
  settings: RestaurantSettings
  accounts: Account[]
  tables: string[]
  canManageAccounts: boolean
  syncSettings: SyncSettings
  syncStatus: 'idle' | 'syncing' | 'synced' | 'conflict' | 'error'
  syncMessage: string
  supabaseUserEmail: string
  pendingSyncSnapshot: SyncSnapshot | null
  onAddAccount: (next: Account) => void
  onDeleteAccount: (username: string) => void
  onChangeOwnPassword: (currentPassword: string, nextPassword: string) => boolean
  onAddTable: (tableName: string) => boolean
  onRemoveTable: (tableName: string) => void
  halls: string[]
  tableHalls: Record<string, string>
  onAddHall: (hallName: string) => boolean
  onAssignTableHall: (tableName: string, hallName: string) => void
  onSyncSettingsChange: (settings: SyncSettings) => void
  onSupabaseSignIn: (email: string, password: string) => Promise<void>
  onSupabaseSignOut: () => Promise<void>
  onResolveSyncConflict: (choice: 'server' | 'device') => void
  onSave: (next: RestaurantSettings) => Promise<void>
}) {
  const [form, setForm] = useState({
    username: '',
    password: '',
    role: 'cashier' as Role,
    displayName: '',
  })
  const [newTableName, setNewTableName] = useState('')
  const [newHallName, setNewHallName] = useState('')
  const [settingsDraft, setSettingsDraft] = useState(settings)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [supabaseCredentials, setSupabaseCredentials] = useState({ email: '', password: '' })
  const [supabaseAuthError, setSupabaseAuthError] = useState('')
  const [supabaseAuthBusy, setSupabaseAuthBusy] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' })
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaved, setPasswordSaved] = useState(false)
  const connectionSettingsRef = useRef<HTMLDetailsElement>(null)
  const syncConfigured = syncSettings.provider === 'local'
    ? Boolean(syncSettings.accessToken.trim())
    : Boolean(syncSettings.supabaseUrl.trim() && syncSettings.supabaseAnonKey.trim())
  const syncStatusLabel = syncStatus === 'syncing'
    ? 'Updating devices'
    : syncStatus === 'synced'
      ? 'Devices up to date'
      : syncStatus === 'conflict'
        ? 'Changes need review'
        : syncStatus === 'error'
          ? 'Connection needs attention'
          : syncConfigured
            ? 'Waiting to update'
            : 'This device only'
  const syncStatusText = syncStatus === 'synced'
    ? 'Your restaurant data is up to date across connected devices.'
    : syncStatus === 'conflict'
      ? 'Saved data differs between this device and the cloud. Choose which copy to keep below.'
      : syncStatus === 'error'
        ? 'Data is still saved on this device. The owner can review the connection settings.'
        : syncSettings.provider === 'supabase' && syncConfigured && !supabaseUserEmail
          ? 'Sign in to Supabase on this device once; the restaurant Owner login is separate.'
        : syncConfigured
          ? 'Changes are saved here and update connected devices automatically when online.'
          : 'Changes are saved on this device. Set up a connection to share them with other devices.'

  useEffect(() => {
    setSettingsDraft(settings)
  }, [settings])

  const addAccount = () => {
    if (!form.username.trim() || !form.password.trim()) return
    onAddAccount({
      username: form.username.trim(),
      password: form.password,
      role: form.role,
      displayName: form.displayName.trim() || form.username.trim(),
    })
    setForm({ username: '', password: '', role: 'cashier', displayName: '' })
  }

  const changeOwnPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordError('')
    setPasswordSaved(false)
    if (!passwordForm.current || !passwordForm.next.trim()) {
      setPasswordError('Enter your current password and a new password.')
      return
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError('The new passwords do not match.')
      return
    }
    if (passwordForm.next === passwordForm.current) {
      setPasswordError('Choose a password different from your current password.')
      return
    }
    if (!onChangeOwnPassword(passwordForm.current, passwordForm.next)) {
      setPasswordError('Current password is incorrect. No account was changed.')
      return
    }
    setPasswordForm({ current: '', next: '', confirm: '' })
    setPasswordSaved(true)
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> SETTINGS</div>
          <h1>Restaurant details</h1>
          <p>Manage restaurant details, staff accounts, sync, and printer preferences.</p>
        </div>
      </div>

      <div className="module-layout">
        <div className="panel form-panel settings-panel">
          <div className="panel-heading-row">
            <div>
              <h2>Table management</h2>
              <p>Add the dine-in tables available in your restaurant.</p>
            </div>
            <span className="sync-status-pill synced">{tables.length} tables</span>
          </div>
          <form
            className="add-table-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (onAddTable(newTableName)) setNewTableName('')
            }}
          >
            <label>
              <span>New table name</span>
              <input
                maxLength={40}
                value={newTableName}
                onChange={(event) => setNewTableName(event.target.value)}
                placeholder={`Table ${tables.length + 1}`}
              />
            </label>
            <button className="primary-button" type="submit"><Plus size={15} /> Add table</button>
          </form>
          <form
            className="add-table-form add-hall-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (onAddHall(newHallName)) setNewHallName('')
            }}
          >
            <label>
              <span>New hall name</span>
              <input
                maxLength={40}
                value={newHallName}
                onChange={(event) => setNewHallName(event.target.value)}
                placeholder={`Hall ${halls.length + 1}`}
              />
            </label>
            <button className="secondary-button" type="submit"><Plus size={15} /> Add hall</button>
          </form>
          <div className="table-settings-list">
            {tables.map((table, index) => (
              <span className="table-settings-chip" key={table}>
                <small>{String(index + 1).padStart(2, '0')}</small>
                {table}
                <select
                  aria-label={`Hall for ${table}`}
                  value={tableHalls[table] ?? halls[0] ?? 'Main Hall'}
                  onChange={(event) => onAssignTableHall(table, event.target.value)}
                >
                  {halls.map((hall) => <option key={hall} value={hall}>{hall}</option>)}
                </select>
                <button type="button" className="chip danger" onClick={() => onRemoveTable(table)} aria-label={`Remove ${table}`}>Remove</button>
              </span>
            ))}
          </div>
          <div className="settings-note">Tables with unpaid orders cannot be removed; past order records are preserved.</div>
        </div>

        <div className="panel form-panel settings-panel">
          <div className="panel-heading-row">
            <div>
              <h2><Cloud size={18} /> Automatic data updates</h2>
              <p>Your orders and restaurant changes are saved on this device.</p>
            </div>
            <span className={`sync-status-pill ${syncStatus}`}>
              {syncStatus === 'syncing' ? <RefreshCw size={13} className="sync-spin" /> : <span className="sync-status-dot" />}
              {syncStatusLabel}
            </span>
          </div>
          <p className={`sync-message ${syncStatus}`}>{syncStatusText}</p>
          {canManageAccounts && <details className="sync-advanced" ref={connectionSettingsRef}>
            <summary>Owner connection settings</summary>
            <div className="form-grid">
              <label>
                <span>Connection type</span>
                <select
                  value={syncSettings.provider}
                  onChange={(event) => onSyncSettingsChange({
                    ...syncSettings,
                    provider: event.target.value === 'supabase' ? 'supabase' : 'local',
                  })}
                >
                  <option value="local">Restaurant PC network</option>
                  <option value="supabase">Cloud account</option>
                </select>
              </label>
              {syncSettings.provider === 'local' ? (
                <>
                  <label>
                    <span>PC server address</span>
                    <input
                      value={syncSettings.serverUrl}
                      onChange={(event) => onSyncSettingsChange({ ...syncSettings, serverUrl: event.target.value })}
                      placeholder="/api"
                      autoComplete="url"
                    />
                  </label>
                  <label className="full-span">
                    <span>Connection code</span>
                    <input
                      value={syncSettings.accessToken}
                      onChange={(event) => onSyncSettingsChange({ ...syncSettings, accessToken: event.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="full-span">
                    <span>Cloud address</span>
                    <input
                      value={syncSettings.supabaseUrl}
                      onChange={(event) => onSyncSettingsChange({ ...syncSettings, supabaseUrl: event.target.value })}
                      placeholder="https://your-project.supabase.co"
                      autoComplete="url"
                    />
                  </label>
                  <label className="full-span">
                    <span>Public cloud key</span>
                    <input
                      type="password"
                      value={syncSettings.supabaseAnonKey}
                      onChange={(event) => onSyncSettingsChange({ ...syncSettings, supabaseAnonKey: event.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                </>
              )}
            </div>
            {syncSettings.provider === 'supabase' && (
              <div className="supabase-connect-panel">
                {supabaseUserEmail ? (
                  <div className="settings-actions">
                    <span className="sync-status-pill synced">Connected · {supabaseUserEmail}</span>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={supabaseAuthBusy}
                      onClick={() => {
                        setSupabaseAuthBusy(true)
                        setSupabaseAuthError('')
                        void onSupabaseSignOut()
                          .catch((error: unknown) => setSupabaseAuthError(error instanceof Error ? error.message : 'Could not sign out.'))
                          .finally(() => setSupabaseAuthBusy(false))
                      }}
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <form
                    className="form-grid"
                    onSubmit={(event) => {
                      event.preventDefault()
                      setSupabaseAuthBusy(true)
                      setSupabaseAuthError('')
                      void onSupabaseSignIn(supabaseCredentials.email, supabaseCredentials.password)
                        .then(() => {
                          setSupabaseCredentials((current) => ({ ...current, password: '' }))
                          if (connectionSettingsRef.current) connectionSettingsRef.current.open = false
                        })
                        .catch((error: unknown) => setSupabaseAuthError(error instanceof Error ? error.message : 'Could not connect the cloud account.'))
                        .finally(() => setSupabaseAuthBusy(false))
                    }}
                  >
                    <label>
                      <span>Cloud account email</span>
                      <input
                        type="email"
                        required
                        value={supabaseCredentials.email}
                        onChange={(event) => setSupabaseCredentials({ ...supabaseCredentials, email: event.target.value })}
                        autoComplete="username"
                      />
                    </label>
                    <label>
                      <span>Cloud account password</span>
                      <input
                        type="password"
                        required
                        value={supabaseCredentials.password}
                        onChange={(event) => setSupabaseCredentials({ ...supabaseCredentials, password: event.target.value })}
                        autoComplete="current-password"
                      />
                    </label>
                    <div className="settings-actions full-span">
                      <button className="primary-button" type="submit" disabled={supabaseAuthBusy || !syncSettings.supabaseUrl.trim() || !syncSettings.supabaseAnonKey.trim()}>
                        <Cloud size={15} /> Connect cloud account
                      </button>
                    </div>
                  </form>
                )}
                {supabaseAuthError && <p className="sync-message error" role="alert">{supabaseAuthError}</p>}
              </div>
            )}
            {syncMessage && <p className={`sync-message ${syncStatus}`}>{syncMessage}</p>}
            {pendingSyncSnapshot && (
              <div className="settings-actions sync-resolution">
                <span>This device and saved cloud data differ. Choose which version to keep:</span>
                {pendingSyncSnapshot.payload && (
                  <button type="button" className="secondary-button" onClick={() => onResolveSyncConflict('server')}>
                    Use saved online data
                  </button>
                )}
                <button type="button" className="secondary-button" onClick={() => onResolveSyncConflict('device')}>
                  Use this device’s data everywhere
                </button>
              </div>
            )}
            <div className="settings-actions sync-advanced-actions">
              <button type="button" className="secondary-button" onClick={() => {
                if (connectionSettingsRef.current) connectionSettingsRef.current.open = false
              }}>Done</button>
            </div>
          </details>}
        </div>

        <div className="panel form-panel settings-panel">
          <h2>General settings</h2>
          <div className="form-grid">
            <label>
              <span>Restaurant name</span>
              <input value={settingsDraft.restaurantName} onChange={(event) => { setSettingsDraft({ ...settingsDraft, restaurantName: event.target.value }); setSettingsSaved(false) }} />
            </label>
            <label className="full-span">
              <span>Receipt phone numbers</span>
              <textarea
                rows={2}
                value={settingsDraft.phone}
                onChange={(event) => { setSettingsDraft({ ...settingsDraft, phone: event.target.value }); setSettingsSaved(false) }}
                placeholder="Separate multiple numbers with commas"
              />
              <small>All listed numbers will be printed on the receipt.</small>
            </label>
            <label className="full-span">
              <span>Address</span>
              <input value={settingsDraft.address} onChange={(event) => { setSettingsDraft({ ...settingsDraft, address: event.target.value }); setSettingsSaved(false) }} />
            </label>
            <label>
              <span>Printer size</span>
              <select value={settingsDraft.printerSize} onChange={(event) => { setSettingsDraft({ ...settingsDraft, printerSize: event.target.value as RestaurantSettings['printerSize'] }); setSettingsSaved(false) }}>
                <option value="80mm">80mm</option>
                <option value="58mm">58mm</option>
              </select>
            </label>
            <label className="full-span">
              <span>Bill thank-you message</span>
              <input value={settingsDraft.thankYouMessage} onChange={(event) => { setSettingsDraft({ ...settingsDraft, thankYouMessage: event.target.value }); setSettingsSaved(false) }} />
            </label>
          </div>
          <div className="settings-actions">
            <button type="button" className="primary-button" onClick={() => {
              setSavingSettings(true)
              setSettingsError('')
              void onSave(settingsDraft)
                .then(() => setSettingsSaved(true))
                .catch(() => setSettingsError('Settings were not saved. Please try again.'))
                .finally(() => setSavingSettings(false))
            }} disabled={savingSettings}>
              <Check size={15} /> {settingsSaved ? 'Settings saved' : 'Save settings'}
            </button>
          </div>
          {settingsError && <p className="sync-message error" role="alert">{settingsError}</p>}
        </div>

        <div className="panel form-panel settings-panel">
          <h2>Change my password</h2>
          <form className="form-grid" onSubmit={changeOwnPassword}>
            <label>
              <span>Current password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passwordForm.current}
                onChange={(event) => setPasswordForm((current) => ({ ...current, current: event.target.value }))}
              />
            </label>
            <label>
              <span>New password</span>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={passwordForm.next}
                onChange={(event) => setPasswordForm((current) => ({ ...current, next: event.target.value }))}
              />
            </label>
            <label className="full-span">
              <span>Confirm new password</span>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={passwordForm.confirm}
                onChange={(event) => setPasswordForm((current) => ({ ...current, confirm: event.target.value }))}
              />
            </label>
            <div className="settings-actions full-span">
              <button className="primary-button" type="submit">Update my password</button>
            </div>
          </form>
          {passwordError && <p className="sync-message error" role="alert">{passwordError}</p>}
          {passwordSaved && <p className="sync-message synced" role="status">Your password was updated for this account only.</p>}
        </div>

        {canManageAccounts && <div className="panel form-panel settings-panel">
          <h2>Create staff account</h2>
          <div className="form-grid">
            <label>
              <span>Display name</span>
              <input value={form.displayName} onChange={(event) => setForm((current) => ({ ...current, displayName: event.target.value }))} />
            </label>
            <label>
              <span>Username</span>
              <input value={form.username} onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} />
            </label>
            <label>
              <span>Password</span>
              <input type="password" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} />
            </label>
            <label>
              <span>Role</span>
              <select value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as Role }))}>
                <option value="owner">Owner</option>
                <option value="cashier">Cashier</option>
              </select>
            </label>
          </div>
          <button type="button" className="primary-button" onClick={addAccount}>Create account</button>
        </div>}

        {canManageAccounts && <div className="panel list-panel">
          <h2>Staff accounts</h2>
          <div className="stack-list">
            {accounts.map((account) => (
              <div key={account.username} className="stack-row">
                <span className="stack-tag">{account.role}</span>
                <div>
                  <strong>{account.displayName}</strong>
                  <small>{account.username}</small>
                </div>
                {account.username.toLowerCase() !== 'owner' && (
                  <button type="button" className="chip danger" onClick={() => onDeleteAccount(account.username)}>Remove</button>
                )}
              </div>
            ))}
          </div>
        </div>}
      </div>
    </section>
  )
}

function DailyClosingPanel({
  orders,
  expenses,
  closings,
  creditDebit,
  closedBy,
  now,
  onClose,
}: {
  orders: Order[]
  expenses: Expense[]
  closings: DailyClosing[]
  creditDebit: CreditDebitEntry[]
  closedBy: string
  now: Date
  onClose: (closing: DailyClosing) => void
}) {
  const date = localDateKey(now)
  const todayClosings = closings
    .filter((closing) => closing.date === date)
    .sort((first, second) => second.closedAt.localeCompare(first.closedAt))
  const todayOrderCount = orders.filter((order) =>
    order.status !== 'cancelled' && localDateKey(new Date(order.createdAt)) === date,
  ).length
  const saleOrders = orders.filter((order) => order.status === 'paid' && localDateKey(new Date(order.paidAt ?? order.createdAt)) === date)
  const totalSale = saleOrders.reduce((sum, order) => sum + order.total, 0)
  const totalCash = saleOrders
    .filter((order) => order.paymentMethod === 'Cash')
    .reduce((sum, order) => sum + order.total, 0)
  const totalEasypaisa = saleOrders
    .filter((order) => order.paymentMethod === 'Easypaisa')
    .reduce((sum, order) => sum + order.total, 0)
  const totalBank = saleOrders
    .filter((order) => order.paymentMethod === 'Bank' || order.paymentMethod === 'Account' || order.paymentMethod === 'Card')
    .reduce((sum, order) => sum + order.total, 0)
  const totalExpense = getExpensesForDate(expenses, date).reduce((sum, expense) => sum + expense.amount, 0)
  const creditDebitSummary = getCreditDebitSummary(creditDebit, date)
  const estimatedItemCost = saleOrders.reduce((sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.unitCost * item.quantity, 0), 0)
  const soldItems = new Map<string, number>()
  saleOrders.forEach((order) => {
    order.items.forEach((item) => soldItems.set(item.name, (soldItems.get(item.name) ?? 0) + item.quantity))
  })
  const soldItemBreakdown = [...soldItems.entries()]
    .map(([name, quantity]) => ({ name, quantity }))
    .sort((first, second) => second.quantity - first.quantity)
  const cashierSubmittedAmount = totalCash
  const cashInHand = totalCash - cashierSubmittedAmount

  const closeDay = () => {
    const confirmation = [
      `Closing number: ${todayClosings.length + 1}`,
      `Orders today: ${todayOrderCount}`,
      `Total sale: ${formatCurrency(totalSale)}`,
      `Expenses: ${formatCurrency(totalExpense)}`,
      `Cash: ${formatCurrency(totalCash)}`,
      `Easypaisa: ${formatCurrency(totalEasypaisa)}`,
      `Bank: ${formatCurrency(totalBank)}`,
      `Credit added: ${formatCurrency(creditDebitSummary.creditAddedToday)}`,
      `Debit added: ${formatCurrency(creditDebitSummary.debitAddedToday)}`,
      `Cash submitted: ${formatCurrency(cashierSubmittedAmount)}`,
      `Cash remaining: ${formatCurrency(cashInHand)}`,
    ].join('\n')
    if (!window.confirm(`Confirm daily closing?\n\n${confirmation}`)) return
    onClose({
      id: crypto.randomUUID(),
      date,
      shift: 'Daily',
      closedAt: new Date().toISOString(),
      closedBy,
      totalSale,
      totalCash,
      totalEasypaisa,
      totalBank,
      totalCard: totalBank,
      totalExpense,
      cashInHand,
      cashierSubmittedAmount,
      orderCount: todayOrderCount,
      soldItems: soldItemBreakdown,
      estimatedItemCost,
      profit: totalSale - totalExpense - estimatedItemCost,
    })
  }

  return (
    <section className="screen-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> DAILY CLOSING</div>
          <h1>Close the day confidently</h1>
          <p>{date} · Review all of today’s sales, expenses, and cash before saving the daily closing report.</p>
        </div>
      </div>

      <div className="report-grid">
        <div className="report-card"><span>Orders today</span><strong>{todayOrderCount}</strong></div>
        <div className="report-card"><span>Total sale</span><strong>{formatCurrency(totalSale)}</strong></div>
        <div className="report-card"><span>Total expenses</span><strong>{formatCurrency(totalExpense)}</strong></div>
        <div className="report-card"><span>Total cash</span><strong>{formatCurrency(totalCash)}</strong></div>
        <div className="report-card"><span>Easypaisa</span><strong>{formatCurrency(totalEasypaisa)}</strong></div>
        <div className="report-card"><span>Bank</span><strong>{formatCurrency(totalBank)}</strong></div>
        <div className="report-card"><span>Credit added</span><strong>{formatCurrency(creditDebitSummary.creditAddedToday)}</strong></div>
        <div className="report-card"><span>Debit added</span><strong>{formatCurrency(creditDebitSummary.debitAddedToday)}</strong></div>
        <div className="report-card"><span>Cash in hand</span><strong>{formatCurrency(cashInHand)}</strong></div>
      </div>

      <div className="panel list-panel report-list">
        <h2>Closing summary</h2>
        <div className="stack-list">
          <div className="stack-row"><div><strong>Total expense</strong><small>Expenses entered today</small></div><span className="stack-tag">{formatCurrency(totalExpense)}</span></div>
          <div className="stack-row"><div><strong>Cash submitted</strong><small>Automatically matches recorded cash payments</small></div><span className="stack-tag">{formatCurrency(cashierSubmittedAmount)}</span></div>
          <div className="stack-row"><div><strong>Net profit / loss</strong><small>Sales − expenses − recipe cost</small></div><span className="stack-tag">{formatCurrency(totalSale - totalExpense - estimatedItemCost)}</span></div>
        </div>
        {todayClosings.length > 0 && (
          <div className="settings-note">Today already has {todayClosings.length} saved closing{todayClosings.length === 1 ? '' : 's'}. You can save another snapshot at any time.</div>
        )}
          <div className="closing-sold-items">
            <h3>Items sold today</h3>
            {soldItemBreakdown.length ? soldItemBreakdown.map((item) => (
              <div className="stack-row" key={item.name}>
                <strong>{item.name}</strong>
                <span className="stack-tag">{formatOrderQuantity(item.quantity)}</span>
              </div>
            )) : <p>No paid items recorded yet.</p>}
          </div>
        <button className="primary-button" type="button" style={{ marginTop: '14px' }} onClick={closeDay}>Save closing #{todayClosings.length + 1}</button>
        {todayClosings.length > 0 && (
          <div className="stack-list" style={{ marginTop: '16px' }}>
            <h3>Today’s saved closings</h3>
            {todayClosings.map((closing, index) => (
              <div className="stack-row" key={closing.id}>
                <div><strong>Closing #{todayClosings.length - index}</strong><small>{formatTime(closing.closedAt)} · {closing.closedBy}</small></div>
                <span className="stack-tag">{formatCurrency(closing.totalSale)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

type DashboardProps = {
  dayName: string
  now: Date
  todayRevenue: number
  todayProfit: number
  todayExpenseTotal: number
  todaysOrders: Order[]
  todaysPaidOrders: Order[]
  orders: Order[]
  menu: MenuItem[]
  inventory: InventoryItem[]
  onNavigate: () => void
  onInventory: () => void
  onOpenOrder: (order: Order) => void
  canCreateOrders: boolean
  isOwner: boolean
  onApplyOwnerDiscount: (orderId: string, discount: number) => boolean
}

function Dashboard({
  dayName,
  now,
  todayRevenue,
  todayProfit,
  todayExpenseTotal,
  todaysOrders,
  todaysPaidOrders,
  orders,
  menu,
  inventory,
  onNavigate,
  onInventory,
  onOpenOrder,
  canCreateOrders,
  isOwner,
  onApplyOwnerDiscount,
}: DashboardProps) {
  const [reviewedOrder, setReviewedOrder] = useState<Order | null>(null)
  const [discountAmountInput, setDiscountAmountInput] = useState('')
  const [discountPercentInput, setDiscountPercentInput] = useState('')
  const [customerPaysInput, setCustomerPaysInput] = useState('')
  const bestSellers = useMemo(() => {
    const counts = new Map<string, number>()
    todaysPaidOrders.forEach((order) =>
      order.items.forEach((item) => counts.set(item.name, (counts.get(item.name) ?? 0) + item.quantity)),
    )
    return [...counts.entries()].sort((first, second) => second[1] - first[1]).slice(0, 3)
  }, [todaysPaidOrders])
  const today = now
  const startOfWeek = new Date(today)
  const mondayOffset = (today.getDay() + 6) % 7
  startOfWeek.setDate(today.getDate() - mondayOffset)
  startOfWeek.setHours(0, 0, 0, 0)
  const weekData = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startOfWeek)
    date.setDate(startOfWeek.getDate() + index)
    const key = localDateKey(date)
    const sales = orders
      .filter((order) => order.status === 'paid' && localDateKey(new Date(order.paidAt ?? order.createdAt)) === key)
      .reduce((sum, order) => sum + order.total, 0)
    return {
      key,
      label: new Intl.DateTimeFormat('en-PK', { weekday: 'short' }).format(date),
      day: date.getDate(),
      sales,
      active: key === localDateKey(today),
    }
  })
  const maxSales = Math.max(...weekData.map((day) => day.sales), 1)
  const sortedRecentOrders = [...todaysOrders]
    .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime())
  const billedUnpaidOrders = orders
    .filter((order) => order.status === 'billed')
    .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
  const recentOrders = isOwner
    ? [...billedUnpaidOrders, ...sortedRecentOrders.filter((order) => order.status !== 'billed')]
      .slice(0, Math.max(5, billedUnpaidOrders.length))
    : sortedRecentOrders.slice(0, 5)
  const lowStock = inventory.filter((item) => item.stock <= item.alertThreshold)
  const reviewedDiscount = reviewedOrder
    ? Math.round(Math.min(reviewedOrder.subtotal, Math.max(0, Number(discountAmountInput) || 0)) * 100) / 100
    : 0
  const reviewedTotal = reviewedOrder
    ? calculateOrderTotal(reviewedOrder.subtotal, reviewedDiscount, reviewedOrder.taxRate ?? 0)
    : 0
  const reviewedPercent = reviewedOrder?.subtotal ? reviewedDiscount / reviewedOrder.subtotal * 100 : 0
  const openOrderReview = (order: Order) => {
    setReviewedOrder(order)
    const discount = Math.min(order.subtotal, Math.max(0, order.discount))
    setDiscountAmountInput(discount.toFixed(2))
    setDiscountPercentInput(order.subtotal ? (discount / order.subtotal * 100).toFixed(2) : '0')
    setCustomerPaysInput(String(order.total))
  }
  const updateDiscountAmount = (value: string) => {
    setDiscountAmountInput(value)
    if (!reviewedOrder || value.trim() === '') return
    const amount = Math.round(Math.min(reviewedOrder.subtotal, Math.max(0, Number(value) || 0)) * 100) / 100
    setDiscountPercentInput(reviewedOrder.subtotal ? (amount / reviewedOrder.subtotal * 100).toFixed(2) : '0')
    setCustomerPaysInput(String(calculateOrderTotal(reviewedOrder.subtotal, amount, reviewedOrder.taxRate ?? 0)))
  }
  const updateDiscountPercent = (value: string) => {
    setDiscountPercentInput(value)
    if (!reviewedOrder || value.trim() === '') return
    const percent = Math.min(100, Math.max(0, Number(value) || 0))
    const amount = Math.round(reviewedOrder.subtotal * percent) / 100
    setDiscountAmountInput(amount.toFixed(2))
    setCustomerPaysInput(String(calculateOrderTotal(reviewedOrder.subtotal, amount, reviewedOrder.taxRate ?? 0)))
  }
  const updateCustomerPays = (value: string) => {
    setCustomerPaysInput(value)
    if (!reviewedOrder || value.trim() === '') return
    const amount = calculateDiscountForCustomerTotal(reviewedOrder.subtotal, reviewedOrder.taxRate ?? 0, Number(value))
    setDiscountAmountInput(amount.toFixed(2))
    setDiscountPercentInput(reviewedOrder.subtotal ? (amount / reviewedOrder.subtotal * 100).toFixed(2) : '0')
  }
  const saveOwnerDiscount = () => {
    if (!reviewedOrder || reviewedOrder.status !== 'billed') return
    const amount = Math.round(Math.min(reviewedOrder.subtotal, Math.max(0, Number(discountAmountInput) || 0)) * 100) / 100
    const nextTotal = calculateOrderTotal(reviewedOrder.subtotal, amount, reviewedOrder.taxRate ?? 0)
    const originalTotal = getOrderTotalBeforeDiscount(reviewedOrder)
    if (!window.confirm(
      `${reviewedOrder.number}\nOriginal bill: ${formatCurrency(originalTotal)}\nDiscount: ${formatCurrency(amount)} (${reviewedPercent.toFixed(2)}%)\nCustomer pays: ${formatCurrency(nextTotal)}\n\nUpdate this unpaid bill?`,
    )) return
    if (onApplyOwnerDiscount(reviewedOrder.id, amount)) setReviewedOrder(null)
  }

  return (
    <section className="screen-content dashboard-content">
      <div className="dashboard-welcome">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> {dayName.toUpperCase()} AT A GLANCE</div>
          <h1>Good food. <span>Great business.</span></h1>
          <p>Here’s how your restaurant is doing today.</p>
        </div>
        <button className="primary-button dashboard-cta" type="button" onClick={onNavigate}>
          {canCreateOrders ? <><Plus size={17} /> Create an order</> : <><BarChart3 size={17} /> View reports</>}
        </button>
        <div className="welcome-decoration" aria-hidden="true">
          <span className="welcome-orbit orbit-one" />
          <span className="welcome-orbit orbit-two" />
          <span className="welcome-leaf">✳</span>
        </div>
      </div>

      <div className="metric-grid">
        <MetricCard
          title="Today’s revenue"
          value={formatCurrency(todayRevenue)}
          caption={todayRevenue > 0 ? 'Collected from paid bills' : 'No paid bills recorded yet'}
          icon={<Wallet size={19} />}
          tone="green"
          trend={todayRevenue > 0 ? 'Live total' : undefined}
        />
        <MetricCard
          title="Today’s profit"
          value={formatCurrency(todayProfit)}
          caption="After estimated dish cost and expenses"
          icon={<BarChart3 size={19} />}
          tone="blue"
          trend={todayProfit > 0 ? 'Estimated' : undefined}
        />
        <MetricCard
          title="Total orders"
          value={String(todaysOrders.length)}
          caption="Orders started today"
          icon={<ShoppingBag size={19} />}
          tone="amber"
          trend={todaysOrders.length > 0 ? 'Today' : undefined}
        />
        <MetricCard
          title="Expenses"
          value={formatCurrency(todayExpenseTotal)}
          caption={todayExpenseTotal > 0 ? 'Logged today' : 'No expenses logged yet'}
          icon={<CircleDollarSign size={19} />}
          tone="rose"
          trend={todayExpenseTotal > 0 ? 'Today' : 'Pending'}
        />
      </div>

      <div className="dashboard-main-grid">
        <section className="panel sales-panel">
          <div className="panel-heading">
            <div>
              <h2>Sales overview</h2>
              <p>Your paid sales this week</p>
            </div>
            <span className="panel-select"><span>This week</span><ChevronDown size={14} /></span>
          </div>
          <div className="chart-summary">
            <strong>{formatCurrency(weekData.reduce((sum, day) => sum + day.sales, 0))}</strong>
            <span><span className="chart-summary-dot" /> Revenue</span>
          </div>
          <div className="sales-chart" role="img" aria-label="Daily sales this week">
            <div className="chart-y-labels">
              <span>{formatCurrency(maxSales)}</span>
              <span>{formatCurrency(maxSales / 2)}</span>
              <span>Rs 0</span>
            </div>
            <div className="chart-plot">
              <div className="chart-gridline line-one" />
              <div className="chart-gridline line-two" />
              <div className="chart-gridline line-three" />
              <div className="chart-bars">
                {weekData.map((day) => (
                  <div className="chart-day" key={day.key}>
                    <div className="bar-track">
                      <span
                        className={`sales-bar ${day.active ? 'today-bar' : ''} ${day.sales === 0 ? 'empty-bar' : ''}`}
                        style={{ height: `${Math.max(day.sales > 0 ? 8 : 3, (day.sales / maxSales) * 100)}%` }}
                        title={`${day.label}: ${formatCurrency(day.sales)}`}
                      />
                    </div>
                    <span className={`chart-day-label ${day.active ? 'today-label' : ''}`}>{day.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {weekData.every((day) => day.sales === 0) && (
            <p className="chart-empty-note">Your sales will appear here as soon as the first bill is paid.</p>
          )}
        </section>

        <section className="panel bestseller-panel">
          <div className="panel-heading">
            <div>
              <h2>Today’s favourites</h2>
              <p>Top dishes by quantity sold</p>
            </div>
            <span className="mini-icon mint"><Flame size={17} /></span>
          </div>
          {bestSellers.length > 0 ? (
            <div className="bestseller-list">
              {bestSellers.map(([name, count], index) => {
                const item = menu.find((menuItem) => menuItem.name === name)
                return (
                  <div className="bestseller-row" key={name}>
                    <span className={`bestseller-emoji rank-${index}`}>{item?.emoji ?? '🍽️'}</span>
                    <span className="bestseller-name"><strong>{name}</strong><small>{index === 0 ? 'Best seller today' : 'Popular choice'}</small></span>
                    <span className="bestseller-count">{count}<small>{count === 1 ? ' plate' : ' plates'}</small></span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="bestseller-empty">
              <span className="empty-plate">🍽️</span>
              <strong>Your next signature dish starts here</strong>
              <span>Paid orders will reveal your best sellers.</span>
              <button type="button" onClick={onNavigate}>{canCreateOrders ? 'Take your first order' : 'View reports'} <ArrowUpRight size={14} /></button>
            </div>
          )}
        </section>
      </div>

      <section className="panel recent-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent orders</h2>
            <p>{isOwner ? 'Unpaid bills appear first. Tap one to review or adjust it.' : 'Your latest service at a glance'}</p>
          </div>
          <button className="text-button" type="button" onClick={onNavigate}>{canCreateOrders ? 'New order' : 'View reports'} <ArrowUpRight size={14} /></button>
        </div>
        {recentOrders.length > 0 ? (
          <div className="recent-table-wrap">
            <table className="recent-table">
              <thead>
                <tr><th>ORDER</th><th>TABLE / TYPE</th><th>ITEMS</th><th>AMOUNT</th><th>TIME</th><th>STATUS</th></tr>
              </thead>
              <tbody>
                {recentOrders.map((order) => (
                  <tr key={order.id} onClick={() => isOwner ? openOrderReview(order) : onOpenOrder(order)} className="order-row-clickable">
                    <td><strong className="order-number">{order.number}</strong></td>
                    <td><span className="table-pill">{formatOrderLocation(order)}</span></td>
                    <td className="recent-items">{order.items.map((item) => `${formatOrderQuantity(item.quantity)} × ${item.name}`).join(', ')}</td>
                    <td>
                      <strong>{formatCurrency(order.total)}</strong>
                      {order.discount > 0 && <small className="owner-bill-adjustment">Bill {formatCurrency(getOrderTotalBeforeDiscount(order))} · discount {formatCurrency(order.discount)}</small>}
                    </td>
                    <td className="recent-time">{formatTime(order.createdAt)}</td>
                    <td><span className={`status-pill ${order.status === 'paid' ? 'paid' : order.status === 'cancelled' ? 'cancelled' : 'unpaid'}`}>{order.status === 'billed' ? 'Unpaid bill' : order.status === 'paid' ? 'Paid' : order.status === 'cancelled' ? 'Cancelled' : `${order.status[0].toUpperCase()}${order.status.slice(1)}`}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="recent-empty">
            <span className="recent-empty-icon"><ShoppingBag size={18} /></span>
            <div><strong>No orders yet today</strong><span>Your service starts with one tap.</span></div>
            <button type="button" onClick={onNavigate}>{canCreateOrders ? 'Create an order' : 'View reports'} <ArrowUpRight size={14} /></button>
          </div>
        )}
      </section>
      {lowStock.length > 0 && (
        <section className="panel dashboard-low-stock" aria-label="Low stock alerts">
          <div className="panel-heading">
            <div><h2>Low stock alert</h2><p>{lowStock.length} ingredient{lowStock.length === 1 ? '' : 's'} at or below reorder level</p></div>
            <button type="button" className="text-button" onClick={onInventory}>Review inventory <ArrowUpRight size={14} /></button>
          </div>
          <div className="low-stock-list">
            {lowStock.map((item) => (
              <span className="low-stock-chip" key={item.name}><strong>{item.name}</strong><small>{item.stock} {item.unit} left · alert at {item.alertThreshold}</small></span>
            ))}
          </div>
        </section>
      )}
      {reviewedOrder && (
        <div className="archive-report-backdrop">
          <section className="archive-report-preview owner-order-review" role="dialog" aria-modal="true" aria-labelledby="owner-order-review-title">
            <header className="archive-report-heading">
              <div>
                <span>OWNER · UNPAID ORDER</span>
                <h2 id="owner-order-review-title">{reviewedOrder.number} · {reviewedOrder.table}</h2>
                <p>{reviewedOrder.orderType} · {formatTime(reviewedOrder.createdAt)} · {reviewedOrder.status}</p>
              </div>
              <button type="button" className="mobile-cart-close archive-report-close" onClick={() => setReviewedOrder(null)} aria-label="Close order details"><X size={18} /></button>
            </header>
            <div className="owner-order-review-content">
              <h3>Order items</h3>
              <div className="owner-order-item-list">
                {reviewedOrder.items.map((item) => (
                  <div className="stack-row" key={`${reviewedOrder.id}-${item.lineId ?? item.menuItemId}`}>
                    <span>{formatOrderQuantity(item.quantity)} × {item.name}</span>
                    <strong>{formatCurrency(item.price * item.quantity)}</strong>
                  </div>
                ))}
              </div>
              <div className="report-grid owner-order-totals">
                  <div className="report-card"><span>Bill before discount</span><strong>{formatCurrency(getOrderTotalBeforeDiscount(reviewedOrder))}</strong></div>
                  <div className="report-card"><span>Discount</span><strong>{formatCurrency(reviewedDiscount)} · {reviewedPercent.toFixed(2)}%</strong></div>
                  <div className="report-card"><span>Customer pays</span><strong>{formatCurrency(reviewedTotal)}</strong></div>
              </div>
              {reviewedOrder.status === 'billed' ? (
                <>
                  <h3>Adjust discount · cashier bill updates when synced</h3>
                  <div className="form-grid owner-discount-fields">
                    <label>
                      <span>Discount percent</span>
                      <input type="number" min="0" max="100" step="0.01" value={discountPercentInput} onChange={(event) => updateDiscountPercent(event.target.value)} onBlur={() => setDiscountPercentInput(reviewedPercent.toFixed(2))} />
                    </label>
                    <label>
                      <span>Discount amount (Rs)</span>
                      <input type="number" min="0" max={reviewedOrder.subtotal} step="0.01" value={discountAmountInput} onChange={(event) => updateDiscountAmount(event.target.value)} />
                    </label>
                    <label className="full-span">
                      <span>Customer pays (Rs)</span>
                      <input type="number" min="0" step="1" value={customerPaysInput} onChange={(event) => updateCustomerPays(event.target.value)} />
                    </label>
                  </div>
                  <p className="ledger-help">The percentage is calculated from the original subtotal. The printed customer receipt shows the items and final total, not the discount.</p>
                </>
              ) : (
                <p className="settings-note">Discount adjustment will be available after the cashier generates the bill.</p>
              )}
            </div>
            <footer className="archive-report-actions">
              <button type="button" className="secondary-button" onClick={() => setReviewedOrder(null)}>Close</button>
              {reviewedOrder.status === 'billed' && <button type="button" className="primary-button" onClick={saveOwnerDiscount}>Update bill for cashier</button>}
            </footer>
          </section>
        </div>
      )}
    </section>
  )
}

type MetricCardProps = {
  title: string
  value: string
  caption: string
  icon: React.ReactNode
  tone: 'green' | 'blue' | 'amber' | 'rose'
  trend?: string
}

function MetricCard({ title, value, caption, icon, tone, trend }: MetricCardProps) {
  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <span className={`metric-icon ${tone}`}>{icon}</span>
        {trend && (
          <span className={`metric-trend ${trend === 'Coming next' ? 'muted' : ''}`}>
            {trend === 'Coming next' ? <Clock3 size={12} /> : trend === 'Estimated' ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
            {trend}
          </span>
        )}
      </div>
      <div className="metric-title">{title}</div>
      <strong className="metric-value">{value}</strong>
      <span className="metric-caption">{caption}</span>
    </article>
  )
}

export default App
