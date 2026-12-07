'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useRun } from '@/lib/ui'

export default function Verify() {
  const [email, setEmail] = useState('')
  const [help, setHelp] = useState({ name: '', email: '', message: '' })
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [checking, setChecking] = useState(false)
  const resend = useRun()
  const ask = useRun()
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('token')
    if (!t) return
    setChecking(true)
    api('/auth/verify', { body: { token: t } }).then((r) => setResult({ ok: true, text: r.message })).catch((e) => setResult({ ok: false, text: e.message })).finally(() => setChecking(false))
  }, [])
  return (
    <main className="w-full">
      <p className="eyebrow">Verification</p>
      <h1>Verify your <span className="serif">email.</span></h1>
      {checking && <p className="muted">Checking your link...</p>}
      {result && <div className="card"><p className={'msg ' + (result.ok ? 'msg-ok' : 'msg-err')}>{result.text}</p>{result.ok && <Link className="btn" href="/login">Go to login</Link>}</div>}
      {!result?.ok && <>
        <form className="card" onSubmit={(e) => { e.preventDefault(); resend.run(async () => (await api('/auth/resend', { body: { email } })).message) }}>
          <h2>Need a new link?</h2>
          <input className="in" type="email" required placeholder="Your email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {resend.Msg}
          <button className="btn" disabled={resend.working}>{resend.working ? 'Sending...' : 'Resend verification email'}</button>
        </form>
        <form className="card" onSubmit={(e) => { e.preventDefault(); ask.run(async () => (await api('/auth/help', { body: { name: help.name, email: help.email, message: help.message || undefined } })).message) }}>
          <h2>Still no email?</h2>
          <p className="muted mb-2">Check your spam folder first. If nothing arrives, tell the administrator. After reviewing your details they can verify your account by hand.</p>
          <label>Full name</label><input className="in" required minLength={2} value={help.name} onChange={(e) => setHelp({ ...help, name: e.target.value })} />
          <label>Email you registered with</label><input className="in" type="email" required value={help.email} onChange={(e) => setHelp({ ...help, email: e.target.value })} />
          <label>Message (optional)</label><textarea className="in" rows={2} maxLength={500} value={help.message} onChange={(e) => setHelp({ ...help, message: e.target.value })} />
          {ask.Msg}
          <button className="btn2" disabled={ask.working}>Ask the administrator to verify me</button>
        </form>
      </>}
      <p className="text-sm"><Link className="underline" href="/login">Go to login</Link></p>
    </main>
  )
}
