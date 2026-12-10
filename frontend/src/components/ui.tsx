import type { OrderStatus, Technician } from '../api/types'
import { STATUS_LABELS } from './format'
import { categoryIcon, Icon, type IconName } from './icons'

const AVATAR_TONES = [
  'bg-ink-800 text-white',
  'bg-brand-600 text-white',
  'bg-teal-700 text-white',
  'bg-indigo-600 text-white',
  'bg-slate-600 text-white',
  'bg-sky-700 text-white',
]

export function Avatar({ name, size = 'h-11 w-11 text-sm' }: { name: string; size?: string }) {
  const words = name.split(/\s+/).filter(Boolean)
  const initials = words
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('')
  // El mismo nombre siempre recibe el mismo tono.
  const tone = AVATAR_TONES[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % AVATAR_TONES.length]
  return (
    <span aria-hidden className={`${size} ${tone} flex shrink-0 items-center justify-center rounded-full font-semibold`}>
      {initials}
    </span>
  )
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" className="tracking-tight text-amber-500" aria-label={`${rating} de 5`}>
      {'★'.repeat(rating)}
      <span aria-hidden className="text-slate-300">
        {'★'.repeat(5 - rating)}
      </span>
    </span>
  )
}

export function Reputation({ technician }: { technician: Technician }) {
  const jobs = technician.completed_jobs_count
  return (
    <span className="text-sm text-slate-500">
      {jobs === 0 && Number(technician.average_rating) === 0 ? (
        'Nuevo en Chambitas'
      ) : (
        <>
          <span className="text-amber-500">★</span>{' '}
          <span className="font-semibold text-slate-800">{Number(technician.average_rating).toFixed(1)}</span> · {jobs}{' '}
          {jobs === 1 ? 'trabajo pagado' : 'trabajos pagados'}
        </>
      )}
    </span>
  )
}

const STATUS_TONES: Record<OrderStatus, string> = {
  OPEN_FOR_QUOTES: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  QUOTES_RECEIVED: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  IN_PROGRESS: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  PENDING_PAYMENT: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  PAID_DELIVERED: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  COMPLETED_RATED: 'bg-slate-100 text-slate-600 ring-slate-500/20',
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${STATUS_TONES[status]}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATUS_LABELS[status]}
    </span>
  )
}

/** El técnico tiene cuenta: el cliente puede pagarle directo, salvo que sea de prueba. */
export function PayableBadge({ demo }: { demo: boolean }) {
  if (demo) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-600/20 ring-inset">
        <Icon name="shield" className="h-3.5 w-3.5" />
        CoDi de prueba ($0.01)
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-brand-600/20 ring-inset">
      <Icon name="shield" className="h-3.5 w-3.5" />
      Cobra con CoDi
    </span>
  )
}

export function CategoryTag({ category }: { category: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
      <Icon name={categoryIcon(category)} className="h-3.5 w-3.5" />
      {category}
    </span>
  )
}

export function EmptyState({ icon = 'search', children }: { icon?: IconName; children: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center text-sm text-slate-500">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <p>{children}</p>
    </div>
  )
}

export function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (page: number) => void
}) {
  if (totalPages <= 1) return null
  return (
    <nav className="flex items-center justify-center gap-3 py-2">
      <button type="button" className="btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Anterior
      </button>
      <span className="text-sm text-slate-500">
        {page} de {totalPages}
      </span>
      <button type="button" className="btn-ghost" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Siguiente
      </button>
    </nav>
  )
}

export function ErrorNote({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="animate-shake rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </p>
  )
}

export function Loading() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Cargando…</span>
      {[0, 1].map((item) => (
        <div key={item} className="card animate-pulse space-y-3">
          <div className="h-3 w-1/3 rounded bg-slate-200" />
          <div className="h-4 w-2/3 rounded bg-slate-200" />
          <div className="h-3 w-full rounded bg-slate-100" />
        </div>
      ))}
    </div>
  )
}
