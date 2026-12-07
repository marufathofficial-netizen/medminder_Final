/**
 * End-to-end checks for registration, email verification, doctor approval, admin controls, password recovery,
 * the AI assistant and the Health section. It talks to the RUNNING backend over HTTP and uses the database only to
 * read/write one-time tokens (they are stored hashed, so the raw token inside an email can't be read back).
 *
 *   1. start the backend:            npm run dev
 *   2. in another terminal:          npm run test:flows
 *
 * Test accounts use plus-addresses of ADMIN_EMAIL (name+tag@gmail.com), so any real emails land in your own inbox.
 * The register endpoint allows 10 sign-ups per hour per IP: if you re-run it straight away, restart the backend first.
 */
require('dotenv/config')
const crypto = require('crypto')
const { PrismaClient } = require('@prisma/client')

const BASE = process.env.API_URL || 'http://localhost:4000'
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase()
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || ''
const db = new PrismaClient()
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')
const rand = () => crypto.randomBytes(32).toString('hex')
const run = Date.now().toString(36)
const [local, domain] = ADMIN_EMAIL.split('@')
const mk = (tag) => `${local}+mm${run}${tag}@${domain}`
const PW = 'Test@12345x', PW2 = 'Brand#New987y'
const created = []

let pass = 0, fail = 0, skipped = 0
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  PASS', name) } else { fail++; console.log('  FAIL', name, extra) } }
const skip = (name, why) => { skipped++; console.log('  SKIP', name, '-', why) }
const section = (t) => console.log('\n' + t)

async function call(path, { method = 'POST', body, token } = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  let j = null; try { j = await r.json() } catch { /* empty body */ }
  return { status: r.status, body: j }
}
const msg = (r) => JSON.stringify(r.body?.message ?? r.body)
const login = (email, password = PW) => call('/auth/login', { body: { email, password } })

/** replaces the stored (hashed) verification token with one we know, then uses the real /auth/verify endpoint */
async function verifyEmail(email, { expired = false } = {}) {
  const raw = rand()
  await db.user.update({ where: { email }, data: { verifyToken: sha(raw), verifyExpires: new Date(Date.now() + (expired ? -60e3 : 3600e3)) } })
  return call('/auth/verify', { body: { token: raw } })
}
async function register(role, tag, extra = {}) {
  const email = mk(tag); created.push(email)
  const r = await call('/auth/register', { body: { name: `Test ${role} ${tag}`, email, password: PW, role, timezone: 'UTC', ...extra } })
  return { email, r }
}
const doctorInfo = { licenseNumber: 'TEST-12345', licenseAuthority: 'Test Medical Council', specialty: 'Cardiology', hospital: 'Test Hospital' }

