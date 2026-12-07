import { useCallback, useEffect, useRef, useState } from 'react'

const RETRY_MS = 5000

/**
 * Carga datos y, si `pollMs(data)` devuelve un número, vuelve a consultar.
 * `key` identifica la consulta: al cambiar se descarta lo anterior.
 */
export function useApi<T>(
  load: () => Promise<T>,
  key: string,
  pollMs?: (data: T) => number | null,
) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key })
  const [version, setVersion] = useState(0)
  const loadRef = useRef(load)
  const pollRef = useRef(pollMs)
  loadRef.current = load
  pollRef.current = pollMs
  // Último dato bueno de cada consulta: sobrevive a reload() y a los errores.
  const lastRef = useRef<{ key: string; data: T } | null>(null)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    async function run() {
      try {
        const data = await loadRef.current()
        if (!active) return
        lastRef.current = { key, data }
        setState({ key, data })
      } catch (error) {
        if (!active) return
        // Se conservan los datos anteriores si falla una actualización.
        setState((previous) => ({
          key,
          data: previous.key === key ? previous.data : undefined,
          error: (error as Error).message,
        }))
      }
      // La siguiente consulta se programa al terminar: nunca se enciman.
      // Si aún no hay datos, un error no detiene los reintentos.
      const last = lastRef.current?.key === key ? lastRef.current : null
      const delay = last ? pollRef.current?.(last.data) : pollRef.current ? RETRY_MS : null
      if (delay) timer = setTimeout(run, delay)
    }

    run()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [key, version])

  const current = state.key === key ? state : { key }
  return {
    data: current.data,
    error: current.error,
    loading: current.data === undefined && current.error === undefined,
    reload: useCallback(() => setVersion((value) => value + 1), []),
  }
}
