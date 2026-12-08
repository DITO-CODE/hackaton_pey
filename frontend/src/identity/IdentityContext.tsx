import { createContext, useContext, useState, type ReactNode } from 'react'

// Sin inicio de sesión: cada quien elige quién es (suficiente para la demo).
export type Identity =
  | { role: 'client'; name: string }
  | { role: 'technician'; id: number; name: string }

const STORAGE_KEY = 'chambitas.identity'
/** Parámetros con los que la API sabe quién consulta. */
export function viewerParams(identity: Identity) {
  return identity.role === 'client' ? { client_name: identity.name } : { technician_id: identity.id }
}

export const DEFAULT_IDENTITY: Identity = { role: 'client', name: 'Ana' }

export function loadIdentity(): Identity {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored?.name === 'string') {
      if (stored.role === 'client') return { role: 'client', name: stored.name }
      if (stored.role === 'technician' && Number.isInteger(stored.id)) return stored
    }
  } catch {
    // Dato corrupto o almacenamiento bloqueado: usar el valor por defecto.
  }
  return DEFAULT_IDENTITY
}

const Context = createContext<[Identity, (next: Identity) => void] | null>(null)

export function IdentityProvider({
  initial,
  persist = true,
  children,
}: {
  initial?: Identity
  persist?: boolean
  children: ReactNode
}) {
  const [identity, setIdentity] = useState<Identity>(() => initial ?? loadIdentity())

  function change(next: Identity) {
    setIdentity(next)
    if (!persist) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Sin almacenamiento la identidad dura lo que la pestaña.
    }
  }

  return <Context value={[identity, change]}>{children}</Context>
}

export function useIdentity() {
  const value = useContext(Context)
  if (!value) throw new Error('Falta IdentityProvider')
  return value
}
