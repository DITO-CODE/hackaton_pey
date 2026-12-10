# Plan: frontend de Chambitas (estilo red profesional) y despliegue en Railway

## Contexto

El backend (11 endpoints) funciona en local con 113 pruebas en verde. Falta la interfaz: un feed de trabajos tipo LinkedIn donde los técnicos ven solicitudes y cotizan, y el cliente compara, paga con CoDi y califica. Debe quedar listo para Railway.

**Estado: pendiente de ejecución. Todavía no hay código del frontend ni se ha instalado nada para él.**

## Requisito previo

Tienes Node 18.20.8, que ya no recibe soporte y no sirve para las versiones actuales de Vite y Tailwind. Instala **Node 22 LTS** antes de empezar.

## Librerías (solo las necesarias)

| Librería | Para qué |
|---|---|
| `react`, `react-dom` | Interfaz |
| `react-router-dom` | Navegación |
| `qrcode.react` | Dibujar el QR CoDi desde `qr_string` |

Desarrollo: `vite`, `@vitejs/plugin-react`, `typescript`, tipos de React, `tailwindcss`, `@tailwindcss/vite`. Pruebas: `vitest`, `@testing-library/react`, `jsdom`.

Sin librería de componentes, de estado ni de datos: `fetch` y un hook propio bastan.

## Diseño

Distribución de tres columnas inspirada en LinkedIn, con identidad propia (no copiar marca ni colores). En móvil, una sola columna.

```
┌──────────────────────────────────────────────────────────────┐
│ Chambitas  [Buscar]   Trabajos · Técnicos · Mis trabajos  [Yo]│
├───────────┬────────────────────────────────┬─────────────────┤
│ Perfil    │ [¿Qué necesitas reparar?]      │ Técnicos        │
│ ★ 4.8     │ ┌────────────────────────────┐ │ destacados      │
│ 12 trabajos│ │ Ana · hace 5 min          │ │ María ★5.0      │
│           │ │ Fuga en tarja   [Plomería] │ │ Carlos ★4.5     │
│ Filtros   │ │ 2 cotizaciones  [Cotizar]  │ │                 │
└───────────┴────────────────────────────────┴─────────────────┘
```

| Pantalla | Contenido |
|---|---|
| `/` | Feed de trabajos paginado, filtros y publicación (cliente) |
| `/trabajos/:id` | Detalle según rol y estado |
| `/mis-trabajos` | Cliente: sus solicitudes. Técnico: donde cotizó |
| `/tecnicos`, `/tecnicos/:id` | Directorio con filtros y perfil con reseñas |
| `/demo` | Cliente y técnico lado a lado |

**Identidad sin inicio de sesión:** un selector arriba. El cliente escribe su nombre; el técnico se elige de la lista o crea su perfil. Se guarda en el navegador.

**Detalle del trabajo** (con barra de progreso de los 6 estados):

| Estado | Cliente | Técnico |
|---|---|---|
| Abierto / con cotizaciones | Comparador: precio, tiempo, ★, trabajos, comentarios. Aceptar | Formulario de cotización |
| En curso | Esperando | "Entregar y cobrar" |
| Por cobrar | QR, cuenta regresiva, desglose total / comisión / neto | Mismo QR; "Nuevo QR" al expirar |
| Pagado | Se abre sola la calificación | Pago confirmado y neto |

- La pantalla de cobro consulta la orden cada 3 s mientras está por cobrar.
- En modo prueba se avisa que el QR cobra $0.01 y no el total.
- Los errores `409`, `422` y `502` se muestran en español junto a la acción.
- Los botones se bloquean mientras se envía, para evitar dobles clics.

## Efectos y sonidos

Cada momento importante se celebra con animación y sonido:

| Momento | Animación | Sonido |
|---|---|---|
| Publicar un trabajo | La tarjeta entra al feed con un destello | "Pop" corto |
| Enviar cotización | Avión de papel y check | Soplido ascendente |
| **Aceptar cotización** | Check grande que se dibuja, anillo expansivo; las demás se atenúan | Campanilla de dos notas |
| QR generado | El QR aparece con zoom y borde pulsante | Aviso suave |
| **Pago confirmado** | Pantalla completa: check, confeti y el monto contando hasta el total | "Cobro" de tres notas |
| Calificar | Las estrellas se llenan una a una | Nota por cada estrella |
| Error | La tarjeta se sacude | Tono grave corto |

