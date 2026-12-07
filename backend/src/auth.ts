import { BadRequestException, Body, Controller, ForbiddenException, Post, Req, UnauthorizedException } from '@nestjs/common'
import { sameName } from './privacy'
import { JwtService } from '@nestjs/jwt'
import * as bcrypt from 'bcryptjs'
import * as crypto from 'crypto'
import { z } from 'zod'
import { Notifier } from './services'
import { APP_URL, Access, Mailer, Me, PrismaService, Public, limit, parse, passwordSchema, publicUser, rand, sha, tzSchema } from './common'

@Controller('auth')
export class AuthController {
  constructor(private db: PrismaService, private jwt: JwtService, private mail: Mailer, private acc: Access, private nt: Notifier) {}

  private async sendVerify(u: any) {
    const t = rand()
    await this.db.user.update({ where: { id: u.id }, data: { verifyToken: sha(t), verifyExpires: new Date(Date.now() + 24 * 3600e3) } })
    await this.mail.send(u.email, 'Verify your MedMinder account', `Hi ${u.name},\n\nVerify your email: ${APP_URL()}/verify?token=${t}\n\nThis link expires in 24 hours.`)
  }

  private async issue(u: any) {
    const refresh = rand()
    await this.db.refreshToken.create({ data: { userId: u.id, tokenHash: sha(refresh), expiresAt: new Date(Date.now() + 7 * 864e5) } })
    return { accessToken: this.jwt.sign({ sub: u.id, role: u.role }), refreshToken: refresh, user: publicUser(u) }
  }

  @Public() @Post('register')
  async register(@Req() req: any, @Body() b: any) {
    limit('reg:' + req.ip, 10, 3600e3)
    const d = parse(z.object({
      email: z.string().trim().email(), password: passwordSchema, name: z.string().trim().min(1).max(100), role: z.enum(['PATIENT', 'CAREGIVER', 'DOCTOR']).default('PATIENT'), timezone: tzSchema.default('UTC'),
      // doctors only: checked by the admin before the account can be used
      licenseNumber: z.string().trim().max(60).optional(), licenseAuthority: z.string().trim().max(120).optional(), specialty: z.string().trim().max(80).optional(), hospital: z.string().trim().max(120).optional(),
      certificate: z.string().max(700000).regex(/^data:image\/(png|jpe?g|webp);base64,/, 'Certificate must be a picture').optional().or(z.literal('')),
    }).superRefine((v, ctx) => {
      if (v.role !== 'DOCTOR') return
      for (const [k, l] of [['licenseNumber', 'Medical license number'], ['licenseAuthority', 'Issuing medical council or authority'], ['specialty', 'Specialty'], ['hospital', 'Hospital or clinic']] as const)
        if (!(v as any)[k]?.trim()) ctx.addIssue({ code: 'custom', path: [k], message: `${l} is required for doctors` })
    }), b)
    const email = d.email.toLowerCase()
    // the administrator account can only be the one created from backend/.env: nobody can sign up with (or as) it
    if (email === (process.env.ADMIN_EMAIL || '').trim().toLowerCase()) throw new BadRequestException('This email address is reserved. Please use a different email.')
    if (!this.mail.enabled && !this.mail.consoleMode) throw new BadRequestException('Email sending is not configured on the server (SMTP settings missing). Please contact the administrator.')
    const passwordHash = await bcrypt.hash(d.password, 10)
    const doc = d.role === 'DOCTOR'
      ? { doctorApproval: 'PENDING', discoverable: true, available: false, licenseNumber: d.licenseNumber, licenseAuthority: d.licenseAuthority, specialty: d.specialty, hospital: d.hospital, certificate: d.certificate || null, hasCertificate: !!d.certificate }
      : { doctorApproval: null, discoverable: false }
    const existing = await this.db.user.findUnique({ where: { email } })
    let u: any
    if (existing) {
      // an unconfirmed sign-up can be redone (new details + new confirmation email); a confirmed one cannot
      if (existing.emailVerified) throw new BadRequestException('This email is already registered. Please log in or use "Forgot password".')
      u = await this.db.user.update({ where: { id: existing.id }, data: { name: d.name, role: d.role, timezone: d.timezone, passwordHash, ...doc } })
    } else {
      u = await this.db.user.create({ data: { email, name: d.name, role: d.role, timezone: d.timezone, passwordHash, channels: ['INAPP', 'EMAIL'], ...doc } })
      await this.acc.log(u.id, 'REGISTER')
    }
    try { await this.sendVerify(u) } catch { throw new BadRequestException('Your account was created, but we could not send the confirmation email. Please try "Resend verification" in a few minutes, or contact the administrator and they can verify your account for you.') }
    return { message: d.role === 'DOCTOR' ? `We sent a confirmation email to ${email}. After you confirm it, your doctor application goes to the MedMinder admin for review. You will get an email as soon as it is approved, and you can log in after that.` : `We sent a confirmation email to ${email}. Click the link in it to activate your account (the link is valid for 24 hours).` }
  }

