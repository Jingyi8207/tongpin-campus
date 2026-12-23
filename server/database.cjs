const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')

const databasePath = process.env.DATABASE_PATH || path.join(__dirname, 'data', 'tongpin-campus.sqlite')
fs.mkdirSync(path.dirname(databasePath), { recursive: true })
const db = new DatabaseSync(databasePath)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL,
    major TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT '',
    ai_profile TEXT,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    verified_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS buddy_interests (
    sender_id TEXT NOT NULL,
    recipient_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (sender_id, recipient_id)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id TEXT NOT NULL,
    recipient_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    created_at INTEGER NOT NULL,
    read_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS messages_pair_idx ON messages (sender_id, recipient_id, created_at);
  CREATE TABLE IF NOT EXISTS buddy_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL,
    activity TEXT NOT NULL,
    details TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS buddy_requests_owner_idx ON buddy_requests (student_id, status, updated_at);
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    creator_id TEXT NOT NULL,
    recipient_id INTEGER NOT NULL,
    activity TEXT NOT NULL,
    time TEXT NOT NULL,
    place TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    responded_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS plans_creator_status_idx ON plans (creator_id, recipient_id, status);
`)
if (!db.prepare('PRAGMA table_info(profiles)').all().some(column => column.name === 'gender')) db.exec("ALTER TABLE profiles ADD COLUMN gender TEXT NOT NULL DEFAULT ''")
if (!db.prepare('PRAGMA table_info(buddy_requests)').all().some(column => column.name === 'source')) db.exec("ALTER TABLE buddy_requests ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'")
if (!db.prepare('PRAGMA table_info(buddy_interests)').all().some(column => column.name === 'request_id')) db.exec('ALTER TABLE buddy_interests ADD COLUMN request_id INTEGER')
if (!db.prepare('PRAGMA table_info(profiles)').all().some(column => column.name === 'avatar_url')) db.exec('ALTER TABLE profiles ADD COLUMN avatar_url TEXT')

// 数据库结构升级记录；公开源码不包含本机测试账号或一次性清数据操作。
db.exec('CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)')

// 为内置示例账号提供默认头像，不覆盖用户自行上传的头像。
const avatarMigrationName = 'default-demo-campus-avatars'
if (!db.prepare('SELECT 1 FROM app_migrations WHERE name = ?').get(avatarMigrationName)) {
  const defaultAvatars = {
    '900001000001': 'lin-xiao.webp',
    '900001000002': 'chen-yu.webp',
    '900001000003': 'su-qing.webp',
    '900001000004': 'zhou-ning.webp',
    '900001000005': 'xu-zhou.webp',
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const [studentId, filename] of Object.entries(defaultAvatars)) {
      const avatarUrl = `data:image/webp;base64,${fs.readFileSync(path.join(__dirname, 'avatars', filename)).toString('base64')}`
      db.prepare("UPDATE profiles SET avatar_url = ? WHERE student_id = ? AND (avatar_url IS NULL OR avatar_url = '')").run(avatarUrl, studentId)
    }
    db.prepare('INSERT INTO app_migrations (name, applied_at) VALUES (?, ?)').run(avatarMigrationName, Date.now())
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function mapProfile(row) {
  if (!row) return null
  return {
    id: row.id,
    nickname: row.nickname,
    major: row.major,
    grade: row.grade,
    gender: row.gender,
    avatarUrl: row.avatar_url || null,
    aiProfile: row.ai_profile ? JSON.parse(row.ai_profile) : null,
    updatedAt: row.updated_at,
  }
}
function hasProfile(studentId) {
  return Boolean(db.prepare('SELECT 1 FROM profiles WHERE student_id = ?').get(studentId))
}
function getProfile(studentId) {
  return mapProfile(db.prepare('SELECT * FROM profiles WHERE student_id = ?').get(studentId))
}
function saveProfile(studentId, profile) {
  db.prepare(`INSERT INTO profiles (student_id, nickname, major, grade, gender, avatar_url, ai_profile, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id) DO UPDATE SET nickname=excluded.nickname, major=excluded.major,
      grade=excluded.grade, gender=excluded.gender, avatar_url=excluded.avatar_url, ai_profile=excluded.ai_profile, updated_at=excluded.updated_at`)
    .run(studentId, profile.nickname, profile.major, profile.grade, profile.gender, profile.avatarUrl || null, profile.aiProfile ? JSON.stringify(profile.aiProfile) : null, profile.updatedAt)
  return getProfile(studentId)
}
function createSession(tokenHash, studentId, verifiedAt, expiresAt) {
  db.prepare('INSERT INTO sessions (token_hash, student_id, verified_at, expires_at) VALUES (?, ?, ?, ?)').run(tokenHash, studentId, verifiedAt, expiresAt)
}
function getSession(tokenHash) {
  return db.prepare('SELECT student_id AS studentId, verified_at AS verifiedAt, expires_at AS expiresAt FROM sessions WHERE token_hash = ?').get(tokenHash) || null
}
function deleteSession(tokenHash) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash) }
function cleanupSessions(now) { db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now) }

function classifyRequest(activity, details = '') {
  const text = `${activity} ${details}`.toLowerCase()
  const categories = [
    ['饭搭子', ['饭', '吃', '餐', '美食', '火锅', '烧烤', '咖啡', '奶茶', '食堂', '餐厅', '早餐', '午饭', '晚饭', 'brunch', 'restaurant']],
    ['学习', ['学习', '自习', '图书馆', '阅读', '看书', '考试', '复习', '考研', '课程', '作业', '论文', '英语', '单词', '编程', 'study']],
    ['拍照', ['拍照', '摄影', '写真', '出片', '相机', '约拍', 'photo']],
    ['运动', ['运动', '羽毛球', '篮球', '足球', '乒乓', '网球', '排球', '跑步', '健身', '游泳', '骑行', '瑜伽', '爬山', '徒步', '飞盘', '滑板', 'sport', 'fitness']],
  ]
  const matched = categories.filter(([, words]) => words.some(word => text.includes(word))).map(([category]) => category)
  return matched.length === 1 ? matched[0] : matched.includes('运动') && matched.length > 1 && /(?:羽毛|篮球|足球|乒乓|网球|跑步|健身)/.test(text) ? '运动' : matched[0] || '其他'
}
function listBuddies(studentId) {
  const current = getProfile(studentId)
  const rows = db.prepare('SELECT * FROM profiles WHERE student_id != ?').all(studentId)
  return rows.map(row => {
    const profile = mapProfile(row)
    const status = getInterestStatus(studentId, current?.id, row.id, row.student_id)
    const relationRequestId = status === 'new' ? null : getRelationRequestId(studentId, current?.id, row.id, row.student_id, status)
    const requestRows = relationRequestId
      ? db.prepare("SELECT id, activity, details FROM buddy_requests WHERE id = ? AND status = 'active'").all(relationRequestId)
      : db.prepare("SELECT id, activity, details FROM buddy_requests WHERE student_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 2").all(row.student_id)
    const requests = requestRows.map(request => ({ ...request, category: classifyRequest(request.activity, request.details) }))
      .filter((request, index) => relationRequestId !== null || status === 'new' || index === 0)
    return {
      id: row.id,
      name: profile.nickname,
      gender: profile.gender,
      avatarUrl: profile.avatarUrl,
      major: profile.major,
      year: profile.grade,
      match: 0,
      tags: [...new Set(requests.map(request => request.category))],
      bio: profile.aiProfile?.summary || '这位同学还没有填写画像总结。',
      requests,
      matchReasons: [],
      status,
      unreadCount: db.prepare('SELECT COUNT(*) AS count FROM messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').get(row.student_id, current?.id).count,
      lastMessage: (() => {
        const message = db.prepare(`SELECT body, kind, created_at AS createdAt, sender_id AS senderId FROM messages
          WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
          ORDER BY created_at DESC, id DESC LIMIT 1`).get(studentId, row.id, row.student_id, current?.id)
        return message ? { content: message.body, kind: message.kind, createdAt: message.createdAt, own: message.senderId === studentId } : null
      })(),
      updatedAt: profile.updatedAt,
    }
  }).sort((a, b) => b.match - a.match || b.updatedAt - a.updatedAt)
}
function getInterestStatus(studentId, currentId, recipientId, recipientStudentId) {
  const outgoing = db.prepare('SELECT 1 FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').get(studentId, recipientId)
  const incoming = db.prepare('SELECT 1 FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').get(recipientStudentId, currentId)
  if (outgoing && incoming) return 'matched'
  if (outgoing) return 'pending'
  if (incoming) return 'incoming'
  return 'new'
}
function getRelationRequestId(studentId, currentId, recipientId, recipientStudentId, status) {
  if (!currentId) return null
  if (status === 'matched') {
    return db.prepare(`SELECT request_id AS requestId FROM buddy_interests
      WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
      ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(studentId, recipientId, recipientStudentId, currentId)?.requestId ?? null
  }
  if (status === 'incoming') return db.prepare('SELECT request_id AS requestId FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').get(recipientStudentId, currentId)?.requestId ?? null
  if (status === 'pending') return db.prepare('SELECT request_id AS requestId FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').get(studentId, recipientId)?.requestId ?? null
  return null
}
function sendInterest(studentId, recipientId, requestId) {
  const current = db.prepare('SELECT id FROM profiles WHERE student_id = ?').get(studentId)
  const recipient = db.prepare('SELECT id, student_id FROM profiles WHERE id = ? AND student_id != ?').get(recipientId, studentId)
  if (!current || !recipient) return null
  const incoming = db.prepare('SELECT request_id AS requestId FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').get(recipient.student_id, current.id)
  const request = incoming?.requestId
    ? db.prepare("SELECT id FROM buddy_requests WHERE id = ? AND status = 'active'").get(incoming.requestId)
    : requestId === undefined
      ? db.prepare("SELECT id FROM buddy_requests WHERE student_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1").get(recipient.student_id)
      : db.prepare("SELECT id FROM buddy_requests WHERE id = ? AND student_id = ? AND status = 'active'").get(requestId, recipient.student_id)
  if (!request) return null
  db.prepare(`INSERT INTO buddy_interests (sender_id, recipient_id, request_id, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(sender_id, recipient_id) DO UPDATE SET request_id=excluded.request_id, created_at=excluded.created_at`)
    .run(studentId, recipientId, request.id, Date.now())
  return getInterestStatus(studentId, current.id, recipient.id, recipient.student_id)
}

