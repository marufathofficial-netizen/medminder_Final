'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, fmt } from '@/lib/api'
import { AllergyBanner, Badge, useApp, useRun } from '@/lib/ui'

export default function Overview() {
  const { pid, can, rev, viewingOther, viewing, reloadUser } = useApp()
  const [o, setO] = useState<any>(null)
  const [f, setF] = useState<any>(null)
  const { run, Msg, working } = useRun()
  const load = () => api(`/patients/${pid}/overview`).then((d) => { setO(d); setF((cur: any) => cur || toForm(d.profile)) }).catch(() => setO(null))
  const toForm = (p: any) => ({ name: p.name || '', age: p.age ?? '', conditions: (p.conditions || []).join(', '), phone: p.phone ?? '', emergencyName: p.emergencyName ?? '', emergencyPhone: p.emergencyPhone ?? '' })
  useEffect(() => { setF(null) }, [pid])
  useEffect(() => { load() }, [pid, rev])
  if (!o) return <p>Loading...</p>
  const p = o.profile
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const nul = (s: any) => (s === '' || s == null ? null : s)
  const save = (e: any) => { e.preventDefault(); run(async () => {
    await api(`/patients/${pid}/profile`, { method: 'PATCH', body: { name: f.name, age: f.age === '' ? null : Number(f.age), conditions: String(f.conditions).split(',').map((x) => x.trim()).filter(Boolean), phone: nul(f.phone), emergencyName: nul(f.emergencyName), emergencyPhone: nul(f.emergencyPhone) } })
    setF(null); await load(); await reloadUser(); return 'Details saved and shared with the care team.'
  }) }
  return (
    <>
      <h1>{viewingOther ? `${viewing.name} - overview` : 'My overview'}</h1>
      <AllergyBanner />
      {Msg}
      <div className="grid md:grid-cols-2 gap-x-4">
        <div className="card">
          <h2>Patient</h2>
          <p><b>{p.name}</b>{p.age != null && `, age ${p.age}`}</p>
          {p.shareProfile === false && <p className="text-sm">The patient keeps further details private.</p>}
          {p.conditions?.length > 0 && <p className="text-sm">Conditions: {p.conditions.join(', ')}</p>}
          {p.phone && <p className="text-sm">Phone: {p.phone}</p>}
          {p.emergencyName && <p className="text-sm">Emergency contact: {p.emergencyName} {p.emergencyPhone}</p>}
        </div>
        <div className="card">
          <h2>Taking now ({o.meds.filter((m: any) => m.status === 'ACTIVE').length})</h2>
          {o.meds.map((m: any) => <p key={m.id} className="text-sm"><b>{m.name}</b> {m.dosage} - {m.schedule.type === 'ASNEEDED' ? 'as needed' : (m.schedule.times || []).join(', ')} {m.status === 'PAUSED' && <Badge s="PAUSED" />}</p>)}
          {!o.meds.length && <p className="text-sm">No medications{o.perms.includes('meds') ? ' yet' : ' shared with you'}.</p>}
          <Link className="underline text-sm" href="/meds">Open medications</Link>
        </div>
        <div className="card">
          <h2>Recent doses</h2>
          {o.recent.map((d: any) => <p key={d.id} className="text-sm">{fmt(d.scheduledAt)} - {d.medication.name} <Badge s={d.status} />{d.sideEffects && ` (${d.sideEffects})`}</p>)}
          {!o.recent.length && <p className="text-sm">{o.perms.includes('adherence') ? 'Nothing logged yet.' : 'Dose history is not shared with you.'}</p>}
        </div>
        <div className="card">
          <h2>Up next</h2>
          {o.upcoming.map((d: any) => <p key={d.id} className="text-sm">{fmt(d.scheduledAt)} - {d.medication.name} {d.medication.dosage}</p>)}
          {!o.upcoming.length && <p className="text-sm">No upcoming doses.</p>}
        </div>
      </div>
      <div className="card">
        <h2>Prescriptions</h2>
        {o.prescriptions.map((r: any) => <p key={r.id} className="text-sm">{r.medication?.name || r.drugName} - Dr. {r.doctorName} - {new Date(r.issuedAt).toLocaleDateString()} {r.status === 'PENDING' ? <span className="bg-yellow-200 px-1 rounded">awaiting doctor</span> : r.status === 'REJECTED' ? <Badge s="REJECTED" /> : <span className="bg-green-200 px-1 rounded">confirmed</span>}</p>)}
        {!o.prescriptions.length && <p className="text-sm">None yet.</p>}
        <Link className="underline text-sm" href="/prescriptions">Open prescriptions</Link>
      </div>
      {can('edit') && f && (
        <form className="card" onSubmit={save}>
          <h2>{viewingOther ? 'Update their details' : 'Update my details'}</h2>
          <div className="grid md:grid-cols-3 gap-x-3">
            <div><label>Name</label><input className="in" required value={f.name} onChange={set('name')} /></div>
            <div><label>Age</label><input className="in" type="number" min={0} value={f.age} onChange={set('age')} /></div>
            <div><label>Conditions (comma separated)</label><input className="in" value={f.conditions} onChange={set('conditions')} /></div>
            <div><label>Phone</label><input className="in" value={f.phone} onChange={set('phone')} /></div>
            <div><label>Emergency contact</label><input className="in" value={f.emergencyName} onChange={set('emergencyName')} /></div>
            <div><label>Emergency phone</label><input className="in" value={f.emergencyPhone} onChange={set('emergencyPhone')} /></div>
          </div>
          <button className="btn" disabled={working}>Save details</button>
        </form>
      )}
    </>
  )
}
