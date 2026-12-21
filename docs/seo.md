# SEO: fichas del explorador en servidor

`/explorador/[urn]` (países, CCAA, provincias, municipios, polities históricas) sale
renderizada en el servidor, con metadatos propios, y la web publica `robots.txt` y
`sitemap.xml`. La interfaz interactiva sigue siendo cliente y va debajo, como una isla.

## La variable `SITE_URL`

| | |
|---|---|
| Qué es | Origen público del sitio: `https://dominio.es` (sin ruta; si la lleva, se descarta). |
| Dónde se lee | Solo servidor, **en runtime** (`lib/seo/sitio.ts`). No es `NEXT_PUBLIC_*`: esa se incrusta al compilar y la imagen Docker se construye sin entorno. |
| Dónde se pone | `docker-compose.prod.yml` (`SITE_URL: ${SITE_URL:-}`) o `-e SITE_URL=…` en `docker run`; en `env.example`. |
| Si falta o es inválida | Fallo seguro, ver abajo. |
| Cómo se comprueba | `curl -s <sitio>/api/salud` → `"siteUrl": true` si hay una válida (nunca enseña el valor). |

**Un entorno sin dominio público va sin `SITE_URL` a propósito.** Una instancia que solo se abre
por loopback o por una red privada no debe indexarse por su IP ni por un túnel: su `/api/salud`
dice `"siteUrl": false` y eso es lo esperado. La variable se pone solo en el servidor que sirve el
dominio público (`SITE_URL=https://tu-dominio.example`).

**Sin `SITE_URL`:**

- Las fichas salen con `noindex,follow` y sin `canonical` ni `og:url` (un canonical relativo no es fiable).
- `robots.txt` es `Disallow: /` y no anuncia sitemap.
- `sitemap.xml` es un `<urlset>` vacío, con un aviso en el log.
- El arranque del servidor escribe un `console.warn` (`instrumentation.ts`).

Es lo seguro (no se indexa por la IP ni por un túnel), pero **olvidar la variable en
producción desindexa el sitio en silencio**. Tras desplegar con dominio, comprobar:

```sh
curl -s https://dominio.es/robots.txt        # Allow: / y Sitemap: https://dominio.es/sitemap.xml
curl -s https://dominio.es/explorador/entidad:iso_3166_1_alpha3:ESP | grep -o '<link rel="canonical"[^>]*>'
```

## Qué se indexa

Además de las fichas, las cinco páginas legales (`/aviso-legal`, `/privacidad`,
`/condiciones-api`, `/licencia-exports`, `/licencias`; `lib/core/identidad.ts`) van en el
sitemap y se indexan: con `SITE_URL` llevan canónica; sin ella, `noindex`. Su texto es el
mismo en los dos árboles (en español), así que el sitemap solo anuncia la ruta en español y
la de `/en` la señala como canónica.

La política es una lista de **esquemas de código** del modelo único de entidades, en
`lib/seo/indexable.ts`; el sitemap y el `robots` de cada ficha leen esa misma lista:

| Esquema | Condición extra |
|---|---|
| `iso_3166_1_alpha3` (países) | ninguna |
| `ine_ccaa`, `ine_provincia` | ninguna |
| `ine_municipio` | tiene alguna serie (`catalogo_entidad_serie`) |
| `hist_polity` | tiene alguna frontera (`geo.entidad_frontera`) |

El orden es la prioridad: el código canónico de una entidad es el del primer esquema de la
lista que tenga (España tiene alpha2 y alpha3; las polities no tienen código primario). Fuera,
a propósito: secciones, mesas, asentamientos, agrupaciones y `world_admin_area` (~3.200 ADM1:
segunda tanda, a activar mirando la cobertura real). Son del orden de 12-20 mil URL, no las
680.000 entidades.

La ficha de una entidad que no entra en la política se sirve igual, con `noindex,follow`.

**La portada `/inicio`** ([portada.md](portada.md)) va en el sitemap en los dos idiomas, con sus
`hreflang` como alternativas; es estática y, como `/`, sin canonical ni `og:url`/`og:image` (abajo).

**URL canónica:** `https://dominio/explorador/entidad:<esquema>:<código>`, p. ej.
`entidad:iso_3166_1_alpha3:ESP`, `entidad:ine_ccaa:09`. No `entidad:id:N`: los ids son
`bigserial` y distintos en cada entorno. Los dos puntos se dejan legibles (`urnAPathCanonico`).
Pedir la ficha por id, por otro código o con `%3A` sirve la misma página, y su canonical apunta
a la forma por código.

## La ficha en servidor

