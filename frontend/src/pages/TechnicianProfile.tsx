import { useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { timeAgo } from '../components/format'
import { Avatar, CategoryTag, ErrorNote, Loading, Reputation, Stars } from '../components/ui'

export function TechnicianProfile() {
  const id = Number(useParams().id)
  const profile = useApi(
    () => (Number.isInteger(id) && id > 0 ? api.getTechnician(id) : Promise.reject(new Error('Técnico no encontrado'))),
    String(id),
  )
  if (!profile.data) return profile.error ? <ErrorNote message={profile.error} /> : <Loading />
  const technician = profile.data

  return (
    <>
      <section className="card overflow-hidden p-0">
        <div className="h-24 bg-gradient-to-br from-ink-900 via-ink-800 to-brand-700" />
        <div className="px-4 pb-4">
          <div className="-mt-10 w-fit rounded-full ring-4 ring-white">
            <Avatar name={technician.name} size="h-20 w-20 text-2xl" />
          </div>
          <h1 className="mt-2 text-2xl font-bold">{technician.name}</h1>
          <div className="mt-1 mb-2">
            <CategoryTag category={technician.specialty} />
          </div>
          <Reputation technician={technician} />
          {technician.bio && <p className="mt-3 text-sm break-words whitespace-pre-line text-slate-600">{technician.bio}</p>}
        </div>
      </section>
      <section className="card">
        <h2 className="eyebrow mb-1">Reseñas de trabajos pagados</h2>
        {technician.reviews.length === 0 && <p className="text-slate-500">Todavía no tiene reseñas.</p>}
        <ul className="divide-y divide-slate-100">
          {technician.reviews.map((review) => (
            <li key={review.id} className="py-3">
              <p>
                <Stars rating={review.rating} />{' '}
                <span className="text-xs text-slate-400">{timeAgo(review.created_at)}</span>
              </p>
              <p className="text-sm break-words text-slate-700">{review.comment}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
