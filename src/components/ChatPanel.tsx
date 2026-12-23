import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarPlus, Lightbulb, LoaderCircle, MapPin, Navigation, Search, Send, Sparkles } from 'lucide-react'
import Avatar from './Avatar'
import { getDesktopAuth, type BuddyPlan, type BuddyProfile, type ChatMessage } from '../desktopAuth'

type Recommendation = { name: string; address: string; description: string; sourceTitle: string; sourceUrl: string }
type RecommendationContent = { activities: string[]; recommendations: Recommendation[]; searchedAt: number }
type PlanContent = { activity: string; time: string; place: string; note: string; planId?: number }

export default function ChatPanel({ token, buddy, onBack, onActivity, onOpenProfile }: { token: string; buddy: BuddyProfile; onBack: () => void; onActivity: () => void; onOpenProfile: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [plans, setPlans] = useState<BuddyPlan[]>([])
  const [respondingPlan, setRespondingPlan] = useState<number | null>(null)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [searching, setSearching] = useState(false)
  const [breaking, setBreaking] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [plan, setPlan] = useState({ activity: '', time: '', place: '', note: '' })
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const appendMessage = useCallback((message: ChatMessage) => {
    if (message.buddyId !== buddy.id) return
    setMessages(current => current.some(item => item.id === message.id) ? current : [...current, message].sort((a, b) => a.createdAt - b.createdAt))
    if (!message.own) getDesktopAuth().markChatRead(token, buddy.id).then(onActivity)
  }, [buddy.id, onActivity, token])
  const updatePlan = useCallback((updated: BuddyPlan) => {
    if (updated.buddyId !== buddy.id) return
    setPlans(current => [...current.filter(item => item.id !== updated.id), updated])
  }, [buddy.id])
  const loadMessages = useCallback(async () => {
    const result = await getDesktopAuth().getChatMessages(token, buddy.id)
    if (result.ok) { setMessages(result.messages ?? []); setPlans(result.plans ?? []); await getDesktopAuth().markChatRead(token, buddy.id); onActivity() }
    else setError(result.message || '消息读取失败')
    setLoading(false)
  }, [buddy.id, onActivity, token])
  useEffect(() => {
    loadMessages()
    const socket = new WebSocket(`ws://127.0.0.1:3100/ws?token=${encodeURIComponent(token)}`)
    socket.onopen = () => setConnected(true)
    socket.onclose = () => setConnected(false)
    socket.onerror = () => setConnected(false)
    socket.onmessage = event => { try { const data = JSON.parse(event.data); if (data.type === 'message' && data.message) appendMessage(data.message); if (data.type === 'plan' && data.plan) updatePlan(data.plan) } catch { /* 忽略无法识别的推送 */ } }
    return () => { socket.close() }
  }, [appendMessage, loadMessages, token, updatePlan])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, searching, breaking])

  async function send(content = input.trim(), kind: 'text' | 'plan' = 'text') {
    if (!content || sending) return
    setSending(true); setError(''); if (kind === 'text') setInput('')
    const result = await getDesktopAuth().sendChatMessage(token, buddy.id, content, kind)
    if (result.ok && result.chatMessage) {
      appendMessage(result.chatMessage); onActivity()
      if (kind === 'plan') { setPlanOpen(false); setPlan({ activity: '', time: '', place: '', note: '' }); await loadMessages() }
    } else { if (kind === 'text') setInput(content); setError(result.message || '发送失败') }
    setSending(false)
  }
  async function respondToPlan(planId: number, action: 'accept' | 'decline') {
    if (respondingPlan !== null) return
    setRespondingPlan(planId); setError('')
    const result = await getDesktopAuth().respondChatPlan(token, planId, action)
    if (result.ok && result.plan) updatePlan(result.plan)
    else setError(result.message || '约定回应失败')
    setRespondingPlan(null)
  }
  async function recommend() {
    setSearching(true); setError('')
    const result = await getDesktopAuth().getChatRecommendations(token, buddy.id)
    if (result.ok && result.chatMessage) { appendMessage(result.chatMessage); onActivity() }
    else setError(result.message || '联网推荐失败')
    setSearching(false)
  }
  async function icebreakers() {
    setBreaking(true); setError('')
    const result = await getDesktopAuth().getChatIcebreakers(token, buddy.id)
    if (result.ok && result.chatMessage) { appendMessage(result.chatMessage); onActivity() }
    else setError(result.message || '破冰话题生成失败')
    setBreaking(false)
  }
  function publishPlan() {
    if (!plan.activity.trim() || !plan.time.trim() || !plan.place.trim()) return
    void send(JSON.stringify({ activity: plan.activity.trim(), time: plan.time.trim(), place: plan.place.trim(), note: plan.note.trim() }), 'plan')
  }

  return <section className="chat-window">
    <header className="chat-header"><button className="icon-button" onClick={onBack} aria-label="返回聊天列表"><ArrowLeft size={20} /></button><Avatar name={buddy.name} avatarUrl={buddy.avatarUrl} onClick={onOpenProfile} /><div><h2>{buddy.name}</h2><p><i className={connected ? 'online-dot' : 'offline-dot'} />{connected ? '实时通道已连接' : '实时通道重连中，消息仍会保存'}</p></div></header>
    {plans.filter(item => item.status === 'accepted').length > 0 && <div className="accepted-plans" aria-label="已接受的共同约定">{plans.filter(item => item.status === 'accepted').map(item => <div className="accepted-plan-banner" key={item.id}><CalendarPlus size={17} /><strong>{item.activity}</strong><span>{item.time}</span><span><MapPin size={13} />{item.place}</span><b>双方已接受</b></div>)}</div>}
    <div className="chat-context"><div><Sparkles size={14} /><span>本次匹配需求：{buddy.requests.length ? buddy.requests.map(request => request.activity).join('、') : '暂未发布'}。地点推荐和破冰话题都依据真实需求生成。</span></div><div className="chat-feature-actions"><button disabled={breaking} onClick={icebreakers}>{breaking ? <LoaderCircle className="spin" size={15} /> : <Lightbulb size={15} />}AI 破冰</button><button onClick={() => setPlanOpen(value => !value)}><CalendarPlus size={15} />共同约定</button><button className="recommend-search-button" disabled={searching} onClick={recommend}>{searching ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}{searching ? '正在搜索…' : '推荐相关地点'}</button></div></div>
    {planOpen && <div className="plan-composer"><strong>发起一个共同约定</strong><div><input aria-label="约定活动" maxLength={40} placeholder="活动，例如：周末羽毛球" value={plan.activity} onChange={event => setPlan({ ...plan, activity: event.target.value })} /><input aria-label="约定时间" maxLength={50} placeholder="时间，例如：周六 15:00" value={plan.time} onChange={event => setPlan({ ...plan, time: event.target.value })} /><input aria-label="约定地点" maxLength={80} placeholder="地点，例如：学校体育馆" value={plan.place} onChange={event => setPlan({ ...plan, place: event.target.value })} /><input aria-label="约定备注" maxLength={160} placeholder="备注（可选）" value={plan.note} onChange={event => setPlan({ ...plan, note: event.target.value })} /></div><button disabled={sending || !plan.activity.trim() || !plan.time.trim() || !plan.place.trim()} onClick={publishPlan}>发送约定卡片</button></div>}
    <div className="chat-messages">
      {loading ? <div className="chat-loading"><LoaderCircle className="spin" size={25} />正在读取历史消息…</div> : messages.length === 0 ? <div className="chat-empty"><Navigation size={30} /><h3>匹配成功，打个招呼吧</h3><p>可以用 AI 破冰，或直接发送一个共同约定。</p></div> : messages.map(message => <ChatBubble key={message.id} message={message} plan={message.kind === 'plan' ? plans.find(item => item.id === parseJson<PlanContent>(message.content)?.planId) : undefined} responding={respondingPlan !== null} onRespond={respondToPlan} onUseTopic={topic => send(topic)} />)}
      {(searching || breaking) && <div className="recommend-searching"><LoaderCircle className="spin" size={18} /><div><strong>{searching ? '正在按对方需求检索附近场所' : '正在根据双方需求生成破冰话题'}</strong><span>生成后会作为卡片同步到双方对话。</span></div></div>}
      {error && <div className="auth-feedback error" role="alert">{error}</div>}<div ref={endRef} />
    </div>
    <div className="chat-compose"><textarea aria-label={`发给${buddy.name}的消息`} value={input} rows={2} maxLength={2000} placeholder="发消息给对方…" onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }} /><button aria-label="发送消息" disabled={!input.trim() || sending} onClick={() => send()}>{sending ? <LoaderCircle className="spin" size={18} /> : <Send size={18} />}</button></div>
  </section>
}