function cancelInterest(studentId, recipientId) {
  const current = db.prepare('SELECT id FROM profiles WHERE student_id = ?').get(studentId)
  const recipient = db.prepare('SELECT id, student_id FROM profiles WHERE id = ? AND student_id != ?').get(recipientId, studentId)
  if (!current || !recipient || getInterestStatus(studentId, current.id, recipient.id, recipient.student_id) !== 'pending') return false
  return db.prepare('DELETE FROM buddy_interests WHERE sender_id = ? AND recipient_id = ?').run(studentId, recipientId).changes > 0
}

function dissolveMatch(studentId, recipientId) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return false
  db.prepare('DELETE FROM buddy_interests WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)')
    .run(studentId, recipientId, pair.recipient.student_id, pair.current.id)
  return true
}

function getMatchedPair(studentId, recipientId) {
  const current = db.prepare('SELECT * FROM profiles WHERE student_id = ?').get(studentId)
  const recipient = db.prepare('SELECT * FROM profiles WHERE id = ? AND student_id != ?').get(recipientId, studentId)
  if (!current || !recipient || getInterestStatus(studentId, current.id, recipient.id, recipient.student_id) !== 'matched') return null
  return { current, recipient, requestId: getRelationRequestId(studentId, current.id, recipient.id, recipient.student_id, 'matched') }
}
function mapMessage(row, studentId) {
  return { id: row.id, buddyId: row.sender_id === studentId ? row.recipient_id : row.sender_id === row.recipient_id ? row.recipient_id : undefined, content: row.body, kind: row.kind, createdAt: row.created_at, readAt: row.read_at, own: row.sender_id === studentId }
}
function listMessages(studentId, recipientId) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return null
  const rows = db.prepare(`SELECT * FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?) ORDER BY created_at ASC, id ASC LIMIT 300`)
    .all(studentId, recipientId, pair.recipient.student_id, pair.current.id)
  return rows.map(row => ({ ...mapMessage(row, studentId), buddyId: recipientId }))
}
function addMessage(studentId, recipientId, content, kind = 'text') {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return null
  const createdAt = Date.now()
  const result = db.prepare('INSERT INTO messages (sender_id, recipient_id, body, kind, created_at) VALUES (?, ?, ?, ?, ?)').run(studentId, recipientId, content, kind, createdAt)
  return { id: Number(result.lastInsertRowid), buddyId: recipientId, content, kind, createdAt, readAt: null, own: true }
}
function markMessagesRead(studentId, recipientId) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return false
  db.prepare('UPDATE messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL').run(Date.now(), pair.recipient.student_id, pair.current.id)
  return true
}
function partnerActivities(studentId, recipientId) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return null
  const request = pair.requestId
    ? db.prepare("SELECT activity, details FROM buddy_requests WHERE id = ? AND status = 'active'").get(pair.requestId)
    : db.prepare("SELECT activity, details FROM buddy_requests WHERE student_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1").get(pair.recipient.student_id)
  return request ? [`${request.activity}：${request.details}`] : []
}

