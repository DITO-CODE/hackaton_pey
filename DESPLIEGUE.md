# Desplegar Chambitas en Railway

Un solo servicio (API + frontend) más PostgreSQL.

1. Sube el repositorio a GitHub y comprueba que ningún `.env` va incluido.
2. En Railway: **New Project → Deploy from GitHub repo**. Deja el **Root Directory** en la raíz; Railway usa el `Dockerfile`.
3. Agrega **PostgreSQL** (New → Database).
4. En el servicio, pestaña **Variables**:

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `PEY_BASE_URL` | `https://api.pey.mx` |
   | `PEY_API_KEY` | Tu llave (márcala como secreta) |
   | `PEY_WEBHOOK_SECRET` | Se obtiene en el paso 7 |
   | `ADMIN_KEY` | Una clave larga que tú inventes (márcala como secreta) |
   | `PEY_TEST_AMOUNT` | `0.01` durante la demo |

   `PORT` lo asigna Railway. El frontend no necesita variables.
5. **Settings → Networking → Generate Domain**.
6. Comprueba `https://<dominio>/health` y abre `https://<dominio>/`.
7. En https://portal.pey.mx/developers, engrane de tu API key, registra
   `https://<dominio>/api/webhooks/pey` (sin barra al final). Copia el secreto (se muestra una sola vez)
   en `PEY_WEBHOOK_SECRET` y vuelve a desplegar.
8. Los datos de ejemplo se cargan solos al arrancar, una sola vez. Son ficticios.
   Para desactivarlo en una base nueva: variable `SEED_DEMO_DATA=false`.
9. Prueba un pago real de $0.01 y revisa **Webhook Logs** en el portal de Pey.

## Cuentas de cobro de los técnicos

El cliente paga directo al técnico. Un técnico sin cuenta vinculada no puede generar QR.

En `https://<dominio>/docs`, `PUT /api/technicians/{id}/payout-account` con el encabezado
`x-admin-key` igual a `ADMIN_KEY`:

- **Tú como técnico de la demo** (la cuenta ligada a tu API key): `{"own_account": true}`.
  Solo para un técnico, y solo si esa persona es dueña de la cuenta.
- **Otro técnico:** `{"bank_account_id": "<id de Pey>"}`. Antes hay que dar de alta su cuenta
  en Pey (`POST /bank-account`, hasta 5 días hábiles) y tener **autorización escrita de Pey**
  para cobrar a favor de terceros, además de la del técnico.

Para quitarla: `DELETE` en la misma ruta.

## Modo demostración para los jueces

Agrega la variable `DEMO_PAYOUTS` = `true`. Recorrido:

1. Como cliente, publica un trabajo; como un técnico sin cuenta, cotízalo.
2. Como cliente, acepta la cotización.
3. Como técnico, pulsa **Registrar mi cuenta** y completa el asistente (hay datos de ejemplo).
4. Pulsa **Entregar y cobrar**: aparece un QR real de $0.01.
5. Págalo con una app bancaria con CoDi: la orden se marca pagada sola.

El centavo llega a la cuenta ligada a tu API key. Al quitar la variable, el asistente
desaparece y las cuentas de demostración se borran.

## Advertencias

- Con `PEY_BASE_URL` de producción, cada pago mueve dinero real.
- No hay inicio de sesión: cualquiera con la URL puede publicar, aceptar y generar QR.
  Mantén `PEY_TEST_AMOUNT=0.01` y apaga el servicio después del hackatón.
- Usa una sola réplica.
