import { useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { OrderDetail } from '../api/types'
import { useApi } from '../api/useApi'
import { FeeSummary } from '../components/FeeSummary'
import { money, timeAgo } from '../components/format'
import { PaymentPanel } from '../components/PaymentPanel'
import { QuoteComparator } from '../components/QuoteComparator'
import { QuoteForm } from '../components/QuoteForm'
import { Stepper } from '../components/Stepper'
import { Avatar, ErrorNote, Loading } from '../components/ui'
import { celebrate } from '../effects/celebrate'
import { useIdentity } from '../identity/IdentityContext'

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
    celebrate({
      key: `paid-${order.id}`,
      kind: 'paid',
      title: '¡Pago confirmado!',
      amount: order.breakdown?.total,
      subtitle: order.num_ref,
    })
  }, [order, participant])
}

function Body({ order, reload }: { order: OrderDetail; reload: () => void }) {
  const [identity] = useIdentity()
  const accepted = order.quotes.find((quote) => quote.id === order.accepted_quote_id)
  const open = order.status === 'OPEN_FOR_QUOTES' || order.status === 'QUOTES_RECEIVED'
  const isOwner = identity.role === 'client' && identity.name === order.client_name
  const participant = isOwner || (identity.role === 'technician' && accepted?.technician_id === identity.id)
  usePaidCelebration(order, participant)

  if (identity.role === 'technician') {
    const mine = order.quotes.find((quote) => quote.technician_id === identity.id)
    if (open && !mine) {
      return (
        <>
          {/* La key evita que el borrador de un técnico pase a otro. */}
          <QuoteForm
            key={identity.id}
            orderId={order.id}
            technicianId={identity.id}
            feeRate={order.platform_fee_rate}
            onSent={reload}
          />
          {order.quotes.length > 0 && <QuoteComparator order={order} canAccept={false} onAccepted={reload} />}
        </>
      )
    }
    if (open && mine) {
      return (
        <>
          <div className="card space-y-3">
            <p>
              Ya cotizaste <b>{money(mine.amount)}</b>. Esperando la decisión del cliente.
            </p>
            <FeeSummary amount={mine.amount} rate={order.platform_fee_rate} />
          </div>
          <QuoteComparator order={order} canAccept={false} onAccepted={reload} />
        </>
      )
    }
    if (!mine) {
      return <p className="card text-slate-500">Este trabajo ya no admite cotizaciones.</p>
    }
    if (accepted?.technician_id !== identity.id) {
      return <p className="card text-slate-500">El cliente eligió otra cotización.</p>
    }
    return <PaymentPanel order={order} role="technician" technicianName={identity.name} reload={reload} />
  }

  if (open && order.quotes.length === 0) {
    return <p className="card text-slate-500">Aún no hay cotizaciones. Aparecerán aquí solas.</p>
  }
  return (
    <>
      {!isOwner && (
        <p className="card text-sm text-slate-500">
          Este trabajo es de {order.client_name}. Para gestionarlo, usa ese nombre en el selector de arriba.
        </p>
      )}
      {accepted && (
        <PaymentPanel order={order} role={isOwner ? 'owner' : 'viewer'} technicianName={accepted.technician.name} reload={reload} />
      )}
      <QuoteComparator order={order} canAccept={isOwner && order.status === 'QUOTES_RECEIVED'} onAccepted={reload} />
    </>
  )
}

export function JobDetail() {
  const id = Number(useParams().id)
  const order = useApi(
    () => (Number.isInteger(id) && id > 0 ? api.getOrder(id) : Promise.reject(new Error('Trabajo no encontrado'))),
    String(id),
    pollEvery,
  )

  if (!order.data) {
    return order.error ? <ErrorNote message={order.error} /> : <Loading />
  }
  const data = order.data
  return (
    <>
      <article className="card space-y-3">
        <header className="flex items-center gap-3">
          <Avatar name={data.client_name} />
          <div>
            <p className="font-semibold">{data.client_name}</p>
            <p className="text-xs text-slate-500">
              {timeAgo(data.created_at)} · {data.num_ref}
              {data.category && ` · ${data.category}`}
            </p>
          </div>
        </header>
        <h1 className="text-2xl font-bold break-words">{data.title}</h1>
        <p className="break-words whitespace-pre-line text-slate-600">{data.description}</p>
        <Stepper status={data.status} />
      </article>
      <ErrorNote message={order.error} />
      <Body key={data.id} order={data} reload={order.reload} />
    </>
  )
}
