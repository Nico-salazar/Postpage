 ### Agradecimiento

De antemano, muchas gracias por tomarsen el espacio y tiempo de desarrollar la prueba, para luego examinarla, también por la atención dada durante el desarrollo de la misma.

# Postpage

Postpage es la plataforma que intenta simular el estilo de reddit o hackernews, con enfoque a los requerimientos funcionales de la prueba, asi como su inicio de sesion, implementacion de JSW, comentarios anidados con una estrategía moderna y rapida, usando el stack requerido.  

## Requisitos y dependencias 

- Node.js 22.5 o posterior, necesario para `node:sqlite`.
- npm 10 o posterior.
- Docker Engine y Docker Compose v2 para la ejecución contenerizada.

Las siguientes versiones son los rangos declarados en `package.json`. Los archivos `package-lock.json` registran las versiones exactas para instalaciones con `npm ci` (instalacion de cero)

### Backend

| Paquete | Versión declarada | Uso |
| --- | --- | --- |
| `express` | `^5.3.0` | Rutas HTTP y middleware de la API |
| `bcryptjs` | `^3.0.3` | Hash y verificación de contraseñas |
| `jsonwebtoken` | `^9.0.3` | Emisión y validación de access tokens JWT |
| `dotenv` | `^18.0.10` | Carga de variables desde `backend/.env` en desarrollo |
| `typescript` | `^7.1.2` | Compilación y tipado estricto |
| `tsx` | `^4.23.16` | Ejecución TypeScript en desarrollo y pruebas |
| `@types/express` | `^5.0.6` | Tipos para Express |
| `@types/jsonwebtoken` | `^9.0.10` | Tipos para JWT |
| `@types/node` | `^26.6.12` | Tipos para Node.js |

SQLite se usa mediante `node:sqlite`, incluido en Node.js para la facilidad del desarrollo de la app

### Frontend

| Paquete | Versión declarada | Uso |
| --- | --- | --- |
| `react` | `^19.2.0` | Interfaz y componentes |
| `react-dom` | `^19.2.0` | Renderizado en el navegador |
| `vite` | `^7.2.0` | Servidor de desarrollo y empaquetado |
| `@vitejs/plugin-react` | `^5.1.0` | Integración de React con Vite |
| `typescript` | `^5.9.0` | Tipado del frontend |
| `@types/react` | `^19.2.0` | Tipos de React |
| `@types/react-dom` | `^19.2.0` | Tipos de React DOM |

## Ejecución con Docker Compose

Desde la raíz del repositorio ejecutar:

```powershell
docker compose up --build
```

Abre `http://localhost:8080`. Nginx sirve el frontend y reenvía `/api` y `/health` al backend. SQLite se guarda en el volumen `sqlite_data` y persiste al ejecutar `docker compose down`.

### Configurar `JWT_SECRET`

El backend y Docker Compose necesitan la misma variable `JWT_SECRET`, con un valor de al menos 32 caracteres. Puedes configurarla de cualquiera de estas formas:

**Opción 1: variable temporal en PowerShell(terminal).** Está disponible para los procesos iniciados desde esa terminal y se pierde al cerrarla.

```powershell
$env:JWT_SECRET = "pon-aqui-una-clave-aleatoria-o-personalizada-de-al-menos-32-caracteres-como-mínimo"
docker compose up --build
```

**Opción 2: archivo `.env` en la raíz del proyecto para Docker Compose.** Compose lee este archivo al ejecutar `docker compose` y pasa `JWT_SECRET` al contenedor del backend.

```text
JWT_SECRET=pon-aqui-una-clave-aleatoria-o-personalizada-de-al-menos-32-caracteres-como-mínimo
```

Guarda ese contenido en un archivo llamado `.env` junto a `docker-compose.yml` y luego ejecuta:

```powershell
docker compose up --build
```

**Opción 3(recomendada): archivo `backend/.env` para ejecutar el backend localmente.** `dotenv` carga este archivo cuando arrancas el servidor desde la carpeta `backend` con `npm run dev`.

```text
JWT_SECRET=pon-aqui-una-clave-aleatoria-o-personalizada-de-al-menos-32-caracteres-como-mínimo
```

Guárdalo en `backend/.env`. Este archivo no configura Docker Compose por sí solo. Si usas Compose, el `.env` debe estar junto a `docker-compose.yml` o debes definir la variable en PowerShell. Ambos archivos `.env` están ignorados por Git. No compartas ni publiques la clave. Compose tiene una clave de desarrollo de respaldo para facilitar la ejecución local, y no debe usarse fuera de ese entorno.

Para cargar o actualizar datos de muestra en el volumen de Docker:

