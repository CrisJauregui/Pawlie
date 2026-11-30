# Modelo de datos

Responsable: Felipe. Refleja las entidades del backend (`backend/src/**/*.entity.ts`) y las migraciones de `backend/src/database/migrations/`.

## Diagrama entidad-relación

```mermaid
erDiagram
  USERS ||--o| CAREGIVER_PROFILES : "tiene perfil (CAREGIVER)"
  USERS ||--o{ PETS : "posee (OWNER)"
  USERS ||--o{ REQUESTS : "reserva (OWNER)"
  CAREGIVER_PROFILES ||--o{ SERVICES : ofrece
  CAREGIVER_PROFILES ||--o{ AVAILABILITY : "atiende en"
  CAREGIVER_PROFILES ||--o{ REQUESTS : recibe
  PETS ||--o{ REQUESTS : "recibe el servicio"
  SERVICES ||--o{ REQUESTS : "se reserva en"
  REQUESTS ||--o{ SERVICE_UPDATES : "tiene actualizaciones"
  REQUESTS ||--o| REVIEWS : "tiene reseña"

  USERS {
    uuid id PK
    varchar name
    varchar email UK
    varchar password_hash
    user_role role
    varchar phone
  }
  CAREGIVER_PROFILES {
    uuid id PK
    uuid user_id FK
    varchar city
    text bio
    int years_experience
    varchar photo_url
  }
  PETS {
    uuid id PK
    uuid owner_id FK
    varchar name
    varchar species
    varchar breed
    int age
    text notes
  }
  SERVICES {
    uuid id PK
    uuid caregiver_id FK
    varchar name
    service_type type
    numeric price
    int duration_minutes
    boolean is_active
  }
  AVAILABILITY {
    uuid id PK
    uuid caregiver_id FK
    int day_of_week
    time start_time
    time end_time
  }
  REQUESTS {
    uuid id PK
    uuid owner_id FK
    uuid caregiver_id FK
    uuid pet_id FK
    uuid service_id FK
    timestamptz start_at
    timestamptz end_at
    request_status status
    numeric total_price
    text notes
  }
  SERVICE_UPDATES {
    uuid id PK
    uuid request_id FK
    text message
    varchar photo_url
  }
  REVIEWS {
    uuid id PK
    uuid request_id FK
    smallint rating
    text comment
    text_array tags
  }
```

Los `created_at` y `updated_at` se omiten en el diagrama para que sea legible; están en el diccionario.

## Relaciones

| Relación | Tipo | Detalle |
|---|---|---|
| `users` → `caregiver_profiles` | 1 a 0..1 | Solo los usuarios `CAREGIVER` tienen perfil (`user_id` es único). |
| `users` → `pets` | 1 a N | El dueño solo ve y edita sus mascotas. |
| `caregiver_profiles` → `services` | 1 a N | Cada cuidador define sus servicios y precios. |
| `caregiver_profiles` → `availability` | 1 a N | Franjas semanales; no pueden cruzarse en el mismo día. |
| `requests` | N a 1 con `users` (dueño), `caregiver_profiles`, `pets` y `services` | Una solicitud une al dueño, al cuidador, a la mascota y al servicio elegido. |
| `requests` → `service_updates` | 1 a N | Actualizaciones que publica el cuidador mientras el servicio está `EN_CURSO`. |
| `requests` → `reviews` | 1 a 0..1 | Una sola reseña por solicitud (`request_id` único). |

## Diccionario de datos

Todos los `id` son `uuid` generados con `gen_random_uuid()`. Las fechas con hora son `timestamptz`.

### `users`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| name | varchar(100) | No | Nombre completo. |
| email | varchar(150) | No | Correo, único; se guarda en minúsculas. |
| password_hash | varchar | No | Hash bcrypt de la contraseña (nunca se guarda en texto plano). |
| role | user_role | No | `OWNER` (dueño) o `CAREGIVER` (cuidador). |
| phone | varchar(20) | Sí | Teléfono de contacto. |
| created_at | timestamptz | No | Fecha de creación. |
| updated_at | timestamptz | No | Última modificación. |