function mapPlan(row, studentId) {
  const own = row.creator_id === studentId
  const buddyId = own ? row.recipient_id : db.prepare('SELECT id FROM profiles WHERE student_id = ?').get(row.creator_id)?.id
  return {
    id: row.id,
    creatorId: row.creator_id,
    buddyId,
    activity: row.activity,
    time: row.time,
    place: row.place,
    note: row.note,
    status: row.status,
    own,
    createdAt: row.created_at,
    respondedAt: row.responded_at,
  }
}
function createPlan(studentId, recipientId, plan) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return { error: '只有匹配成功的双方可以发起约定', code: 'forbidden' }
  const pendingCount = db.prepare("SELECT COUNT(*) AS count FROM plans WHERE creator_id = ? AND recipient_id = ? AND status = 'pending'").get(studentId, recipientId).count
  if (pendingCount >= 2) return { error: '最多同时发起两个待确认约定，请等待对方回应', code: 'limit' }
  const createdAt = Date.now()
  const result = db.prepare('INSERT INTO plans (creator_id, recipient_id, activity, time, place, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(studentId, recipientId, plan.activity, plan.time, plan.place, plan.note, createdAt)
  const row = db.prepare('SELECT * FROM plans WHERE id = ?').get(result.lastInsertRowid)
  return { plan: mapPlan(row, studentId, pair.current.id) }
}
function listPlans(studentId, recipientId) {
  const pair = getMatchedPair(studentId, recipientId)
  if (!pair) return null
  return db.prepare('SELECT * FROM plans WHERE (creator_id = ? AND recipient_id = ?) OR (creator_id = ? AND recipient_id = ?) ORDER BY created_at DESC, id DESC')
    .all(studentId, recipientId, pair.recipient.student_id, pair.current.id)
    .map(row => mapPlan(row, studentId, pair.current.id))
}
function respondPlan(studentId, planId, status) {
  if (!Number.isInteger(planId) || !['accepted', 'declined'].includes(status)) return { error: '约定回应无效', code: 'invalid' }
  const row = db.prepare('SELECT * FROM plans WHERE id = ?').get(planId)
  if (!row) return { error: '约定不存在', code: 'not_found' }
  const creator = db.prepare('SELECT id FROM profiles WHERE student_id = ?').get(row.creator_id)
  const pair = creator ? getMatchedPair(studentId, creator.id) : null
  if (!pair || row.recipient_id !== pair.current.id) return { error: '只能回应对方发给你的约定', code: 'forbidden' }
  if (row.status !== 'pending') return { error: '这条约定已经处理过了', code: 'conflict' }
  const respondedAt = Date.now()
  db.prepare('UPDATE plans SET status = ?, responded_at = ? WHERE id = ? AND status = \'pending\'').run(status, respondedAt, planId)
  return { plan: mapPlan(db.prepare('SELECT * FROM plans WHERE id = ?').get(planId), studentId, pair.current.id) }
}

