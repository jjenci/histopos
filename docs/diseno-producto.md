# Diseño de producto — Histopos

Sistema de diseño, arquitectura de información, pantallas y flujos.
[ux-workbench.md](ux-workbench.md) es la referencia del **comportamiento**; este documento fija la
**forma**. Donde chocan, manda el comportamiento de `ux-workbench.md` y este documento se corrige.

El sistema está implementado: el estado de cada pieza va tras su marca y el resumen por sección,
en [§11](#11-estado-de-la-implementación). Donde la implementación se aparta del texto con
motivo, el texto lleva una nota «Desviación aceptada».

Convenciones del documento:

- **[M]** se mantiene · **[A]** se ajusta · **[N]** es nuevo.
- Estado de la implementación, tras la marca: **✓** hecho · **◐** hecho en parte (la
  nota dice qué falta) · **pendiente** · **descartado**.
- Medidas en px CSS a 100 % de zoom. «Texto» siempre sale del diccionario (`t()`); los literales
  que aparecen aquí son el valor `es` de una clave, no texto cableado.
- Contrastes calculados con la fórmula WCAG 2.x; rampas y paleta categórica validadas con un
  validador de CVD (OKLab ΔE ×100, simulación protan/deutan/tritan). Los números están en §4.

---

## 1. Diagnóstico

Se ha leído el shell (`components/workbench/*`), los primitivos (`components/ui/*`), el mapa
(`ElectionMap.tsx`, `MapCanvas.tsx`, `lib/colors.ts`, `lib/query/evaluateQuery.ts`) y los
layouts de `/explorador`, `/ingesta` y `/admin`. Siete problemas, por gravedad:

| # | Problema | Evidencia en el código | Principio que lo resuelve |
|---|---|---|---|
| D1 | **La rampa del mapa no es una rampa.** La coropleta interpola linealmente en sRGB entre blanco y un único teal fijo (`#0d9488`), con suelo en t = 0,15 y escala min-max. No es perceptualmente uniforme, el 15 % inferior se aplasta y en tema oscuro los valores bajos son los que más brillan (blanco sobre fondo negro = «mucho»). | `computeGradientColors` (`evaluateQuery.ts:364`), `COLOR_FUENTE` (`MapCanvas.tsx:101`) | P1 · El color es la magnitud, y la magnitud se lee contra el fondo |
| D2 | **El mapa no tiene tema.** Contornos `#111827`/`#1f2937`, etiquetas `#1f2937` con halo blanco, «sin dato» `#e5e7eb` cableados: en oscuro las fronteras desaparecen sobre rellenos oscuros y el «sin dato» es el elemento más brillante. | `ElectionMap.tsx:464-640, 1129-1366`, `lib/colors.ts:4` | P1 + P6 · Un solo sistema de tokens, también dentro de MapLibre |
| D3 | **El tema claro no cumple AA.** `--accent` `#0ea5e9` da 2,8:1 sobre blanco (y el texto blanco sobre el botón primario, también 2,8:1); `--fg-subtle` 3,1:1; `--warning` 3,2:1; `--success` 3,8:1. En oscuro, `--fg-subtle` baja a 3,4:1 sobre `surface-2`. Ningún borde de control llega a 3:1 (1.4.11). | `globals.css` | P6 |
| D4 | **Microtipografía ilegible y dispersa.** Seis tamaños de texto en uso: 8, 9, 10, 11, 12 y 14 px (164 usos de 8–10 px). Solo 95 usos de `tabular-nums` en ~185 ficheros `.tsx`, muchos de los cuales pintan cifras: las columnas bailan al cambiar de periodo. | `grep text-\[..px\]` | P3 · Densidad sin letra pequeña |
| D5 | **Los tokens se esquivan.** 636 utilidades de paleta cruda (`slate-*`, `gray-*`, `blue-*`…) y 82 hex en componentes; cada una es un sitio donde el tema claro o un cambio de marca se rompe en silencio. | `grep` en `components/` y `app/` | P6 |
| D6 | **«Deshabilitado» sin motivo alcanzable.** `Button`/`IconButton` aplican `disabled:pointer-events-none`: el tooltip con el motivo no se abre nunca, ni con ratón ni con teclado (un `disabled` nativo no recibe foco). La regla del producto («deshabilitado con su motivo») solo se cumple donde cada panel la reimplementa en texto. | `components/ui/Button.tsx:42`, `IconButton.tsx:38` | P4 · Nada se apaga sin decir por qué |
| D7 | **Cuatro aplicaciones sin navegación común.** `/` no enlaza a Explorador/Ingesta/Admin; `/ingesta` y `/admin` tienen cada una su cabecera con «← Mapa»; `/admin` usa pestañas en `useState` (no hay URL por entidad, al revés que `/ingesta`). El rail del Workbench tiene seis secciones (`datos`, `query`, `comparacion`, `funcionalidades`, `clasificador`, `escenarios`) frente a las cinco del modelo mental (Datos → Consultas → Grupos → Bloques → Escenarios). | `app/*/layout.tsx`, `Sidebar.tsx:24` | P5 · Una pregunta, una URL |
| D8 | **La procedencia existe pero no tiene una forma.** «≈», «sustituye a», licencia, edición y periodo se pintan con marcas ad hoc en leyenda, ficha, Tabla e Inspector; no hay un componente que garantice que *toda* cifra lleva su rastro ni un aviso accesible al cambiar de periodo (4 `aria-live` en toda la app, ningún sistema de toasts). | `LeyendaFuente`, `MapTooltip`, `TablaPanel`, `grep aria-live` | P2 · Toda cifra lleva su procedencia a un clic |

Supuesto: no hay usuarios ni roles; `/acceso` es una clave única de administración
(`DATAMAPS_ADMIN_TOKEN`). El diseño separa *lectura pública* de *escritura con sesión* y deja
sitio para roles sin depender de ellos.

---

## 2. Principios de diseño

**P1 · El color es la magnitud; todo lo demás va por otro canal.** Una sola rampa por mapa; la
fuente va en trama + texto, lo reconstruido en «≈» fuera del mapa (§4.2.4), el nivel en el
grosor del borde, la selección en contorno. Ningún canal se usa para dos cosas.
- ✅ Dos fuentes: INE liso, Eurostat con puntos, misma rampa; leyenda «▦ Eurostat · 12 CCAA».
- ❌ Pintar los territorios de Eurostat «en otro azul».

**P2 · Toda cifra lleva su procedencia a un clic (y a una tecla).** Cualquier número visible —
mapa, ficha, celda, eje, export— resuelve a *indicador · expresión · periodo servido · fuente ·
edición · licencia* sin cambiar de pantalla, mediante el `BadgeProcedencia`.
- ✅ Celda «48.059.777 ⓘ» → popover: «Población · INE Padrón 2023 · CC BY 4.0 · servido 2023».
- ❌ Un pie de página con «Fuentes: INE, FMI, Eurostat» sin decir qué cifra viene de cuál.

**P3 · Densidad sin letra pequeña.** Se gana densidad con cifras tabulares, alturas de fila de
28 px, alineación decimal y supresión de redundancia, no bajando de 11 px.
- ✅ Tabla de 52 provincias a 28 px de fila con columnas alineadas a la derecha en Geist Mono.
- ❌ Una leyenda a 9 px para que «quepa».

**P4 · Nada se apaga sin decir por qué, ni desaparece sin dejar rastro.** Un control no
disponible se queda visible, enfocable y con su motivo; un dato que falta dice qué falta
(licencia, cobertura, nivel, periodo) y ofrece la salida.
- ✅ «PPA · no se publica a nivel provincia» deshabilitado y con foco; «Ver por CCAA →».
- ❌ La opción PPA desaparece al bajar a provincias.

**P5 · Una pregunta, una URL.** Lo que se mira (dato, expresión, periodo, nivel, ámbito, lente,
comparación) vive en la URL; lo que se *analiza* (grupos, consultas, simulaciones) vive en el
escenario versionado; lo que es *preferencia* (tema, anchos, sección abierta) vive en el
navegador. Nunca al revés.
- ✅ Copiar la URL reproduce el mapa exacto en otra máquina; la vista del panel es preferencia.
- ❌ Guardar el periodo de la cinta solo en localStorage.

**P6 · Un sistema, dos temas, cero excepciones.** Todo color sale de un token semántico, también
el de MapLibre y el de los gráficos SVG. El tema claro no es «el oscuro invertido»: cada token
se elige y se mide en los dos.
- ✅ `paint: { "line-color": tokens.mapBorde }` leído de `--map-borde` y recalculado al cambiar de tema.
- ❌ `"line-color": "#111827"`; `className="text-slate-400"`.

**P7 · El mapa propone, el panel demuestra.** El mapa es para ver patrones; el panel es donde se
lee, se compara y se cita. Cada cosa que el mapa sugiere tiene su equivalente legible en el
panel (Inspector, Tabla), que es también la alternativa accesible.
- ✅ Clic en Soria → Inspector con valor, rango, Δ y procedencia; Tabla con la fila resaltada.
- ❌ Información que solo existe en el tooltip de hover.

---

## 3. Arquitectura de información y navegación

### 3.1 Modelo de objetos

```
Observación = Indicador × Ubicación × Periodo × Serie(fuente, edición, licencia)
                 │           │          │
                 │           │          └─ eje continuo 1950–2031 + 10 elecciones como marcas
                 │           └─ jerarquía País→CCAA→Provincia→Municipio→Sección | País→ADM1
                 └─ código + expresión (normalización, moneda, precios, año base, sexo…)

Análisis (escenario) = Vista(pregunta) + Grupos + Consultas + Bloques/Clases + Fórmulas
                       + Simulaciones + Reasignaciones/Virtuales     → versionado vN
```

El usuario solo ve cuatro objetos de primer nivel: **Dato** (qué), **Ubicación** (dónde),
**Periodo** (cuándo) y **Escenario** (mi análisis). Fuente, licencia y edición son *atributos
del dato* y se leen en el `BadgeProcedencia`, nunca como objetos que haya que «elegir» antes
de ver algo.

### 3.2 Mapa del sitio

```
/                               Workbench (app de análisis; SPA, estado en query params)
/inicio                         Portada pública (estática, indexable; `/en/inicio` también)   ✓ docs/portada.md
/explorador                     Listado de agentes (público, indexable)   ?tipo=&q=&f.*=
/explorador/[urn]               Ficha de agente (público, indexable)      #faceta
/explorador/ir                  Resolutor de enlaces (redirige)
/ingesta                        → /ingesta/procesos
/ingesta/procesos               Cola de jobs, matriz de fuentes, lanzar   ?job=&estado=
/ingesta/fuentes/[sourceId]     Ficha de fuente: estado, licencia, evidencia, runs
/ingesta/revision               Registros sin mapear                      ?objeto=&estado=
/ingesta/datos[/objeto]         Navegador de datos + linaje
/ingesta/modelo[/objeto]        Metamodelo
/admin                          → /admin/partidos                         [A] rutas reales ✓
/admin/{partidos|bloques|grupos|indicadores|ubicaciones}[/id]             [A] ✓ (ubicaciones: pendiente)
/admin/territorios[/fronteras]  Territorios y fronteras                   [M]
/admin/huecos-ohm               Huecos                                    [M]
/acceso?destino=                Clave de administración                   [M]
```

`/ingesta/*`, `/admin/*` y las escrituras exigen sesión (`proxy.ts`); `/`, `/inicio` y
`/explorador/*` son públicos.

### 3.3 Navegación global [N] ◐

Hecho: la marca-menú con la portada y las cuatro apps, Tema, Idioma (deshabilitado con motivo) y
los atajos `g h/w/e/i/a` (`h` para Inicio: la `i` es Ingesta); Ingesta y Administración deshabilitadas con «Requiere acceso» sin sesión.
Pendiente: «Cerrar sesión / Acceder» al pie del menú y anunciar los atajos en la ayuda. Los
puentes contextuales de la tabla de abajo no entraron en esta implementación (ya existía «Ver
en el mapa» en la ficha del Explorador).

Un componente `AppNav` común, en la **zona izquierda de todas las cabeceras**, tras la marca:

```
┌─ Histopos ▾ ─────────────────────────────┐
│  ○ Inicio             Qué es Histopos     │   g h
│  ◉ Workbench          Analizar en el mapa │   g w
│  ○ Explorador         Fichas públicas     │   g e
│  ── con sesión ──                         │
│  ○ Ingesta            Fuentes y procesos  │   g i
│  ○ Administración     Catálogo y entidades│   g a
│  ─────────────────────────────────────────│
│  Tema: ◐ Oscuro ▾  ·  Idioma: ES ▾        │
│  Cerrar sesión / Acceder                  │
└───────────────────────────────────────────┘
```

- La marca «Histopos» es un *menu button* (`aria-haspopup="menu"`); no es un enlace a `/`.
- Atajos de dos teclas (`g` + letra), anunciados en el menú y en la ayuda. Se desactivan con
  el foco en un campo de texto.
- Sin sesión, Ingesta y Administración aparecen **deshabilitadas con motivo** («Requiere
  acceso») y enlazan a `/acceso?destino=…` (P4).
- En `/ingesta` y `/admin` la cabecera es `AppNav · título · subnavegación (tabs como enlaces)`.
  Desaparecen «← Mapa» y «Administración →».
- **Puentes contextuales** (los enlaces que hacen que las cuatro superficies sean una):

| Desde | Hacia | Disparador |
|---|---|---|
| Badge de procedencia (Workbench) | `/ingesta/fuentes/[sourceId]` | «Ver fuente» (con sesión) / `/explorador/[urn-fuente]` (sin ella) |
| Inspector de ubicación | `/explorador/[urn]` | «Ficha pública ↗» |
| Ficha del Explorador | `/?n=…&a=…&sel=…` | «Abrir en el mapa» |
| Celda de la Tabla (con sesión) | `/ingesta/datos/[objeto]/[id]` (linaje) | menú contextual «Ver linaje» |
| Job terminado (Ingesta) | `/?d=<indicador>&ds=<dataset>` | «Ver en el mapa» |
| Admin › indicador | `/?d=<codigo>` | «Previsualizar» |

### 3.4 Navegación dentro del Workbench

| Zona | Rol | Qué decide |
|---|---|---|
| Cabecera | *La pregunta* | escenario activo · fichas (Dato, Ámbito, Tiempo, Codificación, Comparar) · vista |
| Rail + sección | *El análisis* | Datos · Consultas · Grupos · Bloques · Escenarios |
| Lienzo | *La respuesta espacial* | mapa + cinta del tiempo + leyenda + controles |
| PanelDatos | *La respuesta legible* | una pestaña: Inspector · Reparto · Pactos · Editar · Tabla · Series · Dispersión |
| BottomBar | *El crédito* | leyenda compacta + atribuciones (licencias) |

**[A] Rail de cinco secciones** ✓. Eran seis. La tabla es la que se implementó; el
bloque «Unidades del escenario» va al final de Grupos y los atajos del mapa (fusionar,
reasignaciones) abren Grupos y bajan a él.

| Hoy (`WbSeccion`) | Propuesta | Motivo |
|---|---|---|
| `datos` | **Datos** | [M] fuente activa, expresión, fuentes, cálculos, lentes |
| `query` | **Consultas** | [M] |
| `comparacion` | **Grupos** | [M] (el id interno no cambia; ya se rotula «Grupos») |
| `funcionalidades` | → dentro de **Grupos** como bloque «Unidades del escenario» | Fusiones, reasignaciones y virtuales son operaciones sobre *ubicaciones*, como los grupos |
| `clasificador` | **Bloques** (elecciones) / **Clases** (datos) | Mismo hueco del rail, rótulo según dominio; ya bifurca por dentro |
| `escenarios` | **Escenarios** | [M] |

Los ids de `WbSeccion` persistidos se migran en la rehidratación (`funcionalidades` →
`comparacion`), sin subir el schema del workspace (es preferencia, no análisis): el layout
persistido pasa a la versión 8 (`lib/store/migraciones.ts`).

### 3.5 Estado: qué vive dónde

| Capa | Contenido | Dónde | Regla |
|---|---|---|---|
| **Pregunta** | `d` dato · `var` variante · `dm` expresión · `t` periodo · `ds`/`fx` fuente/edición · `fs` extras · `el` elección · `n` nivel · `a` ámbito · `l` lente · `c` color · `ex`/`co` frontera · `fr`/`as`/`fb` fronteras · `rp` representación · `cmp`/`cmm` comparación · `ae` año de la cinta · `ml` modo libre · `ac` autocompletar | URL [M] | Ausente = defecto, nunca «lo tuyo» (`urlVista.ts`) |
| **Foco** | `sel` ubicación · `panel` pestaña · `vista` vista con nombre | URL [M] | Efímero pero compartible |
| **Análisis** | grupos, consultas, clasificaciones, fórmulas, simulaciones, reasignaciones | Escenario `?e=<uuid>&v=<n>` [M] | Por referencia; nunca en la URL corta |
| **Preferencia** | tema, `wbVista`, `wbPanelAncho`, sección abierta, dibujo de grupos, onboarding visto | localStorage `datamaps-layout` [M] | No viaja ni en URL ni en escenario |
| **Disposición** [N] pendiente | `lay=mapa\|dividida\|datos` | URL opcional | Solo cuando la escribe «Compartir › con esta disposición»; si no, preferencia |

Explorador e Ingesta guardan filtros, orden y página en la URL (`?tipo=&q=&orden=&p=`); Admin
pasa a `/admin/[entidad]?q=&orden=&id=` [A].

---

## 4. Sistema de diseño

### 4.1 Color — tokens semánticos

Tabla completa. «Contraste» = WCAG 2.x contra `surface-0 / surface-1 / surface-2 (/ surface-3)`.
Mínimos: texto ≥ 4,5; texto grande y componentes ≥ 3.

**Tema oscuro (defecto, `.dark`)**

| Token | Valor | Contraste | Estado | Uso |
|---|---|---|---|---|
| `--surface-0` | `#0a0c10` | — | [M] | lienzo del shell, fondo del mapa fuera de ámbito |
| `--surface-1` | `#14171c` | — | [M] | cabecera, rail, PanelDatos, BottomBar |
| `--surface-2` | `#1c2026` | — | [M] | hover, filas fijadas, inputs |
| `--surface-3` | `#232830` | — | [N] | popovers, menús, diálogos, tooltips del mapa |
| `--border` | `#272c34` | 1,3 | [M] | separadores decorativos (no portan significado) |
| `--border-strong` | `#3a414c` | 1,8 | [M] | divisores de zona, cabeceras de tabla |
| `--border-control` | `#727b89` | 4,6 / 4,2 / 3,8 / 3,5 | [N] | borde de inputs, selects, checkbox, chips seleccionables |
| `--fg` | `#e6e9ee` | 16,1 / 14,8 / 13,4 / 12,2 | [M] | texto principal, cifras |
| `--fg-muted` | `#a3acb8` | 8,5 / 7,8 / 7,1 / 6,5 | [A] `#9aa3af` → más margen sobre `surface-3` | etiquetas, unidades |
| `--fg-subtle` | `#8a93a0` | 6,3 / 5,8 / 5,3 / 4,8 | [A] `#6b7280` daba 3,4 sobre `surface-2` | metadatos, placeholders |
| `--accent` | `#38bdf8` | 9,1 / 8,4 / 7,6 / 6,9 | [M] | acción primaria, selección, enlaces |
| `--accent-hover` | `#7dd3fc` | — | [M] | |
| `--accent-fg` | `#04141f` | 8,7 sobre accent | [M] | texto sobre accent |
| `--accent-soft` | `#0b2b3a` | accent sobre él 6,9 | [M] | fondo de seleccionado |
| `--focus` | `#7dd3fc` | 11,7 / 10,8 / 9,8 / 8,9 | [N] | anillo de foco (≠ selección) |
| `--success` | `#34d399` | 10,2 / 9,3 / 8,5 / 7,7 | [M] | |
| `--warning` | `#fbbf24` | 11,7 / 10,8 / 9,8 / 8,9 | [M] | |
| `--danger` | `#f87171` | 7,1 / 6,5 / 5,9 / 5,4 | [M] | |
| `--danger-soft` | `#3a1212` | danger sobre él 6,0 | [M] | |

**Tema claro (`:root`)**

| Token | Valor | Contraste (s0/s1/s2) | Estado | Motivo |
|---|---|---|---|---|
| `--surface-0` | `#f4f5f7` | — | [M] | |
| `--surface-1` | `#ffffff` | — | [M] | |
| `--surface-2` | `#f8fafc` | — | [M] | |
| `--surface-3` | `#ffffff` | — | [N] | en claro la elevación la da la sombra |
| `--border` | `#e4e7ec` | — | [M] | |
| `--border-strong` | `#cbd2da` | — | [M] | |
| `--border-control` | `#7b8492` | 3,5 / 3,8 / 3,6 | [N] | 1.4.11 |
| `--fg` | `#151c28` | 15,7 / 17,1 / 16,3 | [A] `#18212f`, mínimo | alinea con el gris del mapa |
| `--fg-muted` | `#4f5967` | 6,5 / 7,1 / 6,8 | [A] `#5b6675` | margen para 11 px |
| `--fg-subtle` | `#636c7a` | 4,9 / 5,3 / 5,1 | [A] `#8b94a3` daba 2,8–3,1 | |
| `--accent` | `#0369a1` | 5,4 / 5,9 / 5,7 | [A] `#0ea5e9` daba 2,8 | sigue siendo azul cielo (sky-700); el blanco encima da 5,9 |
| `--accent-hover` | `#075985` | blanco encima 7,6 | [A] | |
| `--accent-fg` | `#ffffff` | 5,9 | [M] | |
| `--accent-soft` | `#e0f2fe` | accent sobre él 5,2 | [M] | |
| `--focus` | `#0369a1` | 5,4 / 5,9 / 5,7 | [N] | |
| `--success` | `#047857` | 5,0 / 5,5 / 5,2 | [A] `#059669` daba 3,8 | |
| `--warning` | `#b45309` | 4,6 / 5,0 / 4,8 | [A] `#d97706` daba 3,2 | |
| `--danger` | `#c81e1e` | 5,3 / 5,7 / 5,5 | [A] `#dc2626` daba 4,4 sobre s0 | |
| `--danger-soft` | `#fee2e2` | danger sobre él 4,7 | [M] | |

✓: los valores de las dos tablas están en `web/app/globals.css` y
`lib/__tests__/contraste.test.ts` calcula cada par declarado. El lint prohíbe la
paleta cruda de Tailwind en todo `components/`, `app/` y `lib/` (§10, fila 17).

**Desviación aceptada · foco = acento en el tema claro.** En claro `--focus` y `--accent` son el
mismo `#0369a1` (lo fija la tabla). El anillo de foco y lo seleccionado se distinguen por la
forma: anillo frente a relleno en la interfaz y, en el mapa, contorno discontinuo 3-2 sin halo
(enfocada) frente a continuo con halo (seleccionada); sobre la propia seleccionada se funden.
Darle a `--map-foco` (o a `--focus`) un color propio en claro es una **decisión abierta**.

**Desviación aceptada · campos sobre `surface-1`.** Los paneles migrados pintan
inputs y selects con `border-control` sobre `surface-1` (el blanco de siempre en claro), no
sobre `surface-2`. El primitivo `components/ui/Select.tsx` sigue con `border-border` sobre
`surface-2`: unificarlo es un pendiente (§11).

Regla: **el estado nunca va solo en color**. `success/warning/danger` acompañan siempre a un icono
(`CheckCircle2`, `AlertTriangle`, `XOctagon`) y a un texto.

### 4.2 Color — cartografía

#### Tokens del mapa [N] ✓

MapLibre no lee `var()`. Un módulo `lib/map/tokensMapa.ts` [N] lee las variables con
`getComputedStyle(document.documentElement)` al montar y al cambiar `.dark`
(`MutationObserver` sobre la clase), y reescribe `paint` con `setPaintProperty`. El export PNG
usa el tema activo. El hook vive aparte, en `lib/map/useTokensMapa.ts` (módulo `"use client"`),
porque las rampas también se calculan en rutas de la API.

| Token | Oscuro | Claro | Uso |
|---|---|---|---|
| `--map-fondo` | `#0a0c10` | `#e9edf1` | mar / fuera de geometría |
| `--map-fuera` | `#1a1e24` | `#dde2e8` | territorio fuera del ámbito (contexto) |
| `--map-borde` | `#e6e9ee` @ 0,45 | `#151c28` @ 0,55 | frontera entre unidades (grosor por nivel, §4.2.4) |
| `--map-borde-inverso` | `#151c28` @ 0,65 | `#e6e9ee` @ 0,7 | frontera sobre un relleno que no deja leer `--map-borde` (ver «Frontera por contraste»). Se mantiene como red de seguridad |
| `--map-borde-sobre` | `#0a0c10` @ 0,6 | `#ffffff` @ 0,7 | halo bajo el borde de selección |
| `--map-etiqueta` | `var(--fg)` | `var(--fg)` | rótulos |
| `--map-halo` | `var(--surface-0)` | `var(--surface-1)` | halo de rótulos (1,5 px) |
| `--map-seleccion` | `var(--accent)` | `var(--accent)` | contorno de la ubicación seleccionada |
| `--map-foco` | `var(--focus)` | `var(--focus)` | contorno de la ubicación enfocada por teclado |
| `--map-trama` | `#e6e9ee` | `#151c28` | color de puntos/rayas/cuadrícula |
| `--map-sin-dato` | transparente + borde discontinuo | idem | ver «sin dato» |

`--map-sin-dato` no existe como variable: «sin dato» es una regla de pintado (sin relleno y con
la capa `ambitos-sin-dato-line`, discontinua 2-2 en `--map-borde`), no un color. Las opacidades
van en sus propias variables (`--map-borde-opacidad`, `--map-borde-sobre-opacidad`,
`--map-borde-inverso-opacidad`). Con una consulta resaltada, lo que no la cumple sí tiene dato:
se pinta en `--map-fuera` («no cumple»), no como «sin dato».

**Mapa base** ✓. El fondo de teselas (Positron de OpenFreeMap) sigue al tema con
`lib/map/tinteBase.ts` (`tintarEstiloBase`), aplicado en `style.load`, en `load` y al cambiar de
tema:

| Capa de Positron | Oscuro | Claro |
|---|---|---|
| `background` (en Positron es la **tierra**) y los demás `fill` que no son agua (parques, edificios, usos del suelo) | `--map-fuera` | Positron tal cual |
| `water` (mar y lagos) y `waterway` (ríos) | `--map-fondo` | idem |
| `line` que no son agua (carreteras, vías, límites `boundary_2`/`disputed`) | `--border` @ 0,5 | idem |
| `symbol` (rótulos) | `--fg-subtle` con halo `--surface-0` | idem |
| estilo de reserva (sin teselas) | `--map-fondo` | `--map-fondo` |

Así el mar queda por debajo de la tierra (1,17:1, la misma polaridad que Positron en claro) y la
costa la remarca la capa propia `world-paises-line`. *Corrige el plan*, que decía
`background → --map-fondo` y el agua «al fondo oscurecido»: en Positron el `background` es la
tierra, y con eso mar y tierra quedaban a 1,08:1. En claro la primera escritura se guarda y se
restaura, así que ir y volver de tema deja Positron intacto. Las capas propias (sobre GeoJSON,
sin `source-layer`) no se tiñen. Pendiente: el mapa de `/admin/territorios`
(`MapaTerritorio`) sigue con Positron claro en oscuro.

**Geografía y modo «solo geográfico» / «actual».** Positron es un mapa de calles casi
plano, sin relieve. Al cargar el estilo, `lib/map/geografiaBase.ts` (`ponerGeografiaBase`)
le añade, con el prefijo `base-`:

| Capa | Qué | Dónde en la pila |
|---|---|---|
| `base-relieve-ne` | sombreado Natural Earth II (fuente `ne2_shaded` de OpenFreeMap, dominio público); se funde entre z5 y z7 | sobre el `background`, bajo el agua |
| `base-vegetacion`, `base-arena`, `base-hielo` | coberturas de OpenMapTiles (`landcover`: bosque, prado, humedal; arena, roca; hielo) | bajo el agua |
| `base-relieve-dem` | hillshade de AWS Terrain Tiles (`raster-dem`, `terrarium`, hasta z12); aparece entre z5 y z7 | sobre el agua, bajo ríos, carreteras y rótulos |
| `base-picos` | nombres de cumbres (`mountain_peak`), desde z9 | bajo los rótulos de lugar |

Son capas de la app (el tinte no las toca) y las pinta `pintarGeografiaBase` en los dos temas
con tokens propios: `--map-relieve-sombra`, `--map-relieve-luz`, `--map-vegetacion`,
`--map-arena`, `--map-hielo`. En oscuro el sombreado de Natural Earth va desaturado y apagado.
Sutil a propósito: bajo un relleno al 0,78 casi no se lee; se ve fuera del ámbito, en «sin
dato» y en el mapa por puntos. En el estilo de reserva no se añade nada.

Lo **humano de hoy** se enciende o apaga por grupos (`lib/map/capasBase.ts`, por
`source-layer`):

| Grupo | Capas |
|---|---|
| geografía (siempre) | `background`, `water`, `waterway`, `landcover`, rótulos de agua, `base-*` |
| fronteras y países | `boundary` (`boundary_2`, `boundary_disputed`) y rótulos de país, estado y continente |
| ciudades y núcleos | rótulos de `place` (ciudad, pueblo…), `landuse`, `building`, `park`, `aeroway`, `aerodrome_label`, `poi` |
| carreteras y vías | `transportation`, `transportation_name` |

`boundary_3` sigue apagada siempre. El control «Mapa base» del lienzo
(`components/map/MapaBaseSelector.tsx`) ofrece los dos modos (**Solo geográfico**: los tres
apagados; **Actual**: los tres encendidos; una mezcla es «Personalizado») y cada grupo por
separado. Hay dos selecciones (`mapaBase` para hoy, por defecto «actual»; `mapaBaseHist` para
la cartografía histórica, por defecto «solo geográfico», porque las autovías de hoy en 1914
son anacrónicas) y el control escribe en la vigente (`capasBaseVigentes`). Es preferencia del
navegador: no viaja en la URL ni en el escenario. Solo gobierna el mapa base: las capas del
dato (`world-paises-*`, `ambitos-*`, `padres-line`) siguen con sus interruptores.

**Frontera por contraste.** Con los valores de la tabla, en oscuro el borde claro de `--map-borde` desaparece
sobre los rellenos claros (pasteles políticos, pasos altos de `--seq`). Se implementó la opción
(a): para cada color de relleno se compone cada frontera con su opacidad y se calcula el
contraste WCAG; gana `--map-borde` si da ≥ 3:1, si no `--map-borde-inverso` si lo da, y si
ninguna llega, la de más contraste (con empate técnico, < 5 %, la normal). La elección es una
`match` por código paralela a la del relleno (`lib/map/bordeContraste.ts`), vale para todas
las lentes y también decide el hover y `padres-line` (esta, por mayoría). Sin relleno manda
siempre `--map-borde`. Límite: en tonos medios (teal `#0d9488`, rojos de partido) ninguna
polaridad llega a 3:1 con estas opacidades (rondan 2,4–2,8). Las otras opciones eran (b) una
paleta política propia en oscuro y (c) aceptar el borde débil.
**Decisión:** (b), y la frontera por contraste se queda como red de
seguridad (protege también la rampa y los colores de partido). Con la paleta política oscura
elige la frontera normal en todo el mapa político (ver «Mapa político»).

#### Rampa secuencial (magnitud) [A] ✓

Un solo tono (teal, h ≈ 190° OKLCH: lejos del azul de selección y del rojo/verde de estado),
claridad monótona, **9 pasos**, generada en OKLCH con croma en campana. *El extremo «poco» se
funde con el fondo y el extremo «mucho» se separa de él*: en claro va de claro a oscuro; en
oscuro, de oscuro a claro. Validación: monótona, ΔL entre pasos ≥ 0,06, tono ±2°, en los dos
temas.

| Paso | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| Claro | `#c5fbf6` | `#94e7e1` | `#62d1cb` | `#2abbb4` | `#00a39c` | `#008a84` | `#00716c` | `#005753` | `#053e3c` |
| Oscuro | `#053e3c` | `#005653` | `#006f6a` | `#008882` | `#00a099` | `#23b7b0` | `#5dccc6` | `#8ee1db` | `#bff4f0` |

- **Continua** (defecto): interpolación en OKLab entre los 9 pasos, dominio robusto (p2–p98)
  con «◂ menor que» / «▸ mayor que» en los extremos de la leyenda cuando hay valores fuera.
- **Por clases** (Clases de valor, `ClasesDatoEditor`): 5 o 7 clases tomadas de los pasos
  {2,4,5,6,8} o {1,2,4,5,6,8,9}. Cuantiles por defecto; intervalos iguales y manual [M].
- El primer paso no llega a 2:1 contra el fondo **a propósito** (es «casi cero»); la forma de
  cada unidad la garantiza el borde (≥ 3:1), y el valor, la leyenda, el tooltip y la Tabla.
- Comparación A/B: **una sola escala común** [M] (`computeGradientColors(…, { dominio })`).
- Sustituye a `computeGradientColors` con blanco→`#0d9488`. La consulta con
  `highlightColor` propio sigue existiendo, pero el color del usuario se convierte en una rampa
  de un tono con la misma curva L (función `rampaDesdeTono(hex, tema)`).

Implementación (`lib/map/rampas.ts`): los percentiles van por rango, sin interpolar, así que con
≤ 50 valores (CCAA, un puñado de países) la escala es el mínimo y el máximo reales y no salen
«◂ menor que / mayor que ▸» sin motivo; si el recorte deja una escala plana con dispersión
(muchos ceros), se vuelve a mín–máx. La comparación comparte la escala robusta de A y B juntos
(`escalaComun`, `lib/core/compare.ts`). Pintan con esta rampa: el dato y la consulta en
gradiente, las clases de valor (`ClaseDato.paso`; un color elegido a mano manda en los dos
temas), la participación (cinco tramos: 60, 65, 70 y 75 %), el ganador gradual (mezcla en OKLab
hacia `--map-fuera`) y los puntos por población. La leyenda dibuja la misma rampa en una barra
de 8 px con mín · mediana · máx en cifras `.num` (las «5 marcas» de §5.2 quedan pendientes).

#### Rampa divergente (Δ, desviación, swing) [N] ✓

Morado ↔ naranja (PuOr, seguro para las tres CVD; evita rojo/verde, que ya significan
error/éxito y que la mitad política leería como izquierda/derecha). Punto medio gris neutro.
Cuatro pasos por brazo, monótonos y de un tono cada uno (validados).

| | −4 | −3 | −2 | −1 | 0 | +1 | +2 | +3 | +4 |
|---|---|---|---|---|---|---|---|---|---|
| Claro | `#4e3e69` | `#835cbe` | `#b38df4` | `#decdff` | `#f0eeeb` | `#fcccad` | `#ec904b` | `#bc6314` | `#724b2f` |
| Oscuro | `#deceff` | `#b591f1` | `#8662be` | `#53446d` | `#393835` | `#674428` | `#b16410` | `#e6954e` | `#fed5b4` |

- Siempre **simétrica alrededor de un punto medio declarado** (0, la media, el valor de A…), que
  la leyenda escribe («0 = sin cambio»).
- Se usa para: `delta_pct_votos`, `delta_participacion`, comparación pintada (cuando llegue),
  Δ entre fuentes, residuos de Dispersión. Nunca para una magnitud que solo crece.

**Desviación aceptada · Δ divergente solo con escala divergente.** La rampa la decide el
descriptor de la métrica (`escala: "divergente"`), no el nombre: hoy la declaran
`delta_pct_votos` y `delta_participacion`, y se pinta así en el dato, en las consultas en
gradiente y en la comparación A/B (centro y semiancho comunes). El semiancho es
`max(|p2 − c|, |p98 − c|)` alrededor del centro declarado. En una métrica divergente **no cuenta
el color propio** (el del partido en `delta_pct_votos:PSOE`, el de la consulta o el del dato):
un solo tono no puede decir «sube» y «baja». La comparación pintada, el Δ entre fuentes y los
residuos de Dispersión no existen todavía; tampoco un selector de Δ en la interfaz (llega por la
URL `d=delta_pct_votos:SIGLA:ELECCION` o por una consulta en gradiente).

#### Paleta categórica (identidad) [A] ✓

Ocho tonos en orden fijo, **nunca ciclados**: grupos, clases nominales, sujetos en Series y
Dispersión, franjas de fuente en la cinta (`--fuente-n` pasa a ser alias de `--cat-n`, con el
mismo significado: identidad de dataset). No se usa para partidos (tienen color propio de BD).

| Slot | Claro | Oscuro |
|---|---|---|
| 1 azul | `#2a78d6` | `#3987e5` |
| 2 naranja | `#d4561f` | `#d95926` |
| 3 aguamarina | `#138a60` | `#199e70` |
| 4 ámbar | `#b07800` | `#c98500` |
| 5 magenta | `#c9568a` | `#d55181` |
| 6 verde | `#008300` | `#008300` |
| 7 violeta | `#6250d6` | `#9085e9` |
| 8 rojo | `#d23c3b` | `#e66767` |

Validación: claro — todos ≥ 3:1 sobre blanco, ΔE normal ≥ 17,7 entre adyacentes, ΔE CVD peor
adyacente 7,3 (protan, ámbar↔aguamarina) → *banda permitida solo con codificación secundaria*,
que el producto ya exige (leyenda con texto y etiqueta directa ≤ 4 series); oscuro — todos ≥ 3:1
sobre `#14171c`, ΔE CVD peor adyacente 8,4, ΔE normal ≥ 19,3. Con «todos contra todos»
(dispersión, coropleta nominal) solo los **tres primeros** slots son seguros: a partir del 4.º se
agrupa en «Otros» o se facetan.

Series y Dispersión toman `--cat-1…8` sin ciclar (`lib/ui/tokens.ts`); en Series, del
9.º sujeto en adelante las líneas van en «Otros» (`--fg-subtle`) con su nombre en la leyenda.
**Pendiente:** la Dispersión colorea por partido ganador (color de BD), no con ≤ 3 slots.

#### Partidos [M]

Color de identidad de `elections.partido` (o Wikidata P465). Reglas nuevas [A]: (1) el texto
encima de un color de partido se elige por contraste (`fg` o `surface-0`, el que dé ≥ 4,5);
(2) en hemiciclo y barras el nombre/sigla va siempre escrito; (3) dos partidos con ΔE < 10
en la misma vista se separan con la trama «puntos» en el segundo y un aviso en la leyenda.

Estado: (1) ✓ (`lib/ui/textoSobre.ts`, en Reparto y Pactos); sobre un color de
luminancia media (el rojo del PSOE, el azul del PP) ni `fg` ni `surface-0` llegan a 4,5 y se
queda el de más contraste. Un partido sin color toma el neutro de «Otros» (`--fg-subtle`). (2)
en el hemiciclo, pendiente: la sigla bajo el arco no se escribe (el desglose está en su
`aria-label` y en una tabla `sr-only`). (3) pendiente. El color de un partido va siempre por `style`: el lint de paleta cruda solo
admite una clase cruda de partido con `// eslint-disable-next-line diseno/paleta-cruda --
<motivo>`, y hoy no hay ninguna.

#### Mapa político [N] ✓

**A nivel país, colores de atlas** (`lib/core/coloresPais.ts`): Francia azul, España amarilla,
Reino Unido rojo, Rusia verde, Alemania gris, Italia verde claro, Portugal verde oscuro, Austria
crema, Turquía y el Imperio otomano verde oliva, Estados Unidos azul, China amarilla, Japón rojo,
Brasil verde…, como en un atlas o en un juego de estrategia (inspiración, no copia). Son datos
en hex, como los de partido; la tabla cubre los 199 países de CGAZ y Natural Earth. Para los que
no tienen convención, los tonos se repartieron contra la vecindad REAL de las tres fuentes de
fronteras (CGAZ, Natural Earth y OHM de 1500 a 2020): ningún par de vecinos queda a menos de
ΔE OKLab 0,06 en ningún tema. Los códigos se normalizan a ISO 3166-1 alfa-3: el `codigo_ine` de
CGAZ y Natural Earth; en OHM, el alfa-3 o, para las entidades `entidad:id:N`, su QID de Wikidata
(el Imperio ruso, el otomano, la III República…, `QID_A_PAIS`) y los códigos retirados (`SUN`,
`CSK`, `DDR`, `YUG`, `XKS`); el `ES` del nivel nación. Lo que no es un país de hoy, y todos los
niveles subnacionales, se colorean por grafo con los diez pasteles de siempre.

- **Vecinos distinguibles.** Dos vecinos a ΔE OKLab < 0,06 (≈ 3 JND) no se quedan así: el de
  menor área cambia de claridad (pasos de 0,05) en el sentido que lo aleja, de forma
  determinista (`separarDeVecinos`). El grafo, a ≥ 0,06 de los vecinos de atlas.
- **Paleta oscura propia** (`lib/core/paletaPolitica.ts`). En oscuro, atlas y pasteles usan una
  variante derivada de la clara: mismo tono OKLCH, claridad de [0,60, 0,98] a [0,32, 0,52]
  conservando el orden, el croma de siempre recortado a sRGB. Sobre todos los rellenos el
  rótulo (`--map-etiqueta`) da ≥ 4,5:1 y la frontera normal a la opacidad del político (0,9),
  ≥ 3:1. Con la opacidad del token (0,45) haría falta claridad ≤ 0,37 y se perdería la
  separación entre vecinos. Repinta al cambiar de tema (`useTokensMapa`), sin recalcular la
  vecindad.
- **Dependencias** (colonias, protectorados, vasallos y los territorios de hoy: Groenlandia,
  Puerto Rico, la Polinesia francesa… `SOBERANO_DE`): un color de la FAMILIA del de su
  metrópoli (`colorDependencia`): mismo tono, croma × 0,7 y claridad desplazada 0,07 hacia el
  fondo (más clara en claro, más oscura en oscuro), a ≥ 0,06 de la metrópoli. Sin línea propia:
  si lindan, las separa la frontera normal y la diferencia de color. Sustituye al tinte claro
  con borde discontinuo 3-2.
- **Leyenda**: a nivel país, «Cada país con su color de atlas; no representa ningún dato» (y,
  en el histórico, que lo que no es un país de hoy lleva un color distinto de sus vecinas); por
  debajo, la de siempre.

#### 4.2.4 Tramas, bordes y marcas

| Señal | Codificación | Significado | Estado |
|---|---|---|---|
| Liso | sin trama | fuente primaria | [M] |
| Puntos | círculos r 0,9 px cada 3 px (tesela 12, `pixelRatio` 2) | 2.ª fuente | [M] |
| Rayas horizontales | 1 px cada 3 px | 3.ª fuente | [M] |
| Cuadrícula | 1 px cada 4 px en los dos ejes | 4.ª fuente | [M] |
| ~~Diagonal 45°~~ | — | reconstruido (grupo, agregado, repartido, aproximado por proxy) | **Retirada**: el mapa no raya lo reconstruido. Lo marcan el «≈» y el `BadgeProcedencia` de la ficha, el Inspector, la Tabla y la lista de ubicaciones. Con ella se fueron la capa `ambitos-reconstruido`, el conmutador «Marca: Normal / Suave» (`marcaDerivados`, que un layout guardado puede traer y se ignora) y la línea «Rayado = …» de la leyenda |
| Contorno discontinuo 4-2 + tinte del color heredado | — | **heredado** (lente Gobierno: mandato del nivel superior; dependencias) | [A] ✓ en la lente Gobierno: tinte del color del gobierno y contorno 4-2 de ese color oscurecido (k 0,45), capa `ambitos-heredado-line`, con el grosor de frontera del nivel ×1,3 (no un fijo). Las *dependencias* del mapa político ya no llevan contorno: color de la familia de su metrópoli (PR 30, «Mapa político») |
| Sin relleno + borde discontinuo 2-2 en `--map-borde` | — | **sin dato** | [A] ✓ (capa `ambitos-sin-dato-line`); antes, gris `#e5e7eb`, indistinguible del 0 divergente |
| Contorno 2,5 px `--map-seleccion` sobre halo 4,5 px `--map-borde-sobre` | — | seleccionada | [A] ✓ |
| Contorno 2 px `--map-foco` discontinuo 3-2 | — | enfocada por teclado | [N] ✓ (capa `ambitos-foco`, por encima de la selección; en claro, mismo color que la selección, §4.1) |
| Contorno 1,5 px `--fg` | — | hover | [A] ✓ (con la frontera por contraste, `--fg` o la inversa) |
| Contorno 2 px color del grupo / relleno 0,35 | — | miembro de grupo (estilo Frontera / Relleno) | [M] |

**Decisión abierta · el discontinuo de lo heredado en lindes compartidas.** Donde dos unidades
heredadas comparten linde, sus dos contornos 4-2 se solapan desfasados y casi parecen una línea
continua. Una opción es sacar lo heredado del filtro de `ambitos-line`, como ya se hace con
«sin dato», para que los huecos dejen ver el tinte (`filtrosBorde`).

**Grosor de frontera por nivel** (`rango_borde`, `ANCHO_BORDE` en `lib/core/estiloFrontera.ts`)
[M]: se conservan los grosores que ya había, con su test. La propuesta original fijaba otros
valores en tres tramos de zoom; los reales son paradas en z 1, 4, 8 y 12 (`ZOOMS_BORDE`) entre
las que MapLibre interpola linealmente:

| Rango | Nivel | z 1 | z 4 | z 8 | z 12 |
|---|---|---|---|---|---|
| 0 | mundo / país | 1,0 | 1,4 | 2,2 | 3,0 |
| 1 | CCAA / ADM1 | 0,7 | 1,0 | 1,5 | 2,0 |
| 2 | provincia / ADM2 | 0,45 | 0,7 | 1,0 | 1,4 |
| 3 | municipio / ADM3+ | 0,25 | 0,35 | 0,6 | 0,9 |
| 4 | sección censal | 0 | 0,15 | 0,3 | 0,5 |

En px. Estrictamente decreciente por rango en cada zoom y con razón ≥ 1,4 entre rangos
contiguos: es lo que deja distinguir dos niveles vecinos con niveles mixtos. En el mapa político
el borde es el dato y se multiplica por 1,3 (`FACTOR_POLITICO`). Lo fino se dibuja encima de lo
grueso (`line-sort-key` por rango).

### 4.3 Tipografía

**[M]** Geist (UI) y Geist Mono (cifras en tabla, códigos, URN). **[A]** escala cerrada de
seis pasos; se prohíben 8, 9 y 10 px (lint, §10).

| Token | Tamaño / interlínea | Peso | Uso | Clase |
|---|---|---|---|---|
| `--text-2xs` | 11 / 14 | 500 | badges, ejes de gráfico, metadatos de leyenda (mínimo absoluto) | `text-2xs` |
| `--text-xs` | 12 / 16 | 400–500 | UI densa: controles, celdas, chips, tooltips | `text-xs` |
| `--text-sm` | 13 / 18 | 400–600 | cuerpo de panel, filas del Inspector, títulos de tarjeta | `text-sm` |
| `--text-md` | 14 / 20 | 600 | título de panel / sección, diálogos | `text-md` |
| `--text-lg` | 18 / 24 | 600 | título de página (Explorador, Ingesta, Admin) | `text-lg` |
| `--text-num-xl` | 24 / 28 | 600, Mono | cifra principal del Inspector y de StatTile | `text-num-xl` |
| `--text-titulo` | 28 / 34 | 600 | **solo portada** (`/inicio`): h1 en móvil, cifras grandes | `text-titulo` |
| `--text-display` | 40 / 44 | 600 | **solo portada**: h1 en escritorio | `text-display` |

- `text-sm` pasa de 14 a **13 px** [A]: el 14 se reserva para títulos. Tailwind v4 permite
  redefinir `--text-sm` en `@theme`.
- Los dos pasos de portada no amplían la escala del cockpit: solo los usa `components/portada/`
  (por convención, con comentario en `@theme`; el lint no lo impone).
- **Cifras**: toda cifra lleva `.num` → `font-variant-numeric: tabular-nums slashed-zero;
  font-feature-settings: "tnum" 1;` y se alinea a la derecha en columnas. En tabla, Geist Mono;
  en prosa (Inspector, tooltips), Geist con `tnum` (se lee mejor y no rompe el ritmo).
- Formato siempre con `Intl.NumberFormat(locale)`: separadores, `compactDisplay` («6,9 M»)
  solo en mapa/leyenda/ejes; la cifra completa en Inspector, Tabla y tooltip. Fechas con
  `Intl.DateTimeFormat`; años negativos con `t("tiempo.anioAC")` [M].
- Unidades en `fg-muted` y separadas por espacio fino (U+202F): «12 345 int$».
- MAYÚSCULAS solo en rótulos de sección de 11 px con `tracking-wide`; nunca en botones (no se
  traducen bien y alargan).

Estado ✓ (escala, `.num`, codemod `scripts/diseno/codemod-texto.mjs`) y en los paneles.
La regla de lint `diseno/texto-px` da error con cualquier `text-[Npx]` en
`components/`, `app/` y `lib/` (salvo tests), y no queda ninguno. Desviaciones y pendientes:

- Los pesos de la tabla (500 en 2xs, 600 en md/lg/num-xl, Mono en num-xl) no van en los
  tokens: el mapeo de §4.7 solo da tamaño e interlínea.
- Los negativos llevan el guion `-` (U+002D) que da `Intl.NumberFormat("es")`, también en los Δ
  (`formatDelta`): un `−` (U+2212) solo en los Δ los haría distintos del resto.
- **Pendiente:** unidades tras espacio fino U+202F en `fg-muted` (los formateadores de
  `lib/core` usan espacio normal; la franja del Inspector sí lo hace); `formatDelta` y
  `fmtCelda` aún no usan `Intl.NumberFormat`.
- **Pendiente:** `text-base` (16 px) sigue en el recuento de Pactos y en algún título: está
  fuera de la escala y el lint no lo ve (decidir `text-md` o `text-lg`).

### 4.4 Espaciado, tamaños y retícula

Base 4 [M] (escala por defecto de Tailwind v4: `--spacing: 0.25rem`).

| Elemento | Valor |
|---|---|
| Altura de control | `xs` 24 · `sm` 28 (defecto en paneles) · `md` 32 (cabecera, formularios) |
| Objetivo táctil mínimo | 24×24 (WCAG 2.5.8) en escritorio; 44×44 bajo `md` (área de toque ampliada con `::after`) |
| Fila de tabla | 28 compacta (defecto) · 32 cómoda · 36 con dos líneas |
| Padding de panel | 12 horizontal · 8 vertical entre bloques · 16 entre secciones |
| Gap de chips / botones | 4 dentro de un grupo · 8 entre grupos |
| Cabecera | 48 (una fila, ≥ `lg`) · 2 × 40 en estrecho |
| Rail | 44 plegado · 160 con rótulos [M] |
| Sección del sidebar | 340 [M] (cabe +30 % de texto a 12 px) |
| PanelDatos | 440 defecto · 320 mín · lienzo − 240 máx [M]; 480 defecto ≥ 1440 [A] |
| BottomBar | 28 |
| Cinta del tiempo | 56 (eje 20 + franjas de fuente 4 × 4 + rótulos 16) |

### 4.5 Radios, elevación, capas, motion

| Token | Valor | Uso |
|---|---|---|
| `--radius-xs` | 3 px | badges, celdas resaltadas, muestras de leyenda |
| `--radius-sm` | 6 px | botones, inputs, chips, tabs |
| `--radius-md` | 8 px | tarjetas, popovers, overlays del mapa, diálogos |
| `--radius-full` | 9999 | fichas de la cabecera, pills de estado de job |

Estado ◐: los cuatro radios existen, pero `--radius-md` pasó de 6 a 8 px en toda la app, así
que botones, inputs y selects con `rounded-md` miden 8 y no 6. **Pendiente:** migrar por rol
(primitivos de `components/ui` primero; `Badge` usa `rounded`, 4 px, y debería ser `xs`). Las
muestras de leyenda ya van en `rounded-xs`.

**Elevación.** En oscuro, la elevación es *luminosidad de superficie* (s0 → s3) + borde; la sombra
solo separa lo que flota sobre el mapa. En claro, superficie blanca + sombra.

| Nivel | Superficie | Sombra (oscuro / claro) | Uso |
|---|---|---|---|
| 0 | `surface-0` | — | lienzo |
| 1 | `surface-1` | — / — | chrome fijo |
| 2 | `surface-1` + borde | `0 1px 2px #0006` / `0 1px 2px #0f172a14` | overlays del mapa (leyenda, controles, barra de comparación) |
| 3 | `surface-3` + borde | `0 8px 24px #000a` / `0 8px 24px #0f172a24` | popovers, menús, tooltip del mapa, toasts |
| 4 | `surface-3` + borde + velo `#000b` / `#0f172a66` | idem | diálogos modales |

**Capas (z-index)** [N], sustituyen los `z-[2000]` sueltos: `--z-mapa-overlay 10`,
`--z-cabecera 20`, `--z-popover 40`, `--z-dialogo 50`, `--z-toast 60`, `--z-skip 70`.

**Pendiente de decidir (z-index).** Las utilidades `z-*` existen, pero solo se usan
`z-skip` en los saltos y `z-popover` en los menús de AppNav y de ⋯ y en el onboarding. Siguen
sueltos Popover y Tooltip
(`z-[1000]`), ConfirmDialog y DialogoElegirPadre (`z-[1100]`), el Toast (`z-[1200]`) y el
BuscadorUniversal (`z-[60]`). Con la escala de arriba, un tooltip dentro de un diálogo quedaría
tapado: Tooltip y Popover van en un portal a `<body>` con 40 y el diálogo está a 50. Hay que
decidir si los popovers flotan sobre los diálogos (p. ej. `--z-popover 55`) o si se pintan
dentro del portal del diálogo; después, la migración es mecánica. Tampoco usan aún el nivel 3
(`surface-3` + `shadow-3`) el Toast y el Popover genérico (siguen en `surface-2` + `shadow-xl`).

**Motion.** `--dur-1 120ms` (hover, pulsar) · `--dur-2 180ms` (popover, cambio de pestaña) ·
`--dur-3 240ms` (abrir sección, plegar panel) · `--ease-std cubic-bezier(.2,0,0,1)` ·
`--ease-salida cubic-bezier(.4,0,1,1)`. Los cambios de color del mapa al cambiar de periodo se
interpolan 180 ms (`fill-color-transition`), lo justo para seguir el cambio sin «animar datos».
`prefers-reduced-motion`: todo a 0 ms y `flyTo` → `jumpTo` [N].

Estado: `--ease-std`, `--ease-salida`, `--animate-entrar` y la regla de *reduced motion* ✓;
el modo Ubicaciones del mapa usa `jumpTo` con movimiento reducido. `--dur-1/2/3` no se
crearon (Tailwind no tiene espacio de nombres de duración) y la transición de 180 ms de
`fill-color` está pendiente.

### 4.6 Iconografía

lucide-react [M], `strokeWidth 1.75`, 16 px en controles `sm/md`, 14 px en filas densas, 12 px
dentro de badges. Iconos con significado fijo (no reutilizar para otra cosa):

| Concepto | Icono | Concepto | Icono |
|---|---|---|---|
| Datos (sección) | `Database` | Fuente / procedencia | `Info` (ⓘ) |
| Consultas | `ListFilter` | Licencia restringida | `Lock` |
| Grupos | `Group` | No cubre el periodo | `CalendarX2` |
| Bloques / Clases | `Blocks` | Sustituye a… | `Replace` |
| Escenarios | `GitBranch` | Reconstruido | glifo «≈» (texto, no icono) |
| Lente | `Palette` | Editado en escenario | `PencilLine` |
| Expresión | `SlidersHorizontal` | Comparar | `Columns2` |
| Inspector | `PanelRight` | Tabla / Series / Dispersión | `Table2` / `ChartLine` / `ChartScatter` |
| Reparto / Pactos / Editar | `ChartPie` / `Handshake` / `SquarePen` | Job: cola/en curso/ok/error/cancelado | `Clock` / `Loader` / `CheckCircle2` / `XOctagon` / `Ban` |

Las muestras de trama del mapa se pintan con `MarcaFuente` [M], que se amplía con `heredado`
(borde discontinuo) y `vacia` [A]: es la **única** fuente de verdad de la iconografía de tramas
en leyenda, Gestor, Tabla y tooltip. (La `diagonal` ya no hace falta: la trama de reconstruido
se retiró, §4.2.4.)

**La marca.** El isotipo es el topo sobre los estratos ([marca.md](marca.md)): un SVG
generado desde `lib/marca/topo`, con su propia paleta de tierras (sin teal ni acento, para
no competir con el mapa), decorativo en el botón-menú de `AppNav` y cambiante en el
workbench con la cinta y el ámbito. No es un icono de lucide ni usa los tokens de la UI.

### 4.7 Mapeo exacto a CSS y Tailwind v4

Reemplaza la cabecera de tokens de `web/app/globals.css`. Los nombres existentes se conservan;
lo nuevo se añade.

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));

