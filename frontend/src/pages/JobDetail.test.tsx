import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onCelebration, resetCelebrations, type Celebration } from '../effects/celebrate'
import type { Identity } from '../identity/IdentityContext'
import { orderDetail, quote, renderAt, stubFetch } from '../testing'
import { JobDetail } from './JobDetail'

const ana: Identity = { role: 'client', name: 'Ana' }
const show = (identity: Identity) => renderAt(<JobDetail />, identity, '/trabajos/1', '/trabajos/:id')

let celebrations: Celebration[]
let stop: () => void

beforeEach(() => {
  resetCelebrations()
  celebrations = []
  stop = onCelebration((celebration) => celebrations.push(celebration))
})
afterEach(() => {
  stop()
  cleanup()
  vi.unstubAllGlobals()
})

describe('detalle del trabajo', () => {
  it('el dueño compara y acepta; se celebra al confirmar el servidor', async () => {
    const fetchMock = stubFetch(() => [200, orderDetail()])
    show(ana)
    expect(await screen.findByText('Mejor precio')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Aceptar por .*700/ }))
    await waitFor(() => expect(celebrations.map((c) => c.kind)).toEqual(['accept']))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/orders/1/quotes/2/accept')).toBe(true)
  })

  it('si el servidor rechaza, no hay celebración', async () => {
    stubFetch((_url, method) => (method === 'POST' ? [409, { detail: 'Ya se aceptó otra' }] : [200, orderDetail()]))
    show(ana)
    fireEvent.click((await screen.findAllByRole('button', { name: /Aceptar por/ }))[0])
    expect(await screen.findByText('Ya se aceptó otra')).toBeTruthy()
    expect(celebrations).toEqual([])
  })

  it('el trabajo de otro cliente no se encuentra', async () => {
    const fetchMock = stubFetch(() => [404, { detail: 'Orden no encontrada' }])
    show({ role: 'client', name: 'Eva' })
    expect(await screen.findByText('Trabajo no encontrado')).toBeTruthy()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/orders/1?client_name=Eva')
  })

  it('el técnico se identifica y no ve comparador', async () => {
    const fetchMock = stubFetch(() => [200, orderDetail({ quotes: [quote(2)], quotes_count: 1 })])
    show({ role: 'technician', id: 2, name: 'Luis' })
    expect(await screen.findByText(/Ya cotizaste/)).toBeTruthy()
    expect(screen.queryByText('1 cotización')).toBeNull()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/orders/1?technician_id=2')
  })

  it('el técnico envía su cotización', async () => {
    const fetchMock = stubFetch((_url, method) =>
      method === 'POST' ? [201, { id: 9, amount: '650.00' }] : [200, orderDetail({ quotes: [] })],
    )
    show({ role: 'technician', id: 5, name: 'Juan' })
    fireEvent.change(await screen.findByLabelText('Precio (MXN)'), { target: { value: '650' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar cotización' }))
    await waitFor(() => expect(celebrations.map((c) => c.kind)).toEqual(['sent']))
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(JSON.parse(post[1].body)).toEqual({ technician_id: 5, amount: '650' })
  })

  it('el técnico no elegido lo sabe', async () => {
    stubFetch(() => [200, orderDetail({ status: 'IN_PROGRESS', accepted_quote_id: 1 })])
    show({ role: 'technician', id: 2, name: 'Luis' })
    expect(await screen.findByText('El cliente eligió otra cotización.')).toBeTruthy()
  })
})
