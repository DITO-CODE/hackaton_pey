// Utilidades compartidas por las pruebas.
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import type { OrderDetail, QuoteDetail } from './api/types'
import { IdentityProvider, type Identity } from './identity/IdentityContext'

export function quote(id: number, extra: Partial<QuoteDetail> = {}): QuoteDetail {
  return {
    id,
    order_id: 1,
    technician_id: id,
    amount: `${600 + id * 50}.00`,
    estimated_time: '1 hora',
    notes: null,
    status: 'PENDING',
    created_at: new Date().toISOString(),
    technician: {
      id,
      name: `Técnico ${id}`,
      specialty: 'Plomería',
      average_rating: '4.50',
      completed_jobs_count: 3,
      can_receive_payments: true,
      payout_demo: false,
      recent_reviews: [],
    },
    ...extra,
  }
}

export function orderDetail(extra: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 1,
    num_ref: 'ORD-1',
    client_name: 'Ana',
    title: 'Fuga de agua',
    category: 'Plomería',
    description: 'En la tarja',
    status: 'QUOTES_RECEIVED',
    created_at: new Date().toISOString(),
    quotes_count: 2,
    accepted_quote_id: null,
    quotes: [quote(1), quote(2)],
    breakdown: null,
    qr: null,
    ...extra,
  }
}

/** `handler` devuelve [estado, cuerpo] para cada petición. */
export function stubFetch(handler: (url: string, method: string, body?: unknown) => [number, unknown]) {
  const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
    const [status, body] = handler(url, init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : undefined)
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function renderAt(element: ReactNode, identity: Identity, url = '/', path = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <IdentityProvider initial={identity} persist={false}>
        <Routes>
          <Route path={path} element={element} />
        </Routes>
      </IdentityProvider>
    </MemoryRouter>,
  )
}
