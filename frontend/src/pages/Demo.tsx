import { MemoryRouter } from 'react-router-dom'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { App } from '../App'
import { Icon } from '../components/icons'
import { ErrorNote, Loading } from '../components/ui'
import { DEFAULT_IDENTITY, IdentityProvider, type Identity } from '../identity/IdentityContext'

function Pane({ title, identity }: { title: string; identity: Identity | null }) {
  return (
    <section aria-label={title} className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-raised">
      <h2 className="border-b border-slate-200 bg-white py-2 text-center text-xs font-semibold tracking-widest text-slate-600 uppercase">{title}</h2>
      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50">
        {identity ? (
          // Cada panel navega por su cuenta y tiene su propia identidad.
          <MemoryRouter>
            <IdentityProvider initial={identity} persist={false}>
              <App embedded />
            </IdentityProvider>
          </MemoryRouter>
        ) : (
          <p className="p-6 text-center text-slate-500">
            Aún no hay técnicos.{' '}
            <a href="/" className="font-semibold text-brand-700">
              Crea uno
            </a>{' '}
            y vuelve a la demo.
          </p>
        )}
      </div>
    </section>
  )
}

export function Demo() {
  const technicians = useApi(async () => {
    // Primero uno con cuenta, para que la demo pueda llegar hasta el pago.
    const payable = await api.listTechnicians({ page_size: 1, can_receive_payments: 'true' })
    return payable.items.length ? payable : api.listTechnicians({ page_size: 1 })
  }, 'demo')

  if (!technicians.data) {
    return technicians.error ? <ErrorNote message={technicians.error} /> : <Loading />
  }
  const first = technicians.data.items[0]
  const technician: Identity | null = first ? { role: 'technician', id: first.id, name: first.name } : null

  return (
    <main className="flex h-dvh flex-col gap-3 bg-slate-200 p-3">
      <p className="text-center text-sm">
        <a href="/" className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">
          <Icon name="back" />
          Salir de la vista demo
        </a>
      </p>
      <div className="grid min-h-0 flex-1 grid-rows-2 gap-2 md:grid-cols-2 md:grid-rows-1">
        <Pane title="Cliente" identity={DEFAULT_IDENTITY} />
        <Pane title="Técnico" identity={technician} />
      </div>
    </main>
  )
}
