'use client'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
export const AppCtx = createContext<any>(null)
export const useApp = () => useContext(AppCtx)
/** run(fn): executes fn, captures errors into `Err` banner. A second call while one is running is ignored (stops double-click problems). */
export function useRun() {
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [working, setWorking] = useState(false)
  const busy = useRef(false)
  const run = async (fn: () => Promise<any>) => {
    if (busy.current) return
    busy.current = true; setWorking(true)
    try { setErr(''); setMsg(''); const r = await fn(); if (typeof r === 'string') setMsg(r) } catch (e: any) { setErr(e.message) }
    finally { busy.current = false; setWorking(false) }
  }
  const Msg = <>{err && <p className="msg msg-err">{err}</p>}{msg && <p className="msg msg-ok">{msg}</p>}</>
  const clear = () => { setErr(''); setMsg('') }
  return { run, Msg, setErr, working, clear }
}
export const Badge = ({ s }: { s: string }) => {
  const c: any = { TAKEN: 'badge-ok', ACTIVE: 'badge-ok', MISSED: 'badge-bad', SUSPENDED: 'badge-bad', REJECTED: 'badge-bad', SEVERE: 'badge-bad', SKIPPED: 'badge-warn', PAUSED: 'badge-warn', MILD: 'badge-warn', MODERATE: 'badge-orange', PENDING: 'badge-info', STOPPED: 'badge-mute', DEACTIVATED: 'badge-mute' }
  return <span className={`badge ${c[s] || 'badge-mute'}`}>{s}</span>
}
/** Allergies of the patient being viewed, shown on every screen where a drug could be chosen. Reloads live. */
export function AllergyBanner() {
  const { pid, rev } = useApp()
  const [list, setList] = useState<any[] | null>(null)
  useEffect(() => { api(`/patients/${pid}/allergies`).then(setList).catch(() => setList(null)) }, [pid, rev])
  if (!list) return null
  if (!list.length) return <p className="card card-flat text-sm">No allergies recorded. <Link className="underline" href="/allergies">Allergies</Link></p>
  return (
    <div className="card alert-card">
      <b>Allergies:</b>{' '}
      {list.map((a, i) => <span key={a.id}>{i > 0 && ', '}<b>{a.substance}</b>{a.reaction ? ` (${a.reaction})` : ''} <Badge s={a.severity} /></span>)}{' '}
      <Link className="underline text-sm" href="/allergies">details</Link>
    </div>
  )
}

export const initialsOf = (n: string) => (n || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
/** Profile picture, or the person's initials when they have none. */
export const Avatar = ({ u, size = 36 }: { u: any; size?: number }) =>
  u?.avatar
    ? <img src={u.avatar} alt="" className="avatar-img" style={{ width: size, height: size }} />
    : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initialsOf(u?.name || '')}</span>

/** Very small markdown renderer for assistant answers: **bold**, [links](/people/x), bullets and paragraphs. */
export function Md({ text }: { text: string }) {
  const inline = (s: string, k: string) => {
    const out: any[] = []
    const re = /(\*\*[^*]+\*\*|\[[^\]]+\]\((?:\/[^)\s]*|https?:\/\/[^)\s]+)\))/g
    let last = 0, m: RegExpExecArray | null, i = 0
    while ((m = re.exec(s))) {
      if (m.index > last) out.push(s.slice(last, m.index))
      const t = m[0]
      if (t.startsWith('**')) out.push(<b key={k + i++}>{t.slice(2, -2)}</b>)
      else {
        const [, label, href] = /\[([^\]]+)\]\(([^)]+)\)/.exec(t)!
        out.push(href.startsWith('/') ? <Link key={k + i++} className="underline" href={href}>{label}</Link> : <a key={k + i++} className="underline" href={href} target="_blank" rel="noopener noreferrer">{label}</a>)
      }
      last = m.index + t.length
    }
    if (last < s.length) out.push(s.slice(last))
    return out
  }
  const blocks = text.split(/\n{2,}/)
  return <>{blocks.map((b, bi) => {
    const lines = b.split('\n')
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) return <ul key={bi} className="list-disc">{lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*[-*•]\s+/, ''), bi + '-' + li)}</li>)}</ul>
    return <p key={bi} style={{ marginBottom: '.5rem' }}>{lines.map((l, li) => <span key={li}>{li > 0 && <br />}{inline(l, bi + '-' + li)}</span>)}</p>
  })}</>
}
