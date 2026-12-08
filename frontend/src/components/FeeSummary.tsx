import { splitAmount } from './fee'
import { money } from './format'

/** Lo que ve el técnico sobre la comisión, antes y después de cotizar. */
export function FeeSummary({ amount, rate }: { amount: string; rate: string }) {
  const valid = Number(amount) > 0
  const { total, fee, payout, percent } = splitAmount(valid ? amount : '0', rate)
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <p className="text-slate-600">
        La plataforma cobra <b>{percent}%</b> por uso, solo cuando el cliente paga. Cotizar es gratis.
      </p>
      {valid && (
        <dl aria-live="polite" className="mt-2 space-y-1 border-t border-slate-200 pt-2 tabular-nums">
          <div className="flex justify-between">
            <dt>Tu cotización</dt>
            <dd>{money(total)}</dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>Uso de la plataforma ({percent}%)</dt>
            <dd>− {money(fee)}</dd>
          </div>
          <div className="flex justify-between text-base font-bold text-emerald-700">
            <dt>Tú recibes</dt>
            <dd>{money(payout)}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}
