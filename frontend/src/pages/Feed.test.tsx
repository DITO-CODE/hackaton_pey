import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OrderSummary } from '../api/types'
import { IdentityProvider, type Identity } from '../identity/IdentityContext'
import { Feed } from './Feed'

const order: OrderSummary = {
  id: 1,
  num_ref: 'ORD-1',
  client_name: 'Ana',
  title: 'Fuga de agua',
  category: 'Plomería',
  description: 'En la tarja',
  status: 'QUOTES_RECEIVED',
  created_at: new Date().toISOString(),
  quotes_count: 2,
}

function stubApi() {
  const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
    const body = init?.method === 'POST' ? order : { items: [order], page: 1, page_size: 8, total: 1, total_pages: 1 }
    return Promise.resolve(new Response(JSON.stringify(body), { status: init?.method === 'POST' ? 201 : 200 }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function show(identity: Identity, url = '/') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <IdentityProvider initial={identity} persist={false}>
        <Feed />
      </IdentityProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Feed', () => {
  it('muestra los trabajos y al técnico le ofrece cotizar', async () => {
    const fetchMock = stubApi()
    show({ role: 'technician', id: 1, name: 'Juan' })
    expect(await screen.findByText('Fuga de agua')).toBeTruthy()
    expect(screen.queryByText('2 cotizaciones')).toBeNull()
    expect(new URL(fetchMock.mock.calls[0][0], 'http://x').searchParams.get('open_only')).toBe('true')
    expect(screen.getByRole('link', { name: 'Cotizar' }).getAttribute('href')).toBe('/trabajos/1')
    expect(screen.queryByText('¿Qué necesitas reparar?')).toBeNull()
  })

  it('envía la búsqueda y la categoría al servidor', async () => {
    const fetchMock = stubApi()
    show({ role: 'client', name: 'Ana' }, '/?q=fuga&category=Plomer%C3%ADa')
    await screen.findByText('Fuga de agua')
    const url = new URL(fetchMock.mock.calls[0][0], 'http://x')
    expect(url.searchParams.get('q')).toBe('fuga')
    expect(url.searchParams.get('category')).toBe('Plomería')
    expect(url.searchParams.get('client_name')).toBe('Ana')
    expect(screen.getByText('2 cotizaciones')).toBeTruthy()
  })

  it('el cliente publica con su nombre', async () => {
    const fetchMock = stubApi()
    show({ role: 'client', name: 'Ana' })
    fireEvent.click(screen.getByText('¿Qué necesitas reparar?'))
    fireEvent.change(screen.getByPlaceholderText(/Título/), { target: { value: 'Sin luz' } })
    fireEvent.change(screen.getByPlaceholderText('Describe el problema'), { target: { value: 'Corto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar gratis' }))
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
      expect(JSON.parse(post![1].body)).toMatchObject({ client_name: 'Ana', title: 'Sin luz' })
    })
  })
})
