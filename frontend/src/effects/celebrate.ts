import { play } from './sounds'

export interface Celebration {
  /** Identifica el hecho: cada uno se celebra una sola vez. */
  key: string
  kind: 'sent' | 'accept' | 'paid'
  title: string
  subtitle?: string
  amount?: string
}

const seen = new Set<string>()
const listeners = new Set<(celebration: Celebration) => void>()

/** Llamar solo cuando el servidor ya confirmó la acción. */
export function celebrate(celebration: Celebration): boolean {
  if (seen.has(celebration.key)) return false
  seen.add(celebration.key)
  play(celebration.kind === 'sent' ? 'send' : celebration.kind)
  listeners.forEach((listener) => listener(celebration))
  return true
}

export function onCelebration(listener: (celebration: Celebration) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function resetCelebrations() {
  seen.clear()
}

/** Suena una sola vez por hecho, aunque se vea en dos paneles o se vuelva a consultar. */
export function playOnce(key: string, sound: Parameters<typeof play>[0]) {
  if (seen.has(key)) return
  seen.add(key)
  play(sound)
}
