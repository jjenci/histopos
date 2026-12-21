# Créditos y licencias de los datos

La ingesta y el esquema viven en [jjenci/histopos-ingest](https://github.com/jjenci/histopos-ingest), con su propio `CREDITS.md`. Esta app
enseña la atribución de cada fuente activa sobre el mapa y dentro de cada exportación, y la lee de la BD
(`hist.v_interpretacion_licencia`), no de este fichero.

## Fuentes de fronteras históricas

Cada fuente vive en su propia interpretación de `hist.*`. No se mezclan entre sí ni con OpenHistoricalMap, y solo la
interpretación por defecto alimenta derivados (espejo `geo.*`, cobertura, reparto, lindes editoriales). Lo que hay que
enseñar lo dice `hist.v_interpretacion_licencia`, que es lo que lee la web.

| Fuente | Versión fijada | Licencia | Condiciones | Atribución que se enseña |
|---|---|---|---|---|
| [OpenHistoricalMap](https://www.openhistoricalmap.org) | sincronización continua | CC0 1.0 | Ninguna; interpretación por defecto | OpenHistoricalMap contributors |
| [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria) ([DOI](https://doi.org/10.5281/zenodo.23128623)) | tag v0.2.1, commit `5f43337`, sha256 `e10a4e42…` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Atribución, enlace a la licencia e indicar los cambios | Cliopatria, Seshat Global History Databank, v0.2.1, CC BY 4.0 — modificado: simplificado y fechas convertidas |
| [CShapes 2.0](https://icr.ethz.ch/data/cshapes/) ([artículo](https://doi.org/10.1177/00220027211013563)) | sha256 `384b1ea9…`; paquete R de CRAN, sha256 `7a269742…` | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) | **No comercial** y compartir igual. Aislada. Apagada salvo `DATAMAPS_PERMITIR_NO_COMERCIAL=true`. Las columnas `status`, `owner` y `b_def` salen del paquete R, que declara GPL (>= 2): se tratan como CC BY-NC-SA 4.0 y la ambigüedad sigue abierta | CShapes 2.0 (Schvitz et al. 2022, Journal of Conflict Resolution), CC BY-NC-SA 4.0, uso no comercial |
| [Historical Basemaps](https://github.com/aourednik/historical-basemaps) | commit `4b5039e`, con el sha256 de cada fichero | [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html) | Copyleft. El autor pide no usarlo comercialmente ([issue 76](https://github.com/aourednik/historical-basemaps/issues/76)), así que se trata como **no comercial**. Aislada. Apagada salvo `DATAMAPS_PERMITIR_NO_COMERCIAL=true`. `world_1492` no se carga: procedencia sin verificar (posible Native Land) | Historical Basemaps, A. Ourednik et al., GPL-3.0 |
| [ChronoAtlas](https://github.com/chronoatlas-org/chronoatlas) | commit `4df9d52` | Datos propios [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); código MIT | Solo se ingiere lo propio. Sus cruces (`staging.hist_cruce`) heredan la licencia de su carpeta: CC BY 4.0 los de Cliopatria y CC BY-NC-SA 4.0 los de CShapes | ChronoAtlas, datos propios CC0 1.0 |

Cita que piden los autores de CShapes: Schvitz, Guy, Seraina Rüegger, Luc Girardin, Lars-Erik Cederman, Nils Weidmann, and
Kristian Skrede Gleditsch. 2022. "Mapping The International System, 1886-2017: The CShapes 2.0 Dataset." *Journal of
Conflict Resolution* 66(1): 144–61.

Las evidencias de licencia (URL, texto literal y fecha de lectura, 2026-11-04) están en `raw.raw_license_evidence`.

## Datos de terceros incluidos en este repositorio

El repositorio no incluye la base de datos, ni geometrías, ni teselas, ni tipografías, ni ficheros de las fuentes. Lo
único de terceros que contiene son **extractos dentro de los datos de prueba**: respuestas de la API grabadas y
ficheros dorados con los que los tests comprueban que la app no cambia de comportamiento. Están en:

- `web/lib/__tests__/fixtures/` (sobre todo `paridad/` y `electoral/`)
- `web/lib/__tests__/__dorados__/`
- `web/lib/dominios/electoral/__tests__/fixtures/`
- `web/e2e/*.json`

La licencia MIT de este repositorio cubre **el código**. Esos extractos conservan la licencia de su fuente, que es la
de la tabla, y quien los reutilice tiene que cumplirla.

| Fuente | Qué hay en el repositorio | Licencia | Atribución |
|---|---|---|---|
| Ministerio del Interior, resultados electorales | Resultados de las elecciones generales de 1996 a 2023 por provincia y comunidad, los municipios de Madrid y las mesas de una sección | Reutilización de información del sector público estatal (Ley 37/2007), con atribución | Ministerio del Interior · InfoElectoral resultados electorales |
| Instituto Nacional de Estadística (INE) | Valores de indicadores (población, renta y otros) y códigos y nombres de municipios, secciones y entidades de población | Reutilización con atribución (aviso legal del INE) | Fuente: INE, www.ine.es |
| IGN / CNIG | Códigos, nombres, superficies y recuadros de provincias, municipios y núcleos (sin geometrías) | CC BY 4.0 | © Instituto Geográfico Nacional |
| Fondo Monetario Internacional, World Economic Outlook (ediciones de octubre de 2025 y de abril y octubre de 2026) | Valores por país de PIB, población y precios | Condiciones de datos del FMI: atribución, **uso no comercial** salvo permiso | International Monetary Fund — World Economic Outlook |
| Banco Mundial, World Development Indicators | Valores por país de varios indicadores | CC BY 4.0 | World Bank, World Development Indicators |
| Eurostat | Valores regionales de indicadores | Reutilización con atribución (Decisión 2011/833/UE) | Fuente: Eurostat |
| SEPE | Paro registrado por municipio | Reutilización de información del sector público, con atribución | Fuente: SEPE |
| Banco de España | Series estadísticas | Reutilización con atribución | Fuente: Banco de España |
| U.S. Bureau of Economic Analysis y Bureau of Labor Statistics | Valores por estado | Dominio público (obra del gobierno de EE. UU.) | BEA, BLS |
| Maddison Project Database 2023 | PIB histórico por país | CC BY 4.0 | Bolt y van Zanden (2024), Maddison Project Database 2023 |
| Naciones Unidas, World Population Prospects 2024 | Población por país | CC BY 3.0 IGO | United Nations, World Population Prospects 2024 |
| geoBoundaries (CGAZ y gbOpen) | Códigos, nombres, superficies y recuadros de países y regiones (sin geometrías) | CGAZ: CC BY 4.0. gbOpen: la de cada unidad | Runfola, D. et al. (2020) geoBoundaries |
| Natural Earth | Códigos y nombres de países | Dominio público | Made with Natural Earth |
| OpenHistoricalMap | Identificadores, nombres y fechas de entidades históricas | CC0 1.0 | OpenHistoricalMap contributors |
| Cliopatria (Seshat) | Nombres, fechas y resumen de unas 130 entidades de 1500 (sin geometrías) | CC BY 4.0 | Cliopatria, Seshat Global History Databank, v0.2.1, CC BY 4.0 |
| Wikidata | Identificadores (`Q…`) y etiquetas | CC0 1.0 | Wikidata |
| Pleiades | Nombres e identificadores de lugares antiguos | CC BY 3.0 | Pleiades, pleiades.stoa.org |

Tres avisos sobre esa tabla:

- **No comercial.** Los extractos del FMI no admiten uso comercial sin permiso de su titular.
- **Sin datos de las fuentes aisladas.** De CShapes y de Historical Basemaps solo aparecen identificadores y nombres
  de la fuente, y la respuesta 451 con la que la app se niega a servirlas. No hay ninguna frontera suya.
- **Datos inventados.** Las elecciones `zz-prueba-*-2099` son sintéticas. La atribución a la Bundeswahlleiterin que
  llevan es una etiqueta de prueba, no datos de esa fuente.

La marca (`web/public/marca/`) es obra propia y va bajo la licencia del repositorio.

## Servicios de terceros en ejecución

No están en el repositorio: el navegador los pide al usar la app, y la atribución sale sobre el mapa.

| Servicio | Uso | Licencia y atribución |
|---|---|---|
| [OpenFreeMap](https://openfreemap.org), estilo Positron | Mapa base | © OpenMapTiles, datos © OpenStreetMap contributors (ODbL) |
| [Natural Earth](https://www.naturalearthdata.com/), servido por OpenFreeMap | Relieve sombreado | Dominio público |
| Terrain Tiles en AWS (Mapzen, Tilezen Joerd) | Elevación | [Atribución de Joerd](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| Geist y Geist Mono (`next/font/google`) | Tipografía, descargada al construir | SIL Open Font License 1.1 |
