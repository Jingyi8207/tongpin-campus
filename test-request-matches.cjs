const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tongpin-request-match-test-'))
process.env.DATABASE_PATH = path.join(directory, 'test.sqlite')
const database = require('./server/database.cjs')
for (const studentId of ['200001', '200002']) database.saveProfile(studentId, { nickname: studentId, major: '', grade: '', gender: '男', aiProfile: null, updatedAt: Date.now() })
const a = database.getProfile('200001')
const b = database.getProfile('200002')
const badminton = database.createBuddyRequest('200002', '羽毛球', '周末体育馆').id
const food = database.createBuddyRequest('200002', '吃饭', '周末一起找餐厅').id
assert.deepEqual(database.listBuddies('200001').find(item => item.id === b.id).requests.map(item => item.id).sort(), [badminton, food].sort())
assert.equal(database.sendInterest('200001', b.id, food + 999), null)
database.sendInterest('200001', b.id, badminton)
let incoming = database.listBuddies('200002').find(item => item.id === a.id)
assert.equal(incoming.status, 'incoming')
assert.equal(incoming.requests.length, 1)
assert.equal(incoming.requests[0].id, badminton)
database.sendInterest('200002', a.id, badminton)
for (const studentId of ['200001', '200002']) {
  const matched = database.listBuddies(studentId)[0]
  assert.equal(matched.requests.length, 1)
  assert.equal(matched.requests[0].id, badminton)
  assert.match(database.partnerActivities(studentId, studentId === '200001' ? b.id : a.id)[0], /^羽毛球/)
}
assert.equal(database.dissolveMatch('200002', a.id), true)
const aFood = database.createBuddyRequest('200001', '火锅', '周五晚上聚餐').id
database.sendInterest('200002', a.id, aFood)
database.sendInterest('200001', b.id, aFood)
for (const studentId of ['200001', '200002']) {
  const matched = database.listBuddies(studentId)[0]
  assert.equal(matched.requests.length, 1)
  assert.equal(matched.requests[0].id, aFood)
  assert.match(database.partnerActivities(studentId, studentId === '200001' ? b.id : a.id)[0], /^火锅/)
}
console.log('具体需求匹配测试通过：发现页保留双需求，匹配页和聊天仅显示对应需求，最新匹配切换后推荐需求同步切换。')
process.exit(0)
