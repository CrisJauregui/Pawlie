# Pawlie

Plataforma web que conecta a **dueños de mascotas** con **cuidadores** de confianza en Colombia: búsqueda de cuidadores, reservas, seguimiento del servicio en tiempo real y reseñas.

Proyecto del curso · Equipo: **Cristina Jauregui, Felipe y Ospina**.

## Funcionalidades principales

| # | Funcionalidad | Rol |
|---|---|---|
| F1 | Buscar cuidadores y reservar un servicio (mascota → servicio → fecha → confirmación) | Dueño |
| F2 | Gestionar mascotas, disponibilidad y solicitudes (aceptar, rechazar, cancelar) | Dueño y cuidador |
| F3 | Seguimiento del servicio en tiempo real y reseña al finalizar | Dueño y cuidador |

**Roles:** `OWNER` (dueño de mascota) y `CAREGIVER` (cuidador).

**Estados de una solicitud:** `PENDIENTE → ACEPTADA → EN_CURSO → FINALIZADA`. Desde `PENDIENTE` o `ACEPTADA` también puede pasar a `RECHAZADA` o `CANCELADA`.

## Arquitectura

```mermaid
flowchart LR
  U[Navegador] --> F[Frontend<br/>Next.js + Zustand]
  F -- "HTTP + JWT (Authorization: Bearer)" --> B[Backend<br/>NestJS]
  B --> G[JwtAuthGuard + RolesGuard]
  B -- TypeORM --> D[(PostgreSQL)]
```

| Capa | Tecnología |
|---|---|
| Frontend | Next.js 16, React 19, Tailwind CSS, Zustand, lucide-react |
| Backend | NestJS 11, TypeORM, Passport + JWT, bcrypt, class-validator |
| Base de datos | PostgreSQL 16 (Docker) |
| Pruebas | Jest y Supertest (backend), Playwright (E2E del frontend) |
| CI | GitHub Actions: lint, pruebas unitarias, de integración, E2E y build |
| Despliegue | Vercel (frontend), Render (backend), PostgreSQL administrado |

**Modelo de datos:** `users`, `caregiver_profiles`, `pets`, `services`, `availability`, `requests`, `service_updates`, `reviews`. Diagrama y diccionario en [docs/modelo-de-datos.md](docs/modelo-de-datos.md).

## Cómo correr el proyecto

Requisitos: **Node 24** (`nvm use` toma la versión de `.nvmrc`) y **Docker Desktop**.

```bash
# 1. Variables de entorno (llenar los valores; nunca subir el .env)
cp .env.example .env

# 2. Base de datos
docker compose up -d db

# 3. Backend → http://localhost:3000
cd backend
npm install
npm run migration:run
npm run seed          # datos demo (opcional)
npm run start:dev

# 4. Frontend → http://localhost:3001 (en otra terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

### Con Docker (todo el proyecto)

Solo se necesita **Docker Desktop**; no hace falta instalar Node ni Postgres.

```bash
cp .env.example .env              # llenar POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB y JWT_SECRET
docker compose up -d --build      # la primera vez tarda unos minutos
```

| Servicio | Qué es | URL |
|---|---|---|
| `db` | PostgreSQL 16, datos en el volumen `pgdata` | `localhost:5432` |
| `api` | Backend NestJS | http://localhost:3000 |
| `web` | Frontend Next.js | http://localhost:3001 |

Qué pasa al hacer `docker compose up`:

1. `db` arranca y su *healthcheck* (`pg_isready`) espera a que Postgres acepte conexiones.
2. Cuando la base está lista, `api` aplica las migraciones (`migration:run:prod`), carga los datos demo (`seed:prod`, que no hace nada si ya existen) y arranca la API.
3. Cuando la API responde, arranca `web`. Entra a http://localhost:3001 con un usuario demo.

Comandos útiles:

```bash
docker compose ps                 # estado de los tres servicios
docker compose logs -f api        # ver los logs de la API
docker compose down               # apagar (los datos se conservan)
docker compose down -v            # apagar y borrar la base para empezar de cero
```

Detalles:

- Las dos imágenes son multi-etapa: compilan con todas las dependencias y la imagen final solo lleva lo compilado y las dependencias de producción.
- Ningún secreto entra a las imágenes: `.env` está en `.dockerignore` y las variables se pasan con `env_file`.
- Dentro de la red de Docker la API se conecta a la base con `DB_HOST=db`. El frontend, en cambio, usa `http://localhost:3000`, porque las peticiones las hace el navegador desde tu computador, no el contenedor.
- `NEXT_PUBLIC_API_URL` se fija al construir la imagen del frontend (argumento de build): si se cambia, hay que reconstruir con `docker compose up -d --build web`.
- El CI tiene un job que hace exactamente esto desde cero y prueba el login y el frontend en cada pull request.

