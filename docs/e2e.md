# Smoke test visual (`pnpm e2e`)

Una red de seguridad corta, no una suite: 7 flujos que abren la app real (build de producción), más el flujo 8
(`sidebar-secciones`), hacen sus capturas y **fallan** si una respuesta del propio origen devuelve >= 400, si salta
un `pageerror` o un `console.error`, o si la leyenda no aparece. Con `E2E_TEMA=ambos` corre todo en claro y en
oscuro, los flujos 1 y 3 también en un móvil (390 × 844) y una tablet (900 × 1200), y el 7 en el móvil: 26 tests en
total (24 del smoke y 2 del flujo 8). No sustituye a los ~3.700 tests de vitest (núcleo y componentes sobre jsdom, sin WebGL).

- Código: `web/e2e/smoke.test.mjs` (flujos y bloque `ESCENARIOS`), `web/e2e/sidebar-secciones.test.mjs` (flujo 8,
  los paneles del rail) y `web/e2e/lib.mjs` (Chromium, vigilancia de errores, capturas).
- Corredor: `node:test` de Node 22; cliente: `playwright-core` 1.48.0 (exacta, sin descargar navegadores).
  No hay `@playwright/test`: se reutiliza un Chromium que ya exista en la máquina.
- Vitest no lo recoge (`exclude: ["e2e/**"]` en `web/vitest.config.ts`).

## Los flujos y qué afirman

| # | Flujo y paso (captura) | Se afirma por DOM | PR |
|---|-------|-------------------|----|
| 1 | Carga de `/` (`1-carga`) | `canvas` visible, `leyenda` con texto, sin errores | 0 |
| 1 | `1b-grupos` | el rail «Secciones de análisis» tiene **cinco** botones; Grupos baja hasta la región «Unidades del escenario» | 17 |
| 1 | `1c-onboarding`, `1d-onboarding-cinta`, `1e-onboarding-cifra` | ⋯ › Ayuda abre los tres pasos: diálogo sin `aria-modal`, «Ya sé usarlo», `data-ancla` esperado, a < 40 px de su ancla y dentro de la pantalla; `Esc` lo cierra y devuelve el foco al ⋯ (ver «Onboarding») | 20 |
| 1 | `1c-reparto`, `1d-escenarios` | la pestaña Reparto pinta el hemiciclo (`img` «… escaños: …») y la lista; la sección Escenarios, «Real» y «+ Nueva simulación» | 26 |
| 2 | Cambiar de dato, `d=ind:poblacion` (`2-dato`) | la leyenda nombra «población» y hay `leyenda-clases` o `leyenda-rampa` con su «mediana» | 0, 7 |
| 2 | `2c-teclado` | con el lienzo enfocado, `Enter` entra en el modo Ubicaciones y cada flecha anuncia «N de M en el orden actual» o «No hay ninguna ubicación…»; `Esc` dice «Modo desplazar» | 22 |
| 2 | Un Δ, `d=delta_pct_votos:PSOE:…` (`2b-delta`) | `leyenda-divergente` con «0 = sin cambio» y sus dos extremos; ninguna `leyenda-rampa` | 8 |
| 2 | Inspector con `sel=28&cmp=p:2020` (`2c-inspector`) | la franja lleva cifra, «N.º de M» y la Δ «vs 2020» | 13 |
| 2 | Series, `panel=series` (`2d-series`) | una `figure` con `figcaption` no vacía, una sola marca en el orden de Tab y una flecha mueve el foco | 23 |
| 2 | Lente Gobierno, `l=gobierno` (`2e-gobierno`) | `leyenda-categorica-heredado` con muestra discontinua y sin puntos. **la medida `gobierno` de `/api/datos` es de pega** (`gobiernoDePega`) | 21 |
| 2 | Podio, `el=generales-2023-07-23&sel=28` (`2e-podio`) | las medallas 1º/2º/3º del Inspector escriben 1, 2 y 3 | 28 |
| 3 | Drill: provincias y municipios de Madrid (`3a-provincias`, `3b-municipios`) | Tabla (`role=table`) con filas; el filtro «Filtrar filas» reduce las filas y las restaura | 0 |
| 4 | Histórico 1500, `fr=openhistoricalmap&as=1500` (`4-historico`) | la leyenda dice «Lindes de 1500» y «Ir al año» vale 1500; se omite (`skip`) si OHM da 5xx | 0 |
| 5 | Dos fuentes, `ds` + `fs` (`5-dos-fuentes`) | `leyenda-fuentes` con >= 2 entradas y marcas «de <fuente>» en la Tabla | 0 |
| 5 | `5b-procedencia` | `Enter` sobre el ⓘ de la cabecera de la Tabla abre la ficha de BadgeProcedencia pegada a él y dentro de la pantalla; `Esc` la cierra y devuelve el foco | 12 |
| 6 | Compartir (`6-compartir`) | el enlace de «Compartir esta vista», abierto en un contexto nuevo (sin más `localStorage` que el tema), conserva los parámetros y la leyenda | 0 |
| 7 | Explorador, `/explorador?tipo=entidad&q=Madrid` (`7-explorador`) | abrir la primera fila (dentro de `<main>`) deja un `heading` de nivel 2 no vacío | 0, 14 |
| 9 y 9b | Dos tests (juntos rozaban el tope de 7 min). 9: mapa político ampliado a Europa (`9a-politico-europa`). 9b: el mundo de 1914 de OHM, `n=pais&l=politico&fr=openhistoricalmap&as=1914` (`9b-politico-1914`) y su Europa (`9c-politico-1914-europa`) | `leyenda-politico` dice «color de atlas»; en 1914, además, «Lindes de 1914» (se omite si OHM da 5xx). La ampliación arrastra y pulsa «+» dos veces: es para mirar los colores, no se afirma la cámara | 30 |
| 1, 3, 7 | Responsive, 390 × 844 y 900 × 1200 (`1-carga`, `1b-menu`, `1c-onboarding`, `3a`, `3b` con sufijo `-390` / `-900`; a 390 además `1c-leyenda`, `1d-opciones-mapa` y `7-explorador`) | las reglas de §8 (ver «Responsive») | 19, móvil |
| 8 | `sidebar-secciones` (`8a`…`8e`) | cada sección del rail abre su panel con su título (ver «Flujo 8») | 24, 25, 27 |