- Server Component con ISR bajo demanda: `revalidate = 3600` y `generateStaticParams`
  que devuelve `[]` (el build de la imagen no tiene BD, así que nada se prerenderiza; cada
  ficha se genera la primera vez que se pide y se cachea). La primera petición responde
  `x-nextjs-cache: MISS` (o `STALE`); las siguientes, `HIT`.
- No lee `searchParams`: el HTML cacheado es el canónico y los filtros (`?anyo=`) los resuelve
  la isla cliente (`AgenteInteractivo`, dentro de un `Suspense`).
- El HTML trae: `<title>` (≤ 60), `meta description` (≤ 160, generada con el dato más
  reciente y su fuente), canonical, OpenGraph, Twitter (`summary_large_image` con imagen, ver la fase 3), **un** `<h1>` con el nombre,
  datos destacados (hasta 4 indicadores, en su expresión por defecto y como mucho del último
  año cerrado: lo posterior son proyecciones), padre, hijos, hermanos, relaciones, códigos y el pie con fuentes y licencias. Todos los enlaces son `<a>` al urn
  canónico y no se precargan.
- Un urn sin forma de urn o una entidad inexistente responde **404** de verdad. Otros tipos
  de agente (`raw_source:…`, `indicador:…`) llevan solo la isla y `noindex`.
- Los datos son los de las rutas de `/api/agentes` (`resolverUrn`, `fichaAgente`, `paginaFaceta`);
  las únicas consultas nuevas son `destacadosSujeto` y `relacionesNoJerarquicas`
  (`lib/agentes/facetas.ts`) y la que da a cada enlace su urn por código (`lib/agentes/seo.ts`).

### Licencias

`/api/agentes/<urn>/datos` (sin `serie`) devuelve ahora, en cada fila, también `atribucion`,
`atribucion_requerida` y `licencia_clasificacion`: ensanchamiento intencionado de la API (solo
aditivo, la tabla del explorador no cambia de columnas) fijado por `agentesDatosContrato.test.ts`.

El SSR se salta `proxy.ts`, que solo corta (451) `/api/agentes/.../datos?serie=`. Por eso la
ficha aplica `decidirServicio(flags, monetiza())` a cada serie **antes** de pedirle un valor:
una serie no redistribuible (o no comercial, si `DATAMAPS_MONETIZA=1`) ni se muestra ni se
consulta. El crédito y la licencia salen de la BD (`atribucion`, `licencia`, flags), con la
marca copyleft y el aviso «por confirmar» cuando la clasificación no es de evidencia.

Si cambia `DATAMAPS_MONETIZA`, el HTML cacheado sigue sirviendo lo anterior: recrear el
contenedor (mismo caveat que `lib/licencias.ts`).

## `robots.txt` y `sitemap.xml`

Ambos son `force-dynamic` y leen `SITE_URL` en cada petición.

- `robots.txt` con sitio: `Allow: /`, `Disallow:` de `/admin`, `/ingesta`, `/acceso`, `/api`,
  `/explorador/ir`, `/explorador?` y `/explorador/*?` (la lista y las vistas con filtros) y
  `Sitemap: <sitio>/sitemap.xml`. `/_next/static` no se bloquea.
- `sitemap.xml`: `/` más las fichas de la política, con el código canónico. Un solo fichero
  (tope 50.000; aviso en log desde 45.000). La consulta (decenas de segundos en frío) va
  memoizada una hora en el proceso y, pasada la hora, se sirve la copia vieja mientras se refresca;
  si el refresco falla se sigue sirviendo la copia vieja y no se reintenta hasta pasado un minuto.
  **Sin `lastmod`:** `geo.entidad.actualizado_en` solo cambia al renombrar, no al cargar datos,
  y un lastmod falso lo ignora Google.
- `generateSitemaps` **no sirve** aquí: en Next 16.2 solo genera `/sitemap/[id].xml`, sin
  índice. Si algún día hay más de ~45.000 URL, hay que escribir a mano
  `app/sitemap.xml/route.ts` (el índice) y `app/sitemaps/[n]/route.ts` (los tramos).

## Migración recomendada (no hecha; es del repo de ingesta)

Una vista materializada `geo.entidad_indexable(entidad_id, urn_canonico, lastmod, n_series)`
refrescada tras cada carga, o una tabla `meta.politica_indexado(esquema, exigir_serie,
exigir_frontera, prioridad)`. Aportaría un `lastmod` real (la última carga con dato de la
entidad), un criterio «no thin» (mínimo de series) y una política editable sin desplegar.

## Cómo se comprueba

- Tests (sin BD): `seoSitio`, `seoIndexable`, `seoMetadatos`, `seoCredito`, `seoFichaCarga`
  (licencias, dedupe, urn sin consulta), `seoRobots`, `seoSitemap`, `ResumenFicha` y los casos
  de `acceso.test.ts` (robots, sitemap y fichas pasan en producción sin credencial).
