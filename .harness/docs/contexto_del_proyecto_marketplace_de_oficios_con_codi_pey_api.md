# CONTEXTO DEL PROYECTO - MARKETPLACE DE OFICIOS CON CODI (PEY API)
**Evento:** Hackatón México (`hackatonmexico.com`)
**Categoría:** Negocios que cobran y entregan (`#negocios-que-cobran-y-entregan`)
**Stack sugerido:** Backend en Python (FastAPI) + PostgreSQL + Frontend en React (Tailwind CSS)

---

## 1. VISIÓN Y OBJETIVO DEL MVP
Plataforma *on-demand* que conecta a clientes con trabajadores de oficios independientes (plomeros, electricistas, cerrajeros, técnicos) eliminando fricciones de confianza y cobranza mediante pagos electrónicos inmediatos con **CoDi®** a través de la API de **Pey** (`docs.pey.mx`).

### Propuesta de valor clave
1. **Cotización competitiva sin riesgo:** El cliente recibe múltiples cotizaciones gratuitas y elige según precio, calificación, historial de trabajos pagados y comentarios reales.
2. **Cobro contra entrega verificable:** No se cobra por cotizar ni por adelantado; el cobro CoDi se genera únicamente al finalizar/entregar el servicio.
3. **Monetización por plataforma concentradora:** La plataforma recibe el pago total vía Pey, retiene un porcentaje de comisión (`platform_fee`) al confirmarse el *webhook* y calcula el neto a dispersar al técnico (`technician_payout`).
4. **Cero fricción de onboarding para la demo:** No existen flujos de KYC ni verificación de documentos de identidad para clientes ni trabajadores. La reputación verificada por pagos reales sustituye el KYC.

---

## 2. REGLAS DE NEGOCIO ESTRICTAS

1. **Sin cobro por cotización:**
   - Una solicitud (`service_orders`) puede recibir N cotizaciones (`quotes`) de distintos trabajadores sin costo alguno.
   - Al aceptar una cotización, el resto de cotizaciones de esa orden pasan automáticamente a estado `REJECTED`.
2. **Cobro único al entregar:**
   - El código QR CoDi (`POST https://api.pey.mx/codi/qr`) o notificación push (`POST https://api.pey.mx/codi/pn`) se genera **únicamente** cuando el trabajador marca el trabajo como listo para entrega (`PENDING_PAYMENT`).
3. **Cálculo de comisión al cierre (Webhook):**
   - La comisión de la plataforma (ej. `10%` configurable vía variable de entorno `PLATFORM_FEE_RATE=0.10`) se calcula y registra en servidor solo cuando Pey confirma el pago vía *webhook*.
4. **Idempotencia obligatoria en Webhooks:**
   - Todo evento recibido desde Pey debe registrar su `transactionId` único antes de mutar estados o saldos. Si llega un reintento con el mismo `transactionId`, el endpoint responde `200 OK` sin duplicar comisiones ni incrementar contadores.
5. **Reputación y calificación post-entrega:**
   - Solo las órdenes en estado `PAID_DELIVERED` habilitan el endpoint de calificación (`reviews`).
   - El contador `completed_jobs_count` del técnico se incrementa en `+1` **exclusivamente** al confirmarse el pago real vía *webhook* de Pey.
   - Al enviarse la reseña (1 a 5 estrellas + comentario), se recalcula `average_rating` y la orden pasa a `COMPLETED_RATED`.
6. **Sin KYC / Sin verificación de identidad:**
   - Los agentes **no** deben implementar validación de INE, documentos, selfies ni flujos de aprobación manual de cuentas para el MVP.

---

## 3. MÁQUINA DE ESTADOS DE LA ORDEN (`service_orders.status`)

1. `OPEN_FOR_QUOTES`: El cliente publicó su necesidad (ej. *"Fuga de agua en tarja"*).
2. `QUOTES_RECEIVED`: Uno o más trabajadores enviaron cotización (`quotes`). El cliente visualiza precio, tiempo estimado, `average_rating`, `completed_jobs_count` y `recent_reviews` de cada postulante.
3. `IN_PROGRESS`: El cliente aceptó una cotización (`accepted_quote_id`). El técnico ejecuta el trabajo.
4. `PENDING_PAYMENT`: El técnico finalizó el trabajo y solicita el cobro. El backend invoca a Pey (`POST /codi/qr`) y devuelve el QR CoDi al frontend.
5. `PAID_DELIVERED`: El *webhook* de Pey confirma la recepción del dinero (`codi.qr.payment_received` / `codi.pn.payment_received`). Se calcula `platform_fee` y `technician_payout`, se incrementa `completed_jobs_count` del técnico y se desbloquea la reseña.
6. `COMPLETED_RATED`: El cliente envió su calificación y comentario. Orden cerrada.

---

## 4. INTEGRACIÓN CON API DE PEY (`https://api.pey.mx`)

### Autenticación
- Header: `Authorization: Bearer <PEY_API_KEY>`

### Generación de cobro QR CoDi (al entregar)
- **Endpoint:** `POST https://api.pey.mx/codi/qr`
- **Payload enviado:**
```json
{
  "amount": 650.00,
  "concept": "Servicio #ORD-204 - Plomería",
  "expiration": 600,
  "numRef": "ORD-204"
}
```
*(Nota para demo en producción con dinero real: permitir modo prueba con monto mínimo `$0.01 MXN` según guía de Pey sin alterar la lógica de negocio).*

