# Modelo de datos

Histopos es una **base de datos de datos ligados a una ubicación y a un tiempo**. Todo
el modelo gira alrededor de una sola frase:

```
observación = indicador × ubicación × periodo × serie (fuente + licencia)
```

- **Indicador** — *qué* se mide (población, PIB, renta, deuda pública…). Catálogo
  estable e independiente de quién lo publique.
- **Ubicación** — *dónde*. Un código de una jerarquía territorial declarada **por dato**
  (país → CCAA → provincia → municipio → sección…), no hardcodeada.
- **Periodo** — *cuándo*. Año y, si aplica, periodo intra-anual y fecha.
- **Serie** — *de quién viene*: una fuente concreta publicando ese indicador a un nivel
  territorial concreto, con su licencia y atribución. Un mismo indicador puede venir de
  varias fuentes (población del INE y del FMI) y la app deja elegir cuál se usa.

Sobre esos cuatro ejes se apoyan los dominios especializados. El **electoral** es el más
rico (candidaturas, reparto de escaños, simulación) pero es *un dominio más*, no el
centro del modelo.

## Mapa de esquemas

| Esquema | Papel | Quién escribe |
|---|---|---|
| `geo` | Eje **ubicación**: jerarquía de niveles y geometrías administrativas de España. | ingesta |
| `world` | Eje **ubicación** a escala mundial: países, fronteras y regiones ADM1. | ingesta |
| `indicadores` | Eje **dato**: catálogo de indicadores, series por fuente y observaciones. | ingesta |
| `elections` | Dominio electoral: partidos, candidaturas, resultados, censo/participación. | ingesta (+ `/admin`) |
| `analysis` | Trabajo del usuario: vistas guardadas y escenarios versionables. | la app |
| `raw` | Evidencia inmutable de captura: fuentes, documentos, snapshots, licencias. | ingesta |
| `staging` | Propuestas de normalización antes de publicar a canónico. | ingesta |
| `hist` | Entidades históricas (polities, territorios, lindes por fecha) y las **relaciones entre agentes** (colonia, protectorado, alianza…), con fechas inciertas y afirmaciones con fuente. | ingesta |
| `public` | Grafo de entidades (`entities`, `relationships`) y `audit_log`. | triggers |

