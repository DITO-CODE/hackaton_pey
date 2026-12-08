import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { Breakdown, OrderDetail, Qr } from '../api/types'
import { playOnce } from '../effects/celebrate'
import { play } from '../effects/sounds'
import { money } from './format'
import { Icon } from './icons'
import { ReviewModal } from './ReviewModal'
import { ErrorNote } from './ui'

function BreakdownTable({ breakdown }: { breakdown: Breakdown }) {
  return (
    <dl className="w-full space-y-1.5 rounded-lg bg-slate-50 p-4 text-left text-sm tabular-nums">
      <div className="flex justify-between text-base font-bold">
        <dt>Total</dt>
        <dd>{money(breakdown.total)}</dd>
      </div>
      <div className="flex justify-between text-slate-500">
        <dt>Comisión de la plataforma</dt>
        <dd>{money(breakdown.platform_fee)}</dd>
      </div>
      <div className="flex justify-between text-emerald-700">
        <dt>Neto para el técnico</dt>
        <dd>{money(breakdown.technician_payout)}</dd>
      </div>
      {!breakdown.confirmed && <p className="text-xs text-slate-400">Estimado: se confirma al recibir el pago.</p>}
    </dl>
  )
}

/** Cuenta regresiva desde los segundos que dio el servidor en la última consulta. */
function useSecondsLeft(qr: Qr | null): number {
  // performance.now() no se altera si cambia la hora del dispositivo.
  const deadline = useMemo(() => performance.now() + (qr?.seconds_left ?? 0) * 1000, [qr])
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
}

function QrCode({ qr, total }: { qr: Qr; total: string }) {
  const seconds = useSecondsLeft(qr)
  const expired = seconds === 0
  useEffect(() => playOnce(`qr-${qr.codi_qr_id}`, 'qr'), [qr.codi_qr_id])

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`animate-pop rounded-2xl border-2 border-brand-500 bg-white p-3 ${expired ? 'opacity-20 blur-sm' : 'animate-pulse-border'}`}>
        <QRCodeSVG value={qr.qr_string} size={210} title="Código QR CoDi" />
      </div>
      {expired ? (
        <p className="font-semibold text-red-600">El QR expiró</p>
      ) : (
        <>
          <p className="text-sm text-slate-500">
            Escanéalo desde tu app bancaria · expira en {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </p>
          <p className="animate-pulse text-sm font-semibold text-brand-700">Esperando el pago…</p>
        </>
      )}
      {Number(qr.amount) !== Number(total) && (
        <p className="rounded-lg bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800">
          Modo prueba: este QR cobra {money(qr.amount)}, no el total
        </p>
      )}
    </div>
  )
}

export function PaymentPanel({
  order,
  role,
  technicianName,
  reload,
}: {
  order: OrderDetail
  role: 'owner' | 'technician' | 'viewer'
  technicianName: string
  reload: () => void
}) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()
  const [later, setLater] = useState(false)
  const expired = useSecondsLeft(order.qr) === 0

  // Un error anterior deja de tener sentido cuando la orden o el QR cambian.
  useEffect(() => setError(undefined), [order.status, order.qr?.codi_qr_id])

  async function charge() {
    setSending(true)
    setError(undefined)
    try {
      await api.requestPayment(order.id)
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
    } finally {
      setSending(false)
      reload()
    }
  }

  const paid = order.status === 'PAID_DELIVERED' || order.status === 'COMPLETED_RATED'

  return (
    <section className="card flex flex-col items-center gap-3 text-center">
      {order.status === 'IN_PROGRESS' &&
        (role === 'technician' ? (
          <>
            <p>
              Te eligieron para este trabajo. Cuando termines, genera el cobro.
            </p>
            <button type="button" className="btn w-full" disabled={sending} onClick={charge}>
              {sending ? 'Generando QR…' : 'Entregar y cobrar'}
            </button>
          </>
        ) : (
          <p className="inline-flex items-center gap-2 text-sm text-slate-600">
            <Icon name="wrench" className="h-5 w-5 text-brand-600" />
            {technicianName} está trabajando. El cobro aparece aquí al entregar.
          </p>
        ))}

      {order.status === 'PENDING_PAYMENT' && order.qr && order.breakdown && (
        <>
          <h2 className="font-semibold">Pago con CoDi</h2>
          {role === 'viewer' ? (
            <p className="text-slate-500">Esperando el pago del cliente.</p>
          ) : (
            <QrCode key={order.qr.codi_qr_id} qr={order.qr} total={order.breakdown.total} />
          )}
          {role === 'technician' && expired && (
            <button type="button" className="btn" disabled={sending} onClick={charge}>
              {sending ? 'Generando…' : 'Nuevo QR'}
            </button>
          )}
        </>
      )}

      {paid && (
        <p className="flex animate-pop items-center gap-2 text-lg font-semibold text-emerald-700">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white">
            <Icon name="check" />
          </span>
          Pago confirmado
        </p>
      )}
      {role !== 'viewer' && order.breakdown && <BreakdownTable breakdown={order.breakdown} />}
      <ErrorNote message={error} />

      {role === 'owner' && order.status === 'PAID_DELIVERED' && (
        <>
          <button type="button" className="btn" onClick={() => setLater(false)}>
            Calificar a {technicianName}
          </button>
          {!later && <ReviewModal orderId={order.id} technicianName={technicianName} onClose={() => setLater(true)} onSent={reload} />}
        </>
      )}
      {order.status === 'COMPLETED_RATED' && <p className="text-slate-500">Trabajo calificado y cerrado.</p>}
    </section>
  )
}