;(async () => {
  console.log('MedMinder flow tests against', BASE, '\n(test accounts: ' + mk('*') + ')')
  const health = await call('/health', { method: 'GET' }).catch(() => null)
  if (!health) { console.log('\nCannot reach the backend. Start it first (npm run dev).'); process.exit(2) }
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) { console.log('ADMIN_EMAIL / ADMIN_PASSWORD missing in backend/.env'); process.exit(2) }

  section('10/11. The existing administrator account works')
  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD)
  check('admin can log in', admin.status < 300 && admin.body?.accessToken, msg(admin))
  const A = admin.body?.accessToken
  check('admin role is ADMIN', admin.body?.user?.role === 'ADMIN')

  section('9. Nobody can register an administrator')
  let r = await call('/auth/register', { body: { name: 'Evil', email: mk('adm'), password: PW, role: 'ADMIN', timezone: 'UTC' } })
  check('role ADMIN is rejected', r.status === 400, `${r.status} ${msg(r)}`)
  check('no admin-role account was created', !(await db.user.findUnique({ where: { email: mk('adm') } })))
  r = await call('/auth/register', { body: { name: 'Evil', email: ADMIN_EMAIL, password: PW, role: 'PATIENT', timezone: 'UTC' } })
  check('the admin email address cannot be registered', r.status === 400, `${r.status} ${msg(r)}`)
  check('there is still exactly one admin', (await db.user.count({ where: { role: 'ADMIN' } })) === 1)

  section('1/3/12. Patient: register, verify email, log in. No admin approval needed')
  const p = await register('PATIENT', 'p')
  check('patient registration accepted', p.r.status < 300, `${p.r.status} ${msg(p.r)}`)
  if (p.r.status === 429) console.log('  (rate limited: restart the backend and run again)')
  const pRow = await db.user.findUnique({ where: { email: p.email } })
  check('patient stored as unverified, role PATIENT, no doctor approval', pRow && !pRow.emailVerified && pRow.role === 'PATIENT' && !pRow.doctorApproval)
  r = await login(p.email)
  check('unverified patient cannot log in', r.status === 403, `${r.status} ${msg(r)}`)
  r = await verifyEmail(p.email, { expired: true })
  check('expired verification link is refused with a clear message', r.status === 400 && /expired/i.test(msg(r)), msg(r))
  r = await call('/auth/verify', { body: { token: 'not-a-real-token' } })
  check('invalid verification link is refused with a clear message', r.status === 400 && /invalid|already used/i.test(msg(r)), msg(r))
  r = await verifyEmail(p.email)
  check('valid verification link works', r.status < 300, msg(r))
  const pLogin = await login(p.email)
  check('verified patient can log in (no admin needed)', pLogin.status < 300 && pLogin.body?.accessToken, msg(pLogin))
  const PT = pLogin.body?.accessToken

  section('2/3. Caregiver: same process, no admin approval')
  const c = await register('CAREGIVER', 'c')
  check('caregiver registration accepted', c.r.status < 300, `${c.r.status} ${msg(c.r)}`)
  check('unverified caregiver cannot log in', (await login(c.email)).status === 403)
  await verifyEmail(c.email)
  r = await login(c.email)
  check('verified caregiver can log in', r.status < 300 && r.body?.accessToken, msg(r))

  section('4/12. Admin can verify a patient by hand when the email fails')
  const m = await register('PATIENT', 'm')
  check('second patient registered', m.r.status < 300)
  check('cannot log in before the admin acts', (await login(m.email)).status === 403)
  const mRow = await db.user.findUnique({ where: { email: m.email } })
  r = await call(`/admin/users/${mRow.id}/verify`, { token: A, body: {} })
  check('admin manual verification succeeds', r.status < 300, `${r.status} ${msg(r)}`)
  check('patient can now log in', (await login(m.email)).status < 300)
  r = await call(`/admin/users/${mRow.id}/verify`, { token: A, body: {} })
  check('verifying twice is refused', r.status === 400)
  r = await call(`/admin/users/${mRow.id}/verify`, { token: PT, body: {} })
  check('a normal user cannot use admin verification', r.status === 403, `${r.status}`)

  section('5/6/7/8. Doctor: email verification AND admin approval are both required')
  const d = await register('DOCTOR', 'd', doctorInfo)
  check('doctor registration accepted', d.r.status < 300, `${d.r.status} ${msg(d.r)}`)
  r = await call('/auth/register', { body: { name: 'No Licence', email: mk('dx'), password: PW, role: 'DOCTOR', timezone: 'UTC' } })
  check('doctor without professional details is refused', r.status === 400, `${r.status}`)
  const dRow = await db.user.findUnique({ where: { email: d.email } })
  check('doctor stored as PENDING', dRow.doctorApproval === 'PENDING')
  check('doctor cannot log in before verifying email', (await login(d.email)).status === 403)
  await verifyEmail(d.email)
  r = await login(d.email)
  check('doctor with verified email but NO approval still cannot log in', r.status === 403 && /approval/i.test(msg(r)), `${r.status} ${msg(r)}`)
  r = await call(`/admin/users/${dRow.id}/approve-doctor`, { token: A, body: {} })
  check('admin approves the doctor', r.status < 300, `${r.status} ${msg(r)}`)
  r = await login(d.email)
  check('approved doctor can log in', r.status < 300 && r.body?.accessToken, `${r.status} ${msg(r)}`)
  r = await call(`/admin/users/${dRow.id}/reject-doctor`, { token: A, body: {} })
  check('admin revokes the approval', r.status < 300)
  r = await login(d.email)
  check('revoked doctor cannot log in', r.status === 403, `${r.status} ${msg(r)}`)
  const x = await register('DOCTOR', 'x', doctorInfo)
  await verifyEmail(x.email)
  const xRow = await db.user.findUnique({ where: { email: x.email } })
  r = await call(`/admin/users/${xRow.id}/reject-doctor`, { token: A, body: {} })
  check('admin rejects a pending doctor', r.status < 300)
  r = await login(x.email)
  check('rejected doctor cannot log in', r.status === 403, `${r.status} ${msg(r)}`)
  const y = await register('DOCTOR', 'y', doctorInfo)
  const yRow = await db.user.findUnique({ where: { email: y.email } })
  await call(`/admin/users/${yRow.id}/approve-doctor`, { token: A, body: {} })
  r = await login(y.email)
  check('approval WITHOUT email verification is not enough either', r.status === 403, `${r.status} ${msg(r)}`)

  section('13/14. Forgot password, end to end')
  r = await call('/auth/forgot', { body: { email: p.email, name: 'Somebody Else' } })
  check('wrong name: same generic answer', r.status < 300 && /If the details match/i.test(msg(r)), msg(r))
  check('wrong name: no reset token was created', !(await db.user.findUnique({ where: { email: p.email } })).resetToken)
  r = await call('/auth/forgot', { body: { email: `nobody+${run}@example.com`, name: 'Nobody Here' } })
  check('unknown email: same generic answer (no account leak)', r.status < 300 && /If the details match/i.test(msg(r)), msg(r))
  r = await call('/auth/forgot', { body: { email: p.email, name: pRow.name.toUpperCase() + '  ' } })
  check('right name (any case/spacing): accepted', r.status < 300, msg(r))
  check('right name: a reset token was created and the email was triggered', !!(await db.user.findUnique({ where: { email: p.email } })).resetToken)
  const rawReset = rand()
  await db.user.update({ where: { email: p.email }, data: { resetToken: sha(rawReset), resetExpires: new Date(Date.now() + 3600e3) } })
  r = await call('/auth/reset', { body: { token: rawReset, password: 'weak' } })
  check('weak new password is refused', r.status === 400)
  r = await call('/auth/reset', { body: { token: rawReset, password: PW2 } })
  check('password reset succeeds', r.status < 300, msg(r))
  check('old password no longer works', (await login(p.email, PW)).status === 401)
  check('new password works', (await login(p.email, PW2)).status < 300)
  r = await call('/auth/reset', { body: { token: rawReset, password: PW2 } })
  check('a reset link cannot be used twice', r.status === 400, msg(r))
  await db.user.update({ where: { email: p.email }, data: { resetToken: sha('expired'), resetExpires: new Date(Date.now() - 60e3) } })
  r = await call('/auth/reset', { body: { token: 'expired', password: PW2 } })
  check('expired reset link is refused with a clear message', r.status === 400 && /expired|invalid/i.test(msg(r)), msg(r))
  r = await call('/auth/help', { body: { name: 'Test Person', email: m.email, message: 'No email arrived' } })
  check('"ask the administrator" request is accepted', r.status < 300, msg(r))

  section('18. Existing features still respond (as the patient)')
  const PT2 = (await login(p.email, PW2)).body?.accessToken
  for (const path of ['/bootstrap', '/users/me', '/patients/me/medications', '/patients/me/allergies', '/notifications?limit=5', `/patients/me/calendar?from=${new Date(Date.now() - 864e5 * 10).toISOString()}&to=${new Date().toISOString()}`]) {
    r = await call(path, { method: 'GET', token: PT2 })
    check('GET ' + path.split('?')[0], r.status < 300, `${r.status} ${msg(r)}`)
  }

  section('17. Medicine checker still works (independent of the AI chat)')
  r = await call('/assistant/allergy-check', { token: PT2, body: { medication: 'ibuprofen' } })
  check('allergy check returns a verdict', r.status < 300 && !!r.body?.verdict, `${r.status} ${msg(r)}`)

  section('19. Health section speed (server side)')
  for (const path of ['/patients/me/timeline?days=60', '/patients/me/journal', '/patients/me/measurements', '/patients/me/documents', '/patients/me/notes']) {
    const t0 = Date.now(); r = await call(path, { method: 'GET', token: PT2 }); const ms = Date.now() - t0
    check(`${path.split('?')[0]} answers in ${ms} ms`, r.status < 300 && ms < 1500, `${r.status}`)
  }

  section('15/16. AI assistant (Google Gemini)')
  const st = await call('/assistant/status', { method: 'GET', token: PT2 })
  if (!st.body?.ai) skip('Gemini chat', 'GEMINI_API_KEY is not set in backend/.env')
  else {
    const q1 = { role: 'user', content: 'What is paracetamol?' }
    r = await call('/assistant/chat', { token: PT2, body: { messages: [q1] } })
    check('Gemini answers a first question', r.status < 300 && !!r.body?.reply, `${r.status} ${msg(r)}`)
    if (r.body?.reply) {
      console.log('    first answer :', r.body.reply.replace(/\s+/g, ' ').slice(0, 140) + '...')
      const follow = { role: 'user', content: 'What are its side effects?' }
      const r2 = await call('/assistant/chat', { token: PT2, body: { messages: [q1, { role: 'assistant', content: r.body.reply }, follow] } })
      check('follow-up is answered', r2.status < 300 && !!r2.body?.reply, `${r2.status} ${msg(r2)}`)
      console.log('    follow-up    :', (r2.body?.reply || '').replace(/\s+/g, ' ').slice(0, 140) + '...')
      check('follow-up understood "its" = paracetamol (mentions paracetamol/acetaminophen/liver)', /paracetamol|acetaminophen|liver|overdose/i.test(r2.body?.reply || ''))
      const r3 = await call('/assistant/chat', { token: PT2, body: { messages: [follow] } })
      console.log('    after clear  :', (r3.body?.reply || msg(r3)).replace(/\s+/g, ' ').slice(0, 140) + '...')
      check('after clearing, the old context is gone (does not talk about paracetamol)', r3.status < 300 && !/paracetamol|acetaminophen/i.test(r3.body?.reply || ''))
    }
  }

  section('Cleanup')
  try {
    const rows = await db.user.findMany({ where: { email: { in: created } }, select: { id: true } })
    const ids = rows.map((u) => u.id)
    await db.refreshToken.deleteMany({ where: { userId: { in: ids } } }).catch(() => null)
    await db.notification.deleteMany({ where: { userId: { in: ids } } }).catch(() => null)
    await db.activityLog.deleteMany({ where: { userId: { in: ids } } }).catch(() => null)
    await db.user.deleteMany({ where: { id: { in: ids } } })
    console.log('  removed', ids.length, 'test accounts')
  } catch (e) { console.log('  could not remove test accounts (' + e.message + '). They all start with', `${local}+mm${run}`) }
  await db.$disconnect()
  console.log(`\nResult: ${pass} passed, ${fail} failed, ${skipped} skipped`)
  process.exit(fail ? 1 : 0)
})().catch(async (e) => { console.error('Test run crashed:', e); await db.$disconnect(); process.exit(2) })
