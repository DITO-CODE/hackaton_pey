import { useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import type { OrderDetail } from '../api/types'
import { useApi } from '../api/useApi'
import { money, timeAgo } from '../components/format'
import { PaymentPanel } from '../components/PaymentPanel'
import { QuoteComparator } from '../components/QuoteComparator'
import { QuoteForm } from '../components/QuoteForm'
import { Stepper } from '../components/Stepper'
import { Avatar, CategoryTag, ErrorNote, Loading, StatusBadge } from '../components/ui'
import { celebrate } from '../effects/celebrate'
import { useIdentity, viewerParams } from '../identity/IdentityContext'

function pollEvery(order: OrderDetail): number | null {
  if (order.status === 'COMPLETED_RATED') return null
  return order.status === 'PENDING_PAYMENT' ? 3000 : 5000
}

/** Celebra solo cuando el pago llega mientras se está mirando, no al abrir una orden vieja. */
function usePaidCelebration(order: OrderDetail, participant: boolean) {
  const previous = useRef(order.status)
  useEffect(() => {
    const before = previous.current
    previous.current = order.status
    if (before !== 'PENDING_PAYMENT' || order.status !== 'PAID_DELIVERED' || !participant) return
    const demo = order.breakdown?.demo
    celebrate({
      key: `paid-${order.id}`,
      kind: 'paid',
      title: demo ? '¡Pago de prueba confirmado!' : '¡Pago confirmado!',
      amount: demo ? '0.01' : order.breakdown?.total,
      subtitle: demo ? `Modo demostración: llegó a la cuenta del equipo Chambitas · ${order.num_ref}` : order.num_ref,
    })
  }, [order, participant])
}

function Body({ order, reload }: { order: OrderDetail; reload: () => void }) {
  const [identity] = useIdentity()
  const accepted = order.quotes.find((quote) => quote.id === order.accepted_quote_id)
  const open = order.status === 'OPEN_FOR_QUOTES' || order.status === 'QUOTES_RECEIVED'
  // A un cliente el servidor solo le entrega sus propios trabajos.
  const participant =
    identity.role === 'client' || (identity.role === 'technician' && accepted?.technician_id === identity.id)
  usePaidCelebration(order, participant)

  if (identity.role === 'technician') {
    // El servidor solo envía la cotización de este técnico.
    const mine = order.quotes.find((quote) => quote.technician_id === identity.id)
    if (open && !mine) {
      return (
        // La key evita que el borrador de un técnico pase a otro.
        <QuoteForm key={identity.id} orderId={order.id} technicianId={identity.id} onSent={reload} />
      )
    }
    if (open && mine) {
      return (
        <p className="card">
          Ya cotizaste <b>{money(mine.amount)}</b>. Esperando la decisión del cliente.
        </p>
      )
    }
    if (!mine) {
      return <p className="card text-slate-500">Este trabajo ya no admite cotizaciones.</p>
    }
    if (accepted?.technician_id !== identity.id) {
      return <p className="card text-slate-500">El cliente eligió otra cotización.</p>
    }
    return (
      <PaymentPanel
        order={order}
        role="technician"
        technicianName={identity.name}
        canReceive={mine.technician.can_receive_payments}
        reload={reload}
      />
    )
  }

  if (open && order.quotes.length === 0) {
    return <p className="card text-slate-500">Aún no hay cotizaciones. Aparecerán aquí solas.</p>
  }
  return (
    <>
      {accepted && (
        <PaymentPanel
          order={order}
          role="owner"
          technicianName={accepted.technician.name}
          canReceive={accepted.technician.can_receive_payments}
          reload={reload}
        />
      )}
      <QuoteComparator order={order} canAccept={order.status === 'QUOTES_RECEIVED'} onAccepted={reload} />
    </>
  )
}

export function JobDetail() {
  const id = Number(useParams().id)
  const [identity] = useIdentity()
  const order = useApi(
    async () => {
      const missing = new Error('Trabajo no encontrado')
      if (!Number.isInteger(id) || id <= 0) throw missing
      return api.getOrder(id, viewerParams(identity)).catch((error) => {
        throw error instanceof ApiError && error.status === 404 ? missing : error
      })
    },
    // Con la identidad en la clave no se muestran datos del usuario anterior.
    JSON.stringify([id, identity]),
    pollEvery,
  )

  if (!order.data) {
    return order.error ? <ErrorNote message={order.error} /> : <Loading />
  }
  const data = order.data
  return (
    <>
      <article className="card space-y-4">
        <header className="flex flex-wrap items-center gap-2">
          {data.category && <CategoryTag category={data.category} />}
          <StatusBadge status={data.status} />
          <span className="ml-auto text-xs text-slate-500">{data.num_ref}</span>
        </header>
        <div>
          <h1 className="text-2xl font-bold break-words">{data.title}</h1>
          <p className="mt-1 text-sm break-words whitespace-pre-line text-slate-600">{data.description}</p>
        </div>
        <div className="flex items-center gap-3 border-t border-slate-100 pt-3">
          <Avatar name={data.client_name} size="h-9 w-9 text-xs" />
          <div>
            <p className="text-sm font-semibold">{data.client_name}</p>
            <p className="text-xs text-slate-500">Publicado {timeAgo(data.created_at)}</p>
          </div>
        </div>
        <Stepper status={data.status} />
      </article>
      <ErrorNote message={order.error} />
      <Body key={JSON.stringify([data.id, identity])} order={data} reload={order.reload} />
    </>
  )
}
