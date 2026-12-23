import { useState } from 'react'
import { ArrowRight, LoaderCircle, ShieldCheck, UserRound } from 'lucide-react'
import { getDesktopAuth, type UserProfile } from '../desktopAuth'

export default function GenderGate({ token, profile, onComplete }: { token: string; profile: UserProfile; onComplete: (profile: UserProfile) => void }) {
  const [gender, setGender] = useState<UserProfile['gender']>('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!gender) return
    setSaving(true); setError('')
    const result = await getDesktopAuth().saveProfile(token, { ...profile, gender })
    if (result.ok && result.profile) onComplete(result.profile)
    else setError(result.message || '保存失败，请重试')
    setSaving(false)
  }

  return <main className="gender-gate"><section><span className="auth-icon"><UserRound size={23} /></span><h1>完善基本资料</h1><p>性别为必填项。选择后才会进入同频校园，专业、年级和已有画像不会改变。</p><label><span>你的性别</span><select autoFocus value={gender} onChange={event => setGender(event.target.value as UserProfile['gender'])}><option value="">请选择</option><option>男</option><option>女</option></select></label><button className="auth-primary" disabled={!gender || saving} onClick={save}>{saving ? <LoaderCircle className="spin" size={17} /> : <ShieldCheck size={17} />}保存并进入<ArrowRight size={17} /></button>{error && <div className="auth-feedback error" role="alert">{error}</div>}</section></main>
}
