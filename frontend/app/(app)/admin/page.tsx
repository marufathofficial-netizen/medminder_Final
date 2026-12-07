'use client'
import { useEffect, useState } from 'react'
import { api, download, fmt } from '@/lib/api'
import { Avatar, Badge, useApp, useRun } from '@/lib/ui'

const TABS = ['overview', 'users', 'messages', 'activity', 'system', 'library'] as const
const ROLE_CLS: any = { PATIENT: 'badge-info', CAREGIVER: 'badge-ok', DOCTOR: 'badge-orange', ADMIN: 'badge-mute' }
const day = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const initials = (n: string) => (n || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
const Role = ({ r, a }: { r: string; a?: string }) => <><span className={`badge ${ROLE_CLS[r] || 'badge-mute'}`}>{r.charAt(0) + r.slice(1).toLowerCase()}</span>{r === 'DOCTOR' && a && a !== 'APPROVED' && <span className={`badge ml-1 ${a === 'PENDING' ? 'badge-warn' : 'badge-bad'}`}>{a === 'PENDING' ? 'Awaiting approval' : 'Not approved'}</span>}</>
const AUD: [string, string][] = [['ALL', 'Everyone'], ['PATIENT', 'All patients'], ['CAREGIVER', 'All caregivers'], ['DOCTOR', 'All doctors'], ['USERS', 'Specific people']]

export default function Admin() {
  const { user, bump } = useApp()
  const [tab, setTab] = useState<(typeof TABS)[number]>('overview')
  const [users, setUsers] = useState<any[]>([])
  const [stats, setStats] = useState<any>(null)
  const [logs, setLogs] = useState<any[]>([])
  const [lib, setLib] = useState<any[]>([])
  const [history, setHistory] = useState<any[]>([])
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [approval, setApproval] = useState('')
  const [verified, setVerified] = useState('')
  const [mail, setMail] = useState<any>(null)
  const [pending, setPending] = useState<any[]>([])
  const [detail, setDetail] = useState<any>(null)
  const [cert, setCert] = useState<string | null>(null)
  const [to, setTo] = useState<any[]>([]) // recipients picked for "specific people"
  const [msg, setMsg] = useState({ audience: 'ALL', title: '', body: '' })
  const [find, setFind] = useState('')
  const [found, setFound] = useState<any[]>([])
  const [m, setM] = useState({ name: '', description: '', form: '', commonDosage: '' })
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void } | null>(null)
  const requestConfirmation = (message: string, action: () => void) => setConfirmation({ message, action })
  const { run, Msg } = useRun()

  const qs = `q=${encodeURIComponent(q)}&role=${role}&status=${status}&approval=${approval}&verified=${verified}`
  const loadUsers = () => api(`/admin/users?${qs}`).then(setUsers)
  const load = () => {
    if (tab === 'overview') { api('/admin/stats').then(setStats); api('/admin/users').then(setUsers); api('/admin/users?role=DOCTOR&approval=PENDING').then(setPending) }
    if (tab === 'users') loadUsers()
    if (tab === 'messages') api('/admin/messages').then(setHistory)
    if (tab === 'activity') api('/admin/logs').then(setLogs)
    if (tab === 'system') { api('/admin/stats').then(setStats); api('/admin/mail').then(setMail).catch(() => null) }
    if (tab === 'library') api('/library').then(setLib)
  }
  useEffect(() => { load() }, [tab, role, status, approval, verified])
  useEffect(() => { if (tab === 'messages' && msg.audience === 'USERS' && find.trim().length > 1) api('/admin/users?q=' + encodeURIComponent(find)).then((r) => setFound(r.filter((u: any) => u.role !== 'ADMIN').slice(0, 6))); else setFound([]) }, [find, tab, msg.audience])
  if (user.role !== 'ADMIN') return <p>Admins only.</p>

  const act = (id: string, a: string) => run(async () => { const r = await api(`/admin/users/${id}/${a}`, { body: {} }); if (a === 'reject-registration') setDetail(null); else if (detail?.id === id) setDetail(await api('/admin/users/' + id)); loadUsers(); if (tab === 'overview') load(); bump(); return r?.message || (a === 'reject-registration' ? 'Registration rejected and removed.' : undefined) })
  const rejectReg = (u: any) => requestConfirmation(`Reject the registration of ${u.name} (${u.email})? The unverified account is deleted and they can register again.`, () => act(u.id, 'reject-registration'))
  const decide = (u: any, ok: boolean) => { if (ok) act(u.id, 'approve-doctor'); else requestConfirmation(`Reject ${u.name}? They will be removed from every patient's care team.`, () => act(u.id, 'reject-doctor')) }
  const exportCsv = () => run(async () => { await download(`/admin/export/users?${qs}`, `medminder-users-${new Date().toISOString().slice(0, 10)}.csv`); return 'CSV downloaded.' })
  const open = async (id: string) => { setCert(null); setDetail(await api('/admin/users/' + id)) }
  const messageTo = (u: any) => { setTo([u]); setMsg({ ...msg, audience: 'USERS' }); setDetail(null); setTab('messages') }
  const count = (a: string) => !stats ? '' : a === 'ALL' ? stats.users - 1 : a === 'PATIENT' ? stats.patients : a === 'CAREGIVER' ? stats.caregivers : a === 'DOCTOR' ? stats.doctors : to.length
  const send = (e: any) => {
    e.preventDefault()
    const n = msg.audience === 'USERS' ? to.length : null
    if (msg.audience === 'USERS' && !n) return run(async () => { throw new Error('Pick at least one recipient.') })
    const who = AUD.find(([k]) => k === msg.audience)![1].toLowerCase()
    requestConfirmation(
      n ? `Send this message to ${n} user(s)?` : `Send this message to ${who}?`,
      () => {
        run(async () => {
          const r = await api('/admin/messages', { body: { ...msg, userIds: msg.audience === 'USERS' ? to.map((u) => u.id) : undefined } })
          setMsg({ ...msg, title: '', body: '' }); setTo([]); api('/admin/messages').then(setHistory)
          return `Message sent to ${r.sent} user(s).`
        })
      }
    )
  }

  const tile = (label: string, v: any) => <div className="stat" key={label}><b>{v ?? '-'}</b><span>{label}</span></div>
  const sys = (s: number) => s > 86400 ? Math.floor(s / 86400) + ' d ' + Math.floor((s % 86400) / 3600) + ' h' : s > 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' m' : Math.floor(s / 60) + ' m'

  return (
    <>
      <p className="eyebrow">Administration</p>
      <h1>Admin <span className="serif">panel.</span></h1>
      <div className="tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" className={'tab' + (tab === t ? ' active' : '')} onClick={() => { setTab(t); setDetail(null) }}>{t.charAt(0).toUpperCase() + t.slice(1)}</button>)}</div>
      {Msg}

      {tab === 'overview' && stats && <>
        <div className="stat-grid">
          {tile('Awaiting approval', stats.pendingDoctors)}{tile('Total users', stats.users - 1)}{tile('Patients', stats.patients)}{tile('Caregivers', stats.caregivers)}{tile('Doctors', stats.doctors)}
          {tile('New (7 days)', stats.newUsers7d)}{tile('Unverified', stats.unverified)}{tile('Suspended', stats.suspended)}{tile('Active medications', stats.activeMedications)}
          {tile('Doses (24 h)', stats.dosesLast24h)}{tile('Missed (24 h)', stats.missedLast24h)}
        </div>
        {stats.unverified > 0 && <div className="card flex flex-wrap items-center justify-between gap-3">
          <div><h2 style={{ margin: 0 }}>{stats.unverified} account(s) not email-verified</h2><p className="muted">Most people verify themselves. If someone could not get the email, review their details and verify them by hand.</p></div>
          <button className="btn2" style={{ margin: 0 }} onClick={() => { setVerified('no'); setTab('users') }}>Review</button>
        </div>}
        {pending.length > 0 && <div className="card">
          <h2>Doctors awaiting approval</h2>
          <p className="text-sm text-gray-600 mb-2">Doctors cannot be linked to patients until you approve them.</p>
          {pending.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-2 border-t border-gray-200 first:border-0">
              <div className="person"><span className="avatar">{initials(u.name)}</span><div className="min-w-0"><div className="text-sm font-medium truncate">{u.name}</div><small>{u.email} · {u.emailVerified ? 'email verified' : 'email not verified'} · joined {day(u.createdAt)}</small><small>{u.specialty || '-'} · {u.hospital || '-'} · license {u.licenseNumber || '-'} ({u.licenseAuthority || '-'}){u.hasCertificate ? ' · certificate attached' : ''}</small></div></div>
              <div className="row-actions"><button className="btn2" onClick={() => open(u.id)}>View</button><button className="btn" onClick={() => decide(u, true)}>Approve</button><button className="btnr" onClick={() => decide(u, false)}>Reject</button></div>
            </div>
          ))}
        </div>}
        <div className="card">
          <div className="flex justify-between items-center"><h2>Newest accounts</h2><button className="btn2" style={{ margin: 0 }} onClick={() => setTab('users')}>See all</button></div>
          {users.filter((u) => u.role !== 'ADMIN').slice(0, 6).map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 py-2 border-t border-gray-200 first:border-0">
              <div className="person"><span className="avatar">{initials(u.name)}</span><div className="min-w-0"><div className="text-sm font-medium truncate">{u.name}</div><small>{u.email}</small></div></div>
              <div className="flex items-center gap-3"><Role r={u.role} a={u.doctorApproval} /><span className="text-xs text-gray-600 hidden sm:inline">{day(u.createdAt)}</span></div>
            </div>
          ))}
          {!users.length && <p className="text-sm">No accounts yet.</p>}
        </div>
      </>}

      {tab === 'users' && <>
        <form className="flex flex-wrap gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); loadUsers() }}>
          <input className="in" style={{ flex: '1 1 220px', margin: 0 }} placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="in" style={{ width: 'auto', margin: 0 }} value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option><option value="PATIENT">Patients</option><option value="CAREGIVER">Caregivers</option><option value="DOCTOR">Doctors</option></select>
          <select className="in" style={{ width: 'auto', margin: 0 }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></select>
          <select className="in" style={{ width: 'auto', margin: 0 }} value={approval} onChange={(e) => setApproval(e.target.value)}><option value="">Any doctor approval</option><option value="PENDING">Doctors: awaiting approval</option><option value="APPROVED">Doctors: approved</option><option value="REJECTED">Doctors: rejected</option></select>
          <select className="in" style={{ width: 'auto', margin: 0 }} value={verified} onChange={(e) => setVerified(e.target.value)}><option value="">Any email status</option><option value="no">Email not verified</option></select>
          <button className="btn" style={{ margin: 0 }}>Search</button>
          <button type="button" className="btn2" style={{ margin: 0 }} onClick={exportCsv}>Export CSV</button>
        </form>
        <div className="card table-wrap"><table><thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Joined</th><th>Verified</th><th></th></tr></thead><tbody>
          {users.filter((u) => u.role !== 'ADMIN').map((u) => (
            <tr key={u.id}>
              <td><div className="person"><span className="avatar">{initials(u.name)}</span><div className="min-w-0"><div className="font-medium truncate">{u.name}</div><small>{u.email}</small></div></div></td>
              <td><Role r={u.role} a={u.doctorApproval} /></td><td><Badge s={u.status} /></td><td className="text-sm">{day(u.createdAt)}</td><td className="text-sm">{u.emailVerified ? 'Yes' : 'No'}</td>
              <td><div className="row-actions">
                <button className="btn2" onClick={() => open(u.id)}>View</button>
                {!u.emailVerified && <button className="btn" onClick={() => requestConfirmation(`Verify ${u.name} (${u.email}) by hand? Only do this after checking the account is genuine.`, () => act(u.id, 'verify'))}>{u.role === 'DOCTOR' ? 'Verify email' : 'Verify account'}</button>}
                {!u.emailVerified && u.role !== 'DOCTOR' && <button className="btnr" onClick={() => rejectReg(u)}>Reject</button>}
                {u.doctorApproval === 'PENDING' && <><button className="btn" onClick={() => decide(u, true)}>Approve</button><button className="btnr" onClick={() => decide(u, false)}>Reject</button></>}
                {u.doctorApproval === 'REJECTED' && <button className="btn" onClick={() => decide(u, true)}>Approve</button>}
                <button className="btn2" onClick={() => messageTo(u)}>Message</button>
                {u.status === 'SUSPENDED' ? <button className="btn" onClick={() => act(u.id, 'reactivate')}>Reactivate</button> : <button className="btnr" onClick={() => requestConfirmation(`Suspend ${u.name}? They will be logged out and unable to sign in.`, () => act(u.id, 'suspend'))}>Suspend</button>}
              </div></td>
            </tr>
          ))}
          {!users.length && <tr><td colSpan={6} className="text-sm">No users match.</td></tr>}
        </tbody></table></div>
      </>}

      {tab === 'messages' && <>
        <form className="card" onSubmit={send}>
          <h2>Send a message</h2>
          <p className="text-sm text-gray-600 mb-3">Appears instantly in the app for people who are online, sits in their Notifications, and is also emailed if they have email alerts on.</p>
          <label>Send to</label>
          <select className="in" value={msg.audience} onChange={(e) => setMsg({ ...msg, audience: e.target.value })}>{AUD.map(([k, l]) => <option key={k} value={k}>{l}{k !== 'USERS' && stats ? ` (${count(k)})` : ''}</option>)}</select>
          {msg.audience === 'USERS' && <div className="mb-2">
            {to.map((u) => <span key={u.id} className="chip">{u.name}<button type="button" aria-label={`Remove ${u.name}`} onClick={() => setTo(to.filter((x) => x.id !== u.id))}>×</button></span>)}
            <input className="in" placeholder="Search a person by name or email to add" value={find} onChange={(e) => setFind(e.target.value)} />
            {found.filter((u) => !to.some((x) => x.id === u.id)).map((u) => <button type="button" key={u.id} className="pick" onClick={() => { setTo([...to, u]); setFind('') }}>{u.name} <small>{u.email} · {u.role.toLowerCase()}</small></button>)}
          </div>}
          <label>Title</label><input className="in" required maxLength={120} value={msg.title} onChange={(e) => setMsg({ ...msg, title: e.target.value })} />
          <label>Message</label><textarea className="in" required maxLength={2000} rows={4} value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} />
          <button className="btn">Send message</button>
        </form>
        <div className="card table-wrap"><h2 style={{ padding: '.6rem .6rem 0' }}>Sent messages</h2><table><thead><tr><th>When</th><th>To</th><th>Message</th><th>Reached</th></tr></thead><tbody>
          {history.map((h) => <tr key={h.id}><td className="text-sm">{fmt(h.createdAt)}</td><td className="text-sm">{h.audience === 'USERS' ? (h.to || []).join(', ') : AUD.find(([k]) => k === h.audience)?.[1]}</td><td><b>{h.title}</b><div className="text-sm text-gray-600">{h.body}</div></td><td>{h.count}</td></tr>)}
          {!history.length && <tr><td colSpan={4} className="text-sm">Nothing sent yet.</td></tr>}
        </tbody></table></div>
      </>}

      {tab === 'activity' && <div className="card table-wrap"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Details</th></tr></thead><tbody>{logs.map((l) => <tr key={l.id}><td className="text-sm">{fmt(l.createdAt)}</td><td className="text-sm">{l.user || '-'}</td><td><span className="badge badge-mute">{l.action}</span></td><td className="text-sm" style={{ wordBreak: 'break-word' }}>{l.meta}</td></tr>)}</tbody></table></div>}

      {tab === 'system' && stats && <>
        <div className="stat-grid">{tile('Database latency', stats.dbLatencyMs + ' ms')}{tile('Uptime', sys(stats.uptimeSeconds))}{tile('Memory', stats.memoryMb + ' MB')}{tile('Notifications (24 h)', stats.notificationsLast24h)}</div>
        <div className="card">
          <h2>Email delivery</h2>
          {mail && <dl className="kv">
            <dt>Status</dt><dd>{!mail.configured && !mail.consoleMode ? 'Not configured (no emails are sent)' : mail.consoleMode ? 'Console mode (emails are printed in the backend terminal, not sent)' : mail.lastError ? 'Problem: ' + mail.lastError : mail.lastOkAt ? 'Working (last success ' + new Date(mail.lastOkAt).toLocaleString() + ')' : 'Configured'}</dd>
            <dt>Server</dt><dd>{mail.host ? `${mail.host}:${mail.port}` : '-'}</dd>
            <dt>Sends as</dt><dd>{mail.from || '-'}</dd>
          </dl>}
          <button className="btn" onClick={() => run(async () => { const r = await api('/admin/mail/test', { body: {} }); api('/admin/mail').then(setMail); return `Test email sent to ${r.to}. Check that inbox (and spam).` })}>Send me a test email</button>
          <button className="btn2" onClick={() => api('/admin/mail').then(setMail)}>Re-check</button>
        </div>
        <button className="btn2" onClick={load}>Refresh</button>
      </>}

      {tab === 'library' && <>
        <form className="card" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/admin/library', { body: m }); setM({ name: '', description: '', form: '', commonDosage: '' }); load() }) }}>
          <h2>Add to medication library</h2>
          <div className="grid md:grid-cols-4 gap-x-3">{(['name', 'description', 'form', 'commonDosage'] as const).map((k) => <input key={k} className="in" required={k === 'name'} placeholder={k} value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} />)}</div>
          <button className="btn">Add</button>
        </form>
        <div className="card table-wrap"><table><thead><tr><th>Name</th><th>Form</th><th>Dosage</th><th>Description</th><th></th></tr></thead><tbody>
          {lib.map((l) => <tr key={l.id}><td>{l.name}</td><td>{l.form}</td><td>{l.commonDosage}</td><td className="text-sm">{l.description}</td><td><div className="row-actions"><button className="btnr" onClick={() => run(async () => { await api(`/admin/library/${l.id}`, { method: 'DELETE' }); load() })}>Delete</button></div></td></tr>)}
        </tbody></table></div>
      </>}

      {confirmation && (
        <div className="modal-back" onClick={() => setConfirmation(null)}>
          <div className="card modal" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="Confirm action">
            <h2>Confirm action</h2>
            <p>{confirmation.message}</p>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className="btn2" onClick={() => setConfirmation(null)}>Cancel</button>
              <button type="button" className="btn" onClick={() => { const action = confirmation.action; setConfirmation(null); action() }}>Continue</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="modal-back" onClick={() => setDetail(null)}>
          <div className="card modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="User details">
            <div className="flex items-start justify-between gap-3">
              <div className="person"><Avatar u={detail} size={48} /><div><h2 style={{ margin: 0 }}>{detail.name}</h2><small>{detail.email}</small></div></div>
              <button className="btn2" style={{ margin: 0 }} onClick={() => { setDetail(null); setCert(null) }}>Close</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2"><Role r={detail.role} a={detail.doctorApproval} /><Badge s={detail.status} /></div>
            <dl className="kv">
              <dt>Email</dt><dd>{detail.email} {detail.emailVerified ? '(verified)' : '(not verified)'}</dd>
              <dt>Account status</dt><dd>{detail.status}{detail.role === 'DOCTOR' ? ` · doctor approval: ${detail.doctorApproval}` : ''}</dd>
              <dt>Phone</dt><dd>{detail.phone || '-'}</dd>
              <dt>Age</dt><dd>{detail.age ?? '-'}</dd>
              <dt>Timezone</dt><dd>{detail.timezone}</dd>
              <dt>Joined</dt><dd>{fmt(detail.createdAt)}</dd>
              <dt>Alerts via</dt><dd>{(detail.channels || []).join(', ').toLowerCase() || '-'}</dd>
              <dt>2-step login</dt><dd>{detail.twoFactorEnabled ? 'On' : 'Off'}</dd>
              {detail.role === 'PATIENT' && <><dt>Active meds</dt><dd>{detail.activeMeds}</dd><dt>Doses logged</dt><dd>{detail.doses}</dd></>}
            </dl>
            {detail.role === 'DOCTOR' && <><h2>Doctor application</h2><dl className="kv">
              <dt>License no.</dt><dd>{detail.licenseNumber || '-'}</dd><dt>Issued by</dt><dd>{detail.licenseAuthority || '-'}</dd>
              <dt>Specialty</dt><dd>{detail.specialty || '-'}</dd><dt>Hospital</dt><dd>{detail.hospital || '-'}</dd>
              <dt>Certificate</dt><dd>{detail.hasCertificate ? <button className="underline" onClick={async () => setCert((await api(`/admin/users/${detail.id}/certificate`)).certificate)}>View picture</button> : 'Not uploaded'}</dd>
            </dl>{cert && <img className="cert-img mb-3" src={cert} alt="Certificate" />}</>}
            {detail.connections?.length > 0 && <><h2>Connections</h2>{detail.connections.map((c: any, i: number) => <p key={i} className="text-sm mb-1"><b>{c.relation}:</b> {c.name} <span className="text-gray-600">({c.email})</span></p>)}</>}
            {detail.activity?.length > 0 && <><h2 className="mt-3">Recent activity</h2>{detail.activity.map((a: any) => <p key={a.id} className="text-sm mb-1"><span className="text-gray-600">{fmt(a.createdAt)}</span> · {a.action}</p>)}</>}
            <div className="mt-4">
              <button className="btn" onClick={() => messageTo(detail)}>Send message</button>
              <a className="btn2" href={`/chat?with=${detail.id}`}>Open chat</a>
              {detail.role === 'DOCTOR' && detail.doctorApproval !== 'APPROVED' && <button className="btn" onClick={() => decide(detail, true)}>Approve doctor</button>}
              {detail.role === 'DOCTOR' && detail.doctorApproval === 'APPROVED' && <button className="btn2" onClick={() => decide(detail, false)}>Revoke approval</button>}
              {detail.role === 'DOCTOR' && detail.doctorApproval === 'PENDING' && <button className="btnr" onClick={() => decide(detail, false)}>Reject</button>}
              {!detail.emailVerified && <button className="btn" onClick={() => act(detail.id, 'verify')}>{detail.role === 'DOCTOR' ? 'Verify email (approval is separate)' : 'Verify account'}</button>}
              {!detail.emailVerified && detail.role !== 'DOCTOR' && <button className="btnr" onClick={() => rejectReg(detail)}>Reject registration</button>}
              {detail.role !== 'ADMIN' && (detail.status === 'SUSPENDED' ? <button className="btn2" onClick={() => act(detail.id, 'reactivate')}>Reactivate</button> : <button className="btnr" onClick={() => requestConfirmation(`Suspend ${detail.name}?`, () => act(detail.id, 'suspend'))}>Suspend</button>)}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
