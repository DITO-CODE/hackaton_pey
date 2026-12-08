import type { OrderStatus } from '../api/types'
import { STATUS_LABELS } from './format'
import { Icon } from './icons'

const STEPS = Object.keys(STATUS_LABELS) as OrderStatus[]

export function Stepper({ status }: { status: OrderStatus }) {
  const current = STEPS.indexOf(status)
  return (
    <ol className="flex pt-1" aria-label="Avance del trabajo">
      {STEPS.map((step, index) => {
        const done = index < current || status === 'COMPLETED_RATED'
        return (
          <li key={step} className="relative flex-1 text-center" aria-current={index === current ? 'step' : undefined}>
            {index > 0 && (
              <span aria-hidden className={`absolute top-3 right-1/2 h-0.5 w-full ${index <= current ? 'bg-brand-600' : 'bg-slate-200'}`} />
            )}
            <span
              aria-hidden
              className={`relative z-10 mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold transition-colors duration-500 ${
                done
                  ? 'bg-brand-600 text-white'
                  : index === current
                    ? 'border-2 border-brand-600 bg-white text-brand-700 ring-4 ring-brand-100'
                    : 'border border-slate-300 bg-white text-slate-400'
              }`}
            >
              {done ? <Icon name="check" className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span className={`mt-1.5 block px-0.5 text-[11px] leading-tight ${index === current ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>
              {STATUS_LABELS[step]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
