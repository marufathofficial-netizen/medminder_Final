import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { z } from 'zod'
import { Access, Me, PrismaService, parse } from './common'
import { listed, PUBLIC_SELECT } from './people'
import { Notifier, Sync } from './services'

const ID = /^[a-f\d]{24}$/i
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/)

@Controller('patients/:pid/calendar')
export class CalendarController {
  constructor(private db: PrismaService, private acc: Access, private sync: Sync) {}

  /** Doses, notes and appointments for a date range in ONE request (the calendar needs all three at once). */
  @Get()
  async range(@Me() u: any, @Param('pid') pid: string, @Query('from') from: string, @Query('to') to: string) {
    const { id, perms, self } = await this.acc.resolve(u, pid)
    const f = new Date(from), t = new Date(to)
    if (isNaN(+f) || isNaN(+t) || t < f || +t - +f > 100 * 864e5) throw new BadRequestException('Invalid date range')
    const d0 = from.slice(0, 10), d1 = new Date(+t + 864e5).toISOString().slice(0, 10)
    const [doses, notes, appts] = await Promise.all([
      perms.includes('meds') || perms.includes('adherence')
        ? this.db.doseLog.findMany({ where: { patientId: id, scheduledAt: { gte: f, lte: t } }, orderBy: { scheduledAt: 'asc' }, take: 1500, include: { medication: { select: { name: true, dosage: true } } } }) : [],
      self || perms.includes('journal') ? this.db.calendarNote.findMany({ where: { patientId: id, date: { gte: d0, lte: d1 } }, orderBy: { createdAt: 'asc' } }) : [],
      this.db.appointment.findMany({ where: { startsAt: { gte: f, lte: t }, status: { in: ['REQUESTED', 'CONFIRMED'] }, OR: self ? [{ patientId: id }, { doctorId: id }] : [{ patientId: id }] }, orderBy: { startsAt: 'asc' } }),
    ])
    const names = new Map((await this.db.user.findMany({ where: { id: { in: [...new Set(appts.flatMap((a) => [a.patientId, a.doctorId]))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]))
    return { doses, notes, appointments: appts.map((a) => ({ ...a, patientName: names.get(a.patientId), doctorName: names.get(a.doctorId) })) }
  }

  @Post('notes')
  async add(@Me() u: any, @Param('pid') pid: string, @Body() b: any) {
    const { id } = await this.acc.resolve(u, pid, 'edit')
    const d = parse(z.object({
      date: day,
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().max(2000).optional(),
      color: z.enum(['blue', 'green', 'yellow', 'red', 'gray']).optional()
    }), b)

    const n = await this.db.calendarNote.create({
      data: {
        patientId: id,
        createdById: u.id,
        ...(d as any)
      }
    })

    await this.sync.push(id, 'calendar')
    return n
  }

  @Patch('notes/:nid')
  async edit(@Me() u: any, @Param('pid') pid: string, @Param('nid') nid: string, @Body() b: any) {
    const { id } = await this.acc.resolve(u, pid, 'edit')
    if (!ID.test(nid)) throw new NotFoundException()
    const d = parse(z.object({ date: day, title: z.string().trim().min(1).max(120), body: z.string().trim().max(2000).nullable(), color: z.enum(['blue', 'green', 'yellow', 'red', 'gray']) }).partial(), b)
    const r = await this.db.calendarNote.updateMany({ where: { id: nid, patientId: id }, data: d as any })
    if (!r.count) throw new NotFoundException()
    await this.sync.push(id, 'calendar')
    return { ok: true }
  }

  @Delete('notes/:nid')
  async del(@Me() u: any, @Param('pid') pid: string, @Param('nid') nid: string) {
    const { id } = await this.acc.resolve(u, pid, 'edit')
    if (!ID.test(nid)) throw new NotFoundException()
    await this.db.calendarNote.deleteMany({ where: { id: nid, patientId: id } })
    await this.sync.push(id, 'calendar')
    return { ok: true }
  }
}

/** Book a time with a doctor. The doctor confirms or declines; both sides see it on their calendar. */
@Controller('appointments')
export class AppointmentsController {
  constructor(private db: PrismaService, private nt: Notifier) {}

  @Get()
  async mine(@Me() u: any) {
    const items = await this.db.appointment.findMany({ where: { OR: [{ patientId: u.id }, { doctorId: u.id }], startsAt: { gte: new Date(Date.now() - 864e5) } }, orderBy: { startsAt: 'asc' }, take: 100 })
    const names = new Map((await this.db.user.findMany({ where: { id: { in: [...new Set(items.flatMap((a) => [a.patientId, a.doctorId]))] } }, select: { id: true, name: true, avatar: true, specialty: true } })).map((x) => [x.id, x]))
    return items.map((a) => ({ ...a, patient: names.get(a.patientId) || null, doctor: names.get(a.doctorId) || null }))
  }

  @Post()
  async book(@Me() u: any, @Body() b: any) {
    if (u.role !== 'PATIENT') throw new ForbiddenException('Only patients can book appointments')
    const d = parse(z.object({ doctorId: z.string().regex(ID), startsAt: z.string().datetime({ offset: true }), reason: z.string().trim().max(300).optional() }), b)
    const startsAt = new Date(d.startsAt)
    if (startsAt.getTime() < Date.now() + 5 * 60e3) throw new BadRequestException('Choose a time in the future')
    const doc = await this.db.user.findUnique({ where: { id: d.doctorId }, select: PUBLIC_SELECT })
    if (!doc || doc.role !== 'DOCTOR' || !listed(doc)) throw new NotFoundException('Doctor not found')
    const clash = await this.db.appointment.findFirst({ where: { doctorId: doc.id, status: 'CONFIRMED', startsAt: { gt: new Date(+startsAt - 30 * 60e3), lt: new Date(+startsAt + 30 * 60e3) } } })
    if (clash) throw new BadRequestException('The doctor already has a confirmed appointment around that time. Please pick another time.')
    const a = await this.db.appointment.create({ data: { patientId: u.id, doctorId: doc.id, startsAt, reason: d.reason } })
    await this.nt.notify(doc.id, 'APPOINTMENT', 'New appointment request', `${u.name} asked for ${startsAt.toUTCString()}${d.reason ? ': ' + d.reason : ''}. Open Calendar to confirm or decline.`)
    return a
  }

  @Patch(':id')
  async update(@Me() u: any, @Param('id') id: string, @Body() b: any) {
    if (!ID.test(id)) throw new NotFoundException()
    const { status } = parse(z.object({ status: z.enum(['CONFIRMED', 'DECLINED', 'CANCELLED']) }), b)
    const a = await this.db.appointment.findUnique({ where: { id } })
    if (!a || (a.patientId !== u.id && a.doctorId !== u.id)) throw new NotFoundException()
    if (status !== 'CANCELLED' && a.doctorId !== u.id) throw new ForbiddenException('Only the doctor can confirm or decline')
    if (status !== 'CANCELLED' && a.status !== 'REQUESTED') throw new BadRequestException('This request was already answered')
    await this.db.appointment.update({ where: { id }, data: { status } })
    const other = a.doctorId === u.id ? a.patientId : a.doctorId
    const word = status === 'CONFIRMED' ? 'confirmed' : status === 'DECLINED' ? 'declined' : 'cancelled'
    await this.nt.notify(other, 'APPOINTMENT', `Appointment ${word}`, `${u.name} ${word} the appointment on ${a.startsAt.toUTCString()}.`)
    return { ok: true }
  }
}
