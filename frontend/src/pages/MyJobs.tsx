import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { JobCard } from '../components/JobCard'
import { EmptyState, ErrorNote, Loading, Pagination } from '../components/ui'
import { useIdentity, type Identity } from '../identity/IdentityContext'

function List({ identity }: { identity: Identity }) {
  const [page, setPage] = useState(1)
  const orders = useApi(
    () =>
      api.listOrders({
        ...(identity.role === 'client' ? { client_name: identity.name } : { technician_id: identity.id }),
        page,
        page_size: 8,
      }),
    String(page),
    () => 8000,
  )
  return (
    <>
      <h1 className="text-lg font-semibold">{identity.role === 'client' ? 'Mis solicitudes' : 'Trabajos donde coticé'}</h1>
      <ErrorNote message={orders.error} />
      {orders.loading && <Loading />}
      {orders.data?.items.length === 0 && (
        <EmptyState icon="wrench">
          Aún no tienes trabajos.{' '}
          <Link to="/" className="font-semibold text-brand-700">
            Ir a los trabajos
          </Link>
        </EmptyState>
      )}
      {orders.data?.items.map((order) => <JobCard key={order.id} order={order} />)}
      {orders.data && <Pagination page={page} totalPages={orders.data.total_pages} onChange={setPage} />}
    </>
  )
}

export function MyJobs() {
  const [identity] = useIdentity()
  // Al cambiar de identidad se reinicia la lista y la página.
  const key = identity.role === 'client' ? `c-${identity.name}` : `t-${identity.id}`
  return <List key={key} identity={identity} />
}
