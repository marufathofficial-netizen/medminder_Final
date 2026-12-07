export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'
export const setSession = (s: any) => { localStorage.setItem('at', s.accessToken); localStorage.setItem('rt', s.refreshToken) }
export const clearSession = () => { localStorage.removeItem('at'); localStorage.removeItem('rt') }

let refreshing: Promise<boolean> | null = null
async function refresh() {
  const rt = localStorage.getItem('rt')
  if (!rt) return false
  const r = await fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) })
  if (!r.ok) return false
  setSession(await r.json())
  return true
}

type Opts = { method?: string; body?: any; raw?: boolean; form?: FormData }
// Fast: identical GET requests made within a few seconds share one network call, and every change (or live update from the server) clears the cache.
const cache = new Map<string, { t: number; p: Promise<any> }>()
const TTL = 12000
export const clearApiCache = () => cache.clear()

export async function api(path: string, o: Opts = {}): Promise<any> {
  const isGet = !o.method && o.body === undefined && !o.form && !o.raw && !path.startsWith('/auth/')
  if (isGet) {
    const hit = cache.get(path)
    if (hit && Date.now() - hit.t < TTL) return structuredClone(await hit.p)
    const p = request(path, o)
    cache.set(path, { t: Date.now(), p })
    p.catch(() => cache.delete(path))
    return structuredClone(await p)
  }
  if ((o.method || 'POST') !== 'GET') cache.clear()
  return request(path, o)
}

async function request(path: string, o: Opts): Promise<any> {
  const go = () => fetch(API + path, {
    method: o.method || (o.body !== undefined || o.form ? 'POST' : 'GET'),
    headers: { ...(o.form ? {} : { 'Content-Type': 'application/json' }), Authorization: 'Bearer ' + (localStorage.getItem('at') || '') },
    body: o.form || (o.body !== undefined ? JSON.stringify(o.body) : undefined),
  })
  let r = await go()
  if (r.status === 401 && !path.startsWith('/auth/')) {
    refreshing = refreshing || refresh().finally(() => { refreshing = null })
    if (await refreshing) r = await go()
    else { clearSession(); if (typeof window !== 'undefined') window.location.href = '/login' }
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}))
    throw new Error(Array.isArray(e.message) ? e.message.join(', ') : e.message || r.statusText)
  }
  return o.raw ? r : r.json()
}

export async function download(path: string, filename: string) {
  const r = await api(path, { raw: true })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await r.blob())
  a.download = filename
  a.click()
}

export const ALL_PERMS = ['meds', 'adherence', 'journal', 'measurements', 'documents', 'edit', 'prescribe']
export const fmt = (d: any) => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
export const fmtT = (d: any) => new Date(d).toLocaleTimeString([], { timeStyle: 'short' })
export const ymd = (d: Date) => d.toLocaleDateString('en-CA')
