'use client'
import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { api, download, fmt } from '@/lib/api'
import { useApp, useRun } from '@/lib/ui'

const MeasureChart = dynamic(() => import('@/components/measure-chart'), { ssr: false, loading: () => <div className="card h-56 muted">Loading chart...</div> })

export default function Health() {
  const { pid, can, user, rev } = useApp()
  const [tab, setTab] = useState('timeline')
  // data is kept per tab so switching tabs shows the last result instantly (and never the wrong tab's rows) while fresh data loads in the background
  const [store, setStore] = useState<Record<string, any[]>>({})
  const key = `${pid}:${tab}`
  const data: any[] = store[key] || []
  const loading = !(key in store)
  const [meds, setMeds] = useState<any[]>([])
  const [f, setF] = useState<any>({ mood: '3', symptoms: '', notes: '', medicationId: '', type: 'BP', value: '', value2: '', content: '' })
  const { run, Msg } = useRun()
  const base = `/patients/${pid}`
  const path: any = { timeline: 'timeline?days=60', journal: 'journal', measurements: 'measurements', documents: 'documents', notes: 'notes' }
  const load = () => { const k = key; api(`${base}/${path[tab]}`).then((r) => setStore((s) => ({ ...s, [k]: r }))).catch(() => setStore((s) => ({ ...s, [k]: s[k] || [] }))) }
  useEffect(() => { load() }, [pid, tab, rev])
  // the medication list is only needed for the journal form
  useEffect(() => { if (tab === 'journal') api(`${base}/medications`).then(setMeds).catch(() => 0) }, [pid, tab, rev])
  const charts = useMemo(() => ['BP', 'GLUCOSE', 'WEIGHT'].map((t) => ({ t, rows: data.filter((m) => m.type === t).map((m) => ({ d: new Date(m.measuredAt).toLocaleDateString(), v: m.value, v2: m.value2 })).reverse() })).filter((c) => c.rows.length > 1), [data, tab])
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const post = (p: string, body: any) => run(async () => { await api(`${base}/${p}`, { body }); load() })
  const del = (p: string, id: string) => run(async () => { await api(`${base}/${p}/${id}`, { method: 'DELETE' }); load() })
  const upload = (e: any) => { const file = e.target.files?.[0]; if (!file) return; const form = new FormData(); form.append('file', file); run(async () => { await api(`${base}/documents`, { form }); load() }); e.target.value = '' }
  const tabs = ['timeline', 'journal', 'measurements', 'documents', 'notes']

  return (
    <>
      <h1>Health records</h1>
      <div className="mb-3">{tabs.map((t) => <button key={t} className={tab === t ? 'btn' : 'btn2'} onClick={() => setTab(t)}>{t}</button>)}</div>
      {Msg}
      {tab === 'timeline' && data.map((x, i) => <div key={i} className="card py-2"><span className="text-sm">{fmt(x.at)}</span> - <b>{x.kind}</b>: {x.title} <span className="text-gray-600">{x.detail}</span></div>)}
      {tab === 'journal' && <>
        {can('edit') && <form className="card" onSubmit={(e) => { e.preventDefault(); post('journal', { mood: Number(f.mood), symptoms: f.symptoms || undefined, notes: f.notes || undefined, medicationId: f.medicationId || null }) }}>
          <label>Mood (1 = awful, 5 = great)</label><select className="in" value={f.mood} onChange={set('mood')}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
          <label>Symptoms</label><input className="in" value={f.symptoms} onChange={set('symptoms')} />
          <label>Related medication</label><select className="in" value={f.medicationId} onChange={set('medicationId')}><option value="">(none)</option>{meds.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          <label>Notes / side effects</label><input className="in" value={f.notes} onChange={set('notes')} />
          <button className="btn">Add entry</button>
        </form>}
        {data.map((j) => <div key={j.id} className="card py-2">{fmt(j.date)} - mood <b>{j.mood}/5</b> {j.symptoms && `- ${j.symptoms}`} {j.notes && `(${j.notes})`} {can('edit') && <button className="btnr ml-2" onClick={() => del('journal', j.id)}>x</button>}</div>)}
      </>}
      {tab === 'measurements' && <>
        {can('edit') && <form className="card" onSubmit={(e) => { e.preventDefault(); post('measurements', { type: f.type, value: Number(f.value), value2: f.type === 'BP' ? Number(f.value2) : undefined }) }}>
          <label>Type</label><select className="in" value={f.type} onChange={set('type')}><option value="BP">Blood pressure</option><option value="GLUCOSE">Glucose</option><option value="WEIGHT">Weight</option></select>
          <label>{f.type === 'BP' ? 'Systolic' : 'Value'}</label><input className="in" type="number" step="any" required value={f.value} onChange={set('value')} />
          {f.type === 'BP' && <><label>Diastolic</label><input className="in" type="number" step="any" required value={f.value2} onChange={set('value2')} /></>}
          <button className="btn">Record</button>
        </form>}
        {tab === 'measurements' && charts.map((c) => <MeasureChart key={c.t} type={c.t} rows={c.rows} />)}
        {data.map((m) => <div key={m.id} className="card py-2">{fmt(m.measuredAt)} - <b>{m.type}</b> {m.value}{m.value2 != null && '/' + m.value2} {m.unit} {can('edit') && <button className="btnr ml-2" onClick={() => del('measurements', m.id)}>x</button>}</div>)}
      </>}
      {tab === 'documents' && <>
        {can('edit') && <div className="card"><label>Upload report or prescription (PDF/PNG/JPG, max 10 MB)</label><input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={upload} /></div>}
        {data.map((d) => <div key={d.id} className="card py-2">{d.filename} <span className="text-sm">({fmt(d.uploadedAt)})</span> <button className="btn2 ml-2" onClick={() => run(() => download(`${base}/documents/${d.id}/file`, d.filename))}>Download</button>{can('edit') && <button className="btnr" onClick={() => del('documents', d.id)}>Delete</button>}</div>)}
      </>}
      {tab === 'notes' && <>
        {user.role === 'DOCTOR' && pid !== 'me' && <form className="card" onSubmit={(e) => { e.preventDefault(); post('notes', { content: f.content }); setF({ ...f, content: '' }) }}><label>Note / recommendation for the patient</label><textarea className="in" rows={3} required value={f.content} onChange={set('content')} /><button className="btn">Send note</button></form>}
        {data.map((n) => <div key={n.id} className="card py-2"><b>Dr. {n.doctorName}</b> <span className="text-sm">{fmt(n.createdAt)}</span><p>{n.content}</p></div>)}
      </>}
      {loading && <p className="muted">Loading...</p>}
      {!loading && !data.length && <p>Nothing here yet.</p>}
    </>
  )
}