## Usuarios demo

Se crean con `npm run seed`. Contraseña de todas las cuentas: **`Pawlie123`**.

| Correo | Rol |
|---|---|
| maria@pawlie.com | Dueña (mascotas Max, Luna y Nube) |
| camila@pawlie.com | Cuidadora (San Fernando, Cali) |
| andres@pawlie.com | Cuidador (Ciudad Jardín, Cali) |

## Pruebas

```bash
cd backend
npm test              # pruebas unitarias
npm run test:e2e      # pruebas de integración (usan la base <POSTGRES_DB>_test)
```

La primera vez hay que crear la base de pruebas:

```bash
docker compose exec db createdb -U <POSTGRES_USER> <POSTGRES_DB>_test
```

### Pruebas E2E del frontend (Playwright)

Recorren la app en un navegador real contra el backend y la base de datos. Necesitan el backend corriendo con los datos demo (`npm run seed`).

```bash
cd frontend
npx playwright install chromium   # solo la primera vez
npm run test:e2e                  # levanta el frontend si no está corriendo
```

| Archivo | Qué comprueba |
|---|---|
| `e2e/autenticacion.spec.ts` | Login, credenciales inválidas, cierre de sesión, rutas privadas y que cada rol no pueda abrir pantallas del otro |
| `e2e/mascotas.spec.ts` | La dueña registra, edita y elimina una mascota, y los datos persisten al recargar |
| `e2e/disponibilidad.spec.ts` | La cuidadora agrega y elimina horarios, y el backend rechaza horarios que se cruzan |
| `e2e/reservar.spec.ts` | La dueña busca un cuidador, recorre los 5 pasos y reserva (la reserva queda guardada); si el horario se ocupa antes de enviar ve el aviso y elige otra hora; un filtro sin resultados lo dice |
| `e2e/seguimiento.spec.ts` | La dueña ve llegar solos los avances del cuidador (sin recargar), califica el servicio finalizado una sola vez y no puede abrir un servicio ajeno |

### Integración continua

`.github/workflows/ci.yml` corre en cada pull request y push a `master`:

| Job | Qué hace |
|---|---|
| Backend · lint, unitarias y build | ESLint, Jest y `nest build` |
| Backend · pruebas de integración | `npm run test:e2e` contra un PostgreSQL temporal |
| Frontend · lint y build | ESLint, TypeScript y `next build` |
| E2E · Playwright | Levanta backend (con migraciones y datos demo) y frontend en modo producción, y corre Playwright |

## Colección de Postman

| Colección | Qué cubre |
|---|---|
| `postman/Pawlie.postman_collection.json` | Autenticación y reservas. Ejecutar primero **Auth → Iniciar sesión**: el token se guarda solo en `{{token}}` |
| `docs/postman/pawlie-mascotas-disponibilidad-seguimiento.postman_collection.json` | Mascotas, disponibilidad y seguimiento: 40 pruebas de códigos de respuesta (201, 400, 401, 403, 404, 409) |

La segunda colección se corre completa con **Run collection** y no hay que llenar variables a mano: la carpeta 0 crea los usuarios y los tokens, y la carpeta 3 crea una reserva y la deja ACEPTADA para probar el seguimiento. Para el backend desplegado, cambiar la variable `base_url` a la URL de Render.

Desde la terminal, con el backend corriendo:

```bash
npx newman run docs/postman/pawlie-mascotas-disponibilidad-seguimiento.postman_collection.json
```

El job **Docker Compose desde cero** del CI la corre en cada pull request.

## Documentación

