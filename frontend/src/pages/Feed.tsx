import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { Composer } from '../components/Composer'
import { CATEGORIES } from '../components/format'
import { JobCard } from '../components/JobCard'
import { ErrorNote, Loading, Pagination } from '../components/ui'
import { useIdentity } from '../identity/IdentityContext'

export function Feed() {
  const [identity] = useIdentity()
  const [params, setParams] = useSearchParams()
  const [published, setPublished] = useState<number>()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)

  const orders = useApi(
    () => api.listOrders({ q, category, page, page_size: 8 }),
    JSON.stringify([q, category, page]),
    () => 8000,
  )

  function filter(next: { category?: string; page?: number }) {
    const values = { q, category, page: 1, ...next }
    const search = new URLSearchParams()
    if (values.q) search.set('q', values.q)
    if (values.category) search.set('category', values.category)
    if (values.page > 1) search.set('page', String(values.page))
    setParams(search)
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
      <div className="flex gap-2 overflow-x-auto pb-1">
        {['', ...CATEGORIES].map((option) => (
          <button
            key={option || 'todas'}
            type="button"
            aria-pressed={category === option}
            onClick={() => filter({ category: option })}
            className={`shrink-0 cursor-pointer rounded-full border px-3 py-1 text-sm font-semibold ${category === option ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
          >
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
      {orders.data?.items.length === 0 && <p className="card text-center text-slate-500">No hay trabajos con esos filtros.</p>}
      {orders.data?.items.map((order) => (
        <JobCard key={order.id} order={order} highlight={order.id === published} />
      ))}
      {orders.data && <Pagination page={page} totalPages={orders.data.total_pages} onChange={(next) => filter({ page: next })} />}
    </>
  )
}