:root {
  color-scheme: light;
  /* Superficies */
  --surface-0: #f4f5f7; --surface-1: #ffffff; --surface-2: #f8fafc; --surface-3: #ffffff;
  /* Bordes */
  --border: #e4e7ec; --border-strong: #cbd2da; --border-control: #7b8492;
  /* Texto */
  --fg: #151c28; --fg-muted: #4f5967; --fg-subtle: #636c7a;
  /* Acento y foco */
  --accent: #0369a1; --accent-hover: #075985; --accent-fg: #ffffff; --accent-soft: #e0f2fe;
  --focus: #0369a1;
  /* Estados */
  --success: #047857; --warning: #b45309; --danger: #c81e1e; --danger-soft: #fee2e2;
  /* Categórica (identidad). --fuente-n = alias con el mismo significado de siempre */
  --cat-1: #2a78d6; --cat-2: #d4561f; --cat-3: #138a60; --cat-4: #b07800;
  --cat-5: #c9568a; --cat-6: #008300; --cat-7: #6250d6; --cat-8: #d23c3b;
  /* Secuencial (magnitud): «poco» se funde con el fondo */
  --seq-1: #c5fbf6; --seq-2: #94e7e1; --seq-3: #62d1cb; --seq-4: #2abbb4; --seq-5: #00a39c;
  --seq-6: #008a84; --seq-7: #00716c; --seq-8: #005753; --seq-9: #053e3c;
  /* Divergente (Δ): -4 … 0 … +4 */
  --div-n4: #4e3e69; --div-n3: #835cbe; --div-n2: #b38df4; --div-n1: #decdff; --div-0: #f0eeeb;
  --div-p1: #fcccad; --div-p2: #ec904b; --div-p3: #bc6314; --div-p4: #724b2f;
  /* Mapa (los lee lib/map/tokensMapa.ts) */
  --map-fondo: #e9edf1; --map-fuera: #dde2e8;
  --map-borde: #151c28; --map-borde-opacidad: 0.55;
  --map-borde-sobre: #ffffff; --map-trama: #151c28;
  /* Sombras */
  --shadow-2: 0 1px 2px #0f172a14; --shadow-3: 0 8px 24px #0f172a24; --velo: #0f172a66;
}

