# Chambitas

Marketplace on-demand de oficios (plomeros, electricistas, cerrajeros, técnicos). El cliente compara cotizaciones gratuitas y paga con CoDi, vía Pey, solo al entregarse el trabajo. MVP para Hackatón México, categoría `#negocios-que-cobran-y-entregan`.

Idioma: interfaz y documentación en español; identificadores de código en inglés.

## Fuentes

- `.harness/docs/contexto_del_proyecto_marketplace_de_oficios_con_codi_pey_api.md`: negocio, esquema de BD, endpoints y demo.
- `.harness/docs/pey-openapi.json`: contrato de la API de Pey (versión 2026-10-20). Su sección `webhooks` está vacía.
- Webhooks: https://docs.pey.mx/docs/webhooks/introduction/

Si el contexto contradice lo escrito aquí sobre Pey, manda este archivo y el OpenAPI.

## Estado y stack

Backend en `backend/`: FastAPI síncrono + SQLAlchemy + PostgreSQL. Frontend en `frontend/`: React + TypeScript + Vite + Tailwind (Node 20.19 o superior). Despliegue en Railway: `DESPLIEGUE.md`.

Frontend, desde `frontend/`: `npm run dev` (puerto 5173, redirige `/api`), `npm test`, `npm run build`. Librerías: `react`, `react-router-dom`, `qrcode.react`; efectos y sonidos propios en `src/effects/`. El efecto de éxito se muestra solo cuando el servidor confirma.

En esta máquina el entorno Python es `backend/.venv` (no hay `uv`) y PostgreSQL es Postgres.app.

Librerías: `fastapi`, `uvicorn`, `sqlalchemy`, `psycopg[binary]`, `httpx`, `standardwebhooks`; `pytest` para desarrollo. No agregar otras sin necesidad. Las tablas se crean con `create_all`, que no altera tablas existentes.

Comandos, desde `backend/` (el `.env` está en la raíz; plantilla en `.env.example`):

```
uv run pytest                                          # requiere la base chambitas_test
uv run uvicorn scripts.fake_pey:app --port 8001        # Pey simulado
uv run --env-file ../.env uvicorn app.main:app         # API
uv run --env-file ../.env python -m scripts.seed       # datos de ejemplo
uv run --env-file ../.env python -m scripts.simulate_webhook --qr-id <id> --amount <monto>
```

## Reglas de negocio

1. Cotizar es gratis. Al aceptar una cotización, las demás de la orden pasan a `REJECTED`.
2. El cobro CoDi se genera únicamente cuando el técnico marca la entrega.
3. **Sin comisión.** El cliente paga directo a la cuenta del técnico. `platform_fee` queda en 0 y `technician_payout` es el total.
4. `completed_jobs_count` sube +1 exclusivamente por un pago confirmado.
5. Solo una orden `PAID_DELIVERED` admite reseña (1 a 5 + comentario). La reseña recalcula `average_rating` y cierra la orden.
6. Sin KYC: no implementar INE, documentos, selfies ni aprobación de cuentas.
7. **Prohibido concentrar pagos de terceros** (reglas del hackatón y Términos del API; descalifica). Un técnico sin cuenta no genera QR. Cobrar a cuentas de terceros requiere autorización escrita de Pey (cláusula 3.3).

## Cuentas de cobro

`technicians.payout_account`: id de cuenta en Pey (QR con `bankAccountId`), `OWN` (cuenta de la API key; solo para su dueño, un único técnico) o vacío. Se vincula con `PUT`/`DELETE /api/technicians/{id}/payout-account` y el encabezado `X-Admin-Key` (`ADMIN_KEY`). La API solo publica `can_receive_payments`. Cada `codi_qrs` guarda su cuenta y deja de mostrarse si la del técnico cambia.

