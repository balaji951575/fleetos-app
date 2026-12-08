import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    setMessage(error ? error.message : 'Signed in. Loading your workspace…')
  }
  async function signUp() {
    if (!email || !password) { setMessage('Enter your email and password first.'); return }
    setBusy(true); setMessage('')
    const { error } = await supabase.auth.signUp({ email, password })
    setBusy(false)
    setMessage(error ? error.message : 'Account request submitted. Check your email if confirmation is enabled. Ask your company administrator to assign your workspace access.')
  }
  return <main className="auth-wrap"><form className="auth-card" onSubmit={signIn}>
    <div className="brand-mark">FLEET<span>OS</span></div>
    <p className="eyebrow">TRANSPORT MANAGEMENT PLATFORM</p>
    <h1>Welcome back</h1><p className="muted">Sign in to your company workspace.</p>
    <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email" /></label>
    <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password" /></label>
    <button className="primary full" disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}</button>
    <button type="button" className="text-button" onClick={signUp} disabled={busy}>Create an account</button>
    {message && <div className="notice">{message}</div>}
  </form></main>
}
