// Reflejan backend/app/schemas.py. Los montos llegan como texto ("650.00").
export type OrderStatus =
  | 'OPEN_FOR_QUOTES'
  | 'QUOTES_RECEIVED'
  | 'IN_PROGRESS'
  | 'PENDING_PAYMENT'
  | 'PAID_DELIVERED'
  | 'COMPLETED_RATED'

export interface Page<T> {
  items: T[]
  page: number
  page_size: number
  total: number
  total_pages: number
}

export interface Technician {
  id: number
  name: string
  specialty: string
  average_rating: string
  completed_jobs_count: number
  can_receive_payments: boolean
  /** Cuenta simulada del modo demostración. */
  payout_demo: boolean
}

export interface Review {
  id: number
  order_id: number
  rating: number
  comment: string | null
  created_at: string
}

export interface TechnicianProfile extends Technician {
  bio: string | null
  created_at: string
  reviews: Review[]
}

export interface OrderSummary {
  id: number
  num_ref: string
  client_name: string
  title: string
  category: string | null
  description: string
  status: OrderStatus
  created_at: string
  quotes_count: number
}

export interface Quote {
  id: number
  order_id: number
  technician_id: number
  amount: string
  estimated_time: string | null
  notes: string | null
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  created_at: string
}

export interface QuoteDetail extends Quote {
  technician: Technician & { recent_reviews: Review[] }
}

export interface Breakdown {
  total: string
  confirmed: boolean
  direct: boolean
  demo: boolean
}

export interface Qr {
  codi_qr_id: string
  qr_string: string
  amount: string
  expires_at: string
  /** Calculado por el servidor; no depende del reloj del dispositivo. */
  seconds_left: number
}

export interface OrderDetail extends OrderSummary {
  accepted_quote_id: number | null
  quotes: QuoteDetail[]
  breakdown: Breakdown | null
  qr: Qr | null
}

export interface PaymentRequest {
  order_id: number
  status: OrderStatus
  qr: Qr
  breakdown: Breakdown
}

export interface ReviewResult {
  order_status: OrderStatus
  review: Review
  technician: Technician
}
