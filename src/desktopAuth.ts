export type AiProfile = {
  summary: string
  displayTitle: string
  displaySummary: string
  keywords: string[]
  selfTraits: string[]
  partnerPreferences: string[]
  explicitNeeds: string[]
  implicitPreferences: string[]
  interests: string[]
  boundaries: string[]
  categories: string[]
}

export type UserProfile = {
  id?: number
  nickname: string
  major: string
  grade: string
  gender: '男' | '女' | ''
  avatarUrl?: string | null
  aiProfile: AiProfile | null
  updatedAt?: number
}

export type ConversationMessage = { role: 'user' | 'assistant'; content: string }
export type AiConfig = { configured: boolean; baseUrl: string; model: string; systemPrompt: string; profilePrompt: string }
export type BuddyProfile = {
  id: number
  name: string
  gender: '男' | '女' | ''
  avatarUrl: string | null
  major: string
  year: string
  match: number
  tags: string[]
  bio: string
  requests: { id: number; activity: string; details: string; category: '饭搭子' | '学习' | '拍照' | '运动' | '其他'; match: number | null; matchReasons: string[] }[]
  matchReasons: string[]
  status: 'new' | 'pending' | 'incoming' | 'matched'
  unreadCount: number
  lastMessage: { content: string; kind: 'text' | 'recommendation' | 'icebreaker' | 'plan'; createdAt: number; own: boolean } | null
  updatedAt: number
}
export type ChatMessage = {
  id: number
  buddyId: number
  content: string
  kind: 'text' | 'recommendation' | 'icebreaker' | 'plan'
  createdAt: number
  readAt: number | null
  own: boolean
}

export type BuddyPlan = {
  id: number
  creatorId: string
  buddyId: number
  activity: string
  time: string
  place: string
  note: string
  status: 'pending' | 'accepted' | 'declined'
  own: boolean
  createdAt: number
  respondedAt: number | null
}

export type BuddyRequest = {
  id: number
  studentId: string
  nickname: string
  activity: string
  details: string
  source: 'ai' | 'manual'
  status: 'active' | 'offline'
  createdAt: number
  updatedAt: number
  own: boolean
}

export type AuthResult = {
  ok: boolean
  message?: string
  token?: string
  studentId?: string
  verifiedAt?: number
  resendAfter?: number
  maskedEmail?: string
  isNewUser?: boolean
  profile?: UserProfile | null
  aiProfile?: AiProfile
  model?: string
  config?: AiConfig
  buddies?: BuddyProfile[]
  status?: BuddyProfile['status']
  messages?: ChatMessage[]
  chatMessage?: ChatMessage
  plans?: BuddyPlan[]
  plan?: BuddyPlan
  requests?: BuddyRequest[]
  updatedAt?: number
}

export type DesktopAuth = {
  sendCode: (studentId: string) => Promise<AuthResult>
  verifyCode: (studentId: string, code: string) => Promise<AuthResult>
  restoreSession: (token: string) => Promise<AuthResult>
  logout: (token: string) => Promise<AuthResult>
  getProfile: (token: string) => Promise<AuthResult>
  saveProfile: (token: string, profile: UserProfile) => Promise<AuthResult>
  getAiConfig: (token: string) => Promise<AuthResult>
  aiChat: (token: string, messages: ConversationMessage[]) => Promise<AuthResult>
  generateAiProfile: (token: string, messages: ConversationMessage[]) => Promise<AuthResult>
  getBuddies: (token: string) => Promise<AuthResult>
  sendBuddyInterest: (token: string, id: number, requestId: number) => Promise<AuthResult>
  cancelBuddyInterest: (token: string, id: number) => Promise<AuthResult>
  dissolveMatch: (token: string, id: number) => Promise<AuthResult>
  getBuddyRequests: (token: string) => Promise<AuthResult>
  createBuddyRequest: (token: string, request: { activity: string; details: string }) => Promise<AuthResult>
  createAiBuddyRequest: (token: string, aiProfile: AiProfile) => Promise<AuthResult>
  deleteBuddyRequest: (token: string, id: number) => Promise<AuthResult>
  getChatMessages: (token: string, buddyId: number) => Promise<AuthResult>
  sendChatMessage: (token: string, buddyId: number, content: string, kind?: 'text' | 'plan') => Promise<AuthResult>
  getChatIcebreakers: (token: string, buddyId: number) => Promise<AuthResult>
  markChatRead: (token: string, buddyId: number) => Promise<AuthResult>
  getChatRecommendations: (token: string, buddyId: number) => Promise<AuthResult>
  respondChatPlan: (token: string, planId: number, action: 'accept' | 'decline') => Promise<AuthResult>
  openDemoWindow: () => Promise<AuthResult>
}

