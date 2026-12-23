import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, CheckCheck, LoaderCircle, Send, ShieldCheck, Sparkles, X } from 'lucide-react'
import { getDesktopAuth, type AiProfile, type ConversationMessage } from '../desktopAuth'

export default function AiPanel({ token, onClose, onComplete, compact = false }: { token: string; onClose?: () => void; onComplete?: (profile: AiProfile) => void | Promise<void>; compact?: boolean }) {
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState('')
  const [generated, setGenerated] = useState<AiProfile | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading, generated])

  async function send() {
    const content = input.trim()
    if (!content || loading) return
    const next: ConversationMessage[] = [...messages, { role: 'user', content }]
    setMessages(next); setInput(''); setError(''); setGenerated(null); setLoading(true)
    try {
      const result = await getDesktopAuth().aiChat(token, next)
      if (result.ok && result.message) setMessages([...next, { role: 'assistant', content: result.message }])
      else { setMessages(next); setError(result.message || 'AI 暂时无法回复') }
    } catch { setMessages(next); setError('连接中断，请稍后重试') }
    finally { setLoading(false) }
  }

  async function generate() {
    setGenerating(true); setError('')
    try {
      const result = await getDesktopAuth().generateAiProfile(token, messages)
      if (result.ok && result.aiProfile) setGenerated(result.aiProfile)
      else setError(result.message || '需求生成失败')
    } catch { setError('连接中断，请重新生成') }
    finally { setGenerating(false) }
  }

  async function complete() {
    if (!generated || !onComplete || committing) return
    setCommitting(true); setError('')
    try { await onComplete(generated) }
    catch { setError('保存失败，请再次点击填入需求位') }
    finally { setCommitting(false) }
  }

  const userMessageCount = messages.filter(message => message.role === 'user').length
  return <section className={`ai-drawer real-ai-panel ${compact ? 'ai-panel-compact' : ''}`} aria-label="AI 需求访谈">
    <header><div className="ai-symbol"><Sparkles size={21} /></div><div><h2>同频 AI 需求访谈</h2><span>通过对话整理这一个找搭子需求</span></div>{onClose && <button className="icon-button" aria-label="关闭 AI 对话" onClick={onClose}><X size={20} /></button>}</header>
    <div className="ai-chat-body">
      <div className="privacy-chip"><ShieldCheck size={14} />只根据这段对话生成需求，不补全未知信息</div>
      {messages.length === 0 && <div className="ai-blank"><Sparkles size={28} /><h3>从一件你真正想做的事开始</h3><p>比如想做什么、什么时候有空、希望和怎样的人一起。没有快捷人设，也没有默认爱好。</p></div>}
      {messages.map((message, index) => <div key={index} className={`ai-message ${message.role === 'assistant' ? 'ai' : 'user'}`}>{message.role === 'assistant' && <span className="mini-ai"><Sparkles size={14} /></span>}<p>{message.content}</p></div>)}
      {loading && <div className="ai-message ai"><span className="mini-ai"><Sparkles size={14} /></span><div className="typing"><i /><i /><i /></div></div>}
      {error && <div className="auth-feedback error" role="alert">{error}</div>}
      {generated && <div className="generated-profile real-profile"><div><CheckCheck size={18} /><strong>已提取为关键词摘要卡</strong></div><h3 className="generated-card-title">{generated.displayTitle || generated.explicitNeeds[0]}</h3>{generated.displaySummary && <blockquote>{generated.displaySummary}</blockquote>}{generated.keywords.length > 0 && <div className="generated-keywords">{generated.keywords.map(keyword => <span key={keyword}>{keyword}</span>)}</div>}<ProfileList title="本人特质" items={generated.selfTraits} /><ProfileList title="搭子期待" items={generated.partnerPreferences} /><ProfileList title="其他边界" items={generated.boundaries.filter(item => !generated.partnerPreferences.includes(item))} />{onComplete && <button disabled={committing || (!generated.displayTitle && !generated.explicitNeeds.length && !generated.interests.length)} onClick={complete}>{committing ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}{committing ? '正在填入…' : '填入一个空需求位'}</button>}</div>}
      <div ref={endRef} />
    </div>
    {messages.length > 0 && !generated && <button className="generate-profile-button" disabled={generating || loading || !userMessageCount} onClick={generate}>{generating ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{generating ? '正在根据完整对话生成…' : '没有新要求？立即根据当前对话生成'}</button>}
    <div className="ai-compose"><textarea value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }} placeholder="只说你真实的情况和想法…" aria-label="告诉 AI 你的真实需求" rows={2} /><div><span>生成后仍可返回修改，确认后才填入需求位</span><button aria-label="发送给 AI" disabled={!input.trim() || loading} onClick={send}><Send size={17} /></button></div></div>
  </section>
}

function ProfileList({ title, items }: { title: string; items: string[] }) {
  return <div className="profile-list"><span>{title}</span>{items.length ? <ul>{items.map(item => <li key={item}>{item}</li>)}</ul> : <p>对话中未提供，保持空白</p>}</div>
}
