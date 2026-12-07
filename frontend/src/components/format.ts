export const CATEGORIES = [
  'Plomería',
  'Electricidad',
  'Cerrajería',
  'Carpintería',
  'Pintura',
  'Electrodomésticos',
]

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

export function money(value: string | number): string {
  return MXN.format(Number(value))
}

export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

export const STATUS_LABELS: Record<import('../api/types').OrderStatus, string> = {
  OPEN_FOR_QUOTES: 'Abierto',
  QUOTES_RECEIVED: 'Con cotizaciones',
  IN_PROGRESS: 'En curso',
  PENDING_PAYMENT: 'Por cobrar',
  PAID_DELIVERED: 'Pagado',
  COMPLETED_RATED: 'Calificado',
}