- **Sin librerías ni archivos de audio:** animaciones con CSS y SVG, y sonidos generados con la Web Audio API del navegador. Además vibración en los celulares que lo permitan.
- El efecto de éxito se muestra **solo cuando el servidor confirma** la acción, nunca antes.
- Los navegadores solo dejan sonar tras un clic: el audio se activa con la primera interacción, para que el pago detectado después también suene. En iPhone el modo silencio puede callarlo.
- Cada evento suena una sola vez, aunque la consulta periódica se repita o la vista `/demo` lo muestre en ambos lados.
- Botón para silenciar, y animaciones reducidas si el sistema así lo pide (`prefers-reduced-motion`).
- Las animaciones duran menos de 2 s y se cierran con un clic, para no frenar la demo.

Archivos: `src/effects/sounds.ts`, `SuccessCheck.tsx`, `Confetti.tsx`, `useCelebrate.ts`.

## Cambios necesarios en el backend

El feed no se puede construir bien con la API actual:

| Cambio | Motivo |
|---|---|
| Columna `category` en las órdenes y filtro | Que el técnico filtre por oficio |
| `description` y `quotes_count` en el listado | Mostrar la tarjeta sin consultar cada orden |
| Filtros `q`, `client_name`, `technician_id` en `GET /api/orders` | Búsqueda y "Mis trabajos" |
| Servir el frontend compilado | Un solo servicio en Railway |

`create_all` no altera tablas, así que se recrean las bases locales (solo hay datos de ejemplo). Se actualizan pruebas, `seed.py` y `CLAUDE.md`.

## Estructura

```
frontend/
  package.json  vite.config.ts  index.html
  src/
    main.tsx  App.tsx
    api/         client.ts  types.ts
    identity/    IdentityContext.tsx
    components/  Layout  JobCard  QuoteForm  QuoteComparator  PaymentPanel  ReviewModal  Stars  Pagination
    pages/       Feed  JobDetail  MyJobs  Technicians  TechnicianProfile  Demo
Dockerfile       (raíz: sustituye a backend/Dockerfile)
.dockerignore    (excluye .env, .harness, node_modules, .venv)
```

## Railway

**Un solo servicio** más PostgreSQL. El `Dockerfile` compila el frontend con Node 22 y FastAPI lo entrega junto a la API: una URL, sin CORS, y el webhook en el mismo dominio. El **Root Directory es la raíz del repositorio** (antes te indiqué `backend`).

### Variables de entorno

| Variable | Valor en Railway |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `PEY_BASE_URL` | `https://api.pey.mx` |
| `PEY_API_KEY` | Tu llave (marcarla como secreta) |
| `PEY_WEBHOOK_SECRET` | El que muestra Pey al registrar el webhook |
| `PLATFORM_FEE_RATE` | `0.10` |
| `PEY_TEST_AMOUNT` | `0.01` durante la demo |

`PORT` lo asigna Railway. **El frontend no necesita variables:** llama a `/api` en su mismo dominio; en local, Vite redirige `/api` a `127.0.0.1:8000`. Nada secreto llega al navegador.

**Riesgo del sitio público:** sin inicio de sesión, cualquiera con la URL puede publicar, aceptar y generar QR con tu llave. Mantén `PEY_TEST_AMOUNT=0.01` y apaga el servicio después del hackatón.

## Fases

Al terminar cada fase ejecuto `code-review` sobre lo generado y corrijo antes de seguir.

1. Cambios del backend con sus pruebas.
2. Base del frontend: Vite, Tailwind, cliente de API, identidad, diseño general y el módulo de efectos y sonidos (cada pantalla lo usa al construirse).
3. Feed, publicación y filtros.
4. Detalle: cotizar, comparar y aceptar.
5. Cobro con QR y calificación.
6. Directorio, perfiles, "Mis trabajos" y vista de demo.
7. `Dockerfile`, archivos estáticos y guía de despliegue.

## Pruebas y verificación

- `pytest` para los cambios del backend.
- `vitest`: cliente de API y errores, formulario de cotización, panel de cobro (desglose, expiración, consulta periódica), calificación y efectos (suenan una vez, respetan el silencio y no aparecen si la acción falla).
- Escuchar y ver cada efecto en el navegador y en un celular.
- `npm run build` sin errores de tipos.
- Recorrido en el navegador con el Pey simulado y `simulate_webhook.py`, en escritorio y móvil, en menos de 3 minutos.
- En Railway: `/health`, webhook registrado y un pago real de $0.01, **solo con tu autorización**.