```powershell
docker compose exec backend node dist/database/seed.js
```

Para detener los servicios usa `docker compose down`. `docker compose down -v` elimina el volumen(seeders) de SQLite.

## Ejecución local

Instala las dependencias:

```powershell
cd backend
npm ci
cd ..\frontend
npm ci
```
Esto instala las dependencias de cada uno de sus apartados.

Para el backend local puedes usar la opción PowerShell en la misma terminal:

```powershell
cd backend
$env:JWT_SECRET = "pon-aqui-una-clave-aleatoria-de-al-menos-32-caracteres"
npm run dev
```

También puedes crear `backend/.env` con esa variable, como se explica arriba.

```powershell
cd frontend
npm run dev
```

Vite sirve el frontend en `http://localhost:5173` y hace proxy de `/api` y `/health` hacia el backend en el puerto 3000. El backend crea `backend/data/postpage.sqlite` y aplica migraciones al arrancar. `PORT` y `SQLITE_PATH` permiten cambiar puerto y archivo de base de datos.

## Funciones disponibles

### Autenticación

- `registerUser(db, input)` valida username, correo y contraseña, guarda la contraseña con bcrypt y registra al usuario.
- `loginUser(db, input)` valida las credenciales y crea un access token JWT con vigencia de una hora.
- `verifyAccessToken(token)` verifica firma, algoritmo, audiencia y emisor, y extrae el ID del usuario.
- `requireAuth` lee `Authorization: Bearer <token>`, valida el JWT y asigna `request.userId`. Se usa en las rutas de escritura unicamente.

Las rutas de lectura son públicas. El frontend conserva el token en `localStorage` y lo envía en las operaciones que requieren una sesión.

### Publicaciones y comentarios

- `listPosts(db, cursor, limit, filters)` lista publicaciones activas con cursor estable y filtros por autor y etiqueta.
- `getPostById(db, postId)` obtiene una publicación activa junto al username de su autor.
- `searchPosts(db, query, limit, filters)` usa FTS5 para buscar en título y contenido y permite combinar texto con autor y etiqueta.
- `getCommentTree(db, postId)` leerá el hilo con una consulta recursiva y armará la estructura anidada en memoria.
- Las rutas de escritura validan el contenido y comprueban que el ID del usuario del JWT coincida con el autor al editar o borrar el post.
- El borrado de publicaciones y comentarios es lógico. Los comentarios eliminados permanecen en el árbol para conservar todas sus respuestas.

### Persistencia y datos de prueba

- `openDatabase(path)` abre SQLite, activa las claves foráneas y configura WAL.
- `writeTransaction(db, work)` inicia `BEGIN IMMEDIATE` confirma o revierte la transacción y reintenta bloqueos `SQLITE_BUSY` con espera creciente para optimizacion de verios procesos.
- `migrate(db)` aplica una vez las migraciones registradas en `schema_migrations`.
- `seedDatabase(db)` crea de forma repetible 50 usuarios, 200 publicaciones y conversaciones con al menos tres comentarios y tres niveles por publicación. Algunas alcanzan ocho niveles.

Las cuentas del seed tienen un valor placeholder en `password_hash` y no permiten iniciar sesión. Usa el formulario para crear una cuenta real para publicar y comentar posts.

## API

| Método y ruta | Descripción | Autenticación |
| --- | --- | --- |
| `GET /health` | Estado del backend | Pública |
| `GET /api/posts?limit=10&cursor=...` | Feed por cursor | Pública |
| `GET /api/posts?author=usuario&tag=etiqueta` | Filtros del feed | Pública |
| `GET /api/posts/search?q=texto&author=usuario&tag=etiqueta` | Búsqueda FTS5 y filtros | Pública |
| `GET /api/posts/:id` | Detalle de una publicación activa | Pública |
| `GET /api/posts/:id/comments` | Árbol completo de comentarios | Pública |
| `POST /api/auth/register` | Registro y entrega de JWT | Pública |
| `POST /api/auth/login` | Inicio de sesión y entrega de JWT | Pública |
| `POST /api/posts` | Crear publicación; acepta tags opcionales | JWT |
| `PATCH /api/posts/:id` | Editar publicación propia | JWT |
| `DELETE /api/posts/:id` | Borrado lógico de publicación propia | JWT |
| `POST /api/posts/:id/comments` | Crear comentario o respuesta con `parentId` opcional | JWT |
| `PATCH /api/posts/:id/comments/:commentId` | Editar comentario propio | JWT |
| `DELETE /api/posts/:id/comments/:commentId` | Borrado lógico de comentario propio | JWT |

