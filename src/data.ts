export type Category = '饭搭子' | '学习' | '拍照' | '运动'

export type Buddy = {
  id: number
  name: string
  avatar: string
  major: string
  year: string
  match: number
  category: Category
  tags: string[]
  bio: string
  time: string
  place: string
  status: 'new' | 'pending' | 'matched'
  icebreaker: string
}

export const initialBuddies: Buddy[] = [
  {
    id: 1,
    name: '林知夏',
    avatar: './images/avatar-lin.jpg',
    major: '视觉传达设计',
    year: '大三',
    match: 96,
    category: '拍照',
    tags: ['胶片感', 'Citywalk', 'INFJ'],
    bio: '喜欢老城区和自然光，拍照不赶时间，也可以一起探店。',
    time: '周六下午有空',
    place: '距你 1.2 km',
    status: 'new',
    icebreaker: '你们都喜欢自然光人像，不如从交换一张最满意的作品开始？',
  },
  {
    id: 2,
    name: '周屿',
    avatar: './images/avatar-zhou.jpg',
    major: '计算机科学',
    year: '研一',
    match: 92,
    category: '学习',
    tags: ['图书馆', '专注自习', '咖啡'],
    bio: '期末常驻图书馆，偏好安静搭子，休息时也可以聊聊科技。',
    time: '工作日晚间',
    place: '同校区 · 图书馆',
    status: 'new',
    icebreaker: '你们都在准备本周的学习计划，可以先约定一次 2 小时自习。',
  },
  {
    id: 3,
    name: '许念',
    avatar: './images/avatar-xu.jpg',
    major: '新闻传播',
    year: '大二',
    match: 89,
    category: '饭搭子',
    tags: ['川菜', '探店', 'AA 爽快'],
    bio: '不吃香菜，其他都好说。想找人一起解锁学校周边的小馆子。',
    time: '今天 18:00 后',
    place: '东门附近',
    status: 'new',
    icebreaker: '你们都把“香辣”标成了最爱，东门那家川味小馆可以作为第一站。',
  },
  {
    id: 4,
    name: '陈野',
    avatar: './images/avatar-chen.jpg',
    major: '建筑学',
    year: '大四',
    match: 86,
    category: '运动',
    tags: ['羽毛球', '新手友好', '傍晚'],
    bio: '水平普通但跑动积极，主打运动解压，输赢不重要。',
    time: '周二、周四傍晚',
    place: '西区体育馆',
    status: 'new',
    icebreaker: '你们都是羽毛球轻量级选手，可以先约一场 40 分钟的休闲局。',
  },
]

export const recommendations = {
  饭搭子: [
    { title: '山城外老灶火锅', meta: '东门步行 8 分钟 · 人均 ¥72', tag: '适合 2–4 人', image: './images/food.jpg' },
    { title: '小满川味食堂', meta: '南门骑行 5 分钟 · 人均 ¥38', tag: '你们都可能喜欢', image: './images/study.jpg' },
  ],
  拍照: [
    { title: '梧桐里旧街区', meta: '地铁 2 站 · 建议 16:00 后前往', tag: '自然光出片', image: './images/park.jpg' },
    { title: '滨江森林公园', meta: '骑行 18 分钟 · 免费开放', tag: '本周末晴天', image: './images/park.jpg' },
  ],
  学习: [
    { title: '图书馆三层静音区', meta: '当前空位较多 · 22:00 闭馆', tag: '专注自习', image: './images/study.jpg' },
    { title: '青禾咖啡', meta: '校内创新中心 · 有插座', tag: '适合讨论', image: './images/food.jpg' },
  ],
}
