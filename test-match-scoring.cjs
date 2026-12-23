const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const source = fs.readFileSync(require('node:path').join(__dirname, 'server/index.cjs'), 'utf8')
const start = source.indexOf('const matchScoreCache = new Map()')
const end = source.indexOf("app.get('/api/buddies'")
assert.ok(start >= 0 && end > start)
const AI_MATCH_PROMPT = vm.runInNewContext(source.match(/const AI_MATCH_PROMPT = (`[\s\S]*?`)/)[1])

let submittedPairs
const ownRequests = [
  { id: 11, own: true, activity: '周末火锅搭子', details: '关键词：火锅、周末、学校附近\n搭子期待：外向' },
  { id: 12, own: true, activity: '羽毛球搭子', details: '关键词：羽毛球、周三、体育馆' },
]
const buddies = [{
  id: 2,
  gender: '女',
  requests: [{ id: 21, activity: '周末烤肉搭子', details: '关键词：烤肉、本周末、学校附近\n搭子期待：内向、女生' }],
}]
const context = {
  Map,
  Set,
  Date,
  JSON,
  Number,
  Math,
  process: { env: { AI_MODEL: 'test-model' } },
  database: {
    listBuddyRequests: () => ownRequests,
    getProfile: () => ({ gender: '男' }),
  },
  hash: value => value,
  clean: value => String(value ?? '').trim(),
  callAi: async messages => {
    submittedPairs = JSON.parse(messages[1].content).pairs
    return JSON.stringify({ scores: [
      { ownRequestId: 11, requestId: 21, score: 30, reason: '活动均为吃饭但性格期待直接冲突，我方要外向对方要内向。' },
      { ownRequestId: 12, requestId: 21, score: 18, reason: '当前活动不同' },
    ] })
  },
}
vm.createContext(context)
vm.runInContext(source.slice(start, end), context)

;(async () => {
  const result = await context.scoreBuddyRequests('test-student', buddies)
  assert.equal(submittedPairs.length, 2)
  for (const pair of submittedPairs) {
    assert.equal(Array.isArray(pair.当前用户需求), false)
    assert.equal(typeof pair.当前用户需求.activity, 'string')
    assert.equal(typeof pair.对方需求.activity, 'string')
    assert.equal(pair.当前用户注册性别, '男')
    assert.equal(pair.对方注册性别, '女')
  }
  assert.ok(AI_MATCH_PROMPT.includes('当前用户注册性别为女'))
  assert.ok(AI_MATCH_PROMPT.includes('禁止写“性别未知”'))
  const genderPair = { 当前用户需求: { details: '' }, 对方需求: { details: '' } }
  assert.equal(context.displayMatchReason('均为周末校内羽毛球；我方期待男生但对方为男。', genderPair), '均为周末校内羽毛球；对方注册性别为男，符合我方性别期待。')
  assert.equal(context.displayMatchReason('对方期待女生但当前我方为女', genderPair), '我方注册性别为女，符合对方性别期待')
  assert.equal(context.displayMatchReason('我方期待女生但对方为男', genderPair), '我方期待女生，但对方注册性别为男')
  assert.equal(result[0].requests[0].match, 65)
  assert.equal(result[0].requests[0].matchReasons.length, 1)
  assert.equal(result[0].requests[0].matchReasons[0], '活动均为吃饭，性格匹配情况待进一步了解')
  assert.doesNotMatch(result[0].requests[0].matchReasons[0], /羽毛球|冲突|相反|不匹配/)
  console.log('单需求评分运行测试通过：逐对提交、采用最高分、理由不混入其他需求。')
  console.log('性格判断测试通过：只有双方期待而无本人特质时，不判冲突、不因此压低到 65 分以下。')
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})
