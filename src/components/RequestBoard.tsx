import { useState } from 'react'
import { LoaderCircle, Plus, Sparkles, Trash2 } from 'lucide-react'
import RequestCardContent from './RequestCardContent'
import { getDesktopAuth, type BuddyRequest } from '../desktopAuth'

export default function RequestBoard({ token, requests, onChanged, onAiGenerate, notify }: { token: string; requests: BuddyRequest[]; onChanged: () => void; onAiGenerate: () => void; notify: (message: string) => void }) {
  const [manualOpen, setManualOpen] = useState(false)
  const [activity, setActivity] = useState('')
  const [details, setDetails] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<number | null>(null)
  const ownRequests = requests.filter(request => request.own && request.status === 'active').slice(0, 2)
  const slots = [ownRequests[0] ?? null, ownRequests[1] ?? null]

  async function publish() {
    if (!activity.trim() || !details.trim() || saving) return
    setSaving(true)
    const result = await getDesktopAuth().createBuddyRequest(token, { activity: activity.trim(), details: details.trim() })
    if (result.ok) { setActivity(''); setDetails(''); setManualOpen(false); onChanged() }
    notify(result.message || (result.ok ? '需求已发布' : '发布失败'))
    setSaving(false)
  }
  async function remove(request: BuddyRequest) {
    if (!window.confirm(`确定删除“${request.activity}”吗？删除后此需求位会恢复为空白。`)) return
    setDeleting(request.id)
    try {
      const result = await getDesktopAuth().deleteBuddyRequest(token, request.id)
      if (result.ok) onChanged()
      notify(result.message || '操作失败')
    } catch { notify('连接中断，删除未完成，请重试') }
    finally { setDeleting(null) }
  }
  function startAi() {
    if (ownRequests.length >= 2) { notify('两个需求位都已使用，请先删除一个需求'); return }
    setManualOpen(false)
    onAiGenerate()
  }

  return <section className="request-board"><div className="section-title"><div><h2>我的找搭子需求</h2><span>两个独立需求位，互不覆盖；删除后立即停止展示</span></div><span className="request-count">{ownRequests.length}/2</span></div>
    <div className="own-request-list">{slots.map((request, index) => request ? <article key={request.id} className="request-filled"><div><span className="request-slot-label">需求 {index + 1}</span><span className="request-origin">{request.source === 'ai' ? 'AI 生成' : '手动填写'}</span></div><h3>{request.activity}</h3><RequestCardContent activity={request.activity} details={request.details} /><button disabled={deleting === request.id} onClick={() => remove(request)}>{deleting === request.id ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}删除需求</button></article> : <article key={`empty-${index}`} className="request-slot-empty"><span className="request-slot-label">需求 {index + 1}</span><h3>这个需求位还是空的</h3><p>聊出这一个具体需求，或直接手动填写。</p><div className="request-slot-actions"><button onClick={startAi}><Sparkles size={16} />用 AI 生成</button><button onClick={() => setManualOpen(value => !value)}><Plus size={16} />{manualOpen ? '收起填写' : '手动添加'}</button></div></article>)}</div>
    {manualOpen && ownRequests.length < 2 && <div className="request-form"><label><span>想找什么搭子</span><input autoFocus maxLength={30} value={activity} onChange={event => setActivity(event.target.value)} placeholder="例如：周末羽毛球搭子" /></label><label><span>具体需求</span><textarea maxLength={300} rows={3} value={details} onChange={event => setDetails(event.target.value)} placeholder="写清时间、地点、频率或其他具体要求" /></label><button disabled={!activity.trim() || !details.trim() || saving} onClick={publish}>{saving ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}发布到空需求位</button></div>}
  </section>
}
