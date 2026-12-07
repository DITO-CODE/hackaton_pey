import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JobDetail } from '../pages/JobDetail'
import { orderDetail, renderAt, stubFetch } from '../testing'
import { splitAmount } from './fee'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('comisión de la plataforma', () => {
  // Mismos casos que backend/tests/test_money.py.
  it.each([
    ['650.00', 65, 585],
    ['0.05', 0.01, 0.04],
    ['333.33', 33.33, 300],
  ])('redondea %s igual que el servidor', (amount, fee, payout) => {
    expect(splitAmount(amount, '0.10')).toMatchObject({ fee, payout, percent: 10 })
  })

  it('se calcula mientras el técnico escribe el precio', async () => {
    stubFetch(() => [200, orderDetail({ quotes: [] })])
    renderAt(<JobDetail />, { role: 'technician', id: 5, name: 'Juan' }, '/trabajos/1', '/trabajos/:id')
    expect(await screen.findByText(/La plataforma cobra/)).toBeTruthy()
    expect(screen.queryByText('Tú recibes')).toBeNull()
    fireEvent.change(screen.getByLabelText('Precio (MXN)'), { target: { value: '800' } })
    expect(screen.getByText('Uso de la plataforma (10%)')).toBeTruthy()
    expect(screen.getByText(/80\.00/, { selector: 'dd' })).toBeTruthy()
    expect(screen.getByText('$720.00')).toBeTruthy()
  })

  it('el cliente no ve el aviso', async () => {
    stubFetch(() => [200, orderDetail()])
    renderAt(<JobDetail />, { role: 'client', name: 'Ana' }, '/trabajos/1', '/trabajos/:id')
    await screen.findByText('2 cotizaciones')
    expect(screen.queryByText(/La plataforma cobra/)).toBeNull()
  })
})
