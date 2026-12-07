'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, fmtT, ymd } from '@/lib/api'
import { Badge, useApp, useRun } from '@/lib/ui'

type View = 'month' | 'week' | 'day' | 'agenda'
const VIEWS: View[] = ['month', 'week', 'day', 'agenda']
const COLORS = ['blue', 'green', 'yellow', 'red', 'gray']
const HOUR = 44 // px per hour in week/day views
const sod = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const mins = (d: Date) => d.getHours() * 60 + d.getMinutes()

export default function Calendar() {
  const { user, pid, rev, can } = useApp()
  const [view, setView] = useState<View>('month')
  const [anchor, setAnchor] = useState(new Date())
  const [sel, setSel] = useState(sod(new Date()))
  const [data, setData] = useState<{ doses: any[]; notes: any[]; appointments: any[] }>({ doses: [], notes: [], appointments: [] })
  const [form, setForm] = useState({ title: '', body: '', color: 'blue' })
  const [editing, setEditing] = useState<string | null>(null)
  const [appts, setAppts] = useState<any[]>([])
  const { run, Msg } = useRun()
  const scroller = useRef<HTMLDivElement>(null)
  const canEdit = pid === 'me' || can('edit')

  // the visible range of days
  const days = useMemo(() => {
    const a = sod(anchor)
    if (view === 'day') return [a]
    if (view === 'week') { const s = addDays(a, -a.getDay()); return Array.from({ length: 7 }, (_, i) => addDays(s, i)) }
    if (view === 'agenda') return Array.from({ length: 30 }, (_, i) => addDays(a, i))
    const f = new Date(a.getFullYear(), a.getMonth(), 1); const s = addDays(f, -f.getDay())
    return Array.from({ length: 42 }, (_, i) => addDays(s, i))
  }, [view, anchor.toDateString()])

  const load = () => {
    const to = new Date(days[days.length - 1]); to.setHours(23, 59, 59, 999)
    api(`/patients/${pid}/calendar?from=${days[0].toISOString()}&to=${to.toISOString()}`).then(setData).catch(() => setData({ doses: [], notes: [], appointments: [] }))
  }
  const loadAppts = () => { api('/appointments').then((l: any[]) => setAppts(l.filter((a) => ['REQUESTED', 'CONFIRMED'].includes(a.status)))).catch(() => setAppts([])) }
  useEffect(load, [pid, view, anchor.toDateString(), rev])
  useEffect(loadAppts, [rev])
  useEffect(() => { if (scroller.current && (view === 'week' || view === 'day')) scroller.current.scrollTop = 7 * HOUR - 10 }, [view])

  // everything as one list of events
  const events = useMemo(() => {
    const out: any[] = []
    for (const d of data.doses) { const s = new Date(d.scheduledAt); out.push({ id: 'd' + d.id, kind: 'dose', start: s, day: ymd(s), cls: d.status, label: `${fmtT(s)} ${d.medication?.name || ''}`, raw: d }) }
    for (const a of data.appointments) { const s = new Date(a.startsAt); const who = a.doctorId === user.id ? a.patientName : 'Dr ' + a.doctorName; out.push({ id: 'a' + a.id, kind: 'appt', start: s, day: ymd(s), cls: 'appt ' + a.status, label: `${fmtT(s)} ${who || 'Appointment'}`, raw: a }) }
    for (const n of data.notes) out.push({ id: 'n' + n.id, kind: 'note', start: null, day: n.date, cls: n.color || 'blue', label: n.title, raw: n })
    return out
  }, [data, user.id])
  const byDay = (d: Date) => events.filter((e) => e.day === ymd(d))

  const move = (dir: number) => {
    const a = new Date(anchor)
    if (view === 'month') a.setMonth(a.getMonth() + dir); else a.setDate(a.getDate() + dir * (view === 'week' ? 7 : view === 'day' ? 1 : 30))
    setAnchor(a); if (view === 'day') setSel(sod(a))
  }
  const today = () => { const n = new Date(); setAnchor(n); setSel(sod(n)) }
  const pick = (d: Date) => { setSel(sod(d)); if (view === 'day') setAnchor(d) }
  const title = view === 'month' ? anchor.toLocaleDateString([], { month: 'long', year: 'numeric' })
    : view === 'day' ? anchor.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : view === 'week' ? `${days[0].toLocaleDateString([], { month: 'short', day: 'numeric' })} - ${days[6].toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`
    : 'Next 30 days'

  const saveNote = (e: any) => {
    e.preventDefault()
    run(async () => {
      if (editing) await api(`/patients/${pid}/calendar/notes/${editing}`, { method: 'PATCH', body: { title: form.title, body: form.body || null, color: form.color } })
      else await api(`/patients/${pid}/calendar/notes`, { body: { date: ymd(sel), title: form.title, body: form.body || undefined, color: form.color } })
      setForm({ title: '', body: '', color: 'blue' }); setEditing(null); load()
    })
  }
  const delNote = (n: any) => confirm('Delete this note?') && run(async () => { await api(`/patients/${pid}/calendar/notes/${n.id}`, { method: 'DELETE' }); load() })
  const answer = (a: any, status: string) => run(async () => { await api('/appointments/' + a.id, { method: 'PATCH', body: { status } }); load(); loadAppts() })

  // week / day: place events on the hour grid side by side when they overlap
  const placed = (d: Date) => {
    const evs = byDay(d).filter((e) => e.start).map((e) => ({ ...e, s: mins(e.start) })).sort((a, b) => a.s - b.s)
    const out: any[] = []; let cluster: any[] = []; let end = -1
    const flush = () => {
      const lanes: number[] = []
      for (const e of cluster) { let l = lanes.findIndex((x) => x <= e.s); if (l < 0) { l = lanes.length; lanes.push(0) } lanes[l] = e.s + 30; e.lane = l }
      for (const e of cluster) { e.n = lanes.length; out.push(e) }
      cluster = []
    }
    for (const e of evs) { if (cluster.length && e.s >= end) flush(); cluster.push(e); end = Math.max(end, e.s + 30) }
    if (cluster.length) flush()
    return out
  }

  const selEvents = byDay(sel)
  const todayKey = ymd(new Date())

  return (
    <>
      <p className="eyebrow">Schedule</p>
      <h1>Calendar<span className="serif">.</span></h1>
      {Msg}
      {appts.length > 0 && <div className="card">
        <h2>My appointments</h2>
        {appts.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-t border-gray-200 first:border-0">
            <div><b>{new Date(a.startsAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b> - {a.doctorId === user.id ? 'with ' + (a.patient?.name || 'patient') : 'with Dr ' + (a.doctor?.name || '')} <Badge s={a.status === 'REQUESTED' ? 'PENDING' : 'ACTIVE'} />{a.reason && <div className="muted">{a.reason}</div>}</div>
            <div className="row-actions">
              {a.doctorId === user.id && a.status === 'REQUESTED' && <><button className="btn" onClick={() => answer(a, 'CONFIRMED')}>Confirm</button><button className="btn2" onClick={() => answer(a, 'DECLINED')}>Decline</button></>}
              <button className="btn2" onClick={() => confirm('Cancel this appointment?') && answer(a, 'CANCELLED')}>Cancel</button>
            </div>
          </div>
        ))}
      </div>}
      <div className="cal-bar">
        <button className="btn" onClick={today}>Today</button>
        <button className="btn2" onClick={() => move(-1)} aria-label="Previous">&lt;</button>
        <button className="btn2" onClick={() => move(1)} aria-label="Next">&gt;</button>
        <span className="title">{title}</span>
        <div className="tabs" style={{ margin: '0 0 0 auto' }}>{VIEWS.map((v) => <button key={v} className={'tab' + (view === v ? ' active' : '')} onClick={() => setView(v)}>{v.charAt(0).toUpperCase() + v.slice(1)}</button>)}</div>
      </div>

      <div className="cal-main with-side">
        <div>
          {view === 'month' && <div className="cal-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
            {days.map((d) => {
              const list = byDay(d)
              return (
                <button key={d.toISOString()} className={'cal-cell' + (d.getMonth() !== anchor.getMonth() ? ' out' : '') + (ymd(d) === ymd(sel) ? ' sel' : '')} onClick={() => pick(d)}>
                  <span className={'cal-num' + (ymd(d) === todayKey ? ' today' : '')}>{d.getDate()}</span>
                  {list.slice(0, 3).map((e) => <span key={e.id} className={'ev ' + e.cls}>{e.label}</span>)}
                  {list.length > 3 && <span className="more">+{list.length - 3} more</span>}
                </button>
              )
            })}
          </div>}

          {(view === 'week' || view === 'day') && <div className={'week' + (view === 'day' ? ' day' : '')}>
            <div className="head" style={{ cursor: 'default' }} />
            {days.map((d) => <div key={d.toISOString()} className="head" onClick={() => pick(d)} style={ymd(d) === ymd(sel) ? { background: '#fff' } : undefined}>{d.toLocaleDateString([], { weekday: 'short' })}<b className={ymd(d) === todayKey ? 'cal-num today' : ''} style={{ display: 'inline-grid', placeItems: 'center', width: '2rem', height: '2rem', borderRadius: '50%' }}>{d.getDate()}</b></div>)}
            <div className="gutter" style={{ borderBottom: '1px solid var(--line)' }} />
            {days.map((d) => <div key={'n' + d.toISOString()} className="allday" onClick={() => pick(d)}>{byDay(d).filter((e) => !e.start).map((e) => <span key={e.id} className={'ev ' + e.cls}>{e.label}</span>)}</div>)}
            <div style={{ gridColumn: '1 / -1', maxHeight: 560, overflowY: 'auto', display: 'grid', gridTemplateColumns: view === 'day' ? '3rem minmax(0,1fr)' : '3rem repeat(7, minmax(0, 1fr))' }} ref={scroller}>
              <div className="gutter" style={{ height: 24 * HOUR }}>{Array.from({ length: 23 }, (_, i) => <span key={i} style={{ top: (i + 1) * HOUR }}>{((i + 1) % 12 || 12) + ((i + 1) < 12 ? ' am' : ' pm')}</span>)}</div>
              {days.map((d) => (
                <div key={d.toISOString()} className="col" style={{ height: 24 * HOUR }} onClick={() => pick(d)}>
                  {Array.from({ length: 24 }, (_, i) => <div key={i} className="hl" style={{ top: i * HOUR }} />)}
                  {placed(d).map((e) => <span key={e.id} className={'ev ' + e.cls} title={e.label} style={{ top: (e.s / 60) * HOUR, height: 20, left: `calc(${(e.lane / e.n) * 100}% + 2px)`, right: 'auto', width: `calc(${100 / e.n}% - 4px)` }}>{e.label}</span>)}
                </div>
              ))}
            </div>
          </div>}

          {view === 'agenda' && <div className="card">
            {days.map((d) => { const l = byDay(d); if (!l.length) return null; return (
              <div key={d.toISOString()} className="agenda-day">
                <h3 style={{ cursor: 'pointer' }} onClick={() => pick(d)}>{d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}{ymd(d) === todayKey && ' (today)'}</h3>
                {l.map((e) => <div key={e.id} className="agenda-row"><time>{e.start ? fmtT(e.start) : 'All day'}</time><span className={'ev ' + e.cls} style={{ width: 'auto', whiteSpace: 'normal' }}>{e.kind === 'dose' ? `${e.raw.medication?.name} ${e.raw.medication?.dosage || ''} - ${e.raw.status.toLowerCase()}` : e.label.replace(/^\d{1,2}:\d\d\s?(AM|PM)?\s/i, '')}</span></div>)}
              </div>
            ) })}
            {!events.length && <p className="muted">Nothing scheduled in the next 30 days.</p>}
          </div>}

          <div className="legend"><span className="ev TAKEN">Taken</span><span className="ev PENDING">Upcoming</span><span className="ev MISSED">Missed</span><span className="ev SKIPPED">Skipped</span><span className="ev appt">Appointment</span><span className="ev gray">Note</span></div>
        </div>

        <div className="card daypanel">
          <h2>{sel.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <p className="muted mb-2">{ymd(sel) === todayKey ? 'Today' : sel.getFullYear()}</p>

          {selEvents.filter((e) => e.kind === 'appt').map((e) => (
            <div key={e.id} className="noteitem" style={{ background: '#fff' }}>
              <b>{fmtT(e.start)} - {e.raw.doctorId === user.id ? 'Appointment with ' + (e.raw.patientName || 'patient') : 'Appointment with Dr ' + e.raw.doctorName}</b>
              <span className="muted">{e.raw.reason || 'No reason given'} </span><Badge s={e.raw.status === 'REQUESTED' ? 'PENDING' : 'ACTIVE'} />
              <div className="mt-2">
                {e.raw.doctorId === user.id && e.raw.status === 'REQUESTED' && <><button className="btn" style={{ minHeight: '2rem', fontSize: '.8rem' }} onClick={() => answer(e.raw, 'CONFIRMED')}>Confirm</button><button className="btn2" style={{ minHeight: '2rem', fontSize: '.8rem' }} onClick={() => answer(e.raw, 'DECLINED')}>Decline</button></>}
                {(e.raw.patientId === user.id || e.raw.doctorId === user.id) && <button className="btn2" style={{ minHeight: '2rem', fontSize: '.8rem' }} onClick={() => confirm('Cancel this appointment?') && answer(e.raw, 'CANCELLED')}>Cancel</button>}
              </div>
            </div>
          ))}

          {selEvents.filter((e) => e.kind === 'dose').map((e) => <div key={e.id} className="agenda-row"><time>{fmtT(e.start)}</time><span style={{ flex: 1 }}>{e.raw.medication?.name} <span className="muted">{e.raw.medication?.dosage}</span></span><Badge s={e.raw.status} /></div>)}

          {selEvents.filter((e) => e.kind === 'note').length > 0 && <h2 className="mt-3">Notes</h2>}
          {selEvents.filter((e) => e.kind === 'note').map((e) => (
            <div key={e.id} className={'noteitem ev ' + e.cls} style={{ whiteSpace: 'normal' }}>
              <b>{e.raw.title}</b>{e.raw.body && <span>{e.raw.body}</span>}
              {canEdit && <div className="mt-1"><button className="underline text-xs" onClick={() => { setEditing(e.raw.id); setForm({ title: e.raw.title, body: e.raw.body || '', color: e.raw.color || 'blue' }) }}>Edit</button> <button className="underline text-xs" onClick={() => delNote(e.raw)}>Delete</button></div>}
            </div>
          ))}
          {!selEvents.length && <p className="muted mb-2">Nothing on this day.</p>}

          {canEdit && <form onSubmit={saveNote} className="mt-3">
            <h2>{editing ? 'Edit note' : 'Add a note'}</h2>
            <input className="in" required maxLength={120} placeholder="Title, e.g. Doctor visit at 5pm" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <textarea className="in" rows={3} maxLength={2000} placeholder="Details (optional)" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            <div className="swatches">{COLORS.map((c) => <button type="button" key={c} aria-label={c} className={'swatch ' + c + (form.color === c ? ' on' : '')} onClick={() => setForm({ ...form, color: c })} />)}</div>
            <button className="btn">{editing ? 'Save note' : 'Add note'}</button>{editing && <button type="button" className="btn2" onClick={() => { setEditing(null); setForm({ title: '', body: '', color: 'blue' }) }}>Cancel</button>}
          </form>}
        </div>
      </div>
    </>
  )
}
