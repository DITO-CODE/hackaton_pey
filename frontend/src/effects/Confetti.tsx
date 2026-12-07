import { useMemo, type CSSProperties } from 'react'

const COLORS = ['#f97316', '#10b981', '#3b82f6', '#eab308', '#ec4899']

export function Confetti({ pieces = 90 }: { pieces?: number }) {
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        left: `${Math.random() * 100}%`,
        background: COLORS[index % COLORS.length],
        animationDelay: `${Math.random() * 0.4}s`,
        animationDuration: `${1.2 + Math.random()}s`,
        '--drift': `${(Math.random() - 0.5) * 200}px`,
      })),
    [pieces],
  )
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((style, index) => (
        <span key={index} className="confetti" style={style as CSSProperties} />
      ))}
    </div>
  )
}
