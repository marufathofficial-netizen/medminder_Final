import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common'
import { Me, PrismaService, publicUser } from './common'

/** fields that are safe to show to other people (never email, phone or the certificate picture) */
export const PUBLIC_SELECT = {
  id: true, name: true, role: true, status: true, avatar: true, specialty: true, hospital: true, bio: true, available: true, availableNote: true,
  licenseAuthority: true, hasCertificate: true, doctorApproval: true, discoverable: true, locationLabel: true, lat: true, lng: true, locationShare: true,
}
const approved = (u: any) => u.role !== 'DOCTOR' || !u.doctorApproval || u.doctorApproval === 'APPROVED'
/** who can appear in the directory: approved doctors (unless they opted out) and people who switched "discoverable" on. Never the admin. */
export const listed = (u: any) => u.status === 'ACTIVE' && u.role !== 'ADMIN' && (u.role === 'DOCTOR' ? approved(u) && u.discoverable !== false : u.discoverable === true)
export const card = (u: any, showLoc: boolean) => ({
  id: u.id, name: u.name, role: u.role, avatar: u.avatar || null,
  specialty: u.role === 'DOCTOR' ? u.specialty || null : null, hospital: u.role === 'DOCTOR' ? u.hospital || null : null, bio: u.bio || null,
  available: u.role === 'DOCTOR' && !!u.available, availableNote: u.role === 'DOCTOR' ? u.availableNote || null : null,
  licenseAuthority: u.role === 'DOCTOR' ? u.licenseAuthority || null : null, hasCertificate: !!u.hasCertificate, verified: u.role === 'DOCTOR' && approved(u),
  location: showLoc && (u.locationLabel || (u.lat != null && u.lng != null)) ? { label: u.locationLabel || null, lat: u.lat ?? null, lng: u.lng ?? null } : null,
})

@Controller()
export class PeopleController {
  constructor(private db: PrismaService) {}

  private async linkedIds(uid: string): Promise<Set<string>> {
    const ls = await this.db.link.findMany({ where: { status: 'ACTIVE', OR: [{ patientId: uid }, { memberId: uid }] }, select: { patientId: true, memberId: true } })
    const s = new Set<string>()
    for (const l of ls) { s.add(l.patientId); if (l.memberId) s.add(l.memberId) }
    s.delete(uid)
    return s
  }
  private locOk = (v: any, u: any, linked: Set<string>) => v.id === u.id || u.locationShare === 'ALL' || (u.locationShare === 'TEAM' && linked.has(u.id))

  /** Everything the app needs on first load in ONE request (instead of four). */
  @Get('bootstrap')
  async bootstrap(@Me() u: any) {
    const [unread, convs] = await Promise.all([
      this.db.notification.count({ where: { userId: u.id, read: false } }),
      this.db.conversation.findMany({ where: { OR: [{ userA: u.id }, { userB: u.id }] }, select: { userA: true, unreadA: true, unreadB: true } }),
    ])
    const chatUnread = convs.reduce((n, c) => n + (c.userA === u.id ? c.unreadA : c.unreadB), 0)
    return { user: publicUser(u), unread, chatUnread }
  }

  /** Find people to connect with. Doctors can be filtered by specialty / availability. */
  @Get('people')
  async search(@Me() u: any, @Query('q') q?: string, @Query('role') role?: string, @Query('specialty') specialty?: string, @Query('available') available?: string) {
    const and: any[] = [{ status: 'ACTIVE' }, { role: { not: 'ADMIN' } }, { id: { not: u.id } }]
    if (role && ['DOCTOR', 'CAREGIVER', 'PATIENT'].includes(role)) and.push({ role })
    if (q?.trim()) and.push({ OR: ['name', 'specialty', 'hospital'].map((f) => ({ [f]: { contains: q.trim(), mode: 'insensitive' } })) })
    if (specialty?.trim()) and.push({ specialty: { contains: specialty.trim(), mode: 'insensitive' } })
    const [rows, linked] = await Promise.all([this.db.user.findMany({ where: { AND: and }, select: PUBLIC_SELECT, take: 300, orderBy: { name: 'asc' } }), this.linkedIds(u.id)])
    let out = rows.filter(listed)
    if (available === '1') out = out.filter((x) => x.role === 'DOCTOR' && x.available)
    out.sort((a, b) => Number(!!b.available) - Number(!!a.available) || a.name.localeCompare(b.name))
    return out.slice(0, 60).map((x) => ({ ...card(x, this.locOk(u, x, linked)), linked: linked.has(x.id) }))
  }

  /** People whose location is shared with me (my care team + people sharing with everyone) for the Map page. */
  @Get('people/map')
  async map(@Me() u: any) {
    const linked = await this.linkedIds(u.id)
    const rows = await this.db.user.findMany({ where: { status: 'ACTIVE', role: { not: 'ADMIN' }, id: { not: u.id }, OR: [{ id: { in: [...linked] } }, { locationShare: 'ALL' }] }, select: PUBLIC_SELECT, take: 200 })
    return rows
      .filter((x) => (linked.has(x.id) || listed(x)) && this.locOk(u, x, linked))
      .map((x) => ({ ...card(x, true), linked: linked.has(x.id) }))
      .filter((x) => x.location)
  }

  @Get('people/:id')
  async one(@Me() u: any, @Param('id') id: string) {
    if (!/^[a-f\d]{24}$/i.test(id)) throw new NotFoundException()
    const [x, linked] = await Promise.all([this.db.user.findUnique({ where: { id }, select: PUBLIC_SELECT }), this.linkedIds(u.id)])
    if (!x || x.status !== 'ACTIVE' || x.role === 'ADMIN' || (!listed(x) && !linked.has(x.id))) throw new NotFoundException('Person not found')
    return { ...card(x, this.locOk(u, x, linked)), linked: linked.has(x.id) }
  }
}
