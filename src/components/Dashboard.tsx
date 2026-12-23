import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, BookOpen, Camera, Check, ChevronRight, Compass, Dumbbell, Heart, LoaderCircle, MessageCircle, Plus, RefreshCw, ShieldCheck, Sparkles, UserRound, Utensils } from 'lucide-react'
import AiPanel from './AiPanel'
import ChatPanel from './ChatPanel'
import ChatList from './ChatList'
import RequestBoard from './RequestBoard'
import Avatar from './Avatar'
import PublicProfile from './PublicProfile'
import RequestCardContent from './RequestCardContent'
import { getDesktopAuth, type AiProfile, type BuddyProfile, type BuddyRequest, type UserProfile } from '../desktopAuth'
import type { Category } from '../data'

type Tab = 'discover' | 'matches' | 'profile' | 'chat'
const navItems = [{ id: 'discover' as const, label: '发现搭子', icon: Compass }, { id: 'matches' as const, label: '我的匹配', icon: Heart }, { id: 'chat' as const, label: '聊天', icon: MessageCircle }, { id: 'profile' as const, label: '个人主页', icon: UserRound }]
const categoryIcons = { 饭搭子: Utensils, 学习: BookOpen, 拍照: Camera, 运动: Dumbbell }

export default function Dashboard({ token, profile, onLogout }: { token: string; profile: UserProfile; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('discover')
  const [aiOpen, setAiOpen] = useState(false)
  const [filter, setFilter] = useState<'全部' | Category>('全部')
  const [buddies, setBuddies] = useState<BuddyProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<number | null>(null)
  const [toast, setToast] = useState('')
  const [activeChat, setActiveChat] = useState<BuddyProfile | null>(null)
  const [viewingProfile, setViewingProfile] = useState<BuddyProfile | null>(null)
  const [requests, setRequests] = useState<BuddyRequest[]>([])
  const [buddyError, setBuddyError] = useState('')

  const loadBuddies = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    const result = await getDesktopAuth().getBuddies(token)
    if (result.ok) {
      setBuddies(result.buddies ?? [])
      setLastUpdated(result.updatedAt ?? Date.now())
      setBuddyError('')
    } else {
      setBuddyError(result.message || 'AI 相似度暂时无法更新')
      if (manual) notify(result.message || '刷新失败')
    }
    setLoading(false)
    if (manual) setRefreshing(false)
  }, [token])
  const loadRequests = useCallback(async () => {
    const result = await getDesktopAuth().getBuddyRequests(token)
    if (result.ok) setRequests(result.requests ?? [])
  }, [token])
  const handleRequestsChanged = useCallback(() => { void loadRequests(); void loadBuddies() }, [loadBuddies, loadRequests])

  useEffect(() => {
    setLoading(true)
    loadBuddies()
    loadRequests()
    const timer = window.setInterval(() => { void loadBuddies(); void loadRequests() }, 8000)
    return () => window.clearInterval(timer)
  }, [loadBuddies, loadRequests, profile.updatedAt])

  const handleChatActivity = useCallback(() => { void loadBuddies() }, [loadBuddies])

  const otherBuddies = buddies.filter(buddy => buddy.id !== profile.id)
  const visibleBuddies = otherBuddies
  const incomingBuddies = otherBuddies.filter(buddy => buddy.status === 'incoming')
  const pendingBuddies = otherBuddies.filter(buddy => buddy.status === 'pending')
  const matchedBuddies = otherBuddies.filter(buddy => buddy.status === 'matched')
  const chatBuddies = [...matchedBuddies].sort((a, b) => (b.lastMessage?.createdAt ?? b.updatedAt) - (a.lastMessage?.createdAt ?? a.updatedAt))
  const hasChatNotice = matchedBuddies.some(buddy => buddy.unreadCount > 0)
  const hasMatchNotice = incomingBuddies.length > 0 || hasChatNotice
  const categories: string[] = []
  function notify(text: string) { setToast(text); window.setTimeout(() => setToast(''), 2600) }
  async function sendInterest(id: number, requestId: number) {
    const result = await getDesktopAuth().sendBuddyInterest(token, id, requestId)
    if (result.ok && result.status) {
      const status = result.status
      setBuddies(list => list.map(buddy => buddy.id === id ? { ...buddy, status } : buddy))
      notify(result.message || (status === 'matched' ? '匹配成功' : '邀请已发送'))
      if (status === 'matched') setTab('matches')
    } else notify(result.message || '操作失败')
  }
  async function cancelInterest(buddy: BuddyProfile) {
    if (!window.confirm(`确定撤销发给 ${buddy.name} 的搭子申请吗？`)) return
    const result = await getDesktopAuth().cancelBuddyInterest(token, buddy.id)
    if (result.ok) setBuddies(list => list.map(item => item.id === buddy.id ? { ...item, status: 'new' } : item))
    notify(result.message || '操作失败')
  }
  async function dissolveMatch(buddy: BuddyProfile) {
    if (!window.confirm(`确定解除与 ${buddy.name} 的搭子关系吗？解除后聊天通道会关闭，历史消息仍保留。`)) return
    const result = await getDesktopAuth().dissolveMatch(token, buddy.id)
    if (result.ok) {
      setBuddies(list => list.map(item => item.id === buddy.id ? { ...item, status: 'new', unreadCount: 0 } : item))
      setActiveChat(null)
    }
    notify(result.message || '操作失败')
  }
  async function updateAi(aiProfile: AiProfile) {
    const result = await getDesktopAuth().createAiBuddyRequest(token, aiProfile)
    if (result.ok) { setAiOpen(false); handleRequestsChanged() }
    notify(result.message || 'AI 需求保存失败')
  }

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark"><span /><span /></span><span>同频<span className="brand-dot">.</span></span></div><nav className="side-nav"><p className="nav-caption">你的校园生活</p>{navItems.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => { setTab(item.id); if (item.id === 'chat') setActiveChat(null) }}><span className="nav-icon-wrap"><item.icon size={19} />{((item.id === 'matches' && hasMatchNotice) || (item.id === 'chat' && hasChatNotice)) && <i className="nav-notice-dot" aria-label={item.id === 'chat' ? '有未读聊天消息' : '有新的申请或消息'} />}</span><span>{item.label}</span></button>)}</nav><div className="side-bottom"><div className="campus-proof"><ShieldCheck size={21} /><div><strong>贸大邮箱已认证</strong><span>学号与邮箱不会公开</span></div></div><button className="user-mini" onClick={() => setTab('profile')}><Avatar name={profile.nickname} avatarUrl={profile.avatarUrl} /><span><strong>{profile.nickname}</strong><small>{[profile.grade, profile.major].filter(Boolean).join(' · ') || '资料由你决定'}</small></span><ChevronRight size={17} /></button></div></aside>
    <main className="main-area">
      <header className="topbar"><div className="page-heading"><h1>{tab === 'discover' ? `你好，${profile.nickname}` : tab === 'matches' ? '我的匹配' : tab === 'chat' ? '聊天' : '个人主页'}</h1><p>{tab === 'discover' ? '推荐来自数据库中的真实建档用户。' : tab === 'matches' ? '这里显示你已发出、保存在数据库中的搭子意向。' : tab === 'chat' ? '与已经建立关系的搭子保持联系。' : '管理你的两个独立找搭子需求。'}</p></div><button className="ai-top-button" onClick={() => setTab('profile')}><Sparkles size={18} />管理我的需求</button></header>
      {tab === 'discover' && <div className="discover-layout"><div className="discover-main">
        <section className="hero-panel"><div className="hero-copy"><span className="hero-label"><Sparkles size={15} />真实用户 · 共同兴趣 · 动态推荐</span><h2>找到同频的人，<br />一起做想做的事。</h2><p>每个找搭子需求都由你独立创建，随时删除，不受其他需求影响。</p><button onClick={() => setTab('profile')}>管理我的需求<ArrowRight size={18} /></button></div><div className="hero-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="floating-tag tag-one">数据库持久保存</span><span className="floating-tag tag-two">实时更新</span></div></section>
        <section className="buddy-section"><div className="section-title"><div><h2>真实搭子推荐</h2><span>{loading ? '正在读取数据库…' : `共 ${visibleBuddies.length} 位其他建档用户${lastUpdated ? ` · ${new Date(lastUpdated).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} 更新` : ''}`}</span></div><button className="text-button" onClick={() => loadBuddies(true)} disabled={refreshing}>{refreshing ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}刷新</button></div>{categories.length > 0 && <div className="derived-interests"><span>你的活动类别：</span>{categories.map(item => <button key={item} onClick={() => item !== '其他' && setFilter(item as Category)}>{item}</button>)}</div>}<div className="filter-row">{(['全部', '饭搭子', '学习', '拍照', '运动'] as const).map(item => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item !== '全部' && (() => { const Icon = categoryIcons[item]; return <Icon size={15} /> })()}{item}</button>)}</div>{buddyError && <div className="buddy-grid-error">{buddyError}。已有内容仍保留，可点击“刷新”重试。</div>}<BuddyGrid buddies={visibleBuddies} loading={loading} filter={filter} onInterest={sendInterest} onCancel={cancelInterest} onDissolve={dissolveMatch} onOpenProfile={setViewingProfile} onOpenChat={buddy => { setActiveChat(buddy); setTab('chat') }} /></section>
      </div></div>}
      {tab === 'matches' && <div className="content-page">{!incomingBuddies.length && !pendingBuddies.length && !matchedBuddies.length ? <div className="empty-state"><Heart size={36} /><h3>暂时没有邀请或匹配</h3><p>到真实推荐中看看其他已建档同学。对方发来邀请后也会出现在这里。</p><button onClick={() => setTab('discover')}>查看真实推荐</button></div> : <>{matchedBuddies.length > 0 && <MatchSection title="匹配成功" caption="你们已互相接受邀请，可以开始进一步联系。" icon="matched"><BuddyGrid buddies={matchedBuddies} loading={false} filter="matched" onInterest={sendInterest} onCancel={cancelInterest} onDissolve={dissolveMatch} onOpenProfile={setViewingProfile} onOpenChat={buddy => { setActiveChat(buddy); setTab('chat') }} /></MatchSection>}{incomingBuddies.length > 0 && <MatchSection title="收到的邀请" caption={`${incomingBuddies.length} 位同学想认识你，接受后即可匹配成功。`} icon="incoming"><BuddyGrid buddies={incomingBuddies} loading={false} filter="incoming" onInterest={sendInterest} onCancel={cancelInterest} onDissolve={dissolveMatch} onOpenProfile={setViewingProfile} onOpenChat={buddy => { setActiveChat(buddy); setTab('chat') }} /></MatchSection>}{pendingBuddies.length > 0 && <MatchSection title="已发出的邀请" caption="等待对方接受；对方接受后会自动移入匹配成功。" icon="pending"><BuddyGrid buddies={pendingBuddies} loading={false} filter="pending" onInterest={sendInterest} onCancel={cancelInterest} onDissolve={dissolveMatch} onOpenProfile={setViewingProfile} onOpenChat={buddy => { setActiveChat(buddy); setTab('chat') }} /></MatchSection>}</>}</div>}
      {tab === 'chat' && (activeChat ? <ChatPanel token={token} buddy={activeChat} onBack={() => setActiveChat(null)} onActivity={handleChatActivity} onOpenProfile={() => setViewingProfile(activeChat)} /> : <ChatList buddies={chatBuddies} onOpen={buddy => setActiveChat(buddy)} onOpenProfile={setViewingProfile} />)}
      {tab === 'profile' && <div className="profile-page"><section className="profile-cover"><div className="profile-person"><Avatar name={profile.nickname} avatarUrl={profile.avatarUrl} large /><div><h2>{profile.nickname}<span><ShieldCheck size={15} />贸大邮箱已认证</span></h2><p>{[profile.grade, profile.major].filter(Boolean).join(' · ') || '未填写专业和年级'}</p></div><button onClick={onLogout}>退出当前账号</button></div></section><RequestBoard token={token} requests={requests} onChanged={handleRequestsChanged} onAiGenerate={() => setAiOpen(true)} notify={notify} /><p className="profile-privacy-note"><ShieldCheck size={16} />学号和邮箱不会展示给其他同学。</p></div>}
    </main>
    {viewingProfile && <PublicProfile buddy={viewingProfile} onClose={() => setViewingProfile(null)} />}
    {aiOpen && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setAiOpen(false)}><AiPanel token={token} onClose={() => setAiOpen(false)} onComplete={updateAi} /></div>}
    {toast && <div className="toast"><Check size={17} />{toast}</div>}
  </div>
}