.dark {
  color-scheme: dark;
  --surface-0: #0a0c10; --surface-1: #14171c; --surface-2: #1c2026; --surface-3: #232830;
  --border: #272c34; --border-strong: #3a414c; --border-control: #727b89;
  --fg: #e6e9ee; --fg-muted: #a3acb8; --fg-subtle: #8a93a0;
  --accent: #38bdf8; --accent-hover: #7dd3fc; --accent-fg: #04141f; --accent-soft: #0b2b3a;
  --focus: #7dd3fc;
  --success: #34d399; --warning: #fbbf24; --danger: #f87171; --danger-soft: #3a1212;
  --cat-1: #3987e5; --cat-2: #d95926; --cat-3: #199e70; --cat-4: #c98500;
  --cat-5: #d55181; --cat-6: #008300; --cat-7: #9085e9; --cat-8: #e66767;
  --seq-1: #053e3c; --seq-2: #005653; --seq-3: #006f6a; --seq-4: #008882; --seq-5: #00a099;
  --seq-6: #23b7b0; --seq-7: #5dccc6; --seq-8: #8ee1db; --seq-9: #bff4f0;
  --div-n4: #deceff; --div-n3: #b591f1; --div-n2: #8662be; --div-n1: #53446d; --div-0: #393835;
  --div-p1: #674428; --div-p2: #b16410; --div-p3: #e6954e; --div-p4: #fed5b4;
  --map-fondo: #0a0c10; --map-fuera: #1a1e24;
  --map-borde: #e6e9ee; --map-borde-opacidad: 0.45;
  --map-borde-sobre: #0a0c10; --map-trama: #e6e9ee;
  --shadow-2: 0 1px 2px #0006; --shadow-3: 0 8px 24px #000a; --velo: #000b;
}

