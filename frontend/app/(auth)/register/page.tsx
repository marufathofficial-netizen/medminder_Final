'use client'
import { useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { useRun } from '@/lib/ui'
import { PasswordField, passwordOk } from '@/lib/password'
import { resizeImage } from '@/lib/image'

export default function Register() {
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'PATIENT', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, licenseNumber: '', licenseAuthority: '', specialty: '', hospital: '' })
  const [cert, setCert] = useState('')
  const [certName, setCertName] = useState('')
  const { run, Msg } = useRun()
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  return (
    <main className="w-full">
      <p className="eyebrow">Get started</p>
      <h1>Create your <span className="serif">account.</span></h1>
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (!passwordOk(f.password)) return run(async () => { throw new Error('Your password does not meet all the rules listed below the password box.') }); run(async () => (await api('/auth/register', { body: f.role === 'DOCTOR' ? { ...f, certificate: cert || undefined } : { name: f.name, email: f.email, password: f.password, role: f.role, timezone: f.timezone } })).message) }}>
        <label>Full name</label><input className="in" required value={f.name} onChange={set('name')} />
        <label>Email</label><input className="in" type="email" required value={f.email} onChange={set('email')} />
        <PasswordField value={f.password} onChange={(v) => setF({ ...f, password: v })} />
        <label>I am a</label>
        <select className="in" value={f.role} onChange={set('role')}><option value="PATIENT">Patient</option><option value="CAREGIVER">Caregiver / family member</option><option value="DOCTOR">Doctor / healthcare provider</option></select>
        {f.role === 'DOCTOR' && <>
          <p className="msg" style={{ background: '#F6EDCB', border: '1px solid #E8D58F' }}>Doctor applications are checked by the MedMinder admin. You can log in once your application is approved, and we will email you.</p>
          <label>Medical license number</label><input className="in" required value={f.licenseNumber} onChange={set('licenseNumber')} />
          <label>Issuing medical council or authority</label><input className="in" required value={f.licenseAuthority} onChange={set('licenseAuthority')} placeholder="e.g. Bangladesh Medical and Dental Council" />
          <label>Specialty</label><input className="in" required value={f.specialty} onChange={set('specialty')} placeholder="e.g. Cardiology" />
          <label>Hospital or clinic</label><input className="in" required value={f.hospital} onChange={set('hospital')} />
          <label>Certificate picture (optional for now)</label>
          <label className="btn2" style={{ cursor: 'pointer', display: 'inline-flex', margin: '0 0 .7rem 0' }}>{certName || 'Choose a picture'}<input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={async (e: any) => { const file: File | undefined = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setCert(await resizeImage(file, 1100, 0.75)); setCertName(file.name) } catch (x: any) { setCert(''); setCertName(''); alert(x.message) } }} /></label>
        </>}
        <label>Timezone</label><input className="in" value={f.timezone} onChange={set('timezone')} />
        {Msg}
        <button className="btn" type="submit">Create account</button>
      </form>
      <p className="text-sm"><Link className="underline" href="/login">Back to login</Link></p>
    </main>
  )
}