function MatchSection({ title, caption, icon, children }: { title: string; caption: string; icon: string; children: React.ReactNode }) {
  return <section className={`match-status-section ${icon}`}><div className="section-title"><div><h2>{icon === 'matched' ? <Check size={21} /> : icon === 'incoming' ? <Heart size={21} /> : <ArrowRight size={21} />}{title}</h2><span>{caption}</span></div></div>{children}</section>
}

function BuddyGrid({ buddies, loading, filter, onInterest, onCancel, onDissolve, onOpenProfile, onOpenChat }: { buddies: BuddyProfile[]; loading: boolean; filter: string; onInterest: (id: number, requestId: number) => void; onCancel: (buddy: BuddyProfile) => void; onDissolve: (buddy: BuddyProfile) => void; onOpenProfile: (buddy: BuddyProfile) => void; onOpenChat: (buddy: BuddyProfile) => void }) {
  if (loading) return <div className="empty-state"><LoaderCircle className="spin" size={30} /><h3>AI 正在按统一标准计算需求相似度</h3><p>只比较双方实际发布的需求内容。</p></div>
  const cards = buddies.flatMap<{ buddy: BuddyProfile; request: BuddyProfile['requests'][number] | null }>(buddy => buddy.requests.length
    ? buddy.requests.filter(request => !['饭搭子', '学习', '拍照', '运动'].includes(filter) || request.category === filter).map(request => ({ buddy, request }))
    : buddy.status === 'new' ? [] : [{ buddy, request: null }])
    .sort((a, b) => (b.request?.match ?? -1) - (a.request?.match ?? -1))
  if (!cards.length) return <div className="empty-state"><UserRound size={34} /><h3>{filter === '全部' ? '暂时没有已发布的需求' : '这个类别暂时没有匹配需求'}</h3><p>{filter === '全部' ? '其他同学发布找搭子需求后，这里会自动出现。' : '可以切换到“全部”查看其他真实需求。'}</p></div>
  return <div className="buddy-grid">{cards.map(({ buddy, request }) => <article className="buddy-card" key={request?.id ?? `relation-${buddy.id}`}><div className="buddy-top"><Avatar name={buddy.name} avatarUrl={buddy.avatarUrl} large onClick={() => onOpenProfile(buddy)} /><strong className="match-demo-label">{buddy.status === 'matched' ? '已匹配' : request?.match == null ? '等待你的需求' : `相似度 ${request.match}%`}</strong></div><div className="buddy-name"><h3>{buddy.name}</h3><span className="gender-badge">{buddy.gender}</span><span>{[buddy.year, buddy.major].filter(Boolean).join(' · ') || '专业和年级未填写'}</span></div>{request && <div className="buddy-request buddy-request-primary"><strong>{request.activity}</strong><RequestCardContent activity={request.activity} details={request.details} /></div>}{request?.matchReasons.length ? <p className="match-explanation">{request.matchReasons[0]}</p> : null}<div className="buddy-actions">{buddy.status === 'new' && <button className="interest-button" onClick={() => request && onInterest(buddy.id, request.id)}><Plus size={17} />发出搭子邀请</button>}{buddy.status === 'incoming' && <button className="interest-button" onClick={() => request && onInterest(buddy.id, request.id)}><Heart size={17} />接受邀请并匹配</button>}{buddy.status === 'pending' && <button className="cancel-interest-button" onClick={() => onCancel(buddy)}>撤销申请</button>}{buddy.status === 'matched' && <><button className="interest-button" onClick={() => onOpenChat(buddy)}><Heart size={17} />打开聊天{buddy.unreadCount > 0 ? `（${buddy.unreadCount} 条新消息）` : ''}</button><button className="dissolve-button" onClick={() => onDissolve(buddy)}>解除搭子</button></>}</div></article>)}</div>
}
