import { useEffect, useState } from 'react'
import AuthGate from './components/AuthGate'
import Onboarding from './components/Onboarding'
import GenderGate from './components/GenderGate'
import Dashboard from './components/Dashboard'
import { getDesktopAuth, type UserProfile } from './desktopAuth'
import './App.css'

type AuthState = { status: 'loading' | 'anonymous' | 'authenticated'; token: string; studentId: string }

export default function App() {
  const [authState, setAuthState] = useState<AuthState>({ status: 'loading', token: '', studentId: '' })
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)

  useEffect(() => {
    localStorage.removeItem('tongpin.session')
    setAuthState({ status: 'anonymous', token: '', studentId: '' })
  }, [])

  useEffect(() => {
    if (authState.status !== 'authenticated') return
    setProfileLoading(true)
    getDesktopAuth().getProfile(authState.token).then(result => {
      setProfile(result.profile ?? null)
      setProfileLoading(false)
    })
  }, [authState])

  async function logout() {
    await getDesktopAuth().logout(authState.token)
    localStorage.removeItem('tongpin.session')
    setProfile(null)
    setAuthState({ status: 'anonymous', token: '', studentId: '' })
  }

  if (authState.status === 'loading') return <div className="app-loading"><span className="brand-mark"><span /><span /></span><p>正在安全登录同频校园…</p></div>
  if (authState.status === 'anonymous') return <AuthGate onVerified={(token, studentId) => { localStorage.setItem('tongpin.session', token); setProfile(null); setAuthState({ status: 'authenticated', token, studentId }) }} />
  if (profileLoading) return <div className="app-loading"><span className="brand-mark"><span /><span /></span><p>正在读取你的账号资料…</p></div>
  if (!profile) return <Onboarding token={authState.token} studentId={authState.studentId} onComplete={setProfile} />
  if (!profile.gender) return <GenderGate token={authState.token} profile={profile} onComplete={setProfile} />
  return <Dashboard token={authState.token} profile={profile} onLogout={logout} />
}