- Contra la BD de desarrollo, con un build de producción aparte:

  ```sh
  docker build -t datamaps-web:seo web
  docker run -d --name datamaps-web-seo --network datamaps_net --env-file .env \
    -e NODE_ENV=production -e SITE_URL=http://localhost:3006 --memory 640m \
    -p 127.0.0.1:3006:3000 datamaps-web:seo
  curl -si http://localhost:3006/explorador/entidad:iso_3166_1_alpha3:ESP   # 2 veces: MISS, HIT
  curl -s  http://localhost:3006/robots.txt ; curl -s http://localhost:3006/sitemap.xml
  ```

- Lighthouse SEO (≥ 90), sin instalar nada en el repo: un Chromium con
  `--remote-debugging-port=9222` (imagen `mcr.microsoft.com/playwright/python`) y, desde un
  contenedor `node:22-alpine` con `--network container:<el anterior>`,
  `npx lighthouse@12 <url> --port=9222 --only-categories=seo,performance`. Necesita `SITE_URL`
  puesta: sin ella la ficha es `noindex` y falla `is-crawlable`.

## Fase 3: imagen OpenGraph, datos estructurados, migas y 308

### Imagen OpenGraph (`/explorador/<urn canónico>/og.png`)

- Ruta `app/(es)/explorador/[urn]/og.png/route.tsx` (nodejs, `next/og` con la Geist que trae Next),
  no la convención `opengraph-image.tsx`: así la URL es nuestra y `generateMetadata` decide si se
  anuncia. Solo se anuncia con `SITE_URL` y para fichas de la política (`og:image` exige URL
  absoluta); entonces `twitter:card` es `summary_large_image`, y `summary` en los demás casos.
- 1200×630, oscura: marca, nombre, «nivel · padre», el contorno a la derecha y el pie
  «Límites: {crédito de la BD}». **No lleva valores de series**: la imagen no abre otra vía de
  licencias de datos. El nombre pasa por `textoRenderizable` (Geist no cubre griego, árabe ni CJK):
  si no queda casi nada pintable, se pinta el código.
- Contorno: `lib/seo/contorno.ts` (proyección equirrectangular con coseno de la latitud media,
  encuadre solo con polígonos ≥ 2 % del mayor para que Canarias no estire España, antimeridiano,
  huecos con `evenodd` y sin las rendijas < 0,2 %). La consulta (`lib/agentes/seoOg.ts`) simplifica
  en la BD con tolerancia de 1/400 de la diagonal.
- **Licencia del contorno: regla estricta.** `/api/geom` no consulta flags y la geometría no pasa
  por ninguna puerta, así que aquí se cierra: el contorno solo sale si la fuente de la frontera
  consta en `raw.raw_sources` con sus flags y `puedeServir` los deja pasar (`null` cierra; con
  `DATAMAPS_MONETIZA=1`, `comercial` también). Sin flags (las fuentes de `world.source`) la
  tarjeta sale sin contorno, con nombre y marca. Es una decisión de producto y cambiarla es una
  línea: `contornoServible` en `lib/agentes/seoOg.ts`. Con los datos de una BD de desarrollo,
  con contorno: España (IGN CNIG), las 20 CCAA, las 52 provincias y todos los
  municipios de la muestra; **sin contorno**: los otros 258 países (geoBoundaries, Natural Earth)
  y todas las polities históricas (OpenHistoricalMap). La cabecera `X-Og-Contorno: si|no` de cada
  imagen sirve para medir esa cobertura desde fuera. Se levanta dando flags a esas fuentes en
  `raw.raw_sources`, sin tocar código.
- Coste acotado: solo fichas de la política (el resto, 404); LRU de 300 PNG (6 h) y los pedidos
  simultáneos de la misma ficha comparten un render; semáforo de 2 renders a la vez, el resto
  recibe 503 con `Retry-After: 5`. `Cache-Control: public, max-age=3600, s-maxage=86400,
  stale-while-revalidate=604800`. `X-Og-Cache: HIT|MISS`.

### JSON-LD

`lib/seo/jsonld.ts` (`jsonLdFicha`), en un `<script type="application/ld+json">` de
`FichaSeoPagina`. La entrada es solo `FichaSeo`, o sea lo que ya pasó `decidirServicio` y lo que
el HTML enseña: no hace consultas y no puede publicar una serie que la ficha no muestre. Sin
`SITE_URL` o si la ficha no es indexable, no hay JSON-LD.

