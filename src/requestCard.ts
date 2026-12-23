export type RequestCardView = {
  summary: string
  keywords: string[]
  selfTraits: string[]
  partnerPreferences: string[]
}

const unique = (items: string[]) => [...new Set(items.map(item => item.trim()).filter(Boolean))]
const labeled = (details: string, label: string) => details.match(new RegExp(`(?:^|；)${label}：([^；]+)`))?.[1]?.split(/[、，,]/).map(item => item.trim()).filter(Boolean) ?? []

export function requestCardView(activity: string, rawDetails: string): RequestCardView {
  const details = rawDetails.trim()
  const selfTraits = labeled(details, '本人特质')
  const partnerPreferences = labeled(details, '搭子期待')
  const explicitKeywords = labeled(details, '关键词').flatMap(item => item.split('·').map(part => part.trim()))
  const firstPart = details.split('；')[0].trim()
  const isNewCard = /；关键词：/.test(details)

  const fragments = details.split(/[；;。]/).map(item => item.replace(/^(关键词|本人特质|搭子期待|边界)：/, '').trim()).filter(Boolean)
  const activityWords = ['火锅', '烤肉', '吃饭', '聚餐', '咖啡', '奶茶', '自习', '图书馆', '考研', '英语', '编程', '拍照', '摄影', '羽毛球', '篮球', '足球', '乒乓球', '网球', '跑步', '健身', '游泳', '骑行', '爬山', '徒步', '飞盘', '滑板']
  const conditionWords = ['本周末', '这个周末', '每周末', '每周一次', '每周两次', '周六', '周日', '周一', '周二', '周三', '周四', '周五', '学校附近', '校内', '校外', '图书馆', '体育馆', '日期可协商', '时间可协商', '地点灵活', '同性', '女生', '男生', '内向', '外向', '主动找话题']
  const extracted = [...activityWords, ...conditionWords].filter(word => `${activity} ${details}`.includes(word))
  const shortFragments = fragments.flatMap(fragment => fragment.split(/[，,]/).map(item => item.trim())).filter(item => item.length >= 2 && item.length <= 10 && !/^(希望|找一个|找一位|用户)/.test(item))
  const keywords = unique(isNewCard ? explicitKeywords : extracted.length >= 3 ? extracted : [...extracted, ...shortFragments]).slice(0, 6)

  if (!partnerPreferences.length) {
    const preferenceText = details.match(/希望对方([^；。]+)/)?.[1] || ''
    const inferred = ['内向', '外向', '同性', '女生', '男生', '主动找话题'].filter(word => preferenceText.includes(word) || (word === '主动找话题' && /多找.*话题/.test(preferenceText)))
    partnerPreferences.push(...inferred)
  }

  return {
    summary: isNewCard ? firstPart : '',
    keywords,
    selfTraits: unique(selfTraits),
    partnerPreferences: unique(partnerPreferences),
  }
}
