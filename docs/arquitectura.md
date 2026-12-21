# Arquitectura

Stack mínimo, todo en contenedores, pensado para que **añadir un dato nuevo no obligue a
tocar arquitectura**: una fuente más, un indicador más o un nivel territorial más entran
por la tubería de ingesta y aparecen en la app.

Dos repositorios sobre **una misma base de datos**:

- **`jjenci/histopos`** (este repo): la app, con la BD, la web y adminer.
- **`jjenci/histopos-ingest`**: la ingesta y las **migraciones**, con su propio compose
  conectado a la red externa `datamaps_net`. Es el **dueño del esquema**; la app asume el
  esquema ya migrado.

## Diagrama

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Un servidor con Docker (dimensionado para 2 vCPU · 8 GB de RAM)        │
│                                                                         │
│  ┌──── Docker network: datamaps_net ──────────────────────────────────┐ │
│  │                                                                    │ │
│  │   compose `datamaps` (este repo)      compose `datamaps-ingest`    │ │
│  │   ┌──────────┐   ┌────────────┐       ┌──────────┐  ┌──────────┐   │ │
│  │   │  web     │──►│    db      │◄──────│  ingest  │  │ migrate  │   │ │
│  │   │ Next 16  │   │ Postgres16 │       │ Py 3.12  │  │ golang-  │   │ │
│  │   │ Node 22  │   │ +PostGIS   │       │ +GDAL    │  │ migrate  │   │ │
│  │   │ :3000    │   │ :5432      │       │ on-demand│  │ on-demand│   │ │
│  │   └──────────┘   └─────▲──────┘       └──────────┘  └──────────┘   │ │
│  │                        │                                           │ │
│  │                  ┌─────┴────┐                                      │ │
│  │                  │ adminer  │ :8080                                │ │
│  │                  └──────────┘                                      │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  Puertos publicados sólo en 127.0.0.1 (web 3000, db 5433, adminer 8081) │
│  → desde fuera: un proxy inverso con TLS o una red privada              │
└─────────────────────────────────────────────────────────────────────────┘
```

## Decisiones clave

- **PostgreSQL + PostGIS como única base de datos.** Sin Redis ni Mongo: el conjunto cabe
  holgadamente y las queries son baratas (índices GIST + B-tree + particionamiento). La
  parte geográfica y la analítica viven juntas, que es justo lo que pide un almacén de
  datos ligados a ubicación.
- **La ingesta, en un repo aparte y dueña del esquema.** Separar el ciclo de vida de los
  datos (migraciones, ETL, catálogos de fuentes) del de la aplicación evita que un cambio
  de UI bloquee una carga de datos y viceversa. El contrato está escrito en ambos READMEs.
- **La web con su propio rol de Postgres (`app_web`), no con el de la ingesta.** Qué puede
  escribir la app (`analysis.*`, encolar y cancelar en `ops.job`, `meta.*`, las excepciones
  de `/admin` y de `/ingesta`) lo garantiza la BD, no solo `lib/ingesta/sqlBuilder.ts`, que
  se queda como defensa en profundidad. El rol, sus `GRANT` (por columna donde hace falta)
  y las funciones `SECURITY DEFINER` (`geo.gestion_*`, `world.refrescar_subregiones()`) los
  crea la **migración 148** de `histopos-ingest`, sin `LOGIN`; la contraseña se le da a mano
  (`docs/rol-app-web.md` de la ingesta). La app toma `DATABASE_URL_WEB` y, si no está, cae a
  `DATABASE_URL` (el rol común): así se despliega sin corte y se vuelve atrás quitando la
  variable. **Versión mínima del esquema para usar `app_web`: 148** (por debajo, la app
  sigue funcionando con el DSN común; el refresco de subregiones cae a `REFRESH` directo).
  Una escritura fuera de la matriz es un 42501, que `/api/admin` y `/api/ingesta` devuelven
  como 403 con el nombre del rol. `lib/__tests__/rolAppWeb.test.ts` lo prueba contra una BD
  de verdad (opt-in, con `DATABASE_URL_APP_WEB_TEST`). Pendiente de decidir: el CRUD genérico
  de ccaa, provincia, municipio y eleccion no puede dar altas ni cambiar `id`/`entity_id`
  con `app_web` (mínimo privilegio); o se marcan esas columnas como solo lectura en
  `meta.campo`, o se amplían los permisos con otra migración.
- **Frontend y backend en el mismo proceso** (Next.js API routes). Cuando aparezcan
  integraciones más complejas (websockets, scrapers grandes) se romperá hacia un backend
  separado, pero hoy no compensa.
- **Geometrías servidas como GeoJSON simplificado** por la propia API
  (`ST_SimplifyPreserveTopology`), no vector tiles. La tolerancia la decide el servidor según
  el ámbito y el nivel. La simplificación está **materializada** en `geo.frontera_resolucion`,
  a cada tolerancia del catálogo `geo.resolucion`: de ahí salen el mapa mundial y la escalera
  de España, de la nación a las secciones. Un nivel más fino (barrio) pediría vector tiles
  (`pg_tileserv`).
- **La fuente de las FRONTERAS la elige el usuario, no la ingesta.**
  `world.country_boundary` tiene clave `(country_id, source_id)`: el mundo se guarda una
  vez por fuente y `GET /api/geom?nivel=0&cartografia=<id>` sirve la elegida
  (`/api/geom/fuentes?nivel=…` lista las disponibles con licencia y cobertura). Las
  fuentes no dicen lo mismo —geoBoundaries CGAZ va clipado y trae 198 países; Natural
  Earth trae 238 porque reconoce entidades sin ISO— y cuál es «la buena» depende de para
  qué se mire, así que la decisión se sube a la interfaz en vez de tomarse al cargar.
  La elección viaja en el enlace (`?fr=`) y en el escenario (`schema 6`), y la atribución
  del pie cita la fuente que se está dibujando. Una fuente desconocida devuelve 400: un
  mapa vacío en silencio parecería que el mundo no tiene fronteras.
- **Por áreas o por asentamientos: una dimensión, no un modo de color.** El mapa puede
  dibujar los territorios (polígonos) o los asentamientos (puntos, `GET /api/asentamientos`
  por encuadre, zoom y año desde la matview `geo.asentamiento_mapa`). Es ortogonal al modo
  de color: un punto toma su color de la **misma expresión** que pinta las áreas
  (`lib/core/puntos.ts`), propio si lo tiene y si no el del territorio más pequeño que lo
  contiene, dibujado como anillo y dicho en la ficha. Con puntos el relleno queda a
  opacidad 0 (no oculto), para que la navegación por zoom siga leyendo qué territorios
  hay en pantalla. Sin clustering: un grupo de puntos no tiene valor de indicador; el
  adelgazamiento lo hace `rango` (zoom mínimo por importancia) y el tope de 4.000 puntos.
  Los asentamientos tienen fecha propia, así que con puntos la cinta mueve el año del
  mapa con cualquier cartografía. Viaja en el enlace (`?rp=puntos&fb=0`) y en el
  escenario (`schema 12`).
- **Reasignación de ubicaciones solo en el escenario, con un único punto de inyección.** La
  intención (`UbicacionReasignada`, `UbicacionVirtual`) vive en el workspace (schema 15,
  campos `reasignaciones` y `virtuales`); su significado lo decide `lib/core/reasignacion.ts`
  (`aplicarReasignaciones`, puro). `useHierarchy` la aplica y expone la jerarquía **efectiva**;
  ningún nivel tiene lista de pertenencia propia: los países de una subregión y las
  provincias de una comunidad son los que sus aristas efectivas cuelgan de ella, y las comunidades del escenario, las de su nivel en ellas
  (`useUnidadesDeLaRaiz`, con su nombre de `/api/ubicaciones`), así que los consumidores no
  reconcilian nada. Si cada uno corrigiera por su cuenta, bastaría con que
  uno se olvidase para que una comunidad sumase una provincia en el mapa y no en la Tabla.
  El año que decide la vigencia (`anioVigente`, en `viewSlice`) se sincroniza al store desde
  `Workbench`, que monta una vez `useSincronizarAnioVigente`.
- **Ingesta bajo demanda, con un worker de cola.** Cada fuente se lanza a mano
  (`docker compose run --rm`) o encolándola desde la app (`ops.job`). El único proceso
  largo es `datamaps-worker` (`restart: unless-stopped`), que sondea esa cola y ejecuta
  cada trabajo como un subproceso; en reposo ocupa unas decenas de MB.
- **Sin exposición directa.** El compose publica los puertos solo en `127.0.0.1`. Publicar la
  aplicación es poner delante un proxy inverso con TLS, o un túnel, que llegue al puerto de la
  web; Postgres y Adminer no se publican.
- **Puerta única en `web/proxy.ts`**, no una comprobación por ruta. Decide con
  `lib/core/acceso.ts` (núcleo puro) si una petición necesita credencial —toda escritura y
  toda lectura de `/api/admin/**` o `/api/ingesta/**`— y responde 404 a las rutas de un dominio
  apagado. La licencia **no** se decide ahí: el corte (451) lo contesta cada ruta con
  `lib/datos/licencia.ts`, el único sitio que decide si un dato se sirve. Corre en Node (Next 16
  no ejecuta este fichero en Edge), así que puede usar `node:crypto`.
  La credencial es el `Bearer` o la cookie `dm_sesion`, un sello `v2.<iat>.<mac>` con
  `mac = HMAC-SHA256(token, "dm_sesion_v2\n<generación>\n<iat>")`: no lleva el token, el
  servidor la da por caducada a los 30 días (`MAX_EDAD`, también su `maxAge`) y rechaza un
  `iat` de más de 5 minutos en el futuro. El logout solo la borra del navegador; la
  revocación es subir `DATAMAPS_SESION_GENERACION` y relanzar el contenedor. Con la
  generación `0` aún vale el sello v1 (fijo) y `GET /api/acceso` lo cambia por uno v2.
  Variables de entorno que lee la app en ejecución: `DATABASE_URL` (`lib/db.ts`),
  `DATAMAPS_MONETIZA` (`lib/licencias.ts`), `DATAMAPS_ADMIN_TOKEN` (`lib/acceso.ts`, la
  credencial del operador), `SITE_URL` (docs/seo.md) y,
  opcionales, `DATAMAPS_SESION_GENERACION` (`lib/acceso.ts`, `0` por defecto: subirla revoca
  todas las sesiones de operador), `DATAMAPS_DB_STATEMENT_TIMEOUT_MS` (`lib/db.ts`: tope de cada sentencia de la web,
  60 000 ms por defecto, `0` lo quita; la gestión de territorios lo sube a 5 min en su
  transacción; el backlog de huecos OHM fija sus 60 s en la suya) y
  `DATAMAPS_PERMITIR_NO_COMERCIAL` (ver «Fronteras históricas de otras fuentes»).
  `NEXT_PUBLIC_DOMINIOS_APAGADOS` se fija al construir ([guia.md § 3](guia.md)). Plantilla
  con todas: `env.example`.
  El compose le pasa como `DATABASE_URL` el valor de `DATABASE_URL_WEB` (rol `app_web`) si
  está definido, o el DSN común si no. El contenedor de producción lanzado con `docker run
  --env-file .env` recibe `DATABASE_URL` tal cual: para que use `app_web` hay que pasarle
  `-e DATABASE_URL=<DSN de app_web>`.

- **Fronteras históricas de otras fuentes (160).** Además de OHM, el nivel país puede dibujarse
  con Cliopatria, CShapes 2.0 o Historical Basemaps. **Versión mínima del esquema: 160**. Cada
  una es una interpretación de `hist.*` y se lee sola, con `hist.shape_de(interpretación, fecha)`:
  nunca dos a la vez, porque sus licencias no se pueden mezclar. Lo existente (`getGeomPaisesHist`,
  la ficha, el explorador) lee solo la interpretación por defecto, y los derivados (`geo.*`, la
  cobertura, el reparto) lo impone la BD. No casan con indicadores: salen sin dato. Una fecha de
  la que la fuente no dice nada, o un enlace a una fuente fuera del catálogo, sigue siendo un mapa:
  el mundo sin lindes, el aviso que lo explica, la cinta y el selector para irse de ahí.
  `DATAMAPS_PERMITIR_NO_COMERCIAL`, solo de servidor y **apagada por defecto**, decide si se sirven
  las no comerciales: solo `true` la enciende. Apagada, CShapes e Historical Basemaps no se listan
  en `/api/geom/fuentes`, `/api/geom` da 400 y no salen en `/api/hist/fuentes-entidad` ni en
  `/api/procedencia`. Con `DATAMAPS_MONETIZA=1` se apagan aunque esté encendida. Se lee en cada
  llamada; el `docker run` de producción la toma de `--env-file` y el compose la pasa a `web`. Lo no
  comercial se sirve con `Cache-Control: private, max-age=300` (`CACHE_NO_COMERCIAL`), en esas cuatro
  rutas: al apagarla basta con reiniciar, y lo que quede en un navegador se va en cinco minutos.
  **Antes de encenderla en un sitio público**, comprueba que el código de transformación de
  Historical Basemaps es público: el aviso GPL enlaza a `codigo_url` (dato de la BD), que tiene
  que apuntar a un repositorio accesible, el de la ingesta.
  Lo que acredita una interpretación viaja en la propia respuesta de `/api/geom` (`credito`), no en
  el catálogo, para que unas lindes no se puedan pintar ni exportar sin él. Con una
  interpretación no hay lente «Gobierno» ni Subregiones, y una selección no cruza de una fuente a
  otra, porque los códigos son de cada una. Con la 160 sin aplicar, el catálogo sigue como
  estaba y el mapa de OHM se dibuja igual; lo que necesita sus vistas son las fichas históricas
  (`hist.v_polity`): aplícala antes de desplegar.

## Flujo de datos

El mismo camino para cualquier fuente: **captura → evidencia inmutable → propuesta →
canónico → explotación**. La app solo lee de la capa canónica.

```
   IGN / es-atlas    INE          FMI          Min. Interior   geoBoundaries
   TopoJSON          API JSON     DataMapper   DAT (mirror)    CGAZ
        │              │              │              │              │
        ▼              ▼              ▼              ▼              ▼
        └──────── sources/{esatlas,ine,ine_seccionado,imf,mir}.py ──┘
                              │  PoliteSession (rate-limit, backoff, UA)
                              ▼
                    raw.*   (snapshot inmutable + licencia)
                              │
                              ▼
                    staging.* (propuesta + run reproducible)
                              │  gate de licencia
                              ▼
        geo.*   world.*   indicadores.*   elections.*   (+ entities/relationships)
                              │
                              ▼
                    web/lib/queries.ts  (SQL tipado)
                              │
                              ▼
      /api/{ubicaciones, geom, indicadores, datos, catalogo,
            saved-views, escenarios, admin/*}
                              │
                              ▼
      React Query (useTerritoryData · useIndicadorData) → store zustand
                              │
                              ▼
      Workbench: MapCanvas · Inspector · Tabla · Series · Scatter
```

`useTerritoryData` es el punto único donde se resuelven a la vez el **nivel de ubicación**,
el **periodo**, la **fuente de datos activa** y el **escenario**: compone la
`FeatureCollection` que pinta el mapa y los items que leen inspector, tabla y gráficos, de
modo que todas las vistas muestran siempre lo mismo.

## Rendimiento (cifras de referencia)

Medidas en un servidor de 2 vCPU y 8 GB de RAM; sirven de orden de magnitud.

- `/api/geom?ambito=id:281531&nivel=2` (las 52 provincias, 0,005°): ~0,13 s y ~770 KB sin
  comprimir. Solo se piden donde se dibujan (su vista, una comunidad desplegada, la capa de
  padres de los municipios, el respaldo del contorno de una comunidad que el escenario cambia):
  el mapa mundial y la vista por comunidades no las descargan; sus filas sin geometría
  (`/api/ubicaciones?ambito=id:281531&nivel=2`, ~8 KB) las leen el Inspector y lo demás que
  compone de ellas.
- `/api/geom?ambito=id:281531&nivel=3&padre=ine_provincia:28` (los municipios de una
  provincia): ~150 ms (179 polígonos).
- `/api/geom/fuentes?nivel=pais`: catálogo de fronteras elegibles, ~1 KB (ruta aparte de
  la geometría a propósito: el selector no espera a los megabytes del mapa).
- Mapa mundial (`/api/geom?nivel=0`): ~0,45 s gracias a la geometría materializada
  (`geo.frontera_resolucion`).
- Simulación D'Hondt (TS) sobre 52 circunscripciones: <5 ms por toque de slider.

## Elecciones de cualquier jurisdicción

El dominio electoral no está atado a un país ni a una cámara. Una elección pertenece a una
jurisdicción (país y cámara) y sus resultados se miran por el nivel genérico `circunscripcion`,
fuera de la escalera territorial del país.

- **Datos y catálogo.** Votos, escaños, censo y participación son medidas del proveedor
  electoral de `/api/datos` (`lib/dominios/electoral/servidor/`). El catálogo de elecciones
  (jurisdicción, país, cámara, vueltas, tiers y regla de reparto vigente en su fecha) lo sirve
  `/api/catalogo`. La fuente, la licencia y la atribución de un resultado viajan en la misma
  respuesta de `/api/datos` (`procedencia=1`).
- **Fronteras.** `/api/geom?ambito=<país>&nivel=<n>&cartografia=electoral:<elección>:<tier>`
  sirve las fronteras de **esa** elección, vigentes en su fecha: es la cartografía que aporta
  el módulo electoral (`lib/dominios/electoral/cartografia.ts`). Cada circunscripción dice si
  agrupa a otras del mismo tier (los Länder del tier 2 alemán) y cuál la contiene.
- **Colores.** Un partido sin color propio en la BD recibe el de un catálogo curado corto o
  el de una paleta determinista por jurisdicción y sigla (`lib/core/coloresPartido.ts`).

### En el mapa

- **Entrada.** Ficha «Dato» → «Elección»: país · cámara → elección → vuelta y tier
  (`SelectorEleccion`, `lib/dominios/electoral/ui/`). Elegir es `elegirEleccion`
  (`lib/store/eleccionSlice.ts`); la vuelta y el tier viajan en el enlace y en el escenario.
- **Una sola jurisdicción a la vez.** La cinta, la ficha «Tiempo», las métricas entre
  elecciones y la comparación no mezclan países. `useCoherenciaEleccion` corrige una vista que
  llega con una elección y un nivel que no casan.
- **Qué se puede hacer con cada elección** lo dice un único sitio, `capacidadesEleccion`
  (`lib/dominios/electoral/capacidades.ts`): si el reparto se simula o solo se enseña el
  publicado, si hay Pactos y por qué no, y si los votos se pueden sumar. La simulación se
  enciende solo donde la regla de la elección reproduce los escaños publicados.
- **Paneles en solo lectura** (`EleccionSoloLectura.tsx`) donde no hay regla simulable:
  Reparto enseña los escaños publicados con su cobertura; Editar, la simulación y las reglas
  quedan apagados con el motivo.
- **Voto limitado.** Donde los votos no son aditivos (un Senado de voto limitado), `agregar()`
  suma los escaños y no los votos, y la ficha y el Inspector lo dicen.
- **Comparar y series.** La B de una comparación por elección admite vuelta y tier (1.ª contra
  2.ª vuelta, primer contra segundo voto). Entre elecciones se empareja por entidad, no por
  código: las circunscripciones cambian de recorte de una elección a otra.
- **Borradores.** Una elección marcada como borrada en la BD (`deleted_at`) no sale en ninguna
  ruta: tampoco sus fronteras ni su procedencia. Es la forma de tener cargada una elección
  cuya licencia aún no está verificada sin servirla.

El algoritmo de reparto y su validación, en [algoritmo-dhondt.md](algoritmo-dhondt.md).

## Memoria

Presupuesto para un servidor de 8 GB de RAM, con una BD de ~8 GB en disco:

| Contenedor | Tope | Qué lo fija |
|---|---|---|
| `db` | 2,5 GB (`PG_MEM_LIMIT`) | `shared_buffers` 1 GB + `work_mem` 24 MB × consultas + mantenimiento 256 MB |
| `web` (producción) | 640 MB (`WEB_PROD_MEM_LIMIT`) | heap V8 384 MB; ~50 MB en reposo, ~390 MB tras servir secciones de toda España |
| `worker` + `adminer` | ~100 MB | |
| SO + caché de páginas | el resto | Postgres cuenta con ella (`effective_cache_size` 3 GB) |

- **Producción no usa `next dev`.** El dev server ronda 1,5–2 GB de RSS (grafo de módulos,
  source maps, HMR) y no comprime. `docker-compose.prod.yml` levanta el build `standalone`
  (`web/Dockerfile`): `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build web`.
  El dev server lleva su propio tope (`WEB_DEV_HEAP_MB`, `WEB_DEV_MEM_LIMIT`) como red de seguridad.
- **Postgres afinado desde el compose** (`command: postgres -c …`, todo sobreescribible en
  `.env`): con los valores por defecto (128 MB / 4 MB) cada agregación grande se va a disco.
  `log_temp_files=16MB` deja rastro de las que aún lo hagan
  y `pg_stat_statements` dice cuáles son.
- **Las geometrías no se parsean en Node.** Postgres devuelve el `FeatureCollection` como
  texto y la ruta lo reenvía, sin convertirlo a objetos ni volver a serializarlo (eso cuesta
  3–5× el tamaño de la respuesta por petición).
- **Las respuestas grandes van con gzip** (`lib/respuestaJson.ts`): Next no comprime las
  de los Route Handlers, haya o no un proxy delante. Resultados por sección de toda España:
  42,5 MB → 4 MB; su geometría: 15,6 MB → 2,4 MB.
- **En el navegador, `useTerritoryData` se calcula una vez** (`TerritoryDataProvider`) en vez
  de una por componente, la capa mundial es una sola copia en la caché de React Query y la
  serie «todos» se corta en 60 periodos.

Margen amplio para las queries habituales. Los cuellos previsibles son el nivel sección
(36.446 polígonos) y el futuro nivel barrio: ahí habrá que pre-generar vector tiles con
tippecanoe / pg_tileserv.

## Salud y operación

- **`/api/salud`** (pública, `no-store`). Sin parámetros contesta 200 `{ "ok": true }` sin
  tocar la BD: es lo que pregunta el healthcheck, y una BD lenta o reiniciándose no debe dar la
  web por enferma. Con `?bd=1` hace además `SELECT 1` con un tope de 2 s y contesta
  `{ "ok", "bd" }`, 503 si la BD no responde; nunca lleva el mensaje de Postgres. Las dos
  formas llevan `siteUrl` (¿hay una `SITE_URL` válida?, docs/seo.md), sin su valor.
- **Healthcheck de la web de producción**: lo trae la imagen (`HEALTHCHECK` de `web/Dockerfile`,
  cada 30 s, 40 s de gracia al arrancar, 3 fallos seguidos = `unhealthy`), con el `wget` de
  busybox contra `/api/salud`. `docker ps` enseña `(healthy)`; quien despliega espera a ese
  estado antes de dar el cambio por bueno. Docker no reinicia un contenedor `unhealthy` por sí
  solo: es una señal para quien despliega y para la monitorización.
- **Rotación de logs**: `json-file` con `max-size: 10m` y `max-file: 3` (30 MB por contenedor
  como mucho). En `docker-compose.yml`, el ancla `x-logging` aplicada a `db` y `adminer`; en
  `docker-compose.prod.yml`, repetida en `web` (las anclas no cruzan ficheros). El `web` de
  desarrollo del compose base no la lleva. Un contenedor lanzado con `docker run` la pide con
  `--log-opt max-size=10m --log-opt max-file=3`. Solo vale para contenedores **creados** después:
  hay que recrearlos (el volumen de la BD se conserva; nunca `down -v`).
- **Parada limpia de la BD**: `stop_grace_period: 2m` en `db`. Con `shared_buffers` de 1 GB el
  checkpoint de apagado puede pasar de los 10 s por defecto de Docker; un SIGKILL obliga a
  recuperar al arrancar y deja `pg_stat_user_tables` a cero (el autovacuum deja de saber qué
  tablas necesitan `VACUUM`/`ANALYZE`).
