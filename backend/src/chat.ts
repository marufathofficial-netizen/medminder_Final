import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Post, Query } from '@nestjs/common'
import { z } from 'zod'
import { Me, PrismaService, limit, parse } from './common'
import { listed, PUBLIC_SELECT } from './people'
import { Gateway } from './services'

const ID = /^[a-f\d]{24}$/i
const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a])

/** Chat between patients, doctors and caregivers, plus a support line to the admin. The admin only ever sees support chats, never private ones. */
@Controller('chat')
export class ChatController {
  constructor(private db: PrismaService, private gw: Gateway) {}

  private async linked(a: string, b: string) {
    return !!(await this.db.link.findFirst({ where: { status: 'ACTIVE', OR: [{ patientId: a, memberId: b }, { patientId: b, memberId: a }] } }))
  }
  private async blocked(a: string, b: string) {
    return !!(await this.db.block.findFirst({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } }))
  }
  /** You may chat with: your care team, anyone listed in the directory, and the admin (support). The admin may chat with anyone. */
  private async allowed(me: any, other: any) {
    if (me.id === other.id) return false
    if (me.role === 'ADMIN' || other.role === 'ADMIN') return true
    return listed(other) || (await this.linked(me.id, other.id))
  }
  private async open(me: any, other: any, support = false) {
    const [userA, userB] = pair(me.id, other.id)
    return this.db.conversation.upsert({ where: { userA_userB: { userA, userB } }, create: { userA, userB, support: support || me.role === 'ADMIN' || other.role === 'ADMIN' }, update: {} })
  }
  private async mine(me: any, cid: string) {
    if (!ID.test(cid)) throw new NotFoundException()
    const c = await this.db.conversation.findUnique({ where: { id: cid } })
    if (!c || (c.userA !== me.id && c.userB !== me.id)) throw new NotFoundException('Conversation not found')
    return c
  }
  private view(c: any, meId: string, other: any) {
    const a = c.userA === meId
    return {
      id: c.id, support: c.support, lastText: c.lastText, lastAt: c.lastAt, unread: a ? c.unreadA : c.unreadB,
      // the admin is shown as "Admin" (support) and nothing else about the account is exposed
      other: other ? { id: other.id, name: other.name, role: other.role, avatar: other.avatar || null, specialty: other.role === 'DOCTOR' ? other.specialty || null : null } : null,
    }
  }

  @Get('conversations')
  async list(@Me() u: any) {
    const cs = await this.db.conversation.findMany({ where: { OR: [{ userA: u.id }, { userB: u.id }], ...(u.role === 'ADMIN' ? { support: true } : {}) }, orderBy: { lastAt: 'desc' }, take: 100 })
    const ids = cs.map((c) => (c.userA === u.id ? c.userB : c.userA))
    const people = await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, role: true, avatar: true, specialty: true } })
    const by = new Map(people.map((p) => [p.id, p]))
    const blocks = await this.db.block.findMany({ where: { blockerId: u.id }, select: { blockedId: true } })
    const bl = new Set(blocks.map((b) => b.blockedId))
    return cs.map((c) => { const oid = c.userA === u.id ? c.userB : c.userA; return { ...this.view(c, u.id, by.get(oid)), blocked: bl.has(oid) } })
  }

  @Post('start')
  async start(@Me() u: any, @Body() b: any) {
    const { userId } = parse(z.object({ userId: z.string().regex(ID) }), b)
    const other = await this.db.user.findUnique({ where: { id: userId }, select: { ...PUBLIC_SELECT } })
    if (!other || other.status !== 'ACTIVE' || !(await this.allowed(u, other))) throw new ForbiddenException('You cannot message this person')
    if (await this.blocked(u.id, other.id)) throw new ForbiddenException('You cannot message this person')
    return this.view(await this.open(u, other), u.id, other)
  }

  /** "Ask the admin": opens (or reuses) the support chat. */
  @Post('support')
  async support(@Me() u: any) {
    if (u.role === 'ADMIN') throw new BadRequestException('You are the admin')
    const admin = await this.db.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true, name: true, role: true, avatar: true, status: true } })
    if (!admin) throw new NotFoundException('Support is not available right now')
    return this.view(await this.open(u, admin, true), u.id, admin)
  }

  @Get(':cid/messages')
  async messages(@Me() u: any, @Param('cid') cid: string, @Query('before') before?: string, @Query('take') take?: string) {
    await this.mine(u, cid)
    const items = await this.db.message.findMany({ where: { conversationId: cid, ...(before ? { createdAt: { lt: new Date(before) } } : {}) }, orderBy: { createdAt: 'desc' }, take: Math.min(Number(take) || 40, 100) })
    return items.reverse()
  }

  @Post(':cid/messages')
  async send(@Me() u: any, @Param('cid') cid: string, @Body() b: any) {
    limit('chat:' + u.id, 40, 60e3)
    const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), b)
    const c = await this.mine(u, cid)
    const oid = c.userA === u.id ? c.userB : c.userA
    const other = await this.db.user.findUnique({ where: { id: oid } })
    if (!other || other.status !== 'ACTIVE') throw new ForbiddenException('This person is not available')
    if (await this.blocked(u.id, oid)) throw new ForbiddenException('You cannot message this person')
    const m = await this.db.message.create({ data: { conversationId: cid, senderId: u.id, body } })
    await this.db.conversation.update({ where: { id: cid }, data: { lastText: body.slice(0, 120), lastAt: m.createdAt, ...(c.userA === u.id ? { unreadB: { increment: 1 } } : { unreadA: { increment: 1 } }) } })
    this.gw.emit(oid, 'chat', { conversationId: cid, message: m, from: { id: u.id, name: u.name } })
    this.gw.emit(u.id, 'chat', { conversationId: cid, message: m, mine: true })
    return m
  }

  @Post(':cid/read')
  async read(@Me() u: any, @Param('cid') cid: string) {
    const c = await this.mine(u, cid)
    await this.db.conversation.update({ where: { id: cid }, data: c.userA === u.id ? { unreadA: 0 } : { unreadB: 0 } })
    return { ok: true }
  }

  @Post('block/:id')
  async block(@Me() u: any, @Param('id') id: string) {
    if (!ID.test(id)) throw new NotFoundException()
    const t = await this.db.user.findUnique({ where: { id } })
    if (!t || t.role === 'ADMIN') throw new BadRequestException('You cannot block this account')
    await this.db.block.upsert({ where: { blockerId_blockedId: { blockerId: u.id, blockedId: id } }, create: { blockerId: u.id, blockedId: id }, update: {} })
    return { ok: true }
  }

  @Delete('block/:id')
  async unblock(@Me() u: any, @Param('id') id: string) {
    if (!ID.test(id)) throw new NotFoundException()
    await this.db.block.deleteMany({ where: { blockerId: u.id, blockedId: id } })
    return { ok: true }
  }
}
