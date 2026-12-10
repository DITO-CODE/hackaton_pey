import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { OrderDetail, QuoteDetail } from '../api/types'
import { celebrate } from '../effects/celebrate'
import { play } from '../effects/sounds'
import { money } from './format'
import { Icon } from './icons'
import { Avatar, ErrorNote, PayableBadge, Reputation, Stars } from './ui'

function Badge({ children }: { children: string }) {
  return <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20 ring-inset">{children}</span>
}

export function QuoteComparator({ order, canAccept, onAccepted }: { order: OrderDetail; canAccept: boolean; onAccepted: () => void }) {
  const [accepting, setAccepting] = useState<number>()
  const [error, setError] = useState<string>()
  const { quotes } = order
  const compare = quotes.length > 1
  const cheapest = Math.min(...quotes.map((quote) => Number(quote.amount)))
  const bestRating = Math.max(...quotes.map((quote) => Number(quote.technician.average_rating)))

  async function accept(quote: QuoteDetail) {
    setAccepting(quote.id)
    setError(undefined)
    try {
      await api.acceptQuote(order.id, quote.id)
      celebrate({
        key: `accept-${order.id}`,
        kind: 'accept',
        title: '¡Cotización aceptada!',
        subtitle: `${quote.technician.name} hará el trabajo`,
      })
      onAccepted()
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
      setAccepting(undefined)
      onAccepted() // La orden pudo cambiar: refrescar.
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="eyebrow">
        {quotes.length} {quotes.length === 1 ? 'cotización' : 'cotizaciones'}
      </h2>
      <ErrorNote message={error} />
      {quotes.map((quote) => (
        <article
          key={quote.id}
          className={`card transition-all duration-500 ${quote.status === 'REJECTED' ? 'opacity-40' : ''} ${quote.status === 'ACCEPTED' ? 'border-emerald-500 ring-2 ring-emerald-200' : ''}`}
        >
          <div className="flex flex-wrap items-start gap-3">
            <Avatar name={quote.technician.name} />
            <div className="min-w-0 flex-1">
              <Link to={`/tecnicos/${quote.technician_id}`} className="font-semibold">
                {quote.technician.name}
              </Link>
              <p>
                <Reputation technician={quote.technician} />
              </p>
              <p className="mt-1 flex flex-wrap gap-1">
                {compare && Number(quote.amount) === cheapest && <Badge>Mejor precio</Badge>}
                {compare && bestRating > 0 && Number(quote.technician.average_rating) === bestRating && <Badge>Mejor calificado</Badge>}
                {quote.status === 'ACCEPTED' && <Badge>Aceptada</Badge>}
                {quote.technician.can_receive_payments && <PayableBadge demo={quote.technician.payout_demo} />}
              </p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold tracking-tight tabular-nums">{money(quote.amount)}</p>
              {quote.estimated_time && (
                <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Icon name="clock" className="h-3.5 w-3.5" />
                  {quote.estimated_time}
                </p>
              )}
            </div>
          </div>
          {quote.notes && <p className="mt-3 text-sm break-words text-slate-600">{quote.notes}</p>}
          {quote.technician.recent_reviews.length > 0 && (
            <ul className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              {quote.technician.recent_reviews.map((review) => (
                <li key={review.id} className="break-words">
                  <Stars rating={review.rating} /> {review.comment}
                </li>
              ))}
            </ul>
          )}
          {canAccept && (
            <button type="button" className="btn mt-3 w-full" disabled={accepting !== undefined} onClick={() => accept(quote)}>
              {accepting === quote.id ? 'Aceptando…' : `Aceptar por ${money(quote.amount)}`}
            </button>
          )}
        </article>
      ))}
    </section>
  )
}
