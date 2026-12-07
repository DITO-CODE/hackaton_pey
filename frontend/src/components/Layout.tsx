import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { isMuted, setMuted } from '../effects/sounds'
import { useIdentity } from '../identity/IdentityContext'
import { IdentityMenu } from '../identity/IdentityMenu'
import { Avatar, Reputation } from './ui'

function ProfileCard() {
  const [identity] = useIdentity()
  const id = identity.role === 'technician' ? identity.id : 0
  const profile = useApi(
    () => (id ? api.getTechnician(id) : Promise.resolve(null)),
    String(id),
    // La reputación cambia al pagarse y calificarse un trabajo.
    () => (id ? 10_000 : null),
  )
  return (
    <section className="card text-center">
      <div className="flex justify-center">
        <Avatar name={identity.name} size="h-16 w-16 text-xl" />
      </div>
      <p className="mt-2 font-bold">{identity.name}</p>
      {identity.role === 'client' ? (
        <p className="text-sm text-slate-500">Cliente · publica y compara cotizaciones gratis</p>
      ) : (
        profile.data && (
          <>
            <p className="text-sm text-slate-500">{profile.data.specialty}</p>
            <Reputation technician={profile.data} />
          </>
        )
      )}
      <Link to="/mis-trabajos" className="mt-3 block border-t border-slate-200 pt-3 text-sm font-semibold text-brand-700">
        Ver mis trabajos
      </Link>
    </section>
  )
}

function FeaturedTechnicians() {
  const list = useApi(
    () => api.listTechnicians({ page_size: 4, sort: 'rating' }),
    'featured',
    () => 10_000, // La reputación se actualiza tras cada calificación.
  )
  return (
    <section className="card">
      <h2 className="mb-2 font-bold">Técnicos destacados</h2>
      <ul className="space-y-3">
        {list.data?.items.map((technician) => (
          <li key={technician.id}>
            <Link to={`/tecnicos/${technician.id}`} className="flex items-center gap-2">
              <Avatar name={technician.name} size="h-9 w-9 text-sm" />
              <span>
                <span className="block text-sm font-semibold">{technician.name}</span>
                <Reputation technician={technician} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Layout({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [muted, setMutedState] = useState(isMuted)
  const [identity] = useIdentity()

  function submit(event: FormEvent) {
    event.preventDefault()
    navigate(search.trim() ? `/?q=${encodeURIComponent(search.trim())}` : '/')
  }

  const link = ({ isActive }: { isActive: boolean }) =>
    `border-b-2 px-1 py-2 text-sm font-semibold ${isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500'}`

  return (
    // Ocupa toda la ventana aunque haya poco contenido; en la demo, todo su panel.
    <div className={`@container bg-slate-100 text-slate-900 ${embedded ? 'min-h-full' : 'min-h-dvh'}`}>
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
          <Link to="/" className="text-xl font-extrabold text-brand-600">
            Chambitas
          </Link>
          <form onSubmit={submit} className="order-last w-full @2xl:order-none @2xl:w-56">
            <input className="field py-1" type="search" placeholder="Buscar trabajos" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <nav className="order-last flex w-full gap-4 @4xl:order-none @4xl:w-auto">
            <NavLink to="/" end className={link}>
              Trabajos
            </NavLink>
            <NavLink to="/tecnicos" className={link}>
              Técnicos
            </NavLink>
            <NavLink to="/mis-trabajos" className={link}>
              Mis trabajos
            </NavLink>
            {!embedded && (
              <a href="/demo" className={link({ isActive: false })}>
                Vista demo
              </a>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
              title={muted ? 'Activar sonido' : 'Silenciar'}
              className="cursor-pointer rounded-full p-2 text-lg"
              onClick={() => {
                setMuted(!muted)
                setMutedState(!muted)
              }}
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <IdentityMenu />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-4 px-3 py-4 @4xl:grid-cols-[220px_minmax(0,1fr)_260px]">
        <aside className="hidden space-y-4 @4xl:block">
          <ProfileCard key={`${identity.role}-${identity.name}`} />
        </aside>
        <main className="min-w-0 space-y-4">
          <Outlet />
        </main>
        <aside className="hidden space-y-4 @4xl:block">
          <FeaturedTechnicians />
        </aside>
      </div>
    </div>
  )
}
