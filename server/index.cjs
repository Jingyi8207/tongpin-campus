require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const nodemailer = require('nodemailer')
const crypto = require('node:crypto')
const database = require('./database.cjs')
const { WebSocketServer, WebSocket } = require('ws')

const app = express()
const realtimeClients = new Map()
const port = Number(process.env.PORT || 3100)
const host = process.env.HOST || '127.0.0.1'
const pendingCodes = new Map()
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const clean = value => String(value ?? '').trim()
const validStudentId = value => /^\d{6,14}$/.test(value)

const AI_SYSTEM_PROMPT = `你是“同频校园”的 AI 搭子需求访谈助手。你的任务是通过自然对话了解用户真实表达的需求。
规则：
1. 只能使用用户在当前对话中明确说过的信息，不得套用性格标签、口味、专业、年级、社交偏好或生活习惯。
2. 必须区分“本人特质”和“对搭子的期待”。“我内向、我外向”才是本人特质；“找内向的人、希望对方外向”只是对对方的要求，绝不能反过来说成本人特质。
3. 保留整段对话中的所有不同需求，后出现的活动不得覆盖先出现的活动。
4. 每次最多追问一个最关键的问题，优先补齐活动、时间、地点、频率、本人特质、搭子期待或相处边界；不要一次审问多个问题。
5. 用户没有提供足够信息时，坦诚继续了解，不假装已经读懂。
6. 区分明确表达与谨慎推断。推断必须能从原话找到依据；没有依据就不推断。
7. 回复自然、简洁、尊重边界，不使用预设模板夸赞用户。`

const AI_PROFILE_PROMPT = `请根据用户与访谈助手的完整对话生成一张简短的需求摘要卡。只输出 JSON，不要输出 Markdown。
格式：{"summary":"不超过80字的客观摘要","displayTitle":"4至16字的短标题，例如周末吃饭搭子","displaySummary":"不超过45字的一句话，只保留活动、时间、地点或频率等关键安排","keywords":["3至6个短关键词，每个不超过10字"],"selfTraits":["用户明确描述的本人特质，没有则为空数组"],"partnerPreferences":["用户对搭子的明确期待，没有则为空数组"],"explicitNeeds":["用户明确说出的活动需求"],"implicitPreferences":["有对话依据的谨慎推断，没有则为空数组"],"interests":["用户明确提到的兴趣或活动"],"boundaries":["用户明确提出的其他边界，没有则为空数组"],"categories":["相关活动类别，只能来自：饭搭子、学习、拍照、运动、其他"]}
要求：
1. 综合全部对话，但不得直接复制或拼接聊天原句，不得重复表达；displayTitle 和 displaySummary 必须适合卡片展示。
2. 不得新增用户未提及的信息；没有证据的字段留空。禁止使用“用户想”“用户希望”“这位用户”等第三人称 AI 分析口吻。
3. selfTraits 只能来自“我/本人/自己是什么”的明确自述。partnerPreferences 只能来自“希望/寻找/要求对方怎样”的表达，二者严禁互换。
4. 例如“我性格内向，想找外向搭子”应写 selfTraits:["内向"]、partnerPreferences:["外向"]；“想找内向搭子”只能写 partnerPreferences:["内向"]，不能推断本人内向。
5. keywords 优先提取活动、时间、地点、频率和关键条件，不要把完整对话句子当关键词。`

app.disable('x-powered-by')
app.use(helmet({ crossOriginResourcePolicy: false }))
app.use(cors({ origin: true, maxAge: 600 }))
app.use(express.json({ limit: '2mb' }))
const sendLimiter = rateLimit({ windowMs: 900000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: '发送请求过多，请稍后再试' } })
const verifyLimiter = rateLimit({ windowMs: 900000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: '验证请求过多，请稍后再试' } })
const aiLimiter = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'AI 请求较频繁，请稍后再试' } })