function listBuddyRequests(studentId) {
  return db.prepare(`SELECT r.id, r.student_id AS studentId, r.activity, r.details, r.source, r.status,
    r.created_at AS createdAt, r.updated_at AS updatedAt, p.nickname
    FROM buddy_requests r JOIN profiles p ON p.student_id = r.student_id
    WHERE r.status = 'active' ORDER BY r.created_at ASC`).all()
    .map(request => ({ ...request, own: request.studentId === studentId }))
}
function createBuddyRequest(studentId, activity, details, source = 'manual') {
  const activeCount = db.prepare("SELECT COUNT(*) AS count FROM buddy_requests WHERE student_id = ? AND status = 'active'").get(studentId).count
  if (activeCount >= 2) return { error: '两个需求位都已使用，请先删除一个需求' }
  const now = Date.now()
  const result = db.prepare("INSERT INTO buddy_requests (student_id, activity, details, source, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)").run(studentId, activity, details, source === 'ai' ? 'ai' : 'manual', now, now)
  return { id: Number(result.lastInsertRowid) }
}
function requestFromAi(aiProfile) {
  if (!aiProfile) return { error: '没有可发布的需求内容' }
  const activity = String(aiProfile.displayTitle || aiProfile.explicitNeeds?.[0] || aiProfile.interests?.[0] || '').trim().slice(0, 30)
  if (!activity) return { error: '本次对话还没有明确的活动需求，请继续补充' }
  const details = [...new Set([
    String(aiProfile.displaySummary || '').trim(),
    aiProfile.keywords?.length ? `关键词：${aiProfile.keywords.slice(0, 6).join(' · ')}` : '',
    aiProfile.selfTraits?.length ? `本人特质：${aiProfile.selfTraits.join('、')}` : '',
    aiProfile.partnerPreferences?.length ? `搭子期待：${aiProfile.partnerPreferences.join('、')}` : '',
    ...(aiProfile.boundaries || []).filter(item => !(aiProfile.partnerPreferences || []).includes(item)).map(item => `边界：${item}`),
  ].filter(Boolean))].join('；').slice(0, 300) || activity
  return { activity, details }
}
function syncAiBuddyRequest(studentId, aiProfile) {
  const request = requestFromAi(aiProfile)
  if (request.error) return { skipped: true }
  return createBuddyRequest(studentId, request.activity, request.details, 'ai')
}
function deleteBuddyRequest(studentId, requestId) {
  const result = db.prepare('DELETE FROM buddy_requests WHERE id = ? AND student_id = ?').run(requestId, studentId)
  return result.changes > 0
}

// 旧版本的“下架”记录不进入新双需求位，也不再保留。
db.exec("DELETE FROM buddy_requests WHERE status = 'offline'")

module.exports = { databasePath, hasProfile, getProfile, saveProfile, createSession, getSession, deleteSession, cleanupSessions, listBuddies, sendInterest, cancelInterest, dissolveMatch, getMatchedPair, listMessages, addMessage, markMessagesRead, partnerActivities, createPlan, listPlans, respondPlan, listBuddyRequests, createBuddyRequest, requestFromAi, syncAiBuddyRequest, deleteBuddyRequest }