function parseJson<T>(content: string): T | null { try { return JSON.parse(content) as T } catch { return null } }
function ChatBubble({ message, plan, responding, onRespond, onUseTopic }: { message: ChatMessage; plan?: BuddyPlan; responding: boolean; onRespond: (planId: number, action: 'accept' | 'decline') => void; onUseTopic: (topic: string) => void }) {
  if (message.kind === 'recommendation') {
    const data = parseJson<RecommendationContent>(message.content)
    if (!data || !Array.isArray(data.recommendations)) return <div className="chat-bubble other"><p>推荐信息格式无法读取。</p></div>
    return <div className="recommendation-message"><div className="recommendation-message-title"><Search size={17} /><div><strong>附近相关地点</strong></div></div><div className="venue-card-list">{data.recommendations.map((venue, index) => <article className="venue-card" key={`${venue.name}-${index}`}><h3><MapPin size={17} />{venue.name}</h3><p className="venue-address">{venue.address}</p><p>{venue.description}</p></article>)}</div><small>前往前请向场馆确认营业时间与预约要求。</small></div>
  }
  if (message.kind === 'icebreaker') {
    const data = parseJson<{ topics: string[] }>(message.content)
    return <div className="icebreaker-card"><div><Lightbulb size={18} /><strong>从这些话题开始聊</strong></div>{data?.topics.map((topic, index) => <button key={topic} onClick={() => onUseTopic(topic)}><span>0{index + 1}</span>{topic}<Send size={13} /></button>)}<small>点击任意话题即可发送给对方</small></div>
  }
  if (message.kind === 'plan') {
    const data = parseJson<PlanContent>(message.content)
    if (data) return <div className={`plan-card ${message.own ? 'own' : ''} ${plan?.status || ''}`}><div><CalendarPlus size={19} /><strong>共同约定</strong></div><h3>{data.activity}</h3><p><b>时间</b>{data.time}</p><p><b>地点</b>{data.place}</p>{data.note && <p><b>备注</b>{data.note}</p>}{plan && !plan.own && plan.status === 'pending' ? <div className="plan-response-actions"><button disabled={responding} onClick={() => onRespond(plan.id, 'accept')}>接受约定</button><button disabled={responding} onClick={() => onRespond(plan.id, 'decline')}>拒绝</button></div> : <small className={`plan-status ${plan?.status || ''}`}>{plan ? plan.status === 'pending' ? plan.own ? '等待对方确认是否参加' : '等待你的回应' : plan.status === 'accepted' ? '双方已接受 · 已置顶到聊天顶部' : '这条约定已被拒绝' : `${message.own ? '你发起的约定' : '对方发起的约定'} · 旧版约定请在聊天中确认`}</small>}</div>
  }
  return <div className={`chat-bubble ${message.own ? 'own' : 'other'}`}><p>{message.content}</p><time>{new Date(message.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{message.own && message.readAt ? ' · 已读' : ''}</time></div>
}
