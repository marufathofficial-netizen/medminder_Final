'use client'
import { useEffect, useState } from 'react'
import { api, ymd } from '@/lib/api'
import { AllergyBanner, Badge, useApp, useRun } from '@/lib/ui'

const blank = { medicationId: '', drugName: '', doctorEmail: '', doctorName: '', issuedAt: ymd(new Date()), quantity: '30', refillsTotal: '0', refillsUsed: '0', expiresAt: '', instructions: '', dosage: '' }

export default function Prescriptions() {
  const { pid, can, user, rev, viewingOther, viewing } = useApp()
  const [list, setList] = useState<any[]>([])
  const [meds, setMeds] = useState<any[]>([])
  const [doctors, setDoctors] = useState<any[]>([])
  const [waiting, setWaiting] = useState<any[]>([])
  const [f, setF] = useState<any>(blank)
  const { run, Msg, working } = useRun()
  const base = `/patients/${pid}/prescriptions`
  const isDoc = user.role === 'DOCTOR' && pid !== 'me'
  const load = () => {
    api(base).then(setList).catch(() => setList([]))
    api(`/patients/${pid}/medications`).then(setMeds).catch(() => setMeds([]))
    if (user.role === 'DOCTOR') api('/prescriptions/pending').then(setWaiting).catch(() => setWaiting([]))
    if (pid === 'me') api('/links').then((l) => setDoctors(l.asPatient.filter((x: any) => x.type === 'DOCTOR' && x.status === 'ACTIVE' && x.member))).catch(() => 0)
  }
  useEffect(() => { load() }, [pid, rev])
  useEffect(() => { setF(blank) }, [pid])
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const save = (e: any) => { e.preventDefault(); run(async () => {
    const r = await api(base, { body: { medicationId: f.medicationId || null, drugName: f.drugName || undefined, doctorEmail: isDoc ? undefined : f.doctorEmail || undefined, doctorName: isDoc ? undefined : f.doctorName || undefined, issuedAt: f.issuedAt, quantity: Number(f.quantity), refillsTotal: Number(f.refillsTotal), refillsUsed: Number(f.refillsUsed), expiresAt: f.expiresAt || null, instructions: f.instructions || undefined, dosage: f.dosage || undefined } })
    setF(blank); load()
    return [r.message || 'Prescription saved.', ...(r.warnings || [])].join(' ')
  }) }
  const useRefill = (r: any) => run(async () => { await api(`${base}/${r.id}`, { method: 'PATCH', body: { refillsUsed: r.refillsUsed + 1 } }); load() })
  const decide = (r: any, approve: boolean) => {
    let reason: string | undefined
    if (!approve) { const x = prompt('Reason for rejecting (optional)'); if (x === null) return; reason = x || undefined }
    run(async () => { await api(`/prescriptions/${r.id}/decide`, { body: { approve, reason } }); load(); return approve ? 'Prescription confirmed.' : 'Prescription rejected.' })
  }
  const soon = (r: any) => r.expiresAt && new Date(r.expiresAt).getTime() - Date.now() < 14 * 864e5
  const mayDelete = (r: any) => isDoc ? (r.doctorId === user.id || can('edit')) : (can('edit') && (r.status !== 'ACTIVE' || (r.expiresAt && new Date(r.expiresAt) < new Date())))
  const nameOf = (r: any) => r.medication?.name || r.drugName || 'Prescription'

  return (
    <>
      <h1>{viewingOther ? `${viewing.name}'s prescriptions` : 'Prescriptions & refills'}</h1>
      <AllergyBanner />
      {Msg}
      {user.role === 'DOCTOR' && waiting.length > 0 && (
        <div className="card border-yellow-500 border-2 bg-yellow-50">
          <h2>Waiting for your confirmation</h2>
          <p className="text-sm mb-2">A patient recorded these prescriptions in your name. Confirm only the ones you really issued.</p>
          {waiting.map((r) => (
            <div key={r.id} className="border-t py-2">
              <b>{r.patient?.name}</b>: {r.medicationName || r.drugName} {r.dosage} - qty {r.quantity}, refills {r.refillsTotal}{r.instructions && ` - ${r.instructions}`}
              {r.allergies?.length > 0 && <p className="text-red-700 text-sm">Patient allergies: {r.allergies.map((a: any) => `${a.substance} (${a.severity.toLowerCase()})`).join(', ')}</p>}
              {r.warnings?.map((w: string) => <p key={w} className="text-red-700 font-bold text-sm">{w}</p>)}
              <button className="btn" disabled={working} onClick={() => decide(r, true)}>Confirm - I issued this</button>
              <button className="btnr" disabled={working} onClick={() => decide(r, false)}>Reject - not mine</button>
            </div>
          ))}
        </div>
      )}
      {(isDoc ? can('prescribe') : can('edit')) && (
        <form className="card" onSubmit={save}>
          <h2>{isDoc ? `Write prescription for ${viewing.name}` : 'Record a prescription'}</h2>
          {!isDoc && <p className="text-sm mb-2">Your doctor will receive an email and must confirm it before it becomes active. This keeps prescriptions genuine.</p>}
          <div className="grid md:grid-cols-3 gap-x-3">
            <div><label>Medication from list</label><select className="in" value={f.medicationId} onChange={set('medicationId')}><option value="">(not in list)</option>{meds.map((m) => <option key={m.id} value={m.id}>{m.name} {m.dosage}</option>)}</select></div>
            {!f.medicationId && <div><label>or type medicine name</label><input className="in" required value={f.drugName} onChange={set('drugName')} /></div>}
            <div><label>Dosage (e.g. 500 mg)</label><input className="in" value={f.dosage} onChange={set('dosage')} /></div>
            {!isDoc && <div><label>Doctor&apos;s email</label><input className="in" type="email" required list="docs" value={f.doctorEmail} onChange={(e) => { const v = e.target.value; const d = doctors.find((x) => x.member.email === v); setF({ ...f, doctorEmail: v, ...(d ? { doctorName: d.member.name } : {}) }) }} /><datalist id="docs">{doctors.map((d) => <option key={d.id} value={d.member.email}>{d.member.name}</option>)}</datalist></div>}
            <div><label>Date issued</label><input className="in" type="date" required value={f.issuedAt} onChange={set('issuedAt')} /></div>
            <div><label>Quantity</label><input className="in" type="number" min={0} value={f.quantity} onChange={set('quantity')} /></div>
            <div><label>Refills allowed</label><input className="in" type="number" min={0} value={f.refillsTotal} onChange={set('refillsTotal')} /></div>
            <div><label>Refills already used</label><input className="in" type="number" min={0} value={f.refillsUsed} onChange={set('refillsUsed')} /></div>
            <div><label>Expiry date</label><input className="in" type="date" value={f.expiresAt} onChange={set('expiresAt')} /></div>
            <div className="md:col-span-3"><label>Dosage instructions</label><input className="in" value={f.instructions} onChange={set('instructions')} /></div>
          </div>
          <button className="btn" disabled={working}>{isDoc ? 'Issue prescription' : 'Save and email my doctor'}</button>
        </form>
      )}
      {list.map((r) => (
        <div key={r.id} className="card">
          <div className="flex justify-between"><span><b>{nameOf(r)}</b> {r.dosage} - Dr. {r.doctorName} - issued {new Date(r.issuedAt).toLocaleDateString()}</span>
            {r.status === 'PENDING' ? <span className="px-2 py-0.5 rounded text-sm bg-yellow-200">Awaiting doctor confirmation</span> : r.status === 'REJECTED' ? <Badge s="REJECTED" /> : <span className="px-2 py-0.5 rounded text-sm bg-green-200">Confirmed by doctor</span>}</div>
          <p className="text-sm">Quantity {r.quantity} | Refills {r.refillsUsed}/{r.refillsTotal} {r.expiresAt && <span className={soon(r) ? 'text-red-700 font-bold' : ''}>| Expires {new Date(r.expiresAt).toLocaleDateString()} {soon(r) && '(renew soon)'}</span>}</p>
          {r.instructions && <p className="text-sm">{r.instructions}</p>}
          {r.status === 'REJECTED' && r.rejectReason && <p className="text-sm text-red-700">Reason: {r.rejectReason}</p>}
          <div className="mt-2">
            {r.status === 'PENDING' && user.role === 'DOCTOR' && (r.doctorId === user.id || r.doctorEmail === user.email) && <><button className="btn" disabled={working} onClick={() => decide(r, true)}>Confirm</button><button className="btnr" disabled={working} onClick={() => decide(r, false)}>Reject</button></>}
            {r.status === 'PENDING' && !isDoc && can('edit') && <button className="btn2" disabled={working} onClick={() => run(async () => (await api(`${base}/${r.id}/resend`, { body: {} })).message)}>Email doctor again</button>}
            {(r.status ?? 'ACTIVE') === 'ACTIVE' && can('edit') && r.refillsUsed < r.refillsTotal && !isDoc && <button className="btn2" disabled={working} onClick={() => useRefill(r)}>Mark refill used</button>}
            {mayDelete(r) && <button className="btnr" disabled={working} onClick={() => confirm('Delete this prescription?') && run(async () => { await api(`${base}/${r.id}`, { method: 'DELETE' }); load() })}>Delete</button>}
          </div>
        </div>
      ))}
      {!list.length && <p>No prescriptions recorded.</p>}
    </>
  )
}
