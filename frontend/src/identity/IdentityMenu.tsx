import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { CATEGORIES } from '../components/format'
import { Icon } from '../components/icons'
import { Avatar, ErrorNote, Reputation } from '../components/ui'
import { useIdentity } from './IdentityContext'

function TechnicianPicker({ done }: { done: () => void }) {
  const [, setIdentity] = useIdentity()
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [specialty, setSpecialty] = useState(CATEGORIES[0])
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const list = useApi(() => api.listTechnicians({ q: search, page_size: 6 }), search)

  function use(technician: { id: number; name: string }) {
    setIdentity({ role: 'technician', id: technician.id, name: technician.name })
    done()
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(undefined)
    try {
      use(await api.createTechnician({ name, specialty }))
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <input className="field" placeholder="Buscar técnico" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
      <ErrorNote message={list.error} />
      <ul className="max-h-52 overflow-auto">
        {list.data?.items.map((technician) => (
          <li key={technician.id}>
            <button type="button" onClick={() => use(technician)} className="flex w-full cursor-pointer items-center gap-2 rounded-lg p-2 text-left hover:bg-brand-50">
              <Avatar name={technician.name} size="h-8 w-8 text-xs" />
              <span>
                <span className="block font-medium">{technician.name}</span>
                <Reputation technician={technician} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="space-y-2 border-t border-slate-200 pt-3">
        <p className="text-sm font-semibold">Crear mi perfil</p>
        <input className="field" placeholder="Mi nombre" value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} />
        <select className="field" value={specialty} onChange={(e) => setSpecialty(e.target.value)} aria-label="Especialidad">
          {CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
        <ErrorNote message={error} />
        <button className="btn w-full" disabled={saving || !name.trim()}>
          Crear y usar
        </button>
      </form>
    </div>
  )
}

export function IdentityMenu() {
  const [identity, setIdentity] = useIdentity()
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState(identity.role)
  const [name, setName] = useState(identity.role === 'client' ? identity.name : '')

  function saveClient(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    setIdentity({ role: 'client', name: name.trim() })
    setOpen(false)
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setRole(identity.role)
          setOpen(!open)
        }}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 py-1 pr-2 pl-1 text-white hover:bg-white/10"
      >
        <Avatar name={identity.name} size="h-8 w-8 text-xs" />
        <span className="text-left leading-tight">
          <span className="block max-w-28 truncate text-sm font-semibold">{identity.name}</span>
          <span className="block text-xs text-slate-300">{identity.role === 'client' ? 'Cliente' : 'Técnico'}</span>
        </span>
        <Icon name="chevron" className="h-4 w-4 text-slate-300" />
      </button>
      {open && (
        <div className="card absolute right-0 z-30 mt-2 w-72 p-3 text-slate-900 shadow-raised">
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {(['client', 'technician'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRole(option)}
                className={`cursor-pointer rounded-md py-1 text-sm font-semibold ${role === option ? 'bg-white shadow' : 'text-slate-500'}`}
              >
                {option === 'client' ? 'Soy cliente' : 'Soy técnico'}
              </button>
            ))}
          </div>
          {role === 'client' ? (
            <form onSubmit={saveClient} className="space-y-2">
              <input className="field" placeholder="Mi nombre" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
              <button className="btn w-full" disabled={!name.trim()}>
                Usar
              </button>
            </form>
          ) : (
            <TechnicianPicker done={() => setOpen(false)} />
          )}
        </div>
      )}
    </div>
  )
}
