'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { dirUrl, embedUrl, mapsUrl } from '@/lib/maps'
import { Avatar, useApp } from '@/lib/ui'
import { LocationEditor } from '@/components/profile-extras'

export default function MapPage() {
  const { user, rev } = useApp()
  const [people, setPeople] = useState<any[]>([])
  const [sel, setSel] = useState<string>('me')
  useEffect(() => { api('/people/map').then(setPeople).catch(() => setPeople([])) }, [rev])

  const mine = user.locationLabel || (user.lat != null && user.lng != null) ? { label: user.locationLabel, lat: user.lat, lng: user.lng } : null
  const chosen = sel === 'me' ? mine : people.find((p) => p.id === sel)?.location || null
  const chosenPerson = sel === 'me' ? user : people.find((p) => p.id === sel)

  return (
    <>
      <p className="eyebrow">Locations</p>
      <h1>Map<span className="serif">.</span></h1>
      <p className="lead">See where your care team and doctors are, opened straight in Google Maps. Locations only appear when people choose to share them.</p>
      <div className="map-layout">
        <div className="card">
          {chosen ? <>
            <div className="flex items-center gap-3 mb-3"><Avatar u={chosenPerson} size={40} /><div><b>{sel === 'me' ? 'Me' : chosenPerson?.name}</b><div className="muted">{chosen.label || 'Shared position'}</div></div></div>
            <iframe className="map-frame" title="Map" src={embedUrl(chosen)} loading="lazy" />
            <div className="mt-3"><a className="btn" href={mapsUrl(chosen)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a><a className="btn2" href={dirUrl(chosen)} target="_blank" rel="noopener noreferrer">Get directions</a>
              {sel !== 'me' && <Link className="btn2" href={`/chat?with=${sel}`}>Message</Link>}</div>
          </> : <p>{mine ? '' : 'You have not added your location yet. Add it below, then choose who can see it.'}</p>}
        </div>
        <div className="card">
          <h2>Shared with you</h2>
          <button className={'loc-row' + (sel === 'me' ? ' on' : '')} onClick={() => setSel('me')} disabled={!mine}><Avatar u={user} size={36} /><div><b>Me</b><div className="muted">{mine ? mine.label || 'Saved position' : 'Not set'}</div></div></button>
          {people.map((p) => (
            <button key={p.id} className={'loc-row' + (sel === p.id ? ' on' : '')} onClick={() => setSel(p.id)}>
              <Avatar u={p} size={36} /><div><b>{p.name}</b><div className="muted">{p.role === 'DOCTOR' ? p.specialty || 'Doctor' : p.role.toLowerCase()} · {p.location?.label || 'Shared position'}</div></div>
            </button>
          ))}
          {!people.length && <p className="muted mt-2">No one is sharing a location with you yet. People can share theirs from their profile settings.</p>}
        </div>
      </div>
      <div className="mt-4"><LocationEditor /></div>
    </>
  )
}
