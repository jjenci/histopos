# Generalización: del caso concreto al núcleo general

Estudio del código que sostiene la regla «nada nuevo a medida» ([nucleo.md § 9](nucleo.md)): qué casos a medida tenía la aplicación en la **línea base** del plan, de qué decisiones salían, cuál es la arquitectura objetivo y por qué fases se llega a ella.

Cómo leerlo:

- Los casos, con su fichero y su línea, describen la línea base, no el código de hoy: cada fase del plan (§ 6) borra los suyos, y varias rutas y ficheros que se citan ya no existen.
- El estado vivo está en [nucleo.md](nucleo.md), que anota en cada pieza la fase y el paso que la dejó como está, y en el trinquete: `node scripts/nucleo/trinquete.mjs --medir` (desde `web/`) cuenta los casos que quedan.
- Las rutas son relativas a `web/` salvo las de migraciones, que son del repositorio de ingesta.

## 1. Resumen

### Diagnóstico de partida

1. **El núcleo tenía forma electoral y española, y lo general colgaba de él como ramas.** La línea base tiene 538 casos a medida localizados por fichero y línea, pero salen de 13 decisiones, y cinco de ellas explican el 87 %.
2. **La BD no era general del todo.** Le faltaban el tipo de magnitud y la regla de agregación del indicador y un catálogo de niveles que no fuera la escalera española, y lo electoral era un modelo paralelo que no producía observaciones.
3. **En ubicación la BD iba por delante de la aplicación.** Entidad única, jerarquía y fronteras por fuente con vigencia, nombre de cada nivel por país y cartografía, y alias de indicadores ya existían en el esquema.

No hace falta reescribir: el plan por fases de la sección 6 nunca deja la aplicación rota.

### Las cinco causas raíz

| # | Causa raíz | Grupos | Casos |
|---|---|---|---:|
| 1 | No hay estado neutro ni fila neutra: sin dato la app es electoral, y la fila que consumen todas las vistas es el resultado electoral | A, B, E | 96 |
| 2 | El resultado electoral no es una observación: va por rutas, tablas, tiempo, procedencia y licencia propios | C, D | 53 |
| 3 | La ubicación se identifica por un código de texto sin nivel y la jerarquía es la escalera española, aunque la BD ya tiene entidad única | F, G | 166 |
| 4 | Los metadatos del dato y del nivel viven en código: agregación, unidades, atajos, relaciones, tolerancias, zoom, etiquetas | H, I | 131 |
| 5 | Fuente, cartografía y licencia se deciden por nombre propio y en varios sitios a la vez | J | 23 |

Los 69 restantes son el catálogo electoral español en código, que se va con el módulo electoral, lo histórico con camino propio, y textos y restos.

## 2. Vocabulario del núcleo

> **Una celda es el valor de una medida en una ubicación y un periodo, según una fuente y bajo un escenario.** Todo lo que la app enseña es un conjunto de celdas. Nada del núcleo nombra un indicador, un nivel, un país, una fuente ni un dominio.

El vocabulario completo (dato, ubicación y nivel, periodo, fuente, operaciones, escenario, vistas y dominios) está en [nucleo.md](nucleo.md). Esta tabla contrasta cada concepto con lo que había en la línea base:

| Concepto | En la BD | En `lib/core` | ¿General en la línea base? |
|---|---|---|---|
| Indicador y expresión | `indicador`, `fuente_serie.dimensiones`, vocabulario de 15 ejes | `rotuloExpresion.ts`, `facetasExpresion.ts` | Sí |
| Tipo de magnitud y agregación | No existe. Prosa en `descripcion` | `indicadores.ts:99-473`, tabla por código | No |
| Unidad | Texto libre, 70 rótulos | Comparación de cadenas | No |
| Tipo de valor categórico | No existe | Se infiere del `kind` electoral | No |
| Ubicación como entidad | `geo.entidad*`, `observacion.entidad_id` | `codigo_ine` de texto con prefijos | BD sí, app no |
| Jerarquía con fuente y vigencia | `geo.entidad_jerarquia` | `hierarchy.ts`: el álgebra es general, el contenido es la escalera española | BD sí, app a medias |
| Nivel por ámbito y cartografía | `geo.nivel_local` solo para etiquetas. `geo.nivel` es una escalera global | Tipo `Nivel` cerrado de 13 literales | No |
| Geometría por fuente y vigencia | `geo.entidad_frontera` | Tablas por nivel. Solo las circunscripciones leen del modelo único | BD sí, app no |
| Periodo | Etiqueta de texto y año | Tres coordenadas de tiempo en el estado | No |
| Edición y prioridad | `dataset_version`, `preferencia_dato` | `resolucionFuente.ts`. El algoritmo está escrito tres veces | Dato sí, algoritmo no |
| Licencia | Cuatro flags por fuente y serie | `licencias.ts`. Se decide en cuatro sitios | Dato sí, aplicación no |
| Filtro | No aplica | `evaluateQuery.ts` sobre `QueryMetric` electoral | A medias |
| Agrupación | No aplica | `agregarPorPadre` general. `agregar()` mezcla la regla general con el reparto | A medias |
| Fórmula | No aplica | `formula.ts` | Sí, solo con indicadores |
| Clasificación | `elections.espectro` | `clasesDato.ts` para números y bloques de partidos aparte | A medias |
| Escenario | `analysis.*` con contenido opaco | `SimVersion` exige swing, método y umbral | BD sí, app no |
| Reasignación y fusión | No aplica | `reasignacion.ts`, `fusion.ts` | Sí |
| Dominio | `elections.*`, `hist.*` | `dominio.ts`: binario cerrado derivado de `metrica null` | No |

## 3. Inventario de casos a medida

La línea base tiene 538 casos, todos con fichero, línea y un fragmento literal. El inventario completo, con sus nueve columnas, va como anexo en [`generalizacion-inventario.md`](generalizacion-inventario.md). Aquí van el recuento y los casos principales de cada causa. R es riesgo y E esfuerzo.

### Recuento

| Grupo | Causa raíz | Casos | Generalizar | Aislar | Eliminar | Mantener | S | M | L |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A | Sin dato, la app es electoral | 39 | 32 | 6 | 0 | 1 | 22 | 11 | 6 |
| B | La fila y el contrato tienen forma electoral | 47 | 29 | 18 | 0 | 0 | 21 | 16 | 10 |
| C | El resultado electoral no es una observación | 37 | 24 | 5 | 6 | 2 | 14 | 15 | 8 |
| D | El tiempo tiene varios ejes | 16 | 15 | 0 | 0 | 1 | 2 | 11 | 3 |
| E | El escenario es una simulación electoral | 10 | 6 | 3 | 0 | 1 | 5 | 4 | 1 |
| F | Ubicación por código de texto, no por entidad | 42 | 37 | 0 | 5 | 0 | 7 | 25 | 10 |
| G | Escalera española cableada y una sola raíz | 124 | 104 | 7 | 7 | 6 | 51 | 50 | 23 |
| H | Atributos de nivel y de cartografía en código | 51 | 44 | 2 | 0 | 5 | 25 | 23 | 3 |
| I | Metadatos del dato en código | 80 | 66 | 6 | 2 | 6 | 55 | 23 | 2 |
| J | Fuente y licencia por nombre propio o repetidas | 23 | 20 | 0 | 0 | 3 | 7 | 15 | 1 |
| K | Catálogo electoral español en código | 43 | 30 | 9 | 2 | 2 | 30 | 12 | 1 |
| L | Histórico y gobierno con camino propio | 6 | 1 | 4 | 0 | 1 | 2 | 3 | 1 |
| M | Textos y restos | 20 | 9 | 2 | 4 | 5 | 17 | 3 | 0 |
| | **Total** | **538** | **417** | **62** | **26** | **33** | **258** | **211** | **69** |