Las respuestas de listado incluyen `items` y `nextCursor`. El cursor codifica fecha e ID para mantener el orden entre registros con timestamps iguales(se usó en el seeder).

## Modelo de datos y comentarios anidados

Las tablas principales son `users`, `posts`, `comments`, `tags` y `post_tags`. Las migraciones crean claves foráneas, restricciones únicas, timestamps y las columnas `deleted_at` para el borrado lógico.

### Adjacency List y Recursive CTE

Se eligió **Adjacency List**(with recursive): cada comentario guarda su padre en `comments.parent_id`, y `NULL` indica una raíz. La clave foránea compuesta `(post_id, parent_id)` garantiza que el padre pertenezca a la misma publicación.

La razón para este caso es el balance entre el costo de escritura y la lectura del hilo. Crear una raíz o respuesta solo inserta una fila y guarda una referencia al padre. Para recuperar una conversación, `WITH RECURSIVE` recorre el árbol en solo una consulta, y la aplicación lo ensambla en memoria. Esto evita las consultas N+1 sin mantener estructuras derivadas que haya que actualizar en cada operación.

Comparación con otras estrategias:

- Closure Table — consulta ancestros y subárboles con facilidad, pero añade filas y mantenimiento por inserción.
- Materialized Path — encuentra descendientes por prefijo lo que la hace una buena opcion, pero encontré más facilidad de usar ek adjacency list.
- Nested Sets — lee los subárboles por rangos, pero insertar o mover nodos puede requerir renumerar muchos registros.

El compromiso es que los hilos enormes se recuperan completos. Si el tamaño real lo exige, se puede paginar por rama, limitar profundidad o evaluar Closure Table con mediciones del patrón de acceso, lo que hace adjecency una mejor opción.

### Índices y búsqueda

- `idx_posts_active_cursor` cubre `(created_at DESC, id DESC)` para listar las publicaciones activas y paginar por cursor.
- `idx_posts_active_author_cursor` cubre `(author_id, created_at DESC, id DESC)` para los listados activos por autor.
- `idx_comments_post_parent_created` cubre `(post_id, parent_id, created_at, id)` para encontrar las raíces y respuestas por publicación.
- `idx_post_tags_tag_post` permite recorrer la relación desde una etiqueta a publicaciones. La PK `(post_id, tag_id)` cubre el sentido contrario.
- Los índices únicos de username, email y nombre de etiqueta evitan duplicados y apoyan búsquedas por dichas columnas.

FTS5 indexa `title` y `content`. ahí, los triggers sincronizan las inserciones, ediciones y borrados lógicos. La búsqueda ordena por `bm25` y excluye las publicaciones borradas.

## Pruebas y compilación

Desde `backend/`:

```powershell
npm run typecheck
npm test
npm run build
```

La suite automatizada cubre migraciones, WAL, concurrencia y rollback, consultas de árbol, FTS5, seed repetible y flujos HTTP de registro, login, JWT, publicaciones, comentarios y permisos de autoría.

Desde `frontend/`:

```powershell
npm run typecheck
npm run build
```

## Estructura

```text
backend/src/
  database/       conexión, migraciones y seed
  middleware/     autenticación Bearer JWT
  repositories/   consultas de publicaciones y comentarios
  routes/         rutas HTTP de auth, publicaciones y health
  services/       reglas de registro, login y tokens
frontend/src/    aplicación React y estilos
docker-compose.yml
```

## Mejoras posibles

  Para una carga mayor convendría medir primero las consultas, su latencia y contención de escritura. Según esos resultados se podría migrar a PostgreSQL(entiendo que se hizo con sqlite para conveniencia de la aplicación), paginar respuestas de comentarios tal como el feed principal, añadir límites de tasa para los endpoints como login o register, ampliar observabilidad para una mejor experiencia de usuario, también, mejorar la presentación de los comentarios anidados, añadiendo un despliegue para una conversación entre los comentarios, de igual forma, que un post muestre almenos un comentario desde el feed principal, mostrando una pequeña parte de la interacción que tiene dicho post.

## Apoyo

Se utilizó OpenAI-Codex como apoyo durante el desarrollo para explorar decisiones de arquitectura, preparar documentación, implementar partes del código y revisar errores mediante los test que fue desarrollando.

Videos de youtube.com:
-Node.js: https://www.youtube.com/watch?v=yB4n_K7dZV8&list=PLUofhDIg_38qm2oPOV-IRTTEKyrVBBaU7
-Documentación de los JWT: https://www.jwt.io/
-Inicio de sesion y registro con JSW: https://www.youtube.com/watch?v=UqnnhAZxRac


Nuevamente muchas gracias por el tiempo y atención dedicado al estudio de este proyecto.