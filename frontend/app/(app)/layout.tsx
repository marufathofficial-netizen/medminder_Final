'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { io } from 'socket.io-client'
import { API, ALL_PERMS, api, clearApiCache, clearSession } from '@/lib/api'
import { AppCtx, Avatar } from '@/lib/ui'
import { PillBase } from '@/components/ui/3d-adaptive-navigation-bar'

export default function Shell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null)
  const [patients, setPatients] = useState<any[]>([])
  const [pid, setPidState] = useState('me')
  const [unread, setUnread] = useState(0)
  const [toast, setToast] = useState('')
  const [open, setOpen] = useState(false)
  const [pendingDocs, setPendingDocs] = useState(0)
  const [chatUnread, setChatUnread] = useState(0)
  const [chatRev, setChatRev] = useState(0) // bumped when a chat message arrives so the Chat page reloads
  const [rev, setRev] = useState(0) // bumped whenever anyone linked to the viewed patient changes something -> every page reloads
  const path = usePathname()
  const userRef = useRef<any>(null)

  const setPid = (id: string) => { if (userRef.current) localStorage.setItem('pid:' + userRef.current.id, id); setPidState(id) }

  const loadUser = useCallback(async () => {
    try {
      // two requests in parallel (instead of four one after the other)
      const [bs, list]: [any, any[]] = await Promise.all([api('/bootstrap'), api('/links/patients').catch(() => [])])
      const u = bs.user; userRef.current = u; setUser(u)
      setPatients(list)
      setUnread(bs.unread); setChatUnread(bs.chatUnread)
      // Doctors/caregivers must be looking at a patient, not at their own empty account: keep the last choice, else the first patient.
      setPidState((cur) => {
        if (cur !== 'me' && list.some((p) => p.patient.id === cur)) return cur
        const saved = localStorage.getItem('pid:' + u.id)
        if (saved === 'me' && u.role !== 'DOCTOR') return 'me'
        if (saved && list.some((p) => p.patient.id === saved)) return saved
        return u.role !== 'PATIENT' && u.role !== 'ADMIN' && list.length ? list[0].patient.id : 'me'
      })
      return u
    } catch { window.location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search) }
  }, [])
  useEffect(() => { loadUser() }, [loadUser])
  useEffect(() => { if (user?.role === 'ADMIN') api('/admin/stats').then((s) => setPendingDocs(s.pendingDoctors || 0)).catch(() => null) }, [user?.id, rev])

  // live connection: server pushes "sync" whenever the patient, a doctor or a caregiver changes something
  useEffect(() => {
    if (!user) return
    const s = io(API, { auth: (cb: any) => cb({ token: localStorage.getItem('at') }) })
    const reconnect = async () => { try { await api('/users/me') } catch { /* refreshes the token if it expired */ } setTimeout(() => s.connect(), 1500) }
    s.on('disconnect', (reason: string) => { if (reason === 'io server disconnect') reconnect() })
    s.on('chat', (e: any) => { clearApiCache(); setChatRev((x) => x + 1); if (!e.mine) setChatUnread((x) => x + 1) })
    s.on('notification', (n: any) => { clearApiCache(); setUnread((x) => x + 1); setToast(n.title + ' - ' + n.body); setTimeout(() => setToast(''), 8000); setRev((x) => x + 1) })
    s.on('sync', (e: any) => { clearApiCache(); setRev((x) => x + 1); if (['links', 'profile'].includes(e?.what)) loadUser() })
    // safety net: even if the socket is blocked, everything refreshes every 20 s while the tab is visible
    const t = setInterval(() => { if (document.visibilityState === 'visible') { clearApiCache(); setRev((x) => x + 1) } }, 20000)
    return () => { s.disconnect(); clearInterval(t) }
  }, [user?.id, loadUser])

  useEffect(() => { setOpen(false) }, [path])
  if (!user) return <div className="center-screen">Loading...</div>
  const link = patients.find((p) => p.patient.id === pid)
  const perms = pid === 'me' ? ALL_PERMS : link?.perms || []
  const viewingOther = pid !== 'me' && !!link
  const isMember = user.role === 'DOCTOR' || user.role === 'CAREGIVER'
  const nav: [string, string][] = user.role === 'ADMIN'
    ? [['/admin', 'Admin'], ['/chat', 'Chat'], ['/settings', 'Settings']]
    : [...(isMember ? [['/patients', 'My patients']] : []), ['/overview', 'Overview'], ['/dashboard', 'Today'], ['/meds', 'Medications'], ['/allergies', 'Allergies'], ['/prescriptions', 'Prescriptions'], ['/calendar', 'Calendar'], ['/health', 'Health'], ['/reports', 'Reports'], ['/care', 'Care team'], ['/chat', 'Chat'], ['/people', 'Find people'], ['/map', 'Map'], ['/assistant', 'Assistant'], ['/notifications', `Notifications${unread ? ' (' + unread + ')' : ''}`], ['/settings', 'Settings']] as any
  const logout = async () => { await api('/auth/logout', { body: { refreshToken: localStorage.getItem('rt') } }).catch(() => null); clearSession(); window.location.href = '/login' }

  const current = nav.find(([h]) => path === h || path.startsWith(h + '/')) || (path.startsWith('/people') ? nav.find(([h]) => h === '/people') : undefined)
  const quickHrefs = user.role === 'ADMIN' ? ['/admin', '/settings'] : [...(isMember ? ['/patients'] : []), '/dashboard', '/meds', ...(isMember ? [] : ['/calendar'])]
  const quick = quickHrefs.map((h) => nav.find(([x]) => x === h)).filter(Boolean) as [string, string][]
  if (current && !quick.some(([h]) => h === current[0])) quick.push(current)
  const pillItems = quick.map(([h, l]) => ({ id: h, href: h, label: l.replace(/ \(\d+\)$/, '') }))
  const initials = (user.name || '?').split(' ').map((w: string) => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <AppCtx.Provider value={{ chatUnread, setChatUnread, chatRev, user, pid, setPid, patients, perms, can: (p: string) => perms.includes(p), unread, setUnread, reloadUser: loadUser, rev, bump: () => setRev((x) => x + 1), viewingOther, viewing: viewingOther ? link.patient : user }}>
      <div className={`scrim ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="side-brand"><Link href={user.role === 'ADMIN' ? '/admin' : '/dashboard'} className="brand" style={{ fontSize: '1.35rem' }}>Med<i>Minder</i></Link></div>
        <nav className="side-nav" aria-label="Sections">
          {nav.map(([h, l]) => {
            const count = h === '/notifications' ? unread : h === '/admin' ? pendingDocs : h === '/chat' ? chatUnread : 0
            return (
              <Link key={h} href={h} className={'side-link' + (current?.[0] === h ? ' active' : '')}>
                <span>{l.replace(/ \(\d+\)$/, '')}</span>{count > 0 && <span className="side-count">{count}</span>}
              </Link>
            )
          })}
        </nav>
        <div className="side-foot">
          <div className="flex items-center gap-3">
            <Avatar u={user} size={36} />
            <div className="min-w-0"><div className="text-sm font-medium truncate">{user.name}</div><div className="text-xs text-gray-600">{user.role.toLowerCase()}</div></div>
          </div>
          <button onClick={logout} className="btn2">Log out</button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="left"><button className="btn2 burger" style={{ margin: 0 }} onClick={() => setOpen(true)} aria-label="Open menu">Menu</button></div>
          <div className="hidden md:block">
            <PillBase items={pillItems} activeId={current?.[0]} collapsedWidth={168} />
          </div>
          <div className="right">
            {isMember && (
              <select className="in" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Patient being viewed">
                {patients.map((p) => <option key={p.patient.id} value={p.patient.id}>Viewing: {p.patient.name}</option>)}
                <option value="me">Viewing: my own data</option>
              </select>
            )}
          </div>
        </header>

        {viewingOther && (
          <div className={`banner ${perms.includes('edit') ? 'edit' : ''}`}>
            You are viewing <b>{link.patient.name}</b>&apos;s data. {perms.includes('edit') ? 'You can edit it on their behalf; they will be notified of every change.' : 'View only - the patient has not allowed you to edit (they can switch this on under Care team).'}
          </div>
        )}
        {user.role === 'DOCTOR' && user.doctorApproval === 'PENDING' && <div className="banner warn">Your doctor account is <b>waiting for admin approval</b>. You can use MedMinder for your own data, but you cannot be linked to patients until it is approved.</div>}
        {user.role === 'DOCTOR' && user.doctorApproval === 'REJECTED' && <div className="banner" style={{ background: '#F9ECE9', borderColor: '#EFC4BE' }}>Your doctor account was <b>not approved</b>, so you cannot be linked to patients. Please contact the MedMinder administrator.</div>}
        {isMember && !viewingOther && patients.length === 0 && user.role === 'DOCTOR' && <div className="banner warn">No patients linked yet. Accept an invitation under <Link className="underline" href="/care">Care team</Link>, or request access to a patient there.</div>}
        <main className="content">{children}</main>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </AppCtx.Provider>
  )
}
