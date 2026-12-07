'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { Badge, useRun } from '@/lib/ui'

/** Opened from the email sent to a doctor: confirm or reject a prescription a patient recorded in their name. */
export default function RxVerify() {
  const [r, setR] = useState<any>(null)
  const [done, setDone] = useState('')
  const { run, Msg, working } = useRun()
  const token = () => new URLSearchParams(location.search).get('token') || ''
  useEffect(() => { run(async () => { setR(await api(`/prescriptions/verify/${token()}`)) }) }, [])
  const decide = (approve: boolean) => {
    let reason: string | undefined
    if (!approve) { const x = prompt('Reason for rejecting (optional)'); if (x === null) return; reason = x || undefined }
    run(async () => { await api(`/prescriptions/verify/${token()}`, { body: { approve, reason } }); setDone(approve ? 'Confirmed. The prescription is now active for the patient and their caregivers.' : 'Rejected. The patient has been told it was not issued by you.') })
  }
  return (
    <>
      <h1>Confirm prescription</h1>
      {Msg}
      {done && <p className="text-green-700 my-2">{done}</p>}
      {r && !done && (
        <div className="card">
          <p><b>{r.patient?.name}</b> ({r.patient?.email}) recorded this prescription in your name:</p>
          <p className="my-2 text-lg"><b>{r.medicationName || r.drugName}</b> {r.dosage}</p>
          <p className="text-sm">Quantity {r.quantity} | Refills {r.refillsTotal} | Issued {new Date(r.issuedAt).toLocaleDateString()}{r.expiresAt && ` | Expires ${new Date(r.expiresAt).toLocaleDateString()}`}</p>
          {r.instructions && <p className="text-sm">Instructions: {r.instructions}</p>}
          <div className="my-3 p-2 bg-red-50 border border-red-300 rounded">
            <b>Patient allergies:</b> {r.allergies.length ? r.allergies.map((a: any) => <span key={a.id} className="mr-2">{a.substance}{a.reaction && ` (${a.reaction})`} <Badge s={a.severity} /></span>) : 'none recorded'}
            {r.warnings?.map((w: string) => <p key={w} className="text-red-700 font-bold">{w}</p>)}
          </div>
          <button className="btn" disabled={working} onClick={() => decide(true)}>Confirm - I issued this</button>
          <button className="btnr" disabled={working} onClick={() => decide(false)}>Reject - this is not mine</button>
        </div>
      )}
      <Link className="underline" href="/patients">My patients</Link>
    </>
  )
}