Las fuentes históricas de fronteras (`web/e2e/fronteras-hist.test.mjs`, en su propio fichero) necesitan una BD con la migración 160 de la ingesta y las fuentes cargadas. Sin Cliopatria en el catálogo se saltan todas, diciéndolo, porque no hay nada que mirar:

| # | Flujo y paso (captura) | Se afirma por DOM |
|---|-------|-------------------|
| 10 | Una fuente nueva, `n=pais&fr=cliopatria&as=1500` (`10a-cliopatria-1500`, `10b-selector`) | `/api/geom` da lindes; la leyenda lleva la atribución literal del catálogo, los enlaces a la licencia y al origen y «no casa con indicadores»; el selector abierto va por encima de la leyenda: la licencia se lee y la segunda opinión se puede pulsar |
| 11 | Segunda opinión elegida en la interfaz (`11a-segunda-opinion`) | se pide el mismo `/api/geom` con el mismo año; la leyenda enseña las dos fuentes y el trazo; `fr2` viaja en el enlace; CSV, GeoJSON y PNG descargados de verdad: los dos primeros, leídos, llevan la atribución y la licencia de las dos fuentes |
| 12 | Una fecha sin lindes: CShapes en 1500, o Cliopatria en 4500 a. C. con el flag apagado (`12-sin-lindes`) | sigue habiendo mapa, cinta y selector; lo dicen el aviso y la leyenda; ni «Sin datos.» ni la alerta de error |
| 13 | La leyenda más alta posible (`13-leyenda-alta`) | «Mapa base» y «Fronteras» siguen encima, y los créditos se alcanzan desplazando la leyenda |
| 14 | El flag `DATAMAPS_PERMITIR_NO_COMERCIAL` (`14-flag-apagado`, solo apagado) | el catálogo y `/api/geom` dicen lo mismo (200 o 400); apagado, un enlace a CShapes no da error: mapa, aviso y sin esa opción en el selector |
| 15 | `/en` y móvil (`15a-en`, `15b-leyenda-…-390`) | `<html lang="en">` y los enlaces en inglés; a 390, la hoja de la leyenda lleva el bloque de la fuente |

