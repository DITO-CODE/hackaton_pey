import { useEffect, useState } from 'react'
import { money } from '../components/format'
import { onCelebration, type Celebration } from './celebrate'
import { Confetti } from './Confetti'
import { SuccessCheck } from './SuccessCheck'

function CountUp({ amount }: { amount: string }) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    const target = Number(amount)
    const started = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min((now - started) / 900, 1)
      setValue(target * progress)
      if (progress < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [amount])
  return <p className="text-4xl font-extrabold text-emerald-600">{money(value)}</p>
}

/** Una sola capa para toda la app (también en la vista doble de la demo). */
export function CelebrationHost() {
  const [current, setCurrent] = useState<Celebration | null>(null)

  useEffect(() => onCelebration(setCurrent), [])
  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => setCurrent(null), 1900)
    return () => clearTimeout(timer)
  }, [current])

  if (!current) return null
  return (
    <div
      role="status"
      onClick={() => setCurrent(null)}
      className="fixed inset-0 z-50 flex cursor-pointer items-center justify-center bg-slate-900/60"
    >
      {current.kind === 'paid' && <Confetti />}
      <div className="relative w-80 max-w-[90vw] animate-pop rounded-3xl bg-white p-8 text-center shadow-2xl">
        {current.kind === 'sent' && <div className="absolute left-1/2 top-10 animate-fly text-5xl">✈️</div>}
        <SuccessCheck />
        <p className="mt-4 text-xl font-bold">{current.title}</p>
        {current.amount && <CountUp amount={current.amount} />}
        {current.subtitle && <p className="mt-1 text-slate-500">{current.subtitle}</p>}
      </div>
    </div>
  )
}
