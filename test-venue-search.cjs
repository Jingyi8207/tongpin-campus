const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const source = fs.readFileSync(require('node:path').join(__dirname, 'server/index.cjs'), 'utf8')
const start = source.indexOf('async function searchRealVenues(activities)')
const end = source.indexOf("app.post('/api/chats/:buddyId/recommendations'", start)
assert.ok(start >= 0 && end > start)
let searchEnabled = false
const context = {
  JSON,
  clean: value => String(value ?? '').trim(),
  callAi: async (_messages, _json, search) => {
    searchEnabled = search
    return JSON.stringify({ recommendations: [
      { name: '必胜客', address: '某商圈', description: '披萨、意面和西餐。', sourceTitle: '门店页面', sourceUrl: 'https://example.com/pizza' },
      { name: '真诚烤肉', address: '朝阳区某路', description: '提供炭火烤肉和烤串。', sourceTitle: '门店页面', sourceUrl: 'https://example.com/bbq' },
    ] })
  },
}
vm.createContext(context)
vm.runInContext(source.slice(start, end), context)

;(async () => {
  const venues = await context.searchRealVenues(['周末烤肉搭子'])
  assert.equal(searchEnabled, true)
  assert.equal(venues.length, 1)
  assert.equal(venues[0].name, '真诚烤肉')
  assert.doesNotMatch(venues[0].description, /你们|对方需求|周末|搭子/)
  console.log('地点结果运行测试通过：启用联网搜索，剔除必胜客，只保留明确烤肉地点。')
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})