Por categoría: nivel o país concreto 149, dominio electoral 138, configuración en código 81, cartografía concreta 42, indicador concreto 34, texto o UI condicional 33, ruta de API por dominio 32, fuente concreta 29. Por origen: núcleo electoral 110, API y SQL 101, interfaz 94, niveles 87, indicadores 76, ingesta y BD 70. Varias filas describen el mismo caso desde capas distintas y se conservan para que cada capa tenga su línea.

### A · Sin dato, la app es electoral

Decisión de origen: el escenario electoral era el estado por defecto y nunca se creó un «sin dato». Concepto que lo cubre: el dominio como módulo registrado y la medida activa como único selector.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ELL-02 | `lib/core/dominio.ts:37` | La ausencia de métrica significa escenario electoral | Generalizar: `null` pasa a ser «sin dato» | alto/L | Incidencia 51 y sus variantes |
| ELL-09 | `lib/store/types.ts:109` | El dato inicial es `metrica: null`, documentado como electoral | Generalizar: aterrizaje con una medida o una lente neutra | alto/M | El aterrizaje mundial carga elecciones españolas |
| UI-04 | `lib/hooks/useDominio.ts:18` | 17 componentes derivan un binario de métrica, lente y fuente de fronteras | Generalizar: capacidades de la medida | alto/L | Cada excepción nueva añade un tercer estado |
| ELL-06 | `lib/core/vistaHistorica.ts:21` | Parche de la incidencia 51: si la fuente es exactamente OHM y no hay métrica, el dominio es datos | Generalizar: desaparece con el estado neutro | medio/M | Reaparece con otra cartografía histórica |
| ELL-04 | `lib/core/dominio.ts:51` | Excepción por lente: sin métrica y con la lente Gobierno, datos | Generalizar | medio/M | |
| ELL-23 | `lib/vista/urlVista.ts:679` | Todo lo que no se entiende en un enlace degrada a escenario electoral | Generalizar: degradar a «sin dato» | medio/S | |
| UI-16 | `components/panels/SeriesPanel.tsx:104` | Series son dos componentes con dos caminos de datos | Generalizar: un panel sobre el eje único | alto/L | La serie electoral no refleja el escenario activo |
| UI-47 | `components/panels/EscenariosPanel.tsx:112` | Escenarios bifurca por dentro según el dominio | Generalizar: operaciones que registra cada dominio | medio/M | Queja del canvas: transformaciones ausentes sin elecciones |
| UI-44 | `components/panels/MetricsPanel.tsx:45` | Dos sistemas de fórmula: métricas derivadas electorales y Cálculos de indicadores | Generalizar: unificar en `formula.ts` | medio/M | |
| ELL-22 | `lib/store/querySlice.ts:34` | Al borrar una consulta la lente vuelve a ganador | Generalizar: recordar la lente previa | bajo/S | Desde el mapa político queda una lente electoral |

### B · La fila y el contrato de las vistas tienen forma electoral

Decisión de origen: los indicadores se añadieron como enriquecimiento del item electoral. Concepto: la celda y el contrato único de vista.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ELL-57 | `lib/types.ts:148` | El item de toda la app es `ResultadoAmbito`, con ganador, partidos y participación fijos | Generalizar: ubicación más mapa de valores | alto/L | Hay que fabricar items electorales vacíos para pintar un indicador |
| ELL-10 | `lib/store/types.ts:122` | `QueryMetric` tiene 22 variantes y 20 son electorales | Aislar: las electorales las registra el módulo | alto/L | Un dato categórico no electoral no cabe |
| ELL-96 | `lib/query/useTerritoryData.ts:1498` | Los indicadores entran como enriquecimiento de los items electorales ya resueltos | Generalizar | medio/M | |
| ELL-83 | `lib/query/useTerritoryData.ts:500` | La bandera `esElectoral` atraviesa el pipeline con decenas de usos | Aislar | alto/L | |
| ELL-88 | `lib/query/useTerritoryData.ts:1386` | El punto único devuelve `partidos` como salida de primera clase | Aislar | bajo/S | |
| ELL-80 | `lib/core/ambito.ts:296` | `agregar()` suma votos, pondera indicadores y re-reparte escaños en una sola función | Aislar: agregador del dominio aparte del general | alto/L | |
| UI-65 | `components/ElectionMap.tsx:1035` | El mapa tiene dos caminos de color: el genérico y los modos electorales calculados dentro | Generalizar: un productor de colores | medio/M | |
| UI-66 | `components/map/MapLegend.tsx:270` | La leyenda encadena una rama por lente electoral | Generalizar: contrato de leyenda | medio/M | |
| UI-05 | `components/panels/TablaPanel.tsx:72` | Cada vista lleva su lista cerrada de métricas electorales | Generalizar: las medidas salen del catálogo | medio/L | |
| UI-20 | `components/panels/ScatterPanel.tsx:27` | Dispersión solo admite métricas electorales y desaparece con un indicador | Generalizar: es el arreglo más barato | bajo/S | No hay dispersión de dos indicadores |
| UI-01 | `components/panels/registry.tsx:118` | El registro de paneles declara en código qué panel es de qué dominio | Generalizar: cada dominio registra los suyos | bajo/M | |
| UI-24 | `components/panels/inspector/InspectorView.tsx:557` | Los bloques del Inspector son un `switch` cerrado, casi todo electoral | Generalizar: secciones registradas | medio/M | |

### C · El resultado electoral no es una observación

Decisión de origen: el almacén se generalizó dejando `elections.*` como modelo paralelo. Concepto: medida con eje partido y ruta general de datos.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ING-47 | `db/migrations/003_schema_elections.up.sql:39` | Los resultados viven en tablas propias por nivel, no como observaciones | Mantener las tablas por volumen y pedir una vista de observación | medio/L | |
| API-01 | `app/api/results/route.ts:139` | Ruta propia con forma distinta de la de indicadores | Generalizar: adaptador de la ruta general | alto/L | Cada vista necesita dos caminos de carga |
| API-25 | `app/api/results/route.ts:26` | Enum cerrado de niveles y una función SQL por nivel | Generalizar: vista única de resultado por entidad | alto/L | Un nivel electoral nuevo exige función, rama y enum |
| API-03 | `app/api/simulador-baseline/route.ts:29` | Repite la consulta de resultados por provincia con otra forma | Eliminar: derivable de la ruta de datos | bajo/S | El simulador solo existe para el Congreso |
| API-35 | `lib/queries.ts:578` | La consulta genérica de circunscripciones devuelve la participación a `NULL` | Generalizar: pedir participación genérica | medio/M | Fuera de España el porcentaje no es sobre válidos |
| ING-49 | `db/migrations/158_magnitud_congreso_por_eleccion.up.sql:57` | El Congreso entra en la vista genérica por una rama con literales | Eliminar: cargar el Congreso en la tabla genérica | medio/M | |
| ELL-84 | `lib/query/useTerritoryData.ts:1078` | En dominio electoral se piden siempre los resultados por provincia | Generalizar | medio/M | |
| ELL-93 | `lib/query/useTerritoryData.ts:1098` | Cada consulta de geometría española tiene una gemela de resultados | Generalizar: un cargador por nivel | alto/L | |
| ELL-97 | `lib/query/useUbicacionesInferiores.ts:112` | Las hijas de una ubicación se enumeran con la ruta electoral aunque el dato sea un indicador | Generalizar: ruta de ubicaciones | medio/M | Límite conocido |
| API-09 | `app/api/indicadores/route.ts:104` | La ruta más general sirve un solo corte: un indicador, un nivel, un periodo | Generalizar: ubicaciones por periodos | medio/L | La serie temporal son N peticiones del nivel entero |
| API-18 | `lib/agentes/facetas.ts:591` | Segundo camino del dato: la serie de una entidad por otra ruta y otra consulta | Generalizar | medio/M | La serie del explorador no aplica la resolución de fuente |
| API-89 | `app/api/indicadores/route.ts:226` | La agregación vive en SQL, en el servidor y en el cliente | Generalizar | medio/L | Totales distintos según el camino |

