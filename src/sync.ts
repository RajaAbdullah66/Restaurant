import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { InventoryItem, RestaurantData } from './data'

export type SyncSettings = {
  provider: 'local' | 'supabase'
  serverUrl: string
  accessToken: string
  supabaseUrl: string
  supabaseAnonKey: string
}

export type SyncPayload = {
  restaurantData: RestaurantData
  inventory: InventoryItem[]
}

export type SyncSnapshot = {
  revision: number
  payload: SyncPayload | null
  updatedAt: string | null
}

type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }

type SupabaseDatabase = {
  public: {
    Tables: {
      restaurant_members: {
        Row: { user_id: string; role: string; created_at: string }
        Insert: { user_id: string; role: string; created_at?: string }
        Update: { user_id?: string; role?: string; created_at?: string }
        Relationships: []
      }
      restaurant_snapshots: {
        Row: { id: number; revision: number; payload: Json; updated_at: string }
        Insert: { id: number; revision: number; payload: Json; updated_at?: string }
        Update: { id?: number; revision?: number; payload?: Json; updated_at?: string }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

type SnapshotRow = SupabaseDatabase['public']['Tables']['restaurant_snapshots']['Row']

export class SyncConflictError extends Error {
  readonly snapshot: SyncSnapshot

  constructor(snapshot: SyncSnapshot) {
    super('Another device saved changes after this device last synced.')
    this.name = 'SyncConflictError'
    this.snapshot = snapshot
  }
}

let supabaseClient: SupabaseClient<SupabaseDatabase> | null = null
let supabaseConfigKey = ''

function getSupabaseClient(settings: SyncSettings) {
  const url = settings.supabaseUrl.trim().replace(/\/+$/, '')
  const anonKey = settings.supabaseAnonKey.trim()
  if (!url || !anonKey) throw new Error('Enter the Supabase project URL and publishable key.')

  const configKey = `${url}\n${anonKey}`
  if (configKey !== supabaseConfigKey) {
    supabaseClient = createClient<SupabaseDatabase>(url, anonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: false,
        persistSession: true,
      },
    })
    supabaseConfigKey = configKey
  }
  if (!supabaseClient) throw new Error('Could not initialize the Supabase client.')
  return supabaseClient
}

function isSyncPayload(value: unknown): value is SyncPayload {
  if (typeof value !== 'object' || value === null) return false
  const payload = value as Partial<SyncPayload>
  return Boolean(
    payload.restaurantData &&
    Array.isArray(payload.restaurantData.menu) &&
    Array.isArray(payload.restaurantData.orders) &&
    Array.isArray(payload.restaurantData.expenses) &&
    payload.restaurantData.settings &&
    Array.isArray(payload.inventory),
  )
}

function toSyncSnapshot(row: SnapshotRow | null): SyncSnapshot {
  if (!row) return { revision: 0, payload: null, updatedAt: null }
  if (!isSyncPayload(row.payload)) throw new Error('The Supabase snapshot has an invalid restaurant data format.')
  return { revision: row.revision, payload: row.payload, updatedAt: row.updated_at }
}

async function requireSupabaseSession(settings: SyncSettings) {
  const client = getSupabaseClient(settings)
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  if (!data.session) throw new Error('Sign in to your Supabase account in Settings to sync this device.')
  const { data: membership, error: membershipError } = await client
    .from('restaurant_members')
    .select('role')
    .eq('user_id', data.session.user.id)
    .maybeSingle()
  if (membershipError) throw membershipError
  if (!membership) throw new Error('This Supabase account is not an authorized restaurant member. Ask the owner to add it.')
  return { client, session: data.session }
}

export async function getSupabaseSession(settings: SyncSettings): Promise<Session | null> {
  const client = getSupabaseClient(settings)
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  return data.session
}

export function subscribeToSupabaseSession(
  settings: SyncSettings,
  onSessionChange: (session: Session | null) => void,
) {
  const client = getSupabaseClient(settings)
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    onSessionChange(session)
  })
  return () => data.subscription.unsubscribe()
}

export async function signInToSupabase(settings: SyncSettings, email: string, password: string): Promise<Session> {
  const client = getSupabaseClient(settings)
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error
  if (!data.session) throw new Error('Supabase did not return a signed-in session.')
  return data.session
}

export async function signOutFromSupabase(settings: SyncSettings): Promise<void> {
  const client = getSupabaseClient(settings)
  const { error } = await client.auth.signOut()
  if (error) throw error
}

export function createSyncPayload(restaurantData: RestaurantData, inventory: InventoryItem[]): SyncPayload {
  return {
    restaurantData: {
      ...restaurantData,
      tables: restaurantData.tables ?? ['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5', 'Table 6'],
      cart: [],
      orderType: 'Dine-in',
      selectedTable: 'Table 1',
      discount: 0,
      activeOrderId: null,
      deliveryDetails: { name: '', phone: '', address: '' },
    },
    inventory,
  }
}

