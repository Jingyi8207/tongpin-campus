import { ShieldCheck, X } from 'lucide-react'
import type { BuddyProfile } from '../desktopAuth'
import Avatar from './Avatar'
import RequestCardContent from './RequestCardContent'

export default function PublicProfile({ buddy, onClose }: { buddy: BuddyProfile; onClose: () => void }) {
  return <div className="modal-backdrop public-profile-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="public-profile" role="dialog" aria-modal="true" aria-label={`${buddy.name}的个人主页`}><button className="public-profile-close" onClick={onClose} aria-label="关闭个人主页"><X size={20} /></button><div className="public-profile-person"><Avatar name={buddy.name} avatarUrl={buddy.avatarUrl} large /><div><h2>{buddy.name}</h2><span className="gender-badge">{buddy.gender}</span><p>{[buddy.year, buddy.major].filter(Boolean).join(' · ') || '专业和年级未填写'}</p><small><ShieldCheck size={14} />贸大邮箱已认证</small></div></div><div className="public-profile-requests"><h3>正在找的搭子</h3>{buddy.requests.length ? buddy.requests.map(request => <article key={request.id}><strong>{request.activity}</strong><span>{request.category}</span><RequestCardContent activity={request.activity} details={request.details} /></article>) : <p className="public-profile-empty">暂时没有发布找搭子需求。</p>}</div></section></div>
}