### D · El tiempo tiene varios ejes

Decisión de origen: la elección activa era el tiempo, y el periodo del dato y el año del mapa se añadieron al lado. Concepto: periodo y línea temporal única.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ELL-18 | `lib/store/viewSlice.ts:126` | La vista siempre tiene una elección activa, también mirando un indicador | Generalizar: periodo de la medida | alto/L | |
| ELL-24 | `lib/store/types.ts:461` | Tres coordenadas de tiempo y tres campos auxiliares para sincronizarlas | Generalizar: un año de vista | alto/L | La rama `fix/linea-temporal-unica` ataca el síntoma |
| ELL-11 | `lib/store/types.ts:152` | Comparar en el tiempo se modela como métricas entre elecciones | Generalizar: comparación por periodo | medio/M | |
| ELL-102 | `lib/query/useTiempoSlice.ts:92` | Las series electorales cargan todas las elecciones a nivel provincia con motor propio | Generalizar | medio/M | |
| UI-57 | `components/workbench/Timeline.tsx:195` | La cinta pinta, salta y anuncia por dominio | Generalizar: marcas por medida | medio/M | |
| ELL-87 | `lib/query/useTerritoryData.ts:1332` | La geometría de las circunscripciones depende de la elección | Generalizar: vigencia de la frontera | medio/M | |
| ING-42 | `db/migrations/019_indicadores.up.sql:64` | El periodo es una etiqueta de texto y la granularidad se deduce de su forma | Generalizar: frecuencia tipada | medio/M | |

### E · El escenario es una simulación electoral

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ELL-15 | `lib/store/types.ts:277` | `SimVersion` exige swing, trasvases, método y umbral | Aislar: operaciones del módulo electoral | alto/L | |
| ELL-17 | `lib/store/viewSlice.ts:210` | Cambiar de elección borra las simulaciones locales | Generalizar | medio/M | Se pierden las ediciones de indicadores |
| ELL-26 | `lib/store/versionsSlice.ts:703` | Editar un campo tiene dos canales de almacenamiento | Generalizar: una edición por celda | medio/M | |
| ELL-14 | `lib/store/types.ts:253` | La base de todo escenario es una elección | Generalizar | medio/M | |
| API-20 | `lib/queries.ts:2523` | Escenario o vista guardada se distinguen por un valor mágico en la descripción | Generalizar: columna de tipo | bajo/S | Un escenario con esa descripción desaparece de la lista |

### F · La ubicación se identifica por un código de texto, no por entidad

Decisión de origen: `codigo_ine` como clave universal. Concepto: ubicación como entidad.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| API-71 | `lib/queries.ts:1118` | `codigo_ine` transporta al menos seis espacios de códigos según el nivel | Generalizar: la clave es el id de entidad | alto/L | Casar geometría, dato y resultado depende de generar la misma cadena |
| NIV-19 | `lib/core/frontera.ts:186` | Items y features se identifican solo por ese código, sin nivel | Generalizar | alto/L | |
| NIV-18 | `lib/core/ambito.ts:629` | Los agregados se renombran con prefijos sintéticos porque CCAA y provincia chocan | Generalizar | alto/L | Arreglado con un parche |
| NIV-20 | `lib/query/useIndicadorData.ts:501` | El arreglo del último commit es un parámetro opcional que solo pasa un llamante | Generalizar | medio/M | Tabla, Series y comparación siguen expuestas a la colisión |
| NIV-12 | `lib/core/hierarchy.ts:454` | España es `ES` en el grafo y `ESP` en el mapa, con cuatro puentes repartidos | Generalizar | alto/L | `core/inferiores.ts:164` compara contra `ES` |
| NIV-22 | `lib/core/ambito.ts:733` | Una división es el id de fila de una cartografía y cambia al recargarla | Generalizar | alto/L | Recargar una cartografía rompe enlaces y escenarios |
| API-70 | `lib/queries.ts:1216` | El código de una feature histórica tiene cuatro formas | Generalizar | medio/M | Solo 211 de 1.633 entidades casan con indicadores |
| API-77 | `lib/queries.ts:3698` | El dato se lee por nivel y código de texto, no por la entidad que ya existe | Generalizar | alto/L | Las observaciones nacionales sin código quedan fuera |
| API-83 | `lib/queries.ts:2649` | Tres vocabularios para la raíz: `nacion`, `nacional` y `pais` | Generalizar | bajo/S | Dos bugs ya sufridos según el comentario |
| ING-25 | `db/migrations/082_observacion_entidad_id.up.sql:162` | El puente a entidad existe pero es derivado y anulable | Generalizar: obligatorio | medio/M | |
| API-17 | `lib/territorios/consulta.ts:171` | La jerarquía y la geometría generales ya existen, solo detrás de `/api/admin/territorios` | Generalizar: promoverlas a rutas públicas | medio/M | |
| ING-33 | `db/migrations/132_gestion_territorios.up.sql:6` | Conviven cuatro modelos de ubicación | Eliminar: cerrar el strangler | alto/L | |

### G · Escalera española cableada y una sola raíz con jerarquía

