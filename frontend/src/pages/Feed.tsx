import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { Composer } from '../components/Composer'
import { CATEGORIES } from '../components/format'
import { categoryIcon, Icon } from '../components/icons'
import { JobCard } from '../components/JobCard'
import { EmptyState, ErrorNote, Loading, Pagination } from '../components/ui'
import { useIdentity } from '../identity/IdentityContext'

export function Feed() {
  const [identity] = useIdentity()
  const [params, setParams] = useSearchParams()
  const [published, setPublished] = useState<number>()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)

  const isClient = identity.role === 'client'
  // El cliente ve sus solicitudes; el técnico, lo que todavía admite cotización.
  const scope = identity.role === 'client' ? { client_name: identity.name } : { open_only: 'true' }

  const orders = useApi(
    () => api.listOrders({ ...scope, q, category, page, page_size: 8 }),
    JSON.stringify([identity, q, category, page]),
    () => 8000,
  )

  // Al cambiar de usuario la página guardada en la URL puede ya no existir.
  const totalPages = orders.data?.total_pages
  useEffect(() => {
    if (totalPages !== undefined && page > Math.max(1, totalPages)) filter({ page: 1 }, true) // sin atrapar el botón Atrás
  })

  function filter(next: { category?: string; page?: number }, replace = false) {
    const values = { q, category, page: 1, ...next }
    const search = new URLSearchParams()
    if (values.q) search.set('q', values.q)
    if (values.category) search.set('category', values.category)
    if (values.page > 1) search.set('page', String(values.page))
    setParams(search, { replace })
  }

  return (
    <>
      {identity.role === 'client' && (
        <Composer
          onPublished={(order) => {
            setPublished(order.id)
            // Sin filtros para que el trabajo recién publicado se vea.
            setParams(new URLSearchParams())
            orders.reload()
          }}
        />
      )}
      <div className="flex items-baseline justify-between pt-1">
        <h1 className="text-lg font-semibold">{isClient ? 'Mis solicitudes' : 'Trabajos disponibles'}</h1>
        {orders.data && <span className="text-sm text-slate-500 tabular-nums">{orders.data.total} {orders.data.total === 1 ? 'resultado' : 'resultados'}</span>}
      </div>
      <div className="flex gap-2 overflow-x-auto p-0.5">
        {['', ...CATEGORIES].map((option) => (
          <button
            key={option || 'todas'}
            type="button"
            aria-pressed={category === option}
            onClick={() => filter({ category: option })}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${category === option ? 'border-ink-800 bg-ink-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'}`}
          >
            {option && <Icon name={categoryIcon(option)} className="h-3.5 w-3.5" />}
            {option || 'Todos'}
          </button>
        ))}
      </div>
      {q && (
        <p className="text-sm text-slate-500">
          Resultados para «{q}» ·{' '}
          <button type="button" className="cursor-pointer font-semibold text-brand-700" onClick={() => setParams(new URLSearchParams())}>
            Quitar
          </button>
        </p>
      )}
      <ErrorNote message={orders.error} />
      {orders.loading && <Loading />}
      {orders.data?.items.length === 0 && (
        <EmptyState>
          {isClient && !q && !category ? 'Aún no tienes solicitudes. Publica la primera arriba.' : 'No hay trabajos con esos filtros.'}
        </EmptyState>
      )}
      {orders.data?.items.map((order) => (
        <JobCard key={order.id} order={order} highlight={order.id === published} />
      ))}
      {orders.data && <Pagination page={page} totalPages={orders.data.total_pages} onChange={(next) => filter({ page: next })} />}
    </>
  )
}
