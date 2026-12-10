import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { Breakdown, OrderDetail, Qr } from '../api/types'
import { playOnce } from '../effects/celebrate'
import { play } from '../effects/sounds'
import { money } from './format'
import { Icon } from './icons'
import { DemoNote, PayoutSetup } from './PayoutWizard'
import { ReviewModal } from './ReviewModal'
import { ErrorNote } from './ui'

function Total({ breakdown, receiver }: { breakdown: Breakdown; receiver: string | null }) {
  return (
    <div className="w-full rounded-lg bg-slate-50 p-4 text-sm">
      <p className="flex justify-between text-base font-bold tabular-nums">
        <span>Total</span>
        <span>{money(breakdown.total)}</span>
      </p>
      {breakdown.demo && (
        <DemoNote>
          {breakdown.confirmed ? 'se pagó solo $0.01 real, que llegó' : 'el QR es real y cobra solo $0.01, que llega'} a la cuenta
          del equipo Chambitas. En producción el total llega directo a la cuenta del técnico.
        </DemoNote>
      )}
      {receiver && breakdown.direct && (
        <p className="mt-1 text-left text-slate-500">
          {breakdown.confirmed ? 'Depositado' : 'Se deposita'} directo a la cuenta de {receiver}. Sin comisión.
        </p>
      )}
    </div>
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

function QrCode({ qr, total, demo }: { qr: Qr; total: string; demo: boolean }) {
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
      {!demo && Number(qr.amount) !== Number(total) && (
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
  canReceive,
  reload,
}: {
  order: OrderDetail
  role: 'owner' | 'technician'
  technicianName: string
  canReceive: boolean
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
  const awaiting = order.status === 'IN_PROGRESS' || order.status === 'PENDING_PAYMENT'

  return (
    <section className="card flex flex-col items-center gap-3 text-center">
      {awaiting && !canReceive && (
        <div className="w-full space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {role === 'technician' ? (
            <>
              <p>Aún no tienes cuenta para recibir pagos. Regístrala para cobrar este trabajo.</p>
              <PayoutSetup onDone={reload} />
            </>
          ) : (
            <p>{technicianName} aún no tiene cuenta para recibir pagos con CoDi.</p>
          )}
        </div>
      )}

      {order.status === 'IN_PROGRESS' &&
        (role === 'technician' ? (
          canReceive && (
            <>
              <p>Te eligieron para este trabajo. Cuando termines, genera el cobro.</p>
              <button type="button" className="btn w-full" disabled={sending} onClick={charge}>
                {sending ? 'Generando QR…' : 'Entregar y cobrar'}
              </button>
            </>
          )
        ) : (
          <p className="inline-flex items-center gap-2 text-sm text-slate-600">
            <Icon name="wrench" className="h-5 w-5 text-brand-600" />
            {technicianName} está trabajando. El cobro aparece aquí al entregar.
          </p>
        ))}

      {order.status === 'PENDING_PAYMENT' && canReceive && (
        <>
          <h2 className="font-semibold">Pago con CoDi</h2>
          {order.qr && order.breakdown ? (
            <QrCode key={order.qr.codi_qr_id} qr={order.qr} total={order.breakdown.total} demo={order.breakdown.demo} />
          ) : (
            <p className="text-sm text-slate-500">
              {role === 'technician' ? 'Genera un QR nuevo para cobrar.' : 'Esperando un nuevo QR del técnico.'}
            </p>
          )}
          {role === 'technician' && (!order.qr || expired) && (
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
      {order.breakdown && (
        // Sin cuenta todavía no se puede afirmar a dónde irá el dinero.
        <Total breakdown={order.breakdown} receiver={paid || canReceive ? technicianName : null} />
      )}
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
