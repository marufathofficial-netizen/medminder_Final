'use client'
import { useState } from 'react'
import { api } from '@/lib/api'
import { resizeImage } from '@/lib/image'
import { embedUrl, dirUrl, mapsUrl } from '@/lib/maps'
import { Avatar, useApp, useRun } from '@/lib/ui'

const patch = (body: any) => api('/users/me', { method: 'PATCH', body })

/** Profile picture: pick a photo, it is shrunk in the browser and saved. */
export function PhotoCard() {
  const { user, reloadUser } = useApp()
  const { run, Msg } = useRun()
  const pick = (e: any) => {
    const f: File | undefined = e.target.files?.[0]
    e.target.value = ''
    if (f) run(async () => { await patch({ avatar: await resizeImage(f, 256, 0.82, true) }); await reloadUser(); return 'Photo updated' })
  }
  return (
    <div className="card">
      <h2>Profile picture</h2>
      <div className="photo-row">
        <Avatar u={user} size={84} />
        <div>
          <label className="btn2" style={{ cursor: 'pointer', margin: '0 .5rem .35rem 0', display: 'inline-flex' }}>Choose a photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} style={{ display: 'none' }} /></label>
          {user.avatar && <button className="btn2" onClick={() => run(async () => { await patch({ avatar: null }); await reloadUser(); return 'Photo removed' })}>Remove</button>}
          <p className="muted">PNG, JPG or WebP. Other people see it in chat, the directory and your care team.</p>
        </div>
      </div>
      {Msg}
    </div>
  )
}

/** Who can find me. Doctors are listed once approved; everyone else is hidden unless they switch this on. */
export function VisibilityCard() {
  const { user, reloadUser } = useApp()
  const { run, Msg } = useRun()
  const isDoc = user.role === 'DOCTOR'
  const on = isDoc ? user.discoverable !== false : user.discoverable === true
  return (
    <div className="card">
      <h2>Find people</h2>
      <label style={{ margin: 0 }}><input type="checkbox" checked={on} onChange={(e) => run(async () => { await patch({ discoverable: e.target.checked }); await reloadUser() })} /> {isDoc ? 'Show me in the doctor directory' : 'Show me in Find people so others can message me'}</label>
      <p className="muted">Your email and phone number are never shown in the directory.</p>
      {Msg}
    </div>
  )
}

/** My location: an address and/or my current position, and who may see it. Opens in Google Maps. */
export function LocationEditor() {
  const { user, reloadUser } = useApp()
  const { run, Msg } = useRun()
  const [label, setLabel] = useState<string>(user.locationLabel || '')
  const [share, setShare] = useState<string>(user.locationShare || 'NONE')
  const has = user.locationLabel || (user.lat != null && user.lng != null)
  const me = { label: user.locationLabel, lat: user.lat, lng: user.lng }
  const save = () => run(async () => { await patch({ locationLabel: label.trim() || null, locationShare: share }); await reloadUser(); return 'Location saved' })
  const here = () => run(async () => {
    if (!navigator.geolocation) throw new Error('This browser cannot share its location.')
    const pos: GeolocationPosition = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, () => no(new Error('Location permission was denied.')), { enableHighAccuracy: true, timeout: 12000 }))
    const lat = Math.round(pos.coords.latitude * 1e5) / 1e5, lng = Math.round(pos.coords.longitude * 1e5) / 1e5
    const nl = label.trim() || 'My current location'
    setLabel(nl)
    await patch({ lat, lng, locationLabel: nl, locationShare: share }); await reloadUser(); return 'Current position saved'
  })
  const clear = () => run(async () => { await patch({ lat: null, lng: null, locationLabel: null, locationShare: 'NONE' }); setLabel(''); setShare('NONE'); await reloadUser(); return 'Location removed' })
  return (
    <div className="card">
      <h2>My location</h2>
      <label>Address or place name</label>
      <input className="in" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Dhanmondi 27, Dhaka" />
      <label>Who can see it</label>
      <select className="in" value={share} onChange={(e) => setShare(e.target.value)}>
        <option value="NONE">Only me</option><option value="TEAM">My care team (linked doctors and caregivers)</option><option value="ALL">Everyone who finds me in the directory</option>
      </select>
      <button className="btn" onClick={save}>Save location</button><button className="btn2" onClick={here}>Use my current position</button>{has && <button className="btn2" onClick={clear}>Remove</button>}
      {Msg}
      {has && <>
        <iframe className="map-frame mt-3" title="My location" loading="lazy" src={embedUrl(me)} />
        <div className="mt-2"><a className="btn2" href={mapsUrl(me)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a></div>
      </>}
    </div>
  )
}

/** Doctors: professional details shown in the directory, availability, optional certificate picture. */
export function DoctorCard() {
  const { user, reloadUser } = useApp()
  const { run, Msg } = useRun()
  const [f, setF] = useState({ specialty: user.specialty || '', hospital: user.hospital || '', bio: user.bio || '', availableNote: user.availableNote || '' })
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const cert = (e: any) => {
    const file: File | undefined = e.target.files?.[0]
    e.target.value = ''
    if (file) run(async () => { await patch({ certificate: await resizeImage(file, 1100, 0.75) }); await reloadUser(); return 'Certificate picture saved (only the admin can see it)' })
  }
  return (
    <div className="card">
      <h2>Doctor profile</h2>
      <p className="muted mb-2">License {user.licenseNumber || '-'} issued by {user.licenseAuthority || '-'} (checked by the admin).</p>
      <label><input type="checkbox" checked={!!user.available} onChange={(e) => run(async () => { await patch({ available: e.target.checked }); await reloadUser() })} /> I am available now (patients can see a green &quot;Available now&quot; badge)</label>
      <div className="grid md:grid-cols-2 gap-x-3">
        <div><label>Specialty</label><input className="in" value={f.specialty} onChange={set('specialty')} /></div>
        <div><label>Hospital or clinic</label><input className="in" value={f.hospital} onChange={set('hospital')} /></div>
        <div className="md:col-span-2"><label>Availability note (optional)</label><input className="in" maxLength={120} value={f.availableNote} onChange={set('availableNote')} placeholder="e.g. Sun-Thu, 5pm to 9pm" /></div>
        <div className="md:col-span-2"><label>About you</label><textarea className="in" rows={3} maxLength={600} value={f.bio} onChange={set('bio')} /></div>
      </div>
      <button className="btn" onClick={() => run(async () => { await patch({ specialty: f.specialty.trim() || 'General', hospital: f.hospital.trim() || '-', bio: f.bio.trim() || null, availableNote: f.availableNote.trim() || null }); await reloadUser(); return 'Doctor profile saved' })}>Save doctor profile</button>
      <h2 className="mt-3">Certificate picture (optional)</h2>
      <p className="muted mb-2">{user.hasCertificate ? 'A certificate picture is on file. Only the admin can view it.' : 'Not uploaded yet. Optional for now.'}</p>
      <label className="btn2" style={{ cursor: 'pointer', display: 'inline-flex', margin: '0 .5rem .35rem 0' }}>{user.hasCertificate ? 'Replace picture' : 'Upload picture'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={cert} style={{ display: 'none' }} /></label>
      {user.hasCertificate && <button className="btn2" onClick={() => run(async () => { await patch({ certificate: null }); await reloadUser(); return 'Certificate removed' })}>Remove</button>}
      {Msg}
    </div>
  )
}
