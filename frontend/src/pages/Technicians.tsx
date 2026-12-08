import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { CATEGORIES } from '../components/format'
import { Avatar, CategoryTag, EmptyState, ErrorNote, Loading, Pagination, Reputation } from '../components/ui'

export function Technicians() {
  const [filters, setFilters] = useState({ q: '', specialty: '', min_rating: '', sort: 'rating', page: 1 })
  const list = useApi(() => api.listTechnicians({ ...filters, page_size: 10 }), JSON.stringify(filters))
  // Cambiar un filtro regresa a la primera página.
  const update = (next: Partial<typeof filters>) => setFilters({ ...filters, page: 1, ...next })

  return (
    <>
      <h1 className="text-lg font-semibold">Directorio de técnicos</h1>
      <section className="card grid gap-2 p-3 @md:grid-cols-2">
        <input className="field" type="search" placeholder="Buscar por nombre" maxLength={100} value={filters.q} onChange={(e) => update({ q: e.target.value })} />
        <select className="field" aria-label="Especialidad" value={filters.specialty} onChange={(e) => update({ specialty: e.target.value })}>
          <option value="">Todas las especialidades</option>
          {CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
        <select className="field" aria-label="Calificación mínima" value={filters.min_rating} onChange={(e) => update({ min_rating: e.target.value })}>
          <option value="">Cualquier calificación</option>
          <option value="3">★ 3 o más</option>
          <option value="4">★ 4 o más</option>
          <option value="4.5">★ 4.5 o más</option>
        </select>
        <select className="field" aria-label="Ordenar" value={filters.sort} onChange={(e) => update({ sort: e.target.value })}>
          <option value="rating">Mejor calificados</option>
          <option value="jobs">Más trabajos pagados</option>
          <option value="recent">Más recientes</option>
        </select>
      </section>
      <ErrorNote message={list.error} />
      {list.loading && <Loading />}
      {list.data?.items.length === 0 && <EmptyState>No hay técnicos con esos filtros.</EmptyState>}
      <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        {list.data?.items.map((technician) => (
          <Link key={technician.id} to={`/tecnicos/${technician.id}`} className="card flex min-w-0 flex-col gap-3 transition-shadow hover:shadow-raised">
            <span className="flex items-center gap-3">
              <Avatar name={technician.name} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{technician.name}</span>
                <CategoryTag category={technician.specialty} />
              </span>
            </span>
            <span className="block border-t border-slate-100 pt-3">
              <Reputation technician={technician} />
            </span>
          </Link>
        ))}
      </div>
      {list.data && <Pagination page={filters.page} totalPages={list.data.total_pages} onChange={(page) => setFilters({ ...filters, page })} />}
    </>
  )
}
