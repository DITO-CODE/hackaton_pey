import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderAt, stubFetch } from '../testing'
import { Demo } from './Demo'
import { MyJobs } from './MyJobs'
import { TechnicianProfile } from './TechnicianProfile'
import { Technicians } from './Technicians'

const juan = { id: 3, name: 'Juan Pérez', specialty: 'Plomería', average_rating: '4.80', completed_jobs_count: 12 }
const page = (items: unknown[], totalPages = 1) => ({ items, page: 1, page_size: 10, total: items.length, total_pages: totalPages })
const urls = (mock: ReturnType<typeof stubFetch>) => mock.mock.calls.map(([url]) => new URL(url, 'http://x'))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('páginas', () => {
  it('el directorio filtra y regresa a la primera página', async () => {
    const fetchMock = stubFetch(() => [200, page([juan], 3)])
    renderAt(<Technicians />, { role: 'client', name: 'Ana' })
    await screen.findByText('Juan Pérez')
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await waitFor(() => expect(urls(fetchMock).at(-1)!.searchParams.get('page')).toBe('2'))
    fireEvent.change(screen.getByLabelText('Especialidad'), { target: { value: 'Plomería' } })
    await waitFor(() => {
      const last = urls(fetchMock).at(-1)!.searchParams
      expect([last.get('specialty'), last.get('page')]).toEqual(['Plomería', '1'])
    })
  })

  it('el perfil muestra reseñas', async () => {
    stubFetch(() => [200, { ...juan, bio: null, reviews: [{ id: 1, order_id: 1, rating: 5, comment: 'Excelente', created_at: new Date().toISOString() }] }])
    renderAt(<TechnicianProfile />, { role: 'client', name: 'Ana' }, '/tecnicos/3', '/tecnicos/:id')
    expect(await screen.findByText('Excelente')).toBeTruthy()
    expect(screen.getByLabelText('5 de 5')).toBeTruthy()
  })

  it('"Mis trabajos" filtra según quién soy', async () => {
    const fetchMock = stubFetch(() => [200, page([])])
    renderAt(<MyJobs />, { role: 'technician', id: 3, name: 'Juan' })
    await screen.findByText(/Aún no tienes trabajos/)
    expect(urls(fetchMock)[0].searchParams.get('technician_id')).toBe('3')
    cleanup()
    renderAt(<MyJobs />, { role: 'client', name: 'Ana' })
    await screen.findByText('Mis solicitudes')
    await waitFor(() => expect(urls(fetchMock).at(-1)!.searchParams.get('client_name')).toBe('Ana'))
  })

  it('la demo muestra cliente y técnico a la vez', async () => {
    stubFetch((url) => [200, url.startsWith('/api/technicians/') ? { ...juan, reviews: [] } : url.startsWith('/api/technicians') ? page([juan]) : page([])])
    render(<Demo />)
    const client = await screen.findByRole('region', { name: '👤 Cliente' })
    const technician = screen.getByRole('region', { name: '🔧 Técnico' })
    expect(within(client).getByText('¿Qué necesitas reparar?')).toBeTruthy()
    expect(within(technician).queryByText('¿Qué necesitas reparar?')).toBeNull()
  })
})

describe('demo sin técnicos', () => {
  it('no inventa una identidad', async () => {
    stubFetch(() => [200, page([])])
    render(<Demo />)
    const technician = await screen.findByRole('region', { name: '🔧 Técnico' })
    expect(within(technician).getByText(/Aún no hay técnicos/)).toBeTruthy()
    expect(within(technician).queryByRole('button')).toBeNull()
  })
})
