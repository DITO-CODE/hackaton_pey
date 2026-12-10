import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { celebrate } from '../effects/celebrate'
import { play } from '../effects/sounds'
import { money } from './format'
import { ErrorNote } from './ui'

export function QuoteForm({ orderId, technicianId, onSent }: { orderId: number; technicianId: number; onSent: () => void }) {
  const [amount, setAmount] = useState('')
  const [time, setTime] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string>()
  const [sending, setSending] = useState(false)

  async function send(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(undefined)
    try {
      const quote = await api.createQuote(orderId, {
        technician_id: technicianId,
        amount,
        estimated_time: time.trim() || undefined,
        notes: notes.trim() || undefined,
      })
      celebrate({ key: `quote-${quote.id}`, kind: 'sent', title: 'Cotización enviada', subtitle: money(quote.amount) })
      // El botón sigue bloqueado hasta que el formulario desaparezca.
      onSent()
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <form onSubmit={send} className="card space-y-3">
      <h2 className="font-semibold">Envía tu cotización (gratis)</h2>
      <div className="grid gap-3 @md:grid-cols-2">
        <label className="text-sm font-medium">
          Precio (MXN)
          <input className="field" type="number" inputMode="decimal" min="0.01" max="99999999.99" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Tiempo estimado
          <input className="field" placeholder="1 hora" maxLength={60} value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
        Sin comisión: el cliente te paga el total directo a tu cuenta, solo al entregar.
      </p>
      <label className="block text-sm font-medium">
        Notas
        <textarea className="field" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <ErrorNote message={error} />
      <button className="btn w-full" disabled={sending || !amount}>
        {sending ? 'Enviando…' : 'Enviar cotización'}
      </button>
    </form>
  )
}
