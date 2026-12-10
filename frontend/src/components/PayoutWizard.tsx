import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '../api/client'
import { useApi } from '../api/useApi'
import { play } from '../effects/sounds'
import { useIdentity } from '../identity/IdentityContext'
import { Icon } from './icons'
import { ErrorNote } from './ui'

/** Aviso para que los jueces distingan lo que es una prueba. */
export function DemoNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-left text-sm text-amber-900">
      <b>Modo demostración (jueces):</b> {children}
    </p>
  )
}

/** Botón que abre el asistente. Solo aparece si el servidor tiene el modo demostración. */
export function PayoutSetup({ onDone }: { onDone: () => void }) {
  const [identity] = useIdentity()
  // Con función de sondeo, un fallo de red se reintenta; ya con datos no repite.
  const config = useApi(api.getConfig, 'config', () => null)
  const [open, setOpen] = useState(false)
  if (identity.role !== 'technician' || !config.data?.demo_payouts) return null

  return (
    <>
      <button type="button" className="btn w-full" onClick={() => setOpen(true)}>
        Registrar mi cuenta
      </button>
      {open && <PayoutWizard technicianId={identity.id} name={identity.name} onClose={() => setOpen(false)} onDone={onDone} />}
    </>
  )
}

const BANKS = ['BBVA', 'Banamex', 'Banorte', 'HSBC', 'Santander', 'Banco Azteca', 'Nu']
const CHECKS = ['Cuenta registrada', 'En revisión', 'Cuenta activa']
const STEPS = ['Datos', 'Autorización', 'Verificación', 'Listo']
export const CHECK_MS = 1200

function PayoutWizard({
  technicianId,
  name,
  onClose,
  onDone,
}: {
  technicianId: number
  name: string
  onClose: () => void
  onDone: () => void
}) {
  const [step, setStep] = useState(0)
  // Estos datos solo viven en el navegador: el alta es simulada.
  const [holder, setHolder] = useState(name)
  const [bank, setBank] = useState('')
  const [clabe, setClabe] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [checked, setChecked] = useState(0)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (step !== 2) return
    const timer = setTimeout(() => (checked < CHECKS.length ? setChecked(checked + 1) : setStep(3)), CHECK_MS)
    return () => clearTimeout(timer)
  }, [step, checked])

  function next(event: FormEvent) {
    event.preventDefault()
    setStep(step + 1)
  }

  // Se vincula al final: antes, la pantalla de atrás cambiaría y cerraría el asistente.
  async function finish() {
    setSending(true)
    setError(undefined)
    try {
      await api.linkDemoAccount(technicianId)
      play('star')
      onClose()
      onDone()
    } catch (failure) {
      play('error')
      setError((failure as Error).message)
      setSending(false)
    }
  }

  const cancel = (
    <button type="button" className="btn-ghost" disabled={sending} onClick={onClose}>
      Cancelar
    </button>
  )

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-ink-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-label="Registrar cuenta para cobrar" className="card max-h-full w-96 max-w-full animate-pop space-y-3 overflow-y-auto text-left text-slate-900">
        <h2 className="text-lg font-semibold">Registra tu cuenta para cobrar</h2>
        <ol className="flex gap-1 text-xs">
          {STEPS.map((label, index) => (
            <li
              key={label}
              aria-current={index === step ? 'step' : undefined}
              className={`flex-1 border-t-4 pt-1 ${index <= step ? 'border-brand-600 font-semibold text-brand-700' : 'border-slate-200 text-slate-400'}`}
            >
              {label}
            </li>
          ))}
        </ol>
        <DemoNote>
          la activación es simulada (en real, Pey tarda hasta 5 días hábiles). Cada cobro será de $0.01 real y llegará a la
          cuenta del equipo Chambitas, no a la que escribas aquí. No escribas datos reales.
        </DemoNote>

        {step === 0 && (
          <form onSubmit={next} className="space-y-3">
            <label className="block text-sm font-semibold">
              Titular de la cuenta
              <input className="field mt-1" required maxLength={100} value={holder} onChange={(e) => setHolder(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">
              Banco
              <select className="field mt-1" required value={bank} onChange={(e) => setBank(e.target.value)}>
                <option value="">Elige tu banco</option>
                {BANKS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              CLABE (18 dígitos)
              <input
                className="field mt-1 tabular-nums"
                required
                inputMode="numeric"
                pattern="[0-9]{18}"
                title="La CLABE tiene 18 dígitos"
                maxLength={18}
                value={clabe}
                onChange={(e) => setClabe(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            <button
              type="button"
              className="cursor-pointer text-sm font-semibold text-brand-700"
              onClick={() => {
                setBank(BANKS[0])
                setClabe('000000000000000000')
              }}
            >
              Usar datos de ejemplo
            </button>
            <div className="flex justify-end gap-2">
              {cancel}
              <button className="btn" disabled={!holder.trim() || !bank || clabe.length !== 18}>
                Continuar
              </button>
            </div>
          </form>
        )}

        {step === 1 && (
          <form onSubmit={next} className="space-y-3">
            <p className="text-sm text-slate-600">
              {holder} · {bank} · CLABE terminada en {clabe.slice(-4)}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              Entiendo que es una prueba: esta cuenta no recibirá dinero.
            </label>
            <div className="flex justify-end gap-2">
              {cancel}
              <button className="btn" disabled={!accepted}>
                Enviar a verificación
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <ul className="space-y-2 py-2 text-sm" aria-live="polite">
            {CHECKS.map((label, index) => (
              <li key={label} className={`flex items-center gap-2 ${index < checked ? 'font-semibold text-emerald-700' : 'text-slate-400'}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full ${index < checked ? 'animate-pop bg-emerald-600 text-white' : 'animate-pulse bg-slate-200'}`}>
                  {index < checked && <Icon name="check" />}
                </span>
                {label}
              </li>
            ))}
          </ul>
        )}

        {step === 3 && (
          <div className="space-y-3 text-center">
            <p className="font-semibold text-emerald-700">¡Tu cuenta de prueba está activa!</p>
            <p className="text-sm text-slate-600">Ya puedes generar cobros de prueba de $0.01 con CoDi.</p>
            <ErrorNote message={error} />
            <div className="flex justify-center gap-2">
              {cancel}
              <button type="button" className="btn" disabled={sending} onClick={finish}>
                {sending ? 'Activando…' : 'Empezar a cobrar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
