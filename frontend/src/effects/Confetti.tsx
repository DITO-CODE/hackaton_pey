import { useMemo, type CSSProperties } from 'react'

const COLORS = ['#2452d6', '#10b981', '#0b1730', '#fbbf24', '#93b4fb']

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
