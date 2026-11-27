import { app, BrowserWindow, dialog, Menu } from 'electron'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const appDirectory = app.getAppPath()
const serverPath = join(appDirectory, 'server', 'index.mjs')
const serverPort = Number(process.env.MEHFIL_PORT || 47821)

let server
let mainWindow
let startingServer

async function ensureServer() {
  if (server?.listening) return server
  if (startingServer) return startingServer

  startingServer = (async () => {
    const dataDirectory = join(app.getPath('userData'), 'data')
    process.env.MEHFIL_DATA_DIR = dataDirectory
    const { startServer } = await import(pathToFileURL(serverPath).href)
    const instance = startServer({
      host: '0.0.0.0',
      port: serverPort,
      dataDirectory,
      staticDirectory: resolve(appDirectory, 'dist'),
    })
    await new Promise((resolveListen, rejectListen) => {
      instance.once('listening', resolveListen)
      instance.once('error', rejectListen)
    })
    server = instance
    return instance
  })()

  try {
    return await startingServer
  } finally {
    startingServer = undefined
  }
}

async function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus()
    return
  }

  await ensureServer()

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#f7f8f6',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => { mainWindow = null })
  await mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`)
}

app.whenReady().then(async () => {
  // The app does not need the default File/Edit/View menu.
  Menu.setApplicationMenu(null)
  await createWindow()
}).catch((error) => {
  console.error('Could not start Mehfil Restaurant OS.', error)
  dialog.showErrorBox('Mehfil could not start', error instanceof Error ? error.message : String(error))
  app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow()
})

app.on('before-quit', () => {
  if (server?.listening) server.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
