import { useState } from 'react'
import { ArrowRight, Check, LoaderCircle, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import AiPanel from './AiPanel'
import AvatarPicker from './AvatarPicker'
import { getDesktopAuth, type AiProfile, type UserProfile } from '../desktopAuth'

export default function Onboarding({ token, studentId, onComplete }: { token: string; studentId: string; onComplete: (profile: UserProfile) => void }) {
  const [step, setStep] = useState<'basic' | 'ai'>('basic')
  const [nickname, setNickname] = useState('')
  const [major, setMajor] = useState('')
  const [grade, setGrade] = useState('')
  const [gender, setGender] = useState<UserProfile['gender']>('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function skipAi() {
    setSaving(true); setError('')
    const profile: UserProfile = { nickname: nickname.trim(), major: major.trim(), grade, gender, avatarUrl, aiProfile: null }
    const result = await getDesktopAuth().saveProfile(token, profile)
    if (result.ok && result.profile) onComplete(result.profile)
    else setError(result.message || '保存失败，请重试')
    setSaving(false)
  }

  async function finish(aiProfile: AiProfile) {
    setSaving(true); setError('')
    const profile: UserProfile = { nickname: nickname.trim(), major: major.trim(), grade, gender, avatarUrl, aiProfile }
    const result = await getDesktopAuth().saveProfile(token, profile)
    if (result.ok && result.profile) onComplete(result.profile)
    else setError(result.message || '保存失败，请重试')
    setSaving(false)
  }

  return <div className="onboarding-shell">
    <aside className="onboarding-side"><div className="auth-brand"><span className="brand-mark"><span /><span /></span>同频<span className="brand-dot">.</span></div><div><span className="hero-label"><ShieldCheck size={15} />校园邮箱已验证 · {studentId}</span><h1>现在，<br />从真正的你开始。</h1><p>认证只证明你是贸大学生。你的昵称、专业、兴趣和需求都不会由系统预设。</p></div><ol className="onboarding-steps"><li className="done"><Check size={15} />校园邮箱认证</li><li className={step === 'basic' ? 'active' : 'done'}>{step === 'ai' ? <Check size={15} /> : <span>2</span>}填写基本资料</li><li className={step === 'ai' ? 'active' : ''}><span>3</span>真实 AI 需求访谈</li></ol></aside>
    <main className="onboarding-main">
      {step === 'basic' ? <section className="basic-profile-form"><span className="auth-icon"><UserRound size={23} /></span><h2>建立你的新账号</h2><p>这里没有任何默认身份。昵称是其他同学会看到的内容，专业和年级可以不填。</p><AvatarPicker name={nickname} value={avatarUrl} onChange={setAvatarUrl} /><label><span>昵称 <b>必填</b></span><input autoFocus value={nickname} maxLength={20} onChange={event => setNickname(event.target.value)} placeholder="你希望同学怎么称呼你" /></label><label><span>性别 <b>必填</b></span><select value={gender} onChange={event => setGender(event.target.value as UserProfile['gender'])}><option value="">请选择</option><option>男</option><option>女</option></select></label><label><span>专业 <small>选填</small></span><input value={major} maxLength={40} onChange={event => setMajor(event.target.value)} placeholder="不填写则保持空白" /></label><label><span>年级 <small>选填</small></span><select value={grade} onChange={event => setGrade(event.target.value)}><option value="">暂不填写</option><option>大一</option><option>大二</option><option>大三</option><option>大四</option><option>硕士研究生</option><option>博士研究生</option><option>其他</option></select></label><button disabled={!nickname.trim() || !gender} onClick={() => setStep('ai')}>用 AI 生成第一个需求<ArrowRight size={17} /></button><button className="auth-back" disabled={saving} onClick={skipAi}>{saving ? '正在创建账号…' : '只注册，暂不发布需求'}</button>{error && <div className="auth-feedback error">{error}</div>}<div className="no-preset-note"><Sparkles size={16} />AI 访谈结果就是第一个找搭子需求，也可以稍后在个人主页手动填写。</div></section> : <div className="onboarding-ai"><div className="onboarding-ai-intro"><h2>让 AI 从你的表达中了解你</h2><p>信息不足会继续追问；没有依据的偏好会留空。</p></div><AiPanel token={token} compact onComplete={finish} />{saving && <div className="saving-profile"><LoaderCircle className="spin" size={17} />正在保存你的新账号…</div>}{error && <div className="auth-feedback error">{error}</div>}</div>}
    </main>
  </div>
}
