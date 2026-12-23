const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tongpin-ai-card-test-'))
process.env.DATABASE_PATH = path.join(directory, 'test.sqlite')
const database = require('./server/database.cjs')

const introverted = database.requestFromAi({
  summary: '周末校外吃饭，本人内向，希望搭子外向并主动找话题。',
  displayTitle: '周末吃饭搭子',
  displaySummary: '每周一次，日期可协商，校外就餐',
  keywords: ['周末', '每周一次', '校外吃饭', '日期可协商'],
  selfTraits: ['内向'],
  partnerPreferences: ['外向', '主动找话题', '同性'],
  explicitNeeds: ['周末找吃饭搭子'],
  interests: ['吃好吃的'],
  implicitPreferences: [],
  boundaries: ['同性'],
  categories: ['饭搭子'],
})
assert.equal(introverted.activity, '周末吃饭搭子')
assert.match(introverted.details, /每周一次，日期可协商，校外就餐/)
assert.match(introverted.details, /关键词：周末 · 每周一次 · 校外吃饭 · 日期可协商/)
assert.match(introverted.details, /本人特质：内向/)
assert.match(introverted.details, /搭子期待：外向、主动找话题、同性/)
assert.doesNotMatch(introverted.details, /边界：同性/)
assert.doesNotMatch(introverted.details, /希望对方多找一些话题，这样两个人就不尴尬了/)
assert.ok(introverted.details.length < 180)

const preferenceOnly = database.requestFromAi({
  displayTitle: '周末烤肉搭子',
  displaySummary: '本周末，学校附近或稍远均可',
  keywords: ['烤肉', '本周末', '地点灵活'],
  selfTraits: [],
  partnerPreferences: ['内向', '女生'],
  explicitNeeds: ['周末吃烤肉'],
  boundaries: [],
})
assert.doesNotMatch(preferenceOnly.details, /本人特质/)
assert.match(preferenceOnly.details, /搭子期待：内向、女生/)

const serverSource = fs.readFileSync(path.join(__dirname, 'server/index.cjs'), 'utf8')
assert.match(serverSource, /评分和理由都不得提及、比较或惩罚这一组之外的任何活动/)
assert.match(serverSource, /活动相同或高度相近，且时间地点没有明确冲突时，通常应得 70–90 分/)
assert.match(serverSource, /ownRequests\.map\(own => \(\{/)
assert.match(serverSource, /当前用户需求: \{ activity: own\.activity, details: own\.details \}/)
assert.doesNotMatch(serverSource, /当前用户需求: ownRequests\.map/)
assert.match(serverSource, /活动内容是第一优先级，占 50 分/)
assert.match(serverSource, /时间是第二优先级，占 25 分/)
assert.match(serverSource, /地点是第三优先级，占 10 分/)
assert.match(serverSource, /性格、注册性别及其他相处条件是第四优先级，合计占 10 分/)
assert.match(serverSource, /50＋25＋10＋10＋5/)
assert.match(serverSource, /scoringVersion: 'gender-reason-v8'/)
assert.match(serverSource, /我方期待男生且对方注册性别为男时，这是符合期待的吻合点/)
assert.match(serverSource, /当前用户注册性别: currentGender/)
assert.match(serverSource, /对方注册性别: \['男', '女'\]\.includes\(buddy\.gender\)/)
assert.match(serverSource, /注册资料中的性别属于已经确认的本人信息/)
assert.match(serverSource, /禁止写“性格冲突、期待相反、性格不匹配”/)
assert.match(serverSource, /unsupportedPersonalityConflict/)
assert.match(serverSource, /result\.match > previous\.match/)
assert.match(serverSource, /replace\(\/\\bmine\\b\/gi, '我方'\)/)
console.log('AI 摘要卡测试通过：短标题、关键词、本人特质与搭子期待分开展示，无聊天拼接或重复边界。')
console.log('单需求评分测试通过：每次仅发送一对需求，卡片采用独立评分最高分，旧缓存已隔离。')
process.exit(0)
