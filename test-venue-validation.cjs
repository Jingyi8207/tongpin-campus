const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const source = fs.readFileSync(require('node:path').join(__dirname, 'server/index.cjs'), 'utf8')
const start = source.indexOf('async function searchRealVenues')
const end = source.indexOf("app.post('/api/chats/:buddyId/recommendations'")
assert.ok(start >= 0 && end > start)
let calls = 0
let prompts
const context = {
  JSON,
  clean: value => String(value ?? '').trim(),
  callAi: async messages => {
    calls += 1
    prompts = messages
    return JSON.stringify({ recommendations: [
      { name: '五道口烤肉店', address: '北京市海淀区成府路28号', description: '韩式烤肉', sourceTitle: '门店详情', sourceUrl: 'https://example.com/shop/123' },
      { name: '普通披萨店', address: '北京市朝阳区惠新东街10号', description: '披萨和意面', sourceTitle: '门店详情', sourceUrl: 'https://example.com/shop/456' },
    ] })
  },
}
vm.createContext(context)
vm.runInContext(source.slice(start, end), context)

;(async () => {
  const recommendations = await context.searchRealVenues(['周五晚上吃烤肉'])
  assert.equal(calls, 1)
  assert.match(prompts[0].content, /真实存在的、位于对外经济贸易大学附近/)
  assert.match(prompts[1].content, /对外经济贸易大学附近/)
  assert.equal(recommendations.length, 1)
  assert.equal(recommendations[0].address, '北京市海淀区成府路28号')
  assert.equal(recommendations[0].mapVerified, undefined)
  assert.doesNotMatch(source.slice(start, end), /verifyVenue|nominatim|fetch\(/)
  console.log('纯 AI 地点推荐测试通过：单次联网返回详细地址，无地图调用，错误品类已过滤。')
  process.exit(0)
})().catch(error => {
  console.error(error)
  process.exit(1)
})