### Recepción de Webhook
- **Endpoint local:** `POST /api/webhooks/pey`
- **Verificación:** Validar firma del header `webhook-signature` (Standard Webhooks) usando `PEY_WEBHOOK_SECRET`.
- **Payload esperado de Pey:**
```json
{
  "amount": 650.00,
  "apiKeyId": "01M3QMMR6X9CBVDY1SF3G8QBJW",
  "codiQrId": "01HXYZQR1234567890ABCDEFGH",
  "concept": "Servicio #ORD-204 - Plomería",
  "datePaid": 1790724818,
  "numRef": "ORD-204",
  "transactionId": "01HXYZTXN1234567890RSTUVWX",
  "type": "codi.qr.payment_received"
}
```

---

## 5. ESQUEMA DE BASE DE DATOS (POSTGRESQL)

### `technicians`
- `id` (PK, UUID o Serial)
- `name` (VARCHAR, requerido)
- `specialty` (VARCHAR, ej. `Plomería`, `Electricidad`, `Cerrajería`)
- `bio` (TEXT, opcional)
- `average_rating` (NUMERIC(3,2), default `0.00`)
- `completed_jobs_count` (INT, default `0`)
- `created_at` (TIMESTAMP)

### `service_orders`
- `id` (PK, Serial)
- `num_ref` (VARCHAR, UNIQUE, ej. `ORD-204`)
- `client_name` (VARCHAR, requerido)
- `title` (VARCHAR, requerido)
- `description` (TEXT, requerido)
- `status` (VARCHAR: `OPEN_FOR_QUOTES`, `QUOTES_RECEIVED`, `IN_PROGRESS`, `PENDING_PAYMENT`, `PAID_DELIVERED`, `COMPLETED_RATED`)
- `accepted_quote_id` (FK -> `quotes.id`, nullable)
- `gross_amount` (NUMERIC(10,2), nullable)
- `platform_fee` (NUMERIC(10,2), nullable)
- `technician_payout` (NUMERIC(10,2), nullable)
- `codi_qr_data` (TEXT/JSONB, datos del QR devuelto por Pey para renderizar en UI)
- `created_at` (TIMESTAMP)

### `quotes`
- `id` (PK, Serial)
- `order_id` (FK -> `service_orders.id`)
- `technician_id` (FK -> `technicians.id`)
- `amount` (NUMERIC(10,2), requerido)
- `estimated_time` (VARCHAR, ej. `"1 hora"`)
- `notes` (TEXT)
- `status` (VARCHAR: `PENDING`, `ACCEPTED`, `REJECTED`)
- `created_at` (TIMESTAMP)

### `payment_events` (Tabla de idempotencia)
- `id` (PK, Serial)
- `transaction_id` (VARCHAR, **UNIQUE**, clave de idempotencia)
- `num_ref` (VARCHAR, indexado)
- `event_type` (VARCHAR)
- `raw_payload` (JSONB)
- `processed_at` (TIMESTAMP)

### `reviews`
- `id` (PK, Serial)
- `order_id` (FK -> `service_orders.id`, **UNIQUE**)
- `technician_id` (FK -> `technicians.id`)
- `rating` (INT, CHECK `rating BETWEEN 1 AND 5`)
- `comment` (TEXT)
- `created_at` (TIMESTAMP)

---

## 6. CONTRATO DE ENDPOINTS API (FASTAPI)

- `POST /api/technicians` -> Crear perfil rápido de técnico (sin verificación).
- `GET /api/technicians/{id}` -> Obtener perfil público, `average_rating`, `completed_jobs_count` y lista de `reviews`.
- `POST /api/orders` -> Cliente crea solicitud de servicio.
- `GET /api/orders` -> Listar solicitudes abiertas y en curso.
- `GET /api/orders/{order_id}` -> Detalle de orden + lista de cotizaciones con reputación y comentarios embebidos de cada técnico.
- `POST /api/orders/{order_id}/quotes` -> Técnico envía cotización sin costo.
- `POST /api/orders/{order_id}/quotes/{quote_id}/accept` -> Cliente acepta cotización -> orden pasa a `IN_PROGRESS`.
- `POST /api/orders/{order_id}/request-payment` -> Técnico marca entrega -> llama a `POST https://api.pey.mx/codi/qr` -> guarda QR y pasa orden a `PENDING_PAYMENT`.
- `POST /api/webhooks/pey` -> Recibe confirmación de Pey -> valida firma e idempotencia -> calcula comisión (`gross_amount`, `platform_fee`, `technician_payout`) -> incrementa `completed_jobs_count` -> pasa orden a `PAID_DELIVERED`.
- `POST /api/orders/{order_id}/review` -> Cliente califica (1-5) y comenta (solo si `status == PAID_DELIVERED`) -> recalcula `average_rating` -> pasa orden a `COMPLETED_RATED`.

---

## 7. REQUERIMIENTOS DE UI PARA LA DEMO EN VIVO
Para demostrar el recorrido completo en menos de 3 minutos frente a jueces:
1. **Selector / Vista Dual (Cliente vs. Técnico):** Permitir alternar fácilmente o mostrar lado a lado la vista del cliente y la del trabajador.
2. **Comparador de Cotizaciones:** Tarjetas claras mostrando precio, tiempo, estrellas (`★`), número de trabajos finalizados y comentarios recientes del técnico.
3. **Pantalla de Cobro CoDi en Tiempo Real:** Mostrar el código QR generado por Pey, el desglose (Total / Comisión plataforma / Neto técnico) y actualización automática de estado (vía *polling* o SSE/WebSocket) en cuanto llegue el *webhook* del pago.
4. **Modal/Formulario de Calificación Inmediata:** Se despliega automáticamente tras confirmarse el pago para cerrar el ciclo y actualizar la reputación del técnico en pantalla.