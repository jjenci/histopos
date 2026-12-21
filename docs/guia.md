# Histopos: guía de entrada

Para quien llega al proyecto: qué es, cómo está montado, cómo se trabaja en él, qué reglas
sigue el código y qué está abierto. El detalle de cada parte está en el documento que se
enlaza en cada sección.

## 1. Visión

**Histopos es una base de datos y un explorador de cualquier dato ligado a una ubicación y a
un tiempo.** La pregunta que responde es general:

> *dado un dato (población, renta, PIB, deuda, votos, fronteras, gobernantes…), enséñamelo
> **donde** ocurre y **cuándo** ocurre, déjame agregarlo, cruzarlo, filtrarlo, moverlo de
> sitio en un escenario y guardar el análisis.*

Tres patas:

1. **Almacenar.** Una base común donde cualquier fuente entra por la misma tubería (captura →
   evidencia → propuesta → canónico) y todo dato queda ligado a una ubicación, un periodo y
   una serie con licencia trazable. Es el trabajo de
   [histopos-ingest](https://github.com/jjenci/histopos-ingest).
2. **Explorar.** Un mapa coroplético, o por asentamientos, con una escalera de niveles
   territoriales desde el mundo hasta la sección censal, una sola línea de tiempo del 3000 a. C.
   a 2031, inspector, tabla, series y dispersión. Todas las vistas leen la misma resolución.
3. **Analizar.** Métricas derivadas, consultas, grupos, clases de valor, fusiones,
   reasignaciones de ubicación y escenarios versionables. En el dominio electoral, además,
   simulación con D'Hondt.

Este repositorio es la segunda y la tercera pata: la interfaz y la API de lectura.

## 2. El modelo en un minuto

```
observación = indicador × expresión (dimensiones) × ubicación × periodo × serie (fuente + licencia + edición)
```

- El **catálogo de indicadores** dice *qué* se mide. Las **dimensiones** dicen *cómo se
  expresa* (un solo `pib`, no un código por combinación). La **serie** dice *quién* lo
  publica, *a qué nivel*, *con qué licencia* y *en qué edición*.
- La **jerarquía de ubicaciones es un dato**: niveles y aristas padre → hijo con fuente y
  vigencia. Qué es una «división» de un país depende de la cartografía que elija el usuario.
- **Modelo único de entidades** (`geo.entidad*`): identidad, jerarquía, códigos por esquema,
  fronteras por fuente y vigencia para países, divisiones, entidades históricas y
  asentamientos.
- **Historia** (`hist.*`): afirmaciones con fuente, licencia y confianza, no hechos. Fechas
  con margen (`earliest`/`latest`) y final exclusivo. Lo que no se sabe se dice: cobertura,
  «sin fecha», «repartido».
- **Licencia**: obligatoria por serie, más cuatro indicadores de tres estados por fuente y
  serie (redistribuible, derivable, comercial, copyleft). `NULL` cierra la puerta.
- **Los dominios se apoyan en esos ejes.** `elections.*` añade candidaturas, resultados y
  reparto; el histórico, fronteras con fecha, relaciones y mandatos.

Detalle: [modelo-datos.md](modelo-datos.md). Vocabulario del código: [nucleo.md](nucleo.md).

## 3. Mapa del sistema

Dos repositorios sobre **una misma base de datos** (red de Docker `datamaps_net`):

```
histopos (este repositorio)               histopos-ingest
  web      Next.js 16, :3000                ingest   Python + GDAL, bajo demanda
  db       PostgreSQL 16 + PostGIS  ◄────   migrate  golang-migrate, bajo demanda
  adminer  :8081, solo desarrollo           worker   sondea ops.job
                                            ▲ DUEÑO del esquema (db/migrations)
```

- **Quién escribe qué.** La web se conecta con el rol `app_web` (`DATABASE_URL_WEB`), que
  solo puede escribir lo que la aplicación escribe: `analysis.*`, `ops.*` y `meta.*`; las
  ediciones de `/admin` sobre `elections.*`, `indicadores.indicador` y `geo.*`; y, desde
  `/ingesta`, el estado y la evidencia de licencia de las fuentes y la marca de revisado de
  los registros sin mapear. Todo lo demás lo escribe la ingesta. El reparto lo impone
  Postgres, no el código ([arquitectura.md](arquitectura.md)).
- **La aplicación nunca ejecuta procesos.** Encola en `ops.job` y el worker de la ingesta
  ejecuta una lista cerrada de comandos.
- **Acceso.** `web/proxy.ts` es la puerta única. Exige la credencial de operador para
  escribir y para leer `/api/admin/**` y `/api/ingesta/**`; las páginas `/admin` e `/ingesta`
  redirigen a `/acceso`. La credencial es `Authorization: Bearer <DATAMAPS_ADMIN_TOKEN>` o la
  cookie `dm_sesion` que pone `POST /api/acceso`, un sello HMAC con caducidad de 30 días
  (`web/lib/acceso.ts`). Subir `DATAMAPS_SESION_GENERACION` revoca todas las sesiones. Sin
  token configurado, en desarrollo la puerta deja pasar y en producción responde 503.
- **Licencia.** Si un dato se sirve o no lo decide un único sitio, `web/lib/datos/licencia.ts`,
  igual para datos y para geometría. Lo que no se puede redistribuir responde 451. Con
  `DATAMAPS_MONETIZA` deja de servirse también lo que no permite uso comercial. Las fronteras
  históricas con licencia no comercial están apagadas salvo `DATAMAPS_PERMITIR_NO_COMERCIAL=true`
  ([CREDITS.md](../CREDITS.md)).

### Dónde está cada cosa

```
web/
├── app/
│   ├── (es)/  (en)/     los dos árboles de idioma: / (workbench), /inicio (portada),
│   │                    /explorador, /admin, /ingesta, /acceso
│   └── api/             acceso · admin/* · agentes/* · asentamientos · catalogo ·
│                        clasificacion-sistema · datos · escenarios · geom (+efectiva, fuentes) ·
│                        hist/* · i18n/catalogo · indicadores · ingesta/* · procedencia ·
│                        salud · saved-views · territorios/version · ubicaciones
├── components/
│   ├── workbench/       el armazón (ux-workbench.md)
│   ├── panels/          el contenido de los paneles y su registro
│   ├── map/             MapCanvas, controles, menú de ubicación, comparación
│   └── explorador/ ingesta/ territorios/ admin/ portada/ marca/ charts/ ui/
├── lib/
│   ├── core/            núcleo puro, sin React ni dominios
│   ├── datos/           servir un dato: resolución de fuente, periodos, licencia
│   ├── dominios/        electoral (motor de reparto en electoral/motor/) e historico
│   ├── store/ query/    Zustand por slices · React Query (useTerritoryData es el punto único)
│   ├── i18n/            diccionarios es/en, formato y rutas
│   └── queries.ts db.ts acceso.ts licencias.ts
├── e2e/                 recorrido visual con Playwright
├── trinquete/           la lista «a medida» y las reglas del lint
└── proxy.ts             la puerta única
```

### Apagar un dominio

Lo electoral y lo histórico son módulos de dominio ([nucleo.md § 8](nucleo.md)). Un build
puede apagar los que no quiera con `NEXT_PUBLIC_DOMINIOS_APAGADOS`: ids separados por comas
(`electoral`, `historico`); vacía, todos encendidos.

- **Qué apaga.** Todo lo que aporta el dominio: medidas, lentes, paneles, secciones del
  Inspector, columnas, plantillas, leyendas y créditos. Lo guardado con ellas se lee como
  «sin dato».
- **Sus rutas dan 404.** `proxy.ts` responde 404 a las rutas de la API que declara el
  manifiesto del dominio (`rutasApi`), con cualquier método y credencial. Electoral:
  `/api/clasificacion-sistema` y `/api/admin/{partidos,bloques,espectro}`. Histórico:
  `/api/hist` y `/api/admin/hist`. La aplicación tampoco las pide.
- **Se fija en el build.** Es una variable `NEXT_PUBLIC_`: Next la incrusta al compilar y no
  cambia en ejecución. En la imagen de producción entra por el `ARG` de `web/Dockerfile`:
  `docker build --build-arg NEXT_PUBLIC_DOMINIOS_APAGADOS=historico web`.

## 4. Cómo trabajar

**Levantar el stack.** La receta está en el [README](../README.md#puesta-en-marcha): `.env` a
partir de `env.example`, `docker compose up -d db`, esquema y datos con `db/bootstrap.sh` de
histopos-ingest, y `docker compose up -d web`. El servicio `web` del compose base es el
servidor de desarrollo con el código montado; `docker-compose.prod.yml` lo cambia por la
imagen `standalone`.

**Comprobar un cambio.** Lo mismo que corre el CI, dentro del contenedor:

```bash
docker exec datamaps-web sh -c "cd /app && npx tsc --noEmit && pnpm lint && pnpm test"
```

- Los tests de vitest no necesitan base de datos. Los que comparan contra una BD real
  (`*Bd.test.ts`) se saltan salvo que se les dé su variable `DATABASE_URL_*_TEST`.
- `scripts/diseno/verificar.sh <checkout> [--e2e]` hace la verificación entera en un
  contenedor aparte, con un cerrojo para que dos verificaciones no se pisen
  ([e2e.md](e2e.md)).
- El recorrido visual (`pnpm e2e`) abre la aplicación real (build de producción) con
  Chromium, hace sus capturas y falla si una respuesta propia da error o salta un error de
  página o de consola ([e2e.md](e2e.md)).
- `next build` no corre en el CI. Antes de desplegar, construye la imagen de producción.

**Estado de la base de datos.** Con el stack arriba:

```bash
docker exec datamaps-db psql -U datamaps -d datamaps -c "
  SELECT 'migracion', version::text FROM schema_migrations
  UNION ALL SELECT 'indicadores', COUNT(*)::text FROM indicadores.indicador
  UNION ALL SELECT 'series',      COUNT(*)::text FROM indicadores.fuente_serie
  UNION ALL SELECT 'observ.',     COUNT(*)::text FROM indicadores.observacion
  UNION ALL SELECT 'elecciones',  COUNT(*)::text FROM elections.eleccion
  UNION ALL SELECT 'entidades',   COUNT(*)::text FROM geo.entidad;"
```

Migraciones, cargas, copias de seguridad y restauración son del repositorio de ingesta
(`docs/operacion-bd.md`).

## 5. Convenciones

> **Nada nuevo a medida.** Si un dato, un nivel, un país, una fuente o un dominio necesita
> algo especial, se generaliza el núcleo o se registra en un módulo de dominio. Si no cabe en
> ninguna de las dos, no entra.

- **El dato genérico es el centro.** Un indicador nuevo no toca código de la aplicación: se
  declara en el catálogo, se ingiere y aparece en el selector. Un literal de indicador,
  nivel, país, fuente o dominio fuera de un módulo de dominio es un caso a medida. Lo vigilan
  las reglas `nucleo/*` del lint y la lista `web/trinquete/a-medida.json`, que solo encoge
  ([nucleo.md § 9](nucleo.md)).
- **El núcleo no conoce los dominios.** `lib/core/**` no importa de `lib/dominios/` ni de
  `components/`, ni React en ejecución. Un dominio se registra y aporta medidas, lentes,
  paneles y operaciones de escenario; no cambia cómo se resuelve una celda.
- **Un único punto de resolución.** Toda vista pide sus valores por `useTerritoryData`, que
  los pide a `/api/datos`. Nadie compone el dato por su cuenta.
- **El dominio se deriva del dato**, no es un modo: cambiar de dato es cambiar de dominio
  (`lib/core/dominioActivo.ts`).
- **La fuente elegida es una preferencia.** El servidor puede sustituirla si no cubre el año
  o el nivel y siempre lo declara (`resolucion`). Nunca en silencio.
- **Agregación por regla declarada.** Los extensivos suman, los intensivos ponderan, y una
  medida sin regla no se agrega. La regla es dato del catálogo, no código.
- **Fórmulas con un conjunto cerrado de operadores**, sin lenguaje propio
  (`lib/core/formula.ts`). Una fórmula nunca se suma: se recompone desde sus operandos
  agregados.
- **Reasignar ubicaciones solo en el escenario.** Cambiar lo canónico es otra puerta
  (`/admin/territorios`).
- **Licencia como indicadores, no como texto.** El texto se enseña; los indicadores deciden.
- **Geometría como GeoJSON simplificado en servidor**, no teselas vectoriales.
- **Textos**: toda cadena visible pasa por el diccionario (`lib/i18n`), en español y en
  inglés ([i18n.md](i18n.md)). Los comentarios y la documentación van en español.
- **Diseño**: tokens, componentes y patrones en [diseno-producto.md](diseno-producto.md); la
  marca, en [marca.md](marca.md).

## 6. Qué está abierto

- **Generalización en curso.** Quedan casos a medida en el código: su inventario está en
  [generalizacion-inventario.md](generalizacion-inventario.md), el plan por fases en
  [generalizacion.md](generalizacion.md) § 6 y el recuento vivo en
  `node scripts/nucleo/trinquete.mjs --medir` (desde `web/`).
- **Autenticación de operador único.** Un secreto compartido, sin usuarios, roles ni
  revocación individual. Las cuentas de usuario no existen.
- **El dominio histórico está en beta** y la interfaz lo etiqueta así.
- **Textos legales en borrador.** [legal/](legal/) tiene el aviso legal, la privacidad, las
  condiciones de la API y la licencia de las exportaciones con marcadores por rellenar y
  puntos por revisar con un profesional.
- **CI sin build ni recorrido visual.** `next build` y `pnpm e2e` se corren a mano
  ([e2e.md](e2e.md), «Ruta hacia CI»).
- **SEO**: lo pendiente está al final de [seo.md](seo.md).
- **Claves heredadas en el navegador.** El store migra una clave antigua de `localStorage`
  (`web/lib/store/index.ts`) y la puerta acepta todavía el sello de sesión v1 con la
  generación `0` (`web/lib/acceso.ts`). Las dos transiciones se pueden retirar.
- **Datos y fuentes**: lo pendiente de cada fuente (cobertura, cargas, licencias por
  confirmar) se lleva en el repositorio de ingesta.