**Modo demostración** (`DEMO_PAYOUTS=true`): el técnico registra su cuenta con un asistente (`POST /api/technicians/{id}/payout-account/demo`), que simula la activación y no recibe datos bancarios. Queda como `DEMO:<id>`: cada cobro es de $0.01 a la cuenta de la API key y la pantalla lo avisa a los jueces. Nunca reemplaza una cuenta real. `GET /api/config` informa si está activo. Al arrancar con el modo apagado se borran las cuentas `DEMO:`.

Dinero siempre con `Decimal` / `NUMERIC(10,2)`, nunca `float`. Única excepción: al serializar el monto en el JSON que se envía.

## Visibilidad

- Un cliente solo ve sus trabajos; un técnico no ve cotizaciones, precios ni cantidad de competidores.
- `GET /api/orders/{order_id}` recibe `client_name` o `technician_id` y filtra en el servidor; sin ninguno no devuelve cotizaciones, desglose ni QR.
- `GET /api/orders?open_only=true` es la lista del técnico. Solo con `client_name` se informa `quotes_count`.
- A quien no es el dueño, `QUOTES_RECEIVED` se le informa como `OPEN_FOR_QUOTES`.
- Sin inicio de sesión la identidad es declarada: ordena la demo, no es seguridad.

## Estados de la orden

`OPEN_FOR_QUOTES` → `QUOTES_RECEIVED` → `IN_PROGRESS` → `PENDING_PAYMENT` → `PAID_DELIVERED` → `COMPLETED_RATED`

Toda transición se valida en el servidor contra el estado actual.

## API propia

- `POST /api/technicians`, `GET /api/technicians` (paginado), `GET /api/technicians/{id}`
- `POST /api/orders`, `GET /api/orders` (paginado; filtros `status`, `category`, `q`, `client_name`, `technician_id`; sin `status`, `client_name` ni `technician_id` omite `COMPLETED_RATED`; devuelve `description` y `quotes_count`), `GET /api/orders/{order_id}` (incluye cotizaciones con reputación y reseñas recientes)
- `POST /api/orders/{order_id}/quotes`
- `POST /api/orders/{order_id}/quotes/{quote_id}/accept`
- `POST /api/orders/{order_id}/request-payment`
- `POST /api/orders/{order_id}/review`
- `POST /api/webhooks/pey`

### `GET /api/technicians`: paginación y filtros

Sirve para elegir en la demo qué técnico cotiza, ya que no hay inicio de sesión.

| Parámetro | Regla | Default |
|---|---|---|
| `page` | Entero ≥ 1 | 1 |
| `page_size` | Entero de 1 a 50 | 10 |
| `specialty` | Coincidencia exacta (`Plomería`, `Electricidad`...) | sin filtro |
| `q` | Parte del nombre, sin distinguir mayúsculas; máx. 100 caracteres | sin filtro |
| `min_rating` | De 0 a 5 | sin filtro |
| `sort` | `rating`, `jobs` o `recent` (lista cerrada) | `rating` |

Respuesta:

```json
{
  "items": [{"id": 1, "name": "Juan Pérez", "specialty": "Plomería", "average_rating": "4.80", "completed_jobs_count": 12}],
  "page": 1,
  "page_size": 10,
  "total": 23,
  "total_pages": 3
}
```

- Los filtros se combinan con AND y `total` respeta los filtros.
- La lista no incluye `bio` ni reseñas; eso queda en `GET /api/technicians/{id}`.
- El orden desempata por `id` para no repetir registros entre páginas.
- Filtrar y paginar en la base de datos, nunca en memoria.
- Parámetros inválidos: `422`. Página fuera de rango: `items: []`.
- Pruebas: cada filtro, filtros combinados, límite de `page_size`, página fuera de rango y páginas sin duplicados.

## Integración con Pey

Base `https://api.pey.mx`, header `Authorization: Bearer <API key>`. **Es producción: cada pago mueve dinero real.** No hay sandbox.

### Crear el cobro: `POST /codi/qr`

