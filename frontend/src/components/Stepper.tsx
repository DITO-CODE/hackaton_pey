import type { OrderStatus } from '../api/types'
import { STATUS_LABELS } from './format'

const STEPS = Object.keys(STATUS_LABELS) as OrderStatus[]

export function Stepper({ status }: { status: OrderStatus }) {
  const current = STEPS.indexOf(status)
  return (
    <ol className="flex gap-1" aria-label="Avance del trabajo">
      {STEPS.map((step, index) => (
        <li key={step} className="flex-1 text-center" aria-current={index === current ? 'step' : undefined}>
          <span className={`block h-1.5 rounded-full transition-colors duration-500 ${index <= current ? 'bg-brand-500' : 'bg-slate-200'}`} />
          <span className={`mt-1 block text-[11px] leading-tight ${index === current ? 'font-bold text-brand-700' : 'text-slate-400'}`}>
            {STATUS_LABELS[step]}
          </span>
        </li>
      ))}
    </ol>
  )
}
