// Google Maps links that work without any API key.
const q = (l: any) => encodeURIComponent(l?.lat != null && l?.lng != null ? `${l.lat},${l.lng}` : l?.label || '')
export const mapsUrl = (l: any) => `https://www.google.com/maps/search/?api=1&query=${q(l)}`
export const dirUrl = (l: any) => `https://www.google.com/maps/dir/?api=1&destination=${q(l)}`
export const embedUrl = (l: any) => `https://www.google.com/maps?q=${q(l)}&z=15&output=embed`
