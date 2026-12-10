import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { isMuted, setMuted } from '../effects/sounds'
import { useIdentity } from '../identity/IdentityContext'
import { IdentityMenu } from '../identity/IdentityMenu'
import { Icon, Logo } from './icons'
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
    <section className="card overflow-hidden p-0">
      <div className="h-14 bg-gradient-to-br from-ink-900 to-ink-700" />
      <div className="px-4 pb-4">
        <div className="-mt-7 w-fit rounded-full ring-4 ring-white">
          <Avatar name={identity.name} size="h-14 w-14 text-lg" />
        </div>
        <p className="mt-3 font-semibold">{identity.name}</p>
        <p className="text-sm text-slate-500">{identity.role === 'client' ? 'Cliente' : profile.data?.specialty}</p>
        {identity.role === 'technician' && profile.data && (
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
            <div>
              <dt className="eyebrow">Calificación</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {Number(profile.data.average_rating) > 0 ? Number(profile.data.average_rating).toFixed(1) : '—'}
              </dd>
            </div>
            <div>
              <dt className="eyebrow">Pagados</dt>
              <dd className="text-lg font-semibold tabular-nums">{profile.data.completed_jobs_count}</dd>
            </div>
          </dl>
        )}
        {identity.role === 'technician' && (
          <Link to="/mis-trabajos" className="btn-ghost mt-3 w-full">
            Ver mis trabajos
          </Link>
        )}
      </div>
    </section>
  )
}

function Guarantees() {
  const items = [
    'Cotizar y comparar es gratis',
    'Se paga solo al entregar, con CoDi',
    'El pago llega directo al técnico',
    'Solo los trabajos pagados se califican',
  ]
  return (
    <section className="card">
      <h2 className="eyebrow mb-3">Cómo funciona</h2>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-sm text-slate-600">
            <Icon name="shield" className="mt-0.5 h-4 w-4 text-brand-600" />
            {item}
          </li>
        ))}
      </ul>
    </section>
  )
}

function FeaturedTechnicians() {
  const list = useApi(
    () => api.listTechnicians({ page_size: 5, sort: 'rating' }),
    'featured',
    () => 10_000, // La reputación se actualiza tras cada calificación.
  )
  return (
    <section className="card">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="eyebrow">Técnicos destacados</h2>
        <Link to="/tecnicos" className="text-xs font-semibold text-brand-600 hover:underline">
          Ver todos
        </Link>
      </div>
      <ul className="-mx-2">
        {list.data?.items.map((technician) => (
          <li key={technician.id}>
            <Link to={`/tecnicos/${technician.id}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50">
              <Avatar name={technician.name} size="h-9 w-9 text-xs" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{technician.name}</span>
                <span className="block text-xs">
                  <Reputation technician={technician} />
                </span>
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
    `whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:text-white'}`

  return (
    // Ocupa toda la ventana aunque haya poco contenido; en la demo, todo su panel.
    <div className={`@container flex flex-col bg-slate-50 text-slate-900 ${embedded ? 'min-h-full' : 'min-h-dvh'}`}>
      <header className="sticky top-0 z-20 bg-ink-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
            <Logo />
            Chambitas
          </Link>
          <form onSubmit={submit} className="relative order-last w-full @2xl:order-none @2xl:w-60">
            <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className="field pl-9"
              type="search"
              placeholder="Buscar trabajos"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
          <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto @4xl:order-none @4xl:w-auto">
            <NavLink to="/" end className={link}>
              {identity.role === 'client' ? 'Mis solicitudes' : 'Trabajos'}
            </NavLink>
            <NavLink to="/tecnicos" className={link}>
              Técnicos
            </NavLink>
            {identity.role === 'technician' && (
              <NavLink to="/mis-trabajos" className={link}>
                Mis trabajos
              </NavLink>
            )}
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
              className="cursor-pointer rounded-md p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={() => {
                setMuted(!muted)
                setMutedState(!muted)
              }}
            >
              <Icon name={muted ? 'muted' : 'sound'} className="h-5 w-5" />
            </button>
            <IdentityMenu />
          </div>
        </div>
      </header>
      <div className="mx-auto grid w-full max-w-6xl flex-1 content-start items-start gap-5 px-4 py-5 @4xl:grid-cols-[230px_minmax(0,1fr)_270px]">
        <aside className="hidden space-y-4 @4xl:block">
          <ProfileCard key={`${identity.role}-${identity.name}`} />
          <Guarantees />
        </aside>
        <main className="min-w-0 space-y-4">
          <Outlet />
        </main>
        <aside className="hidden space-y-4 @4xl:block">
          <FeaturedTechnicians />
        </aside>
      </div>
      {!embedded && (
        <footer className="border-t border-slate-200 bg-white">
          <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-slate-500">
            Chambitas · Cobro con CoDi a través de Pey · Versión de demostración con perfiles de ejemplo
          </p>
        </footer>
      )}
    </div>
  )
}
