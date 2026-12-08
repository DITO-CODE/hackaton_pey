import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { OrderSummary } from '../api/types'
import { play } from '../effects/sounds'
import { useIdentity } from '../identity/IdentityContext'
import { CATEGORIES } from './format'
import { Icon } from './icons'
import { Avatar, ErrorNote } from './ui'

export function Composer({ onPublished }: { onPublished: (order: OrderSummary) => void }) {
  const [identity] = useIdentity()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [error, setError] = useState<string>()
  const [sending, setSending] = useState(false)

  async function publish(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(undefined)
    try {
      const order = await api.createOrder({ client_name: identity.name, title, description, category })
      play('pop')
      setTitle('')
      setDescription('')
      setOpen(false)
      onPublished(order)
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
    } finally {
      setSending(false)
    }
  }

  if (!open) {
    return (
      <section className="card flex items-center gap-3 p-3">
        <Avatar name={identity.name} />
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex flex-1 cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-left text-sm text-slate-500 hover:border-brand-500 hover:bg-white"
        >
          <span>¿Qué necesitas reparar?</span>
          <span aria-hidden className="inline-flex items-center gap-1 font-semibold text-brand-600">
            <Icon name="plus" />
            Publicar
          </span>
        </button>
      </section>
    )
  }

  return (
    <form onSubmit={publish} className="card animate-pop space-y-3">
      <h2 className="font-semibold">Publica tu trabajo</h2>
      <input className="field" placeholder="Título, p. ej. Fuga de agua en tarja" value={title} maxLength={160} required autoFocus onChange={(e) => setTitle(e.target.value)} />
      <textarea className="field" rows={3} placeholder="Describe el problema" value={description} maxLength={4000} required onChange={(e) => setDescription(e.target.value)} />
      <select className="field" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoría">
        {CATEGORIES.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <ErrorNote message={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" disabled={sending} onClick={() => setOpen(false)}>
          Cancelar
        </button>
        <button className="btn" disabled={sending || !title.trim() || !description.trim()}>
          {sending ? 'Publicando…' : 'Publicar gratis'}
        </button>
      </div>
    </form>
  )
}