Decisión de origen: el tipo `Nivel` cerrado y una tabla de geometría por nivel. Es el grupo más grande. Concepto: jerarquía y nivel como dato por ámbito y cartografía.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| NIV-01 | `lib/store/types.ts:238` | `Nivel` es una unión cerrada de 13 literales | Generalizar: profundidad dentro de un ámbito | alto/L | |
| NIV-05 | `lib/core/hierarchy.ts:272` | `adm1` a `adm5` se fabrican en el cliente | Generalizar: niveles servidos por ámbito y cartografía | alto/L | |
| NIV-08 | `lib/core/hierarchy.ts:291` | La escalera del catálogo cuelga entera de la raíz: un solo país tiene niveles con nombre | Generalizar | alto/L | |
| NIV-71 | `lib/types.ts:790` | El contrato de la jerarquía tiene una sola raíz | Generalizar: la raíz es el ámbito | alto/L | Un segundo país en el grafo rompe el total |
| NIV-48 | `lib/query/useTerritoryData.ts:996` | Cada nivel español tiene su consulta con nombre, clave de caché y regla propias | Generalizar: un cargador por nivel, como el de divisiones de `:819` | alto/L | |
| NIV-49 | `lib/query/useTerritoryData.ts:994` | Las 52 provincias se cargan siempre, también mirando Francia | Generalizar | medio/M | Peso y peticiones de más en cada vista |
| NIV-59 | `lib/query/useTerritoryData.ts:2130` | Geometría, items, carga y error se eligen con cuatro cadenas de `if (nivel === …)` | Generalizar | alto/L | |
| ELL-89 | `lib/query/useTerritoryData.ts:1432` | La base del pipeline son las provincias resueltas con reparto | Generalizar | alto/L | |
| NIV-51 | `lib/query/useTerritoryData.ts:708` | Desplegar un país tiene dos implementaciones: España y el resto | Generalizar | alto/L | |
| API-55 | `app/api/geom/route.ts:303` | Cinco funciones de geometría para cinco tablas de nivel español | Generalizar: `geo.entidad_frontera` | alto/L | Añadir un nivel en `geo.nivel` no basta |
| API-50 | `app/api/geom/route.ts:152` | `pais` se sirve en una rama previa desde `world.*` | Generalizar | alto/L | |
| API-81 | `lib/queries.ts:4328` | El autocompletado de abajo arriba solo conoce la escalera española | Generalizar: recorrido por `geo.entidad_jerarquia` | alto/L | No hay autocompletado de división a país |
| API-44 | `lib/queries.ts:318` | Las aristas salen de unir las cuatro tablas de nivel | Generalizar | medio/M | Secciones, países y divisiones quedan fuera del grafo |
| API-04 | `app/api/ccaa/route.ts:10` | Ruta de un nivel español; `/api/subregiones` es su gemela mundial | Eliminar: ruta de ubicaciones | bajo/S | |
| ING-27 | `db/migrations/022_geo_levels.up.sql:8` | `geo.nivel` es una escalera global con profundidad única, sembrada con España | Generalizar: niveles por ámbito | medio/M | Por eso `adm1` no cabe en el catálogo |
| ING-21 | `db/migrations/136_nivel_adm1_iso.up.sql:32` | El nivel de una observación es un texto con `CHECK` literal | Generalizar | alto/L | |
| UI-22 | `components/panels/InspectorPanel.tsx:226` | Los agregados del Inspector se componen siempre sobre las provincias españolas | Generalizar | alto/L | |
| UI-68 | `components/map/MapCanvas.tsx:577` | La navegación por zoom solo funciona en España por provincias | Generalizar | alto/L | |
| IND-64 | `lib/core/sujeto.ts:81` | El Mundo es un sujeto especial, no una ubicación, con unas 50 apariciones | Generalizar: una entidad más | medio/M | El nivel Mundo usa solo la fuente primaria |
| IND-32 | `lib/queries.ts:2305` | La población de un asentamiento no es una observación | Generalizar | alto/L | Los puntos antiguos salen sin dato |
| ELL-106 | `lib/store/useTerritoryInteraction.ts:72` | Seleccionar solo lleva al Inspector si el nivel es provincia | Generalizar | bajo/S | |
| ING-23 | `db/migrations/045_indicadores_eurostat.up.sql:33` | La ingesta descarta unos 2.080 códigos regionales de Eurostat de otros países | Generalizar | medio/L | No hay dato regional europeo fuera de España |

### H · Atributos de nivel y de cartografía en código

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| NIV-30 | `lib/core/tolerancias.ts:14` | Tolerancia de simplificación por nombre de nivel | Generalizar: derivada del encuadre y del número de features | medio/M | `adm2` a `adm5` no tienen mínimo |
| NIV-29 | `lib/core/zoomNav.ts:15` | Cuatro bandas de zoom con nombre de nivel español | Generalizar: atributo del nivel | medio/M | |
| NIV-32 | `lib/core/estiloFrontera.ts:24` | El grosor por nivel está resuelto, pero sale de un `switch` por nombre | Generalizar: por profundidad | bajo/S | La circunscripción cae al grosor de municipio |
| NIV-09 | `lib/core/hierarchy.ts:308` | Las divisiones se rotulan «División» aunque la BD guarda el nombre local | Generalizar: leer `geo.nivel_local` | bajo/M | |
| NIV-15 | `lib/core/ambitoPeticion.ts:99` | El límite de tamaño está escrito para las secciones | Generalizar: tope por número de ubicaciones | medio/M | Los ADM3 del mundo no tienen guarda |
| NIV-55 | `lib/core/asOf.ts:26` | El año del mapa solo existe si la fuente es exactamente OHM | Generalizar: capacidad «con fecha» de la cartografía | medio/M | Cambiado en parte |
| NIV-54 | `lib/query/useTerritoryData.ts:587` | La fuente OHM se trata por nombre en una docena de sitios | Generalizar | medio/M | |
| API-57 | `app/api/geom/route.ts:167` | Rama por una fuente: consulta aparte de 130 líneas para OHM | Generalizar: vigencia de la frontera | alto/L | Sin contorno efectivo con la fuente histórica |
| ING-32 | `db/migrations/080_modelo_entidad_unico.up.sql:32` | La cartografía es un texto sin catálogo | Generalizar: catálogo de cartografías | medio/M | |
| API-66 | `lib/queries.ts:820` | La cartografía por defecto es una constante | Generalizar: marca en el catálogo | bajo/S | Cambiarla es un despliegue |
| NIV-83 | `lib/core/expresionesFuente.ts:92` | La cobertura por nivel solo la usa el Gestor | Generalizar: aviso en el mapa | bajo/M | El mapa en blanco no avisa |
| NIV-75 | `lib/core/coloresPais.ts:50` | Tabla de unos 200 países con su color de atlas | Mantener: es presentación | bajo/M | |

### I · Metadatos del dato en código

Decisión de origen: el catálogo de indicadores nació sin tipo de magnitud. Concepto: medida con tipo de magnitud, unidad y regla de agregación.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| IND-01 | `lib/core/indicadores.ts:99` | 110 filas por código más 17 de `PCT_PIB` deciden cómo se agrega cada indicador | Generalizar: columnas en el catálogo | alto/L | Límite conocido |
| IND-02 | `lib/core/indicadores.ts:473` | Un código sin regla y sin expresión se suma por defecto | Eliminar: sin regla no se agrega | medio/S | Suma de porcentajes en grupos y subregiones |
| IND-10 | `lib/core/indicadores.ts:415` | La regla por valor de `normalizacion` es el concepto correcto, pero vive en código | Generalizar: en el vocabulario de la BD | medio/M | |
| ING-01 | `db/baseline/esquema.sql:6484` | El catálogo no tiene tipo de magnitud, regla, peso, tema ni orden | Generalizar: migración | medio/M | |
| IND-14 | `lib/core/claveIndicador.ts:92` | Copia a mano de la expresión por defecto de 21 indicadores | Generalizar: ya está en la BD | alto/M | |
| IND-16 | `lib/core/aliasIndicadores.ts:27` | Copia a mano de 19 alias que ya están en `indicador_alias` | Generalizar: servirlos | medio/S | Cada fusión de indicadores exige un despliegue |
| IND-17 | `lib/core/presetsIndicador.ts:27` | Atajos del PIB y de la población como listas en código | Generalizar: expresiones destacadas | bajo/M | Límite conocido: solo dos indicadores tienen atajos |
| IND-27 | `lib/core/relaciones.ts:153` | Identidades invertibles cableadas: PIB es población por PIB per cápita | Generalizar: se deducen de la normalización | alto/L | |
| IND-41 | `lib/queries.ts:2879` | La unidad de una expresión es el máximo alfabético de sus textos | Generalizar: tabla de unidades | medio/M | |
| IND-23 | `lib/core/vistasDefecto.ts:47` | Las seis vistas de fábrica fijan en código el dato del mapa | Generalizar: vistas guardadas de sistema | medio/M | |
| IND-42 | `lib/core/proxiesReasignacion.ts:45` | Los proxies de reasignación son dos entradas solo para España | Generalizar: tabla de proxies | medio/M | |
| IND-51 | `lib/core/metrics.ts:89` | El descriptor dice que todo indicador se agrega sumando | Generalizar | medio/M | |
| IND-38 | `lib/queries.ts:2666` | La variante por defecto se elige puntuando texto del INE en español | Generalizar: serie por defecto en el catálogo | medio/M | Otra fuente arranca en un desglose arbitrario |
| IND-57 | `lib/types.ts:238` | Sobrevive la «variante» cruda del proveedor junto a las expresiones | Generalizar: completar dimensiones | alto/L | |

