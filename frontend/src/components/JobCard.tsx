import { Link } from 'react-router-dom'
import type { OrderSummary } from '../api/types'
import { useIdentity } from '../identity/IdentityContext'
import { STATUS_LABELS, timeAgo } from './format'
import { Avatar } from './ui'

export function JobCard({ order, highlight = false }: { order: OrderSummary; highlight?: boolean }) {
  const [identity] = useIdentity()
  const open = order.status === 'OPEN_FOR_QUOTES' || order.status === 'QUOTES_RECEIVED'
  const count = order.quotes_count

  return (
    <article className={`card ${highlight ? 'animate-flash' : ''}`}>
      <header className="flex items-center gap-3">
        <Avatar name={order.client_name} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{order.client_name}</p>
          <p className="text-xs text-slate-500">
            {timeAgo(order.created_at)} · {order.num_ref}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${open ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
          {STATUS_LABELS[order.status]}
        </span>
      </header>
      <h3 className="mt-3 text-lg font-bold break-words">{order.title}</h3>
      <p className="line-clamp-3 break-words whitespace-pre-line text-slate-600">{order.description}</p>
      {order.category && (
        <span className="mt-2 inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          {order.category}
        </span>
      )}
      <footer className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
        <span className="text-sm text-slate-500">
          {count === 0 ? 'Sin cotizaciones aún' : `${count} ${count === 1 ? 'cotización' : 'cotizaciones'}`}
        </span>
        <Link to={`/trabajos/${order.id}`} className={identity.role === 'technician' && open ? 'btn' : 'btn-ghost'}>
          {identity.role === 'technician' && open ? 'Cotizar' : 'Ver detalle'}
        </Link>
      </footer>
    </article>
  )
}