function mailConfigured() { return process.env.EMAIL_MODE === 'json' || Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) }
function aiConfigured() { return Boolean(process.env.AI_API_KEY && process.env.AI_BASE_URL && process.env.AI_MODEL) }
function createTransport() {
  if (process.env.EMAIL_MODE === 'json') return nodemailer.createTransport({ jsonTransport: true })
  if (!mailConfigured()) throw new Error('邮件服务尚未配置')
  return nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: process.env.SMTP_SECURE !== 'false', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000 })
}
function mailError(error) {
  if (error?.code === 'EAUTH') return '发件账号认证失败，请联系管理员'
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET'].includes(error?.code)) return '邮件服务暂时不可用，请稍后重试'
  if (error?.code === 'EENVELOPE') return '校园邮箱地址未被接受，请确认学号是否正确'
  return error?.message === '邮件服务尚未配置' ? error.message : '验证码发送失败，请稍后重试'
}
function sessionFromRequest(req) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization') || '')
  if (!match) return null
  const session = database.getSession(hash(match[1]))
  if (!session || Date.now() > session.expiresAt) return null
  return { tokenHash: hash(match[1]), ...session }
}
function requireAuth(req, res, next) {
  const session = sessionFromRequest(req)
  if (!session) return res.status(401).json({ ok: false, message: '登录状态已失效，请重新验证' })
  req.campusSession = session
  next()
}
function sanitizeMessages(input) {
  if (!Array.isArray(input)) return []
  return input.slice(-30).filter(item => item && ['user', 'assistant'].includes(item.role)).map(item => ({ role: item.role, content: clean(item.content).slice(0, 4000) })).filter(item => item.content)
}
async function callAi(messages, json = false, search = false, temperature = 0.3) {
  if (!aiConfigured()) throw new Error('真实 AI API 尚未配置，请管理员在服务器设置 AI_API_KEY、AI_BASE_URL 和 AI_MODEL')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), json ? 150000 : 90000)
  try {
    const base = process.env.AI_BASE_URL.replace(/\/$/, '')
    const aiHostname = new URL(base).hostname
    const isQwen = /(^|\.)dashscope(-intl)?\.aliyuncs\.com$/.test(aiHostname) || /(^|\.)[^.]+\.cn-[a-z]+\.maas\.aliyuncs\.com$/.test(aiHostname) || aiHostname === 'maas.qianwenaiapi.com'
    if (search && !isQwen) throw new Error('当前模型尚未配置联网搜索，请使用支持联网搜索的阿里云千问')
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.AI_API_KEY}` },
      body: JSON.stringify({ model: process.env.AI_MODEL, messages, temperature, ...(isQwen ? { enable_thinking: false, ...(search ? { enable_search: true } : {}) } : {}), ...(json ? { response_format: { type: 'json_object' }, max_tokens: search ? 3500 : 1800 } : {}) }),
      signal: controller.signal,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) throw new Error(data?.error?.message || `AI 服务返回 ${response.status}`)
    const content = data?.choices?.[0]?.message?.content
    if (!content) throw new Error('AI 服务没有返回有效内容')
    return content
  } finally { clearTimeout(timeout) }
}
function parseProfile(content) {
  const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  const strings = (value, max = 12) => Array.isArray(value) ? value.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean).slice(0, max) : []
  return {
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 80) : '',
    displayTitle: typeof parsed.displayTitle === 'string' ? parsed.displayTitle.trim().slice(0, 30) : '',
    displaySummary: typeof parsed.displaySummary === 'string' ? parsed.displaySummary.trim().slice(0, 80) : '',
    keywords: strings(parsed.keywords, 6).map(item => item.slice(0, 10)),
    selfTraits: strings(parsed.selfTraits, 6),
    partnerPreferences: strings(parsed.partnerPreferences, 8),
    explicitNeeds: strings(parsed.explicitNeeds),
    implicitPreferences: strings(parsed.implicitPreferences),
    interests: strings(parsed.interests),
    boundaries: strings(parsed.boundaries),
    categories: strings(parsed.categories).filter(item => ['饭搭子', '学习', '拍照', '运动', '其他'].includes(item)),
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true, mailConfigured: mailConfigured(), aiConfigured: aiConfigured() }))
app.post('/api/auth/send-code', sendLimiter, async (req, res) => {
  const studentId = clean(req.body?.studentId)
  if (!validStudentId(studentId)) return res.status(400).json({ ok: false, message: '请输入 6–14 位贸大学号' })
  const previous = pendingCodes.get(studentId)
  if (previous && Date.now() - previous.lastSentAt < 60000) return res.status(429).json({ ok: false, message: '发送太频繁，请稍后再试' })
  try {
    const transporter = createTransport()
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    const recipient = `${studentId}@uibe.edu.cn`
    const info = await transporter.sendMail({
      from: { name: process.env.FROM_NAME || '同频校园', address: process.env.SMTP_USER || 'test@example.com' }, to: recipient,
      subject: '同频校园｜你的身份验证码',
      text: `你的同频校园验证码是 ${code}，10 分钟内有效。请勿将验证码告诉任何人。如果这不是你的操作，请忽略本邮件。`,
      html: `<div style="font-family:Arial,'Microsoft YaHei',sans-serif;max-width:520px;margin:auto;padding:32px;color:#17221b"><h2>同频校园 · 本校生认证</h2><p>你的验证码是：</p><div style="font-size:34px;font-weight:700;letter-spacing:8px;padding:20px 24px;background:#eff5e9;border-radius:12px;width:max-content">${code}</div><p>验证码 10 分钟内有效，请勿告诉任何人。</p></div>`,
    })
    if (process.env.EMAIL_MODE === 'json') console.log('TEST_EMAIL_JSON:', info.message.toString())
    pendingCodes.set(studentId, { codeHash: hash(`${studentId}:${code}`), expiresAt: Date.now() + 600000, lastSentAt: Date.now(), attempts: 0 })
    return res.json({ ok: true, resendAfter: 60, maskedEmail: `${studentId.slice(0, 2)}${'*'.repeat(Math.max(2, studentId.length - 4))}${studentId.slice(-2)}@uibe.edu.cn` })
  } catch (error) { console.error('Mail delivery failed:', error?.code || error?.message); return res.status(503).json({ ok: false, message: mailError(error) }) }
})
app.post('/api/auth/verify-code', verifyLimiter, (req, res) => {
  const studentId = clean(req.body?.studentId)
  const code = clean(req.body?.code)
  const pending = pendingCodes.get(studentId)
  if (!pending || Date.now() > pending.expiresAt) return res.status(400).json({ ok: false, message: '验证码已过期，请重新获取' })
  if (pending.attempts >= 5) { pendingCodes.delete(studentId); return res.status(429).json({ ok: false, message: '错误次数过多，请重新获取验证码' }) }
  pending.attempts += 1
  const actual = Buffer.from(hash(`${studentId}:${code}`))
  const expected = Buffer.from(pending.codeHash)
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.status(400).json({ ok: false, message: `验证码不正确，还可尝试 ${Math.max(0, 5 - pending.attempts)} 次` })
  pendingCodes.delete(studentId)
  const token = crypto.randomBytes(32).toString('hex')
  const verifiedAt = Date.now()
  database.createSession(hash(token), studentId, verifiedAt, verifiedAt + 30 * 24 * 60 * 60 * 1000)
  return res.json({ ok: true, token, studentId, isNewUser: !database.hasProfile(studentId) })
})
app.get('/api/auth/session', requireAuth, (req, res) => res.json({ ok: true, studentId: req.campusSession.studentId, verifiedAt: req.campusSession.verifiedAt, isNewUser: !database.hasProfile(req.campusSession.studentId) }))
app.post('/api/auth/logout', requireAuth, (req, res) => { database.deleteSession(req.campusSession.tokenHash); res.json({ ok: true }) })

app.get('/api/profile', requireAuth, (req, res) => res.json({ ok: true, profile: database.getProfile(req.campusSession.studentId) }))
app.post('/api/profile', requireAuth, (req, res) => {
  const body = req.body || {}
  const nickname = clean(body.nickname).slice(0, 20)
  if (!nickname) return res.status(400).json({ ok: false, message: '请填写昵称' })
  const gender = clean(body.gender)
  if (!['男', '女'].includes(gender)) return res.status(400).json({ ok: false, message: '请选择男或女后再继续' })
  const avatarUrl = clean(body.avatarUrl)
  if (avatarUrl && (!/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(avatarUrl) || avatarUrl.length > 1500000)) return res.status(400).json({ ok: false, message: '头像格式或大小不符合要求，请重新选择图片' })
  let aiProfile = null
  try { if (body.aiProfile && typeof body.aiProfile === 'object') aiProfile = parseProfile(JSON.stringify(body.aiProfile)) }
  catch { return res.status(400).json({ ok: false, message: '画像格式不正确' }) }
  const profile = database.saveProfile(req.campusSession.studentId, {
    nickname,
    major: clean(body.major).slice(0, 40),
    grade: clean(body.grade).slice(0, 20),
    gender,
    avatarUrl: avatarUrl || null,
    aiProfile,
    updatedAt: Date.now(),
  })
  const requestResult = database.syncAiBuddyRequest(req.campusSession.studentId, aiProfile)
  res.json({ ok: true, profile, message: requestResult?.error || (requestResult?.id ? 'AI 画像已保存为找搭子需求' : '账号已保存，当前可以不发布需求') })
})
const matchScoreCache = new Map()
const pendingMatchScores = new Map()
const AI_MATCH_PROMPT = `你是校园找搭子需求的双向兼容性评估器。每次评分只比较输入中“当前用户需求”和“对方需求”这一组卡片，不参考双方的其他需求、昵称、专业、年级，不推测没有写出的信息。
评分和理由都不得提及、比较或惩罚这一组之外的任何活动。例如当前比较的是吃饭需求，就禁止出现羽毛球、学习等其他需求，也不得因为这些需求不同而扣分。
第一步必须先区分两类信息：
- “本人特质”“我/本人/自己是……”只描述卡片发布者本人。
- “搭子期待”“希望/寻找/要求对方……”只描述对另一方的要求，绝不是发布者本人的特质。
- 输入中的“当前用户注册性别”和“对方注册性别”直接来自数据库注册资料。注册资料中的性别属于已经确认的本人信息，不需要聊天或需求卡再次提到；为男或女时禁止写“性别未知”。
第二步分别检查两个方向：当前用户的期待是否被对方的本人信息和注册性别满足，对方的期待是否被当前用户的本人信息和注册性别满足。例如对方期待女生，而当前用户注册性别为女，应明确认定该项性别要求已满足，不得写“我方性别未知”。我方期待男生且对方注册性别为男时，这是符合期待的吻合点，必须写“对方注册性别为男，符合我方性别期待”，禁止使用“但”“冲突”“不符”等转折或否定措辞。没有写出的性格特质属于未知，不能当作已满足，也不能自行补成相反特质。双方对搭子的期待不同不等于冲突，必须结合本人特质判断。
特别重要：若双方只有“搭子期待”，没有“本人特质”，禁止写“性格冲突、期待相反、性格不匹配”，也不得因此扣分。例如我方期待内向、对方期待外向，可能恰好由外向的我方和内向的对方互相满足；在本人特质未知时只能写“性格匹配情况待了解”。只有双方本人明确自述的特质确实互斥时，才可以判断性格冲突。
所有需求组合使用同一标准，严格按照以下优先级和权重输出 0–100 的整数：
1. 活动内容是第一优先级，占 50 分：判断当前两项需求的活动类型、具体项目和目标是否一致或可以共同参与。
2. 时间是第二优先级，占 25 分：判断日期、星期、具体时段和频率是否兼容；时间不得与地点合并计算。
3. 地点是第三优先级，占 10 分：判断区域、路程和具体场所是否兼容。
4. 性格、注册性别及其他相处条件是第四优先级，合计占 10 分：判断期待、本人特质、注册性别、技能水平和边界是否双向兼容；未填写的性格信息保持中性，不得按相反特质处理。
5. 需求描述的明确程度占 5 分。
必须按 50＋25＋10＋10＋5 的分项计算总分，不得擅自提高地点、性格、技能或边界的权重。评分理由优先概括活动内容和时间，除非地点或性格存在有明确依据的关键问题，否则不喧宾夺主。
分数校准：活动相同或高度相近，且时间地点没有明确冲突时，通常应得 70–90 分；若仅有性格信息不足但活动和时间合适，不得低于 65 分。活动内容和时间越吻合，分数越高。完全不同的活动才应得低分；相同活动存在明确时间冲突时不能给高分。
评分理由不超过 40 字，只概括当前两项需求的吻合点和确有必要说明的未知信息，不要罗列扣分项，不要输出分析过程。只能使用“我方”“对方”等中文称谓，禁止出现 mine、theirs、requestId、ownRequestId、A、B、JSON 或其他技术字段名。
只输出 JSON：{"scores":[{"ownRequestId":数字,"requestId":数字,"score":0到100的整数,"reason":"不超过40字的具体评分依据"}]}。每个输入组合都必须返回一项，不得遗漏。`
function displayMatchReason(value, pair) {
  const normalized = clean(value).replace(/\bmine\b/gi, '我方').replace(/\btheirs\b/gi, '对方').replace(/\b(?:own)?requestId\b/gi, '需求').replace(/[AB]\s*的/g, match => match.startsWith('A') ? '我方的' : '对方的')
  const reason = normalized.replace(/(我方|对方)期待(男生|女生|男|女)[，,\s]*但(?:是)?(?:当前)?(我方|对方)(?:注册性别)?为(男|女)/g, (match, expectationSide, expected, actualSide, actual) => {
    const matches = expected.includes(actual)
    if (matches) return `${actualSide}注册性别为${actual}，符合${expectationSide}性别期待`
    return `${expectationSide}期待${expected}，但${actualSide}注册性别为${actual}`
  }).slice(0, 80)
  const hasBothSelfTraits = [pair.当前用户需求, pair.对方需求].every(request => /本人特质[：:][^\n]+/.test(request.details))
  const unsupportedPersonalityConflict = !hasBothSelfTraits && /性格|内向|外向|期待/.test(reason) && /冲突|相反|不匹配|不合|矛盾/.test(reason)
  if (!unsupportedPersonalityConflict) return reason
  const positivePart = reason.split(/[，。；]?但/)[0].split(/[，。；]/)[0]
  return `${positivePart && !/性格|内向|外向|期待/.test(positivePart) ? `${positivePart}，` : ''}性格匹配情况待进一步了解`
}
function sharedActivityCategory(pair) {
  const own = `${pair.当前用户需求.activity} ${pair.当前用户需求.details}`
  const other = `${pair.对方需求.activity} ${pair.对方需求.details}`
  const groups = [
    /饭|吃|餐|火锅|烤肉|烧烤|咖啡|奶茶|食堂/,
    /学习|自习|图书馆|阅读|考试|复习|考研/,
    /拍照|摄影|写真|约拍/,
  ]
  if (groups.some(pattern => pattern.test(own) && pattern.test(other))) return true
  const sports = ['羽毛球', '篮球', '足球', '乒乓球', '网球', '排球', '跑步', '健身', '游泳', '骑行', '瑜伽', '爬山', '徒步']
  return sports.some(sport => own.includes(sport) && other.includes(sport))
}
async function scoreBuddyRequests(studentId, buddies) {
  const currentProfile = database.getProfile(studentId)
  const currentGender = ['男', '女'].includes(currentProfile?.gender) ? currentProfile.gender : '未填写'
  const ownRequests = database.listBuddyRequests(studentId).filter(request => request.own).map(({ id, activity, details }) => ({ id, activity, details }))
  const pairs = buddies.flatMap(buddy => buddy.requests.flatMap(request => ownRequests.map(own => ({
    ownRequestId: own.id,
    requestId: request.id,
    当前用户注册性别: currentGender,
    对方注册性别: ['男', '女'].includes(buddy.gender) ? buddy.gender : '未填写',
    当前用户需求: { activity: own.activity, details: own.details },
    对方需求: { activity: request.activity, details: request.details },
  }))))
  if (!ownRequests.length || !pairs.length) return buddies.map(buddy => ({ ...buddy, match: 0, matchReasons: [], requests: buddy.requests.map(request => ({ ...request, match: null, matchReasons: [] })) }))
  const cacheKey = hash(JSON.stringify({ scoringVersion: 'gender-reason-v8', model: process.env.AI_MODEL, currentGender, ownRequests, pairs }))
  const cached = matchScoreCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return applyMatchScores(buddies, cached.scores)
  if (pendingMatchScores.has(cacheKey)) return applyMatchScores(buddies, await pendingMatchScores.get(cacheKey))
  const task = (async () => {
    const content = await callAi([{ role: 'system', content: AI_MATCH_PROMPT }, { role: 'user', content: JSON.stringify({ pairs }) }], true, false, 0)
    const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
    if (!Array.isArray(parsed.scores)) throw new Error('AI 相似度结果格式不正确')
    const pairKey = (ownRequestId, requestId) => `${ownRequestId}:${requestId}`
    const expected = new Set(pairs.map(pair => pairKey(pair.ownRequestId, pair.requestId)))
    const pairByKey = new Map(pairs.map(pair => [pairKey(pair.ownRequestId, pair.requestId), pair]))
    const pairScores = new Map()
    for (const item of parsed.scores) {
      const ownRequestId = Number(item?.ownRequestId)
      const requestId = Number(item?.requestId)
      const key = pairKey(ownRequestId, requestId)
      let score = Number(item?.score)
      if (!expected.has(key) || pairScores.has(key) || !Number.isFinite(score)) continue
      const pair = pairByKey.get(key)
      const reason = displayMatchReason(item.reason, pair)
      if (reason.includes('性格匹配情况待进一步了解') && sharedActivityCategory(pair) && !/(时间|地点).{0,8}(冲突|不合|不一致)/.test(reason)) score = Math.max(score, 65)
      pairScores.set(key, { requestId, match: Math.round(Math.max(0, Math.min(100, score))), matchReasons: reason ? [reason] : [] })
    }
    if (pairScores.size !== expected.size) throw new Error('AI 没有返回全部需求组合的相似度，请重试')
    const scores = new Map()
    for (const result of pairScores.values()) {
      const previous = scores.get(result.requestId)
      if (!previous || result.match > previous.match) scores.set(result.requestId, { match: result.match, matchReasons: result.matchReasons })
    }
    matchScoreCache.set(cacheKey, { scores, expiresAt: Date.now() + 30 * 60 * 1000 })
    if (matchScoreCache.size > 100) matchScoreCache.delete(matchScoreCache.keys().next().value)
    return scores
  })()
  pendingMatchScores.set(cacheKey, task)
  try { return applyMatchScores(buddies, await task) }
  finally { pendingMatchScores.delete(cacheKey) }
}
function applyMatchScores(buddies, scores) {
  return buddies.map(buddy => {
    const requests = buddy.requests.map(request => ({ ...request, ...(scores.get(request.id) || { match: null, matchReasons: [] }) }))
    const matches = requests.map(request => request.match).filter(Number.isFinite)
    return { ...buddy, requests, match: matches.length ? Math.max(...matches) : 0, matchReasons: [] }
  })
}
app.get('/api/buddies', requireAuth, aiLimiter, async (req, res) => {
  const buddies = database.listBuddies(req.campusSession.studentId)
  try {
    const scored = await scoreBuddyRequests(req.campusSession.studentId, buddies)
    res.json({ ok: true, buddies: scored, updatedAt: Date.now() })
  } catch (error) {
    res.status(503).json({ ok: false, message: error?.name === 'AbortError' ? 'AI 相似度计算超时，请点击刷新重试' : `AI 相似度计算失败：${error.message}` })
  }
})
app.post('/api/buddies/:id/interest', requireAuth, (req, res) => {
  const recipientId = Number(req.params.id)
  const requestId = Number(req.body?.requestId)
  const status = Number.isInteger(recipientId) && Number.isInteger(requestId) ? database.sendInterest(req.campusSession.studentId, recipientId, requestId) : null
  if (!status) return res.status(404).json({ ok: false, message: '这个需求不存在、已删除或不属于对方，请刷新后重试' })
  res.json({ ok: true, status, message: status === 'matched' ? '双方已互相接受，匹配成功' : '搭子邀请已发送，等待对方接受' })
})
app.delete('/api/buddies/:id/interest', requireAuth, (req, res) => {
  if (!database.cancelInterest(req.campusSession.studentId, Number(req.params.id))) return res.status(409).json({ ok: false, message: '申请已撤销、已被接受或不存在，请刷新查看' })
  res.json({ ok: true, message: '搭子申请已撤销，对方将不再看到这条申请' })
})
app.delete('/api/buddies/:id/match', requireAuth, (req, res) => {
  if (!database.dissolveMatch(req.campusSession.studentId, Number(req.params.id))) return res.status(404).json({ ok: false, message: '这段搭子关系不存在' })
  res.json({ ok: true, message: '已解除搭子关系，历史聊天记录仍保留在本地' })
})
app.get('/api/requests', requireAuth, (req, res) => res.json({ ok: true, requests: database.listBuddyRequests(req.campusSession.studentId) }))
app.post('/api/requests', requireAuth, (req, res) => {
  const activity = clean(req.body?.activity).slice(0, 30)
  const details = clean(req.body?.details).slice(0, 300)
  if (!activity || !details) return res.status(400).json({ ok: false, message: '请填写想找什么搭子，以及时间、地点或具体需求' })
  const result = database.createBuddyRequest(req.campusSession.studentId, activity, details)
  if (result.error) return res.status(409).json({ ok: false, message: result.error })
  res.json({ ok: true, id: result.id, message: '找搭子需求已发布' })
})
app.post('/api/requests/from-ai', requireAuth, (req, res) => {
  const request = database.requestFromAi(req.body?.aiProfile)
  if (request.error) return res.status(400).json({ ok: false, message: request.error })
  const result = database.createBuddyRequest(req.campusSession.studentId, request.activity, request.details, 'ai')
  if (result.error) return res.status(409).json({ ok: false, message: result.error })
  res.json({ ok: true, id: result.id, message: 'AI 需求已填入空需求位，另一个需求不受影响' })
})
app.delete('/api/requests/:id', requireAuth, (req, res) => {
  if (!database.deleteBuddyRequest(req.campusSession.studentId, Number(req.params.id))) return res.status(404).json({ ok: false, message: '需求不存在或已删除' })
  res.json({ ok: true, message: '需求已彻底删除，此需求位已清空' })
})
function pushMessage(studentId, recipient, message) {
  const senderProfileId = database.getProfile(studentId)?.id
  for (const key of [studentId, recipient.student_id]) {
    const payload = JSON.stringify({ type: 'message', message: { ...message, own: key === studentId, buddyId: key === studentId ? message.buddyId : senderProfileId } })
    for (const client of realtimeClients.get(key) || []) if (client.readyState === WebSocket.OPEN) client.send(payload)
  }
}
app.get('/api/chats/:buddyId/messages', requireAuth, (req, res) => {
  const messages = database.listMessages(req.campusSession.studentId, Number(req.params.buddyId))
  if (!messages) return res.status(403).json({ ok: false, message: '只有匹配成功的双方可以聊天' })
  res.json({ ok: true, messages, plans: database.listPlans(req.campusSession.studentId, Number(req.params.buddyId)) })
})
app.post('/api/chats/:buddyId/messages', requireAuth, (req, res) => {
  const content = clean(req.body?.content).slice(0, 2000)
  if (!content) return res.status(400).json({ ok: false, message: '消息不能为空' })
  const buddyId = Number(req.params.buddyId)
  const pair = database.getMatchedPair(req.campusSession.studentId, buddyId)
  if (!pair) return res.status(403).json({ ok: false, message: '只有匹配成功的双方可以聊天' })
  const kind = ['text', 'plan'].includes(req.body?.kind) ? req.body.kind : 'text'
  let planContent = content
  if (kind === 'plan') {
    let raw
    try { raw = JSON.parse(content) } catch { return res.status(400).json({ ok: false, message: '约定内容格式不正确' }) }
    const plan = { activity: clean(raw.activity).slice(0, 40), time: clean(raw.time).slice(0, 50), place: clean(raw.place).slice(0, 80), note: clean(raw.note).slice(0, 160) }
    if (!plan.activity || !plan.time || !plan.place) return res.status(400).json({ ok: false, message: '请填写约定活动、时间和地点' })
    const result = database.createPlan(req.campusSession.studentId, buddyId, plan)
    if (result.error) return res.status(result.code === 'limit' ? 409 : 403).json({ ok: false, message: result.error })
    planContent = JSON.stringify({ ...plan, planId: result.plan.id })
  }
  const message = database.addMessage(req.campusSession.studentId, buddyId, planContent, kind)
  pushMessage(req.campusSession.studentId, pair.recipient, message)
  res.json({ ok: true, chatMessage: message })
})
function pushPlan(creatorId, recipient, plan) {
  const creatorProfileId = database.getProfile(creatorId)?.id
  for (const key of [creatorId, recipient.student_id]) {
    const updated = { ...plan, own: key === creatorId, buddyId: key === creatorId ? plan.buddyId : creatorProfileId }
    for (const client of realtimeClients.get(key) || []) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: 'plan', plan: updated }))
  }
}
app.post('/api/plans/:id/response', requireAuth, (req, res) => {
  const action = req.body?.action
  if (!['accept', 'decline'].includes(action)) return res.status(400).json({ ok: false, message: '请选择接受或拒绝约定' })
  const result = database.respondPlan(req.campusSession.studentId, Number(req.params.id), action === 'accept' ? 'accepted' : 'declined')
  if (result.error) return res.status(result.code === 'not_found' ? 404 : result.code === 'conflict' ? 409 : 403).json({ ok: false, message: result.error })
  const pair = database.getMatchedPair(req.campusSession.studentId, result.plan.buddyId)
  pushPlan(pair.recipient.student_id, pair.recipient, result.plan)
  res.json({ ok: true, plan: result.plan, message: action === 'accept' ? '约定已接受并置顶到双方聊天顶部' : '已拒绝这条约定' })
})
app.post('/api/chats/:buddyId/read', requireAuth, (req, res) => {
  if (!database.markMessagesRead(req.campusSession.studentId, Number(req.params.buddyId))) return res.status(403).json({ ok: false, message: '对话不存在' })
  res.json({ ok: true })
})
app.post('/api/chats/:buddyId/icebreakers', requireAuth, aiLimiter, async (req, res) => {
  const buddyId = Number(req.params.buddyId)
  const studentId = req.campusSession.studentId
  const pair = database.getMatchedPair(studentId, buddyId)
  if (!pair) return res.status(403).json({ ok: false, message: '只有匹配成功后才能生成破冰话题' })
  const theirs = database.partnerActivities(studentId, buddyId) || []
  const mine = database.listBuddyRequests(studentId).filter(request => request.own).map(request => `${request.activity}：${request.details}`)
  if (!theirs.length && !mine.length) return res.status(400).json({ ok: false, message: '至少一方发布活动需求后，才能生成有针对性的破冰话题' })
  try {
    const content = await callAi([
      { role: 'system', content: '你是校园搭子破冰助手。根据双方真实发布的需求，生成3个自然、具体、方便回答的开场话题。话题要帮助双方确认共同活动、时间或安排，不能编造需求中没有的兴趣，不能查户口。只输出JSON：{"topics":["话题1","话题2","话题3"]}，每条不超过50字。' },
      { role: 'user', content: JSON.stringify({ 我的需求: mine, 对方需求: theirs }) },
    ], true, false, 0.5)
    const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
    const topics = Array.isArray(parsed.topics) ? parsed.topics.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim().slice(0, 80)).slice(0, 3) : []
    if (!topics.length) throw new Error('AI 没有生成有效话题')
    const message = database.addMessage(studentId, buddyId, JSON.stringify({ topics }), 'icebreaker')
    pushMessage(studentId, pair.recipient, message)
    res.json({ ok: true, chatMessage: message })
  } catch (error) { res.status(503).json({ ok: false, message: error?.name === 'AbortError' ? '破冰话题生成超时，请重试' : `破冰话题生成失败：${error.message}` }) }
})
const CAMPUS_COORDINATES = { lat: 39.979, lon: 116.429 }
const ACTIVITY_MAP_FILTERS = [
  { type: 'barbecue', label: '烤肉或烧烤店', filters: ['["amenity"="restaurant"]["cuisine"~"(^|[;_ ])(barbecue|bbq)($|[;_ ])",i]', '["amenity"="restaurant"]["name"~"烤肉|烧烤|烤串",i]'] },
  { type: 'hotpot', label: '火锅', filters: ['["amenity"="restaurant"]["cuisine"~"hotpot",i]', '["amenity"="restaurant"]["name"~"火锅",i]'] },
  { type: 'restaurant', label: '餐馆', filters: ['["amenity"="restaurant"]'] },
  { type: 'cafe', label: '咖啡馆', filters: ['["amenity"="cafe"]'] },
  { type: 'badminton', label: '羽毛球场', filters: ['["sport"~"(^|;)(badminton|multi)(;|$)",i]'] },
  { type: 'basketball', label: '篮球场', filters: ['["sport"~"(^|;)(basketball|multi)(;|$)",i]'] },
  { type: 'soccer', label: '足球场', filters: ['["sport"~"(^|;)(soccer|multi)(;|$)",i]'] },
  { type: 'table_tennis', label: '乒乓球场', filters: ['["sport"~"(^|;)(table_tennis|multi)(;|$)",i]'] },
  { type: 'tennis', label: '网球场', filters: ['["sport"~"(^|;)(tennis|multi)(;|$)",i]'] },
  { type: 'swimming', label: '游泳场所', filters: ['["sport"~"(^|;)(swimming|multi)(;|$)",i]'] },
  { type: 'fitness', label: '运动场馆', filters: ['["leisure"="fitness_centre"]', '["leisure"="sports_centre"]'] },
  { type: 'karaoke', label: 'KTV', filters: ['["amenity"="karaoke_box"]'] },
  { type: 'cinema', label: '电影院', filters: ['["amenity"="cinema"]'] },
  { type: 'library', label: '图书馆', filters: ['["amenity"="library"]'] },
  { type: 'park', label: '公园或景点', filters: ['["leisure"="park"]', '["tourism"="attraction"]'] },
]
async function resolveMapCategory(activities) {
  const requestText = activities.join('、')
  const explicitType = /烤肉|烧烤|烤串/.test(requestText) ? 'barbecue' : /火锅/.test(requestText) ? 'hotpot' : null
  if (explicitType) return ACTIVITY_MAP_FILTERS.find(group => group.type === explicitType)
  const allowed = ACTIVITY_MAP_FILTERS.map(group => group.type)
  const content = await callAi([
    { role: 'system', content: `你是地图搜索分类器。只根据用户需求选择最精确的一个场所类别，不生成或推荐任何商家名称。烤肉、烧烤必须选 barbecue，火锅必须选 hotpot；只有没有明确品类的普通吃饭需求才选 restaurant，不能用普通餐馆代替指定品类。只输出 JSON：{"type":"类别"}。type 只能是：${allowed.join('、')}。` },
    { role: 'user', content: JSON.stringify({ 对方需求: activities.slice(0, 2) }) },
  ], true, false, 0)
  const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  if (!allowed.includes(parsed.type)) throw new Error('AI 未能识别有效的地图场所类别，请重试')
  return ACTIVITY_MAP_FILTERS.find(group => group.type === parsed.type)
}
function distanceFromCampus(lat, lon) {
  const rad = value => value * Math.PI / 180
  const a = Math.sin(rad(lat - CAMPUS_COORDINATES.lat) / 2) ** 2 + Math.cos(rad(CAMPUS_COORDINATES.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - CAMPUS_COORDINATES.lon) / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
function hasConcreteAddress(address) {
  return address.length >= 8 && /北京/.test(address) && /(?:路|街|巷|胡同|大道|大街|院|号|园|中心|广场|大厦|商城|商场|楼)/.test(address) && !/(?:未知|核实|待定|附近$|商圈$)/.test(address)
}
function hasDirectSource(sourceUrl) {
  try {
    const url = new URL(sourceUrl)
    const pathname = decodeURIComponent(url.pathname)
    return ['http:', 'https:'].includes(url.protocol) && pathname !== '/' && !/(?:^|\/)(?:search|s|so)(?:\/|$)/i.test(pathname)
  } catch { return false }
}
async function verifyVenueProximity(venue) {
  try {
    const query = encodeURIComponent(`${venue.name} ${venue.address}`)
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cn&q=${query}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'TongpinCampus/1.1 (campus-venue-verification)' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return { ...venue, mapVerified: false }
    const places = await response.json()
    const place = places[0]
    if (!place) return { ...venue, mapVerified: false }
    if (!/北京/.test(place.display_name || '')) return null
    const lat = Number(place.lat)
    const lon = Number(place.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ...venue, mapVerified: false }
    const distanceKm = distanceFromCampus(lat, lon)
    return distanceKm <= 8 ? { ...venue, distanceKm: Math.round(distanceKm * 10) / 10, mapVerified: true } : null
  } catch {
    // 地图网络不可用时仍执行严格的地址与来源校验，不让整个推荐功能失效。
    return { ...venue, mapVerified: false }
  }
}
async function searchRealVenues(activities) {
  const content = await callAi([
    { role: 'system', content: `你是校园活动地点联网检索助手。必须使用联网搜索，只推荐真实存在的、位于对外经济贸易大学附近的门店或场所，并与对方当前需求精确匹配。优先生成学校附近5公里内的结果。