- `@graph` de tres nodos: **Place** (`Country` para `iso_3166_1_alpha3`, `AdministrativeArea` para
  CCAA, provincia y municipio, `Place` para polities históricas; el tipo es el campo `schemaOrg`
  de cada regla de `POLITICA_INDEXABLE`), con `identifier[]` por código, `containedInPlace` y
  `sameAs` a Wikidata si hay código `wikidata`; **Dataset** solo si hay datos (`variableMeasured`,
  `temporalCoverage`, `creator`, `license` con el texto verbatim de la BD, `creditText`,
  `isBasedOn[]` por fuente con `official_url`); y **BreadcrumbList**.
- `raw_sources` no guarda `license_url`: la licencia sale como `CreativeWork` con su nombre, sin URL.
- El serializador escapa `<`, `>` y `&`: un nombre con `</script>` no cierra la etiqueta.

### Migas visibles y cadena de ancestros

`FichaSeo.ancestros` (raíz primero; el último es `padre`) sube de padre en padre con `padreDe`
(`lib/agentes/facetas.ts`: la misma cartografía que el hijo, luego el que tiene código de la
política), con tope de 6 niveles y guarda de ciclos. `ResumenFicha` pinta «Inicio › … › ficha» en el
`nav`; el `BreadcrumbList` es esa misma cadena. Los ancestros que no están en la política (p. ej.
las regiones `un_m49`) salen enlazados igualmente, como fichas `noindex`.

### 308 de las formas no canónicas

`lib/seo/redireccion.ts` + `permanentRedirect` en `components/explorador/PaginaFicha.tsx`: un código
secundario (`entidad:iso_3166_1_alpha2:ES`) redirige al canónico por código con 308 antes de abrir
el `Suspense`. No redirige: `entidad:id:N` (es la forma de los enlaces internos del workbench con
`?anyo=`, y el redirect pierde el query; sigue siendo 200 con canonical), las fichas sin urn
canónico, los otros tipos de agente y los urn inexistentes. Next entrega el parámetro ya
normalizado, así que `%3A` frente a `:` es 200 en ambos casos (sin bucle). El query de las formas
redirigidas se pierde. Next emite la cabecera `Location` duplicada con el mismo valor en la
respuesta ISR del 308: es de Next, los clientes (curl, navegadores) la siguen sin problema.

### Canonical de `/`: no hecho (retirado a propósito)

Se probó (`generateMetadata` con `await connection()` para leer `SITE_URL` en runtime) y se
retiró: la portada pasa de estática (TTFB mediano de 3 ms, `s-maxage` de un año) a dinámica
(40 ms, `no-store`), y cada visita al workbench la paga por un canonical que solo ayuda a un
rastreador. Para ponerlo sin ese coste hay que emitirlo desde `proxy.ts` (cabecera `Link:
<…>; rel="canonical"`) o dar a la portada un layout dinámico propio; ambos tocan ficheros calientes.

### Cómo se comprueba la fase 3

Tests: `seoContorno`, `seoJsonld`, `seoRedireccion`, `seoOgCarga` (licencia del contorno, política,
memo, semáforo), `seoOgRoute` (con `next/og` simulado: el wasm no corre en vitest),
`seoMetadatos` (imagen y `summary_large_image`), `seoFichaCarga` (ancestros),
`ResumenFicha` (migas) y `acceso.test.ts` (`og.png` pasa sin credencial en producción).
Contra la BD de desarrollo, como en la fase 2 pero en `:3015` (`SITE_URL=http://localhost:3015`),
solo GET:

```sh
curl -s -o /tmp/x.png -w '%{http_code} %{size_download} %{time_total}\n' \
  http://localhost:3015/explorador/entidad:ine_provincia:28/og.png      # 200, ~70 KB; X-Og-Cache: HIT la segunda
curl -sI http://localhost:3015/explorador/entidad:iso_3166_1_alpha2:ES  # 308 y Location al canónico
```

Para validar el JSON-LD sin servicios externos: extraerlo con `sed`/`python3` y comprobar cada
`@type` y cada propiedad contra `https://schema.org/version/latest/schemaorg-current-https.jsonld`
(que exista y que admita el tipo del nodo en su dominio) en un `node:22-alpine` desechable. El Rich
Results Test de Google y `validator.schema.org` son en línea: quedan para el dominio público.

## Pendiente

Vecinos geográficos (`ST_Touches`), `hreflang` real con `/en/…` (el cuerpo ya es
`FichaSeoPagina({urn, locale})` y `lib/seo/textos.ts` usa claves `seo.*` con la firma de `t()`),
nombres por idioma (`geo.entidad_nombre`) y el canonical de `/` y de `/inicio` (ver arriba), con
su imagen OpenGraph: la portada no la anuncia porque `og:image` exige URL absoluta.