| Campo | Regla |
|---|---|
| `amount` | Monto en MXN. `0` deja que el pagador elija: nunca enviarlo |
| `concept` | Máximo 40 caracteres; recortar |
| `numRef` | `^[0-9]{1,7}$`. Enviar `204`, no `ORD-204` |
| `expiration` | Segundos, mínimo 360. Usar 600. `0` es sin expiración: no usarlo |
| `metadata` | Opcional; valores escalares |

Responde `201` con `id` y `qrString`. Dibujar el QR en el frontend desde `qrString` (`generateImage` hace más lenta la respuesta).

Manejar `400`, `429` (límite de llamadas), `500`, `503` y timeouts. Si falla, la orden conserva su estado y su QR.

`request-payment` bloquea la orden mientras llama a Pey. Con un QR vigente devuelve el mismo; si expiró, consulta primero todos los QR de la orden y solo crea otro si ninguno fue pagado. Un pago `PENDING` impide crear otro durante 5 minutos tras la expiración.

Otro servicio: `GET /transaction/codi/qr/{id}` (consultar pagos de un QR). `POST /codi/pn` queda fuera del MVP porque su webhook no trae `codiQrId`.

### Webhook

- Firma Standard Webhooks: verificar con la librería `standardwebhooks` sobre el cuerpo **crudo** y `PEY_WEBHOOK_SECRET`. Firma inválida: rechazar sin mutar nada.
- Eventos: `codi.qr.payment_received` y `codi.pn.payment_received` (este sin `codiQrId`).
- Campos: `transactionId`, `type`, `amount`, `numRef`, `concept`, `datePaid` (Unix, segundos), `apiKeyId`, `codiQrId`, `metadata`.
- Una URL por API key; se registra en https://portal.pey.mx/developers y el secreto se muestra una sola vez.
- La política de reintentos no está documentada en las páginas revisadas.

Procesamiento (`app/payments.py`), todo en una transacción de BD:

1. Insertar en `payment_events` (`transaction_id` UNIQUE). Si ya existe, responder `200` sin hacer nada más.
2. Localizar el QR por `codiQrId` en `codi_qrs` y bloquear su orden (`SELECT ... FOR UPDATE`).
3. Cerrarla solo si está en `PENDING_PAYMENT` y el monto coincide con el de ese QR.
4. Registrar el total, sumar el trabajo al técnico y pasar a `PAID_DELIVERED`.

Un QR puede pagarse varias veces hasta expirar, cada pago con otro `transactionId`. Los pagos excedentes, con monto distinto o sin orden se registran, responden `200` y no alteran estados ni contadores. Leer el monto con `parse_float=Decimal`.

## Decisiones propias sobre el contexto

- **Modo prueba:** con `PEY_TEST_AMOUNT=0.01` se cobra ese monto, pero se registra la cotización aceptada.
- **Tabla `codi_qrs`:** guarda cada QR emitido (orden, id, `qrString`, monto, expiración) para no perder pagos de un QR anterior.
- **Respaldo:** el detalle de una orden en `PENDING_PAYMENT` consulta a Pey todos sus QR como máximo cada 15 s; solo cuentan las transacciones `PAID`.
- **Ensayo:** `PEY_BASE_URL` apunta al Pey simulado en local y a `https://api.pey.mx` en producción.

## UI de la demo (recorrido en menos de 3 minutos)

1. Vista dual cliente / técnico.
2. Comparador de cotizaciones: precio, tiempo, ★, trabajos pagados y comentarios recientes.
3. Cobro en vivo: QR, total que llega directo al técnico y actualización automática.
4. Modal de calificación que se abre al confirmarse el pago.

## Secretos

- `.env` está en `.gitignore`; no hacer commit ni imprimir su contenido.
- Hoy vive en `.harness/docs/.env` y define `API_KEY`.
- Falta `PEY_WEBHOOK_SECRET`.
- La API key y el secreto solo se usan en el backend.
