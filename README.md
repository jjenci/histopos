# Histopos

> **English summary.** Histopos is a database and map-based explorer for any data point tied
> to a place and a time. Sources as different as national statistics offices, the IMF, election
> results and historical-border datasets are stored under one model: *what* is measured, *where*,
> *when*, by *which source* and under *which licence*. This repository holds the web application
> (Next.js 16, React 19, TypeScript, MapLibre GL) and its read API on top of PostgreSQL + PostGIS.
> The database schema, migrations and ingestion pipelines live in a companion repository,
> [jjenci/histopos-ingest](https://github.com/jjenci/histopos-ingest). Code is MIT-licensed;
> every dataset keeps the licence of its source, and the app enforces it per series (see
> [CREDITS.md](CREDITS.md)). Documentation and UI source strings are written in Spanish; the UI
> is also served in English under `/en`.

**Base de datos y explorador de cualquier dato ligado a una ubicación y a un tiempo.**

Histopos guarda datos de fuentes heterogéneas bajo un mismo modelo (*qué se mide, **dónde**,
**cuándo**, de qué fuente y con qué licencia*) y los explora sobre un mapa: elegir un dato,
verlo por territorios, moverse en el tiempo, agregarlo, cruzarlo, compararlo entre fuentes y
guardar el análisis. En la misma base conviven indicadores económicos y demográficos, fronteras
actuales e históricas, y resultados electorales con su reparto de escaños.

> Los identificadores internos usan el prefijo `datamaps` (base de datos, contenedores, red
> de Docker, variables `DATAMAPS_*`, paquete `datamaps-web`, cookie `dm_sesion`). Es el nombre
> de código; Histopos es el nombre visible.

## Qué hay dentro hoy

| Eje | Contenido |
|---|---|
| **Ubicación** | Jerarquía dirigida por datos (`geo.nivel`): el mundo, los países y sus divisiones; en España, comunidad autónoma → provincia → municipio → sección censal. 8.119 municipios y 36.446 secciones de España; 249 países y 3.224 regiones ADM1 del mundo. |
| **Tiempo** | Una sola línea temporal, del 3000 a. C. a 2031. Series anuales y periódicas 1950-2031 en indicadores; 10 elecciones generales (1996-2023) situadas en la misma línea. |
| **Dato** | **29 indicadores** (población, renta, PIB y PIB PPA, per cápita, IPC, paro, deuda pública y privada, saldos fiscales, gasto e ingresos públicos) en **52.408 series** y **554.155 observaciones**. Más el dominio electoral (votos, escaños, censo y participación). |
| **Historia** | Fronteras por año de OpenHistoricalMap y, como interpretaciones separadas, de Cliopatria, CShapes, Historical Basemaps y ChronoAtlas; relaciones políticas, mandatos y asentamientos. |
| **Fuente** | 22 fuentes catalogadas en `raw.raw_sources`, entre ellas INE, FMI, Ministerio del Interior, IGN (vía es-atlas), geoBoundaries y OpenHistoricalMap. Cada serie lleva licencia obligatoria y atribución. |
| **Análisis** | Vistas guardadas (consultas, grupos, métricas, fronteras de detalle) y escenarios versionables en `analysis.*`. |

Las cifras son el recuento del 2026-11-04, el mismo que enseña la portada
(`web/lib/portada/cifras.ts`; un test comprueba que las dos coinciden). Este repositorio no
contiene la base de datos: qué hay cargado depende de lo que se ingiera con
[histopos-ingest](https://github.com/jjenci/histopos-ingest).

## El modelo, en una frase

```
observación = indicador × ubicación × periodo × serie(fuente + licencia)
```

Todo lo demás se deriva de ahí: el mapa pinta observaciones por ubicación, la línea de tiempo
mueve el periodo, las métricas combinan indicadores, la agregación sube por la jerarquía de
ubicaciones (sumando magnitudes extensivas y ponderando las intensivas) y un escenario congela
el conjunto para poder volver a él.

- Un indicador se **expresa** con dimensiones (normalización, moneda, precios, sexo,
  frecuencia…): «PIB per cápita en euros constantes» es una combinación, no otro código.
- Una misma medida puede tener **varias fuentes** y varias **ediciones** del dataset. La fuente
  elegida es una preferencia: si el servidor la sustituye, lo declara.
- La **licencia** es dato: cuatro indicadores por fuente y serie (redistribuible, derivable,
  comercial, copyleft). Lo que no consta no se sirve (HTTP 451).
- Los **dominios** (electoral, histórico) se apoyan en esos mismos ejes y se pueden apagar por
  build.

Detalle en [docs/modelo-datos.md](docs/modelo-datos.md) y [docs/nucleo.md](docs/nucleo.md).

## Qué hace la aplicación

- **Workbench** (`/`): mapa a ancho completo con selector de dato, consultas, grupos y
  escenarios; panel de datos con inspector, tabla, series y dispersión; buscador, enlace
  compartible y exportación con los créditos dentro.
- **Varias fuentes** para un mismo dato: combinarlas por prioridad o contrastarlas en dos mapas.
- **Mapa histórico**: las fronteras del año elegido, relaciones entre entidades y mandatos.
- **Dominio electoral**: resultados por nivel territorial, reparto D'Hondt y simulación sobre
  un escenario ([docs/algoritmo-dhondt.md](docs/algoritmo-dhondt.md)).
- **Explorador** (`/explorador`): una ficha por entidad, renderizada en servidor, con sus
  datos, relaciones y fronteras ([docs/seo.md](docs/seo.md)).
- **Portada** (`/inicio`): estática, sin base de datos ([docs/portada.md](docs/portada.md)).
- **Operación** (`/admin`, `/ingesta`): edición de entidades y territorios, cola de procesos,
  linaje por observación y evidencia de licencia de cada fuente. Requieren la credencial de
  operador.
- **Dos idiomas**: español en la raíz e inglés bajo `/en` ([docs/i18n.md](docs/i18n.md)).

## Arquitectura y stack

Dos repositorios sobre una misma base de datos, unidos por la red de Docker `datamaps_net`:

```
histopos (este repositorio)              histopos-ingest
  web      Next.js: interfaz + API         ingest   Python: captura y normalización
  db       PostgreSQL 16 + PostGIS 3.5     migrate  golang-migrate: DUEÑO del esquema
  adminer  inspección en desarrollo        worker   ejecuta la cola ops.job
```

| Capa | Tecnología |
|---|---|
| Base de datos | PostgreSQL 16 + PostGIS 3.5 |
| Web y API | Next.js 16 (App Router), React 19, TypeScript 5 |
| Interfaz | Tailwind v4, MapLibre GL JS 5, React Query 5, Zustand 5 |
| Validación y acceso a datos | Zod 4, postgres-js (SQL tipado, sin ORM) |
| Tests | vitest + Testing Library; Playwright para el recorrido visual |
| Orquestación | Docker Compose; imagen de producción `standalone` |
| Esquema, migraciones e ingesta | [jjenci/histopos-ingest](https://github.com/jjenci/histopos-ingest) |

**Contrato con la base de datos.** El esquema lo versiona y aplica `histopos-ingest`; esta
aplicación lo asume ya migrado. La web se conecta con su propio rol, `app_web`
(`DATABASE_URL_WEB`), que solo puede escribir lo que la aplicación escribe: `analysis.*`,
`ops.*`, `meta.*` y las ediciones de `/admin` e `/ingesta`. La aplicación nunca ejecuta
procesos: los encola en `ops.job` y los ejecuta el worker del repositorio de ingesta.

**Acceso.** Una puerta única (`web/proxy.ts`) exige la credencial de operador
(`DATAMAPS_ADMIN_TOKEN`) para escribir y para leer `/api/admin/**` y `/api/ingesta/**`. La
lectura de datos es pública y la decide la licencia de cada serie (`web/lib/datos/licencia.ts`).

Más en [docs/arquitectura.md](docs/arquitectura.md).

## Puesta en marcha

Hace falta Docker con Compose v2. Los puertos se publican solo en `127.0.0.1`.

```bash
git clone https://github.com/jjenci/histopos.git && cd histopos

# 1) Variables de entorno: genera los secretos (openssl rand -hex 32).
cp env.example .env && chmod 600 .env
$EDITOR .env

# 2) PostgreSQL + PostGIS (crea la red datamaps_net).
docker compose up -d db

# 3) Esquema y datos mínimos, desde un clon de jjenci/histopos-ingest con su propio .env.
#    `migrate up` a secas sobre una BD vacía no basta: usa su guion de arranque.
#      DATABASE_URL=postgres://… db/bootstrap.sh
#    Receta completa, cargas opcionales y copias: docs/operacion-bd.md de ese repositorio.

# 4) La web en modo desarrollo (y Adminer, si quieres inspeccionar la BD).
docker compose up -d web adminer
```

- Interfaz: <http://localhost:3000>
- Adminer: <http://localhost:8081> (servidor `db`, base y usuario los de `.env`)

Producción: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build web`
construye la imagen `standalone` y arranca sin `next dev`. Publicarla exige un proxy inverso
con TLS delante, `SITE_URL`, `DATAMAPS_ADMIN_TOKEN` y `DATABASE_URL_WEB`; ver
[docs/arquitectura.md](docs/arquitectura.md) y [docs/seo.md](docs/seo.md).

## Tests y CI

```bash
# dentro del contenedor web (o en web/ con Node 22 y pnpm 11)
docker exec datamaps-web sh -c "cd /app && npx tsc --noEmit && pnpm lint && pnpm test"
```

- **CI** (`.github/workflows/ci.yml`): tipos, linter, trinquete y tests en cada push y pull
  request. Los tests no necesitan base de datos; los que la usan son opcionales y se activan
  con variables de entorno.
- **Trinquete «nada nuevo a medida»**: las reglas `nucleo/*` del lint y la lista
  `web/trinquete/a-medida.json`, que solo puede encoger ([docs/nucleo.md](docs/nucleo.md) § 9).
- **Recorrido visual** con Playwright contra un stack levantado: `pnpm e2e`
  ([docs/e2e.md](docs/e2e.md)).

## API

Solo lectura salvo donde se indica. Los parámetros se validan con Zod; el contrato de cada
ruta está en la cabecera de su `route.ts` (`web/app/api/`).

| Ruta | Qué sirve |
|---|---|
| `GET /api/datos` | La ruta general del dato: cualquier medida en cualquier ámbito, nivel y tiempo, con su resolución de fuente y su licencia. |
| `GET /api/indicadores` | Catálogo de indicadores, expresiones y series. |
| `GET /api/catalogo` | Lo que declara cada dominio encendido (el electoral: sus elecciones y su vocabulario). |
| `GET /api/ubicaciones` | Niveles y ubicaciones de un ámbito en una cartografía. |
| `GET /api/geom`, `/api/geom/efectiva`, `/api/geom/fuentes` | GeoJSON simplificado en servidor, contorno efectivo en un escenario y cartografías disponibles. |
| `GET /api/hist/*`, `/api/asentamientos` | Eje de años y fuentes del mapa histórico; asentamientos como puntos. |
| `GET /api/agentes/*` | Entidades del explorador y sus facetas. |
| `GET /api/procedencia` | De dónde sale un dato: fuente, serie, licencia, atribución y captura. |
| `/api/saved-views`, `/api/escenarios` | Vistas guardadas y escenarios versionables (escritura con credencial). |
| `/api/admin/*`, `/api/ingesta/*` | Operación (lectura y escritura con credencial). |
| `GET /api/salud` | Comprobación de vida para el `HEALTHCHECK` de la imagen. |

## Estructura

```
histopos/
├── docker-compose.yml          # db + web (desarrollo) + adminer
├── docker-compose.prod.yml     # override de producción: build standalone
├── env.example                 # plantilla de variables (cópiala a .env)
├── scripts/                    # verificación en contenedor y comparación de builds
├── web/                        # Next.js: interfaz y API
│   ├── app/
│   │   ├── (es)/  (en)/        # los dos árboles de idioma: /, /inicio, /explorador,
│   │   │                       # /admin, /ingesta, /acceso
│   │   └── api/                # rutas de la API
│   ├── components/             # workbench, panels, map, explorador, portada, admin…
│   ├── lib/
│   │   ├── core/               # núcleo puro, sin React: medida, vista, ámbito, tiempo…
│   │   ├── datos/              # servir un dato: resolución de fuente y licencia
│   │   ├── dominios/           # módulos de dominio: electoral e historico
│   │   ├── store/  query/      # Zustand por slices · React Query
│   │   └── i18n/               # diccionarios es/en
│   ├── e2e/                    # recorrido visual con Playwright
│   ├── trinquete/              # lista «a medida» y reglas del trinquete
│   └── proxy.ts                # puerta única de acceso
└── docs/
```

## Documentación

- **[docs/guia.md](docs/guia.md): la guía de entrada** (visión, mapa del sistema, cómo
  trabajar, convenciones y qué está abierto).
- [docs/modelo-datos.md](docs/modelo-datos.md): el modelo dato × ubicación × tiempo y los esquemas.
- [docs/arquitectura.md](docs/arquitectura.md): runtime, flujo de datos, rendimiento y operación.
- [docs/despliegue.md](docs/despliegue.md): publicar en un dominio propio con Cloudflare Tunnel,
  sin abrir puertos; lo que el servidor exige en producción.
- [docs/nucleo.md](docs/nucleo.md): vocabulario y contrato del núcleo; módulos de dominio.
- [docs/generalizacion.md](docs/generalizacion.md) e
  [inventario](docs/generalizacion-inventario.md): el plan para quitar los casos a medida.
- [docs/ux-workbench.md](docs/ux-workbench.md) y [docs/diseno-producto.md](docs/diseno-producto.md):
  la interfaz y el sistema de diseño.
- [docs/marca.md](docs/marca.md), [docs/portada.md](docs/portada.md), [docs/i18n.md](docs/i18n.md),
  [docs/seo.md](docs/seo.md), [docs/e2e.md](docs/e2e.md).
- [docs/algoritmo-dhondt.md](docs/algoritmo-dhondt.md): el reparto del dominio electoral.
- [docs/legal/](docs/legal/): borradores de los textos legales (no son asesoramiento jurídico).
- Ingesta, fuentes de datos y operación de la BD: en
  [jjenci/histopos-ingest](https://github.com/jjenci/histopos-ingest).

## Licencia

**El código** de este repositorio se publica con licencia [MIT](LICENSE).

**Los datos no son parte de esa licencia.** Cada dato conserva la licencia de su fuente, y la
aplicación la enseña junto a cada cifra y dentro de cada exportación. Eso vale también para
los datos de terceros que este repositorio incluye como material de prueba (respuestas
grabadas y valores de referencia en `web/lib/**/__tests__/`): su origen, su licencia y su
atribución están en [CREDITS.md](CREDITS.md). Si reutilizas datos, cita la fuente original y
respeta sus condiciones; no basta con citar este proyecto.

Fuentes principales: [INE](https://www.ine.es/), [FMI](https://www.imf.org/en/Data),
[Ministerio del Interior](https://infoelectoral.interior.gob.es/),
[IGN](https://www.ign.es/) (vía [es-atlas](https://github.com/martgnz/es-atlas)),
[geoBoundaries](https://www.geoboundaries.org/),
[OpenHistoricalMap](https://www.openhistoricalmap.org/). Mapa base:
[OpenFreeMap](https://openfreemap.org/), © OpenStreetMap contributors.
