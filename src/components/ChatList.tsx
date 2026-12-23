import { ChevronRight, MessageCircle } from 'lucide-react'
import type { BuddyProfile } from '../desktopAuth'
import Avatar from './Avatar'

function messageTime(timestamp: number) {
  const date = new Date(timestamp)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return date.toLocaleString('zh-CN', sameDay ? { hour: '2-digit', minute: '2-digit' } : { month: 'numeric', day: 'numeric' })
}

export default function ChatList({ buddies, onOpen, onOpenProfile }: { buddies: BuddyProfile[]; onOpen: (buddy: BuddyProfile) => void; onOpenProfile: (buddy: BuddyProfile) => void }) {
  if (!buddies.length) return <div className="chat-list-empty"><MessageCircle size={38} /><h2>还没有搭子对话</h2><p>互相接受搭子申请后，对话会出现在这里。</p></div>
  return <section className="chat-list" aria-label="搭子聊天列表">{buddies.map(buddy => {
    const kindPreview = buddy.lastMessage?.kind === 'recommendation' ? '[相关地点推荐]' : buddy.lastMessage?.kind === 'icebreaker' ? '[破冰话题]' : buddy.lastMessage?.kind === 'plan' ? '[共同约定]' : buddy.lastMessage?.content
    const preview = buddy.lastMessage ? `${buddy.lastMessage.own ? '我：' : ''}${kindPreview}` : '匹配成功，打个招呼吧'
    return <article className={`chat-list-item ${buddy.unreadCount ? 'has-unread' : ''}`} key={buddy.id}>
      <span className="chat-list-avatar"><Avatar name={buddy.name} avatarUrl={buddy.avatarUrl} large onClick={() => onOpenProfile(buddy)} />{buddy.unreadCount > 0 && <i />}</span>
      <button className="chat-list-open" onClick={() => onOpen(buddy)}><span className="chat-list-copy"><span className="chat-list-heading"><strong>{buddy.name}</strong><time>{buddy.lastMessage ? messageTime(buddy.lastMessage.createdAt) : ''}</time></span><span className="chat-list-preview"><span>{preview}</span>{buddy.unreadCount > 0 && <b aria-label={`${buddy.unreadCount} 条未读消息`}>{buddy.unreadCount > 99 ? '99+' : buddy.unreadCount}</b>}</span></span><ChevronRight className="chat-list-chevron" size={17} /></button>
    </article>
  })}</section>
}
