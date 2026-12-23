import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Sparkles } from 'lucide-react'
import { getDesktopAuth } from '../desktopAuth'

export default function AuthGate({ onVerified }: { onVerified: (token: string, studentId: string) => void }) {
  const auth = getDesktopAuth()
  const [studentId, setStudentId] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'identify' | 'verify'>('identify')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [maskedEmail, setMaskedEmail] = useState('')

  useEffect(() => {
    if (countdown <= 0) return
    const timer = window.setInterval(() => setCountdown(value => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [countdown])

  async function sendCode() {
    if (!auth) return
    setError(''); setNotice(''); setLoading(true)
    try {
      const result = await auth.sendCode(studentId)
      if (!result.ok) { setError(result.message || '发送失败'); return }
      setStep('verify')
      setMaskedEmail(result.maskedEmail || `${studentId}@uibe.edu.cn`)
      setCountdown(result.resendAfter || 60)
      setNotice('验证码已发送，请查收校园邮箱')
    } finally { setLoading(false) }
  }

  async function verifyCode() {
    if (!auth || code.length !== 6) { setError('请输入完整的 6 位验证码'); return }
    setError(''); setNotice(''); setLoading(true)
    try {
      const result = await auth.verifyCode(studentId, code)
      if (!result.ok || !result.token || !result.studentId) { setError(result.message || '验证失败'); return }
      onVerified(result.token, result.studentId)
    } finally { setLoading(false) }
  }

  return <div className="auth-shell">
    <section className="auth-story">
      <div className="auth-brand"><span className="brand-mark"><span /><span /></span>同频<span className="brand-dot">.</span></div>
      <div className="auth-story-copy"><span className="hero-label"><Sparkles size={16} />专属于贸大人的找搭子社区</span><h1>在惠园，<br />遇见同频的人。</h1><p>从一顿不用独自吃的饭，到一次彼此都期待的周末出行。真实本校身份，让每一次认识都更安心。</p><div className="auth-benefits"><span><ShieldCheck size={18} />贸大校园邮箱实名验证</span><span><LockKeyhole size={18} />学号与邮箱不会公开</span><span><Check size={18} />双方同意后才开放聊天</span></div></div>
      <div className="auth-quote">“不是扩大社交圈，<br />而是找到刚刚好的同行者。”</div>
    </section>

    <main className="auth-main">
      <div className="auth-box">
        <div className="auth-heading"><span className="auth-icon">{step === 'identify' ? <Mail size={23} /> : <KeyRound size={23} />}</span><h2>{step === 'identify' ? '验证你的本校生身份' : '输入邮箱验证码'}</h2><p>{step === 'identify' ? '仅面向对外经济贸易大学在读学生开放' : `验证码已发送至 ${maskedEmail}`}</p></div>

        {step === 'identify' ? <>
          <label className="auth-field"><span>贸大学号</span><div className="auth-input"><input autoFocus value={studentId} inputMode="numeric" maxLength={14} onChange={e => setStudentId(e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && !loading && studentId && sendCode()} placeholder="请输入你的学号" aria-label="贸大学号" /><span>@uibe.edu.cn</span></div></label>
          <p className="auth-hint">验证码将发送到你的校园邮箱，无需提供邮箱密码或“i惠园”密码。</p>
          <button className="auth-primary" disabled={loading || studentId.length < 6} onClick={sendCode}>{loading ? <LoaderCircle className="spin" size={18} /> : <Mail size={18} />}{loading ? '正在发送…' : '发送验证码'}<ArrowRight size={17} /></button>
        </> : <>
          <label className="auth-field"><span>6 位验证码</span><input className="code-input" autoFocus value={code} inputMode="numeric" maxLength={6} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={e => e.key === 'Enter' && !loading && verifyCode()} placeholder="000000" aria-label="邮箱验证码" /></label>
          <div className="code-meta"><span>验证码 10 分钟内有效</span><button disabled={countdown > 0 || loading} onClick={sendCode}>{countdown > 0 ? `${countdown} 秒后可重发` : '重新发送'}</button></div>
          <button className="auth-primary" disabled={loading || code.length !== 6} onClick={verifyCode}>{loading ? <LoaderCircle className="spin" size={18} /> : <ShieldCheck size={18} />}{loading ? '正在验证…' : '完成验证并进入'}<ArrowRight size={17} /></button>
          <button className="auth-back" onClick={() => { setStep('identify'); setCode(''); setError(''); setNotice('') }}><ArrowLeft size={15} />返回修改学号</button>
        </>}

        {error && <div className="auth-feedback error" role="alert">{error}</div>}
        {notice && <div className="auth-feedback success" role="status"><Check size={15} />{notice}</div>}
        <div className="auth-privacy"><ShieldCheck size={15} /><span>认证只用于确认本校身份。不会索取或保存你的校园邮箱密码。</span></div>
        {window.desktopAuth && <button className="auth-back demo-window-button" onClick={() => { void auth.openDemoWindow() }}>双开演示窗口<span>分别登录 A、B 账号，共用本地数据</span></button>}
      </div>
      {!auth && <div className="desktop-warning">身份验证需要在安装后的桌面程序中运行，浏览器预览无法发送邮件。</div>}
    </main>
  </div>
}