declare global { interface Window { desktopAuth?: DesktopAuth } }

const apiBase = 'http://127.0.0.1:3100/api'
async function browserRequest(pathname: string, options: { token?: string; method?: string; body?: unknown } = {}) {
  try {
    const response = await fetch(`${apiBase}${pathname}`, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    return await response.json()
  } catch { return { ok: false, message: '无法连接本地服务，请先运行 npm run server' } }
}

const browserAuth: DesktopAuth = {
  sendCode: studentId => browserRequest('/auth/send-code', { body: { studentId } }),
  verifyCode: (studentId, code) => browserRequest('/auth/verify-code', { body: { studentId, code } }),
  restoreSession: token => browserRequest('/auth/session', { token }),
  logout: token => browserRequest('/auth/logout', { token, body: {} }),
  getProfile: token => browserRequest('/profile', { token }),
  saveProfile: (token, profile) => browserRequest('/profile', { token, body: profile }),
  getAiConfig: async token => {
    const result = await browserRequest('/ai/config', { token })
    return result.ok ? { ...result, config: { configured: result.configured, baseUrl: result.baseUrl, model: result.model, systemPrompt: result.systemPrompt, profilePrompt: result.profilePrompt } } : result
  },
  aiChat: (token, messages) => browserRequest('/ai/chat', { token, body: { messages } }),
  generateAiProfile: (token, messages) => browserRequest('/ai/profile', { token, body: { messages } }),
  getBuddies: token => browserRequest('/buddies', { token }),
  sendBuddyInterest: (token, id, requestId) => browserRequest(`/buddies/${id}/interest`, { token, body: { requestId } }),
  cancelBuddyInterest: (token, id) => browserRequest(`/buddies/${id}/interest`, { token, method: 'DELETE', body: {} }),
  dissolveMatch: (token, id) => browserRequest(`/buddies/${id}/match`, { token, method: 'DELETE', body: {} }),
  getBuddyRequests: token => browserRequest('/requests', { token }),
  createBuddyRequest: (token, request) => browserRequest('/requests', { token, body: request }),
  createAiBuddyRequest: (token, aiProfile) => browserRequest('/requests/from-ai', { token, body: { aiProfile } }),
  deleteBuddyRequest: (token, id) => browserRequest(`/requests/${id}`, { token, method: 'DELETE', body: {} }),
  getChatMessages: (token, buddyId) => browserRequest(`/chats/${buddyId}/messages`, { token }),
  sendChatMessage: (token, buddyId, content, kind = 'text') => browserRequest(`/chats/${buddyId}/messages`, { token, body: { content, kind } }),
  getChatIcebreakers: (token, buddyId) => browserRequest(`/chats/${buddyId}/icebreakers`, { token, body: {} }),
  markChatRead: (token, buddyId) => browserRequest(`/chats/${buddyId}/read`, { token, body: {} }),
  getChatRecommendations: (token, buddyId) => browserRequest(`/chats/${buddyId}/recommendations`, { token, body: {} }),
  respondChatPlan: (token, planId, action) => browserRequest(`/plans/${planId}/response`, { token, body: { action } }),
  openDemoWindow: async () => ({ ok: false, message: '请在安装后的桌面程序中使用双开演示' }),
}

export function getDesktopAuth() { return typeof window !== 'undefined' ? (window.desktopAuth ?? browserAuth) : browserAuth }