### J · Fuente y licencia por nombre propio o decididas en varios sitios

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| API-87 | `lib/queries.ts:3161` | La prioridad de fuente está escrita tres veces: SQL, servidor y cliente | Generalizar: función en la BD | medio/M | Riesgo de divergencia declarado en comentarios |
| API-88 | `lib/queries.ts:3592` | Dos resolutores de fuente, con año y sin año | Generalizar: uno solo | medio/M | Sin periodo no se dice qué fuente se sirvió |
| API-84 | `app/api/indicadores/route.ts:209` | La licencia se decide en cuatro sitios | Generalizar: un único paso | medio/M | |
| API-42 | `lib/queries.ts:4115` | Los flags de licencia de una elección se enseñan pero no se aplican | Generalizar | medio/M | Política distinta entre dominios |
| ING-45 | `db/migrations/025_world_schema.up.sql:11` | Tres registros de fuentes que no se hablan | Generalizar | medio/M | |
| API-73 | `lib/queries.ts:4221` | La procedencia de la geometría se lee de dos registros, uno sin flags | Generalizar | medio/M | |
| IND-35 | `lib/queries.ts:2336` | Prioridad de fuentes de nombres escrita en el SQL | Generalizar: `raw_sources.priority` ya existe | bajo/S | |
| IND-69 | `lib/core/territorios.ts:86` | Orden de las cartografías como lista de cuatro identificadores | Generalizar | bajo/S | |

### K · Catálogo electoral español en código

Se va entero al módulo electoral. Lo que hoy es código pasa a leerse de la elección.

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| ELL-35 | `lib/core/eleccion.ts:82` | «Extranjera» significa «no es el Congreso»: el Senado lo es | Generalizar: capacidades por regla | medio/M | |
| ELL-34 | `lib/core/eleccion.ts:77` | Sin jurisdicción, o sin elección, es el Congreso de España | Generalizar | bajo/S | |
| ELL-19 | `lib/store/viewSlice.ts:20` | La elección por defecto está escrita en código | Generalizar: la última del catálogo | alto/M | |
| ELL-41 | `lib/types.ts:47` | La regla de reparto de la BD solo se describe; el motor usa D'Hondt y 3 % fijos | Generalizar: leer la regla | medio/M | No se pueden simular municipales ni europeas |
| ELL-42 | `lib/apportion.ts:154` | La barrera se aplica siempre por circunscripción | Generalizar | medio/M | |
| ELL-28 | `lib/store/classificationSlice.ts:32` | Toda sesión arranca con la clasificación de partidos españoles sembrada | Aislar | medio/M | |
| ELL-30 | `lib/clasificacion/normalize.ts:22` | Familias de partido como tablas en código, duplicadas en SQL | Generalizar | medio/M | |
| ELL-67 | `lib/core/coloresPartido.ts:38` | Colores de partido por jurisdicción en código | Generalizar: en la ingesta | bajo/S | El color depende de la ruta por la que se pida |
| UI-48 | `components/panels/EscenariosPanel.tsx:678` | La barrera del 3 % está escrita en tres paneles | Aislar | bajo/S | |
| UI-49 | `components/panels/RepartoPanel.tsx:178` | «may. 176» como literal | Eliminar | bajo/S | Mayoría errónea con otra cámara |
| ELL-43 | `lib/apportion.ts:144` | Motor de reparto puro con 11 métodos | Aislar: ya es el núcleo del módulo | bajo/S | |
| ELL-71 | `lib/query/queryTemplates.ts:101` | Plantillas de consulta con siglas españolas | Aislar | bajo/S | |

### L · Histórico y gobierno con camino propio

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| API-11 | `app/api/hist/polity/[id]/route.ts:45` | Segunda ficha de entidad, con unas 900 líneas de `hist.*` dentro de `queries.ts` | Aislar: módulo `lib/hist` | medio/M | Dos fichas de la misma entidad que no se cruzan |
| UI-73 | `components/map/MapCanvas.tsx:434` | La lente Gobierno tiene ruta, colores, leyenda y sección propias | Aislar: es una medida categórica | medio/M | |
| API-12 | `app/api/gobierno/route.ts:71` | Ruta de dominio cuyo direccionamiento ya es el general | Aislar y reutilizar su gramática | bajo/S | |
| API-76 | `lib/queries.ts:1251` | El puente de `hist.*` al modelo único se escribe a mano en cada consulta | Aislar: un resolvedor | medio/M | |

### M · Textos y restos

| id | fichero:línea | Qué hace | Salida | R/E | Bug probable |
|---|---|---|---|---|---|
| UI-86 | `lib/i18n/es/panelesDatos.ts:79` | 73 líneas del diccionario nombran peldaños españoles, elegidas con `nivel ===` | Generalizar: plantillas con el nivel | bajo/M | Textos de «sección» en divisiones del mundo |
| API-96 | `lib/queries.ts:5083` | Rótulos de nivel escritos dentro del SQL del buscador | Generalizar | bajo/S | |
| API-06 | `app/api/world/paises/route.ts:15` | Ruta sin consumidor | Eliminar | bajo/S | |
| API-15 | `app/api/admin/ubicaciones/pertenencia/route.ts:15` | Ruta sin consumidor que escribe la jerarquía por el modelo viejo | Eliminar | bajo/S | |
| ELL-44 | `lib/dhondt.ts:13` | Solo lo importa su test; el motor real es `apportion.ts` | Eliminar | bajo/S | |
| ELL-109 | `lib/core/types.ts:69` | Vocabulario del núcleo de la Fase 0, electoral y sin uso | Eliminar: lo sustituye `docs/nucleo.md` | bajo/S | |
| API-91 | `lib/queries.ts:224` | La app tolera migraciones ausentes capturando errores de Postgres | Generalizar: versión de esquema consultable | bajo/S | Algunas capturas tragan cualquier error |
| UI-80 | `lib/portada/cifras.ts:11` | Cifras de la portada escritas a mano | Mantener: se prerenderiza sin BD y un test la vigila | bajo/S | |

## 4. Complejidad propia frente a complejidad añadida

### Lo que es difícil de verdad y debe quedarse en el núcleo

