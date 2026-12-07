'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { api, fmtT } from '@/lib/api'
import { Avatar, useApp, useRun } from '@/lib/ui'

const label = (o: any) => (o?.role === 'ADMIN' ? 'Admin' : o?.name || 'Unknown')
const sub = (o: any) => (o?.role === 'ADMIN' ? 'MedMinder support' : o?.role === 'DOCTOR' ? o.specialty || 'Doctor' : (o?.role || '').toLowerCase())

export default function Chat() {
  const { user, chatRev, rev, setChatUnread } = useApp()
  const [convs, setConvs] = useState<any[]>([])
  const [active, setActive] = useState<any>(null)
  const [msgs, setMsgs] = useState<any[]>([])
  const [text, setText] = useState('')
  const { run, Msg } = useRun()
  const bottom = useRef<HTMLDivElement>(null)
  const activeId = useRef<string | null>(null)
  activeId.current = active?.id || null

  const loadConvs = async () => {
    const l = await api('/chat/conversations')
    setConvs(l); setChatUnread(l.reduce((n: number, c: any) => n + c.unread, 0))
    setActive((prev: any) => (prev ? l.find((x: any) => x.id === prev.id) || prev : prev))
    return l
  }
  const loadMsgs = async (id: string) => {
    const m = await api(`/chat/${id}/messages?take=60`)
    if (activeId.current === id) setMsgs(m)
    if (m.length && m[m.length - 1].senderId !== user.id) { api(`/chat/${id}/read`, { body: {} }).then(() => loadConvs()).catch(() => null) }
  }
  const openConv = async (c: any) => { setActive(c); setMsgs([]); await loadMsgs(c.id) }

  // first load; ?with=<userId> starts a chat with that person, ?support=1 opens the admin support chat
  useEffect(() => {
    (async () => {
      const l = await loadConvs()
      const q = new URLSearchParams(location.search)
      try {
        if (q.get('with')) { const c = await api('/chat/start', { body: { userId: q.get('with') } }); await loadConvs(); await openConv(c) }
        else if (q.get('support')) { const c = await api('/chat/support', { body: {} }); await loadConvs(); await openConv(c) }
        else if (l.length && window.innerWidth > 800) await openConv(l[0])
      } catch (e: any) { run(async () => { throw e }) }
    })()
  }, [])
  // live: a new message arrived (socket) or the safety refresh ticked
  useEffect(() => { loadConvs().catch(() => null); if (activeId.current) loadMsgs(activeId.current).catch(() => null) }, [chatRev, rev])
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, active?.id])

  const send = () => {
    const body = text.trim()
    if (!body || !active) return
    run(async () => { const m = await api(`/chat/${active.id}/messages`, { body: { body } }); setText(''); setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x, m])); loadConvs() })
  }
  const ask = () => run(async () => { const c = await api('/chat/support', { body: {} }); await loadConvs(); await openConv(c) })
  const block = () => run(async () => { await api(`/chat/block/${active.other.id}`, { method: active.blocked ? 'DELETE' : 'POST' }); await loadConvs(); return active.blocked ? 'Unblocked' : 'Blocked. They can no longer message you.' })

  return (
    <>
      <p className="eyebrow">Messages</p>
      <h1>Chat<span className="serif">.</span></h1>
      {Msg}
      {user.role !== 'ADMIN' && <p className="text-sm mb-3 flex flex-wrap items-center gap-2"><button className="btn2" style={{ margin: 0 }} onClick={ask}>Ask the admin</button><span className="muted">Message your doctors and caregivers here, or find new people under <Link className="underline" href="/people">Find people</Link>.</span></p>}
      <div className={'chat' + (active ? ' open' : '')}>
        <div className="card chat-list">
          <div className="scroll">
            {convs.map((c) => (
              <button key={c.id} className={'chat-item' + (active?.id === c.id ? ' active' : '')} onClick={() => openConv(c)}>
                <Avatar u={c.other} size={40} />
                <div className="meta"><b>{label(c.other)}</b><span>{c.lastText || 'No messages yet'}</span></div>
                {c.unread > 0 && <span className="side-count">{c.unread}</span>}
              </button>
            ))}
            {!convs.length && <p className="chat-empty">No conversations yet.</p>}
          </div>
        </div>
        <div className="card chat-thread">
          {!active ? <div className="chat-empty">Pick a conversation, or start one from Find people.</div> : <>
            <div className="chat-head">
              <button className="btn2 back-btn" style={{ margin: 0 }} onClick={() => setActive(null)}>Back</button>
              <Avatar u={active.other} size={40} />
              <div className="min-w-0 flex-1"><b className="block truncate">{label(active.other)}</b><span className="muted">{sub(active.other)}</span></div>
              {active.other?.role !== 'ADMIN' && <>
                <Link className="btn2" style={{ margin: 0, minHeight: '2rem', padding: '0 .9rem', fontSize: '.8rem' }} href={`/people/${active.other?.id}`}>Profile</Link>
                {user.role !== 'ADMIN' && <button className="btn2" style={{ margin: 0, minHeight: '2rem', padding: '0 .9rem', fontSize: '.8rem' }} onClick={block}>{active.blocked ? 'Unblock' : 'Block'}</button>}
              </>}
            </div>
            <div className="chat-msgs">
              {msgs.map((m) => <div key={m.id} className={'bubble ' + (m.senderId === user.id ? 'me' : 'them')}>{m.body}<time>{fmtT(m.createdAt)}</time></div>)}
              {!msgs.length && <div className="chat-empty">Say hello.</div>}
              <div ref={bottom} />
            </div>
            <div className="chat-send">
              <textarea className="in" rows={1} maxLength={2000} placeholder="Write a message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
              <button className="btn" onClick={send} disabled={!text.trim()}>Send</button>
            </div>
          </>}
        </div>
      </div>
    </>
  )
}