El esquema lo versiona el repo [histopos-ingest](https://github.com/jjenci/histopos-ingest)
(`db/migrations/`; la versión aplicada se mira con `SELECT version FROM schema_migrations`). La
app asume el esquema migrado y solo escribe lo que le deja su rol, `app_web`
([arquitectura.md](arquitectura.md)).

---

## 1. Eje ubicación — `geo`

### `geo.nivel` — la jerarquía es un dato

El catálogo de niveles es una tabla, no una constante del código. Añadir un nivel es
insertar una fila (y su tabla de geometrías), no tocar el frontend.

| Columna | Tipo | Notas |
|---|---|---|
| `key` | text PK | `nacion`, `ccaa`, `provincia`, `municipio`, `seccion`… |
| `depth` | smallint | orden de la escalera (más negativo = más agregado) |
| `entity_type` | text | tipo en el grafo `entities` |
| `label_sing` / `label_plur` | text | etiquetas de UI |
| `activo` | boolean | solo los activos se ofrecen en la app |
| `tiene_geom` | boolean | si el nivel se puede pintar en el mapa |

Estado actual:

| key | depth | activo | geom | Notas |
|---|---:|:--:|:--:|---|
| `supranacional` | −3 | ✗ | ✓ | scaffolding (UE, OCDE…) |
| `subregion` | −2 | ✓ | ✓ | las 23 subregiones ONU (M49), migración 055 |
| `nacion` | −1 | ✓ | ✓ | etiquetado **País/Países** en la UI; raíz de la escalera |
| `ccaa` | 0 | ✓ | ✓ | |
| `provincia` | 1 | ✓ | ✓ | circunscripción electoral |
| `municipio` | 2 | ✓ | ✓ | 8.119 |
| `seccion` | 3 | ✓ | ✓ | 36.446 secciones censales (INE 2023) |
| `mesa` | 4 | ✗ | ✗ | solo-dato: sin geometría, se ve en el Inspector |
| `barrio` | 6 | ✗ | ✓ | scaffolding |

**Las profundidades no son consecutivas** —no hay ningún 5— y **`depth` es UNIQUE**, así que
dos niveles no pueden compartirla. Las dos cosas importan al leer la jerarquía en el cliente:
el padre de un nivel es el inmediato por encima, no el de `depth - 1`, y un nivel que sea
HERMANO de otro (las divisiones de un país extranjero conviven con las comunidades bajo
«Países») **no cabe en esta tabla**: se inyecta en cliente. Ver §`adm1`, abajo.

Esta tabla no es el catálogo de niveles del cliente: la app lee los niveles de `/api/ubicaciones`
(los del mundo y la escalera de cada ámbito con cartografía propia, por su nivel del dato o su
profundidad). La leen la raíz de la jerarquía vieja (`jerarquiaVieja.ts`, para la ficha de los
agentes) y el catálogo de fronteras de un nivel de España (`/api/geom/fuentes`).

La **pertenencia** entre ubicaciones no vive en FKs rígidas sino en el grafo
(`relationships` con `rel_type='belongs_to'` y validez temporal), lo que permite que un
municipio cambie de provincia o una región de país sin reescribir la historia. Las aristas que
lee la app salen de `geo.ubicacion_nivel`, y la jerarquía del cliente, solo de `/api/ubicaciones`
(ver «Niveles por ámbito y cartografía», abajo).

### Tablas de geometría

Todas en SRID 4326 (lon/lat WGS84) y `MultiPolygon` para tolerar islas y enclaves;
índice GIST en `geom`, `entity_id uuid` al grafo y `deleted_at` para soft-delete.

| Tabla | Clave | Filas | Notas |
|---|---|---:|---|
| `geo.nacion` | `codigo_iso` char(2) | 1 | España; geometría = `ST_Union` de las CCAA; `/api/geom` no la lee |
| `geo.comunidad_autonoma` | `codigo` char(2) | 20 | 17 CCAA + Ceuta + Melilla + Gibraltar; `/api/geom` no la lee |
| `geo.provincia` | `codigo_ine` char(2) | 52 | + `escanos_congreso` (snapshot vigente); `/api/geom` no la lee: el cliente pide las provincias por el camino general, `ambito=<España>&nivel=2` |
| `geo.municipio` | `codigo_ine` char(5) | 8.119 | provincia(2) + municipio(3); `poblacion` nullable; `/api/geom` no la lee |
| `geo.seccion_censal` | `codigo` char(10) | 36.446 | seccionado INE, con vintage; `/api/geom` no la lee |
| `geo.mesa_electoral` | compuesta | 87.478 | sin geometría propia |
| `geo.supranacional`, `geo.barrio` | — | 0 | scaffolding |

### `world` — el mundo como nivel raíz

Dataset **independiente** del modelo español,
integrado en la migración 025, con el modelo particionado de la 054, y usado como nivel
raíz "Países" y como capa de contexto bajo cualquier vista.

| Tabla | Filas | Notas |
|---|---:|---|
| `world.country` | 249 | ISO 3166-1; `iso_a3` es la clave que casa con las observaciones a nivel `pais` |
| `world.country_boundary` | 198 | ADM0; columna generada STORED `geom_simple` (`ST_SimplifyPreserveTopology 0.05`); la web no la lee: el mapa mundial sale de `geo.frontera_resolucion` |
| `world.admin_area` | 7.753 | ADM1..ADM5 en una tabla (`level`); hoy sólo ADM1, de **dos** fuentes (CGAZ 3.224 · Natural Earth 4.529), 236 países. Lleva `parent_id` propio. Sustituye a `region`/`subregion` |
| `world.dataset_unit` | 3 | La partición `(fuente, país, nivel)`: licencia, `license_class`, atribución y estado de carga |
| `world.source` | 2 | procedencia (geoBoundaries CGAZ CC-BY 4.0; Natural Earth CC0) |

Los PAÍSES se nombran por su entidad (`id:N`) en el mapa, en el dato (cada fila indexada también
por la clave de su entidad) y en el escenario; su geometría llega por el camino general
(`/api/geom?nivel=0[&cartografia=…]`) y su ISO-3 queda como `codigo`/`esquema` de la feature, para
mostrarlo (ficha, Inspector, exportación) y para el color de atlas. España es un país más
(`id:281531`, un dato de la jerarquía, no un literal).

### Las divisiones de los países — niveles SERVIDOS, no del catálogo

Bajo «Países» cuelgan **dos** niveles: las comunidades autónomas, que son hijas de España y
de nadie más, y las divisiones internas de cualquier otro país. Las divisiones no son filas de
`geo.nivel` y no pueden serlo, por dos razones independientes:

1. `geo.nivel.depth` es **UNIQUE**, y el primer nivel de divisiones comparte profundidad con
   `ccaa` por ser su hermano.
2. **Qué es una «división» depende de la cartografía elegida**, que es un ajuste del usuario
   que viaja en la URL y en el escenario: el primer nivel de Francia son **13 regiones con
   CGAZ** y **101 departamentos con Natural Earth** (España: 19 comunidades frente a 52
   provincias; Reino Unido: 4 naciones frente a 232 unidades). Una fila de catálogo es una
   constante global; esto no lo es.

Son niveles **servidos**: `/api/ubicaciones` dice, para el país del drill (o, en el mapa
mundial, para el mundo) y la cartografía activa, qué niveles hay bajo él, con su clave (la
profundidad: `"1"`, `"2"`…), su etiqueta de `geo.nivel_local` («Regiones», «Departamentos»; solo
las curadas, las de filas sin fuente `fuente_id = ''`: las que copió la ingesta de una fuente
—«gbOpen», «State», «Arrondissement» igual en plural— salen null y el cliente pone la genérica
«División(es)», «División(es) de nivel k»; limpiarlas en la ingesta queda para otra fase), sus
unidades y su nivel del dato (un token
opaco, `adm1`…, con el que se piden sus valores). `useHierarchy` los cuelga de la raíz
(`conNivelesServidos`, `lib/core/hierarchy.ts`); `conNivelesDelMundo` no inyecta `adm1…adm5`:
renombra la nación a `pais`, estampa el `padre` explícito de cada nivel y su profundidad declarada
(la del país 0). Cada división se nombra por su entidad (`id:N`, la canónica de la 171), la misma en
cualquier cartografía, y su geometría llega por el camino general de `/api/geom`
(`lib/query/territorio/nivelServido.ts`); su dato se pide con `entidad=1` y casa por esa clave.
Un nivel con más unidades que el tope de una petición (el servidor contesta 400
`demasiadas_unidades` con su `n` y su `tope`: las 35.010 comunas de Francia) se pide **por padres**:
las unidades del primer nivel bajo el ámbito y, por cada una, el nivel bajo ella con su propia
entrada de caché, partiendo otra vez la rama que aún no quepa. Lo que no cabe ni así (más de
`VECES_TOPE_POR_PADRES` veces el tope: las 649.707 aldeas de la India) es un aviso en el mapa
(`NivelDemasiadoGrandeError`), no un error. Lo que
cuelga del ámbito saltándose su primer nivel no sale por padres: en Francia, 177 de las 35.010
(las comunas de la Metrópolis de Lyon, Guayana y Martinica, y las de los cantones de Guadalupe,
Mayotte y Reunión, que en gbOpen no tienen región): salen 34.833 de las 34.839 con contorno.
Servirlas pide que el servidor dé «el resto» de un nivel fuera de unas unidades.
El `ADM:<id>` y los `adm1…adm5` solo los leen los adaptadores del servidor
(`lib/core/divisionVieja.ts`). Consecuencia para quien lea la jerarquía: **`NivelDesc.padre`
manda sobre `depth`**, y `depth` solo decide cuando `padre` no está — tomando el nivel
inmediatamente por encima, no el de `depth - 1`.

### Niveles por ámbito y cartografía — `/api/ubicaciones`

La jerarquía general sobre el modelo único (migraciones 167-169 de la ingesta). El cliente compone
su jerarquía con el mundo y sus países (`?nivel=0`, que lleva además los ámbitos con cartografía
propia, `ambitosPropios`, de `geo.ambito_cartografia`), las subregiones (`?nivel=-1`) y la raíz del
ámbito que se mira (`?ambito=<ella>` y `?ambito=<ella>&nivel=2`, con su escalera nombrada por el
nivel del dato; `jerarquiaDeUbicaciones` en `web/lib/core/hierarchy.ts`). Las comunidades y su
nombre salen de `/api/ubicaciones?ambito=<España>` y sus provincias, de las aristas. Las
subregiones M49 se nombran por su clave, `id:N`, en el mapa, el dato y el escenario; su contorno es
`/api/geom?nivel=-1`, sus nombres en el idioma de `/api/ubicaciones?nivel=-1&lang=`, y sus países,
los que las aristas efectivas cuelgan de ellas y la cartografía dibuja. Un **nivel** es una profundidad declarada en una cartografía (país 0,
subregión −1, región −2, el primer nivel bajo el país 1), no un nombre: su etiqueta, su zoom y
su nivel del dato son filas de `geo.nivel_local` (catálogo `niveles_locales.csv` de la ingesta,
comando `niveles-load`). La cartografía de un ámbito la decide `geo.cartografia_de` (España solo
admite la del IGN). La jerarquía materializada vive en `geo.ubicacion_nivel`
(`niveles-refrescar`).

`GET /api/ubicaciones?ambito=<clave>&cartografia=<id>&asOf=<año|fecha>[&nivel=<profundidad>][&padre=<clave>][&lang=en]`
(`web/lib/territorios/ubicaciones.ts`):

- **Claves** (`web/lib/core/clave.ts`, la misma gramática que `geo.ubicacion_de` y
  `u=` de `/api/datos`): `id:N`, `<esquema>:<codigo>` (`iso_3166_1_alpha3:FRA`) o `nivel:codigo` de
  `indicadores.nivel_esquema` (`provincia:08`). La respuesta identifica siempre por `id:N`.
- **Respuesta**: `ambito` (`null` = el mundo) con su `bbox`; `cartografia: {id, conFecha}`;
  `niveles` (clave = la profundidad como texto, etiquetas, `nUnidades`, `conFrontera`,
  `areaKm2`, `zoomMin`, `nivelDato`, este último un token opaco con el que se piden sus
  valores); `ubicaciones` del nivel pedido (por defecto, el primero bajo el ámbito o bajo
  `padre`). Sin `ambito`, las raíces del mundo (las regiones de M49).
- **Código y esquema** de cada ubicación, regla de datos: (1) el esquema del nivel del dato de su
  nivel (`nivel_local.nivel_dato` → `nivel_esquema.esquema`: INE en el IGN, ISO-3 en los países,
  el id de `world.admin_area` en CGAZ y Natural Earth); (2) si no, un código **primario** de un
  esquema de `nivel_esquema`, por su prioridad (una CCAA tiene dos primarios, el de
  geoBoundaries y el del INE; sale el del INE); (3) si no, uno primario del esquema de una
  fuente de la cartografía o del esqueleto (`cartografia_fuente.fuente_id`: el shapeID de CGAZ,
  el M49); (4) si no, `null`.
- **Tope**: más de 20.000 unidades en la lista es un 413 con la cuenta (`n`, `tope`, `nivel`);
  se decide con el recuento del nivel antes de leerla. El cliente pide entonces por `padre`.
- **Caché** como la geometría (`public, max-age=3600, s-maxage=86400`, gzip y ETag).
  Sin las migraciones 167-169, 503 `esquema_pendiente`.
- **Idioma**: con `lang=en`, la etiqueta de un nivel por su texto en `meta.traduccion` (ámbito
  `nivel_local`) y el nombre como en el explorador (un país por su ISO-3, una región o subregión
  por su nombre, los topónimos tal cual).

**La geometría general — `/api/geom` (migración 170).** La ruta tiene un solo
camino, el general (`web/lib/core/peticionGeom.ts`): con `cartografia`, `ambito` o un `nivel` por su
profundidad; un `nivel` por nombre (`provincia`, `adm2`) o una petición sin ninguno de
los tres es un 400 que lo dice.
`GET /api/geom?ambito=<clave>&cartografia=<id>&nivel=<profundidad>[&padre=<clave>][&bbox=o,s,e,n][&asOf=…][&lang=en]`
(`web/lib/territorios/geometria.ts`) sirve las unidades de un nivel bajo el ámbito (o bajo
`padre`), las mismas que `/api/ubicaciones` con las mismas propiedades (`clave`, `nombre`,
`codigo`, `esquema`, `padre`, `nHijos`, `profundidad`), `id` = la entidad y su contorno, en una
`FeatureCollection` con `cartografia`, `nivel` y `tolerancia`. El contorno sale de
`geo.frontera_resolucion` por sus lectoras (`geo.puntos_resolucion`, `geo.geometria_resolucion`),
de la fuente de la cartografía cuyo rango cubre la profundidad (`geo.cartografia_fuente`; por
encima de todos los rangos, las de la cartografía y del esqueleto, la más cercana primero); una
pieza sale como `Polygon`. La **tolerancia** la decide `web/lib/core/resolucion.ts` (puro, también
para el cliente): `t = max(s/200, la resolución más fina cuya suma de vértices quepa en 120.000)`,
redondeada HACIA ARRIBA al catálogo `geo.resolucion` (`redondearArribaAlCatalogo`: la más fina de las
que no bajan de `t`), con `s = √(área / unidades)` del nivel bajo el ámbito (`geo.niveles_de`). Ojo:
`geo.resolucion_de` (170, SQL) redondea al revés, a la más gruesa que no pasa de la pedida; el camino
general no la llama, la llama por dentro `geo.geometria_resolucion`, y siempre con una tolerancia exacta
del catálogo, con la que las dos reglas coinciden (quien pase otra a la lectora, redondéela antes con
`redondearArribaAlCatalogo`). Con los datos de hoy da (comunidades
0,01, provincias 0,005, municipios de España 0,01, países 0,05, departamentos 0,005, secciones de
un bbox 0,0002; las secciones de una provincia caben a 0,0002). **Topes** (400 con la
cuenta): más de 20.000 unidades sin bbox; más vértices que el presupuesto aun a la más gruesa; un
bbox donde caben más de 20.000 unidades típicas del nivel o del que salen más. El bbox no se
normaliza: uno invertido, vacío o fuera del mundo es un 400 que lo dice. Una consulta que agota su
`statement_timeout` (o la BD sin conexión) es un 503 con `Retry-After` y `no-store`
(`web/lib/errorBd.ts`); una colección vacía va con `no-store` (un nivel que hoy no existe puede
existir tras un `niveles-refrescar`). Las cartografías
**con fecha** (OpenHistoricalMap y las de la 160) delegan en las funciones históricas,
solo los países del mundo y con año, y cada feature con entidad lleva su `id` y su `clave`. El
mismo módulo da el zoom de un nivel (`z = log2(23·360/(256·s))`, o `nivel_local.zoom_min`) y el
grosor de su frontera (`clamp(profundidad, 0, 4)`). Sin la 170, 503 `esquema_pendiente`.

**La jerarquía vieja, solo para lectores del servidor.** `web/lib/territorios/jerarquiaVieja.ts`
lee `geo.ubicacion_nivel` y da la raíz y los pasos de la escalera a los lectores que aún acotan por
nivel (la ficha de los agentes y el autocompletado de relaciones). Los niveles viejos no se
escriben: la raíz es el ámbito cuyos niveles del dato (`nivel_local.nivel_dato`) están en
`geo.nivel`, y ese cruce ancla la escalera en la profundidad declarada. Necesita `niveles-load`
(sin una raíz anclada, 503). La raíz y los pasos se guardan en el proceso 30 s
(`VIGENCIA_RAIZ_MS`): tras un `niveles-load` o un `niveles-refrescar`, hasta 30 s con los de antes;
un error o la falta de raíz no se guardan. El buscador lee la búsqueda general de
`/api/ubicaciones?q=` (el mundo y los ámbitos con cartografía propia, por la entidad canónica, con
el camino y la etiqueta del nivel de cada resultado).

**El contorno efectivo por entidad y cartografía.** `/api/geom/efectiva` (el contorno de una
ubicación del escenario con lo que pierde y lo que gana: `(base ∪ con) − sin`, unido y simplificado
en PostGIS) calcula por clave (`web/lib/territorios/contornoEfectivo.ts`):
`GET /api/geom/efectiva?ubicacion=<clave|VIR:id>[&cartografia=<id>][&nivel=<profundidad>][&sin=<clave,…>][&con=<clave,…>][&simplify=<t>]`.
Las claves se resuelven con `geo.ubicacion_de`, cada una por su unidad en la cartografía (la pedida o
la de la ubicación; si una pieza no está en la de la ubicación y todo está en la de la pieza, la de la
pieza; con fecha, 400) y su profundidad de `geo.ubicacion_nivel`: una pieza ha de estar en la
cartografía y por debajo de la ubicación (o de `nivel`, la profundidad declarada de una virtual). Sin
`simplify`, la tolerancia es la del nivel del dato de la ubicación (de una virtual, la de su profundidad
declarada); pedida, no baja de 0,01 si la ubicación o una pieza es de un nivel que la cartografía
declara para el mundo en el país o en su primer nivel (`geo.niveles_de` sin ámbito). El cliente
(`useContornoEfectivo`) no la manda. La
geometría es la de trabajo de `geo.entidad_frontera` (`coalesce(geom_simple, geom)`, la que mide
`area_km2`) de la fuente de cada profundidad (`fuentesDeNivel`): la cruda en España y la
materializada en el mundo. No `geo.frontera_resolucion`:
simplificar cada pieza antes de unir cambia el resultado (en 7 de los 11 contornos dorados). Un
`nivel` por nombre es un 400. No lee las tablas por nivel (`geo.nacion`,
`geo.comunidad_autonoma`, `geo.provincia`, `geo.municipio`, `geo.seccion_censal`,
`world.country_boundary`, `world.subregion_boundary`, `world.admin_area`). Sin la 167-169, 503.

**La entidad en el dato.** Con `entidad=1`, cada fila de `/api/indicadores` lleva además
`entidad_id`, la entidad de su ubicación: la de la observación (`observacion.entidad_id`; en las
divisiones, la del dato y no la del polígono de la cartografía) y, en lo reconstruido por
`completar=1`, la del código en el esquema del nivel. Es como la nombra el mapa.

**El autocompletado por la escalera de la BD.** `completar=1` de `/api/indicadores`
(`getObservacionesRollup`) sube por la escalera de cada ámbito que
declara su cartografía (`geo.ambito_cartografia`, la de defecto; hoy España con `ign_es`), cuyos
peldaños son los niveles con `nivel_local.nivel_dato` contiguos desde el primero
(`web/lib/territorios/escaleraDato.ts`). Cada observación sube por su `entidad_id` y las aristas de
`geo.ubicacion_nivel` (hoy, con el padre en el peldaño de encima); el peldaño 0 es el ámbito, con
los niveles del dato que lo nombran y no son de ningún `nivel_local` (`nacional`, no `pais`); el
código de lo reconstruido es el de su entidad en el esquema del nivel pedido. Del ámbito cuelgan las
unidades de su primer peldaño con miembros del segundo (la comunidad
«20» del IGN, sin provincias, no cuenta). Las sumas y la salida van en orden fijo (lo observado y luego lo
reconstruido, cada parte por código): la misma petición da el mismo cuerpo, hasta el
último dígito de cada `float8`, y la misma ETag. Si la BD declara niveles del dato pero no sale
ninguna escalera (falta la fila de `geo.ambito_cartografia`), `completar=1` es un 503
`escalera_no_disponible`, no un 200 sin reconstruir. Países, divisiones del mapa mundial y subregiones no tienen
escalera y siguen sin autocompletarse en el servidor; dar escalera a otro país es una fila de
`geo.ambito_cartografia` y sus `nivel_dato`. Si una consulta agota su `statement_timeout` o la BD
no contesta, la ruta da 503 con `Retry-After` (`web/lib/errorBd.ts`), nunca una parte del resultado; y sin
los metadatos del dato (la BD no ha contestado nunca desde que arrancó el servidor), también 503.

### Asentamientos — el mapa por puntos

Los asentamientos (ciudades, núcleos, lugares antiguos) son entidades del modelo único
(`geo.entidad`, `tipo = 'asentamiento'`), con su punto en `geo.entidad_frontera` (un `POINT`
**por fuente**). Migraciones 109-110 del repo de ingesta.

| Tabla / vista | Qué guarda |
|---|---|
| `geo.entidad_poblacion` | Nomenclátor del IGN tal cual (145.818 filas; 107 lo declara) |
| `geo.asentamiento` | Atributos del punto: `clase`, `poblacion_ref`, `dibujable`, vigencia cierta, `fuente_fechas` |
| `geo.entidad_nombre` | Nombres con idioma y **vigencia** (Bizancio, Constantinopla, Estambul) |
| `geo.entidad_codigo` esquema `asentamiento` | Referencia canónica **inmutable** `<esquema>:<codigo>` (convención de la 111 de OHM): `ine_entidad_poblacion:28079000101`, `wikidata:Q220`, `pleiades:423025`, `ohm_node:…` |
| `geo.asentamiento_mapa` (matview) | Una fila por punto dibujable, ya resuelta: punto elegido entre fuentes, `rango` (zoom mínimo), `inicio_conocido` y los códigos de sus contenedores (`a_municipio`, `a_provincia`, `a_ccaa`, `a_pais`) |

- **Fuentes**: Nomenclátor del IGN (España de hoy), Wikidata (ciudades del mundo, CC0),
  Pleiades (mundo antiguo, CC-BY) y OpenHistoricalMap (CC0). `ingest-asentamientos
  --fuente wikidata|pleiades|ohm`, en ese orden: Wikidata es quien enlaza las otras (P1584,
  P772). Un lugar se **casa** antes de crearse (QID, id de Pleiades, código INE, nombre y
  distancia), así que una ciudad es una entidad aunque la den cuatro fuentes.
- **Fechas**: `geo.entidad.vigencia` es la existencia posible; la pone la fuente con más
  autoridad que las tenga (Pleiades > Wikidata > OHM). Los años antes de Cristo viajan como
  texto `0753-04-21 BC`; nada anterior al 4700 a. C.
- **Sin fecha de fundación** la vigencia empieza en −∞ y casaría con cualquier año: la app
  solo los dibuja desde 1900 (`ANIO_DESDE_SIN_FECHA`). Es una convención declarada.
- **Duplicados del Nomenclátor**: el NGMEP repite cada lugar como municipio, entidad
  singular y núcleo. Se dibujan las hojas (`dibujable`); quedan unos 79.000 puntos en España.
- **Refresco**: `geo.refrescar_asentamientos()` tras cada carga (los comandos ya lo llaman).

---

## 2. Eje tiempo

No hay una tabla de tiempo: el tiempo viaja **dentro del dato**.

- `indicadores.observacion` lleva `anyo` (smallint), `periodo` (texto tal como lo publica
  la fuente), `periodo_codigo` y `fecha` opcional. Rango actual en BD: **1950-2031**
  (el FMI publica proyecciones).
- `elections.eleccion.fecha` sitúa cada elección en la línea temporal (10 generales,
  1996-2023).
- Las entidades y relaciones que cambian con el tiempo llevan validez explícita:
  `relationships.valid_from/valid_to`, `elections.partido_historia`,
  `elections.escanos_circunscripcion`, `elections.espectro`.
- Lo histórico (`hist.*`) no tiene una fecha sino **cuatro**: inicio más temprano y más
  tardío, fin más temprano y más tardío. De ahí salen dos rangos, `possible` (pudo estar
  vigente) y `certain` (lo estuvo seguro), y cada consulta elige cuál pregunta.

La UI expone el tiempo como una línea única: elecciones cuando el dato activo es
electoral, años cuando es un indicador.

---

## 3. Eje dato — `indicadores`

Tres tablas, y la regla de que **no hay dato sin serie ni serie sin licencia**.

### `indicadores.indicador` — el catálogo (qué se mide)

| Columna | Tipo | Notas |
|---|---|---|
| `codigo` | text PK | `poblacion`, `pib`, `renta`, `deuda_publica_bruta`… |
| `nombre` | text | etiqueta de UI |
| `unidad_defecto` | text | `personas`, `€`, `% del PIB`, `índice`… |
| `descripcion` | text | |

29 indicadores hoy: población y renta de los hogares; PIB, PIB per cápita y sus variantes
PPA; índice de volumen del PIB; IPC; paro EPA; deuda pública bruta y neta, deuda del
gobierno central, del sector público, de hogares y de empresas no financieras; ingresos y
gasto públicos; saldo fiscal, primario y ajustados al ciclo.

### `indicadores.fuente_serie` — la serie (quién lo publica y con qué licencia)

| Columna | Tipo | Notas |
|---|---|---|
| `id` | bigserial PK | |
| `source_id` | text FK | → `raw.raw_sources.source_id` |
| `serie_externa` | text | identificador en la fuente; UNIQUE con `source_id` |
| `indicador` | text FK | → `indicador.codigo` |
| `nombre`, `unidad`, `periodicidad` | text | tal como los da la fuente |
| `nivel` | text | `pais` / `nacional` / `ccaa` / `provincia` / `municipio` |
| `licencia` | text NOT NULL | **CHECK**: no vacía ni "pendiente/unknown/desconocida" |
| `atribucion`, `atribucion_requerida` | text / bool | viaja hasta la UI |
| `metadata` | jsonb | variantes de la fuente (sexo, tipo de dato…) |

> **Desactualizado.** El recuento que había aquí (52.408 series en 4 fuentes: INE y
> tres del FMI) es anterior a Eurostat, Banco Mundial y el resto: el catálogo
> (`indicadores.dataset`) tiene hoy del orden de 20 datasets. La cifra exacta no se ha
> vuelto a contar para este documento; sale de
> `SELECT count(*) FROM indicadores.dataset`.

Una fuente cubre unos niveles concretos; elegir una que no cubre el nivel activo deja el
dato vacío (la UI muestra los niveles en la etiqueta). Los solapes reales —dos fuentes
para el mismo indicador y nivel— son INE↔Eurostat a nivel provincia (población) y
Eurostat↔Banco Mundial↔FMI a nivel país (`gini`, `deuda_publica_bruta`); el INE y el FMI
nunca coinciden en un nivel.

La **unidad** la fija la expresión (`fuente_serie.dimensiones`), no el proveedor: la
población total va en personas sea quien sea quien la publique, y la per cápita en otra
unidad. Qué expresión publica cada edición, a qué nivel y en qué años lo dice la cobertura
del catálogo (`IndicadorDisponible.cobertura`, migración 106); lo único que añade el
catálogo de la web por fuente es la UNIDAD de cada expresión (`IndicadorFuente.expresiones`,
clave = `claveEfectiva` del cliente), que la cobertura no lleva.

Los **textos de una expresión** salen del vocabulario (`indicadores.dimension`:
`nombre`, `ausencia_abrev`, `orden`; `indicadores.dimension_valor`: `nombre` = opción del
selector, `abrev` = fragmento del rótulo, `orden`; migración 145). `/api/indicadores`
devuelve ese vocabulario junto al catálogo y `lib/core/rotuloExpresion.ts` arma el rótulo
con TODAS las claves de la expresión, en el orden del vocabulario: una clave que este no
conozca sale cruda al final, nunca se omite. Antes había una copia del diccionario en
`lib/queries.ts` y cada eje nuevo (`metodo`, `referencia`) desaparecía del rótulo hasta
que alguien la tocaba.

### `indicadores.observacion` — el dato

| Columna | Tipo | Notas |
|---|---|---|
| `serie_id` | bigint FK | → `fuente_serie.id` ON DELETE CASCADE |
| `nivel` | text | CHECK `nacional｜ccaa｜provincia｜municipio｜pais` |
| `codigo_ine` | text | código de la ubicación (ISO-3 a nivel país); NULL solo si `nivel='nacional'` |
| `periodo`, `anyo`, `periodo_codigo`, `fecha` | | el eje tiempo |
| `valor` | double precision | |
| `tipo_dato` | text | definitivo / provisional / avance |
| `snapshot_id` | uuid NOT NULL | → `raw.raw_snapshots`: **trazabilidad obligatoria** |
| `run_id` | uuid | → `staging.normalization_runs` |

UNIQUE `(serie_id, nivel, codigo_ine, periodo)` NULLS NOT DISTINCT → la ingesta es
idempotente. Índice `(nivel, codigo_ine, periodo)` para la consulta que hace el mapa.
**554.155 observaciones** hoy. Vista `indicadores.v_observacion` con licencia y
atribución ya resueltas para la web.

### Referencia territorial y series repartidas (143)

Un dato a nivel `pais` describe, salvo que la serie diga otra cosa, las **fronteras
actuales** del país: es lo que publican Maddison, el Banco Mundial o el FMI aunque la
cifra sea del año 1500. Esa referencia es un eje más de la expresión, `referencia`
(ausente = `actual`; `epoca` = las fronteras del agente en la fecha del dato; `agente` =
dato institucional sin geometría, que nunca se reparte). La lista de agentes que
formaban un país en un año no se mantiene a mano: sale de la geometría.

La ingesta materializa **series repartidas** (`fuente_serie.calculo = 'repartido'`,
`referencia=epoca`, observaciones con `codigo_ine = 'entidad:id:N'`): el valor de cada
país actual se prorratea a las polities vigentes ese año con los pesos de
`hist.v_reparto_peso` (método `area`: área exclusiva de la linde dentro del país, sobre
tierra firme, resolviendo los solapes de OHM a favor de la linde más pequeña). Desde la
149 una serie puede declarar un **proxy** (`catalogs/hist_reparto_proxies.csv` de la
ingesta): dentro del país, el valor se prorratea en proporción a otra serie que sí tiene
dato por destino (la población de 2014 de Eurostat por provincia) y lee sus pesos de
`hist.reparto_peso_de(<clave>)`; los destinos sin proxy conservan su peso de área (`mixto`).
`manual` llega en una fase posterior. Solo se reparten magnitudes extensivas; el per
cápita es el cociente de las dos repartidas. Cada valor lleva su procedencia en
`indicadores.observacion_reparto` (método, cobertura = fracción del territorio de la
polity cubierta por países con dato, orígenes con su peso y su método, y `proxy`:
`{clave, rotulo, periodo, source_id, imputacion?}`), que la web enseña como «≈ Repartido»,
como lo reconstruido (sin trama en el mapa). La ficha nombra el proxy («Repartido por población
de 2014 (Eurostat) desde 1 país actual…», «…, con 3 provincias estimadas por densidad
media»). La app lee `proxy` con `to_jsonb(r) -> 'proxy'`: una BD sin la 149 da `NULL` y la
ficha dice lo de siempre.

El mismo algoritmo (`pesos_proxy`, `elige_periodo`) está portado a la app en
`web/lib/core/repartoProxy.ts` para **aproximar en el escenario** el dato de una pieza que
cambia de país (ver `docs/ux-workbench.md`, «Reasignar ubicaciones»). Las dos copias se
atan con casos dorados: `web/lib/__tests__/fixtures/reparto_proxy_casos.json` es idéntico
a `ingest/tests/fixtures/reparto_proxy_casos.json` de la ingesta, y las dos suites lo
recorren (`INGEST_FIXTURE=<ruta>` compara las copias desde la app).

En el mapa histórico la app pide `referencia=epoca` para los indicadores (lo pone en el
dato activo, así que el Gestor lo muestra y se puede volver a «fronteras actuales»); si
el indicador no tiene serie repartida, el servidor sirve las fronteras actuales y lo
declara en `resolucion.referencia`. Las features históricas se casan por `entidad_id`
(`entidad:id:N`) además de por ISO-3.

### Agregación por tipo de magnitud

Al subir por la jerarquía de ubicaciones no todo se suma. La configuración canónica vive
en el frontend (`web/lib/core/indicadores.ts`, `INDICADOR_AGG`):

- **Extensivos** (población, PIB, deuda en €…) → **suman**.
- **Intensivos** (per cápita, tasas, índices) → **media ponderada por población**
  (`Σ(valor·peso)/Σpeso`, con reserva a media simple si falta el peso).

---

## 4. Procedencia y licencia — `raw` y `staging`

Base para una recogida autónoma pero auditable. No sustituyen a las tablas canónicas:
guardan fuentes, documentos, snapshots y evidencia de licencia.

| Tabla | Uso |
|---|---|
| `raw.raw_sources` | Catálogo de fuentes con URL oficial, licencia, método de acceso, prioridad y estado (`candidate`/`active`/`paused`/`retired`). 22 fuentes registradas. |
| `raw.raw_documents` | Recurso concreto observado dentro de una fuente. |
| `raw.raw_snapshots` | Captura versionada: hash SHA-256, tamaño, URI, agente, parser/modelo/prompt y cabeceras. |
| `raw.raw_license_evidence` | Evidencia textual y URL de la licencia capturada. |
| `staging.normalization_runs` | Ejecución reproducible de parser/agente: snapshot de entrada, versiones, hashes, validaciones y decisión. |
| `staging.normalization_artifacts` | Mappings, propuestas de esquema, filas parseadas, informes de validación. |
| `staging.normalized_records` | Registros normalizados propuestos, con enlace a fuente, snapshot y run. |
| `staging.unmapped_raw_records` | Lo que no se pudo normalizar, con motivo y puntero al origen. |

Reglas operativas: una fuente `active` no puede tener licencia vacía o desconocida; los
agentes de IA escriben en `staging` y la publicación a canónico pasa por validación. El
detalle está en `docs/arquitectura-ingesta-normalizacion.md` del repo de ingesta.

---

## 5. Grafo de entidades — `public`

Toda entidad de dominio se registra en `entities` (UUID PK) y puede participar en
`relationships` para expresar relaciones genéricas con historial temporal. Hoy solo hay
pertenencia territorial (`belongs_to`); las relaciones **políticas** entre agentes
(colonias, vasallajes, alianzas…) no viven aquí sino en `hist.relation` (ver 5.1), porque
necesitan fechas inciertas y fuente por afirmación, que `relationships` no tiene. Las tablas tipadas conservan sus PKs originales y se enlazan con
una columna `entity_id uuid NOT NULL`; el trigger `entities_auto_register` crea la fila
automáticamente en cada INSERT.

### `entities`
| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `entity_type` | text | `nacion`/`ca`/`provincia`/`municipio`/`seccion`/`partido`/`eleccion`/`saved_view`/`escenario`… |
| `created_at`, `deleted_at` | timestamptz | NULL = vigente |

678.650 entidades registradas hoy.

### `relationships`
| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `from_entity_id` / `to_entity_id` | uuid FK | → `entities.id` |
| `rel_type` | text | clave de `meta.tipo_relacion`; con datos, solo `belongs_to` |
| `valid_from` / `valid_to` | date | NULL = vigente |
| `metadata` | jsonb | |

### `audit_log` (particionada por año)
Registra INSERT/UPDATE/DELETE en tablas canónicas: `table_name`, `operation` (`I`/`U`/`D`),
`entity_id`, `changed_by`, `changed_at` (clave de partición) y `old_data`/`new_data` jsonb.

Principios transversales: **soft delete** (`deleted_at`, nada se borra físicamente),
**datos temporales** con validez explícita y **particionamiento** de las tablas de
volumen.

### 5.1 Relaciones entre agentes — `hist.relation`

Una relación política entre dos entidades —España **tiene por colonia a** Cuba hasta
1898, Francia **es miembro de** la OTAN desde 1949— es una fila de `hist.relation`
(migración 107 de la ingesta), con la misma forma que `hist.succession`:

| Columna | Tipo | Notas |
|---|---|---|
| `subject_id` / `object_id` | uuid FK | → `entities.id`; siempre *subordinado → principal* (la colonia es el sujeto) |
| `relation_type` | text | clave de `hist.vocab` (`kind='relation_type'`) |
| `start_earliest`…`end_latest` | date | las cuatro fechas; `possible` y `certain` son columnas generadas |
| `precision` | text | `day` / `month` / `year` / … |
| `attrs` | jsonb | p. ej. la organización de una alianza |
| `assertion_id` | uuid FK | → `hist.assertion`: quién lo afirma (fuente, licencia, confianza) |

El **vocabulario** está en `hist.vocab`, con la lectura en los dos sentidos
(`label` / `label_inversa`): `colony_of`, `dependency_of`, `protectorate_of`,
`vassal_of`, `tributary_to`, `client_of`, `member_of`, y dos **simétricas**
(`personal_union_with`, `allied_with`), que se guardan una vez y se leen desde las dos
puntas. `hist.tie` se queda con lo territorial (`sovereign_of`, `controls`…): las claves
de dependencia que tenía nunca se usaron y están desactivadas.

Lo que lee la app:

- **`hist.v_relation`**: la interpretación por defecto, con fuente, licencia y
  confianza de cada afirmación; las simétricas salen dos veces (`direccion`
  `directa` / `inversa`).
- **`geo.v_entidad_relacion`**: la misma relación proyectada al modelo único
  (`geo.entidad`), una fila por cada punta, ya orientada (`direccion`
  `saliente`/`entrante`) y con su `etiqueta` en ese sentido. Es lo único que lee el
  explorador de agentes (faceta *Relaciones*, ids `h:<uuid>`). Las polities que viven
  dentro de la entidad de un país actual (España y sus reinos) se resuelven por su
  código `hist_polity`.
- **`hist.principal_en(entidad, fecha)`**: de quién dependía una entidad ese día,
  subiendo la cadena (colonia de un protectorado de…) hasta el soberano último, con tope
  de profundidad y guarda de ciclos. La usa el mapa histórico para pintar cada colonia
  con el color de su metrópoli y la ficha histórica del Inspector.

**Gobiernos y partidos (migraciones 151-153).** El partido del gobernante es otro
hecho con su fuente y sus fechas, no una columna del mandato: `hist.party` (el partido como
agente, QID, sigla, color P465 y, si se puede, casado con el `elections.partido` que es),
`hist.affiliation` (persona → partido, P102 con calificadores), `hist.party_position`
(P1387 traducida a las ocho claves de `hist.posicion_politica`, eje -3..3) y
`hist.party_ideology`. `hist.tenure` admite también mandatos subnacionales (presidentes de
CCAA, gobernadores de EE. UU.) con `polity_id` = el `entity_id` de su `geo.entidad`, y
`hist.v_mandato` aplica que lo editorial prevalece. Lo que lee la app:

- **`hist.gobiernos_en(entidades[], fecha, subir)`**: quién gobierna cada `geo.entidad` en
  una fecha, con partido, sigla, color, posición y bloque; con `subir`, la unidad sin
  mandato propio toma el de la que la contiene (`entidad_origen_id`). Hoy la lee
  `hist.gobierno_celdas` (188), que sirve la medida `gobierno` de `/api/datos` y pinta la lente
  «Gobierno» del mapa (`docs/ux-workbench.md`).
- **`hist.partido_de(persona, fecha, mandato)`**: el partido de una persona en una fecha
  (editorial > calificador del mandato > P102 fechado > el único sin fecha). La faceta
  `cronologia` de la ficha de agentes en una fecha (`/api/agentes/<urn>/cronologia?asOf=`) lo
  añade a cada mandato.

La app tolera una BD sin estas migraciones (`lib/esquemaOpcional.ts`): solo se traga el
42883/42P01 de esos objetos, y la lente y la ficha dicen que faltan.

**Fuentes y licencias**: Wikidata (CC0-1.0; ≈890 relaciones) y un catálogo editorial
propio (≈35, licencia `editorial`) para lo que ninguna fuente fecha bien. Los indicios
de OpenHistoricalMap (contención de polígonos) se cargan como afirmación aparte y
dudosa, **fuera** de la interpretación por defecto. Bases como COW o ATOP no entran
hasta pasar la evaluación de licencias.

---

## 6. Análisis del usuario — `analysis`

Es lo único que escribe la app.

### `analysis.saved_view`
| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `entity_id` | uuid UNIQUE | trigger `entities_auto_register('saved_view')` |
| `kind` | text | CHECK `query｜group｜metric｜frontera` |
| `label` | text | |
| `payload` | jsonb | forma propia de cada `kind` |
| `created_at`/`updated_at`/`deleted_at` | timestamptz | soft-delete |

`query` = consulta del motor; `group` = grupo de ubicaciones; `metric` = métrica derivada
(Δ, ratio); `frontera` = configuración de niveles mixtos del mapa. El kind `scenario`
existió hasta la migración 034 y se migró a las tablas de escenario.

**El payload de `group` lleva `miembros: {nivel, codigo}[]` Y un `codigos: string[]` plano.**
Los miembros son la fuente de verdad —un grupo puede mezclar niveles, y el código «09» es
Burgos o Cataluña según el suyo—. El plano es un espejo derivado que se sigue escribiendo a
propósito: es lo que deja legible un grupo guardado hoy para un build anterior al Bloque 2.
Al leer, `readAmbitoPayload` (`lib/core/ambito.ts`) tolera las dos formas, y hace falta: hay
grupos guardados que sólo traen `codigos`, de antes del schema 7 del escenario. **Nada de
esto vive ya en memoria**: el `SelectionGroup` de la app es sólo sus miembros.

### `analysis.escenario` + `analysis.escenario_version`
Un escenario es el **workspace completo versionable**: cabecera mutable (`escenario`,
soft-delete, registrada en el grafo) + snapshots jsonb inmutables numerados
(`escenario_version`, PK `(escenario_id, numero)`).

El `payload` (schema 1) serializa **por valor** todo el análisis: vista, grupos de
ubicaciones, grupos de datos/consultas, clasificaciones propias del usuario (las del
sistema no viajan) y simulaciones conservando los ids, de modo que el árbol de derivación
sobrevive al guardar/cargar.

---

## 7. Dominio electoral — `elections`

Modelo especializado sobre los mismos ejes de ubicación y tiempo. Es el dataset más
detallado del almacén (baja hasta la mesa electoral) y el único con simulación.

### `elections.eleccion`
`id` text PK (slug `generales-2023-07-23`, `de-bundestag-2025-02-23`), `tipo`, `fecha`,
`denominacion`, `entity_id`, `deleted_at`, `source_id` (crédito), y desde la 117
`jurisdiccion_id`, `escanos_totales`, `vueltas` y `parlgov_election_id` (informativo, sin
FK). 10 elecciones españolas cargadas (1996-2023), todas `ES-CD`.

### `elections.partido` y su normalización
Catálogo canónico compartido entre elecciones: `sigla` única **por jurisdicción**
(índice `(sigla, COALESCE(jurisdiccion_id,''))`, 117; `NULL` = el catálogo español),
`nombre`, `color_hex`, `entity_id`, `deleted_at`, `parlgov_party_id`, `wikidata`. El
historial de nombre y color lo mantiene el trigger `trg_partido_historia` en
`elections.partido_historia` (`valid_from`/`valid_to`).

El catálogo se ingirió sin consolidar (PP / P.P. / "Partido Popular"). La migración 016
añadió una capa de normalización **aditiva y reversible**:

- **`raw.partido`**: snapshot inmutable del catálogo literal.
- **`elections.fam_sigla(text)`**: reduce una sigla a su clave de familia (puerto SQL de
  `web/lib/clasificacion/normalize.ts`).
- **`elections.partido.canonico_id`**: cada fila apunta al representante de su familia
  (color real → más votos → menor id).
- **`elections.partido_alias`** (vista): canónico ↔ cada (sigla, nombre) literal.
- **`elections.v_resultado_provincia` / `v_resultado_municipio`** (vistas): resultados
  agregados por partido canónico. **Son las que lee la app**, por eso el frontend recibe
  siglas canónicas (2008 → PSOE/PP, no P.S.O.E./P.P.).

Invariante verificado: `SUM(votos)`/`SUM(escaños)` por elección coincide exactamente entre
la tabla bruta y la vista canónica — solo se reetiqueta y agrega.

### `elections.candidatura`
Cómo se presenta un partido en una elección y ámbito (absorbe coaliciones y federaciones):
`eleccion_id`, `partido_id`, `ambito_tipo` (`nacional`/`provincia`/`ca`), `ambito_ref_id`,
`sigla_local`. UNIQUE `(eleccion_id, partido_id, ambito_tipo, ambito_ref_id)` **más** un
índice único parcial para `ambito_ref_id IS NULL` (en SQL `NULL ≠ NULL`, la UNIQUE
ordinaria no detectaría duplicados nacionales).

### Resultados
| Tabla | PK | Filas | Notas |
|---|---|---:|---|
| `elections.resultado_provincia` | `(eleccion, provincia, candidatura)` | 6.791 | incluye `escanos` |
| `elections.resultado_municipio` | `(eleccion, municipio, candidatura)` | 1.085.673 | particionada LIST por `eleccion_id`; `add_eleccion_partition()` |
| `elections.resultado_mesa` | `(eleccion, mesa, candidatura)` | 8.324.107 | particionada; vista `v_resultado_seccion` agrega a sección |
| `elections.censo_participacion` | `(eleccion, ámbito)` | 81.554 | censo, votantes, válidos, blancos, nulos; FKs tipadas `provincia_id`/`municipio_id` con CHECK de exclusividad |
| `elections.censo_mesa` | | | particionada; vista `v_censo_seccion` |

Reconciliación verificada mesa ↔ municipio ↔ provincia en las 10 elecciones.

### Elecciones genéricas — `jurisdiccion`, `circunscripcion`, `resultado` (117-119)

Las tablas de arriba son España-céntricas (`geo.provincia`, `codigo_ine`). Para un segundo
país entra el modelo `jurisdicción × elección × circunscripción` de la Fase 4 del plan
«Ubicación única», sobre el modelo único de entidades (080):

- **`elections.jurisdiccion`**: quién convoca — `entidad_id` (país), `camara`, `sistema`
  (`lista_pr`/`fptp`/`irv`/`stv`/`mmp`/`dos_vueltas`/`mixto`). Seis sembradas: `ES-CD`,
  `DE-BT`, `FR-AN`, `IT-CD`, `PT-AR`, `CZ-PS`.
- **`elections.circunscripcion`** `(eleccion_id, entidad_id, tier)`: cualquier entidad
  con magnitud (`escanos`). `tier` 1 = el distrito que elige (Wahlkreis, circonscription,
  collegio uninominale, distrito, kraj); 2 = nivel de lista de los sistemas mixtos (Land,
  collegio plurinominale). `esquema` = el esquema de `geo.entidad_codigo` con que se cargó
  (`de_wahlkreis_2025`, `fr_circo_2012`, `pt_circulo`…): es como la app saca el código.
  Las circunscripciones que ya son entidades (distritos PT, kraje CZ, Länder DE, por
  `iso_3166_2`) se reutilizan; las demás se crean con
  `origen_modelo='elections.circunscripcion'` y frontera en `geo.entidad_frontera`.
- **`elections.resultado`**: UNA tabla particionada por elección
  (`add_resultado_partition()`), PK `(eleccion, entidad, candidatura, vuelta, tier)`, con
  `vuelta` (Francia), `tier` y `preferencia` (STV/IRV, aún sin escribir) desde el primer día.
- **Vistas**: `v_resultado` (genérica, por partido canónico) y
  **`v_resultado_circunscripcion`**, la lectura por circunscripción
  para cualquier país: la tabla genérica **más España por vista** desde
  `v_resultado_provincia` (patrón *strangler*: España no se copia). `v_eleccion_parlgov`
  contrasta escaños nacionales con ParlGov donde existan las `*_mundo`.
- **`elections.jurisdiccion_fuente`** (119): el índice de procedencia — 1.552 enlaces a las
  fuentes primarias (resultados, circunscripciones, fronteras, contrastes) de 68
  jurisdicciones, parseado de la página *about/sources* de Poliwave. Solo enlaces: nada se
  descarga de poliwave.com (web tras Cloudflare, derechos reservados); la fuente
  `poliwave_sources_index` lo acredita como índice y `source_id` apunta a la fuente propia
  cuando un enlace se adoptó. `/api/procedencia?kind=electoral` devuelve ese `indice` junto
  a la fuente primaria para las elecciones de fuera de España.

Diferido a propósito (anotado en la cabecera de la 117): censo/participación por
circunscripción, candidatos y voto preferencial, unificación de siglas entre años
(`canonico_id`), y el movimiento de los datos españoles a `resultado`.

### Reparto de escaños y bloques
- `elections.escanos_circunscripcion`: historial del reparto LOREG
  (`provincia_id`, `eleccion_tipo`, `valid_from`/`valid_to`, `escanos`). Vista
  `escanos_vigentes`.
- `elections.bloque` + `elections.espectro`: clasificación ideológica "del sistema" con
  validez temporal (fuente canónica en código: `web/lib/clasificacion/sistema.ts`,
  revisada en la migración 024).

---

## 8. Volúmenes actuales

| | Filas |
|---|---:|
| `indicadores.observacion` | 554.155 |
| `indicadores.fuente_serie` | 52.408 |
| `indicadores.indicador` | 29 |
| `raw.raw_sources` | 22 |
| `elections.resultado_mesa` | 8.324.107 |
| `elections.resultado_municipio` | 1.085.673 |
| `elections.resultado_provincia` | 6.791 |
| `elections.censo_participacion` | 81.554 |
| `elections.partido` / `candidatura` | 457 / 722 |
| `geo.municipio` / `seccion_censal` / `mesa_electoral` | 8.119 / 36.446 / 87.478 |
| `world.country` / `country_boundary` / `admin_area` | 249 / 436 / 3.224 |
| `entities` / `relationships` | 678.650 / 8.193 |
| `hist.relation` (interpretación por defecto) | 1.461 (927) |
| `analysis.saved_view` / `escenario` | 9 / 3 |

## 9. Decisiones de diseño

- **El dato genérico manda; los dominios se apoyan en él.** Un indicador nuevo no toca
  código: se declara en el catálogo, se ingiere y aparece en la app. Un dominio nuevo con
  semántica propia (como el electoral) sí añade tablas, pero reutiliza ubicación, tiempo,
  grafo, procedencia y licencia.
- **La jerarquía territorial es dato, no código** (`geo.nivel` + aristas `belongs_to`):
  añadir barrios o niveles supranacionales no obliga a reescribir el frontend.
- **Serie = fuente + licencia**, con `licencia NOT NULL` y CHECK: es imposible tener un
  dato publicado sin poder decir de dónde salió y bajo qué condiciones se puede usar.
- **Un indicador, varias fuentes**: la app permite elegir el proveedor (INE vs FMI para
  población o PIB) en vez de imponer una verdad única, y también **combinar** varios
  (`web/lib/core/fuentes.ts`):
  - **Por prioridad.** El usuario ordena hasta 4 fuentes; cada territorio toma la primera
    que lo cubre, y el mapa, la leyenda, la ficha, el Inspector y la Tabla dicen cuál fue.
  - **Lo observado gana a lo reconstruido.** Primero se recorren las observaciones en
    orden de prioridad y después las reconstrucciones (agregadas desde abajo): un valor
    estimado de una fuente nunca sustituye al publicado por otra.
  - **Sin conversión de unidades.** Solo se combinan fuentes que publican la MISMA
    expresión al nivel activo (cobertura), con dato en el año que se mira y en la unidad
    de la primaria; las demás se ofrecen deshabilitadas con el motivo («sin dato en
    2023», «publica en millones…»). Una unidad sin declarar no bloquea si la expresión
    es la misma.
  - **La fuente elegida es una PREFERENCIA (servidor).** Con periodo, `/api/indicadores`
    sirve la fuente pedida si cubre ese año y nivel; si no, la siguiente por prioridad, y
    lo dice en `resolucion` (`usada`, `preferida`, `sustitucion`, `alternativas`). Nunca en
    silencio; y un 451 si la licencia de la preferida no deja servirla.
  - **La combinación la hace el cliente**, una petición por fuente, y solo acepta esa
    sustitución para la PRIMARIA, atribuida a la fuente que de verdad sirvió (si esa
    fuente es también una extra, sus territorios llevan su marca y no se cuenta dos
    veces). Una EXTRA, la B de una comparación por fuente o una línea por fuente en las
    Series nunca aceptan una respuesta servida por otro dataset (otra edición del mismo
    dataset sí es esa fuente): no aportan nada y dicen por qué («no cubre 2023», «no
    publica a este nivel»). Una fuente bloqueada se rotula «bloqueada»; la licencia del
    dato combinado es la de las que aportan.
- **Particionamiento por elección** en las tablas de volumen (municipio, mesa, censo) y
  `audit_log` por año.
- **Una candidatura por partido y ámbito nacional**: las federaciones (PSC, PSE-EE,
  PSdeG…) y las variantes de coalición se agrupan bajo el partido raíz vía
  `cabecera_nacional` del fichero 03 del MIR, conservando la sigla literal en
  `candidatura.sigla_local`.
- **Soft delete en todas partes**: nada se borra físicamente; el grafo y la auditoría
  conservan la historia.
