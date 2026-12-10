import type {
  OrderDetail,
  OrderSummary,
  Page,
  PaymentRequest,
  Quote,
  ReviewResult,
  Technician,
  TechnicianProfile,
} from './types'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const FIELD_NAMES: Record<string, string> = {
  name: 'nombre',
  specialty: 'especialidad',
  client_name: 'tu nombre',
  title: 'título',
  description: 'descripción',
  category: 'categoría',
  amount: 'precio',
  estimated_time: 'tiempo estimado',
  notes: 'notas',
  rating: 'calificación',
  comment: 'comentario',
}

function errorMessage(status: number, detail: unknown): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const fields = detail.map((item) => {
      const field = String(item?.loc?.at(-1) ?? '')
      return FIELD_NAMES[field] ?? field
    })
    return `Revisa: ${[...new Set(fields)].join(', ')}`
  }
  return `El servidor respondió con un error (${status})`
}

async function request<T>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, errorMessage(response.status, data?.detail))
  if (data === null) throw new ApiError(response.status, 'Respuesta inesperada del servidor')
  return data as T
}

type Params = Record<string, string | number | undefined | null>

export function queryString(params: Params): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const api = {
  listOrders: (params: Params = {}) => request<Page<OrderSummary>>(`/orders${queryString(params)}`),
  // `viewer` define qué cotizaciones devuelve el servidor.
  getOrder: (id: number, viewer: { client_name: string } | { technician_id: number }) =>
    request<OrderDetail>(`/orders/${id}${queryString(viewer)}`),
  createOrder: (body: {
    client_name: string
    title: string
    description: string
    category?: string
  }) => request<OrderSummary>('/orders', body),
  createQuote: (
    orderId: number,
    body: { technician_id: number; amount: string; estimated_time?: string; notes?: string },
  ) => request<Quote>(`/orders/${orderId}/quotes`, body),
  acceptQuote: (orderId: number, quoteId: number) =>
    request<OrderDetail>(`/orders/${orderId}/quotes/${quoteId}/accept`, undefined, 'POST'),
  requestPayment: (orderId: number) =>
    request<PaymentRequest>(`/orders/${orderId}/request-payment`, undefined, 'POST'),
  review: (orderId: number, body: { rating: number; comment: string }) =>
    request<ReviewResult>(`/orders/${orderId}/review`, body),
  listTechnicians: (params: Params = {}) =>
    request<Page<Technician>>(`/technicians${queryString(params)}`),
  getTechnician: (id: number) => request<TechnicianProfile>(`/technicians/${id}`),
  getConfig: () => request<{ demo_payouts: boolean }>('/config'),
  // Alta simulada: no se envía ningún dato bancario.
  linkDemoAccount: (id: number) =>
    request<Technician>(`/technicians/${id}/payout-account/demo`, undefined, 'POST'),
  createTechnician: (body: { name: string; specialty: string; bio?: string }) =>
    request<Technician>('/technicians', body),
}
