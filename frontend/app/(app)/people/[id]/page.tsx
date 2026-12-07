'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { api } from '@/lib/api'
import { Avatar, useApp, useRun } from '@/lib/ui'
import { dirUrl, embedUrl, mapsUrl } from '@/lib/maps'

export default function Person() {
  const { id } = useParams() as { id: string }
  const { user } = useApp()
  const [p, setP] = useState<any>(null)
  const [missing, setMissing] = useState(false)
  const [when, setWhen] = useState('')
  const [reason, setReason] = useState('')
  const { run, Msg } = useRun()
  useEffect(() => { api('/people/' + id).then(setP).catch(() => setMissing(true)) }, [id])
  if (missing) return <><h1>Not found</h1><p>This person is not available. <Link className="underline" href="/people">Back to Find people</Link></p></>
  if (!p) return <p className="muted">Loading...</p>
  const isDoc = p.role === 'DOCTOR'
  const canConnect = !p.linked && ((user.role === 'PATIENT' && p.role !== 'PATIENT') || (user.role !== 'PATIENT' && user.role !== 'ADMIN' && p.role === 'PATIENT'))
  return (
    <>
      <p className="eyebrow"><Link href="/people" className="underline">Find people</Link></p>
      <div className="card">
        <div className="photo-row" style={{ marginBottom: '.6rem' }}>
          <Avatar u={p} size={88} />
          <div>
            <h1 style={{ marginBottom: '.3rem' }}>{p.name}</h1>
            <div className="flex flex-wrap gap-1">
              <span className="badge badge-info">{p.role.charAt(0) + p.role.slice(1).toLowerCase()}</span>
              {isDoc && p.verified && <span className="badge badge-ok">Verified by MedMinder admin</span>}
              {p.available && <span className="badge badge-ok pill-live">Available now</span>}
              {p.linked && <span className="badge badge-info">In your care team</span>}
            </div>
          </div>
        </div>
        {isDoc && <dl className="kv">
          <dt>Specialty</dt><dd>{p.specialty || '-'}</dd>
          <dt>Hospital / clinic</dt><dd>{p.hospital || '-'}</dd>
          <dt>Licensed by</dt><dd>{p.licenseAuthority || '-'}</dd>
          <dt>Certificate</dt><dd>{p.hasCertificate ? 'On file with the admin' : 'Not uploaded'}</dd>
          {p.availableNote && <><dt>Availability</dt><dd>{p.availableNote}</dd></>}
        </dl>}
        {p.bio && <p className="mb-3">{p.bio}</p>}
        {Msg}
        <Link href={`/chat?with=${p.id}`} className="btn">Message</Link>
        {canConnect && <button className="btn2" onClick={() => run(async () => (await api('/links/connect', { body: { userId: p.id } })).message)}>{user.role === 'PATIENT' ? 'Invite to my care team' : 'Request access'}</button>}
      </div>

      {p.location && <div className="card">
        <h2>Location</h2>
        {p.location.label && <p className="mb-2">{p.location.label}</p>}
        <iframe className="map-frame" title="Map" loading="lazy" src={embedUrl(p.location)} />
        <div className="mt-3"><a className="btn2" href={mapsUrl(p.location)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a><a className="btn2" href={dirUrl(p.location)} target="_blank" rel="noopener noreferrer">Get directions</a></div>
      </div>}

      {isDoc && user.role === 'PATIENT' && <form className="card" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/appointments', { body: { doctorId: p.id, startsAt: new Date(when).toISOString(), reason: reason || undefined } }); setWhen(''); setReason(''); return 'Request sent. The doctor will confirm or decline, and you will see it in your Calendar.' }) }}>
        <h2>Book an appointment</h2>
        <label>Date and time</label><input className="in" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
        <label>Reason (optional)</label><input className="in" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Review of my blood pressure tablets" />
        <button className="btn">Request appointment</button>
      </form>}
    </>
  )
}
