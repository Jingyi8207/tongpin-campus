const { app, BrowserWindow, ipcMain, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const publicConfig = require('./auth-api.json')

if (app.isPackaged) {
  require('dotenv').config({ path: path.join(process.resourcesPath, 'app-config.env'), quiet: true })
  process.env.DATABASE_PATH = path.join(app.getPath('userData'), 'tongpin-campus.sqlite')
}

const apiBase = (process.env.AUTH_API_URL || publicConfig.apiBase).replace(/\/$/, '')
let ownsBackend = false
let backendLockPath = ''

async function backendHealthy() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 1000)
  try { return (await fetch(`${apiBase}/health`, { signal: controller.signal })).ok }
  catch { return false }
  finally { clearTimeout(timeout) }
}
async function ensureBackend() {
  if (!app.isPackaged || ownsBackend || await backendHealthy()) return
  try {
    fs.writeFileSync(backendLockPath, String(process.pid), { flag: 'wx' })
    ownsBackend = true
    require('../server/index.cjs')
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    try {
      const pid = Number(fs.readFileSync(backendLockPath, 'utf8'))
      process.kill(pid, 0)
    } catch {
      try { fs.unlinkSync(backendLockPath) } catch { /* 另一个实例已接管 */ }
    }
  }
}
function releaseBackendLock() {
  if (!ownsBackend || !backendLockPath) return
  try { fs.unlinkSync(backendLockPath) } catch { /* 锁可能已由接管实例清理 */ }
}

async function apiRequest(pathname, options = {}) {
  const controller = new AbortController()
  const isRecommendationRequest = /^\/chats\/\d+\/recommendations$/.test(pathname)
  const isIcebreakerRequest = /^\/chats\/\d+\/icebreakers$/.test(pathname)
  const isAiRequest = pathname === '/ai/chat' || pathname === '/ai/profile' || isRecommendationRequest || isIcebreakerRequest
  const timeoutMs = pathname === '/ai/profile' || isRecommendationRequest || isIcebreakerRequest ? 165000 : pathname === '/ai/chat' ? 105000 : 30000
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${apiBase}${pathname}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      signal: controller.signal,
    })
    const result = await response.json().catch(() => ({ ok: false, message: isAiRequest ? 'AI 服务返回了无法识别的响应' : '认证服务返回了无法识别的响应' }))
    return result
  } catch (error) {
    const message = isAiRequest
      ? error?.name === 'AbortError' ? 'AI 响应超时，请稍后重试' : '无法连接 AI 服务，请检查网络或稍后再试'
      : error?.name === 'AbortError' ? '认证服务响应超时，请稍后重试' : '无法连接认证服务，请检查网络或稍后再试'
    return { ok: false, message }
  } finally { clearTimeout(timeout) }
}

function registerIpc() {
  ipcMain.handle('auth:send-code', (_event, studentId) => apiRequest('/auth/send-code', {
    method: 'POST', body: JSON.stringify({ studentId: String(studentId ?? '') }),
  }))
  ipcMain.handle('auth:verify-code', (_event, studentId, code) => apiRequest('/auth/verify-code', {
    method: 'POST', body: JSON.stringify({ studentId: String(studentId ?? ''), code: String(code ?? '') }),
  }))
  ipcMain.handle('auth:restore', (_event, token) => apiRequest('/auth/session', {
    headers: { Authorization: `Bearer ${String(token ?? '')}` },
  }))
  ipcMain.handle('auth:logout', (_event, token) => apiRequest('/auth/logout', {
    method: 'POST', headers: { Authorization: `Bearer ${String(token ?? '')}` }, body: '{}',
  }))
  const authorized = (pathname, token, body) => apiRequest(pathname, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${String(token ?? '')}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  ipcMain.handle('profile:get', (_event, token) => authorized('/profile', token))
  ipcMain.handle('profile:save', (_event, token, profile) => authorized('/profile', token, profile))
  ipcMain.handle('ai:config', async (_event, token) => {
    const result = await authorized('/ai/config', token)
    return result.ok ? { ...result, config: { configured: result.configured, baseUrl: result.baseUrl, model: result.model, systemPrompt: result.systemPrompt, profilePrompt: result.profilePrompt } } : result
  })
  ipcMain.handle('ai:chat', (_event, token, messages) => authorized('/ai/chat', token, { messages }))
  ipcMain.handle('ai:profile', (_event, token, messages) => authorized('/ai/profile', token, { messages }))
  ipcMain.handle('buddies:get', (_event, token) => authorized('/buddies', token))
  ipcMain.handle('buddies:interest', (_event, token, id, requestId) => authorized(`/buddies/${Number(id)}/interest`, token, { requestId }))
  ipcMain.handle('buddies:cancel-interest', (_event, token, id) => apiRequest(`/buddies/${Number(id)}/interest`, { method: 'DELETE', headers: { Authorization: `Bearer ${String(token ?? '')}` }, body: '{}' }))
  ipcMain.handle('buddies:dissolve', (_event, token, id) => apiRequest(`/buddies/${Number(id)}/match`, { method: 'DELETE', headers: { Authorization: `Bearer ${String(token ?? '')}` }, body: '{}' }))
  ipcMain.handle('requests:get', (_event, token) => authorized('/requests', token))
  ipcMain.handle('requests:create', (_event, token, request) => authorized('/requests', token, request))
  ipcMain.handle('requests:create-ai', (_event, token, aiProfile) => authorized('/requests/from-ai', token, { aiProfile }))
  ipcMain.handle('requests:delete', (_event, token, id) => apiRequest(`/requests/${Number(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${String(token ?? '')}` }, body: '{}' }))
  ipcMain.handle('chat:get', (_event, token, buddyId) => authorized(`/chats/${Number(buddyId)}/messages`, token))
  ipcMain.handle('chat:send', (_event, token, buddyId, content, kind) => authorized(`/chats/${Number(buddyId)}/messages`, token, { content, kind }))
  ipcMain.handle('chat:icebreakers', (_event, token, buddyId) => authorized(`/chats/${Number(buddyId)}/icebreakers`, token, {}))
  ipcMain.handle('chat:read', (_event, token, buddyId) => authorized(`/chats/${Number(buddyId)}/read`, token, {}))
  ipcMain.handle('chat:recommend', (_event, token, buddyId) => authorized(`/chats/${Number(buddyId)}/recommendations`, token, {}))
  ipcMain.handle('chat:respond-plan', (_event, token, planId, action) => authorized(`/plans/${Number(planId)}/response`, token, { action }))
  ipcMain.handle('window:new-demo', () => { createWindow(); return { ok: true } })
}

function createWindow() {
  const windowNumber = BrowserWindow.getAllWindows().length
  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    x: 40 + windowNumber * 36,
    y: 30 + windowNumber * 30,
    title: `同频校园 · 演示窗口 ${windowNumber + 1}`,
    backgroundColor: '#f5f7f3',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })
  mainWindow.once('ready-to-show', () => mainWindow.show())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault()
  })
  if (process.env.VITE_DEV_SERVER_URL) mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

app.whenReady().then(async () => {
  backendLockPath = path.join(app.getPath('userData'), 'backend.lock')
  await ensureBackend()
  registerIpc()
  createWindow()
  const backendMonitor = setInterval(ensureBackend, 3000)
  backendMonitor.unref()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('will-quit', releaseBackendLock)
process.on('exit', releaseBackendLock)
