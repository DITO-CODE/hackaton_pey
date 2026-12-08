import { Link } from 'react-router-dom'
import type { OrderSummary } from '../api/types'
import { useIdentity } from '../identity/IdentityContext'
import { timeAgo } from './format'
import { categoryIcon, Icon } from './icons'
import { CategoryTag, StatusBadge } from './ui'

export function JobCard({ order, highlight = false }: { order: OrderSummary; highlight?: boolean }) {
  const [identity] = useIdentity()
  const open = order.status === 'OPEN_FOR_QUOTES' || order.status === 'QUOTES_RECEIVED'
  const count = order.quotes_count
  const quoting = identity.role === 'technician' && open

  return (
    <article className={`card transition-shadow hover:shadow-raised ${highlight ? 'animate-flash' : ''}`}>
      <header className="flex flex-wrap items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
          <Icon name={categoryIcon(order.category)} className="h-5 w-5" />
        </span>
        {/* En pantallas angostas el estado baja de línea en vez de aplastar el título. */}
        <div className="min-w-0 flex-1 basis-44">
          <h3 className="font-semibold break-words text-slate-900">{order.title}</h3>
          <p className="text-xs text-slate-500">
            {order.client_name} · {timeAgo(order.created_at)} · {order.num_ref}
          </p>
        </div>
        <span className="ml-auto">
          <StatusBadge status={order.status} />
        </span>
      </header>
      <p className="mt-3 line-clamp-2 text-sm break-words whitespace-pre-line text-slate-600">{order.description}</p>
      <footer className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
        {order.category && <CategoryTag category={order.category} />}
        {identity.role === 'client' && (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Icon name="chat" className="h-3.5 w-3.5" />
            {count === 0 ? 'Sin cotizaciones aún' : `${count} ${count === 1 ? 'cotización' : 'cotizaciones'}`}
          </span>
        )}
        <Link to={`/trabajos/${order.id}`} className={`ml-auto ${quoting ? 'btn' : 'btn-ghost'}`}>
          {quoting ? 'Cotizar' : 'Ver detalle'}
        </Link>
      </footer>
    </article>
  )
}