| Dificultad propia | ¿El diseño actual la resuelve bien? |
|---|---|
| Ubicaciones que cambian con el tiempo | **En la BD, sí**: vigencia en entidad, código, jerarquía y frontera, con exclusión temporal. **En la app, no**: el año solo mueve las fronteras con la fuente histórica, y la jerarquía española no tiene fecha |
| Cartografías que no dicen lo mismo | **La decisión es buena**: la elige el usuario y la frontera va por fuente. **La identidad es mala**: una división es el id de fila de una cartografía, y hay dos entidades por estado de EE. UU. |
| Fuentes con niveles, ediciones y licencias distintas | **Bien** en ediciones, prioridad como dato y flags de licencia. **Mal** en que el algoritmo de resolución está escrito tres veces y la licencia se decide en cuatro sitios |
| Unidades distintas entre fuentes | **No resuelto**: la unidad es texto libre y se compara como cadena. Las fórmulas lo esquivan bien enseñando la unidad compuesta |
| Agregación extensiva frente a intensiva | **El concepto es correcto y está bien probado**: suma, media ponderada con peso por denominador, cobertura y no agregables. **Está en el sitio equivocado** y con un valor por defecto peligroso |
| Reparto por área y por proxy | **Bien**: serie aparte marcada como repartida, con procedencia por valor. La copia del algoritmo en la app está atada con casos dorados compartidos. Los proxies de reasignación solo existen para España |
| Fórmulas con tipos | **Bien**: árbol tipado, operadores cerrados, recomposición desde operandos. Solo admite indicadores |
| Reasignaciones, fusiones y unidades virtuales | **Bien**: núcleo puro con un único punto de inyección y 80 tests. Arrastra cuatro funciones electorales dentro |
| Procedencia de cada celda | **Bien** para indicadores. Lo electoral y las fronteras tienen otro camino sin trazabilidad al fichero |
| Reglas de reparto de escaños | **Es complejidad propia del dominio electoral, no del núcleo.** El motor es puro y bueno. La regla está en código aunque la BD ya la tiene |
| Volumen de geometría | **Propio**: 36.446 secciones no se pintan de golpe. Las guardas existen, pero por nombre de nivel |
| Historia como afirmaciones con incertidumbre | **Bien** en la BD. Es propio del dominio histórico |

### Lo que es un apaño

- **El dominio binario y sus excepciones**: sin métrica es electoral, salvo con la lente Gobierno, salvo con la fuente OHM.
- **Tres coordenadas de tiempo** con tres campos auxiliares para sincronizarlas.
- **Códigos sintéticos** `CA:`, `AGG:`, `ADM:`, `VIR:` y `FUS:` para que un código de texto sin nivel no choque.
- **Dos Españas**: `ES` en el grafo y `ESP` en el mapa, y tres nombres para el nivel raíz.
- **Consultas gemelas**: cada geometría española con su petición de resultados, y cada nivel con su consulta con nombre.
- **Items electorales vacíos** para poder pintar un indicador en un país.
- **Dos componentes de Series, dos sistemas de fórmula y dos editores de clasificación** tras el mismo hueco de la interfaz.
- **Espejos en código de datos que ya están en la BD**: alias, expresión por defecto, nombres de fuentes, etiquetas de nivel.
- **Rutas por nivel**: `/api/ccaa` y `/api/subregiones` para el mismo concepto.
- **Enumerar las hijas de una ubicación pidiendo resultados electorales.**

### Lo que ya está generalizado y no hay que tocar

- **Expresiones**: rótulo y selector por ejes desde el vocabulario de la BD, en `lib/core/rotuloExpresion.ts:101` y `facetasExpresion.ts:141`.
- **Fuentes**: combinación, cobertura y elección por datos, en `lib/core/fuentes.ts:283` y `resolucionFuente.ts:124`.
- **Fórmulas**: `lib/core/formula.ts`.
- **Jerarquía como álgebra**: padre explícito, `parentLevel` y `childLevel`, en `lib/core/hierarchy.ts:493-511`.
- **Agregación genérica**: `agregarPorPadre` en `lib/core/ambito.ts:832`.
- **Reasignación y fusión**: `aplicarReasignaciones` en `lib/core/reasignacion.ts:322` y `componerFrontera` en `lib/core/frontera.ts:58`.
- **Linaje y licencias**: `lib/core/linaje.ts:389-413` y `licencias.ts:160`.
- **El cargador de divisiones parametrizado** de `lib/query/useTerritoryData.ts:819`: es el modelo para todos los niveles.
- **Ocho grupos de rutas**: acceso, agentes, asentamientos, escenarios, i18n, ingesta, saved-views y territorios.
- **Componentes genéricos**: `SelectorExpresion`, `FuentesDato`, `ClasesDatoEditor`, `calculos/*`, `SeriesDatos`, `FranjaCifra`, `MapTooltip`, `LineChart`, `BarChart` y todo `ui/*`.
- **En la BD**: el modelo único de entidades, `v_observacion`, el vocabulario de dimensiones, ediciones y preferencias, los flags de licencia y `analysis.*`.

## 5. Arquitectura objetivo

### Un único contrato de datos

Una fila neutra sustituye a `ResultadoAmbito`:

```ts
type Ubicacion = { id: number; nivel: number; codigo: string; nombre: string; padre: number | null };
type Celda     = { v: number | string | null; origen: Origen; fuente?: string; licencia?: Flags };
type Fila      = { ubicacion: Ubicacion; valores: Record<ClaveMedida, Celda> };
type Vista     = { filas: Fila[]; geom: FeatureCollection; medidas: MedidaDesc[]; cargando: boolean; error?: Error };
```

`useTerritoryData` se queda como punto único, con ese contrato declarado y no inferido. Dentro pasa a componer tres piezas: un cargador de ubicaciones y geometría por ámbito y nivel, un cargador de celdas por medida, y el resolvedor del escenario. Los campos por nivel español desaparecen del contrato.

### Cuatro rutas generales

| Ruta | Parámetros | Sustituye a |
|---|---|---|
| `/api/catalogo` | Ninguno o un tema | Catálogo de `/api/indicadores`, `/api/elections`, `/api/geom/fuentes`, `/api/hist/anios` |
| `/api/ubicaciones` | `ambito`, `nivel` o `hijos`, `fuente`, `asOf`, `q` | `/api/hierarchy`, `/api/ccaa`, `/api/subregiones`, `/api/buscar` |
| `/api/geom` | Los mismos más `bbox` y `simplify` | Las cinco ramas por nivel de la ruta actual y `/api/world/paises` |
| `/api/datos` | `medidas`, `ubicaciones` o `ambito` y `nivel`, `periodo` o rango, `fuente`, `agregar`, `asOf` | Valores de `/api/indicadores`, `/api/results`, `/api/simulador-baseline`, la serie de `/api/agentes` |

La respuesta de datos lleva una cabecera de series con indicador, expresión, unidad, fuente, licencia y resolución, y filas largas de serie, ubicación, periodo y valor. Una ubicación se direcciona como `nivel:codigo` o `id:N`, que es la gramática que ya usa `/api/gobierno`. La licencia se decide en un único paso para todo lo servido.

Las rutas actuales no se borran de golpe. Primero pasan a ser adaptadores finos sobre las generales, con un test de paridad, y se borran cuando no les queda ningún consumidor.

### Dónde viven los dominios