餐饮必须精确匹配具体品类：烤肉只能推荐明确提供烤肉、烧烤或烤串的门店，不能推荐必胜客、披萨店或普通餐馆；火锅只能推荐火锅店；其他餐饮、运动、娱乐、学习或文化活动同样不得混用品类。
每个地点必须返回真实存在的具体分店名称和搜索到的详细地址，不得编造商户、地址或来源。找不到足够可靠的结果可以少返回，不能为了凑数量推荐其他品类或远处门店。
只输出 JSON：{"recommendations":[{"name":"真实具体分店名称","address":"联网搜索到的详细地址","description":"不超过55字，只介绍该地点自身的品类、场地或服务特点，不复述用户需求","sourceTitle":"真实来源页面标题","sourceUrl":"真实来源网址"}]}。
最多返回3个地点。` },
    { role: 'user', content: JSON.stringify({ 当前匹配需求: activities.slice(0, 2), 搜索范围: '对外经济贸易大学附近', 核心要求: '地点必须真实存在，名称和详细地址来自本次联网搜索' }) },
  ], true, true, 0.1)
  const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  if (!Array.isArray(parsed.recommendations)) throw new Error('联网搜索没有返回有效的地点列表')
  const venues = parsed.recommendations.filter(item => item && clean(item.name) && clean(item.address) && clean(item.description)).map(item => ({
    name: clean(item.name).slice(0, 100),
    address: clean(item.address).slice(0, 180),
    description: clean(item.description).slice(0, 120),
    sourceTitle: clean(item.sourceTitle).slice(0, 120) || '联网搜索结果',
    sourceUrl: /^https?:\/\//.test(clean(item.sourceUrl)) ? clean(item.sourceUrl) : '',
  }))
  const requestText = activities.join('、')
  const requiredCategory = /烤肉|烧烤|烤串/.test(requestText) ? /烤肉|烧烤|烤串/ : /火锅/.test(requestText) ? /火锅/ : null
  const preciseVenues = (requiredCategory ? venues.filter(venue => requiredCategory.test(`${venue.name} ${venue.description}`)) : venues).slice(0, 3)
  if (!preciseVenues.length) throw new Error('联网搜索暂未找到符合当前需求的地点，请重试')
  return preciseVenues
}
app.post('/api/chats/:buddyId/recommendations', requireAuth, aiLimiter, async (req, res) => {
  const buddyId = Number(req.params.buddyId)
  const studentId = req.campusSession.studentId
  const pair = database.getMatchedPair(studentId, buddyId)
  if (!pair) return res.status(403).json({ ok: false, message: '只有匹配成功后才能生成共同推荐' })
  const activities = database.partnerActivities(studentId, buddyId)
  if (!activities.length) return res.status(400).json({ ok: false, message: '对方还没有发布活动需求，暂时无法推荐相关地点' })
  try {
    const recommendations = await searchRealVenues(activities)
    if (!recommendations.length) throw new Error('暂未找到附近有名称的相关场所，请稍后重试')
    const body = JSON.stringify({ activities, recommendations, searchedAt: Date.now() })
    const message = database.addMessage(studentId, buddyId, body, 'recommendation')
    pushMessage(studentId, pair.recipient, message)
    res.json({ ok: true, chatMessage: message })
  } catch (error) { res.status(503).json({ ok: false, message: error?.name === 'AbortError' ? '联网搜索超时，请稍后重试' : `联网推荐失败：${error.message}` }) }
})
app.get('/api/ai/config', requireAuth, (_req, res) => res.json({ ok: true, configured: aiConfigured(), baseUrl: process.env.AI_BASE_URL || '', model: process.env.AI_MODEL || '', systemPrompt: AI_SYSTEM_PROMPT, profilePrompt: AI_PROFILE_PROMPT }))
app.post('/api/ai/chat', requireAuth, aiLimiter, async (req, res) => {
  const conversation = sanitizeMessages(req.body?.messages)
  if (!conversation.length || conversation.at(-1).role !== 'user') return res.status(400).json({ ok: false, message: '请先输入你的真实想法' })
  try {
    const content = await callAi([{ role: 'system', content: AI_SYSTEM_PROMPT }, ...conversation])
    res.json({ ok: true, message: content, model: process.env.AI_MODEL })
  } catch (error) { res.status(503).json({ ok: false, message: error?.name === 'AbortError' ? 'AI 响应超时，请重试' : error.message }) }
})
app.post('/api/ai/profile', requireAuth, aiLimiter, async (req, res) => {
  const conversation = sanitizeMessages(req.body?.messages)
  if (!conversation.some(item => item.role === 'user')) return res.status(400).json({ ok: false, message: '请先与 AI 聊聊你的真实需求' })
  try {
    const content = await callAi([{ role: 'system', content: AI_SYSTEM_PROMPT }, ...conversation, { role: 'user', content: AI_PROFILE_PROMPT }], true)
    res.json({ ok: true, aiProfile: parseProfile(content), model: process.env.AI_MODEL })
  } catch (error) { res.status(503).json({ ok: false, message: error?.name === 'AbortError' ? 'AI 画像生成超时，请重试' : `画像生成失败：${error.message}` }) }
})

setInterval(() => {
  const now = Date.now()
  for (const [key, value] of pendingCodes) if (now > value.expiresAt) pendingCodes.delete(key)
  database.cleanupSessions(now)
}, 60000).unref()
app.use((_req, res) => res.status(404).json({ ok: false, message: '接口不存在' }))
app.use((error, _req, res, _next) => { console.error('Request failed:', error?.message); res.status(400).json({ ok: false, message: '请求格式不正确' }) })
const server = app.listen(port, host, () => console.log(`同频认证服务已启动：http://${host}:${port}（邮件：${mailConfigured() ? '就绪' : '未配置'}；AI：${aiConfigured() ? process.env.AI_MODEL : '未配置'}）`))
const websocketServer = new WebSocketServer({ server, path: '/ws' })
websocketServer.on('connection', (socket, request) => {
  const token = new URL(request.url, `http://${host}:${port}`).searchParams.get('token') || ''
  const session = /^[a-f0-9]{64}$/.test(token) ? database.getSession(hash(token)) : null
  if (!session || session.expiresAt < Date.now()) { socket.close(1008, '登录状态无效'); return }
  const studentId = session.studentId
  if (!realtimeClients.has(studentId)) realtimeClients.set(studentId, new Set())
  realtimeClients.get(studentId).add(socket)
  socket.on('close', () => {
    const clients = realtimeClients.get(studentId)
    clients?.delete(socket)
    if (!clients?.size) realtimeClients.delete(studentId)
  })
})
