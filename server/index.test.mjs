import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { startServer } from './index.mjs'

const dataDirectory = mkdtempSync(join(tmpdir(), 'mehfil-test-'))
const server = startServer({ host: '127.0.0.1', port: 0, dataDirectory })
await new Promise((resolve) => server.once('listening', resolve))

const address = server.address()
const port = typeof address === 'object' && address ? address.port : 0
const base = `http://127.0.0.1:${port}`
const token = readFileSync(join(dataDirectory, 'sync-token.txt'), 'utf8').trim()
const authHeaders = { Authorization: `Bearer ${token}` }

after(() => new Promise((resolve) => {
  server.closeAllConnections?.()
  server.close(resolve)
}))

function rawRequest(raw) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(raw))
    let data = ''
    socket.on('data', (chunk) => { data += chunk.toString() })
    socket.on('error', reject)
    socket.setTimeout(2000, () => {
      socket.destroy()
      reject(new Error('Request timed out'))
    })
    socket.on('close', () => resolve(data))
  })
}

test('malformed URL returns 400 instead of hanging', async () => {
  const response = await rawRequest('GET /%ZZ HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n')
  assert.match(response, /400 Bad Request/)
})

test('health endpoint is public', async () => {
  const response = await fetch(`${base}/api/health`).then((value) => value.json())
  assert.equal(response.ok, true)
})

test('sync is token protected and uses revision checks', async () => {
  const unauthorized = await fetch(`${base}/api/sync`)
  assert.equal(unauthorized.status, 401)

  const initial = await fetch(`${base}/api/sync`, { headers: authHeaders }).then((value) => value.json())
  assert.equal(initial.revision, 0)

  const payload = {
    restaurantData: { menu: [], orders: [], expenses: [], settings: {} },
    inventory: [],
  }
  const written = await fetch(`${base}/api/sync`, {
    method: 'PUT',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, payload }),
  })
  assert.equal(written.status, 200)

  const conflict = await fetch(`${base}/api/sync`, {
    method: 'PUT',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, payload }),
  })
  assert.equal(conflict.status, 409)
})
