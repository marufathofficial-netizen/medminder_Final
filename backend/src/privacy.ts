/** Small, dependency-free helpers shared by auth and the AI assistant. */

/** Compares two person names ignoring case, accents, extra spaces and punctuation. */
export const sameName = (a: string, b: string) => {
  const n = (s: string) => (s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff\s]/g, ' ').split(/\s+/).filter(Boolean).join(' ')
  const x = n(a), y = n(b)
  return !!x && x === y
}

/** Removes things that identify a person before text is sent to the AI provider: email addresses, phone numbers and long digit strings (ID / card numbers). */
export const redact = (text: string) =>
  text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email removed]')
    .replace(/\+?\d(?:[\s().-]?\d){8,}/g, '[number removed]')
