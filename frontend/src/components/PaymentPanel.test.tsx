import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderDetail } from '../api/types'
import { onCelebration, resetCelebrations, type Celebration } from '../effects/celebrate'
import type { Identity } from '../identity/IdentityContext'
import { JobDetail } from '../pages/JobDetail'
import { orderDetail, quote, renderAt, stubFetch } from '../testing'

const ana: Identity = { role: 'client', name: 'Ana' }
const juan: Identity = { role: 'technician', id: 1, name: 'Técnico 1' }
const quotes = [quote(1, { amount: '650.00', status: 'ACCEPTED' })]
const breakdown = { total: '650.00', platform_fee: '65.00', technician_payout: '585.00', confirmed: false }

function pending(extra: { amount?: string; expiresIn?: number } = {}): OrderDetail {
  const { amount = '650.00', expiresIn = 600 } = extra
  return orderDetail({
    status: 'PENDING_PAYMENT',
    accepted_quote_id: 1,
    quotes,
    breakdown,
    qr: { codi_qr_id: 'IDC-1', qr_string: 'codi://x', amount, expires_at: '2000-01-01T00:00:00Z', seconds_left: expiresIn },
  })
}

const paid = orderDetail({ status: 'PAID_DELIVERED', accepted_quote_id: 1, quotes, breakdown: { ...breakdown, confirmed: true } })

let celebrations: Celebration[]
let stop: () => void

beforeEach(() => {
  vi.useFakeTimers()
  resetCelebrations()
  celebrations = []
  stop = onCelebration((celebration) => celebrations.push(celebration))
})
afterEach(() => {
  stop()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
async function show(identity: Identity) {
  renderAt(<JobDetail />, identity, '/trabajos/1', '/trabajos/:id')
  await tick()
}

describe('cobro y calificación', () => {
  it('muestra QR, cuenta regresiva y desglose', async () => {
    stubFetch(() => [200, pending()])
    await show(ana)
    expect(screen.getByTitle('Código QR CoDi')).toBeTruthy()
    expect(screen.getByText(/expira en (10:00|9:59)/)).toBeTruthy()
    expect(screen.getByText(/65\.00/)).toBeTruthy()
    expect(screen.getByText(/585\.00/)).toBeTruthy()
    expect(screen.queryByText(/Modo prueba/)).toBeNull()
  })

  it('avisa que en modo prueba el QR cobra un centavo', async () => {
    stubFetch(() => [200, pending({ amount: '0.01' })])
    await show(ana)
    expect(screen.getByText(/Modo prueba: este QR cobra .*0\.01/)).toBeTruthy()
  })

  it('al expirar el técnico puede generar otro', async () => {
    const started = Date.now()
    // Como el servidor real: cada consulta informa menos segundos.
    const fetchMock = stubFetch(() => [200, pending({ expiresIn: Math.max(0, 2 - Math.floor((Date.now() - started) / 1000)) })])
    await show(juan)
    expect(screen.queryByRole('button', { name: 'Nuevo QR' })).toBeNull()
    await tick(3000)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo QR' }))
    await tick()
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/orders/1/request-payment')).toBe(true)
  })

  it('al llegar el pago celebra una vez y abre la calificación', async () => {
    let current = pending()
    stubFetch(() => [200, current])
    await show(ana)
    current = paid
    await tick(3000)
    await tick(5000)
    expect(celebrations.map((c) => c.kind)).toEqual(['paid'])
    expect(screen.getByRole('dialog', { name: 'Calificar el trabajo' })).toBeTruthy()
  })

  it('abrir una orden ya pagada no celebra de nuevo', async () => {
    stubFetch(() => [200, paid])
    await show(ana)
    expect(celebrations).toEqual([])
  })

  it('envía la calificación', async () => {
    const fetchMock = stubFetch((_url, method) =>
      method === 'POST' ? [201, { technician: { average_rating: '4.80' } }] : [200, paid],
    )
    await show(ana)
    const send = screen.getByRole('button', { name: 'Enviar calificación' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '4 estrellas' }))
    fireEvent.change(screen.getByPlaceholderText('Cuenta cómo te fue'), { target: { value: 'Bien' } })
    fireEvent.click(send)
    await tick(500)
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(JSON.parse(post[1].body)).toEqual({ rating: 4, comment: 'Bien' })
    expect(celebrations.at(-1)?.title).toBe('¡Gracias por calificar!')
  })
})

describe('errores del cobro', () => {
  it('el error desaparece cuando la orden cambia', async () => {
    let current = pending({ expiresIn: 0 })
    stubFetch((_url, method) => (method === 'POST' ? [409, { detail: 'Hay un pago en proceso' }] : [200, current]))
    await show(juan)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo QR' }))
    await tick()
    expect(screen.getByText('Hay un pago en proceso')).toBeTruthy()
    current = paid
    await tick(3000)
    expect(screen.queryByText('Hay un pago en proceso')).toBeNull()
  })
})
