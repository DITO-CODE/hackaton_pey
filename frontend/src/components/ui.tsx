import type { Technician } from '../api/types'

export function Avatar({ name, size = 'h-11 w-11' }: { name: string; size?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('')
  return (
    <span
      aria-hidden
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700`}
    >
      {initials}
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
          <span className="text-amber-500">★</span> {Number(technician.average_rating).toFixed(1)} · {jobs}{' '}
          {jobs === 1 ? 'trabajo pagado' : 'trabajos pagados'}
        </>
      )}
    </span>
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
    <p role="alert" className="animate-shake rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </p>
  )
}

export function Loading() {
  return <p className="py-8 text-center text-slate-400">Cargando…</p>
}
