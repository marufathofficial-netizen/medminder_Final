'use client'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { Md, useApp, useRun } from '@/lib/ui'

const VERDICT: any = {
  CONFLICT: ['Conflict found', 'badge-bad'], POSSIBLE: ['Possible conflict', 'badge-warn'],
  NO_MATCH_FOUND: ['No match found', 'badge-ok'], NO_ALLERGIES_ON_FILE: ['No allergies on file', 'badge-info'],
}
const IDEAS = ['What is paracetamol?', 'What are common side effects of ibuprofen?', 'Explain "hypertension" in simple words', 'What should I do if I miss a dose?']

export default function Assistant() {
  const { pid, viewing } = useApp()
  const [cfg, setCfg] = useState<{ ai: boolean; model?: string } | null>(null)
  const [med, setMed] = useState('')
  const [res, setRes] = useState<any>(null)
  const [chat, setChat] = useState<{ role: 'user' | 'assistant'; content: string }[]>([])
  const [text, setText] = useState('')
  const [thinking, setThinking] = useState(false)
  const { run, Msg, working } = useRun()
  const chatRun = useRun()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { api('/assistant/status').then(setCfg).catch(() => setCfg({ ai: false })) }, [])
  const ai = cfg?.ai ?? null
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat.length, thinking])
  // the conversation only lives in this page's memory: switching patient, pressing New chat or leaving the page forgets it
  useEffect(() => { setRes(null); setChat([]) }, [pid])
  const clear = () => { setChat([]); setText(''); chatRun.clear() }

  const check = (e: any) => { e.preventDefault(); run(async () => { setRes(await api('/assistant/allergy-check', { body: { medication: med, patientId: pid } })) }) }
  const ask = (q?: string) => {
    const content = (q ?? text).trim()
    if (!content || thinking) return
    const next = [...chat, { role: 'user' as const, content }]
    setChat(next); setText(''); setThinking(true)
    chatRun.run(async () => {
      try { const r = await api('/assistant/chat', { body: { messages: next.slice(-20) } }); setChat([...next, { role: 'assistant', content: r.reply }]) }
      catch (e) { setChat(chat); setText(content); throw e } // keep the question so it can be sent again
      finally { setThinking(false) }
    })
  }

  return (
    <>
      <p className="eyebrow">Assistant</p>
      <h1>Ask <span className="serif">anything.</span></h1>
      <p className="lead">Check a new medicine against {pid === 'me' ? 'your' : `${viewing?.name || 'the patient'}'s`} allergies, or chat with the assistant about medicines and health topics.</p>

      <form className="card" onSubmit={check}>
        <h2>Check a medicine</h2>
        <p className="muted mb-2">Uses the allergies saved on the Allergies page and official, up-to-date FDA drug label data.</p>
        <div className="flex flex-wrap gap-2"><input className="in" style={{ flex: '1 1 240px', margin: 0 }} required minLength={2} maxLength={80} placeholder="Medicine name, e.g. Augmentin or ibuprofen" value={med} onChange={(e) => setMed(e.target.value)} /><button className="btn" style={{ margin: 0 }} disabled={working}>{working ? 'Checking...' : 'Check'}</button></div>
        {Msg}
        {res && <div className={'verdict ' + res.verdict}>
          <div className="flex items-center gap-2 mb-2"><b>{res.medication}</b><span className={'badge ' + VERDICT[res.verdict][1]}>{VERDICT[res.verdict][0]}</span></div>
          {res.conflicts.map((c: string, i: number) => <p key={i}><b>{c}</b></p>)}
          {res.possible.map((c: string, i: number) => <p key={i}>Possible: {c}.</p>)}
          {res.verdict === 'NO_MATCH_FOUND' && <p>No match with: {res.allergiesChecked.join(', ')}.</p>}
          {res.verdict === 'NO_ALLERGIES_ON_FILE' && <p>There are no allergies saved yet, so nothing could be compared. Add them on the Allergies page.</p>}
          {res.ingredients.length > 0 && <p className="mt-2"><b>Ingredients:</b> {res.ingredients.join(', ')}</p>}
          {res.uses && <p><b>Used for:</b> {res.uses}</p>}
          {res.labelWarnings && <p className="text-sm"><b>Label warnings:</b> {res.labelWarnings.slice(0, 400)}{res.labelWarnings.length > 400 ? '...' : ''}</p>}
          <p className="muted mt-2">Source: {res.source}. {res.reminder}</p>
        </div>}
      </form>

      <div className="card">
        <div className="flex items-center justify-between gap-2"><h2>Chat with the assistant</h2>{chat.length > 0 && <button className="btn2" style={{ margin: 0 }} onClick={clear}>New chat</button>}</div>
        <p className="muted mb-2">Ask general health and medicine questions and follow-ups. The conversation is kept only on this page and forgotten when you press New chat or leave. Please do not type personal details.</p>
        {ai === false && <p className="msg msg-err">The AI assistant is not configured: <b>GEMINI_API_KEY</b> is missing in <b>backend/.env</b>. Create a free key at aistudio.google.com/apikey, add it, and restart the backend. The medicine checker above works without it.</p>}
        <div className="chips">{IDEAS.map((i) => <button key={i} className="btn2" disabled={!ai} onClick={() => ask(i)}>{i}</button>)}</div>
        <div className="card ai-box" style={{ marginBottom: '.6rem' }}>
          <div className="ai-msgs">
            {!chat.length && <div className="chat-empty">Ask about a medicine, a side effect, or a medical term.</div>}
            {chat.map((m, i) => <div key={i} className={'bubble ' + (m.role === 'user' ? 'me' : 'them')}>{m.role === 'user' ? m.content : <Md text={m.content} />}</div>)}
            {thinking && <div className="bubble them"><span className="typing"><i /><i /><i /></span></div>}
            <div ref={end} />
          </div>
          <div className="chat-send">
            <textarea className="in" rows={1} maxLength={1000} disabled={!ai} placeholder="Type your question" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }} />
            <button className="btn" onClick={() => ask()} disabled={!ai || thinking || !text.trim()}>Send</button>
          </div>
        </div>
        {chatRun.Msg}
        <p className="muted">General information only, not medical advice, and it can make mistakes. Ask your doctor or pharmacist before changing any medicine. In an emergency call your local emergency number.</p>
      </div>
    </>
  )
}
