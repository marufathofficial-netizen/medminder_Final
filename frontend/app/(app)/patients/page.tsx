'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api, fmt } from '@/lib/api'
import { useApp } from '@/lib/ui'

export default function Patients() {
  const { patients, setPid, user, rev } = useApp()
  const [waiting, setWaiting] = useState<any[]>([])
  const r = useRouter()
  useEffect(() => { if (user.role === 'DOCTOR') api('/prescriptions/pending').then(setWaiting).catch(() => setWaiting([])) }, [rev])
  const open = (id: string) => { setPid(id); r.push('/overview') }
  return (
    <>
      <h1>My patients</h1>
      {waiting.length > 0 && <p className="card bg-yellow-50 border-yellow-500 border-2"><b>{waiting.length}</b> prescription(s) are waiting for your confirmation. <Link className="underline" href="/prescriptions">Review them</Link></p>}
      {!patients.length && <p>No linked patients yet. Accept an invitation under <Link className="underline" href="/care">Care team</Link>, or request access to a patient there.</p>}
      {patients.length > 0 && <table className="card"><thead><tr><th>Patient</th><th>Role</th><th>Allergies</th><th>30-day adherence</th><th>Missed</th><th>Last missed</th><th>Editing</th><th></th></tr></thead><tbody>
        {patients.map((p: any) => (
          <tr key={p.linkId}><td><b>{p.patient.name}</b></td><td>{p.type.toLowerCase()}</td>
            <td className={p.allergyCount ? 'text-red-700 font-bold' : ''}>{p.allergyCount || 'none'}</td>
            <td className={p.adherence?.rate != null && p.adherence.rate < 80 ? 'text-red-700 font-bold' : ''}>{p.adherence ? (p.adherence.rate ?? '-') + '%' : 'not shared'}</td>
            <td>{p.adherence?.missed ?? '-'}</td><td>{p.adherence?.lastMissed ? fmt(p.adherence.lastMissed) : '-'}</td>
            <td>{p.perms.includes('edit') ? 'allowed' : 'view only'}</td>
            <td><button className="btn" onClick={() => open(p.patient.id)}>Open</button></td></tr>
        ))}</tbody></table>}
    </>
  )
}
