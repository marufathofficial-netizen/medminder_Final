'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { Avatar, useApp, useRun } from '@/lib/ui'

export default function People() {
  const { user } = useApp()
  const [q, setQ] = useState('')
  const [role, setRole] = useState(user.role === 'PATIENT' ? 'DOCTOR' : '')
  const [available, setAvailable] = useState(false)
  const [list, setList] = useState<any[] | null>(null)
  const { run, Msg } = useRun()

  useEffect(() => {
    const t = setTimeout(() => { api(`/people?q=${encodeURIComponent(q)}&role=${role}&available=${available ? 1 : 0}`).then(setList).catch(() => setList([])) }, 250)
    return () => clearTimeout(t)
  }, [q, role, available])

  const connect = (p: any) => run(async () => (await api('/links/connect', { body: { userId: p.id } })).message)

  return (
    <>
      <p className="eyebrow">Directory</p>
      <h1>Find <span className="serif">people.</span></h1>
      <p className="lead">Search doctors by name, specialty or hospital, see who is available now, then message them or connect.</p>
      {Msg}
      <div className="flex flex-wrap gap-2 mb-3 items-center">
        <input className="in" style={{ flex: '1 1 240px', margin: 0 }} placeholder="Search by name, specialty or hospital" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="in" style={{ width: 'auto', margin: 0 }} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Everyone</option><option value="DOCTOR">Doctors</option><option value="CAREGIVER">Caregivers</option><option value="PATIENT">Patients</option>
        </select>
        <label className="flex items-center gap-2" style={{ margin: 0 }}><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /> Available now</label>
      </div>
      {list === null && <p className="muted">Searching...</p>}
      {list && !list.length && <div className="card"><p>No one found. Try a different search. People other than doctors only appear here if they switched on &quot;Show me in Find people&quot; in their settings.</p></div>}
      <div className="people-grid">
        {(list || []).map((p) => (
          <div key={p.id} className="card pcard">
            <div className="top">
              <Avatar u={p} size={52} />
              <div className="min-w-0"><h3>{p.name}</h3><small>{p.role === 'DOCTOR' ? p.specialty || 'Doctor' : p.role.toLowerCase()}</small></div>
            </div>
            <div className="flex flex-wrap gap-1">
              {p.role === 'DOCTOR' && p.verified && <span className="badge badge-ok">Verified doctor</span>}
              {p.available && <span className="badge badge-ok pill-live">Available now</span>}
              {p.linked && <span className="badge badge-info">In your care team</span>}
            </div>
            {p.hospital && <small>{p.hospital}</small>}
            {p.location?.label && <small>Location: {p.location.label}</small>}
            {p.bio && <p className="text-sm" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.bio}</p>}
            <div className="actions">
              <Link href={`/people/${p.id}`} className="btn2" style={{ minHeight: '2.2rem' }}>View</Link>
              <Link href={`/chat?with=${p.id}`} className="btn" style={{ minHeight: '2.2rem' }}>Message</Link>
              {!p.linked && ((user.role === 'PATIENT' && p.role !== 'PATIENT') || (user.role !== 'PATIENT' && p.role === 'PATIENT')) && <button className="btn2" style={{ minHeight: '2.2rem' }} onClick={() => connect(p)}>Connect</button>}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
