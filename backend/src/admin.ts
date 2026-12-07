import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query, Res } from '@nestjs/common'
import { z } from 'zod'
import { Access, Mailer, Me, PrismaService, Roles, parse } from './common'
import { Notifier } from './services'

@Controller('library')
export class LibraryController {
  constructor(private db: PrismaService) {}
  @Get() list(@Query('q') q?: string) {
    return this.db.libraryMed.findMany({ where: q ? { name: { contains: q, mode: 'insensitive' } } : {}, orderBy: { name: 'asc' }, take: 100 })
  }
}

const lib = z.object({ name: z.string().min(1), description: z.string().optional(), form: z.string().optional(), commonDosage: z.string().optional() })

/** account fields the admin may see (no medical data, no password data, and never the heavy picture fields in lists) */
const ADMIN_SEL = { id: true, name: true, email: true, role: true, status: true, emailVerified: true, phone: true, age: true, timezone: true, twoFactorEnabled: true, channels: true, createdAt: true, doctorApproval: true, licenseNumber: true, licenseAuthority: true, specialty: true, hospital: true, hasCertificate: true, locationLabel: true, locationShare: true, discoverable: true, available: true }

@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private db: PrismaService, private acc: Access, private nt: Notifier, private mail: Mailer) {}

  /** Only basic account info is exposed to the admin: no medical data (allergies, conditions, medications). */
  private basic(u: any) {
    return { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, emailVerified: u.emailVerified, phone: u.phone, age: u.age, timezone: u.timezone, twoFactorEnabled: u.twoFactorEnabled, channels: u.channels, createdAt: u.createdAt, doctorApproval: u.role === 'DOCTOR' ? u.doctorApproval || 'APPROVED' : null,
      ...(u.role === 'DOCTOR' ? { licenseNumber: u.licenseNumber, licenseAuthority: u.licenseAuthority, specialty: u.specialty, hospital: u.hospital, hasCertificate: !!u.hasCertificate } : {}) }
  }

  private async search(q?: string, role?: string, status?: string, approval?: string, verified?: string) {
    const and: any[] = []
    if (q) and.push({ OR: [{ email: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] })
    if (role && ['PATIENT', 'CAREGIVER', 'DOCTOR', 'ADMIN'].includes(role)) and.push({ role })
    if (status && ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'].includes(status)) and.push({ status })
    if (verified === 'no') and.push({ emailVerified: false, role: { not: 'ADMIN' } })
    if (approval === 'PENDING' || approval === 'REJECTED') and.push({ role: 'DOCTOR', doctorApproval: approval })
    if (approval === 'APPROVED') and.push({ role: 'DOCTOR', OR: [{ doctorApproval: 'APPROVED' }, { doctorApproval: null }, { doctorApproval: { isSet: false } }] })
    const us = await this.db.user.findMany({ where: and.length ? { AND: and } : {}, orderBy: { createdAt: 'desc' }, take: 5000, select: ADMIN_SEL })
    return us
  }

  @Get('users') async users(@Query('q') q?: string, @Query('role') role?: string, @Query('status') status?: string, @Query('approval') approval?: string, @Query('verified') verified?: string) {
    return (await this.search(q, role, status, approval, verified)).slice(0, 500).map((u) => this.basic(u))
  }

  /** CSV of the user list (same filters as the Users tab). Basic account info only. */
  @Get('export/users') async exportUsers(@Me() a: any, @Res({ passthrough: true }) res: any, @Query('q') q?: string, @Query('role') role?: string, @Query('status') status?: string, @Query('approval') approval?: string, @Query('verified') verified?: string) {
    const us = (await this.search(q, role, status, approval, verified)).filter((u) => u.role !== 'ADMIN').map((u) => this.basic(u))
    // cells starting with = + - @ would be run as formulas by Excel, so they are prefixed (phone numbers like +880... are left alone)
    const cell = (v: any) => {
      let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v)
      if (/^[=+\-@\t\r]/.test(s) && !/^\+\d[\d\s-]*$/.test(s)) s = "'" + s
      return '"' + s.replace(/"/g, '""') + '"'
    }
    const head = ['Name', 'Email', 'Role', 'Status', 'Email verified', 'Doctor approval', 'Phone', 'Age', 'Timezone', 'Joined']
    const rows = us.map((u) => [u.name, u.email, u.role, u.status, u.emailVerified ? 'yes' : 'no', u.doctorApproval, u.phone, u.age, u.timezone, u.createdAt])
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="medminder-users.csv"' })
    await this.acc.log(a.id, 'ADMIN_EXPORT', `${rows.length} users`)
    return '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')
  }

  @Get('users/:id') async user(@Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id }, select: { ...ADMIN_SEL, avatar: true } })
    if (!u) throw new NotFoundException('User not found')
    const links = await this.db.link.findMany({ where: { status: 'ACTIVE', OR: [{ patientId: id }, { memberId: id }] }, include: { patient: { select: { id: true, name: true, email: true } }, member: { select: { id: true, name: true, email: true } } } })
    const logs = await this.db.activityLog.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 10 })
    const [activeMeds, doses] = u.role === 'PATIENT' ? await Promise.all([this.db.medication.count({ where: { patientId: id, status: 'ACTIVE' } }), this.db.doseLog.count({ where: { patientId: id } })]) : [0, 0]
    return {
      ...this.basic(u), avatar: (u as any).avatar || null, activeMeds, doses,
      // who this person is connected to (name + email only)
      connections: links.map((l) => (l.patientId === id ? { relation: l.type === 'DOCTOR' ? 'Doctor' : 'Caregiver', ...l.member } : { relation: 'Patient', ...l.patient })),
      activity: logs,
    }
  }

  /** The optional certificate picture a doctor attached to their application. */
  @Get('users/:id/certificate') async certificate(@Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id }, select: { certificate: true } })
    return { certificate: u?.certificate || null }
  }

  /** Emergency option: the admin reviews an account and confirms its email by hand (e.g. when the email never arrived). Patients and caregivers can log in afterwards.
   *  A doctor still needs the separate approval, so verifying a doctor's email never lets them in. */
  @Post('users/:id/verify') async verify(@Me() a: any, @Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id } })
    if (!u || u.role === 'ADMIN') throw new NotFoundException('User not found')
    if (u.emailVerified) throw new BadRequestException('This account is already verified')
    await this.db.user.update({ where: { id }, data: { emailVerified: true, verifyToken: null, verifyExpires: null } })
    await this.acc.log(a.id, 'ADMIN_VERIFY', u.email)
    const doc = u.role === 'DOCTOR'
    this.nt.notify(id, 'ACCOUNT', doc ? 'Your email was confirmed by the admin' : 'Your account is verified', doc ? 'The MedMinder admin confirmed your email. Your doctor application still has to be approved before you can log in; you will get an email when that happens.' : 'The MedMinder admin reviewed and verified your account. You can log in now.').catch(() => null)
    return { ok: true, message: doc ? 'Email marked as verified. The doctor still needs approval before they can log in.' : 'Account verified. They can log in now.' }
  }

  /** Rejects a suspicious or invalid registration that was never verified: the account is removed so the address is free again. */
  @Post('users/:id/reject-registration') async rejectRegistration(@Me() a: any, @Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id } })
    if (!u || u.role === 'ADMIN') throw new NotFoundException('User not found')
    if (u.emailVerified) throw new BadRequestException('Only registrations that were never verified can be rejected. Suspend an active account instead.')
    await this.db.refreshToken.deleteMany({ where: { userId: id } })
    await this.db.user.delete({ where: { id } })
    await this.acc.log(a.id, 'ADMIN_REJECT_REGISTRATION', u.email)
    return { ok: true }
  }

  // ---- email health (so a broken SMTP setup is visible instead of silent) ----
  @Get('mail') mailStatus() { return this.mail.status() }

  @Post('mail/test') async mailTest(@Me() a: any) {
    try { const info: any = await this.mail.send(a.email, 'MedMinder test email', 'If you can read this, real email sending from MedMinder works.'); return { ok: true, to: a.email, response: info?.response || 'console mode' } }
    catch { throw new BadRequestException('Sending failed: ' + (this.mail.lastError || 'unknown error') + '. For Gmail, SMTP_PASS must be a 16-letter App Password (Google Account > Security > 2-Step Verification > App passwords).') }
  }

  /** Message everyone (or one role) at once, or specific people. Shows up live in the app and is emailed according to each user's own settings. */
  @Post('messages') async message(@Me() a: any, @Body() b: any) {
    const d = parse(z.object({
      title: z.string().trim().min(1).max(120), body: z.string().trim().min(1).max(2000),
      audience: z.enum(['ALL', 'PATIENT', 'CAREGIVER', 'DOCTOR', 'USERS']).default('ALL'), userIds: z.array(z.string()).max(500).optional(),
    }), b)
    if (d.audience === 'USERS' && !d.userIds?.length) throw new NotFoundException('Choose at least one recipient')
    const where: any = { status: 'ACTIVE', role: { not: 'ADMIN' } }
    if (d.audience === 'USERS') where.id = { in: d.userIds }
    else if (d.audience !== 'ALL') where.role = d.audience
    const to = await this.db.user.findMany({ where, select: { id: true, email: true } })
    for (let i = 0; i < to.length; i += 25) await Promise.all(to.slice(i, i + 25).map((u) => this.nt.notify(u.id, 'ANNOUNCEMENT', d.title, d.body).catch(() => null)))
    await this.acc.log(a.id, 'ADMIN_MESSAGE', JSON.stringify({ audience: d.audience, title: d.title, body: d.body, count: to.length, to: d.audience === 'USERS' ? to.map((u) => u.email) : undefined }))
    return { sent: to.length }
  }

  @Get('messages') async messages() {
    const logs = await this.db.activityLog.findMany({ where: { action: 'ADMIN_MESSAGE' }, orderBy: { createdAt: 'desc' }, take: 50 })
    return logs.map((l) => { let m: any = {}; try { m = JSON.parse(l.meta || '{}') } catch { /* ignore */ } return { id: l.id, createdAt: l.createdAt, ...m } })
  }

  /** Doctor approval: a doctor can only be linked to patients once approved. */
  @Post('users/:id/approve-doctor') async approveDoctor(@Me() a: any, @Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id } })
    if (!u || u.role !== 'DOCTOR') throw new NotFoundException('Doctor not found')
    await this.db.user.update({ where: { id }, data: { doctorApproval: 'APPROVED', discoverable: true } })
    await this.acc.log(a.id, 'ADMIN_APPROVE_DOCTOR', u.email)
    await this.nt.notify(id, 'DOCTOR_APPROVAL', 'Your doctor account is approved', 'Good news: the MedMinder admin approved your doctor account. You can now log in, appear in the doctor directory and be linked to patients.')
    return { ok: true }
  }

  /** Rejecting (or later revoking) removes the doctor from every patient. */
  @Post('users/:id/reject-doctor') async rejectDoctor(@Me() a: any, @Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id } })
    if (!u || u.role !== 'DOCTOR') throw new NotFoundException('Doctor not found')
    await this.db.user.update({ where: { id }, data: { doctorApproval: 'REJECTED' } })
    const links = await this.db.link.findMany({ where: { memberId: id } })
    await this.db.link.deleteMany({ where: { memberId: id } })
    for (const l of links) await this.nt.notify(l.patientId, 'LINK', 'Doctor removed', `${u.name} is no longer an approved doctor on MedMinder and was removed from your care team.`, { inAppOnly: true }).catch(() => null)
    await this.acc.log(a.id, 'ADMIN_REJECT_DOCTOR', u.email)
    await this.nt.notify(id, 'DOCTOR_APPROVAL', 'Your doctor account was not approved', 'An administrator did not approve your doctor account, so you cannot be linked to patients. Please contact the MedMinder administrator.')
    return { ok: true }
  }

  @Post('users/:id/suspend') async suspend(@Me() a: any, @Param('id') id: string) {
    const u = await this.db.user.findUnique({ where: { id } })
    if (!u || u.role === 'ADMIN') throw new NotFoundException('User not found (admins cannot be suspended)')
    await this.db.user.update({ where: { id }, data: { status: 'SUSPENDED' } })
    await this.db.refreshToken.deleteMany({ where: { userId: id } })
    await this.acc.log(a.id, 'ADMIN_SUSPEND', u.email)
    return { ok: true }
  }

  @Post('users/:id/reactivate') async reactivate(@Me() a: any, @Param('id') id: string) {
    const t = await this.db.user.findUnique({ where: { id } })
    if (!t || t.role === 'ADMIN') throw new NotFoundException('User not found')
    if (t.status !== 'SUSPENDED') throw new BadRequestException('Only suspended accounts can be reactivated')
    const u = await this.db.user.update({ where: { id }, data: { status: 'ACTIVE' } }) // email verification and doctor approval are untouched
    await this.acc.log(a.id, 'ADMIN_REACTIVATE', u.email)
    return { ok: true }
  }

  @Get('logs') async logs(@Query('take') take?: string) {
    const logs = await this.db.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Number(take) || 100, 500) })
    const users = await this.db.user.findMany({ where: { id: { in: logs.map((l) => l.userId).filter(Boolean) as string[] } }, select: { id: true, email: true } })
    const m = new Map(users.map((u) => [u.id, u.email]))
    return logs.map((l) => ({ ...l, user: l.userId ? m.get(l.userId) || l.userId : null }))
  }

  @Get('stats') async stats() {
    const t0 = Date.now()
    await this.db.user.count()
    const dbMs = Date.now() - t0
    const day = new Date(Date.now() - 864e5)
    const week = new Date(Date.now() - 7 * 864e5)
    const [users, patients, caregivers, doctors, meds, dosesToday, missedToday, notifToday, suspended, unverified, newUsers7d, pendingDoctors] = await Promise.all([
      this.db.user.count(), this.db.user.count({ where: { role: 'PATIENT' } }), this.db.user.count({ where: { role: 'CAREGIVER' } }), this.db.user.count({ where: { role: 'DOCTOR' } }),
      this.db.medication.count({ where: { status: 'ACTIVE' } }), this.db.doseLog.count({ where: { scheduledAt: { gte: day } } }),
      this.db.doseLog.count({ where: { scheduledAt: { gte: day }, status: 'MISSED' } }), this.db.notification.count({ where: { createdAt: { gte: day } } }),
      this.db.user.count({ where: { status: 'SUSPENDED' } }), this.db.user.count({ where: { emailVerified: false, role: { not: 'ADMIN' } } }), this.db.user.count({ where: { createdAt: { gte: week }, role: { not: 'ADMIN' } } }),
      this.db.user.count({ where: { role: 'DOCTOR', doctorApproval: 'PENDING' } }),
    ])
    return { users, patients, caregivers, doctors, suspended, unverified, newUsers7d, pendingDoctors, activeMedications: meds, dosesLast24h: dosesToday, missedLast24h: missedToday, notificationsLast24h: notifToday, dbLatencyMs: dbMs, uptimeSeconds: Math.round(process.uptime()), memoryMb: Math.round(process.memoryUsage().rss / 1048576) }
  }

  // medication library (content management)
  @Post('library')
  add(@Body() b: any) {
    const data = parse(lib, b)
    return this.db.libraryMed.create({ data: data as any })
  }

  @Patch('library/:id')
  edit(@Param('id') id: string, @Body() b: any) {
    return this.db.libraryMed.update({ where: { id }, data: parse(lib.partial(), b) as any })
  }

  @Delete('library/:id') async del(@Param('id') id: string) {
    await this.db.libraryMed.delete({ where: { id } })
    return { ok: true }
  }
}