```
web/lib/core/         núcleo puro: celda, medida, jerarquía, agregación, fórmula, escenario
web/lib/dominios/
  registro.ts         interfaz Dominio y registro
  electoral/          medidas, apportion, swing, bloques, paneles, plantillas, i18n
  historico/          polities, relaciones, mandatos, lente Gobierno, ficha
```

Interfaz mínima de un dominio:

- **Medidas**: descriptores con tipo de valor, magnitud, eje de categorías y codificación en el enlace.
- **Tiempo**: periodos con dato y cuál está vigente en un año.
- **Agregación**: una regla propia para sus medidas, por ejemplo re-reparto o distrito único.
- **Escenario**: sus operaciones y cómo se resuelven sobre las celdas.
- **Vista**: codificaciones de color, secciones de Inspector, paneles, columnas de partida y plantillas de consulta.
- **Capacidades y créditos.**

El núcleo no importa nada de `dominios/`. Una regla de lint lo comprueba.

### Qué pasa a ser dato o configuración

| En la línea base, en código | Pasa a |
|---|---|
| `INDICADOR_AGG`, `PCT_PIB`, `PESO_DE_NORMALIZACION`, `AGG_POR_EXPRESION`, el prefijo `precio_` | Columnas del catálogo y del vocabulario en la BD |
| `aliasIndicadores.ts`, espejo de `expresion_defecto` | Lectura de lo que ya hay en la BD |
| `presetsIndicador.ts`, `seo/destacados.ts` | Expresiones destacadas en la BD |
| `relaciones.ts` | Se deduce de la normalización. Las electorales van al módulo |
| `vistasDefecto.ts`, presets del Inspector | Vistas guardadas de sistema en `analysis.saved_view` |
| `conNivelesDelMundo`, `conCircunscripciones`, tipo `Nivel` | Niveles servidos por ámbito y cartografía |
| `TOLERANCIA_NIVEL`, bandas de zoom, grosor de frontera | Derivados del encuadre, del número de features y de la profundidad |
| Fuente histórica y cartografía por defecto por nombre | Capacidades y marca en un catálogo de cartografías |
| Regla de reparto, colores de partido, familias de sigla | Lectura de `elections.*` desde el módulo electoral |

### Cómo se resuelve la jerarquía sin escalera española

1. La vista tiene un ámbito, que es una entidad, una cartografía y un año.
2. `/api/ubicaciones` devuelve los niveles que existen bajo ese ámbito para esa cartografía y ese año: profundidad, etiqueta local, número de unidades, si hay geometría y si hay dato.
3. La app pinta el nivel pedido con el cargador genérico. El zoom, la tolerancia y el grosor salen de la profundidad y del número de unidades, no del nombre.
4. España deja de ser especial: sus comunidades son el nivel 1 del IGN, igual que las regiones son el nivel 1 de Francia con CGAZ.
5. Una circunscripción es una entidad con vigencia. Su nivel lo declara la jurisdicción de la elección, no una rama del pipeline.

### Piezas que se reutilizan tal cual

`useTerritoryData` como punto único y su proveedor, todo lo listado como ya generalizado en la sección 4, el modelo único de entidades y `v_observacion` como base de la vista de datos, `lib/territorios/consulta.ts` como semilla de las rutas de ubicaciones y geometría, y `apportion.ts` como núcleo del módulo electoral.

### Por qué no reescribir

La aplicación tiene más de cien mil líneas y miles de tests, de los que una parte grande protege núcleo que funciona; una reescritura tiraría esa red. Solo una pieza merece reescribirse por dentro: la función `useTerritoryDataDe`, que se sustituye en la fase 3 por la composición de tres piezas tras el mismo contrato y con las URLs fijadas por tests dorados.

## 6. Plan de migración por fases

Cada fase es un *strangler*: lo nuevo entra al lado de lo viejo, un test de paridad demuestra que da lo mismo, y solo entonces se borra lo viejo. Ninguna fase deja la app rota ni exige a la siguiente para funcionar.

| Fase | Qué hace | Repos | Riesgo |
|---|---|---|---|
| 0 | Red de seguridad y regla de equipo | app | Bajo |
| 1 | Metadatos del dato como dato | app, ingesta | Bajo |
| 2 | Estado neutro, fila neutra y registro de dominios | app | Alto |
| 3 | Ubicación por entidad y niveles como dato | app, ingesta | Alto |
| 4 | Ruta general de datos y línea temporal única | app, ingesta | Medio |
| 5 | Lo electoral como módulo sobre el núcleo | app, ingesta | Medio |
| 6 | Histórico, gobierno y cartografías con fecha | app, ingesta | Medio |

El orden sigue el valor entre el riesgo. Las fases 0 y 1 son baratas y quitan el caso más citado. La 2 es la que permite publicar. La 3 es la más cara y la que más casos borra. La 4 y la 5 dependen de la 2 y de la 3. La 6 puede ir en paralelo con la 5.

### Fase 0 · Red de seguridad y regla de equipo

- **Entra**: los tests de caracterización que faltan y el lint de literales con lista trinquete.
- **No cambia** ningún comportamiento.
- **Tests nuevos**: tabla dorada de agregación sobre el catálogo entero; URLs que pide el punto único con un indicador activo, por nivel; mismo valor en mapa, Tabla, Series, Inspector, ficha de hover y exportación; jerarquía sobre una respuesta real grabada; matriz del dominio; corpus dorado de enlaces.
- **Por qué primero**: hoy el punto único se ejercita casi solo sin métrica, `InspectorPanel.tsx` no tiene ningún test y `queries.ts` va siempre sustituida.

### Fase 1 · Metadatos del dato como dato

- **Entra**: tipo de magnitud, regla de agregación y peso servidos con el catálogo. Alias y expresión por defecto leídos de la BD. Expresiones destacadas como dato.
- **Borra**: `INDICADOR_AGG`, `PCT_PIB`, `PESO_DE_NORMALIZACION`, `AGG_POR_EXPRESION`, el prefijo `precio_`, el valor por defecto «suma», `aliasIndicadores.ts`, el espejo de `claveIndicador.ts:92` y `presetsIndicador.ts`.
- **Prueba de igualdad**: la tabla dorada de la fase 0 da lo mismo leyendo de la BD, salvo los 14 indicadores que hoy se suman por error, que se listan y se aprueban uno a uno.
- **Casos**: grupo I casi entero, 80.

### Fase 2 · Estado neutro, fila neutra y registro de dominios

- **Entra**: «sin dato» como estado propio. La fila `Ubicacion` más `valores`. El contrato del punto único declarado. Un registro de dominios donde lo electoral registra sus medidas, lentes, paneles, secciones y plantillas.
- **Borra**: el dominio binario y sus tres excepciones, los items electorales vacíos, las listas de métricas por vista, el `switch` de bloques del Inspector, `lib/dhondt.ts` y el vocabulario de la Fase 0 en `lib/core/types.ts`.
- **Convive**: `ResultadoAmbito` sigue existiendo dentro del módulo electoral, con un adaptador a la fila neutra.
- **Prueba de igualdad**: las URLs doradas no cambian con una elección activa. Con el módulo electoral apagado, ninguna vista pide `/api/results`, `/api/elections` ni `/api/simulador-baseline`.
- **Coste de datos**: sube la versión del esquema del workspace, con traducción de escenarios guardados.
- **Casos**: grupos A, B y E, 96, y parte del K.

