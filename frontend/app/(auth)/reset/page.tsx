'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { useRun } from '@/lib/ui'
import { PasswordField, passwordOk } from '@/lib/password'

export default function Reset() {
  const router = useRouter()
  const [token, setToken] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showC, setShowC] = useState(false)
  const [done, setDone] = useState(false)
  const { run, Msg, working } = useRun()
  useEffect(() => { setToken(new URLSearchParams(location.search).get('token') || '') }, [])
  const mismatch = confirm.length > 0 && confirm !== password
  const submit = (e: any) => {
    e.preventDefault()
    run(async () => {
      if (!passwordOk(password)) throw new Error('Your password does not meet all the rules.')
      if (password !== confirm) throw new Error('The two passwords do not match.')
      await api('/auth/reset', { body: { token, password } })
      setDone(true)
      setTimeout(() => router.push('/login'), 2500)
    })
  }
  if (token === null) return <main className="w-full" />
  return (
    <main className="w-full">
      <p className="eyebrow">Reset</p>
      <h1>Choose a new <span className="serif">password.</span></h1>
      {!token ? (
        <div className="card"><p className="msg msg-err">This reset link is incomplete. Please open the link from your email again, or request a new one.</p><Link className="btn" href="/forgot">Request a new link</Link></div>
      ) : done ? (
        <div className="card"><p className="msg msg-ok">Your password was changed successfully. Taking you to the login page...</p><Link className="btn" href="/login">Log in now</Link></div>
      ) : (
        <form className="card" onSubmit={submit}>
          <PasswordField label="New password" value={password} onChange={setPassword} />
          <label>Confirm password</label>
          <input className="in" type={showC ? 'text' : 'password'} required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {mismatch && <p className="msg msg-err">The two passwords do not match.</p>}
          {confirm && !mismatch && <p className="text-sm mb-2">✔ Passwords match</p>}
          <button type="button" className="btn2" onClick={() => setShowC(!showC)}>{showC ? 'Hide password' : 'Show password'}</button>
          {Msg}
          <div className="mt-2"><button className="btn" disabled={working || !passwordOk(password) || password !== confirm}>{working ? 'Saving...' : 'Update password'}</button></div>
        </form>
      )}
      <p className="text-sm"><Link className="underline" href="/login">Back to login</Link></p>
    </main>
  )
}