function getApiUrl(serverUrl: string, pathname: string) {
  const baseUrl = serverUrl.trim().replace(/\/+$/, '')
  return `${baseUrl}${pathname}`
}

async function requestJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
    cache: 'no-store',
  })

  const body = await response.json() as {
    error?: string
    revision?: number
    payload?: SyncPayload | null
    updatedAt?: string | null
  }
  if (response.status === 409) {
    if (typeof body.revision !== 'number') throw new Error('The sync server returned an invalid conflict response.')
    throw new SyncConflictError({
      revision: body.revision,
      payload: body.payload ?? null,
      updatedAt: body.updatedAt ?? null,
    })
  }
  if (!response.ok) throw new Error(body.error || `Sync server returned ${response.status}.`)
  return body as T
}

export function loadSyncSettings(): SyncSettings {
  try {
    const value = localStorage.getItem('mehfil-sync-settings')
    if (!value) {
      return { provider: 'local', serverUrl: '/api', accessToken: '', supabaseUrl: '', supabaseAnonKey: '' }
    }
    const parsed = JSON.parse(value) as Partial<SyncSettings>
    return {
      provider: parsed.provider === 'supabase' ? 'supabase' : 'local',
      serverUrl: parsed.serverUrl ?? '/api',
      accessToken: parsed.accessToken ?? '',
      supabaseUrl: parsed.supabaseUrl ?? '',
      supabaseAnonKey: parsed.supabaseAnonKey ?? '',
    }
  } catch (error) {
    console.error('Could not read sync settings.', error)
    return { provider: 'local', serverUrl: '/api', accessToken: '', supabaseUrl: '', supabaseAnonKey: '' }
  }
}

export function getSyncStorageKeys(settings: SyncSettings) {
  if (settings.provider === 'local') {
    return { revision: 'mehfil-sync-revision', fingerprint: 'mehfil-sync-fingerprint' }
  }
  const projectKey = encodeURIComponent(settings.supabaseUrl.trim().toLowerCase())
  return {
    revision: `mehfil-sync-revision-supabase-${projectKey}`,
    fingerprint: `mehfil-sync-fingerprint-supabase-${projectKey}`,
  }
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, stableValue((value as Record<string, unknown>)[key])]),
    )
  }
  return value
}

export function getSyncFingerprint(payload: SyncPayload) {
  return JSON.stringify(stableValue(payload))
}

export async function readServerSnapshot(settings: SyncSettings): Promise<SyncSnapshot> {
  if (settings.provider === 'local') {
    if (!settings.accessToken.trim()) throw new Error('Enter the sync access token in Settings.')
    return requestJson<SyncSnapshot>(getApiUrl(settings.serverUrl, '/sync'), settings.accessToken)
  }

  const { client } = await requireSupabaseSession(settings)
  const { data, error } = await client
    .from('restaurant_snapshots')
    .select('id, revision, payload, updated_at')
    .eq('id', 1)
    .maybeSingle()
  if (error) throw error
  return toSyncSnapshot(data)
}

export async function writeServerSnapshot(
  settings: SyncSettings,
  expectedRevision: number,
  payload: SyncPayload,
): Promise<SyncSnapshot> {
  if (settings.provider === 'local') {
    if (!settings.accessToken.trim()) throw new Error('Enter the sync access token in Settings.')
    return requestJson<SyncSnapshot>(getApiUrl(settings.serverUrl, '/sync'), settings.accessToken, {
      method: 'PUT',
      body: JSON.stringify({ expectedRevision, payload }),
    })
  }

  const { client } = await requireSupabaseSession(settings)
  const updatedAt = new Date().toISOString()
  const result = expectedRevision === 0
    ? await client
        .from('restaurant_snapshots')
        .insert({ id: 1, revision: 1, payload, updated_at: updatedAt })
        .select('id, revision, payload, updated_at')
        .maybeSingle()
    : await client
        .from('restaurant_snapshots')
        .update({ revision: expectedRevision + 1, payload, updated_at: updatedAt })
        .eq('id', 1)
        .eq('revision', expectedRevision)
        .select('id, revision, payload, updated_at')
        .maybeSingle()

  if (result.error) {
    if (expectedRevision === 0 && result.error.code === '23505') {
      throw new SyncConflictError(await readServerSnapshot(settings))
    }
    throw result.error
  }
  if (result.data) return toSyncSnapshot(result.data)

  const latest = await readServerSnapshot(settings)
  if (latest.revision !== expectedRevision) throw new SyncConflictError(latest)
  throw new Error('Supabase did not save the snapshot. Check the table permissions and membership policy.')
}