| Documento | Contenido |
|---|---|
| [docs/modelo-de-datos.md](docs/modelo-de-datos.md) | Diagrama entidad-relación de las 8 tablas, relaciones, diccionario de datos y ciclo de vida de una solicitud |
| [docs/autenticacion.md](docs/autenticacion.md) | Registro, login, JWT, roles y cómo proteger endpoints |
| [docs/seguimiento.md](docs/seguimiento.md) | Seguimiento del servicio, reseñas y datos demo |
| [docs/casos-de-prueba-reservas.md](docs/casos-de-prueba-reservas.md) | Casos de prueba manuales de búsqueda y reservas |
| [docs/casos-de-prueba-mascotas.md](docs/casos-de-prueba-mascotas.md) | Casos de prueba manuales de mascotas, calendario y servicio del cuidador |
| [docs/casos-de-prueba-seguimiento.md](docs/casos-de-prueba-seguimiento.md) | Casos de prueba manuales de autenticación, seguimiento y reseñas |
| [docs/registro-de-decisiones.md](docs/registro-de-decisiones.md) | Problemas encontrados y decisiones tomadas |
| [frontend/README.md](frontend/README.md) | Estructura del frontend, rutas y cómo crear pantallas |

## Despliegue

- Backend: https://pawlie.onrender.com
- Frontend: https://pawlie-rose.vercel.app (Vercel, carpeta `frontend`, configurado con `frontend/vercel.json`)

Variables en Vercel: `NEXT_PUBLIC_API_URL=https://pawlie.onrender.com`. En Render, `FRONTEND_URL` debe incluir la URL de Vercel para que CORS permita las peticiones.

## Responsables

| Integrante | Funcionalidad | Partes técnicas |
|---|---|---|
| Cristina Jauregui | Autenticación, dashboard del dueño, seguimiento y servicio finalizado | Login con JWT y roles, reseñas, datos demo, base del frontend |
| Felipe | F1: búsqueda de cuidadores, reservas y solicitudes | Entidades y migración inicial |
| Ospina | F2: mascotas, disponibilidad, dashboard del cuidador y actualizaciones del servicio | Docker, CI, interceptor de logging y filtro global de errores |

## Limitaciones conocidas y trabajo futuro

- Ubicación del cuidador en un mapa en tiempo real (hoy se muestra la línea de tiempo de actualizaciones).
- Inicio de sesión con Google o Facebook y recuperación de contraseña.
- Mensajes entre dueño y cuidador, y sección de consejos.
- Subir fotos de mascotas y cartilla de vacunación (hoy se usa una foto según la especie).
- Pagos en línea.

## Declaración de uso de IA

El registro detallado con el formato del curso está en [AI_USAGE.md](AI_USAGE.md).

### Cristina Jauregui

En mi parte del proyecto (autenticación, seguimiento del servicio, reseñas y frontend base) trabajé paso a paso con Claude (Anthropic) como asistente de programación.

Fui construyendo cada parte por etapas: le pedía una funcionalidad, el asistente generaba el código y me explicaba cómo funcionaba, y yo lo probaba, pedía ajustes y lo integraba al proyecto. También me guió paso a paso para configurar el entorno, probar la API en Postman y subir los cambios con ramas y pull requests.

**Lo que hice yo:**

- Definí qué hacer y tomé las decisiones de diseño: el rol en una pantalla aparte, las reseñas guardadas en el backend, la línea de tiempo en lugar del mapa y los datos de Colombia en pesos colombianos.
- Revisé cada resultado y pedí correcciones (íconos en lugar de emojis, colores, tipografía y fotos del Figma).
- Probé los endpoints en Postman y armé la colección de la carpeta Auth.
- Integré mi trabajo con el de mis compañeros.
- Estudié el código para poder explicarlo y modificarlo en la sustentación.

### Felipe

Usé Claude (Anthropic) como asistente para crear las entidades `CaregiverProfile`, `Service` y `Request` con la migración inicial de la base de datos, y para documentar el modelo de datos (diagrama entidad-relación y diccionario de datos en [docs/modelo-de-datos.md](docs/modelo-de-datos.md)). Cada uso está registrado en [AI_USAGE.md](AI_USAGE.md), con la tarea, el resultado utilizado y cómo se verificó.

### Ospina

Usé Claude Code (Anthropic) como asistente para terminar la entrega final: las pantallas Mis mascotas y Mi disponibilidad, las pruebas E2E con Playwright, el CI del frontend y la documentación. Cada uso está registrado en [AI_USAGE.md](AI_USAGE.md), con lo que se conservó, lo que se cambió y cómo se verificó.
