'use client'
import { useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useRun } from '@/lib/ui'

export default function Forgot() {
  const [f, setF] = useState({ name: '', email: '' })
  const [sent, setSent] = useState(false)
  const { run, Msg, working } = useRun()
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  return (
    <main className="w-full">
      <p className="eyebrow">Account recovery</p>
      <h1>Forgot your <span className="serif">password?</span></h1>
      <p className="lead">Enter the email you registered with and your full name. If they match an account, we email you a link to choose a new password.</p>
      <form className="card" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api('/auth/forgot', { body: { email: f.email.trim(), name: f.name.trim() } }); setSent(true); return r.message }) }}>
        <label>Full name (as you registered)</label>
        <input className="in" required minLength={2} autoComplete="name" value={f.name} onChange={set('name')} />
        <label>Registered email</label>
        <input className="in" type="email" required autoComplete="email" value={f.email} onChange={set('email')} />
        {Msg}
        <button className="btn" disabled={working}>{working ? 'Sending...' : sent ? 'Send again' : 'Send reset link'}</button>
      </form>
      <p className="text-sm flex flex-wrap gap-x-5 gap-y-1"><Link className="underline" href="/login">Back to login</Link><Link className="underline" href="/verify">I never confirmed my email</Link></p>
    </main>
  )
}
