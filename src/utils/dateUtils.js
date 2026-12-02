/**
 * Display helpers only. The app no longer generates or assigns meeting dates.
 */

/** Local YYYY-MM-DD (avoids the UTC shift of toISOString). */
export function formatDate(date = new Date()) {
  const d = new Date(date)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** e.g. "May 27, 2026" */
export function formatDateDisplay(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

/** e.g. "Dec 2, 2026 · 15:25" */
export function formatDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${d.toLocaleTimeString(
    'en-US',
    { hour: '2-digit', minute: '2-digit', hour12: false }
  )}`
}

/** Compact relative label used in the activity feed. */
export function relativeTime(value) {
  if (!value) return ''
  const diff = Date.now() - new Date(value).getTime()
  const minutes = Math.round(diff / 60000)
  if (!Number.isFinite(minutes)) return ''
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} d ago`
  return formatDateDisplay(value)
}