/* Alias de compatibilidad: mismo significado, ahora validados para CVD. */
:root, .dark {
  --fuente-1: var(--cat-1); --fuente-2: var(--cat-2); --fuente-3: var(--cat-3);
  --fuente-4: var(--cat-4); --fuente-5: var(--cat-5); --fuente-6: var(--cat-6);
  --fuente-7: var(--cat-7); --fuente-8: var(--cat-8);
}

@theme inline {
  --color-background: var(--surface-0);
  --color-foreground: var(--fg);
  --color-surface-0: var(--surface-0);
  --color-surface-1: var(--surface-1);
  --color-surface-2: var(--surface-2);
  --color-surface-3: var(--surface-3);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-border-control: var(--border-control);
  --color-fg: var(--fg);
  --color-fg-muted: var(--fg-muted);
  --color-fg-subtle: var(--fg-subtle);
  --color-accent: var(--accent);
  --color-accent-hover: var(--accent-hover);
  --color-accent-fg: var(--accent-fg);
  --color-accent-soft: var(--accent-soft);
  --color-focus: var(--focus);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
  --color-danger-soft: var(--danger-soft);
  --color-cat-1: var(--cat-1); --color-cat-2: var(--cat-2); --color-cat-3: var(--cat-3);
  --color-cat-4: var(--cat-4); --color-cat-5: var(--cat-5); --color-cat-6: var(--cat-6);
  --color-cat-7: var(--cat-7); --color-cat-8: var(--cat-8);

  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);

  --shadow-2: var(--shadow-2);
  --shadow-3: var(--shadow-3);
}

/* Valores estáticos (no cambian por tema): `@theme` normal. */
@theme {
  --text-2xs: 11px;   --text-2xs--line-height: 14px;
  --text-xs: 12px;    --text-xs--line-height: 16px;
  --text-sm: 13px;    --text-sm--line-height: 18px;
  --text-md: 14px;    --text-md--line-height: 20px;
  --text-lg: 18px;    --text-lg--line-height: 24px;
  --text-num-xl: 24px; --text-num-xl--line-height: 28px;

  --radius-xs: 3px; --radius-sm: 6px; --radius-md: 8px;

  --ease-std: cubic-bezier(0.2, 0, 0, 1);
  --ease-salida: cubic-bezier(0.4, 0, 1, 1);
  --animate-entrar: entrar 180ms var(--ease-std);
  @keyframes entrar { from { opacity: 0; transform: translateY(2px); } }
}