  @Public() @Post('verify')
  async verify(@Body() b: any) {
    const { token } = parse(z.object({ token: z.string() }), b)
    const u = await this.db.user.findFirst({ where: { verifyToken: sha(token) } })
    if (!u) throw new BadRequestException('This verification link is invalid or was already used. If you already confirmed your email, just log in. Otherwise request a new link below.')
    if (!u.verifyExpires || u.verifyExpires < new Date()) throw new BadRequestException('This verification link has expired (links last 24 hours). Please request a new one below.')
    await this.db.user.update({ where: { id: u.id }, data: { emailVerified: true, verifyToken: null, verifyExpires: null } })
    if (u.role === 'DOCTOR' && u.doctorApproval === 'PENDING') {
      this.mail.send(u.email, 'MedMinder - your doctor application is with the admin', `Hi ${u.name},\n\nThank you for confirming your email. Your doctor application (license ${u.licenseNumber || '-'}, ${u.licenseAuthority || '-'}) is now waiting for the MedMinder admin to review it. You will receive an email as soon as it is approved, and you can log in after that.`).catch((e) => console.error('mail failed:', e.message))
      const admin = await this.db.user.findFirst({ where: { role: 'ADMIN' } })
      if (admin) this.nt.notify(admin.id, 'DOCTOR_APPLICATION', 'New doctor application', `${u.name} (${u.specialty || 'doctor'}, ${u.hospital || '-'}) is waiting for approval.`, { inAppOnly: true }).catch(() => null)
      return { message: 'Email confirmed. Your doctor application is now with the MedMinder admin. You will get an email as soon as it is approved, and you can log in after that.' }
    }
    this.mail.send(u.email, 'Welcome to MedMinder - thank you for joining', `Hi ${u.name},\n\nThank you for creating your MedMinder account. Your email is now confirmed and your account is ready.\n\nLog in here: ${APP_URL()}/login\n\nWith MedMinder you can set up your medications, get reminders, and share your progress with caregivers and doctors you choose.`).catch((e) => console.error('welcome mail failed:', e.message))
    return { message: 'Email confirmed. Thank you! A welcome email is on its way. You can now log in.' }
  }

  @Public() @Post('resend')
  async resend(@Body() b: any) {
    const { email } = parse(z.object({ email: z.string().trim().email() }), b)
    limit('resend:' + email.toLowerCase(), 5, 3600e3)
    await this.mail.ready() // same honest error for everyone when the mail server is down
    const u = await this.db.user.findUnique({ where: { email: email.toLowerCase() } })
    if (u && !u.emailVerified && u.status !== 'DEACTIVATED') await this.sendVerify(u).catch((e) => console.error('resend failed for', u.email, e.message))
    return { message: 'If that account exists and is not yet confirmed, a new confirmation email was sent. Check your spam folder too. The link is valid for 24 hours.' }
  }