Solo se afirma **estructura**, nunca valores: cuando la BD cambie, cambian las cifras de las capturas, no los tests.
Las capturas van a `web/e2e-out/<fecha>/<flujo>-<tema>.png` (`1-carga-claro.png`, `1-carga-oscuro.png`…; efímeras,
en `.gitignore`) para revisión humana; no hay comparación de píxeles. Por tema son 24 del smoke en escritorio (7 del
flujo 1, 7 del 2, 2 del 3, 2 del 5, 3 del 9 y una de cada uno de los demás), 11 del responsive (8 a 390 y 3 a 900) y 9
del flujo 8: 88 con `ambos`.

### Flujo 8 · `sidebar-secciones` (los paneles del rail)

Para revisar a ojo la paleta y la tipografía de los paneles del workbench, que migran los PRs 24–28 (D5): abre
`?d=ind:poblacion&n=provincia` (el `ESCENARIOS.dato` del smoke) y pulsa una a una las secciones del rail (§3.4: Datos
activos · Consultas · Grupos · Bloques o Clases · Escenarios), con una captura por sección y tema:
`8a-datos-activos`, `8b-consultas`, `8c-grupos`, `8d-clases`, `8e-escenarios` (`-claro.png` / `-oscuro.png`).

| Se afirma por DOM | Solo captura |
|-------------------|--------------|
| el rail «Secciones de análisis» tiene cinco botones; cada uno, pulsado, queda `aria-expanded` y su panel lleva arriba su título (el `aria-label` del botón); sin errores | cada panel |

- En **Consultas**, antes de capturar, crea una consulta («+ Nueva»), le añade una condición y la resalta en el mapa:
  así salen el editor (NOT, operador, valor), los selectores segmentados, los botones con la lente puesta y la tabla
  de coincidencias. Afirma que aparecen el botón NOT, el recuento «N territorios coinciden» y «Desactivar lente».
- En **Grupos**, después de `8c-grupos` (el panel vacío, como en la base), hace dos capturas más:
  `8c-grupos-grupo`, con la primera comunidad del desplegable «+ CCAA…» como grupo y la lista de ámbitos de la BD
  abierta (chip pulsado, botones de acción, lista de ubicaciones con cifras), y `8c-grupos-unidades`, tras «⧉ Fusionar»
  ese grupo (baja a «Unidades del escenario»: chip de la fusión y su desglose). Afirma que aparecen la lista
  «Ubicaciones de … (N)», el rótulo «Ámbitos guardados en BD» y el botón «Deshacer …» de la fusión. La BD solo se lee;
  el grupo y la fusión (como la lente de Consultas) siguen puestos en las secciones que vienen detrás.
- En **Datos activos**, después de `8a-datos-activos` (la parte de arriba del panel), baja hasta «Métricas» y hace
  `8a-datos-activos-metricas`: el constructor de métricas con su MetricPicker, el campo del nombre y «Guardar», y
  debajo «Cómo se colorea el mapa». Afirma que aparece el campo «Nombre de la métrica…». No guarda nada.
- En **Clases**, después de `8d-clases` (sin clasificación, como en la base), crea una («+ Nueva», tramos generados
  con los valores que se ven), que nace aplicada al mapa, y hace `8d-clases-clasificacion`: campos, acciones, el
  conmutador pulsado y el color de cada clase (su paso de la rampa), también en el mapa. Afirma que aparecen
  «→ Grupos de selección» y «● En el mapa». Después la quita del mapa; la clasificación vive en el escenario de la
  página y no toca la BD.
- Los nombres de las secciones se leen del rail, no se fijan: con un dato el clasificador se llama «Clases» y con una
  elección «Bloques».
- Va en su propio fichero: `node --test` lo corre en otro proceso (con su navegador y su calentamiento) y el
  `--test-timeout` cuenta aparte para cada fichero, así que no recorta el margen del smoke. Con `E2E_TEMA=ambos` son
  2 tests y 18 capturas, unos 2-3 min.
- No sustituye a la captura `1b-grupos` del flujo 1, que baja hasta «Unidades del escenario»; la `8c-grupos` es la
  parte de arriba del panel.

### Temas (`E2E_TEMA`)

Cada flujo corre en el tema que diga `E2E_TEMA`: `oscuro` (por defecto, el de siempre: sin nada en `localStorage`
la app arranca oscura), `claro` o `ambos` (cada flujo dos veces, primero en claro y luego en oscuro). El nombre
del test lleva el tema (`1. carga de / : lienzo y leyenda [claro]`) y la captura también.