/* `@utility` (no `@layer utilities`): así admiten variantes (`md:num`, `focus-visible:foco`). */
@utility num { font-variant-numeric: tabular-nums slashed-zero; font-feature-settings: "tnum" 1; }
@utility foco { outline: 2px solid var(--focus); outline-offset: 2px; }
@utility z-mapa-overlay { z-index: 10; }
@utility z-cabecera { z-index: 20; }
@utility z-popover { z-index: 40; }
@utility z-dialogo { z-index: 50; }
@utility z-toast { z-index: 60; }
@utility z-skip { z-index: 70; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0ms !important; transition-duration: 0ms !important; }
}
```

Las rampas `--seq-*`/`--div-*` **no** pasan por `@theme`: las consume el cálculo de color
(`lib/map/rampas.ts` [N]) vía `tokensMapa`, no una clase. Igual que hoy `--fuente-n`.

---

## 5. Biblioteca de componentes

Estados normalizados (columna «Estados» de cada tabla):

| Estado | Regla visual | Regla de comportamiento |
|---|---|---|
| Reposo | tokens base | — |
| Hover | `surface-2` de fondo o `fg` en texto; 120 ms | nunca es la única forma de ver información |
| Foco | anillo 2 px `--focus`, offset 2 (dentro de tablas offset −2) | `:focus-visible`; siempre visible, nunca recortado por `overflow` |
| Activo / seleccionado | `accent` (relleno) o `accent-soft` + borde `accent`; además `aria-pressed`/`aria-selected`/`aria-current` | distinguible sin color: peso 600 o marca ✓ |
| Deshabilitado **con motivo** | `fg-subtle`, sin opacidad global; icono `Lock`/`CalendarX2` si aplica | `aria-disabled="true"` (**no** `disabled`), enfocable, el motivo en `aria-describedby` y en tooltip al foco/hover; en listas, el motivo escrito en línea |
| Cargando | skeleton con el **tamaño final** (sin saltos); spinner solo en acciones < 2 s | `aria-busy="true"` en el contenedor |
| Error | borde/icono `danger` + texto «qué pasó · qué hacer» + «Reintentar» | `role="alert"` solo si lo dispara el usuario; si no, `status` |

### 5.1 Primitivos

| Componente | Anatomía | Variantes | Notas | Estado |
|---|---|---|---|---|
| **Button** | [icono 16] etiqueta [atajo/kbd] | `primary` · `default` · `ghost` · `danger`; tamaños `xs/sm/md` | Prop nueva `motivoDeshabilitado?: string` → `aria-disabled` + tooltip; se quita `disabled:pointer-events-none`. `loading` mantiene el ancho y pone `aria-busy` | [A] ✓ |
| **IconButton** | icono en caja 24/28/32 | `ghost` · `toggle` | `label` obligatorio [M]; mismo `motivoDeshabilitado` | [A] ✓ (objetivo táctil 44 bajo `md`) |
| **Chip** | [muestra] texto [contador] [×] | `filtro` (toggle), `entidad` (grupo/virtual, borde discontinuo si virtual [M]), `estado` | Altura 24; `×` con su propio `aria-label` («Quitar Soria del grupo») | [N] pendiente (no hay un Chip genérico) |
| **Ficha de cabecera** (`FichasVista`) | rótulo 11 `fg-muted` / valor 12 `fg` / ▾ | normal · modificada (punto `accent`) · con aviso (icono `warning`) | Es un *menu button* que abre su editor en popover. Máx. 28 ch con truncado medio y título completo en `aria-label` | [A] ◐: segunda fila por medida, carrusel en móvil y objetivo táctil; faltan «modificada» y «con aviso» |
| **Tabs** | lista + paneles | `subrayado` (PanelDatos, Ingesta) · `segmentado` (vista, escala) | `role=tablist`, flechas mueven, Home/End; pestaña no disponible en el dominio → **no se pinta** (es contexto, no permiso) [M] | [A] pendiente |
| **Select / Combobox** | etiqueta · control · ayuda | nativo (≤ 12 opciones) · combobox con búsqueda | Opciones deshabilitadas con motivo como segunda línea 11 px | [A] pendiente (el primitivo sigue en `border-border` sobre `surface-2`, §4.1) |
| **Badge** | texto 11 / 500, radio 3 | `neutro` `ok` `aviso` `error` `acento` `apagado` [M] | `ok/aviso/error` llevan icono 12 | [A] pendiente (radio 4, no 3) |
| **BadgeProcedencia** | ⓘ · [trama] · fuente · periodo · [≈] · [Lock] | `inline` (tras una cifra) · `fila` (Inspector) · `cabecera` (columna de Tabla) | Popover con: indicador + expresión, fuente y edición, periodo pedido → servido, licencia + atribución obligatoria, «sustituye a», «≈ reconstruido de N ubicaciones (nivel)», enlace a ficha de fuente / linaje. Teclado: `Enter` abre, `Esc` cierra | [N] ✓ (en las celdas de la Tabla, solo las marcas, sin popover: el ⓘ va por columna) |
| **Tooltip** | caja `surface-3` 12 px, máx. 280 | — | Solo complementa: nunca contiene lo único que explica algo [M] | [M] |
| **Popover** | `surface-3`, radio 8, sombra 3 | — | Foco atrapado si contiene controles; `Esc` devuelve el foco | [M] ◐: `rol="menu"`, modo controlado, `devolverFocoA`, `cierraSolo`, `etiqueta` y props del hijo fusionadas; faltan `surface-3`, sombra 3 y nombre accesible por defecto |
| **Dialog / ConfirmDialog** | título 14 · cuerpo 13 · acciones a la derecha (primaria al final) | `info` · `peligro` | `role=dialog`, `aria-modal`, foco inicial en la acción **no destructiva** | [A] ◐: Enter sobre «Cancelar» cancela y el foco inicial es la acción segura; velo `--velo`. Falta devolver el foco al disparador al cerrar |
| **Toast** | icono · mensaje · [acción] · × | `info` · `ok` · `error` | Abajo-derecha sobre la BottomBar, máx. 3 apilados, 6 s (los de error no caducan); región `aria-live="polite"` única; «Deshacer» como acción | [N] ✓ (duración por aviso para «Deshacer» de 10 s); faltan `surface-3`, `shadow-3` y `z-toast` (§4.5) |
| **EmptyState** | icono 20 · título 13 · pista · acción | `compacto` · `panel` · `página` | Siempre una acción o un porqué | [M] |
| **Skeleton** | bloques `surface-2` con brillo 1,2 s (sin brillo en *reduced motion*) | línea · celda · mapa | Del tamaño final | [M] |

### 5.2 Componentes de dato

| Componente | Anatomía | Variantes y estados | Estado |
|---|---|---|---|
| **SelectorExpresion** | *Atajos* (botones 24) · por eje: etiqueta 11 + select · **rótulo resultante** «PIB · per cápita · PPA · precios corrientes · int$» en 12 `fg` | Opción no publicada: `aria-disabled` + «no se publica a nivel CCAA»; dimensiones huérfanas: badge `aviso` + «Volver a automática»; salto a la expresión más cercana: el rótulo se anima 180 ms y un `status` dice qué ejes cambiaron («También cambió: tipo de cambio → PPA») | [A] (el anuncio es nuevo) pendiente: el `status` «También cambió…» no está |
| **MetricPicker** | combobox de indicador (agrupado por tema, búsqueda por nombre/código/sinónimo) + SelectorExpresion en línea + × | `con nivel` (Gestor) / `sin nivel` (Tabla, Consultas, Dispersión) [M] | [M] |
| **FilaFuente** (Gestor, ≥ 2 fuentes) | prioridad (1–4) · MarcaFuente · nombre + edición · niveles · unidad · licencias · estado · ↑ ↓ · × | Estados con icono + texto: `en uso` · `sustituye a X: no cubre 2023` (`Replace`) · `no cubre 2023` (`CalendarX2`) · `bloqueada por licencia` (`Lock`) · `no publica este recorte` · `esperando el periodo de la principal` (spinner) · `en pausa (comparando fuentes)` | [A] sin cambios en esta implementación |
| **TablaDensa** | barra (filtro · columnas · densidad · CSV) · cabecera fija (nombre + unidad + BadgeProcedencia `cabecera`) · filas fijadas (total, grupos) · cuerpo virtualizado | Fila 28; cifras `.num` alineadas a la derecha; celda editada (`PencilLine` 12 + fondo `accent-soft`); celda de otra fuente (MarcaFuente); celda reconstruida («≈»); celda sin dato («—» + motivo en `title` y en lector de pantalla); orden por cabecera (`aria-sort`); grid ARIA con navegación por celdas | [A] ◐: cabecera con BadgeProcedencia y marcas en las celdas; el `Lock` de cabecera, el grid ARIA y la navegación por celdas, pendientes |
| **Leyenda del mapa** (`MapLegend` + `LeyendaFuente`) | título = rótulo de la expresión · rampa (continua: barra 8 px con 5 marcas; clases: muestras 12 × 12 con rango) · «▢ sin dato (N)» · bloque fuentes (una línea por fuente: trama, nombre, N territorios, ⓘ) · bloque marcas (heredado) | `completa` (overlay 240 px, abajo-izquierda) · `compacta` (en BottomBar) · `plegada` (solo título) | [A] ◐: barra de 8 px con mín · mediana · máx (no 5 marcas), divergente con «0 = sin cambio», fila de heredado; sin línea de reconstruido (el mapa no lo raya); variantes `compacta`/`plegada`, pendientes |
| **Línea temporal** | eje continuo de años (marcas cada 10, etiquetas 11) · marcas de elección (rombo + año) · cursor (asa 16 px, enfocable) · franjas por fuente (4 px, opaca donde se usa / 30 % donde solo está) · botones ◂ ▸ y ▶ reproducir | Teclado: ← → ±1 año, Mayús ±10, Re Pág/Av Pág elección anterior/siguiente, Inicio/Fin; `role="slider"` con `aria-valuetext` («2022 · FMI WEO · 17 de 19 con dato»); años sin dato en ninguna fuente: tic tenue y el cursor salta | [A] ◐: `slider` con su teclado y `aria-valuetext`; el asa de 16 px no se pinta (sigue la raya de 1 px con el anillo de foco) |
| **Tooltip del mapa** (`MapTooltip`) | nombre + nivel · cifra 13 `.num` + unidad · BadgeProcedencia `inline` · filas extra (otras fuentes con Δ %) · en comparación A / B / Δ | Se fija tras `RETARDO_FIJADO_MS` [M] o con `Enter`; se abre también con foco de teclado (§9); nunca tapa el cursor (offset 12) | [A] pendiente (sin BadgeProcedencia; el Δ se escribe «5,0 %» y no «+5,0 pp») |
| **Tarjeta de Inspector** | cabecera (nombre 14, ruta 11, acciones) · franja de cifra principal (num-xl + unidad + Badge + Δ) · secciones plegables (campos, relaciones, historia, gobierno) | `ubicación` · `grupo` («≈ N ubicaciones · nivel», badge, sin editar) · `virtual` (borde discontinuo) · `fijada` (chip «Fijado · × soltar») | [A] ◐ (ver §6.4) |
| **StatTile** | rótulo 11 · cifra num-xl · Δ con flecha + signo + texto («+1,2 pp vs 2019») | `neutro` · `con comparación` | [M] |
| **Gráficos** (`charts/*`) | título = rótulo del dato · ejes `fg-subtle` 11 · rejilla `border` 1 px · marcas | **Líneas**: 2 px, punto 8 px al hover, primaria continua / otras fuentes discontinuas 4-3 [M]; etiqueta directa al final de cada línea (≤ 4). **Barras**: horizontales para nombres largos, extremo de dato redondeado 3 px, hueco 2 px. **Dispersión**: puntos 8 px con anillo `surface-1` 1,5 px; ≤ 3 colores categóricos, el resto «Otros»; regresión opcional con banda. **Hemiciclo**: escaños como círculos por partido ordenados por eje ideológico, línea de mayoría absoluta discontinua con rótulo «Mayoría 176», sigla y escaños escritos bajo el arco | [A] ◐: líneas de 2 px, punto 8 al pasar, rejilla de 1 px, puntos de 8 con anillo, «Mayoría 176»; pendientes la etiqueta directa ≤ 4 series, las barras redondeadas con hueco de 2 px, ≤ 3 colores en Dispersión y el hemiciclo con círculos y siglas bajo el arco |
| **BarraComparacion** | A (rótulo + valor) · ⇄ · B (selector + valor) · Δ · × | modos: lado a lado [M]; diferencia/ratio «próximamente» deshabilitados con motivo | [A] pendiente |

### 5.3 Shell

| Componente | Anatomía | Estado |
|---|---|---|
| **AppNav** | marca-menú (§3.3) | [N] ✓ (§3.3) |
| **WorkbenchHeader** | AppNav · MenuVistas · chip escenario (nombre, vN, «Guardar vN+1», • si hay cambios sin guardar) · FichasVista · SelectorVista · Buscar (⌘K) · Compartir · Exportar · ⋯ (ayuda, resetear, tema, GitHub) | [A] ✓ (ayuda, resetear, tema y GitHub al menú ⋯; en móvil también la vista del lienzo, Compartir y Exportar). El «•» de cambios sin guardar, pendiente |
| **Sidebar** | rail (44/160) + sección 340 con cabecera 32 (título 11 mayúsculas + plegar) | [A] cinco secciones (§3.4) ✓ |
| **PanelDatos** | tabs subrayadas (32) · contenido · divisor arrastrable 4 px (enfocable: ← → ajustan 16 px, doble clic/`Enter` restablece 440) | [A] (divisor accesible) ✓ ya estaba |
| **BottomBar** | leyenda compacta · atribuciones «© INE · CC BY 4.0 · FMI · …» (enlaces) · escala · coordenadas | [M] |

---

## 6. Pantallas clave

Estados transversales, que cada pantalla concreta abajo:

| Estado | Patrón |
|---|---|
| **Vacío** | EmptyState con *qué falta* y *la acción* que lo crea |
| **Cargando** | skeleton a tamaño final; el mapa conserva el periodo anterior pintado y muestra una barra de 2 px `accent` indeterminada bajo la cabecera (no se vacía el mapa) |
| **Error** | mensaje «qué · por qué · qué hacer» + Reintentar + id técnico copiable; `ErrorBoundary` por panel [M] |
| **Sin licencia** | `Lock` + «INE no permite redistribuir esta serie a nivel sección» + alternativa («Ver a nivel municipio», «Usar Eurostat») — nunca un mapa vacío sin explicación |
| **Sin cobertura** | `CalendarX2` + «Sin dato en 2023 para este nivel · último disponible: 2021 [Ir a 2021]» o «No se publica a nivel provincia [Ver por CCAA]» |

### 6.1 Workbench — vista «Mapa + Datos» (defecto, ≥ 1280)

```
0                                                                                     1440
┌──────────────────────────────────────────────────────────────────────────────────────┐ 0
│ Histopos▾  Vista: Económica (modificada)▾  ⎇ Mi análisis v3 [Guardar v4]•           │
│ [Dato: PIB · per cápita · PPA ▾][Ámbito: España › CCAA ▾][Tiempo: 2022 ▾]           │
│ [Codificación: Coropleta ▾][Comparar ▾]      [Mapa|Mapa+Datos|Datos] ⌕ ⇪ ⤓ ⋯      │ 48
├──┬────────────────────────────────┬──────────────────────────────────────┬──────────┤
│▣ │ DATOS                        ⟨ │                         [≡ grupos ◐] │Inspector │
│⏚ │ Fuente activa                  │                                      │Tabla …   │
│⧉ │  ◉ Indicador  ○ Elección       │                                      ├──────────┤
│▦ │  [PIB ▾] [FMI WEO 2026-10 ▾]   │            MAPA (MapLibre)           │ Madrid   │
│⎇ │ Expresión                      │                                      │ ES › CCAA│
│  │  [Auto][PIB][PIB PPA][pc][PPApc]│                                     │ 52 418   │
│  │  Normalización [per cápita ▾]  │                                      │ int$ ⓘ   │
│  │  Moneda       [PPA ▾]          │  ┌ Leyenda ───────┐       [+][−][⌖]  │ FMI·2022 │
│  │  Precios      [corrientes ▾]   │  │PIB pc PPA int$ │                   │ ▲ 1,8 %  │
│  │  → PIB · pc · PPA · int$       │  │▁▂▃▄▅▆▇█ 18k–52k│                   │ …        │
│  │ Fuentes (1) [+ Añadir]         │  │▢ sin dato (0)  │                   │          │
│  │ Cálculos ▸  Lente ▸            │  └────────────────┘                   │          │
│  │                                │ ◂ 1950 ─────●2022──────── 2031 ▸ ▶    │          │
│  │                                │   ▬▬▬▬▬▬▬▬▬▬▬▬▬ FMI   ▬▬▬ INE         │          │
├──┴────────────────────────────────┴──────────────────────────────────────┴──────────┤
│ ▁▂▃▅▇ PIB pc PPA · 2022     © FMI WEO (términos FMI) · © INE CC BY 4.0     100 km  │ 28
└──────────────────────────────────────────────────────────────────────────────────────┘
  44   340                                                                   440
```

Jerarquía: (1) la pregunta (fichas) → (2) el mapa → (3) la cifra del Inspector → (4) la
procedencia. En 1280 con la sección abierta: mapa = 1280 − 44 − 340 − 440 = 456 px (≥ 240 ✓).

**[A] Cabecera en dos niveles a partir de 1280 hacia abajo** ✓: si las fichas no caben
en una línea (medido con `ResizeObserver`, no con un punto de corte), pasan a la segunda fila
completa de 40 px. Así el +30 % de i18n no recorta nunca. Con los datos del e2e, a 1440 px la
cabecera ya sale en dos filas (las fichas miden 720–850 px).

### 6.2 Workbench — «Mapa» y «Datos»

- **Mapa**: PanelDatos desmontado (el mapa sigue siendo único [M]); el Inspector se puede pedir
  («ver ficha», `?panel=`) y saca de esta vista [M]. Leyenda completa por defecto.
- **Datos**: mapa oculto (no desmontado [M]); PanelDatos ocupa el lienzo; la Tabla pasa a
  densidad cómoda y muestra más columnas; Series y Dispersión crecen a lo ancho. La línea
  temporal **se mantiene** encima del panel (es el control de periodo), en versión de 40 px.

### 6.3 Onboarding [A] ✓

Hoy: tarjeta de pasos sobre el lienzo. Propuesta: **tres pasos anclados a la interfaz real**
(no un tour de 8), cada uno con una acción que se hace de verdad, y una salida «Ya sé usarlo»
siempre visible:

1. **«Elige qué ver»** → apunta a la ficha *Dato*; ofrece 4 vistas de fábrica como tarjetas
   (Política · Económica · Demografía · Elecciones 2023).
2. **«Muévete en el tiempo»** → apunta a la cinta; ←/→ para cambiar de año.
3. **«Lee la cifra y su fuente»** → apunta al Inspector y a ⓘ.

Panel no modal anclado (popover con `role="dialog"` sin `aria-modal`), descartable con `Esc`,
reabrible desde ⋯ › Ayuda. Estado vacío del Workbench sin dato elegido = paso 1 en grande en
el lienzo.

Implementado como dice el texto, con estas diferencias:

- **Arranca cerrado.** Se abre desde ⋯ › Ayuda; no sale solo la primera vez (§7 a, paso 1).
  Es la decisión anterior del bloque 1 (`0fbf757`) y queda como **decisión abierta**: el
  onboarding nuevo ya no es modal, y abrirlo en el primer uso es cambiar el valor inicial de
  `onboardingDismissed` en `lib/store/uiSlice.ts`.
- **«Elecciones 2023» no existe** entre las vistas de sistema (`web/lib/config/vistasSistema.json`):
  en su sitio el paso 1 ofrece «Otro dato…», que abre la ficha Dato. Crear esa vista es una
  **decisión abierta**; basta con añadirla al fichero con la marca `destacada` (el paso 1
  ofrece las destacadas, en el orden del fichero).
- El estado vacío no aplica: el Workbench siempre tiene un dato (el escenario electoral).
- Si el ancla no se ve, el paso la saca (la cinta deja «solo datos»; el paso 3 pide el
  Inspector); si aun así no existe, el paso se degrada a un panel centrado con la acción
  deshabilitada con motivo.

### 6.4 Inspector — ubicación y grupo

```
┌ Inspector ──────────────────────────── 440 ┐
│ Castilla y León            ⋯ ↗ ficha  ⌖   │  14/600 · acciones 28
│ España › Comunidad autónoma                │  11 fg-subtle
│ ─────────────────────────────────────────── │
│ PIB · per cápita · PPA · 2022              │  11 fg-muted
│ 34 512 int$          ▲ +2,1 % vs 2021      │  num-xl · Δ con signo y texto
│ ⓘ FMI WEO 2026-10 · términos FMI           │  BadgeProcedencia fila
│ Rango 9.º de 17 · ▁▂▃▅▇ (marca en su paso) │
│ ─────────────────────────────────────────── │
│ ▾ Campos (Económica)                [⚙]    │
│   Población        2 383 139   INE 2023 ⓘ  │  fila 28, cifra .num
│   Paro             9,8 %       INE 2024 ⓘ  │
│   Deuda            —  sin dato a nivel CCAA│  P4
│ ▸ Relaciones (gobierno, pertenencias)      │
│ ▸ Historia                                  │
│ ▸ Ubicaciones inferiores (9 provincias)    │
└─────────────────────────────────────────────┘
```

**Grupo**: cabecera «Meseta norte · grupo de 3 CCAA» + chip «Fijado × soltar»; la cifra
principal lleva **«≈»** y debajo «Reconstruido de 3 CCAA (suma de PIB / suma de población)»;
si las piezas vienen de fuentes distintas, «varias fuentes» sin trama [M]; no hay botón de
editar (`motivoDeshabilitado`: «Un grupo no se edita: edita sus ubicaciones»); sección
«Miembros» con valor por miembro y su procedencia.

Estado ◐: la franja (`components/panels/inspector/FranjaCifra.tsx`) lleva rótulo, cifra
`num-xl` con la unidad tras U+202F, el BadgeProcedencia en su línea, la Δ con flecha, signo y
texto y el puesto «N.º de M» con una mini-rampa de cinco pasos que marca el suyo (también por
forma); el chip «Fijado · × soltar»; y los estados de carga (solo la franja), sin dato y sin
licencia. **Desviación:** la Δ solo sale con una comparación de periodos activa (sin ella el
periodo anterior no está cargado; tenerla siempre costaría una o dos peticiones por cambio de
periodo). **Pendiente:** «Ver a nivel superior» sin licencia, «último: 2021 [Ir]» sin
cobertura, el skeleton de cabecera y seis filas, y «Reconstruido de 3 CCAA (regla)» completo
bajo la cifra de un grupo (hoy «≈ N ubicaciones» y la regla en el `title`).

Estado ✓: la segunda línea es la ruta (`rutaDeUbicacion`, `lib/core/identidadUbicacion.ts`):
los ancestros desde el país y el nivel («España › Comunidad de Madrid › Provincia»; un país, su
subregión: «Europa Meridional › País»). Ya no dice «INE {código}», que mentía fuera de España
(`ES` y `ESP` son ISO, `ADM:503` un id interno). El código oficial va, con su esquema
(`codigoConEsquema`: INE de cada nivel, ISO 3166-1 alfa-2/alfa-3, M49), en un botón «copiar»
junto al nombre; si la clave del mapa es interna (división del mundo, entidad histórica sin
ISO-3, fusión, virtual, grupo) no hay botón. **Pendiente:** «↗ ficha» (los demás códigos —NUTS,
ISO 3166-2— y el URN viven en la ficha del Explorador).

| Estado | Inspector |
|---|---|
| Vacío | «Selecciona una ubicación en el mapa o en la Tabla» + atajo «/ buscar» |
| Cargando | skeleton de cabecera + franja + 6 filas |
| Error | por sección (una relación caída no tumba la ficha) |
| Sin licencia | la franja muestra `Lock` + motivo + «Ver a nivel superior» |
| Sin cobertura | «Sin dato en 2022 · último: 2021 [Ir]»; los campos sin dato dicen el motivo en línea |

### 6.5 Gestor de fuente (Datos › Fuente activa)

```
┌ DATOS ─────────────────────────────── 340 ┐
│ Qué se pinta                               │
│  ( Indicador | Elección )   segmentado     │
│  [PIB ▾                              ]     │  MetricPicker
│ Expresión                                  │
│  [Auto] [PIB] [PIB PPA] [pc] [PPA pc]      │
│  Normalización  [per cápita        ▾]      │
│  Moneda         [PPA (int$)        ▾]      │
│  Precios        [corrientes        ▾]      │
│    constantes 2017 · no se publica en CCAA │  opción deshabilitada con motivo
│  = PIB · per cápita · PPA · int$           │  rótulo resultante
│ Fuentes  (2 de 4)            [+ Añadir]    │
│  1 ■ FMI WEO 2026-10  país·CCAA  int$  ↑↓× │
│     ✓ en uso · 17 CCAA                     │
│  2 ⁘ Eurostat 2025     CCAA·prov int$ ↑↓×  │
│     ⎘ no cubre 2023                        │
│ Cómo se pinta (lente)                      │
│  ( Coropleta | Clases | Política | Gob. )  │
└────────────────────────────────────────────┘
```

Separación **visual** de los dos ejes ortogonales [A]: dos bloques titulados «Qué se pinta»
(fuente activa + expresión + fuentes) y «Cómo se pinta» (lente), con un divisor; la ficha
*Dato* de la cabecera y la ficha *Codificación* corresponden uno a uno.

Estados: vacío («Elige un indicador o una elección»); cargando catálogo (~13 s en frío: skeleton
de los selects + «Cargando el catálogo…», la vista ya aplicada se pinta igual [M]); error de
catálogo (Reintentar; el dato activo sigue pintado); sin licencia (fila de fuente con `Lock`,
no seleccionable como primaria, motivo escrito); sin cobertura (fila «no cubre 2023» y, en la
primaria, «sustituida por INE»).

### 6.6 Tabla · Series · Dispersión

**Tabla** (PanelDatos o vista Datos): barra 32 (filtro ⌕ · Columnas ▾ · densidad · CSV) ·
cabecera fija 36 (nombre 12/600 + unidad 11 + ⓘ por fuente) · filas fijadas (Total del ámbito,
grupos visibles) en `surface-2` · cuerpo virtualizado (`@tanstack/react-virtual` [M]). Primera
columna fija al hacer scroll horizontal. Doble clic o `Enter` edita [M]; `F2` también.

**Series**: gráfico de líneas (alto mínimo 200) + rejilla sujetos × periodos debajo [M]; selector
de sujetos (≤ 8 colores categóricos, a partir de 9 se piden explícitamente); «Una línea por
fuente» [M] con trazo discontinuo para las no primarias.

**Dispersión**: dos MetricPicker (X, Y) + tamaño opcional; ejes con rótulo completo de la
expresión; puntos seleccionables (sincronizados con mapa y Tabla); cuadrantes por mediana
opcional; texto alternativo generado: «Correlación r = 0,62 entre … (17 CCAA, 2022)».

| Estado | Tabla | Series | Dispersión |
|---|---|---|---|
| Vacío | «No hay ubicaciones en este ámbito» | «Elige sujetos» | «Elige X e Y» |
| Cargando | 12 filas skeleton | eje + líneas skeleton | nube skeleton |
| Error | barra de error sobre la tabla; columnas que sí llegaron se muestran | por línea | — |
| Sin licencia | columna con `Lock` en cabecera y celdas «—» con motivo | línea ausente + aviso en leyenda | eje deshabilitado con motivo |
| Sin cobertura | celdas «—» con «no cubre 2023» en `title` y lector | huecos en la línea (no se interpola) | puntos excluidos contados: «3 sin dato» |

### 6.7 Simulador · Reparto · Pactos (dominio electoral)

**Reparto** (pestaña): Hemiciclo (ancho del panel, alto ≈ 0,55 × ancho) · tabla de partidos
(sigla con muestra, votos, %, escaños, Δ escaños vs real) · selector de circunscripción
(«Total» por defecto) · barrera y magnitud visibles («D'Hondt · barrera 3 % · 350 escaños»).
Cuando hay simulación, cada fila muestra *real → simulado* y el hemiciclo dibuja los escaños que
cambian con borde `accent` 2 px.

**Editar** (simulador): por ubicación o grupo, lista de partidos con campo numérico (votos o
%), trasvases A→B con slider + campo, swing global; botón «Restablecer» por fila. Toda edición
aparece como chip en Escenarios › Cambios.

**Pactos**: lista de partidos con casillas → barra apilada horizontal hasta mayoría (línea
discontinua en 176) + «Suma 178 · mayoría absoluta ✓» (icono + texto); combinaciones sugeridas
(mínimas ganadoras) como chips; bloques ideológicos como atajo.

Estados: vacío (sin elección: «Estas pestañas existen con una elección activa» — de hecho no se
pintan fuera del dominio [M]); cargando (hemiciclo skeleton en arco); error; sin cobertura
(«Esta elección no tiene resultados a nivel sección»).

### 6.8 Escenarios

Sección del sidebar. Arriba el **escenario activo** (nombre editable, versión, «Guardar v4»,
«Guardar como…», indicador «3 cambios sin guardar» con lista desplegable); debajo **Cambios**
(diff legible respecto a la versión guardada: chips por tipo — vista, grupos, consultas,
clasificaciones, simulaciones, reasignaciones); debajo **Árbol local de simulaciones** [M]; al
final **Guardados en BD** (lista con nombre, versiones, fecha, «Abrir», «Comparar con…»).

Abrir un escenario con cambios sin guardar pide confirmación (diálogo: «Guardar v4 y abrir» /
«Descartar y abrir» / «Cancelar»). Las **vistas** no la piden [M] (ofrecen Deshacer).

Estados: vacío («Aún no hay escenarios guardados · Guardar el análisis actual»); sin sesión
(guardar deshabilitado con motivo «Guardar requiere acceso» + enlace a `/acceso`); error de
guardado (toast de error persistente con Reintentar; el estado local no se pierde).

### 6.9 Explorador

Listado: cabecera (AppNav · «Explorador» · tipos como tabs-enlace [M]) · barra de filtros (q,
facetas como Chips filtro, orden) · resultados en **lista densa** (no tarjetas): nombre 13/600,
tipo + ruta 11, 2–3 cifras clave con su año y fuente, enlace «Abrir en el mapa». Paginación con
URL. Ficha: cabecera (nombre 18, tipo, URN copiable en Mono, «Abrir en el mapa») · resumen
(StatTiles con procedencia) · facetas en secciones con ancla (`#poblacion`) · relaciones (tabla
con tipo, destino, vigencia) · créditos al pie con todas las licencias. Indexable: SSR, JSON-LD
[M], `og.png` [M].

Estados: vacío de búsqueda («Sin resultados para "x" · quitar filtro "tipo"»); cargando
(skeleton de 10 filas); error 404 de URN («No existe · ¿quisiste decir…?»); faceta sin licencia
(sección presente, cifra sustituida por motivo).

### 6.10 Ingesta

```
┌ Histopos▾  Ingesta   Procesos · Fuentes · Revisión · Datos · Modelo   [Lanzar job] ┐
├──────────────────────────────────────────────┬──────────────────────────────────────┤
│ Cola (tabla densa)                           │ Job #4812 · ine-padron-2025          │
│ ● en curso  ine-padron-2025   02:13  [Cancelar]│ Estado ● en curso · 63 % · paso 3/5│
│ ◷ en cola   fmi-weo-2026-10            [×]   │ ▕████████████░░░░░░▏                 │
│ ✓ ok        eurostat-nama     1 204 obs      │ Log en vivo (Mono 12, autoscroll    │
│ ✕ error     wdi-2025  «HTTP 429» [Reintentar]│  con «Pausar desplazamiento»)        │
│ Filtros: estado ▾ fuente ▾ fecha ▾          │ Resultado: +12 403 obs · 37 sin mapear│
│                                              │ [Ver en el mapa] [Revisar sin mapear]│
└──────────────────────────────────────────────┴──────────────────────────────────────┘
```

- **Fuentes** (`/ingesta/fuentes`, matriz [M] + ficha): estado (activa, retirada, en pausa) ·
  licencia (badge con nombre SPDX y «redistribuible: sí/no/sin confirmar») · evidencia (enlace,
  captura, fecha de verificación) · cobertura (mini-matriz nivel × años) · runs (TiraRuns [M]).
- **Revisión**: tabla de registros sin mapear con sugerencias (puntuación), acciones por lote
  (asignar, ignorar), filtro por objeto; teclado `J/K` para mover, `A` asignar, `I` ignorar.
- **Datos / Modelo** [M] con la misma cabecera.

Estados de job con icono + texto (nunca solo el punto de color): en cola `Clock`, en curso
`Loader` animado (estático con *reduced motion*), ok `CheckCircle2`, error `XOctagon`, cancelado
`Ban`. Cancelar pide confirmación si el job lleva > 30 s. Vacío: «No hay jobs · Lanzar job».

### 6.11 Admin — patrón CRUD [A] ✓

Una plantilla para Partidos, Bloques, Grupos, Indicadores, Ubicaciones:

```
┌ Histopos▾  Administración  Partidos · Bloques · Grupos · Indicadores · Ubicaciones · Territorios ┐
├───────────────────────────────────────┬──────────────────────────────────────────────┤
│ ⌕ buscar   [+ Nuevo]   N resultados   │ Editar «PSOE»                     [⋯]       │
│ Sigla  Nombre             Color  Uso  │ Sigla*   [PSOE      ]                       │
│ PSOE   Partido Socialista ■      412  │ Nombre*  [Partido Socialista Obrero Español]│
│ PP     Partido Popular    ■      410  │ Color    [■ #e30613] contraste ✓ 4,7:1      │
│ …                                     │ Espectro [centroizquierda ▾]                 │
│                                       │ Usado en: 412 resultados · 3 bloques         │
│                                       │ [Cancelar]                     [Guardar]    │
└───────────────────────────────────────┴──────────────────────────────────────────────┘
```

Lista + detalle en ruta (`/admin/partidos/[id]`); formulario con validación en línea al salir
del campo; «Guardar» deshabilitado con motivo («Faltan 2 campos obligatorios»); borrar con
diálogo de peligro que dice el **impacto** («Se usa en 412 resultados: no se puede borrar,
fusiónalo con otro»); éxito → toast con «Deshacer» (10 s) cuando la API lo permita.

Implementado en `components/admin/PlantillaCrud.tsx` para Partidos, Bloques, Grupos e
Indicadores, con búsqueda (`?q=`) y orden (`?orden=`) en la URL. Diferencias: «+ Nuevo» abre el
alta en `?nuevo=1` y no en una ruta (`nuevo` es un id válido de bloque o indicador); el impacto
se cuenta con lo que la API ya da (siglas que lo tienen por canónico, familias, series,
territorios), y el «Se usa en 412 resultados» de un partido necesita un recuento que la API no
tiene; «Deshacer» de 10 s solo en ediciones (no hay restauración de altas ni de borrados); el
contraste del color se mide contra `surface-1` de los dos temas (≥ 3:1) y no impide guardar.
**Pendiente:** Ubicaciones y el aviso de cambios sin guardar al salir de un detalle.

### 6.12 Acceso

Una columna centrada de 360: marca, «Acceso de administración», campo de clave (con «mostrar»),
«Entrar», error en línea («Clave incorrecta»; tras 5 intentos, «Espera 60 s» con cuenta atrás
anunciada). Tras entrar, vuelve a `destino` [M].

### 6.13 Portada [N] ✓

`/inicio`, ver [portada.md](portada.md). Página de scroll normal (`min-h-dvh`, no el `h-dvh` del
Explorador), contenedor de 1152 con 16 px de margen en móvil. De arriba abajo: salto al contenido ·
`CabeceraApp` con «Inicio» (párrafo, no h1) y el enlace al código · **hero** a dos columnas desde
`md` (h1 con el claim «Cualquier dato, en cualquier lugar, en cualquier año», subtítulo, CTA
primario «Abrir el mapa» → `/` sin precarga y secundario «Explorar las fichas» → `/explorador`;
la ilustración SVG a la derecha) · **cifras** (nueve, en retícula 2/3 columnas, con `data-dato`)
· **cómo funciona** (la fórmula en mono, cuatro ejes con icono, «Código abierto») · **fuentes y
licencias** (tarjetas con `Badge` de licencia) · **pie** (Explorador, Workbench, GitHub, idioma con
`<a>` duros, licencia MIT). Decisiones: estática y sin BD, cifras constantes, ilustración propia
en vez de mapa real o capturas.

---

## 7. Flujos críticos

### (a) De cero a «PIB PPA per cápita por CCAA en 2022»

| # | Acción | Respuesta del sistema | URL |
|---|---|---|---|
| 1 | Abre `/` por primera vez | Mundo por países, lente política; onboarding paso 1 (hoy arranca cerrado: §6.3) | `?n=pais&l=politico` |
| 2 | Ficha **Dato** → escribe «pib» → elige *PIB* | Coropleta del PIB (expresión automática: total, US$ corrientes), leyenda, Inspector vacío | `+d=pib` |
| 3 | En el mismo popover, atajo **PIB PPA per cápita** | El rótulo pasa a «PIB · per cápita · PPA · int$»; un `status` anuncia el cambio | `+dm=…` |
| 4 | Ficha **Ámbito** → España → «Ver por: Comunidad autónoma» | Zoom a España; 17 CCAA + Ceuta y Melilla. Si FMI no publica CCAA, el Gestor sustituye: leyenda «Eurostat (en lugar de FMI: no publica a nivel CCAA)» | `n=ccaa&a=pais:ESP` |
| 5 | Cinta del tiempo: ← hasta 2022 (o ficha **Tiempo** → 2022) | Repinta con transición 180 ms; aviso «2022 · Eurostat · 19 de 19 con dato» | `t=2022` |
| 6 | Clic en una CCAA | Inspector: cifra, Δ vs 2021, rango, procedencia | `sel=ccaa:07` |
| 7 | (opc.) Pestaña Tabla → CSV | CSV con columnas `valor, unidad, periodo, fuente, licencia` | `panel=tabla` |

Errores previstos: PPA no publicado a ese nivel → la opción sale deshabilitada con motivo y
«Ver por país»; 2022 sin dato → la cinta salta al año con dato más cercano y lo dice.

### (b) Comparar dos elecciones y guardar el escenario

| # | Acción | Respuesta | URL / estado |
|---|---|---|---|
| 1 | Ficha **Dato** → Elección → Generales 2023 | Lente ganador, Reparto disponible | `el=…2023` |
| 2 | Ficha **Comparar** → «Otra elección» → 2019 | El lienzo se parte: A (2023) · espejo B (2019), cámara sincronizada, escala común; BarraComparacion con Δ del agregado | `cmp=t:…2019` |
| 3 | Codificación → métrica `delta_pct_votos` de PSOE | Rampa **divergente** (0 = sin cambio) en el principal | `d=delta_pct_votos:PSOE` |
| 4 | Hover/foco en una provincia | Tooltip A / B / Δ con procedencia de las dos | — |
| 5 | Chip «sin escenario» → Escenarios › «Guardar como…» → nombre | Requiere sesión (si no, motivo + enlace); crea v1; chip de cabecera «⎇ Generales 23 vs 19 v1» | `e=<uuid>&v=1` |
| 6 | Cambia algo → «Guardar v2» | Toast «Guardado como v2 · Deshacer» | `v=2` |

### (c) Crear un grupo de municipios y ver su ficha agregada

| # | Acción | Respuesta |
|---|---|---|
| 1 | Ámbito → Provincia de Soria → Ver por municipio | 183 municipios |
| 2 | Sidebar **Grupos** → «+ Nuevo grupo» → nombre «Tierras altas» | Grupo vacío activo (chip con color `cat-1`) |
| 3 | `Ctrl` + clic derecho sobre municipios (o en la Tabla: selección múltiple → «Añadir al grupo») | Cada miembro aparece en la lista del grupo con su valor; el mapa los rodea con el color del grupo; `status`: «Añadido Ágreda · 5 miembros» |
| 4 | Clic en el chip del grupo | Inspector fijado en el grupo: «≈ 5 municipios», agregado reconstruido, procedencia mixta si aplica, miembros con sus valores |
| 5 | (opc.) «Aislar en mapa», «→ Fila en la Tabla», «Guardar» con el escenario | El grupo aparece como fila fijada en la Tabla y como sujeto en Series |

Alternativa por teclado: en la Tabla, `Espacio` marca filas, `G` «Añadir al grupo activo».

### (d) Dar de alta una fuente y seguir su job

| # | Acción | Respuesta |
|---|---|---|
| 1 | AppNav → Ingesta (sin sesión → `/acceso?destino=/ingesta/procesos`) | Tras la clave, vuelve a Procesos |
| 2 | Fuentes → «+ Nueva fuente» | Formulario: id, proveedor, URL, **licencia** (SPDX + «redistribuible»), evidencia (URL + fecha), indicadores que aporta |
| 3 | Guardar | Ficha de la fuente en estado «sin ejecutar»; badge de licencia «sin confirmar» si no hay evidencia |
| 4 | «Lanzar job» en la ficha | Aparece en la cola «en cola» → «en curso»; el panel de detalle se abre con el log en vivo |
| 5 | Seguir el job | Progreso por pasos; los avisos (filas sin mapear) se cuentan en vivo; se puede salir y volver (`?job=4812`) |
| 6 | Terminado | Toast persistente «ine-padron-2025 terminado · +12 403 obs · 37 sin mapear» con «Ver en el mapa» y «Revisar» |
| 7 | Revisión → resolver los 37 | Al asignarlos, «Reprocesar» (job incremental) |

Cancelación: «Cancelar» en la fila o el detalle → confirmación → estado «cancelando…» → «cancelado»
con lo procesado hasta entonces descrito.

---

## 8. Responsive

Puntos de corte de Tailwind v4 [M], con el reparto decidido por **anchos mínimos de las zonas**,
no por dispositivo: rail 44 · sección 340 · mapa ≥ 240 · panel ≥ 320.

| Rango | Nombre | Cabecera | Sidebar | Lienzo + panel | Cinta | Cambia respecto a hoy |
|---|---|---|---|---|---|---|
| < 640 | **móvil** (consulta) | 2 filas de 40: marca · vista activa · ⌕ ⋯ / fichas en carrusel horizontal con scroll-snap | no se monta [M]; las fichas y ⌕ cubren la pregunta | apilado: mapa ≈ 55 % del lienzo, panel debajo a ancho completo como **hoja** con asas ⌃ ⌄ (dividida → datos → mapa); en «solo mapa» queda la tira de pestañas como asa; pestañas de 44 | 48 px, solo cursor + año + ◂ ▸ | [A] objetivos táctiles 44; la leyenda en la BottomBar plegable (hoja sobre el lienzo); los chips del mapa en el ⚙ «Opciones del mapa»; pulsación larga = menú de la ubicación; sin ficha de hover; sin rotar ni inclinar |
| 640–1023 | **tablet** | 2 filas | rail 44; abrir una sección **empuja** el lienzo (no flota) y pliega el panel | **apilado** (mapa arriba, panel abajo 45 %) | 56 | [A] hoy el lado a lado empieza en `md` (768): 768 − 44 − 340 − 320 < 240, no cabe |
| 1024–1279 | **escritorio** | 1 fila si caben las fichas (medido), si no 2 | rail + sección 340 | lado a lado; al abrir sección, panel al mínimo 320 si hace falta para dejar 240 de mapa | 56 | [A] `md:flex-row` → `lg:flex-row` |
| 1280–1599 | **escritorio amplio** | 1 fila | idem | panel 440 | 56 | [M] |
| ≥ 1600 | **estación** | 1 fila | sección puede quedar fija abierta | panel 480 por defecto; Tabla en densidad cómoda | 56 | [A] |

Reglas: (1) nunca scroll horizontal de página; (2) el mapa nunca baja de 240 × 200; (3) el
divisor del panel respeta esos mínimos al arrastrar [M]; (4) en móvil no hay edición
(Editar, Admin, Ingesta muestran «Disponible en pantallas de 1024 px o más» con enlace
copiable); (5) Explorador es *mobile-first*: columna única hasta 1024, luego índice lateral
de facetas.

Estado ✓. Hecho: apilado por debajo de `lg` (panel con el 45 % del
alto), abrir una sección por debajo de `lg` pliega el panel y cerrarla lo devuelve
(`seccionYPanel.ts`), el sidebar no se monta por debajo de `md`, la cabecera móvil en dos filas
(«marca · vista activa · ⌕ ⋯» y fichas en carrusel con *scroll-snap*), la disposición del lienzo,
Compartir, Exportar y «Guardar vN+1» dentro del ⋯ en móvil, la cinta compacta de 48 px y el
objetivo táctil de 44 con `::after` en IconButton y en las fichas. Y la **versión móvil**:
el lienzo a `dvh` con la zona segura (`viewportFit: cover`); la **leyenda** plegada en la
BottomBar («Leyenda · {dato} ▴», `leyendaMovilAbierta`) y desplegable como hoja sobre la parte
baja del lienzo (`MapLegend` = `ContenidoLeyenda` + dos envoltorios); los chips de escritorio
del mapa retirados bajo `sm` (`EN_MOVIL` en `anclajes.ts`) y reunidos en el ⚙ **«Opciones del
mapa»** (`OpcionesMapaMovil`: navegación por zoom, Áreas/Asentamientos, fronteras, grupos,
fusiones, mapa base, fuente de fronteras); el panel como **hoja** con asas ⌃ ⌄ y la tira de pestañas
(`PestanasPanel`, 44 px) como asa en «solo mapa» (`AsaPanel`); **táctil**: pulsación larga de
500 ms abre el menú de la ubicación (`lib/map/pulsacionLarga.ts`, con supresión del
`contextmenu` y el `click` sintéticos de Android), sin rotación ni inclinación con dos dedos, y
la ficha de hover solo donde hay hover (`useHoverDisponible`, `(hover: hover)`); el ⌘K oculto
bajo `sm`; la regla (4) con `SoloEscritorio` en Editar, `/admin` e `/ingesta`; y la regla (5):
filtros del Explorador plegados tras «Filtros (N)» bajo `sm` con campos a ancho completo, anclas
por faceta (`#poblacion`) e índice lateral fijo desde `lg`. El e2e afirma las reglas (1) y (2) a
390 × 844 y 900 × 1200 y, a 390, que la leyenda y «Navegación por zoom» no se pintan sobre el
mapa, que la leyenda móvil y el ⚙ están, que ningún chip se pisa con la cinta, la hoja de la
leyenda, el ⚙, las asas de la hoja y los filtros plegados del Explorador. **Desviación
aceptada:** el panel ocupa el 45 % del lienzo (el mapa conserva ≈ 55 % del lienzo, unos 400 px
a 390 × 844) en lugar de «mapa 55 vh»: con la cabecera y la BottomBar fuera, 55 vh dejaría al
panel menos de 270 px. **Pendiente:** en tablet (900) la leyenda de escritorio y la cinta siguen
solapándose ~28 px por abajo.

---

## 9. Accesibilidad (WCAG 2.2 AA)

### 9.1 Transversal

- **Contraste**: tokens de §4.1 (texto ≥ 4,5, controles y gráficos ≥ 3). Test automático [N]:
  `lib/__tests__/contraste.test.ts` lee `globals.css`, calcula los pares declarados y falla
  por debajo del mínimo.
- **No solo color**: estado = icono + texto; fuente = trama + nombre; series = leyenda +
  etiqueta directa; selección = contorno + `aria-selected`.
- **Foco**: visible en todo (`--focus`, 2 px, offset 2), nunca tapado por la cabecera fija
  (2.4.11: `scroll-margin-top: 56px` en los contenedores con scroll).
- **Orden y saltos**: «Saltar al mapa» [M] + «Saltar al panel de datos» + «Saltar a la línea
  temporal» [N]. `F6` recorre los *landmarks*: cabecera → rail → sección → mapa → cinta → panel
  → barra inferior [N].
- **Arrastre** (2.5.7): toda acción de arrastre tiene alternativa de un solo puntero/teclado
  (divisor ← →, cinta con flechas, reordenar fuentes con ↑ ↓ [M]).
- **Objetivos** (2.5.8): ≥ 24 × 24; los «×» de chips de 16 px amplían su área con `::after`.
- **Reflow** (1.4.10): a 320 px de ancho todo se lee en una columna (vista móvil).
- **Texto**: zoom al 200 % sin pérdida; nada por debajo de 11 px.
- **Idioma**: `<html lang>` del locale; nombres propios en otro idioma con `lang` en línea
  (Explorador).
- **Movimiento**: `prefers-reduced-motion` respetado en CSS, en MapLibre (`jumpTo`) y en
  «Reproducir» de la cinta (pasa a pasos de 1 s sin transición).

Estado: el test de contraste ✓; los tres saltos y `F6` (cabecera → rail → sección → mapa →
cinta → panel → barra inferior) ✓; los objetivos de 44 bajo `md` ✓ (en IconButton y
en las fichas: no hay un Chip genérico con su «×»).

### 9.2 Por componente

| Componente | Patrón ARIA | Teclado | Verificación |
|---|---|---|---|
| Button / IconButton | `button`; `aria-pressed` en toggles; `aria-disabled` + `aria-describedby` (motivo) | Enter/Espacio | El motivo se lee con lector y aparece al foco |
| Chip filtro / entidad | `button` + `aria-pressed`; «×» botón aparte con nombre | Tab entre chip y su «×» | |
| Fichas de cabecera | *menu button* → `dialog` no modal | Enter abre, Esc cierra y devuelve foco | El valor completo en `aria-label` aunque se trunque |
| Tabs | `tablist`/`tab`/`tabpanel` | ← → Home End; activación manual en PanelDatos (cada pestaña es cara) | |
| Select / combobox | nativo o `combobox` + `listbox` | ↑ ↓, escribir para filtrar | Opciones deshabilitadas con `aria-disabled` y motivo como descripción |
| SelectorExpresion | grupo con `aria-labelledby` por eje; región `status` para «También cambió…» | | |
| TablaDensa | `grid` con `aria-rowcount` (virtualizada), `aria-sort` | flechas por celda, Enter/F2 edita, Esc cancela, Espacio marca fila | Lector anuncia «fila 12 de 52» |
| Leyenda | `figure` + `figcaption`; lista de clases como `list` | — | Cada clase dice su rango en texto |
| Línea temporal | `slider` con `aria-valuetext` | ← → Mayús+← →, RePág/AvPág (elecciones), Inicio/Fin | |
| Tooltip del mapa | contenido duplicado en la región `status` del mapa al enfocar | Enter fija, Esc suelta | Nada exclusivo del hover |
| BadgeProcedencia | `button` → `dialog` no modal | Enter/Esc | |
| Diálogo | `dialog` + `aria-modal`, foco atrapado | Esc = cancelar | Foco inicial en la acción segura |
| Toast | una región `aria-live="polite"`; error = `role="alert"` solo si lo provocó el usuario | `F8` salta al último toast [N] | No caduca mientras tiene foco/hover |
| Gráficos | `figure` + `figcaption` con resumen generado + «Ver datos» (tabla) | puntos/barras enfocables con flechas cuando ≤ 200 marcas | |
| Hemiciclo | `img` con `aria-label` «350 escaños: PP 137, PSOE 121…» + tabla adyacente | — | |
| Divisor del panel | `separator` con `aria-valuenow` (ancho) | ← → 16 px, Enter restablece | |
| Log en vivo (Ingesta) | `log` (`aria-live="polite"`), con «Pausar desplazamiento» | — | Se anuncian solo cambios de estado, no cada línea |

Estado: Button / IconButton ✓; Línea temporal ✓; BadgeProcedencia ✓; Diálogo ◐
(falta devolver el foco al disparador); Toast ✓; Gráficos ◐ (`figure` con el
resumen en un `figcaption` `sr-only` y foco itinerante con ≤ 200 marcas; «Ver datos», pendiente);
Hemiciclo ✓ (`aria-label` con el desglose, `<title>` por sector y una tabla `sr-only`).
Divisor del panel: ya estaba. El resto, sin cambios.

**Decisión abierta · Re Pág / Av Pág en la cinta.** Se implementó lo que dice la tabla (Re Pág =
elección anterior, Av Pág = siguiente), pero el patrón *slider* de APG asocia Page Up a
«aumentar». Pasar a APG es intercambiar dos `case` de `destinoDeTecla` en `Timeline.tsx` y dos
`expect` de su test.

### 9.3 El mapa

Estado: (1) ✓, sin el rango («de 18 230 a 52 418 int$») ni el nombre del ámbito en el
resumen, que necesitan un formateador de valor con unidad y un nombre de ámbito por código; (2)
✓, con las diferencias anotadas abajo; (3) ✓, sin «proyección FMI» (ni el catálogo
ni la resolución marcan qué años son proyección); (4) y (6), sin cambios en esta
implementación; (5) ✓: frontera por contraste como red de seguridad y paleta política oscura propia (§4.2).

1. **Alternativa en tabla.** La pestaña Tabla es la alternativa equivalente (mismos sujetos,
   valores, procedencia y orden de la leyenda). El contenedor del mapa lleva
   `aria-describedby` → un resumen vivo: «Mapa de PIB per cápita PPA por comunidad autónoma,
   2022, Eurostat. 19 ubicaciones, de 18 230 a 52 418 int$. Ver como tabla». Enlace «Ver como
   tabla» como primer elemento del lienzo tras «Saltar al mapa».
2. **Teclado entre ubicaciones** [N]. Con el canvas enfocado, el mapa tiene dos modos:
   - *Desplazar* (defecto, MapLibre [M]): flechas desplazan, +/− acercan.
   - *Ubicaciones* (se entra con `Enter` o `U`; el cambio se anuncia): las flechas saltan a la
     **ubicación vecina más cercana en esa dirección** (centroides precalculados por
     `lib/map/vecindad.ts` [N] al cargar la geometría: cono de ±45° y menor distancia);
     `Tab` / `Mayús+Tab` recorren en el orden de la Tabla; `Enter` selecciona (Inspector);
     `Espacio` alterna en el grupo activo; `Menú` / `Mayús+F10` abre el menú contextual [M];
     `Esc` vuelve a *desplazar*. La enfocada se pinta con `--map-foco` (distinto de la
     seleccionada) y el mapa se desplaza para mantenerla visible.
   - Cada salto anuncia (región `status`, cortesía): «Soria, provincia. 9,8 %. INE 2024. 3 de
     52 en el orden actual».
   - Implementación: no hay `lib/map/vecindad.ts`; la vecindad sale de `adyacencia()`
     (`lib/core/coloreadoPolitico.ts`), se calcula a la primera flecha y la navegación vive en
     `lib/map/navegacionTeclado.ts` y `lib/map/modoUbicaciones.ts`. Las flechas prueban primero
     las adyacentes dentro del cono y, con el grafo degradado, los centroides. El orden de `Tab`
     es el de la Tabla también con su orden por columna. El anuncio sale de la región `status`
     del lienzo y el valor va **sin unidad** («9,8»), como en la Tabla y el tooltip,
     hasta que haya un formateador con unidad. No funciona con el mapa por asentamientos.
3. **Avisos al cambiar el periodo** [N]: región `status` del lienzo, con *debounce* de 600 ms
   mientras se arrastra o se reproduce: «2022 · Eurostat · 19 de 19 con dato» / «2023 · sin
   dato en Eurostat, se usa INE» / «2031 · proyección FMI». Lo mismo al cambiar de nivel, de
   dato y de lente («Ahora: Paro por provincia, 2024»).
4. **Leyenda legible por lector**: la rampa continua se describe en texto (mínimo, mediana,
   máximo, unidad); las clases, como lista.
5. **Colores del mapa** cumplen §4.2: bordes ≥ 3:1 contra los rellenos adyacentes mediante la
   opacidad de `--map-borde` y el halo de selección.
6. **Zoom de texto**: rótulos del mapa a 11 px mínimo, escalados con `text-size` × factor del
   zoom de la página.

---

## 10. Plan de implementación

Criterio: cambios pequeños, cada uno deja el Workbench funcionando y con los tests en verde;
primero lo que corrige AA y la legibilidad del mapa (alto impacto, bajo esfuerzo), después la
estructura. Esfuerzo: S ≤ 1 día · M 2–3 días · L ≤ 1 semana.

| # | Cambio | Qué cambia | Impacto | Esfuerzo | Riesgo / cómo no romper |
|---|---|---|---|---|---|
| 1 | `tokens: contraste AA y tokens nuevos` | `globals.css` §4.7: ajustes de claro, `--border-control`, `--surface-3`, `--focus`, `--cat-*` (con alias `--fuente-*`), `--seq-*`, `--div-*`, `--map-*`, escala de texto, radios, z, motion. Test `contraste.test.ts` | Alto (D3) | S | Solo valores y nombres nuevos; `--fuente-*` sigue existiendo. Revisar capturas e2e en claro |
| 2 | `ui: deshabilitado con motivo` | `Button`/`IconButton`: `motivoDeshabilitado`, `aria-disabled`, fuera `pointer-events-none`; adopción en SelectorExpresion y FuentesDato | Alto (D6) | S | Prop opcional; `disabled` sigue funcionando |
| 3 | `mapa: tokens de tema en MapLibre` | `lib/map/tokensMapa.ts` + observador de `.dark`; sustituye los hex de `ElectionMap.tsx` y `lib/colors.ts` (`NO_DATA`); «sin dato» hueco + discontinuo; grosores de §4.2.4 | Alto (D2) | M | Un test de `tokensMapa` con jsdom; e2e de mapa en los dos temas |
| 4 | `mapa: rampa secuencial perceptual` | `lib/map/rampas.ts` (interpolación OKLab, dominio p2–p98, clases); `computeGradientColors` delega en ella; leyenda con «◂ menor que / ▸ mayor que»; `rampaDesdeTono` para consultas | Alto (D1) | M | Misma firma de `computeGradientColors`; tests de `compare` y `core` actualizan colores esperados, no lógica |
| 5 | `mapa: rampa divergente para Δ` | Métricas delta y comparación usan `--div-*` con punto medio declarado | Medio | S | Solo métricas `delta_*` |
| 6 | `tipografía: escala cerrada y cifras tabulares` | `.num` en celdas, Inspector, leyendas, tooltips; codemod `text-[8–10px]` → `text-2xs`, `text-[11px]` → `text-2xs`; regla de lint que prohíbe `text-[Npx]` | Alto (D4) | M | Codemod mecánico por directorio, un PR por zona si el diff es grande |
| 7 | `procedencia: BadgeProcedencia` | Componente único (inline/fila/cabecera) sobre `LinajePopover`, `FichaFuente`, `TrazaFormula`; adopción en Inspector, Tabla, tooltip | Alto (D8) | M | Los componentes viejos quedan como implementación interna |
| 8 | `a11y: región de avisos del lienzo` | `status` del mapa: periodo, nivel, dato, lente; resumen `aria-describedby`; «Ver como tabla»; saltos y `F6` | Alto | S | Solo añade |
| 9 | `ui: Toast` | `components/ui/Toast.tsx` + provider; guardar versión, export, jobs, Deshacer de vistas | Medio | S | Solo añade |
| 10 | `shell: AppNav` | Menú de marca en Workbench, Explorador, Ingesta, Admin; se quitan «← Mapa»/«Administración →» | Medio (D7) | S | — |
| 11 | `admin: rutas reales` | `/admin/[entidad]/[id]` con el patrón CRUD §6.11; `/admin` redirige | Medio | M | Los componentes `*Admin.tsx` se reutilizan dentro de la plantilla |
| 12 | `workbench: cinco secciones` | `funcionalidades` → bloque dentro de Grupos; `clasificador` rotulado Bloques/Clases; migración del valor persistido | Medio | S | Sin cambio de schema del workspace |
| 13 | `workbench: cabecera adaptable y menú ⋯` | Cabecera a dos filas por medida; ayuda/reset/tema/GitHub a ⋯ | Medio | S | — |
| 14 | `responsive: apilar por debajo de lg` | `md:flex-row` → `lg:flex-row`; tablet apilada; sección que empuja | Medio | S | Revisar `anclajes.ts` de overlays |
| 15 | `a11y: modo Ubicaciones del mapa` | `lib/map/vecindad.ts`, foco de ubicación, anuncios, contorno `--map-foco` | Alto (para quien lo necesita) | L | Detrás del modo explícito (`Enter`/`U`): el modo desplazar no cambia |
| 16 | `lente Gobierno: heredado sin puntos` | Heredado = tinte + contorno discontinuo; libera «puntos» para la 2.ª fuente | Bajo | S | Actualizar `LeyendaGobierno` |
| 17 | `tokens: migrar paleta cruda` | 636 utilidades `slate/gray/blue…` y 82 hex → tokens, por directorio; lint que prohíbe paleta cruda en `components/` y `app/` (lista de permitidos para el color de partido) | Medio (D5) | L (troceado) | Un PR por carpeta: `ui`, `workbench`, `panels`, `map`, `ingesta`, `admin`, `explorador` |
| 18 | `onboarding en tres pasos` | §6.3 | Bajo | S | — |
| 19 | `i18n: cadenas del shell nuevo` | Todo lo nuevo nace con `t()`; los ficheros tocados en 1–18 entran en la lista del lint de JSX [M] | — | continuo | Regla de PR de `i18n.md` |

**Orden sugerido**: 1 → 2 → 3 → 4 → 6 → 8 → 7 → 9 → 5 → 10 → 12 → 13 → 14 → 11 → 16 → 18 →
15 → 17 (en paralelo desde 6). Los cambios 1–4 y 6 resuelven D1–D4 y D6 en unas dos semanas;
10–14 la estructura (D7); 7 y 15 completan procedencia y accesibilidad del mapa.

**Definición de hecho de cada cambio**: `pnpm lint`, `pnpm test` y la e2e del Workbench en verde;
capturas en claro y oscuro adjuntas; contraste y rampas validados por test; ninguna cadena
nueva cableada; `ux-workbench.md` actualizado si cambia comportamiento.

---

## 11. Estado de la implementación

Resumen por sección.

| Sección | Estado |
|---|---|
| D1 · rampa secuencial perceptual | ✓ |
| D2 · el mapa con tema (tokens en MapLibre, «sin dato» hueco, mapa base oscuro) | ✓ (frontera por contraste confirmada como red de seguridad) |
| D3 · tema claro AA y tokens nuevos | ✓ |
| D4 · escala tipográfica y cifras tabulares | ✓ (radios por rol y U+202F, pendientes) |
| D5 · tokens en vez de paleta cruda | ✓ (lint en error en `components/`, `app/` y `lib/`) |
| D6 · deshabilitado con motivo | ◐ (falta adoptarlo en SelectorExpresion, FuentesDato y el menú contextual) |
| D7 · navegación común y estructura | ✓ AppNav, Admin con rutas, cinco secciones, cabecera ⋯; ✓ responsive y versión móvil (§8) |
| D8 · procedencia con forma | ✓ BadgeProcedencia y franja del Inspector |
| §4.2 rampa divergente | ✓ (solo con escala divergente) |
| §4.2.4 tramas y marcas | ✓ sin dato, selección, hover, foco, heredado |
| §4.2 mapa político: colores de atlas por país, paleta oscura propia, dependencias de la familia de su metrópoli | ✓ |
| §5.1 Toast | ✓ |
| §5.2 Línea temporal como `slider` | ✓ (asa de 16 px sin pintar) |
| §5.2 Gráficos y hemiciclo | ◐ |
| §6.3 Onboarding | ✓ (arranca cerrado) |
| §6.11 Admin CRUD | ✓ (sin Ubicaciones) |
| §9.1 saltos, `F6`, región de avisos | ✓ |
| §9.3 modo Ubicaciones | ✓ |
| `ConfirmDialog`: Enter en «Cancelar» confirmaba | ✓ |
| Línea base de verificación (`scripts/diseno/verificar.sh`, e2e en los dos temas) | ✓ |

**Decisiones abiertas** (cada una, en su sección): la escala de z-index (§4.5); foco = acento en claro (§4.1); abrir el onboarding en el
primer arranque y la vista «Elecciones 2023» (§6.3); el discontinuo de lo heredado en las lindes
compartidas, que casi parece continuo porque dos contornos desfasados se solapan (§4.2.4); y
Re Pág / Av Pág según este documento frente a APG (§9.2).

**Descartado o sustituido**, con motivo:

- La diagonal 45° de reconstruido, su conmutador «Marca: Normal / Suave» y la línea «Rayado = …»
  de la leyenda (§4.2.4): retirados. Lo reconstruido,
  repartido o aproximado se sigue marcando con «≈» en la ficha, el Inspector, la Tabla y la lista.
- Los grosores de frontera propuestos en §4.2.4: se conservan los de `ANCHO_BORDE`, que ya tenían
  test.
- `background → --map-fondo` y el agua «al fondo oscurecido» del plan: en Positron el
  `background` es la tierra (§4.2, «Mapa base»).
- `--map-sin-dato` como variable: es una regla de pintado; y `--dur-1/2/3`: Tailwind no tiene
  espacio de nombres de duración.
- `lib/map/vecindad.ts`: la vecindad ya la daba `adyacencia()` (§9.3).
- El popover en cada celda de la Tabla: `ux-workbench.md`, que manda, pone el ⓘ por columna;
  un botón por celda serían cientos de paradas de tabulador.
- El signo menos tipográfico (U+2212) solo en los Δ (§4.3).
- El estado vacío del Workbench como paso 1 en grande: ese estado no existe (§6.3).

**Pendiente** (lo más visible): el «•» de
cambios sin guardar en la cabecera y «N cambios sin guardar» en Escenarios (§5.3, §6.8); el
solape leyenda/cinta en tablet (§8); `surface-3` y `shadow-3` en Toast y
Popover, y la migración de los `z-[N]` (§4.5); el primitivo Select al borde de control (§4.1);
los radios por rol (§4.5); la Δ del Inspector sin comparación y sus estados restantes (§6.4);
el tooltip del mapa con BadgeProcedencia y el Δ en puntos (§5.2); el anuncio «También cambió…»
del SelectorExpresion (§5.2); y el «Ver datos» de los gráficos (§9.2).