### Fase 3 · Ubicación por entidad y niveles como dato

- **Entra**: `/api/ubicaciones` y `/api/geom` generales sobre el modelo único. Identidad por id de entidad. Un cargador genérico por nivel dentro del punto único.
- **Borra**: el tipo `Nivel` cerrado, `conNivelesDelMundo`, los prefijos sintéticos, los puentes `ES` y `ESP`, las consultas con nombre por nivel, las cinco funciones de geometría por tabla, `/api/ccaa`, `/api/subregiones`, `/api/world/paises`, las tolerancias y bandas de zoom por nombre, y las dos rutas de administración sin consumidor.
- **Orden interno**: primero el servidor en paralelo con paridad de respuestas, luego el cliente nivel a nivel empezando por las divisiones, que ya son genéricas, y España la última.
- **Prueba de igualdad**: paridad de las rutas nuevas contra las viejas para un conjunto fijo de peticiones. Jerarquía dorada idéntica. Comparador de dos builds con Playwright sobre la misma BD.
- **Casos**: grupos F, G y H, 217.

### Fase 4 · Ruta general de datos y línea temporal única

- **Entra**: `/api/datos` con ubicaciones por periodos y varias medidas. Un solo resolvedor de fuente y un solo paso de licencia. Un año de vista que mueve dato, jerarquía y fronteras.
- **Borra**: el abanico de peticiones de las series, el segundo camino del dato del explorador, las tres copias de la prioridad de fuente, y dos de las tres coordenadas de tiempo.
- **Prueba de igualdad**: paridad con `/api/indicadores` y mismo valor en todas las vistas.
- **Casos**: grupos D y J y parte del C, unos 55.

### Fase 5 · Lo electoral como módulo sobre el núcleo

- **Entra**: votos, escaños y censo como medidas con eje partido, servidos por `/api/datos`. La elección como periodo de esas medidas. La simulación como operación de escenario del módulo, con la regla leída de la BD.
- **Borra**: `/api/results`, `/api/simulador-baseline`, `/api/elections`, las consultas gemelas, `esElectoral` en el pipeline, `SeriesElectoral`, las métricas entre elecciones y el segundo sistema de fórmulas.
- **Prueba de igualdad**: dorado electoral con datos reales: mismos escaños por circunscripción y total para las diez generales.
- **Casos**: grupo C y el resto del K, unos 70.

### Fase 6 · Histórico, gobierno y cartografías con fecha

- **Entra**: «cartografía con fecha» como capacidad del catálogo. La lente Gobierno como medida categórica. Lo histórico como módulo registrado.
- **Borra**: los literales de fuente histórica, la consulta aparte de OHM en geometría, la ruta y los colores propios de Gobierno.
- **Casos**: grupo L y el resto del H.

### Migraciones que hay que pedir a la ingesta

| # | Migración | Fase | Qué desbloquea |
|---|---|---|---|
| 1 | Tipo de magnitud, regla de agregación y peso: por indicador, por valor de `normalizacion` y por expresión | 1 | Borrar `INDICADOR_AGG` y derivados |
| 2 | Expresiones destacadas con rótulo, tema y orden del indicador | 1 | Borrar atajos y destacados |
| 3 | Columna de tipo en `analysis.escenario` y versión de esquema consultable | 2 | Borrar el valor mágico y las capturas de errores |
| 4 | Niveles por ámbito y cartografía, catálogo de cartografías, y funciones «niveles de X» e «hijas de X» por fuente y fecha | 3 | Borrar `adm1` inyectado y la escalera |
| 5 | Observación por entidad obligatoria, clase de entidad, `nacional` fundido con el país, ámbito en la cobertura del catálogo | 3 | Un solo cruce entre dato y geometría |
| 6 | Índice espacial y geometría simplificada a varias resoluciones en `geo.entidad_frontera`; una entidad por territorio | 3 | Una sola ruta de geometría |
| 7 | Función de fuente resuelta por año; frecuencia tipada y fecha obligatoria | 4 | Un resolvedor y un eje de tiempo |
| 8 | Vista de resultado por entidad con participación genérica; Congreso en la tabla genérica | 5 | Una sola ruta de datos |
| 9 | Fuente y licencia únicas para datos, cartografía e historia | 6 | Una sola puerta de licencia |
| 10 | Tabla de unidades y tabla de proxies de reparto | Después | Conversión al combinar fuentes |

Las migraciones 1, 2, 3 y 4 son aditivas. La 5 y la 8 tocan tablas grandes y necesitan ensayo con copia.

### Tests que cambian y tests que protegen

- **Protegen el núcleo y no se tocan**: 70 ficheros y 1.087 casos. Agregación pura, jerarquía por datos, reasignaciones, fusiones, fuentes, eje de tiempo y fórmulas.
- **Fijan comportamiento a medida y se reescriben o se mueven**: 17 ficheros y 123 casos. Los principales: `dominio.test.ts:21`, `indicadores.test.ts:28` y `:37`, `territoryDataCircunscripcion.test.tsx:187`, `hierarchy.test.ts:111`, `pasosAmbito.test.ts:80`, `tolerancias.test.ts:16`, `zoomNav.test.ts:13`, `presetsIndicador.test.ts:8` y `vistaHistorica.test.ts:12`.
- **Mixtos**: 44 ficheros y 1.034 casos. Se parten: lo general se queda y lo electoral se va con el módulo.
- **Se mueven sin cambiar**: 23 ficheros del dominio electoral y 18 del histórico.
- **Ajenos**: 113 ficheros de operación.

El detalle por fichero está en el anexo del censo de tests. El CI corre tipos, lint y vitest, sin build, sin BD y sin e2e. Los e2e solo afirman estructura, nunca valores.

## 7. Regla de equipo y cómo se comprueba

> **Nada nuevo a medida.** Si un dato, un nivel, un país, una fuente o un dominio necesita algo especial, se generaliza el núcleo o se registra en un módulo de dominio. Si no cabe en ninguna de las dos, no entra.

Cómo se comprueba, reutilizando lo que ya hay en `web/eslint.config.mjs`:

1. **Lint de literales con lista trinquete.** Tres reglas nuevas con el plugin propio de las líneas 11 a 17: literal de código de indicador, literal de nivel y comparación de dominio. Van en error en todo el código salvo en una lista de ficheros permitidos, como la `I18N_MIGRADOS` de la línea 71 pero al revés. La lista nace con los ficheros de hoy y solo puede encoger.
2. **Test de inventario.** Un test que recorre el árbol, cuenta los literales por fichero y los compara con un JSON de referencia. Falla si un recuento sube o si aparece un fichero nuevo. Sigue el patrón de `acceso.test.ts:24-39`.
3. **Importaciones prohibidas.** Con `no-restricted-imports`, como en las líneas 370 a 388: `lib/core` no importa de `lib/dominios`, y nadie fuera del módulo electoral importa `apportion`, `swing` ni sus tipos.
4. **Test de catálogo en la ingesta.** Tras la fase 1, un test de pytest exige que todo indicador tenga tipo de magnitud y regla. Un indicador sin regla no se publica.
5. **Una línea en `CLAUDE.md` del repo** con la regla y el enlace a `docs/nucleo.md`, para que se lea antes de tocar código.
6. **Cada fase baja el trinquete.** El criterio de «hecho» de cada fase incluye cuántos ficheros salen de la lista.