  @Public() @Post('login')
  async login(@Req() req: any, @Body() b: any) {
    const d = parse(z.object({ email: z.string(), password: z.string(), otp: z.string().optional() }), b)
    limit('login:' + req.ip + ':' + d.email.toLowerCase(), 10, 15 * 60e3)
    const u = await this.db.user.findUnique({ where: { email: d.email.toLowerCase() } })
    if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) throw new UnauthorizedException('Invalid email or password')
    if (u.status === 'SUSPENDED') throw new ForbiddenException('This account is suspended')
    if (!u.emailVerified) throw new ForbiddenException('Please confirm your email first. Check your inbox (and spam), or use "Resend verification". If no email arrives, contact the administrator.')
    if (u.role === 'DOCTOR' && u.doctorApproval === 'PENDING') throw new ForbiddenException('Your doctor application is still waiting for approval by the MedMinder admin. You will get an email as soon as it is approved.')
    if (u.role === 'DOCTOR' && u.doctorApproval === 'REJECTED') throw new ForbiddenException('Your doctor application was not approved. Please contact the MedMinder admin.')
    if (u.twoFactorEnabled) {
      if (!d.otp) {
        const code = String(crypto.randomInt(100000, 1000000))
        await this.db.user.update({ where: { id: u.id }, data: { otpHash: sha(code), otpExpires: new Date(Date.now() + 10 * 60e3) } })
        await this.mail.send(u.email, 'Your MedMinder login code', `Your code is ${code}. It expires in 10 minutes.`)
        return { twoFactorRequired: true }
      }
      if (!u.otpHash || !u.otpExpires || u.otpExpires < new Date() || u.otpHash !== sha(d.otp)) throw new UnauthorizedException('Invalid or expired code')
      await this.db.user.update({ where: { id: u.id }, data: { otpHash: null, otpExpires: null } })
    }
    let user = u
    if (u.status === 'DEACTIVATED') user = await this.db.user.update({ where: { id: u.id }, data: { status: 'ACTIVE' } }) // logging in reactivates
    await this.acc.log(u.id, 'LOGIN')
    return this.issue(user)
  }

  @Public() @Post('refresh')
  async refresh(@Body() b: any) {
    const { refreshToken } = parse(z.object({ refreshToken: z.string() }), b)
    const t = await this.db.refreshToken.findUnique({ where: { tokenHash: sha(refreshToken) } })
    if (!t || t.expiresAt < new Date()) throw new UnauthorizedException('Session expired')
    await this.db.refreshToken.delete({ where: { id: t.id } }) // rotate
    const u = await this.db.user.findUnique({ where: { id: t.userId } })
    if (!u || u.status !== 'ACTIVE' || !u.emailVerified) throw new UnauthorizedException('Account inactive')
    if (u.role === 'DOCTOR' && (u.doctorApproval === 'PENDING' || u.doctorApproval === 'REJECTED')) throw new UnauthorizedException('Doctor account not approved')
    return this.issue(u)
  }

  @Public() @Post('logout')
  async logout(@Body() b: any) {
    if (b?.refreshToken) await this.db.refreshToken.deleteMany({ where: { tokenHash: sha(String(b.refreshToken)) } })
    return { ok: true }
  }

  /** Password recovery: needs the registered email AND full name. The answer is always the same, so nobody can find out whether an address has an account. */
  @Public() @Post('forgot')
  async forgot(@Body() b: any) {
    const d = parse(z.object({ email: z.string().trim().email(), name: z.string().trim().min(2).max(100) }), b)
    const email = d.email.toLowerCase()
    limit('forgot:' + email, 5, 3600e3)
    await this.mail.ready()
    const u = await this.db.user.findUnique({ where: { email } })
    if (u && u.status !== 'DEACTIVATED' && sameName(u.name, d.name)) {
      try {
        if (!u.emailVerified) await this.sendVerify(u) // never confirmed: the right email to send is the confirmation link
        else {
          const t = rand()
          await this.db.user.update({ where: { id: u.id }, data: { resetToken: sha(t), resetExpires: new Date(Date.now() + 3600e3) } })
          await this.mail.send(u.email, 'Reset your MedMinder password', `Hi ${u.name},\n\nWe received a request to reset your MedMinder password. Click this link to choose a new one: ${APP_URL()}/reset?token=${t}\n\nThis link expires in 1 hour. If you did not ask for this, ignore this email - your password stays the same.`)
        }
      } catch (e: any) { console.error('forgot-password email failed for', u.email, e.message) }
    }
    return { message: 'If the details match a MedMinder account, we sent a password reset email. Check your inbox and spam folder. The link is valid for 1 hour.' }
  }

  /** People who never received their confirmation email can ask the administrator to look at their account. The answer never reveals whether an account exists. */
  @Public() @Post('help')
  async help(@Req() req: any, @Body() b: any) {
    const d = parse(z.object({ email: z.string().trim().email(), name: z.string().trim().min(2).max(100), message: z.string().trim().max(500).optional() }), b)
    limit('help:' + req.ip, 5, 3600e3); limit('help:' + d.email.toLowerCase(), 3, 24 * 3600e3)
    const u = await this.db.user.findUnique({ where: { email: d.email.toLowerCase() }, select: { id: true, role: true, emailVerified: true } })
    const admin = await this.db.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } })
    if (admin && u && !u.emailVerified && u.role !== 'ADMIN') {
      await this.acc.log(u.id, 'VERIFY_HELP', d.message || '')
      await this.nt.notify(admin.id, 'VERIFY_HELP', 'Account needs manual verification', `${d.name} (${d.email.toLowerCase()}, ${u.role.toLowerCase()}) did not receive the verification email${d.message ? ': ' + d.message : '.'} Review the account in Users and verify it if it is genuine.`, { inAppOnly: true }).catch(() => null)
    }
    return { message: 'Thank you. If this email belongs to an unconfirmed account, the administrator was told and can verify it after reviewing your details.' }
  }

  @Public() @Post('reset')
  async reset(@Body() b: any) {
    const d = parse(z.object({ token: z.string(), password: passwordSchema }), b)
    const u = await this.db.user.findFirst({ where: { resetToken: sha(d.token) } })
    if (!u || !u.resetExpires || u.resetExpires < new Date()) throw new BadRequestException('This reset link is invalid or has expired. Please request a new one from the "Forgot password" page.')
    await this.db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(d.password, 10), resetToken: null, resetExpires: null } })
    await this.db.refreshToken.deleteMany({ where: { userId: u.id } })
    this.mail.send(u.email, 'Your MedMinder password was changed', `Hi ${u.name},\n\nYour password was just changed. If this was you, no action is needed.\n\nIf it was not you, reset your password immediately: ${APP_URL()}/forgot`).catch(() => null)
    return { message: 'Password updated. You can log in now.' }
  }

  @Post('change-password')
  async change(@Me() u: any, @Body() b: any) {
    const d = parse(z.object({ current: z.string(), password: passwordSchema }), b)
    if (!(await bcrypt.compare(d.current, u.passwordHash))) throw new BadRequestException('Current password is incorrect')
    await this.db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(d.password, 10) } })
    await this.db.refreshToken.deleteMany({ where: { userId: u.id } })
    return { message: 'Password changed. Please log in again on other devices.' }
  }
}