### `caregiver_profiles`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| user_id | uuid | No | FK a `users`, único. Se borra en cascada con el usuario. |
| city | varchar(100) | No | Ciudad o barrio donde atiende. |
| bio | text | Sí | Presentación del cuidador. |
| years_experience | int | No | Años de experiencia (por defecto 0). |
| photo_url | varchar(300) | Sí | Foto del cuidador. |
| created_at | timestamptz | No | Fecha de creación. |
| updated_at | timestamptz | No | Última modificación. |

### `pets`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| owner_id | uuid | No | FK a `users` (el dueño). Se borra en cascada. |
| name | varchar(100) | No | Nombre de la mascota. |
| species | varchar(50) | No | Especie (Perro, Gato, Conejo...). |
| breed | varchar(100) | Sí | Raza. |
| age | int | Sí | Edad en años (0 a 40). |
| notes | text | Sí | Notas para el cuidador (alergias, carácter...). |
| created_at | timestamptz | No | Fecha de creación. |

### `services`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| caregiver_id | uuid | No | FK a `caregiver_profiles`. Se borra en cascada. |
| name | varchar(100) | No | Nombre del servicio (ej. "Paseo de 1 hora"). |
| type | service_type | No | `PASEO`, `CUIDADO_EN_CASA` o `BANO`. |
| price | numeric(10,2) | No | Precio en pesos colombianos. |
| duration_minutes | int | No | Duración (15 a 1440 minutos). |
| is_active | boolean | No | Si se puede reservar (por defecto `true`). |
| created_at | timestamptz | No | Fecha de creación. |
| updated_at | timestamptz | No | Última modificación. |

### `availability`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| caregiver_id | uuid | No | FK a `caregiver_profiles`. Se borra en cascada. |
| day_of_week | int | No | 0 = domingo ... 6 = sábado. |
| start_time | time | No | Hora de inicio (hora de Colombia). |
| end_time | time | No | Hora de fin (hora de Colombia). |

### `requests`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| owner_id | uuid | No | FK a `users` (quien reserva). |
| caregiver_id | uuid | No | FK a `caregiver_profiles`. |
| pet_id | uuid | No | FK a `pets`. |
| service_id | uuid | No | FK a `services`. |
| start_at | timestamptz | No | Inicio del servicio. |
| end_at | timestamptz | No | Fin; se calcula con la duración del servicio. |
| status | request_status | No | Estado (ver abajo). Por defecto `PENDIENTE`. |
| notes | text | Sí | Notas del dueño para el cuidador. |
| total_price | numeric(10,2) | No | Precio congelado al reservar. |
| created_at | timestamptz | No | Fecha de creación. |
| updated_at | timestamptz | No | Última modificación. |

### `service_updates`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| request_id | uuid | No | FK a `requests`. Se borra en cascada. |
| message | text | No | Mensaje del cuidador. |
| photo_url | varchar(500) | Sí | Foto opcional. |
| created_at | timestamptz | No | Momento de la actualización. |

### `reviews`

| Columna | Tipo | Nulo | Descripción |
|---|---|---|---|
| id | uuid | No | Llave primaria. |
| request_id | uuid | No | FK a `requests`, único (una reseña por solicitud). Se borra en cascada. |
| rating | smallint | No | De 1 a 5 (`CHECK` en la base de datos). |
| comment | text | Sí | Comentario (máximo 500 caracteres). |
| tags | text[] | No | Etiquetas rápidas (por defecto vacío). |
| created_at | timestamptz | No | Fecha de creación. |

## Tipos enumerados

| Tipo | Valores |
|---|---|
| `user_role` | `OWNER`, `CAREGIVER` |
| `service_type` | `PASEO`, `CUIDADO_EN_CASA`, `BANO` |
| `request_status` | `PENDIENTE`, `ACEPTADA`, `EN_CURSO`, `FINALIZADA`, `RECHAZADA`, `CANCELADA` |

### Ciclo de vida de una solicitud

```mermaid
stateDiagram-v2
  [*] --> PENDIENTE
  PENDIENTE --> ACEPTADA: cuidador acepta
  PENDIENTE --> RECHAZADA: cuidador rechaza
  PENDIENTE --> CANCELADA: dueño cancela
  ACEPTADA --> CANCELADA: dueño cancela
  ACEPTADA --> EN_CURSO: cuidador inicia
  EN_CURSO --> FINALIZADA: cuidador finaliza
```
