import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { celebrate } from '../effects/celebrate'
import { play } from '../effects/sounds'
import { ErrorNote } from './ui'

export function ReviewModal({
  orderId,
  technicianName,
  onClose,
  onSent,
}: {
  orderId: number
  technicianName: string
  onClose: () => void
  onSent: () => void
}) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string>()
  const [sending, setSending] = useState(false)

  function choose(stars: number) {
    setRating(stars)
    // Una nota por cada estrella que se llena.
    for (let index = 0; index < stars; index++) setTimeout(() => play('star', index * 2), index * 90)
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(undefined)
    try {
      const result = await api.review(orderId, { rating, comment })
      celebrate({
        key: `review-${orderId}`,
        kind: 'accept',
        title: '¡Gracias por calificar!',
        subtitle: `${technicianName} ahora tiene ★ ${Number(result.technician.average_rating).toFixed(1)}`,
      })
      onSent()
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink-900/60 p-4 backdrop-blur-sm">
      <form onSubmit={send} role="dialog" aria-label="Calificar el trabajo" className="card w-96 max-w-full animate-pop space-y-3 text-center">
        <h2 className="text-lg font-semibold">¿Cómo trabajó {technicianName}?</h2>
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              aria-label={`${star} ${star === 1 ? 'estrella' : 'estrellas'}`}
              aria-pressed={rating === star}
              onClick={() => choose(star)}
              className={`cursor-pointer text-4xl ${star <= rating ? 'text-amber-400' : 'text-slate-300'}`}
            >
              <span
                key={star <= rating ? `on-${rating}` : 'off'}
                className={`inline-block ${star <= rating ? 'animate-pop' : ''}`}
                style={{ animationDelay: `${(star - 1) * 90}ms` }}
              >
                ★
              </span>
            </button>
          ))}
        </div>
        <textarea className="field" rows={3} placeholder="Cuenta cómo te fue" maxLength={2000} required value={comment} onChange={(e) => setComment(e.target.value)} />
        <ErrorNote message={error} />
        <div className="flex justify-center gap-2">
          <button type="button" className="btn-ghost" disabled={sending} onClick={onClose}>
            Después
          </button>
          <button className="btn" disabled={sending || rating === 0 || !comment.trim()}>
            {sending ? 'Enviando…' : 'Enviar calificación'}
          </button>
        </div>
      </form>
    </div>
  )
}
