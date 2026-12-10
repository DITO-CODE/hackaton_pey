import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Identity } from '../identity/IdentityContext'
import { JobDetail } from '../pages/JobDetail'
import { orderDetail, quote, renderAt, stubFetch } from '../testing'
import { CHECK_MS } from './PayoutWizard'

const juan: Identity = { role: 'technician', id: 1, name: 'Técnico 1' }
const accepted = quote(1, { status: 'ACCEPTED' })
accepted.technician.can_receive_payments = false
const order = orderDetail({ status: 'IN_PROGRESS', accepted_quote_id: 1, quotes: [accepted] })

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

async function show(demo: boolean) {
  const fetchMock = stubFetch((url) => [200, url === '/api/config' ? { demo_payouts: demo } : order])
  renderAt(<JobDetail />, juan, '/trabajos/1', '/trabajos/:id')
  await tick()
  return fetchMock
}

describe('asistente para registrar la cuenta', () => {
  it('recorre los pasos sin enviar datos bancarios', async () => {
    const fetchMock = await show(true)
    click('Registrar mi cuenta')
    expect(screen.getByText(/la activación es simulada/)).toBeTruthy()
    click('Usar datos de ejemplo')
    click('Continuar')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Enviar a verificación')
    for (let step = 0; step < 4; step++) await tick(CHECK_MS)
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    click('Empezar a cobrar')
    await tick()
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(post[0]).toBe('/api/technicians/1/payout-account/demo')
    expect(post[1].body).toBeUndefined()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('no aparece si el modo demostración está apagado', async () => {
    await show(false)
    expect(screen.queryByRole('button', { name: 'Registrar mi cuenta' })).toBeNull()
  })
})