- Cada contexto recibe un `addInitScript` que escribe `localStorage['datamaps-theme']` (`light` o `dark`) antes de
  que corra ningún script de la página, así que el script antiparpadeo de `app/raiz.tsx` ya pinta el tema
  bueno. Solo escribe si la clave está vacía: un flujo que cambie de tema y recargue conserva el suyo.
- El contexto nuevo del flujo 6 también lleva el tema, y nada más en `localStorage`.
- Tras abrir cada vista se **afirma** el tema (`<html class="dark">` en oscuro, sin la clase en claro): si el init
  script dejase de funcionar, falla el flujo en vez de salir dos capturas iguales.
- Esa afirmación ya cazó un fallo real: el store nacía con el tema guardado, el primer render del workbench no
  casaba con el HTML del servidor (que pinta oscuro), React abortaba la hidratación (#418) y, al rehacer la raíz,
  devolvía `<html>` a `dark`. Ahora el store nace oscuro y recoge el tema tras hidratar (`lib/store/uiSlice.ts`).

### Responsive (diseño §8)

Los flujos 1 y 3 corren además, en cada tema, en un **móvil de 390 × 844** y una **tablet de 900 × 1200**
(`VENTANAS_RESPONSIVE` en `lib.mjs`), cada ventana en su propio contexto, como los temas, y al final del tema para
que los demás flujos corran igual que siempre. El test lleva el tamaño (`1. carga de / : lienzo y leyenda · 390×844
[claro]`) y la captura el ancho detrás del tema (`1-carga-claro-390.png`, `3b-municipios-oscuro-900.png`).

En esas ventanas `comprobarResponsive` **afirma** las reglas medibles de §8: la página no tiene scroll horizontal;
el mapa no baja de 240 × 200; en la vista dividida, el panel va debajo del mapa y a su ancho; y en móvil la
cabecera son dos filas (`data-filas="2"`, ≤ 82 px) y la cinta no pasa de 48 px. En móvil (`comprobarMovil`) afirma
además la versión móvil: el overlay de la leyenda y el chip «Navegación por zoom» no se pintan sobre el mapa, la
leyenda plegada de la BottomBar (`leyenda-movil`) y el ⚙ «Opciones del mapa» están, y ningún chip del lienzo se
cruza con la cinta. La leyenda se localiza según el ancho (`localizadorLeyenda`: `leyenda` en escritorio,
`leyenda-movil` por debajo de 640).

En el móvil, el flujo 1 abre además el ⋯ de la cabecera, comprueba que lleva la vista del lienzo, Compartir y
Exportar, y lo captura (`1b-menu-claro-390.png`); despliega la leyenda desde la BottomBar y la captura
(`1c-leyenda-claro-390.png`); y abre el ⚙ «Opciones del mapa» (`1d-opciones-mapa-claro-390.png`). El flujo 3 a
390 y 900 recorre las asas de la hoja de datos: ⌃ deja el panel a todo el lienzo, ⌄ lo devuelve, «Plegar» deja
la tira de pestañas y tocar «Tabla» en ella vuelve a abrir el panel. El flujo 7 corre también a 390
(`7-explorador-claro-390.png`): los filtros arrancan plegados tras «Filtros» y se despliegan.
Solo cambia el tamaño de la ventana (ni táctil ni `isMobile`): lo que se prueba es la maqueta; la pulsación larga
se prueba en vitest (`lib/__tests__/pulsacionLarga.test.ts`).

### Onboarding (diseño §6.3)

El onboarding arranca cerrado (`onboardingDismissed`, `lib/store/uiSlice.ts`), así que no tapa nada de lo que
afirman los flujos. Al final del flujo 1 (`recorrerOnboarding`), se abre desde ⋯ › Ayuda y se recorren los tres
pasos. Las capturas son `1c-onboarding` (la ficha Dato), `1d-onboarding-cinta` (el asa de la cinta) y
`1e-onboarding-cifra` (el Inspector). Sin ubicación elegida no hay cifra, así que este último paso se ancla al panel.
De cada paso se **afirma** que:

- el diálogo no es modal (sin `aria-modal`) y lleva «Ya sé usarlo»;
- su `data-ancla` es el esperado;
- sale pegado a su ancla (a menos de 40 px) y dentro de la pantalla.

Esc, con el foco dentro, lo cierra y devuelve el foco al ⋯.

En el móvil (390) se abre desde el mismo ⋯ de `1b-menu` y solo se mira el paso 1, `1c-onboarding-claro-390.png`.

### Violaciones de la CSP

`lib.mjs` registra en cada contexto el evento `securitypolicyviolation` y lo apunta como error (`csp: <directiva>
bloquea <uri>`), antes del filtro de ruido: el mensaje de consola de una violación lleva la URL bloqueada y, con
los hosts de teselas en `RUIDO_CONSOLA`, se taparía. Un `console.error` que mencione «Content Security Policy»
también cuenta siempre. Si un flujo falla así, la política de `lib/core/cabeceras.ts` se ha quedado corta (un
host nuevo, un worker); `DATAMAPS_CSP=informe` en el servidor deja ver el fallo sin romper la página.

## Variables de entorno

| Variable | Significado |
|----------|-------------|
| `E2E_BASE_URL` | app a probar (por defecto `http://localhost:3000`). Debe ser un **build de producción**: el dev server no hidrata bien en headless. |
| `E2E_CHROMIUM` | **obligatoria**: ruta al ejecutable de Chromium. |
| `E2E_OUT` | carpeta de capturas (por defecto `e2e-out`, relativa a `web/`). |
| `E2E_TEMA` | `oscuro` (por defecto), `claro` o `ambos`. Ver «Temas». `scripts/diseno/verificar.sh` usa `ambos` por defecto. |

Chromium se lanza con `--no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader
--ignore-gpu-blocklist --disable-dev-shm-usage` (WebGL por software, lento pero suficiente). Contexto nuevo por
flujo, 1440x900, `es-ES`, un flujo cada vez. «Mapa listo» = `canvas` + `leyenda` + red en calma; no hay esperas fijas.

Dos defensas para que las capturas no salgan a medio pintar, que en una máquina pequeña (~1 núcleo, WebGL por
software) pasa aunque la red ya esté en calma (mapa en blanco, Inspector con los códigos crudos en vez de los nombres):

- **Calentamiento**: antes de los flujos se abre `/` una vez, sin afirmar nada, para pagar el arranque de SwiftShader,
  la compilación de shaders y las rutas en frío del servidor.
- **Captura quieta**: `capturar()` repite capturas hasta que la pantalla no cambia en 2 s (tope 60 s; si no se
  aquieta, guarda la última y lo dice en la salida con `# <flujo>-<tema>: la pantalla no se aquieta…`). Un spinner
  cuenta como cambio. Cuesta unos segundos por captura. La misma espera (`esperarQuieta`) va antes de leer algo
  que se compara después: la leyenda del flujo 6 y el número de filas de la Tabla del flujo 3.

## Limitaciones conocidas

- El flujo 4 afirma estructura («Lindes de 1500», año 1500) y **no detecta** que falten polígonos ni que la
  leyenda y el Inspector sigan en modo electoral. Hallazgo: con `fr=openhistoricalmap&as=1500` la leyenda dice
  «Partido ganador» y el Inspector enseña los resultados electorales actuales (posible bug de la app; revisar a
  ojo).
- El salto (`skip`) del flujo 4 solo ocurre si falla un host externo de OpenHistoricalMap; un 5xx de `/api/*` propio falla.
- `net::ERR_ABORTED` del propio origen se ignora (peticiones canceladas por la navegación o React Query).
- `2e-gobierno` no prueba el servidor de la lente Gobierno: intercepta las peticiones de `/api/datos` con la medida
  `gobierno` (fase 6, H7). Con la BD de la 188 puede usar la API real (solo afirma estructura, así que seguirá valiendo).
- `3a-provincias` a 390 px (`d=ind:renta&n=provincia&panel=tabla`) se queda «cargando…» más de 30 s: el test pasa
  (cuenta las filas de la Tabla), pero la captura sale sin coropleta. A 900 carga siempre. Hipótesis sin
  confirmar: a ese ancho España encuadra por debajo del zoom de CCAA y la navegación por zoom colapsa a CCAA y
  pide un agregado reconstruido lento.

## Verificación estándar (`scripts/diseno/verificar.sh`)

En un servidor con Docker y sin Node en el host, el smoke test y los checks del CI se corren con este script,
desde la raíz de cualquier checkout y contra cualquier worktree:

```sh
scripts/diseno/verificar.sh <worktree>                 # install + tsc + lint + vitest (lo mismo que el CI)
scripts/diseno/verificar.sh <worktree> --e2e           # lo anterior + build + servidor + smoke e2e en claro y oscuro
scripts/diseno/verificar.sh <worktree> --vitest lib/__tests__/foo.test.ts ...   # iteración rápida: install + esos tests
scripts/diseno/verificar.sh <worktree> --solo-e2e      # iteración de lo visual: install + build + e2e, sin tsc/lint/vitest
scripts/diseno/verificar.sh --help
```

La última línea es siempre `VERIFICAR OK` o `VERIFICAR FALLO en <paso>`, con código de salida 0 / distinto de 0
(con `--solo-e2e`, `VERIFICAR OK (solo e2e: …)`, que **no** vale como verificación final de un PR);
justo antes salen un resumen con la duración de cada paso y una línea `TIEMPOS paso=segundos …`. Al ser lento,
lo normal es mandarlo a un log y esperar a esa línea:

```sh
scripts/diseno/verificar.sh "$WT" --e2e > "$HOME/.cache/dm-verificar/logs/NN-$(date +%s).log" 2>&1
```

### Qué hace

| Paso | Dónde | Qué |
|------|-------|-----|
| checks | `dm-verif-NN` (`node:22-alpine`, `--memory 2g`, red `datamaps_net`, `--env-file <repo>/.env` o el de `DM_ENV_FILE`) | `corepack pnpm@11 install --frozen-lockfile`, `npx tsc --noEmit`, `pnpm lint`, `pnpm test`: el toolchain del CI (Node 22, pnpm 11), con `CI=true` y sin `NODE_ENV` |
| build (`--e2e`) | el mismo contenedor | `pnpm build` con `NODE_OPTIONS=--max-old-space-size=1536` y la `DATABASE_URL` de relleno del `Dockerfile`. Después se borra el contenedor |
| servidor (`--e2e`) | `dm-e2e-NN` (`node:22-alpine`, `--memory 768m`, `NODE_ENV=production`) | `node server.js` dentro de `.next/standalone`, con `.next/static` (y `public/` si existe) copiados al lado, como la etapa `runtime` del `Dockerfile`. Se espera a que `/` conteste (180 s como mucho) |
| e2e (`--e2e`) | `dm-e2e-NN-run` (`mcr.microsoft.com/playwright:v1.56.0-noble`, `--memory 1536m`) | `pnpm e2e` con `E2E_BASE_URL=http://dm-e2e-NN:3000`, `E2E_TEMA` (por defecto `ambos`) y `E2E_OUT=<worktree>/web/e2e-out` |

`NN` es el prefijo numérico del worktree (`00-linea-base` → `00`); con otro nombre, un sufijo único sacado de su
ruta. Un `trap` borra los tres contenedores siempre, también si un paso falla o el script se interrumpe; si un
`SIGKILL` dejase restos, la siguiente ejecución los borra al coger el lock. Nunca toca los `datamaps-*` ni usa
`docker compose`, y no descarga imágenes (`--pull never`): si falta una, lo dice y para.

### El lock y por qué

El script está pensado para Docker **rootless** en un servidor pequeño: los contenedores, Postgres (`datamaps-db`) y
el resto de procesos del usuario comparten su `user.slice` (del orden de un núcleo y 5 GB de memoria, con buena
parte ya ocupada). Dos builds a la vez, o un build y un Chromium, lo hunden en swap. Por eso **todo lo pesado va bajo
un único lock**, `flock /tmp/dm-verificar.lock`, bloqueante: si otra verificación está en marcha, el script escribe
«esperando el lock…» y espera su turno. Dentro de una verificación tampoco hay dos contenedores pesados a la vez: el
de checks se borra antes de arrancar el servidor, y solo el servidor y el corredor e2e conviven. Picos medidos con
`docker stats` (muestreo cada 8 s): contenedor de checks ~0,9 GB en el build, servidor ~0,1 GB y corredor
e2e ~0,7 GB; los topes (`--memory`) dejan margen sobre eso.
Para iterar con vitest se usa `--vitest`, que pasa por el mismo lock; no se lanzan contenedores por fuera.

### Detalles del entorno que el script ya resuelve

- **Rootless**: root dentro del contenedor es el usuario de fuera, así que no se usa `--user` y `node_modules`, `.next`
  y las capturas quedan del usuario correcto.
- **Store de pnpm compartido** en `$HOME/.cache/dm-verificar/.pnpm-store` (`DM_PNPM_STORE`; la raíz se cambia con
  `DM_RAIZ_VERIFICAR`), con su caché de
  metadatos al lado (`.pnpm-cache`, `DM_PNPM_CACHE`) y corepack en `.corepack` (`DM_COREPACK_HOME`). Todo se monta en
  su misma ruta absoluta; si el worktree cuelga del mismo directorio que el store, se monta ese padre entero y pnpm
  usa hardlinks (si no, copia, y funciona igual).
- **pnpm 11** revisa la política de cadena de suministro del lockfile contra el registro en cada install (~50 s en
  frío). Con la caché persistente y `--prefer-offline`, un install con todo en caché tarda segundos.
- **`output: "standalone"`** (`next.config.ts`): `next start` no sirve ese build, así que el servidor es
  `node .next/standalone/server.js`, igual que en producción.
- **Chromium**: `playwright-core` 1.48 lanza Chromium con `--headless=old`, y Chrome 132+ ya no trae ese modo (aborta
  con «Old Headless mode has been removed from the Chrome binary»). El script usa
  `/ms-playwright/chromium_headless_shell-1194/chrome-linux/headless_shell`, la implementación aparte del headless
  de siempre, más ligera. Si se le pasa un `chrome` completo (`DM_E2E_CHROMIUM`), añade
  `PLAYWRIGHT_CHROMIUM_USE_HEADLESS_NEW=1`, que también funciona. El Chromium de Alpine no hace falta.
- El cliente `playwright-core` es JS puro: el `node_modules` instalado en Alpine sirve tal cual en la imagen Ubuntu
  de Playwright.
- **`DATAMAPS_ADMIN_TOKEN`**: el servidor corre con `NODE_ENV=production`, y en producción sin token la puerta de
  `proxy.ts` corta `/admin` e `/ingesta` con 503 (fail-closed). El `.env` de desarrollo no lo trae y el explorador
  precarga un enlace a `/ingesta/datos`, así que el flujo 7 fallaría por configuración. El script pone un token de
  usar y tirar (como producción, que sí lo tiene): las páginas privadas redirigen a `/acceso`.
- **Topes de tiempo**: `pnpm e2e` pasa `--test-timeout=3600000` (60 min), que en `node:test` cubre cada
  **fichero** entero, y hay dos: `smoke.test.mjs` (22 tests con `ambos`: los 14 de siempre y los 8 del responsive)
  y `sidebar-secciones.test.mjs` (2). Cada flujo tiene además su tope (`POR_FLUJO`): 7 min en el smoke (el flujo 2
  encadena siete pasos y ronda los 4 min en un servidor de un núcleo) y 5 min en el flujo 8. El paso e2e entero de `verificar.sh`
  tiene el tope general por paso, `DM_LIMITE_PASO` (4.500 s). Con todos los pasos: smoke
  ~13 min por tema y flujo 8 ~2 min por tema, unos 27-30 min de e2e.

### Tiempos de referencia (servidor de ~1 núcleo, sin otra verificación en marcha)

«Frío» = primer uso (store vacío, sin `tsbuildinfo` ni `.next/cache`); un
worktree nuevo parte del store ya lleno, pero paga tsc y build en frío.

| Paso | Frío | Caliente |
|------|------|----------|
| install | 77 s (store vacío) | 2-4 s |
| tsc | 74-81 s | 14 s (incremental) |
| lint | 132-151 s | igual |
| vitest (~3.000 tests) | 365-389 s | igual |
| build | 103-134 s | 35-38 s (`.next/cache`) |
| arrancar servidor | 3 s | 3 s |
| e2e, 14 flujos (`ambos`) | 550-570 s | igual |

Total: sin `--e2e`, ~10 min; con `--e2e`, ~19 min en caliente y ~22 min en un worktree nuevo. Como todo va bajo el
mismo lock, N verificaciones en cola tardan N veces eso.

Con la suite completa de hoy: tsc ~65 s, lint ~160-185 s,
vitest (~3.700 tests) ~530-550 s, build ~150 s y e2e (24 tests) ~1.580-1.810 s: unos **45 min** con `--e2e`.

### Variables del script

Todas opcionales: `E2E_TEMA` (`ambos` por defecto aquí), `DM_RAIZ_VERIFICAR`, `DM_PNPM_STORE`, `DM_PNPM_CACHE`, `DM_COREPACK_HOME`,
`DM_VERIFICAR_LOCK`, `DM_ENV_FILE`, `DM_RED`, `DM_IMG_NODE`, `DM_IMG_E2E`, `DM_E2E_CHROMIUM`, `DM_MEM_CHECKS`,
`DM_MEM_SERVIDOR`, `DM_MEM_E2E`, `DM_HEAP_BUILD`, `DM_LIMITE_PASO` (tope por paso, 4.500 s) y `DM_LIMITE_ARRANQUE`.

## Procedimiento a mano (Docker, sin Node en el host)

Alternativa a mano, sin el script. Ojo: si se cambia a una imagen de Playwright con Chromium 132 o más
nuevo, hay que usar su `headless_shell` (ver «Detalles del entorno» arriba).

1. Build de producción en un contenedor aparte (no toca `datamaps-web`):

   ```sh
   docker build -t datamaps-web:e2e web
   docker run -d --rm --name datamaps-web-e2e --network datamaps_net --env-file .env \
     -e NODE_ENV=production --memory 640m -p 127.0.0.1:3005:3000 datamaps-web:e2e
   ```

2. Ejecutar desde un contenedor efímero en la misma red, con la imagen de Playwright (trae Chromium 1.48) y un
   Node 22 montado desde el binario oficial de nodejs.org (la imagen no lo trae):

   ```sh
   docker run --rm --network datamaps_net --user "$(id -u):$(id -g)" --ipc=host --memory 3g \
     -e HOME=/tmp -e COREPACK_HOME=/corepack -e CI=1 -e PATH=/opt/node/bin:/usr/local/bin:/usr/bin:/bin \
     -e E2E_BASE_URL=http://datamaps-web-e2e:3000 \
     -e E2E_CHROMIUM=/ms-playwright/chromium-1140/chrome-linux/chrome \
     -e E2E_OUT=/app/e2e-out \
     -v /ruta/a/node-v22-linux-x64:/opt/node:ro -v /ruta/a/corepack:/corepack -v "$PWD/web:/app" -w /app \
     mcr.microsoft.com/playwright/python:v1.48.0-jammy sh -c "corepack pnpm@11 e2e"
   ```

   `web/node_modules` debe existir (un `pnpm install --frozen-lockfile` previo).
3. `docker stop datamaps-web-e2e` al terminar.

## Antes de desplegar

Después de `up -d --build web` (o del `docker run` de producción) y antes de dar el despliegue por bueno: `pnpm e2e`
contra la web recién levantada. Si falla, mirar la captura y el mensaje (qué ruta devolvió >= 400, qué falta) y, si
es la app, hacer rollback a la imagen anterior. Es el paso de comprobación del procedimiento de despliegue.

## Ruta hacia CI

Hoy el CI no tiene BD. Con una BD sembrada (`db/bootstrap.sh --ci` del repositorio de ingesta), añadir un job
opcional en `.github/workflows/ci.yml`: servicio `postgres`, restaurar la BD sembrada, `pnpm build` y `pnpm start`
en segundo plano, Chromium del runner (`E2E_CHROMIUM=$(which chromium)` o el de `ubuntu-latest`), `pnpm e2e` y
`actions/upload-artifact` de `web/e2e-out`. Al principio con `continue-on-error: true`; objetivo de tiempo < 5 min.
Los `ESCENARIOS` dependen de datos reales (poblacion INE/Eurostat 2021, renta de Madrid): la BD sembrada debe
contenerlos o los escenarios se ajustan a ella.

## Mantenimiento

- Pocos flujos y selectores por rol, texto o `data-testid` existentes (`leyenda`, `leyenda-fuentes`, `leyenda-clases`…).
- Nada de `waitForTimeout`: se espera a un elemento o a la red en calma.
- Si cambia el dato de la BD: tocar solo el bloque `ESCENARIOS` de `smoke.test.mjs` y su copia `ESCENARIO` de
  `sidebar-secciones.test.mjs`.
- Si falla un flujo, primero abrir su captura en `e2e-out/<fecha>/`: distingue «la app está rota» de «el test está viejo».
- No añadir flujos por cobertura: los tests de vitest cubren el núcleo; esto solo detecta «la app no arranca o una pantalla clave se rompe».
