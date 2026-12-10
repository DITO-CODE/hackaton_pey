# Plan de ejecución: backend de Chambitas

## Contexto

El proyecto solo tiene `CLAUDE.md` y `.harness/docs/`. Este plan cubre todo el backend (11 endpoints, Pey y webhook) con pruebas unitarias y solo las librerías necesarias. Incorpora las 6 observaciones del `/code-review` sobre `CLAUDE.md`. El frontend queda fuera.

**Estado: pendiente de ejecución. Todavía no hay código ni se ha instalado nada.**

## Requisitos previos

Hay Homebrew y Python 3.15.2. Faltan `uv` y PostgreSQL. La instalación fue bloqueada por los permisos de Claude Code, así que la ejecutas tú:

```
brew install uv postgresql@17
brew services start postgresql@17
$(brew --prefix postgresql@17)/bin/createdb chambitas
$(brew --prefix postgresql@17)/bin/createdb chambitas_test
```

`uv` usará Python 3.12 para el proyecto, porque algunas librerías pueden no soportar aún 3.15.

## Librerías

| Librería | Para qué |
|---|---|
| `fastapi` | API y validación (incluye Pydantic) |
| `uvicorn` | Servidor |
| `sqlalchemy` | ORM, transacciones y bloqueo de filas |
| `psycopg[binary]` | Conexión a PostgreSQL |
| `httpx` | Llamadas a Pey y cliente de pruebas |
| `standardwebhooks` | Firma del webhook |
| `pytest` (desarrollo) | Pruebas |

Descartadas: `alembic` (basta `create_all`), `pydantic-settings` (`uv run --env-file`), `respx` (basta `httpx.MockTransport`), `ruff`.

## Estructura

```
backend/
  pyproject.toml  .python-version  .env.example
  app/
    main.py  config.py  db.py  models.py  schemas.py
    money.py      # comisión, neto, concept, numRef
    pey.py        # cliente de Pey
    payments.py   # apply_payment(): única lógica que cierra una orden
    routers/      technicians.py  orders.py  webhooks.py
  scripts/        seed.py  simulate_webhook.py  fake_pey.py
  tests/
```

Código síncrono. Variables: `DATABASE_URL`, `PEY_BASE_URL`, `PEY_API_KEY`, `PEY_WEBHOOK_SECRET`, `PLATFORM_FEE_RATE` (0.10), `PEY_TEST_AMOUNT` (opcional).

## Fases

Cada fase termina con sus pruebas en verde.

### 1. Base
- Proyecto `uv`, configuración, conexión y modelos.
- Tablas: `technicians`, `service_orders`, `quotes`, `payment_events`, `reviews` y una nueva, `codi_qrs` (cada QR emitido: orden, id, `qrString`, monto cobrado, expiración).
- `codi_qrs` sustituye las columnas `codi_qr_id`, `codi_qr_expires_at`, `charged_amount` y `codi_qr_data` en la orden. Así no se pierde un QR anterior.
- `payment_events` suma `codi_qr_id`, `amount` y `outcome` (`APPLIED`, `SURPLUS`, `AMOUNT_MISMATCH`, `UNMATCHED`).
- Restricciones: `transaction_id` único, una reseña por orden, una cotización por técnico y orden, `rating` de 1 a 5, montos mayores a 0.
- `money.py`: comisión half-up a centavos, `neto = total - comisión`, `concept` de 40 caracteres, `numRef` = id de la orden (máx. 7 dígitos).

### 2. Técnicos (3 endpoints)
- Crear, listar con paginación y filtros (contrato en `CLAUDE.md`) y perfil con las 20 reseñas más recientes.

### 3. Órdenes y cotizaciones (5 endpoints)
- Crear, listar, detalle, cotizar y aceptar.
- Listado paginado, con filtro `status`; por defecto omite `COMPLETED_RATED`.
- Detalle con cotizaciones, reputación y 3 reseñas recientes.
- Transiciones con la fila bloqueada; estado incorrecto responde `409`.
- Aceptar rechaza las demás cotizaciones en la misma transacción.

### 4. Cobro con Pey (1 endpoint: `request-payment`)
- `pey.py`: `create_qr()` y `get_qr_transactions()`, con timeout de 10 s.
- Bloquear la orden antes de llamar a Pey, para que un doble clic no cree dos QR.
- Si hay un QR vigente, devolver ese mismo.
- Si expiró, consultar primero si fue pagado; solo entonces crear otro.
- Ante `400`, `429`, `500`, `503` o timeout, la orden conserva su estado y su QR.
- Respuesta: `qrString` y desglose estimado (`confirmed: false`).
- `POST /codi/pn` queda fuera del MVP: su webhook no trae `codiQrId`.

### 5. Webhook y pago (1 endpoint)
- Verificar la firma sobre el cuerpo crudo; inválida responde `401`.
- Leer el monto con `parse_float=Decimal`.
- `apply_payment()` en una transacción: registrar `transactionId`, hallar el QR en `codi_qrs`, bloquear la orden, validar estado y monto de ese QR, calcular comisión y neto, sumar el trabajo y pasar a `PAID_DELIVERED`.
- Duplicados, excedentes, montos distintos, QR desconocidos y otros eventos responden `200` sin alterar la orden.
- Respaldo: el detalle de una orden en `PENDING_PAYMENT` consulta a Pey como máximo cada 15 s.
  - Procesa **solo** transacciones `PAID` y sigue `nextToken`.
  - Usa el `id` de la transacción como `transaction_id` y el QR consultado como `codiQrId`.
  - Si Pey falla, el detalle responde igual.

### 6. Reseña (1 endpoint)
- Solo en `PAID_DELIVERED`; recalcula `average_rating` y pasa a `COMPLETED_RATED`.

### 7. Utilidades y documentación
- `seed.py` (datos de ejemplo), `fake_pey.py` (ensayar sin llamar a producción) y `simulate_webhook.py` (webhook firmado).
- Actualizar `CLAUDE.md`: comandos, librerías, tabla `codi_qrs`, paginación de órdenes y las reglas de las fases 4 y 5.

## Pruebas

Las funciones puras se prueban sin base de datos. El resto usa `chambitas_test` (PostgreSQL real, porque SQLite no reproduce los bloqueos). Pey siempre se simula.

| Archivo | Cubre |
|---|---|
| `test_money.py` | Redondeo, suma exacta, `concept`, `numRef` |
| `test_pey.py` | Payload, header, errores, timeout, paginación |
| `test_technicians.py` | Alta, filtros, combinados, páginas sin duplicados, `422`, `404` |
| `test_orders.py` | Estados, cotización duplicada, rechazo automático, paginación |
| `test_payment.py` | Doble clic, QR vigente y expirado, monto de prueba, fallo de Pey, respaldo ignora `PENDING` |
| `test_webhook.py` | Firma, reintento, doble pago, monto distinto, $0.01, QR anterior, entregas simultáneas |
| `test_review.py` | Solo tras el pago, una vez, promedio correcto |

## Verificación

1. `uv run pytest` en verde.
2. Flujo completo en local con `fake_pey.py`: crear, cotizar, aceptar, cobrar, simular webhook y calificar.
3. Prueba real, **solo con tu autorización** (producción): QR de $0.01, URL pública, webhook registrado en `portal.pey.mx` y pago desde tu banco. Confirmar que el `id` de la transacción coincide con el `transactionId` del webhook.

## Lo que necesito de ti

- Instalar los requisitos previos.
- Crear `.env` en la raíz con `PEY_API_KEY`, `DATABASE_URL` y `PEY_WEBHOOK_SECRET`.
- Los commits solo se harán si los pides.
