import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, queryString } from './client'

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe('api', () => {
  it('omite los filtros vacíos', () => {
    expect(queryString({ q: '', page: 2, category: undefined })).toBe('?page=2')
  })

  it('envía JSON a la ruta correcta', async () => {
    const fetchMock = respond(201, { id: 1 })
    await api.createQuote(7, { technician_id: 1, amount: '650' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/orders/7/quotes')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ technician_id: 1, amount: '650' })
  })

  it('usa POST aunque no haya cuerpo', async () => {
    const fetchMock = respond(200, {})
    await api.requestPayment(3)
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')
  })

  it('muestra el mensaje del servidor en un 409', async () => {
    respond(409, { detail: 'La orden ya fue pagada' })
    await expect(api.requestPayment(1)).rejects.toEqual(new ApiError(409, 'La orden ya fue pagada'))
  })

  it('traduce los campos de un 422', async () => {
    respond(422, { detail: [{ loc: ['body', 'amount'] }, { loc: ['body', 'title'] }] })
    await expect(api.getOrder(1, { technician_id: 1 })).rejects.toThrow('Revisa: precio, título')
  })

  it('avisa si no hay conexión', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(api.getOrder(1, { technician_id: 1 })).rejects.toThrow('No hay conexión')
  })
})
