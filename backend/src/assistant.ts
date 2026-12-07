import { BadRequestException, Body, Controller, Get, HttpException, Post, ServiceUnavailableException } from '@nestjs/common'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { Access, Me, PrismaService, allergyWarnings, limit, parse } from './common'
import { redact } from './privacy'

/** Official, current drug label data from the U.S. FDA (openFDA). Free, no key. Returns null when the drug is not found or the service is unreachable. */
async function fda(name: string) {
  const n = name.replace(/["\\]/g, '').trim()
  if (n.length < 2) return null
  const t = encodeURIComponent(`"${n}"`)
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 7000)
  try {
    const r = await fetch(`https://api.fda.gov/drug/label.json?search=openfda.brand_name:${t}+OR+openfda.generic_name:${t}+OR+openfda.substance_name:${t}&limit=1`, { signal: ctl.signal })
    if (!r.ok) return null
    const x: any = ((await r.json()) as any)?.results?.[0]
    if (!x) return null
    const join = (v: any, n: number) => (Array.isArray(v) ? v.join(' ') : String(v || '')).replace(/\s+/g, ' ').slice(0, n)
    return {
      brand: (x.openfda?.brand_name || []).slice(0, 3) as string[], generic: (x.openfda?.generic_name || []).slice(0, 3) as string[], substances: (x.openfda?.substance_name || []).slice(0, 8) as string[],
      inactive: join(x.inactive_ingredient, 3000), contraindications: join(x.contraindications, 3000), warnings: join(x.warnings || x.warnings_and_cautions, 1200), uses: join(x.indications_and_usage, 400),
    }
  } catch { return null } finally { clearTimeout(timer) }
}

/** The allergy check: the patient's recorded allergies against the medicine's name, its active ingredients, its inactive ingredients and its label warnings. */
export async function allergyCheck(allergies: { substance: string; severity?: string | null }[], medication: string) {
  const info = await fda(medication)
  const terms = [medication, ...(info?.substances || []), ...(info?.generic || []), ...(info?.brand || [])]
  const direct = new Set<string>()
  for (const t of terms) for (const w of allergyWarnings(allergies, t)) direct.add(w.replace('Possible allergy conflict: patient is allergic to ', 'Allergic to '))
  const possible: string[] = []
  for (const a of allergies) {
    const s = a.substance.toLowerCase().trim()
    if (s.length < 3) continue
    if (info?.inactive.toLowerCase().includes(s)) possible.push(`"${a.substance}" appears in the inactive ingredients of the label`)
    else if (info?.contraindications.toLowerCase().includes(s)) possible.push(`the label's contraindications mention "${a.substance}"`)
  }
  const verdict = direct.size ? 'CONFLICT' : possible.length ? 'POSSIBLE' : !allergies.length ? 'NO_ALLERGIES_ON_FILE' : 'NO_MATCH_FOUND'
  return {
    medication, verdict, conflicts: [...direct], possible, allergiesChecked: allergies.map((a) => a.substance),
    ingredients: info ? [...new Set([...info.substances, ...info.generic])].slice(0, 8) : [], uses: info?.uses || null, labelWarnings: info?.warnings || null,
    source: info ? 'U.S. FDA drug label data (openFDA)' : 'No official label found for this name, so only the name and drug families were checked',
    reminder: 'This is a safety aid, not a guarantee. Always confirm with your doctor or pharmacist before taking a new medicine.',
  }
}

const SYSTEM = () => `You are the MedMinder assistant: a friendly health-information helper inside a medication-adherence app. Today is ${new Date().toDateString()}.
You explain medicines, common side effects, medical terms and general healthcare topics in clear, simple language, and you can also answer everyday general questions.
Rules:
- You are not a doctor. Never give a diagnosis. Never tell anyone to start, stop, skip or change the dose of a prescribed medicine: tell them to ask their doctor or pharmacist.
- Say when someone should get professional help, and list warning signs for the topic when relevant. For emergencies (chest pain, trouble breathing, severe allergic reaction, overdose, thoughts of self-harm) tell them to call their local emergency number straight away.
- You cannot see the user's records, allergies, prescriptions or identity. Do not ask for them and tell people not to share private details such as full names, addresses or ID numbers. For checking a medicine against saved allergies, point to the "Check a medicine" tool on this page.
- Use the conversation so far to understand follow-up questions ("its side effects" refers to the medicine just discussed).
- Be accurate. If you are not sure, say so instead of guessing.
- Keep answers short (under 200 words unless asked for more), in short paragraphs or bullet points. Use **bold** for key terms.`

/** The key from backend/.env (a placeholder counts as missing). Never sent to the browser. */
const apiKey = () => { const k = (process.env.GEMINI_API_KEY || '').trim(); return k && !/^your[_ -]|^YOUR_/i.test(k) ? k : '' }
let client: { key: string; ai: GoogleGenAI } | null = null
const gemini = (key: string) => { if (!client || client.key !== key) client = { key, ai: new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 120000 } }) }; return client.ai }
/** Free-tier text models (checked against Google's pricing page): the main one first, then a fallback used when the first is overloaded, rate limited or unavailable. */
const models = () => [process.env.GEMINI_MODEL || 'gemini-3.7-flash', process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash'].filter((m, i, a) => m && a.indexOf(m) === i)
const httpCode = (e: any) => Number(e?.status ?? e?.code ?? e?.error?.code ?? 0)
const errText = (e: any) => String(e?.message || e)

@Controller('assistant')
export class AssistantController {
  constructor(private db: PrismaService, private acc: Access) {}

  /** Lets the page show a clear configuration message instead of pretending the assistant works. */
  @Get('status') status() { return { ai: !!apiKey(), provider: 'gemini', model: models()[0] } }

  /** The medicine checker. Independent of the AI chat; works without any key. */
  @Post('allergy-check')
  async check(@Me() u: any, @Body() b: any) {
    limit('ac:' + u.id, 30, 60e3)
    const d = parse(z.object({ medication: z.string().trim().min(2).max(80), patientId: z.string().optional() }), b)
    const { id } = await this.acc.resolve(u, d.patientId || 'me')
    const allergies = await this.db.allergy.findMany({ where: { patientId: id }, select: { substance: true, severity: true } })
    return allergyCheck(allergies, d.medication)
  }

  /**
   * ChatGPT-style chat powered by Google Gemini. Stateless on purpose: the browser keeps the conversation and sends the last messages with every question,
   * so nothing is stored on the server or in MongoDB, and "new chat" really forgets everything. No account data (name, email, records, allergies) is sent to Google;
   * emails and phone numbers typed into a message are removed before sending.
   */
  @Post('chat')
  async chat(@Me() u: any, @Body() b: any) {
    limit('ai:' + u.id, 15, 60e3)
    const key = apiKey()
    if (!key) throw new ServiceUnavailableException('The AI assistant is not configured: GEMINI_API_KEY is missing in backend/.env. Create a free key at https://aistudio.google.com/apikey, add it, and restart the backend.')
    const d = parse(z.object({ messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) })).min(1).max(40) }), b)
    const msgs = d.messages.slice(-8)
    while (msgs.length && msgs[0].role !== 'user') msgs.shift()
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw new BadRequestException('Please type a question first.')
    const contents = msgs.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: redact(m.content) }] }))

    let last: any = null
    for (const model of models()) {
      try {
        const r: any = await gemini(key).models.generateContent({ model, contents, config: { systemInstruction: SYSTEM(), temperature: 0.4, maxOutputTokens: 1024 } })
        const reply = (r.text || '').trim()
        if (reply) return { reply, model }
        const why = r.promptFeedback?.blockReason || r.candidates?.[0]?.finishReason
        return { reply: why && /SAFETY|BLOCK|PROHIBIT/i.test(String(why)) ? "I can't help with that request. Please rephrase your question, or ask a healthcare professional." : 'I could not come up with an answer. Please try rephrasing your question.', model }
      } catch (e: any) {
        last = e
        const c = httpCode(e), m = errText(e)
        console.error(`Gemini error (${model}):`, c || '', m.slice(0, 220)) // never logs the conversation itself
        if (/API key not valid|API_KEY_INVALID|API key expired/i.test(m) || c === 401 || c === 403) break // another model will not fix a key problem
        if ([404, 429, 500, 502, 503, 504].includes(c) || /timeout|timed out|ECONN|fetch failed|ENOTFOUND/i.test(m)) continue
        break
      }
    }
    const c = httpCode(last), m = errText(last)
    if (/API key not valid|API_KEY_INVALID|API key expired/i.test(m) || c === 401) throw new ServiceUnavailableException('The Gemini API key in backend/.env is not valid. Create a new key at https://aistudio.google.com/apikey, replace GEMINI_API_KEY, and restart the backend.')
    if (c === 403) throw new ServiceUnavailableException('Google refused the request (permission denied). Check that the key belongs to a project where the Gemini API is enabled and that the key has no restrictions blocking this server.')
    if (c === 429) throw new HttpException('The free Gemini quota is used up for now (the free tier has per-minute and per-day limits). Please wait a minute and try again.', 429)
    if (c === 404) throw new ServiceUnavailableException(`The Gemini model "${models()[0]}" is not available for this key. Set GEMINI_MODEL in backend/.env to a free-tier model such as gemini-2.5-flash and restart the backend.`)
    if (/timeout|timed out|ECONN|fetch failed|ENOTFOUND/i.test(m)) throw new ServiceUnavailableException('Could not reach Google Gemini. Check the server\'s internet connection and try again.')
    throw new ServiceUnavailableException('The AI service is temporarily unavailable. Please try again in a moment.')
  }
}
