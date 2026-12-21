# UX — el Workbench

Una sola pantalla, sin rutas ni recargas, con el mapa siempre montado. La disposición es
**fija** (no hay drag-and-drop ni ventanas flotantes) y sigue el flujo de trabajo de un
analista: **elegir el dato → codificarlo → explorarlo → guardarlo**.

## Layout

```
┌───────────────────────────────────────────────────────────────┐
│ WorkbenchHeader  Histopos▾ · vistas · escenario · fichas ·      │
│                  [Mapa|Mapa+Datos|Datos] · ⌕ · ⇪ · ⤓ · ⋯       │
├──────┬───────────────────────────────╥────────────────────────┤
│ Side │                               ║ PanelDatos             │
│ bar  │      MapCanvas (lienzo)       ║ Inspector · Reparto ·  │
│      │      + Timeline, leyenda…     ║ Pactos · Editar        │
│Datos │                               ║ Tabla · Series ·       │
│Consul│                               ║ Dispersión             │
│Grupos│                               ║                        │
│Bloq./│                               ║  (una pestaña activa)  │
│Clases│                               ║                        │
│Escena│                               ║                        │
├──────┴───────────────────────────────╨────────────────────────┤
│ BottomBar        leyenda · atribuciones                        │
└───────────────────────────────────────────────────────────────┘
                                        ↑ divisor arrastrable (ancho)
```

- **Sidebar** (rail de iconos + sección abierta): cinco secciones, `Datos` → `Consultas` →
  `Grupos` → `Bloques` / `Clases` → `Escenarios` (diseño §3.4). Arranca plegado; la sección
  **Datos** contiene, en orden, el selector de **fuente de datos activa** (con sub-selector de
  proveedor cuando un mismo indicador lo publica más de una fuente), las **métricas**
  derivadas, las **lentes** del mapa y los **bloques** de partidos como transformación global.
  El clasificador ocupa un solo hueco y se rotula según el dominio: **Bloques** con una
  elección (partidos → bloques) y **Clases** con un indicador (clases de valor). Lo que era la
  sección «Funcionalidades» (fusiones, reasignaciones y unidades virtuales) es ahora el bloque
  **Unidades del escenario**, al final de **Grupos**: son operaciones sobre ubicaciones, como
  los grupos. Un `wbSeccion: "funcionalidades"` guardado se migra a `comparacion` (el id de
  Grupos) al rehidratar el layout (versión 8). Los atajos del mapa que llevaban allí (fusionar
  el grupo activo, los chips de fusiones y de reasignaciones) abren Grupos y bajan al bloque
  con un ancla que no se persiste (`wbAncla`, `setWbSeccion(s, ancla)`).
- **Cabecera** (`WorkbenchHeader`): `AppNav` (la marca «Histopos» es un menú con las cuatro
  apps, el tema y los atajos `g w/e/i/a`), las vistas, el chip del escenario, las fichas de la
  pregunta, la vista del lienzo, Buscar (⌘K), Compartir, Exportar y **⋯**, que reúne Ayuda,
  Resetear (con confirmación), Tema y GitHub. Si las fichas no caben en una fila (se mide su
  ancho natural, no un punto de corte), bajan a una segunda fila de 40 px.
- **Vista del lienzo** (`wbVista`, selector en la cabecera): `mapa` (solo el mapa),
  `dividida` (mapa + panel, arranque por defecto) o `datos` (solo el panel; el mapa se
  oculta sin desmontarse). Se recuerda en el navegador. Por debajo de 1024 px se apila: ver
  «Pantallas estrechas».
- **PanelDatos** es una columna real, no un overlay: reúne lo que eran la tarjeta del
  inspector y el cajón inferior de análisis, con una sola pestaña activa (`wbPanelTab`)
  y ancho arrastrable (`wbPanelAncho`). Pedir una pestaña explícitamente («ver ficha»,
  `?panel=`) saca de la vista «solo mapa»; seleccionar una ubicación no cambia la vista
  ni saca de una pestaña de análisis.

### Pantallas estrechas (diseño §8)

- **Por debajo de 1024 px** (móvil y tablet) la vista dividida apila el panel debajo del mapa,
  con el 45 % del alto, y la comparación partida también se apila. Abrir una sección del rail
  pliega el panel (pasa a «solo mapa» y recuerda la vista anterior) y cerrarla lo devuelve si
  sigue en «solo mapa» (`components/workbench/seccionYPanel.ts`). Es una consecuencia del
  gesto, no del ancho: una sección abierta en escritorio no pliega nada al estrechar la
  ventana.
- **Por debajo de 768 px** el sidebar no se monta (`useDesde('md')`).
- **Por debajo de 640 px** (móvil) la cabecera son dos filas: «marca · vista activa · ⌕ ⋯» y
  debajo las fichas en un carrusel horizontal con *scroll-snap*. El selector de vista,
  Compartir, Exportar y el chip del escenario se ocultan y sus funciones pasan al **⋯**, que en
  móvil gana arriba «Vista del lienzo» (tres opciones de radio), «Compartir esta vista»,
  «Exportar esta vista» y, con un escenario activo, «Guardar «X» como vN+1». La cinta es
  compacta (48 px): eje con el asa, ‹ › y el año, sin ⏮ ⏭ ni franjas de fuente.
- **Objetivo táctil**: por debajo de 768 px, IconButton y las fichas amplían su área a 44 × 44
  con un `::after` (`components/ui/objetivoTactil.ts`); las pestañas del panel miden 44 de alto.
- **La hoja de datos** (por debajo de 1024 px): la cabecera del panel lleva asas ⌃ ⌄ que lo
  amplían a «solo datos» o lo reducen y pliegan a «solo mapa»; en «solo mapa» queda bajo el mapa
  la tira de pestañas (`components/workbench/AsaPanel.tsx`) y tocar una devuelve el panel. Es
  `wbVista` quien manda: no hay un estado nuevo. El panel ocupa el 45 % del lienzo (desviación
  aceptada del «mapa 55 vh» de §8).
- **La leyenda en móvil** no flota sobre el mapa (tapaba medio lienzo a 390 px): la BottomBar
  lleva «Leyenda · {dato} ▴» y al tocarlo la leyenda se despliega como hoja sobre la parte baja
  del lienzo (`leyendaMovilAbierta` en `uiSlice`, efímero; `MapLegend` = `ContenidoLeyenda` +
  el overlay de escritorio + la hoja). Se cierra con Esc, tocando fuera o al crecer la ventana.
  Los créditos siguen en la fila.
- **Los chips del mapa en móvil**: «Navegación por zoom», «Ficha», Áreas/Asentamientos, Grupos,
  fusiones, la fuente de fronteras, «Mapa base» y las pistas de Alt/Ctrl se retiran bajo 640 px
  (`EN_MOVIL` en `components/map/anclajes.ts`) y los reúne el ⚙ **«Opciones del mapa»**
  (`components/map/OpcionesMapaMovil.tsx`), un menú que escribe en el mismo estado.
- **Táctil**: tocar selecciona; mantener el dedo 500 ms sobre una ubicación abre su menú de
  acciones, el del clic derecho (`lib/map/pulsacionLarga.ts`; en Android se ignoran el
  `contextmenu` nativo y el `click` que siguen); el mapa no se gira ni se inclina con dos dedos;
  la ficha al pasar el cursor solo existe donde hay hover (`useHoverDisponible`). El ⌘K del
  buscador no se pinta bajo 640 px.
- **Sin edición por debajo de 1024 px** (regla 4 de §8): la pestaña Editar, `/admin` e
  `/ingesta` enseñan «Disponible en pantallas de 1024 px o más» con el enlace copiable
  (`components/ui/SoloEscritorio.tsx`); la cabecera común sigue para navegar.
- Lo que se ve al cargar lo decide el CSS; el JS (`lib/hooks/usePuntoCorte.ts`) solo decide lo
  que no se pinta en el servidor (desmontar el sidebar, el contenido del ⋯, el editor bajo
  `lg`) o responde a un gesto.

### Grupos de ubicaciones

Un **grupo es una selección de ubicaciones** y se inspecciona como una ubicación más:
su ficha agregada la pinta el **Inspector**, con los mismos campos y relaciones que
cualquier otra (la selección del propio Inspector manda; cambiarla cambia también lo
que se ve del grupo).

- Se **fija** clicando su chip en la sección Grupos — o «ver ficha» en la píldora del
  grupo activo del mapa. Mientras está fijado, ni el hover ni la selección del mapa lo
  pisan; se suelta con el chip «Fijado · × soltar» del Inspector, volviendo a clicar el chip o
  borrando el grupo.
- Añadir ubicaciones con `Ctrl + clic derecho` **no** roba el foco del Inspector.
- La sección **Grupos** se queda con lo suyo: qué grupos hay (crear, renombrar con doble
  clic, borrar, cargar una CCAA o un ámbito de BD), **las ubicaciones de cada grupo**
  (con su valor del dato activo, «×» para sacarlas y clic para enfocarlas) y los
  controles: *aislar en mapa* (modo libre) y el reparto de escaños.
- **Reparto**: `Suma` conserva los escaños ya repartidos por circunscripción (preserva
  la Σ); `Distrito único` re-reparte el voto combinado como una sola circunscripción.
  El conmutador vive en Grupos y la ficha que lo obedece, en el Inspector.
- El agregado de un grupo es un valor **reconstruido** (sale de sus miembros, no de una
  observación propia): lleva el badge «≈» y la ficha de linaje dice de cuántas
  ubicaciones y de qué nivel se compuso. No es editable ni drilleable — no es una unidad
  de la jerarquía oficial.

## Los dos ejes ortogonales del mapa

| Eje | Qué decide | Tipo |
|---|---|---|
| **Fuente activa** | *Qué* se representa por ubicación y periodo | `{tipo:"escenario"}` o `{tipo:"metrica", metrica}` |
| **Lens** | *Cómo* se pinta | `ganador`, `ganador-gradual`, `participacion`, `podio N`, `politico`, `gobierno`, `query` |

Una **métrica** puede ser electoral (`pct_votos`, `escanos`, `participacion`, `censo`,
`grupo_*`, `ganador_bloque`, y las cross-elección `ganador_en` / `delta_pct_votos` /
`delta_participacion` / `flip_vs`) o **cualquier indicador** del almacén
(`{kind:"indicador", codigo, variante?, periodo?, fuente?}`), que el mapa pinta como
coropleta. Ese es el punto donde el modelo genérico dato × ubicación × tiempo llega a la
pantalla.

### La expresión de un indicador: atajos y un desplegable por eje

Un indicador es un código más sus dimensiones (`pib` total o per cápita, a mercado o
PPA, a precios corrientes o constantes…). La sección «Recorte» del Gestor lo elige así:

- **Atajos** arriba («Automática», «PIB», «PIB PPA», «PIB per cápita», «PIB PPA per
  cápita»; las formas de la población), como botones. «Automática» quita la expresión y
  el servidor sirve la que declara el indicador.
- **Un desplegable por eje** debajo (`components/panels/SelectorExpresion.tsx`, reglas en
  `lib/core/facetasExpresion.ts`). Solo salen los ejes con algo que elegir; la ausencia
  de la clave es una opción más («ambos sexos», «sin año base», «fronteras actuales»).
- Elegir un valor **salta a la expresión existente más cercana**: nunca compone una
  combinación que no existe, así que un clic puede mover otros ejes (no hay base 2021 a
  tipo de cambio de mercado: elegirla pasa a PPA). Por eso debajo se lee siempre el
  rótulo resultante y su unidad. Si varias empatan, gana la que se publica en el nivel
  activo y luego la más canónica.
- Las opciones que no se publican en el nivel activo salen deshabilitadas con su motivo
  («no se publica a nivel «ccaa»»), en el mismo registro que las fuentes.
- Con una **fuente preferida** elegida, las opciones que esa fuente no publica llevan una
  nota («— no la publica «Maddison Project Database»») pero **siguen habilitadas**: la
  fuente es una preferencia, no un filtro. Elegir un valor salta, si puede, a una
  expresión que esa fuente sí publica.
- Unas dimensiones que el catálogo ya no tiene (un escenario viejo) se enseñan tal cual,
  con aviso y «Volver a automática»; no se reescribe nada.

El `MetricPicker` (Tabla, Consultas, Dispersión) usa el mismo selector en línea, sin
nivel (no deshabilita nada) y con «×» para volver a la de defecto. Lo que se emite son
siempre las dimensiones exactas de una expresión del catálogo: la clave efectiva, la URL
(`dm=`) y los escenarios no cambian.

Los textos (nombre del eje, de cada opción y los fragmentos del rótulo «Per cápita · PPA ·
precios corrientes · int$») salen del vocabulario de la BD (`indicadores.dimension` y
`dimension_valor`, migración 145 de `histopos-ingest`), que viaja con el catálogo en
`/api/indicadores`. Un eje nuevo sale rotulado sin tocar la app.

### Varias fuentes para el mismo dato

Cuando un indicador lo publican varios proveedores, la sección «Fuente preferida» del
Gestor (`components/panels/FuentesDato.tsx`) deja combinarlos. Con una sola fuente se ve
como siempre (fuente preferida y edición; «Fuente automática (según el año)»); «+ Añadir
fuente» abre la lista de candidatas, y las que no publican la expresión activa al nivel
activo, no tienen dato en el año que se mira o miden en otra unidad salen deshabilitadas
con su motivo (lo decide la cobertura del catálogo). Con dos o más, cada fuente es una
fila: prioridad, trama, nombre, niveles, unidad, edición, marcas de licencia, ↑/↓, quitar
y estado («bloqueada por licencia», «no publica este recorte», «no cubre 2023», «esperando
el periodo de la fuente principal»…). Máximo 4.

**Qué publica cada fuente** (`lib/core/expresionesFuente.ts`). Un mismo indicador
no se publica igual en todas las fuentes: Maddison da la población solo como «estimación
histórica» (`metodo=estimacion_historica`, con fronteras actuales y con las de la época).
Con una sola fuente elegida, el Gestor lo dice así:

- Debajo del selector, una fila **«Publica»** con un chip por expresión que publica esa
  fuente y sus años («Total · estimación histórica · 1–2022»). La activa va pulsada; un
  clic pasa a otra; las que no publica en el nivel activo salen deshabilitadas con su
  motivo. Si no publica la activa, un aviso lo dice encima.
- En el desplegable de fuentes, las que no publican la expresión activa en el nivel activo
  llevan «· no publica esta expresión», pero se pueden elegir (es como se ve qué publican).
- **Salto al elegir.** Si la fuente elegida no publica la expresión activa, el Recorte pasa
  a la expresión suya MÁS PARECIDA a la activa (más ejes iguales, contando la ausencia
  compartida), solo si es una: Población a secas + Maddison → «Total · estimación
  histórica» (fronteras actuales, la que solo cambia el método). Con un empate no se toca
  nada y el aviso deja elegir con un clic. Es un solo cambio de `dato` (`dataset` y
  `dimensiones` juntos).
- Sale todo del catálogo de `/api/indicadores` (la cobertura de la 106 y, sin ella,
  `IndicadorFuente.expresiones`): ni BD ni API nuevas. Con varias fuentes en la lista no se
  enseña la fila «Publica»: cada fila ya dice «no publica este recorte».

- Cada territorio toma la primera fuente que lo cubre (observado antes que reconstruido).
  Las extras se piden con el MISMO periodo que el dato activo (el año de la línea
  temporal); en «automático», con el que le sirvieron a la primaria.
- **Preferencia y sustitución.** La primaria es una preferencia, como con una sola
  fuente: si no llega al año, el servidor sirve otra y la leyenda y el Gestor lo dicen
  («Sustituye a Eurostat: no cubre 2023»); sus territorios se atribuyen a la que de
  verdad sirve (si es también una extra, con su trama; si no, «INE (en lugar de
  Eurostat)»). Una **extra nunca se sustituye**: si su fuente no llega a ese año, no
  aporta y su fila dice «no cubre 2023».
- **El color sigue siendo la magnitud** (una sola rampa). La fuente se codifica con
  **trama + texto**, nunca solo con color: la primaria va lisa; la 2.ª con puntos, la 3.ª
  con rayas horizontales y la 4.ª con cuadrícula. Lo reconstruido no lleva trama en el mapa
  (sin trama diagonal): lo marca el «≈».
  `components/ui/MarcaFuente.tsx` es la muestra que comparten el Gestor, la leyenda y la Tabla.
- **Presentación del mapa.** El grosor de la frontera depende del nivel de cada
  unidad (`rango_borde`, tabla en `lib/core/estiloFrontera.ts`: país > región o CCAA >
  provincia o departamento > municipio > sección), para que con niveles mixtos se vean todos a la
  vez. El rango es la profundidad declarada del nivel, `clamp(profundidad, 0, 4)`
  (`rangoFrontera`, `lib/core/resolucion.ts`; fase 3, C2b), sin mirar su nombre. En el mapa
  político histórico las **dependencias** (colonias, protectorados…) se pintan con un tinte
  claro del color de su soberano y un borde fino discontinuo de ese color oscurecido, sin
  rayado; la ficha dice «Dependencia de X» y la leyenda lo explica. La trama de
  reconstruido/repartido **no se dibuja** en el mapa, y no hay
  conmutador «Marca: Normal / Suave» ni línea «Rayado = …» en la leyenda: lo derivado lo
  marcan el «≈» y el `BadgeProcedencia` de la ficha, el Inspector, la Tabla y la lista de
  ubicaciones.
- La **leyenda** sigue diciendo de dónde sale el dato con `LeyendaFuente` (a cuál sustituye
  la principal y qué otras fuentes tienen ese año, como botones que la hacen preferida).
  Con ≥ 2 fuentes, su cabecera es una línea por fuente con su muestra, los territorios que
  aporta en pantalla y su ⓘ, y «sin dato» con los que quedan vacíos; `LeyendaFuente` deja
  entonces de repetir la fuente en uso y no ofrece como alternativa las que ya están en la
  lista.
- La **ficha de hover** dice la fuente en la nota de la fila del dato y añade una fila por
  cada otra fuente que publica ese territorio, con su Δ relativa («INE 101.100 (+1,1 %)»).
  El Inspector repite lo mismo bajo su franja.
- La **cabecera** dice «Población · Eurostat + INE»; la **Tabla** lleva un ⓘ por fuente en
  la columna del dato y una muestra en las celdas que no vienen de la primaria; el CSV y
  el GeoJSON añaden la columna `fuente`; los créditos citan todas las que aportan.
- Un agregado (CCAA, grupo) cuyas piezas vienen de fuentes distintas se rotula «varias
  fuentes» y no lleva trama.
- El nivel Mundo usa solo la primaria.

Estado: `DatoActivo.fuentesExtra` (schema 11 del workspace); en la URL, `fs=d:<dataset>,v:<source_id>`
solo si hay extras, así que con una fuente el enlace es el de siempre (`ds`/`fx`).

Los **Bloques** no son una fuente ni una lens: son una **transformación** (fusión de
partidos según una clasificación) que se aplica sobre la fuente activa, con ámbito local
(esta elección) o global (todas).

## Cómo se pinta el mapa (diseño §4.2)

Todo color del mapa sale de un token del tema, también dentro de MapLibre:
`lib/map/tokensMapa.ts` lee las variables `--map-*`, `--seq-*`, `--div-*` y `--cat-*` de
`globals.css` y `useTokensMapa()` repinta al cambiar de tema sin volver a crear capas. El export
PNG usa el tema activo.

- **Magnitud: rampa secuencial** (`lib/map/rampas.ts`). Nueve pasos `--seq-*` de un solo tono,
  interpolados en OKLab: en claro van de claro a oscuro y en oscuro al revés, para que «poco»
  se funda con el fondo. La escala es **robusta** (p2–p98): lo que queda fuera toma el color
  del extremo y la leyenda escribe «◂ menor que» / «mayor que ▸»; con 50 valores o menos la
  escala es el mínimo y el máximo reales. La comparación A/B comparte una escala común robusta
  (`escalaComun`). Un color propio (consulta resaltada, `dato.color`, partido) se convierte en
  una rampa de su tono (`rampaDesdeTono`). Las clases de valor llevan su paso de la rampa
  (`ClaseDato.paso`; un color elegido a mano manda en los dos temas). La participación se
  pinta con `--seq` en cinco tramos (60, 65, 70 y 75 %) y el ganador gradual mezcla el color
  del partido hacia `--map-fuera` («apagado = victoria ajustada»). La leyenda dibuja la misma
  rampa, en una barra de 8 px con mín · mediana · máx en cifras.
- **Δ: rampa divergente.** Las métricas que declaran `escala: "divergente"` (`delta_pct_votos`,
  `delta_participacion`) se pintan con `--div-*`, simétricas alrededor del 0 con semiancho
  `max(|p2|, |p98|)`, en el dato, en las consultas en gradiente y en la comparación (centro y
  semiancho comunes). En un Δ el color propio no cuenta: un solo tono no dice «sube» y «baja».
  La leyenda escribe «0 = sin cambio» en el centro y los extremos con signo. No hay aún un
  selector de Δ en la interfaz: llega por la URL (`d=delta_pct_votos:PSOE:<elección>`) o por
  una consulta en gradiente.
- **Sin dato**: sin relleno y con borde discontinuo 2-2 en `--map-borde` (capa
  `ambitos-sin-dato-line`), para no confundirse con un cero ni con el centro de la divergente.
  Con una consulta resaltada, lo que no la cumple sí tiene dato: se pinta en `--map-fuera` y su
  leyenda dice «no cumple» (`ElectionMap`, prop `resto`).
- **Marcas**: hover (1,5 px), selección (2,5 px sobre un halo de 4,5) y foco del teclado (2 px
  discontinuo, capa `ambitos-foco`). Grosor de frontera por nivel en `ANCHO_BORDE`
  (`lib/core/estiloFrontera.ts`).
- **Mapa base**: en oscuro, el Positron se tiñe con los tokens (`lib/map/tinteBase.ts`): la
  tierra y los usos del suelo a `--map-fuera`, el mar y los ríos a `--map-fondo`, carreteras y
  límites a `--border` al 0,5 y los rótulos a `--fg-subtle` con halo `--surface-0`. En claro
  se queda Positron tal cual. El estilo de reserva (sin teselas) es `--map-fondo`.
- **Geografía del mapa base**: relieve (Natural Earth de lejos, hillshade de AWS Terrain
  Tiles de cerca), vegetación, arena, hielo y picos (`lib/map/geografiaBase.ts`). El control
  **Mapa base** (columna derecha, bajo «Áreas / Asentamientos») elige entre **Solo
  geográfico** y **Actual**, o cada grupo de lo humano de hoy por separado: fronteras y
  países, ciudades y núcleos, carreteras y vías (`lib/map/capasBase.ts`). Con la cartografía
  histórica arranca en solo geográfico y recuerda su propia selección. Preferencia del
  navegador (diseño §4.2, «Mapa base»).
- **Frontera por contraste** (pendiente de confirmación del usuario, diseño §4.2): cada unidad
  toma `--map-borde` o `--map-borde-inverso`, la que contraste ≥ 3:1 con su relleno
  (`lib/map/bordeContraste.ts`). Sin ella, en oscuro las fronteras desaparecían sobre los
  rellenos claros.

## Procedencia: BadgeProcedencia y la franja del Inspector

Toda cifra resuelve su procedencia a un clic (diseño P2, D8). `BadgeProcedencia`
(`components/procedencia/BadgeProcedencia.tsx`) es la única forma: ⓘ · trama · fuente ·
periodo servido · «≈ rótulo» · `Lock`, en tres variantes (`inline` tras una cifra, `fila` en
el Inspector, `cabecera` en las columnas de la Tabla). El ⓘ abre, como diálogo **no modal**, la
ficha de linaje (`LinajePopover`: linaje, fuentes de la serie, elección) con la traza de la
fórmula encima; `Enter` abre, `Esc` cierra y devuelve el foco al ⓘ, y el clic no sube al
contenedor. Las celdas de la Tabla no abren ficha (serían cientos de paradas de Tab): llevan
solo las marcas (trama «de <fuente>», «≈», `Lock`) y el ⓘ va por columna. «≈ N de M
reconstruidos» de la lista de ubicaciones es un badge `fila` con su explicación.

**Franja de la cifra principal del Inspector** (`components/panels/inspector/FranjaCifra.tsx`,
lógica en `lib/core/franjaCifra.ts`), entre la cabecera y los campos:

- rótulo del dato, cifra grande con la unidad apagada y el BadgeProcedencia en su línea;
- la **Δ** con flecha, signo y texto («▼ -0,4 % vs 2020»), solo con una comparación de
  periodos activa (sin ella el periodo anterior no está cargado);
- el **puesto** «Rango 9.º de 17» con una mini-rampa de cinco pasos del mapa que marca el suyo
  (más alto y con anillo: no solo por color), solo para una ubicación del mapa;
- en un grupo, «≈ N ubicaciones» con la regla de agregación en el `title`, y el chip
  «Fijado · × soltar»;
- estados: cargando (esqueleto), sin dato en el periodo y sin licencia (`Lock` y el motivo).

Debajo, dentro de la franja, la traza de una fórmula y las otras fuentes con su Δ.

## El dominio: qué mitad de la app se ve

De lo que se está mirando se **deriva un dominio** (`lib/core/dominioActivo.ts`), con una sola
regla: el de la medida; si no hay medida, el de la lente; si no, ninguno. Lo declaran los
descriptores de medidas y lentes, y el núcleo no pregunta por ningún dominio. No es un modo
que el usuario conmute: cambiar el dato ES cambiar de dominio, y la ficha «Dato» de la
cabecera es la única puerta.

Desde la fase 2 de la generalización (E5) **«sin dato»** es un estado propio
(`metrica: null`): el mapa no pinta ninguna medida y es el **aterrizaje** (el mapa político).
Lo electoral es una medida explícita de su dominio, el **resultado electoral**
(`{ kind: "resultado" }`, `d=resultado` en un enlace), que pintan las lentes electorales
(ganador por defecto). Dato y lente casan (`lib/core/datoActivo.ts`): sin dato solo valen las
lentes que no pintan medida (político, consulta, Gobierno); elegir «Ganador» pone el
resultado; el mapa político lo quita.

| Dato activo | Dominio (`useDominioActivo`) | Cursor de la cinta (el dominio que declara sus marcas, `Dominio.marcasTiempo`; fase 4, D10) |
|---|---|---|
| Sin dato (el aterrizaje) | ninguno | `periodos` |
| El resultado electoral o cualquier métrica de una elección | `electoral` | `elecciones` |
| Un indicador o una fórmula | ninguno (el núcleo) | `periodos` |
| Sin dato y con la lente **Gobierno** | `historico` | `periodos` |

Desde la fase 2 (E16) no hay un binario «elecciones» / «datos» de la interfaz: cada pieza
pregunta al dominio activo lo que necesita —sus paneles, huecos y capacidades, el eje que
impone a la cinta (`Dominio.ejeTiempo`)— y el módulo electoral dice si se mira un resultado
(`useResultadoActivo`) y qué escenario se resuelve (`useEscenarioEfectivo`).

Cada panel declara su ámbito en `PANEL_REGISTRY` (`general` = en los dos). En el dominio
de datos desaparecen Dispersión, Reparto, Pactos y Editar; el sidebar y el panel de datos
**derivan** su pestaña activa de las visibles, sin escribir en el store, así que volver al
escenario devuelve al usuario donde estaba. También siguen al dominio la cinta del tiempo
(elecciones ↔ años de la serie), la selección del Inspector (la que aporta el dominio
activo, `Dominio.presetInspector`, o la del núcleo; salvo que el usuario la fije o la edite),
las columnas de partida de la Tabla, la leyenda y la ficha de hover.

Con las **fronteras históricas** (OpenHistoricalMap y las interpretaciones de `hist.*`) no
hay nada electoral en ningún año: sus unidades no casan con circunscripciones. Todas las
medidas y lentes electorales lo declaran (`admiteCartografia`, por defecto en el dominio), y el
store cae a sin dato con el mapa político (`vistaParaCartografia`) al elegir esas fronteras o al
cargar un enlace o escenario con ellas, también con una medida electoral explícita (un `%` de
votos): si estaba en la selección de datos, la entrada espera en la lista. Ninguna cartografía
produce lo electoral (la incidencia 51). Con esas fronteras los editores de lentes ocultan las
electorales y dicen por qué.

Las cinco secciones del sidebar existen en los dos dominios. Tres de ellas **bifurcan por
dentro** según el dato activo:

| Sección | Con una elección | Con un indicador |
|---|---|---|
| **Consultas** | Condiciones sobre métricas electorales (y, además, cualquier indicador) | Condiciones solo sobre indicadores; el constructor arranca con el dato activo y las plantillas hablan de él (umbral por encima/por debajo, gradiente). La tabla de coincidencias y el CSV enseñan el valor del indicador activo y de los que lean las condiciones en vez de ganador/participación/censo. |
| **Bloques / Clases** | **Bloques**: partidos → bloques (`ClassificationEditorPanel`) | **Clases de valor** del indicador activo (`ClasesDatoEditor`, `lib/core/clasesDato.ts`): tramos con etiqueta y color, generados por cuantiles o intervalos iguales y editables a mano. «Aplicar al mapa» sustituye la coropleta continua por el color de clase y la leyenda lista los tramos; «→ Grupos de selección» crea un grupo por clase. Cada clasificación va pegada a la clave del indicador: cambiar de dato no la borra, pero tampoco pinta otro dato con sus tramos. |
| **Escenarios** | Workspace en BD + transformaciones globales + árbol local + reglas de reparto + diff | Workspace en BD + árbol local de escenarios del dato (las ediciones de valor del Inspector y la Tabla viven en el escenario activo, `VersionEscenario.indicadores`) + diff con «Datos editados». Sin globales ni reglas: no hay partidos que fusionar ni escaños que repartir. |

Una consulta se puede evaluar si cada medida que lee es del núcleo o del dominio activo
(`consultaAplicable` sobre `metricasDeConsulta`): en cuanto una condición lee votos, exige
mirar una elección; solo con indicadores (o sin condiciones) vale siempre, también sin dato. Al resaltar una consulta en el mapa, ésta **manda sobre la coropleta del
dato** a cualquier nivel (`MapCanvas.coloresOverride`), y los items del mapa y del panel se
enriquecen con los indicadores que lea (`useDatoActivo({ extra })`). Una consulta electoral
vista desde un indicador no se evalúa: el panel lo dice y el mapa conserva el gradiente.

Por dentro, `useTerritoryData` no pide resultados electorales ni resuelve el escenario
electoral cuando el dominio no es el electoral; las ubicaciones conservan su identidad
porque se construyen desde la geometría (`itemsDesdeGeom`). Y espera a que el arranque haya
aplicado la vista (`vistaUrlPendiente`) para no pedir la elección por defecto en un enlace
frío. El desglose «Ubicaciones inferiores» enumera las hijas por su geometría (`/api/geom`).

## La lente «Gobierno»

Pinta cada unidad con el color del **partido de quien la gobierna** en el año de la cinta,
a cualquier nivel (países, CCAA, provincias, municipios, divisiones del mundo, el mapa
histórico). Se elige en el Gestor y en la ficha «Codificación» (botón **Gobierno**, junto a
«Mapa político»); como el político, no pinta un dato del catálogo, y con un dato activo
manda la coropleta. Viaja en la URL como `l=gobierno`; un build anterior la sanea a
`null` (no sube el schema del workspace).

- **De dónde sale.** La medida categórica `gobierno` de `/api/datos`, por unidad (`u=`, en lotes
  de 200, `regla=vigente`; `useCeldasDeUnidades`), sobre
  `hist.gobierno_celdas` de la ingesta (migración 188): un mandato por unidad —jefe de gobierno antes que jefe de
  Estado, editorial, cierto, inicio más reciente— con el partido de la persona en esa
  fecha (`hist.partido_de`), su color (el del sistema si el partido está casado con
  `elections.partido`, si no el de Wikidata P465, si no uno fijo) y su posición. Cada
  feature se traduce a la unidad con `unidadesDeGeom` (`lib/core/unidadesDeLente.ts`): su
  `entidad_id` si lo trae, si no su nivel (el de un hijo desplegado, el del agregado
  colapsado) y su código oficial, resuelto en el servidor con
  `indicadores.resolver_entidad`. Fusiones y virtuales no gobiernan: «sin datos».
- **La fecha.** La del mapa si tiene año (fronteras históricas, asentamientos); si no, el
  año del cursor el 1 de julio; y sin cursor, hoy. Antes de Cristo, todavía no.
- **El dominio.** Sin métrica, la lente es del dominio `datos`: se apagan Reparto, Pactos
  y el selector de elecciones y no se piden resultados. La cinta va de 1900 (el corte de la
  medición) a hoy, con cada año como marca (`aniosExtra`); el cursor es
  `anioEje` y moverlo no toca `dato.periodo` (`ContextoEje.sinIndicador`).
- **Niveles mixtos.** Una unidad sin mandato propio toma el de la que la contiene
  (`subir`): una provincia, el de su comunidad. Lo **heredado** se pinta con un tinte del
  color de ese gobierno (`tinteSoberano`) y un contorno discontinuo 4-2 del mismo color
  oscurecido (`oscurecer`, k 0,45: ≥ 3:1 contra el tinte), en la capa `ambitos-heredado-line`,
  con el grosor de frontera de su nivel. Es la marca de las dependencias del mapa político
  (que aún van en 3-2 y 1,2 px). La trama de puntos queda para la 2.ª fuente.
- **Leyenda** (`LeyendaGobierno`): los partidos presentes por número de unidades, «Sin
  partido conocido» (gris medio: hay mandato y la fuente no da el partido, o da varios sin
  fecha), «Sin datos» (sin relleno y con borde discontinuo, como todo «sin dato»: no hay
  mandato cargado), una fila «heredado» con su muestra discontinua, su explicación y su
  recuento, y la atribución («Wikidata (CC0)», «Editorial Histopos»). Sin las migraciones
  151-153 la API responde `disponible: false` y la leyenda lo dice.
- **Ficha de hover:** fila destacada «Gobierno» («José María Aznar (PP, derecha)», cargo y
  desde cuándo). **Inspector:** `SeccionGobiernoEn`, el gobierno de la unidad enfocada en
  la fecha del mapa (también una CCAA o un estado de EE. UU.), y en la Historia y en la
  relación «gobierno» de la vista Política, el partido de cada mandato.
- **Fuera de alcance, por ahora:** la comparación A/B (el espejo B sale gris), un modo
  «bloque» (izquierda/derecha), los alcaldes (fase 3 de la ingesta) y las fechas antes de
  Cristo.

## Navegación por ubicación y tiempo

- **Escalera de niveles** leída de `/api/ubicaciones` (la jerarquía en una petición: el mundo con sus
  países y la escalera de cada ámbito con cartografía propia; fase 3, C9b–C9c): País → CCAA →
  provincia → municipio → sección. El breadcrumb del header sube; el clic en el mapa baja.
- **"Ver por"** desacopla la *granularidad mostrada* del *ámbito en el que se ha entrado*:
  desde España se pueden ver todas las provincias o todos los municipios de golpe.
- **Menú contextual de ubicación** (clic derecho sobre una unidad del mapa): las tres
  acciones sobre ESA ubicación —ver sus unidades inferiores, agruparla con su nivel
  superior y añadirla/quitarla del grupo activo—, con el atajo de cada una nombrado.
  Actúa sobre la ubicación señalada, no sobre la seleccionada, y no cambia el foco del
  Inspector. Fuera de la vista donde la frontera opera, las dos primeras salen apagadas
  **con el motivo escrito**. Los textos los redacta `lib/core/menuUbicacion.ts`, que es
  también de donde los saca la barra de acciones: son toggles, así que la etiqueta
  honesta depende de dónde se pulse (sobre un municipio de una provincia ya desplegada,
  la acción es *volver a ver la provincia entera*).
- **Frontera de detalle**: niveles mixtos a la vez (Alt+clic expande una provincia a
  municipios, Alt+Mayús+clic agrupa una CCAA; también desde el menú contextual). Se
  guarda como vista de tipo `frontera`. Pedir detalle a mano **apaga la navegación por
  zoom**: ese modo reescribe la frontera en cada movimiento del mapa y, si no, borraría
  lo que se acaba de pedir.
- **Modo libre**: aísla los grupos de ubicaciones seleccionados, permitiendo huecos.
- **Dibujo de los grupos** (chip arriba-derecha del mapa, solo si hay grupos con
  territorios): ojo para **ocultarlos** sin borrarlos, y estilo **Relleno** (color de fondo
  translúcido por unidad) o **Frontera** (sin fondo: solo el perímetro COMPARTIDO del
  grupo, con las divisiones interiores fundidas, en su color remarcado). El perímetro lo
  disuelve `lib/core/contorno.ts` sobre la geometría que se está pintando —los segmentos
  que aparecen dos veces son frontera interior—, así que vale para cualquier nivel y para
  la frontera de detalle. Ajuste de presentación: vive en el navegador, no en el escenario.
- **Timeline**: UNA línea temporal de años, centrada y arrastrable, que no depende de la
  fuente del dato (`lib/core/ejeTiempo.ts`). El eje es continuo; las elecciones, los años
  con dato y los años con lindes históricas son marcas sobre él. Se elige un año y la
  fuente se adapta (`lib/core/resolucionFuente.ts`): el dataset elegido en el Gestor es
  una preferencia que cede a la siguiente fuente por prioridad cuando no cubre el año.
  Bajo el eje hay una franja por fuente (opaca donde se usa, tenue donde solo está
  disponible) y la leyenda del mapa nombra la fuente en uso, a cuál sustituye y qué
  otras tienen ese año. La cobertura por fuente sale de `indicadores.catalogo_cobertura`
  (migración 106 de `histopos-ingest`).
- **La cinta es un `slider`** (`components/workbench/Timeline.tsx`): la marca central es el
  asa, enfocable, con nombre «Año», `aria-valuemin/max/now` y un `aria-valuetext` que dice el
  periodo y la fuente («2022 · FMI WEO»; en elecciones, «2021 · Generales noviembre 2019»; antes
  de la primera, «sin dato»), sacado de `textoAvisoPeriodo` (`lib/core/avisoPeriodo.ts`).
  Teclado: ← → (y ↑ ↓) un año; Mayús+← → diez años; **Re Pág / Av Pág** la elección (o el año
  con dato) anterior / siguiente, como ⏮ ⏭; Inicio / Fin los extremos. Las teclas se atienden
  en todo el eje, así que siguen funcionando con el foco en un año recién pulsado. Los años
  siguen siendo botones y el clic y el arrastre no cambian. Los botones ‹ › ⏮ ⏭ que no pueden
  moverse quedan deshabilitados **con su motivo** («Ya estás en el último año de la cinta»).
  Decisión abierta: Re Pág = anterior sigue al diseño, pero el patrón APG asocia Page Up a
  «aumentar».

## Teclado y lector de pantalla

### Saltos, `F6` y el lienzo como `<main>`

El lienzo es el `<main id="lienzo">` de la página, con un **resumen vivo** en
`aria-describedby` («Mapa: Población por provincias. 2021 · INE.», `textoResumenMapa`). Su
primer hijo es «**Ver como tabla**» (invisible hasta tener el foco), que abre la Tabla y lleva
el foco al panel. Tres **saltos** al principio de la página: «Saltar al mapa», «Saltar al panel
de datos» y «Saltar a la línea temporal» (este enfoca el asa de la cinta); si la vista oculta
el destino, primero devuelven la vista dividida. **`F6` / `Mayús+F6`** recorren las zonas del
shell: cabecera → rail → sección → mapa → cinta → panel → barra inferior (`lib/hooks/useF6.ts`,
`ZONAS_F6` en `Workbench.tsx`); una zona que no es enfocable recibe `tabindex=-1` y el contorno
de foco solo mientras lo tiene.

### Región de avisos del lienzo

`AvisosVista` es una región `role="status"` que anuncia, con 600 ms de quietud y solo cuando el
dato ya ha llegado: el periodo, la fuente servida (y a cuál sustituye) y la cobertura («2022 ·
Eurostat · 19 de 19 con dato»), y «Ahora: …» al cambiar de dato, de nivel o de lente. La
primera vista en quietud no se anuncia (solo escribe el resumen). Los textos son funciones puras
de `lib/core/avisoPeriodo.ts`, que comparten la cinta y el modo Ubicaciones. Una fórmula no
nombra fuente, pero sí cuenta su cobertura. Pendiente: «2031 · proyección FMI» (nada marca hoy
qué años son proyección) y el rango de valores en el resumen.

### Modo «Ubicaciones» del mapa

Con el lienzo enfocado, el mapa tiene dos modos. **Desplazar** es el de MapLibre (flechas
desplazan, +/− acercan). **Ubicaciones** se entra con `Enter` o `U` y se sale con `Esc`
(«Modo desplazar»):

- **Flechas**: saltan a la ubicación vecina en esa dirección (cono de ±45°, primero las
  adyacentes de `adyacencia()`; con el grafo degradado, por centroides). Las direcciones se
  miden en Mercator y con el giro del mapa. Contra un borde se dice «No hay ninguna ubicación
  en esa dirección». `Mayús+flechas` y `+`/`−` siguen siendo de MapLibre.
- **`Tab` / `Mayús+Tab`**: el orden de la Tabla, también con su orden por columna mientras
  está abierta (`TablaPanel` lo publica); con la última, `Tab` sale del mapa.
- **`Enter`** selecciona (Inspector), **`Espacio`** alterna en el grupo activo y **`Menú` /
  `Mayús+F10`** abre el menú contextual de la ubicación; al cerrarlo el foco vuelve al lienzo.
- La enfocada se pinta en la capa `ambitos-foco` (2 px, `--map-foco`, discontinua 3-2, por
  `feature-state`), por encima de la selección, y la cámara la sigue (`easeTo`; `jumpTo` con
  movimiento reducido). En claro el color del foco es el de la selección: se distinguen por la
  forma.
- Cada salto se anuncia en la región de avisos del lienzo: «Soria, provincia. 9,8. INE 2024. 3
  de 52 en el orden actual» (el valor, sin unidad, como en la Tabla). Al entrar o volver al
  lienzo se antepone «Modo Ubicaciones, Esc para salir».
- Foco inicial: el anterior si sigue a la vista; si no, la seleccionada si se ve; si no, la
  más cercana al centro. Fuera del lienzo el modo y la ubicación se recuerdan (*roving*).
- No está disponible con el mapa por asentamientos (lo dice). Código:
  `lib/map/modoUbicaciones.ts` (enganche al lienzo, con su propio store, fuera del workspace y
  de la URL) y `lib/map/navegacionTeclado.ts` (vecina por dirección y orden de Tab).

## Avisos (toasts)

`components/ui/Toast.tsx`, montado una vez en `providers.tsx`, con su propio store
(`lib/store/toastSlice.ts`, `avisar()`): no es un slice de `useAppStore`, así que los avisos
nunca entran en el escenario ni en `localStorage`, y Admin e Ingesta avisan sin crear el store
del workbench.

- Abajo a la derecha, **como mucho 3** (con un 4.º sale el más viejo de los que caducan solos).
- Caducan a los **6 s**; los de error y los persistentes, no. Un aviso puede pedir otra
  duración (el «Deshacer» de 10 s de Admin). Republicar un aviso con el mismo id lo sustituye
  y reinicia su cuenta (copiar tres veces = un aviso).
- La cuenta se para con el ratón encima o con el foco dentro de ese aviso.
- **Una sola región `aria-live="polite"`**, siempre en el DOM. Solo el error que acaba de
  provocar el usuario lleva además `role="alert"`.
- **`F8`** lleva el foco al aviso más reciente; **`Esc`** lo cierra y devuelve el foco a donde
  estaba.
- Una acción por aviso («Reintentar», «Deshacer»). Hoy avisan: «Compartir» (enlace copiado), el
  guardado de versiones (cabecera y Escenarios: «Guardado como vN», o el fallo con
  «Reintentar», que no caduca), y las altas, ediciones y borrados de Admin.

## Onboarding

Tres pasos anclados a la interfaz real (diseño §6.3), en un popover `role="dialog"` **no
modal** (`components/workbench/Onboarding.tsx`):

1. **Elige qué ver** → la ficha Dato: tarjetas que aplican una vista de fábrica (Política,
   Económica, Demografía y cultura) y «Otro dato…», que abre la ficha Dato.
2. **Muévete en el tiempo** → el asa de la cinta: «Probar en la cinta» le da el foco y ← →
   ya funcionan.
3. **Lee la cifra y su fuente** → la ⓘ de la franja del Inspector: «Abrir la ⓘ» termina el
   recorrido y abre la ficha de procedencia.

«Ya sé usarlo» está siempre a la vista; `Esc` (con el foco dentro), «Ya sé usarlo»,
«Terminar» y «Abrir la ⓘ» lo cierran y lo marcan como visto (`onboardingDismissed`). Pulsar
fuera no lo cierra, porque cada paso pide tocar la interfaz. Si el ancla no se ve, el paso la
saca (la cinta deja «solo datos»; el paso 3 pide el Inspector); si no existe (un dato sin cinta,
sin ubicación con dato), se ancla a lo más cercano o se degrada a un panel centrado con la
acción deshabilitada con su motivo. **Arranca cerrado** y se abre desde ⋯ › Ayuda, que lo
reabre siempre en el paso 1 y le devuelve el foco al ⋯ al cerrarse. Abrirlo solo en el primer
uso y crear la vista «Elecciones 2023» del diseño son decisiones abiertas.

## El eje de comparación (Bloque 3, D6)

Comparar entre elecciones o periodos, entre simulaciones y entre ubicaciones no son tres
funcionalidades: es **un eje** que fija una dimensión del cubo a dos valores. En el store es
`comparacion: { eje, b, modo } | null` (`viewSlice`): la **A es implícita** —la coordenada
activa— y solo se guarda la **B** (`{ eleccionId } | { periodo } | { versionId } | { ambito } |
{ fuente }`) y el modo. Un solo eje a la vez. Viaja en el enlace (`cmp=t:…` · `p:…` · `esc:…` ·
`u:<nivel>:<codigo>` · `f:d:<dataset>` / `f:v:<source_id>`, más `cmm=` si el modo no es el de
defecto) y en el escenario (schema 8; la B de fuente no subió el schema: un build anterior la
descarta al sanear). `ejeDe` y `mismaB` tienen una rama explícita por forma de B.
Una B de simulación no cabe en la URL corta (`expresableEnUrl`), igual que una simulación activa.

Con comparación el lienzo se parte en dos: el mapa **principal** (A, todo lo de siempre) y un
**espejo** (`ElectionMap` con `principal={false}` e `interactivo={false}`) que pinta la B.
Tiempo y escenario comparten geometría, sincronizan la cámara y usan **una escala de color
común** (`computeGradientColors(…, { dominio })`); el eje ubicación resuelve otra coordenada por
el mismo pipeline (`useTerritoryDataDe(coordenadaDeAmbito(…))`), con su propio encuadre. La
diferencia se rotula en `BarraComparacion` (Δ del agregado) y en la ficha de hover (A, B y Δ por
ubicación). El export lleva la B (CSV/GeoJSON) y compone los dos canvas (PNG). Núcleo puro en
`lib/core/compare.ts`; la B se resuelve en `lib/query/useItemsB.ts` y `useComparacionMapa.ts`.

**Eje «fuente» (contrastar).** Con un indicador que publican varias fuentes, la ficha
«Comparar» ofrece «Otra fuente» —solo si hay candidatas: las que publican la misma expresión
al mismo nivel y en la misma unidad que la primaria (`useFuentesComparables`)—. Reglas:

- **La A es la primaria SOLA.** Mientras el eje es «fuente», las fuentes extra no se combinan
  en ninguna superficie (mapa, tabla, series, Inspector, leyenda, créditos): pasa por
  `fuentesActivas` en el punto único (`useDatoCombinado`). No es silencioso: el Gestor dice
  que las demás están en pausa, y vuelven al quitar la comparación.
- La B son las mismas peticiones que la A con la fuente del dato cambiada y **el mismo periodo
  que pide la A** (el año de la línea temporal; en automático, el que le sirvieron); se pide
  sola, sin combinar y **sin aceptar la sustitución del servidor**: si la fuente B no llega
  a ese año, la barra dice «sin dato en INE: no cubre 2023». Mientras no se sabe el periodo
  de la A, dice «esperando el periodo de la fuente principal».
- La B cae al cambiar de indicador, al pasar a lo electoral o si pasa a ser la primaria.
- Barra, leyenda y ficha nombran las dos fuentes («A · Eurostat / B · INE»); el export
  acredita la fuente de B aparte.
- Como en el resto de ejes, solo «lado a lado»: diferencia pintada, ratio y cambió/igual
  siguen «próximamente».

**Series: una línea por fuente.** Con ≥ 2 fuentes combinándose, «Una línea por fuente»
dibuja la serie de cada sujeto según cada fuente sola (con lo ya pedido para combinar, sin
ediciones del escenario): **el color es el sujeto y el trazo la fuente** (primaria continua,
las demás discontinuas: `ChartSerie.dash`, `trazoDe`), con la muestra del trazo en la
leyenda. La tabla de debajo y el CSV llevan las mismas filas sujeto × fuente (de solo
lectura: lo que se edita es el valor combinado). Como mucho 3 sujetos; si hay más, se dice
cuántos quedan fuera. Una línea por fuente no acepta un periodo que sirvió otro dataset.

### Tabla y Series por sujeto

Un **sujeto** es aquello de lo que la Tabla y las Series cuentan un valor
(`lib/core/sujeto.ts`): una ubicación, un grupo, una fusión o el total del ámbito. El
resolver por tipo delega en las mismas funciones que componen esos agregados en el
Inspector, así que la fila de un grupo en la Tabla y su ficha no pueden divergir. La unión
está abierta a un futuro `{ tipo: "agentes" }` (una selección de agentes de un tipo).

- **Tabla**: virtualizada; el total y los grupos visibles van fijados bajo la cabecera;
  filtro de texto; el CSV sale de lo que se ve; **doble clic en un número lo edita**.
- **Series** bifurca por dominio: con un indicador activo, la evolución del dato por
  periodos con una línea por sujeto y, debajo, la rejilla sujetos × periodos (editable);
  con el escenario electoral, la evolución por elecciones de siempre (grupos y fusiones
  entran como objetos).
- **Editar lleva periodo**: `VersionEscenario.indicadores[codigo]["pib@2015"]` vale solo para
  2015; la clave pelada (`pib`) vale para todos (compatibilidad). La API ecoa el periodo
  resuelto. **Editar un agregado reparte el cambio a sus miembros** con dato
  (`lib/core/repartoEdicion.ts`, `setCampoAgregado`): el agregado queda exacto en el valor
  escrito. Un solo componente de celda (`components/ui/CeldaEditable.tsx`) para Inspector
  (clic), Tabla y rejilla (doble clic).
- El tiempo de la Tabla lo manda el dato activo: las columnas de indicador se piden en el
  periodo de la cinta (antes iban sin periodo y enseñaban el más reciente).

## Reasignar ubicaciones

Una ubicación pasa a depender de otra unidad superior **solo en este escenario**: Burgos en
La Rioja, en lugar de en Castilla y León. Sus cifras, su desglose y su contorno siguen a la
nueva pertenencia. **No cambia la base de datos**, y desde el mapa tampoco hay ninguna
entrada que la cambie: el clic derecho y el bloque «Unidades del escenario» de Grupos solo
mueven cosas en el escenario, sin pedir inicio de sesión. Cambiar el dato canónico (valga para
todos los escenarios) se hace aparte, en `/admin/territorios`. Esta función sirve para probar
una reordenación territorial sin tocar lo publicado.

Cómo se usa:

- Clic derecho sobre **cualquier ubicación** → «Cambiar de *unidad superior* (solo en este
  escenario)», con el nombre del nivel de arriba tomado del catálogo: una sección va a otro
  municipio, un municipio a otra provincia, una provincia a otra comunidad, una comunidad a
  otro país, un país a otra subregión, una división del mundo a otro país o división.
- Se abre un diálogo con los destinos válidos (solo los de su rama: ver más abajo). La casilla «Solo desde el año actual» pone
  `desde` al año que mira la vista.
- El bloque **Unidades del escenario** (al final de Grupos), bajo «Fusionar», lista las
  reasignaciones con su rango de años. Cada una se deshace con «×». El mapa muestra un chip
  con el número, que abre Grupos y baja al bloque.

Reglas visibles:

- **La unidad nunca cambia de nivel.** Una provincia sigue siendo provincia. El destino es
  siempre el nivel inmediatamente superior: una comunidad para una provincia, una subregión
  para un país, una provincia para un municipio, un municipio para una sección.
- **Sin mezclar ramas.** Cada unidad solo va entre padres de su rama o a una virtual que
  contenga unidades de su mismo nivel: una comunidad española se independiza o va a un país
  virtual de comunidades, pero no cuelga de Francia; una división del mundo va a otro país
  extranjero o a un país virtual de divisiones. El diálogo lo explica con el motivo.
- **Lo que no se puede mover lo dice el menú, por una razón estructural**: no sabe de qué
  nivel es, es una fusión (se deshace antes) o ya es el nivel más alto del mapa.
- **Fechas en años.** `desde` incluye el año; `hasta` no. «1980–2000» deja de regir en el
  2000, así que no se pisa con una reasignación que empiece ese año. Sin fechas, vale siempre.
- **Sin año conocido solo rigen las que no tienen fechas.** Si la vista no tiene periodo ni
  elección, una reasignación fechada no se puede evaluar. Se muestra tachada en la tarjeta,
  con el motivo.
- **Una comunidad que se queda sin provincias desaparece** del mapa y de los listados, igual
  que hace el servidor con las vacías.
- **Las comunidades y subregiones afectadas muestran el valor reconstruido en cliente**, no
  el que devuelve el servidor. El Inspector lo dice con una nota («Incluye Burgos (reasignada
  en este escenario)»). Con «autocompletar» apagado, la comunidad afectada queda sin valor:
  es lo honesto, porque el servidor no puede darlo.
- **En elecciones**, la circunscripción sigue siendo la provincia: sus escaños no cambian.
  Lo que sigue a la provincia son los agregados por comunidad.
- **Aproximado en este escenario** (fase 3 del reparto por proxy). Si una comunidad o una
  provincia se va de España a otro país (hoy, a un país virtual: «Independizar»), el
  indicador del país que solo existe por país (el PIB del FMI) quedaría sin valor en los dos
  lados. Con un proxy declarado en `web/lib/core/proxiesReasignacion.ts` (PIB y población de
  Eurostat por comunidad y provincia) la pieza se lleva la parte del dato de España que le
  toca por su peso en el proxy: España la pierde y el destino la gana, el mismo número en los
  dos sitios. El Inspector y la Tabla dicen «≈ Aproximado» («Cataluña ≈ 19,0 % de España por
  PIB regional de 2020 (Eurostat)»), el linaje tiene su nodo y los créditos citan a Eurostat
  (el mapa no los raya). Solo magnitudes
  extensivas (un per cápita queda sin valor); el año del proxy es el mismo o el más cercano a
  tres años como mucho; si el proxy no tiene ese año, o su total no casa, no se aproxima. Lo
  gobierna el mismo interruptor «autocompletar». Sin reasignaciones no se pide nada.

Un municipio movido sale del desglose y del drill de su provincia de origen y aparece en los
de la nueva; en elecciones se recalculan los votos y los escaños de las dos provincias. El
diálogo ofrece como destino las unidades del nivel superior, sin la actual (para las
divisiones, las del mismo país; para una sección, los municipios de su provincia). El «N de
M» del desglose de municipios no tiene total (la jerarquía no enumera los municipios de una
provincia) y sigue sin tenerlo con reasignaciones.

### Unidades virtuales

Una **unidad virtual** es una unidad superior que solo existe en el escenario: «León» como
comunidad propia, fuera de Castilla y León; «Treviño» como provincia propia, fuera de Burgos.
Puede ser de **cualquier nivel con otro por debajo**: una provincia de municipios, una
comunidad de provincias, un país de comunidades (o de divisiones del mundo), una subregión de
países. La ubicación no cambia de nivel; lo que aparece es su padre nuevo, que cuelga del
abuelo de la ubicación (o de nada, si la virtual es del nivel más alto: una subregión no
tiene de quién colgar). En la vista por comunidades se dibuja como una comunidad más
(contorno disuelto de sus provincias, borde con su color), con su ficha agregada en el
Inspector («≈ 1 de 1»), su desglose, su fila en Tabla y Series y su sitio en la ficha
«Ámbito». Se entra en ella como en cualquier comunidad (sus provincias, y desde ahí
municipios y secciones, que se piden provincia a provincia).

Cómo se crean:

- **Independizar**: clic derecho sobre cualquier ubicación → «Independizar: crear *nivel
  superior* solo con esta ubicación», con el nombre del nivel de arriba tomado del catálogo
  (por ejemplo, «Independizar: crear comunidad autónoma solo con esta ubicación»). Pide el nombre (por defecto,
  el de la ubicación) y, si la vista tiene año, ofrece «Solo desde el año actual». Una
  unidad virtual no se independiza (ya es su propia unidad).
- **Crear a partir de la selección**: en la tarjeta, «+ Crear *nivel superior* a partir de
  la selección» junta en una unidad nueva las ubicaciones del grupo activo (Ctrl + clic
  derecho), que han de ser todas de un nivel y colgar de la misma unidad. Si no, el botón se
  apaga y dice por qué.

En los dos casos la virtual y sus reasignaciones se crean de una vez, con el mismo tramo de
años, y se selecciona la unidad nueva. Una ubicación que ya está reasignada no se puede
independizar: hay que deshacer antes su reasignación. Hay un máximo de unidades virtuales
(el mismo que colores de identidad) y de reasignaciones; el diálogo lo dice al alcanzarlo.

### Mover una unidad virtual

Una virtual también se mueve de padre: el país virtual de comunidades de una subregión a otra,
la provincia virtual de una comunidad a otra. Desde el clic derecho sobre ella («Cambiar de
*unidad superior*») o desde el botón «Mover…» de su chip en la tarjeta se abre el mismo
diálogo de destinos. Mover una virtual **reescribe su padre**; no crea una reasignación y no
lleva fechas (su vigencia la dan sus hijos). Los destinos válidos son los del nivel superior
a la virtual, de su rama, sin la unidad actual y sin ninguna que dependa de ella (no se
puede cerrar un ciclo).

### Chips

En la tarjeta cada virtual tiene su chip, con borde discontinuo: muestra su nivel y cuántas
ubicaciones contiene; clic abre su ficha, doble clic la renombra, «Mover…» la mueve y «×» la
**borra en cascada** (el diálogo avisa: «sus N ubicaciones vuelven a su unidad de origen»).
Con el cursor del tiempo fuera de su tramo la virtual no tiene hijos vigentes, **no
existe**: desaparece del mapa sin dejar hueco (sus provincias vuelven a su comunidad) y el
chip sale tachado con el motivo.

No son entidades de la base de datos: no tienen ficha en el explorador de agentes ni se
pueden gestionar en `/admin/territorios`. Comparar otras elecciones a nivel de municipio
dentro de una comunidad virtual sale sin datos.

Persistencia: la reasignación viaja en el escenario (workspace, schema 15) y en el
navegador. Vale en los dos dominios y no depende de la simulación activa. Un enlace corto
no puede llevarla: el botón de compartir lo avisa («hay ubicaciones reasignadas en el
escenario») y no copia un enlace que perdería el cambio en silencio.

## Estado

- **zustand** (`lib/store/`) = UI e intención, en slices: `view`, `selection`, `query`,
  `versions`, `classification`, `workspace`, `workbench`, `ui`, `inspector`, `vistas`. `index.ts` los compone;
  `selectors.ts` deriva. Persistencia en localStorage (`datamaps-layout`, versión 9 con sus
  migraciones en `lib/store/migraciones.ts`; la 9 descarta de un navegador anterior el dato, su
  selección, el Inspector y la pestaña del panel): conserva clasificaciones del usuario,
  onboarding y el chrome del workbench. Dos stores pequeños van aparte y no se persisten: los avisos
  (`lib/store/toastSlice.ts`) y el canal del modo Ubicaciones (`lib/map/modoUbicaciones.ts`).
- **React Query** (`lib/query/`) = estado de servidor. `useTerritoryData` es el **punto
  único** donde se resuelven a la vez nivel, periodo, fuente activa y escenario; de ahí
  beben mapa, inspector, tabla, series y scatter, así que todas las vistas coinciden
  siempre. Con varias fuentes, `useDatoCombinado` es el punto único de la combinación:
  lo usan `useDatoActivo` (mapa, Inspector, agregados), `useSlice` (Tabla, Dispersión) y
  `useSerieDato` (Series), antes de `enriquecerConIndicadores`.
- **`lib/core/`** = núcleo puro y testeado (sin React): `hierarchy`, `ambito` (agregación),
  `indicadores` (extensivo vs intensivo), `frontera`, `grupos`, `metrics`, `scenario`,
  `lens`, `datos` (vocabulario persistente vs dependiente de la elección).

## Agregación al subir de nivel

Cuando una vista muestra un agregado (CCAA, país, grupo de ubicaciones), `agregar()`:

1. suma los datos **extensivos** (población, PIB, votos, escaños);
2. hace **media ponderada por población** de los **intensivos** (per cápita, tasas,
   índices);
3. para el dominio electoral, re-reparte D'Hondt por circunscripción cuando procede (nunca
   sobre votos ya agregados: eso sería distrito único).

Los items se enriquecen con el indicador **antes** de agregar, para que los agregados
sintéticos (España, un grupo) también lleven el dato.

## Cálculos: fórmulas de indicadores

En **Datos**, justo debajo de la selección de datos, la sección **Cálculos** compone una
métrica nueva a partir de indicadores, sin escribir código y sin texto libre: todo son
desplegables y un campo numérico (decisión D4, `lib/core/formula.ts`).

- **Plantillas**: per cápita (A / población elegida), porcentaje (A en % de B), deflactar
  (A / índice × índice del año base, o ×100), rebase (A / A en un año × 100) y libre (A
  operación B con suma, resta, producto, cociente o «% de»). Todas son composiciones del
  mismo conjunto cerrado.
- **Cada operando** se elige con el mismo editor que la Tabla (indicador, expresión,
  variante), con su **fuente** (automática, un dataset o una edición concreta) y su
  **periodo**: el de la línea temporal o uno fijo (lo que hace posibles deflactar y
  rebase sin romper la cinta única).
- **Unidades**: se enseña la de cada operando (del catálogo) y la del resultado
  («M US$ / personas»). Suma, resta y «% de» con unidades distintas no se guardan; un
  cociente con unidades compuestas avisa y sugiere un **factor con rótulo**
  (×1.000.000 · M US$ → US$). No hay factores cableados.
- **«Ya existe publicado»**: antes de componer un per cápita o un deflactado, si la ingesta
  publica esa expresión (`normalizacion=per_capita`, `precios=constantes`) se ofrece usarla.
- Una fórmula guardada es **un dato más**: se pinta como coropleta, es una columna de la
  Tabla (la selección de datos, también desde su selector «Cálculos del escenario») y una
  línea en Series. Su línea temporal son los años en que TODOS sus operandos de la cinta
  tienen dato; sin año en la cinta se mira el último común.
- **Hover, Inspector y Tabla** enseñan la traza: «1.600.000 / 48.000 = 33,33», el valor,
  la unidad, el periodo y la fuente servida de cada operando, si está editado, y los avisos.
  La Tabla la pone en el título de cada celda visible y lleva un ⓘ por operando en la
  cabecera. Los créditos citan la fuente de cada operando.
- **Ediciones**: la celda de una fórmula no se edita («es un cálculo: edita sus
  operandos»). Editar el PIB cambia en caliente cualquier fórmula que lo use: el orden es
  observado → ediciones → fórmula, y en un agregado los operandos se agregan con su regla y
  la fórmula se aplica después (Σ PIB / Σ población, nunca la suma de per cápitas).
- **Licencia**: la del resultado es la unión de las de sus operandos; el copyleft se
  hereda y un operando no derivable deja la fórmula «sin dato por licencia».
- **Persistencia**: el catálogo va en el escenario (`formulas`, schema 18) y en el
  navegador; el dato del mapa lleva su propia copia, así que borrar una fórmula del
  catálogo no rompe un escenario que la pinta. No viaja en la URL: se comparte por escenario.
- **Fuera de alcance** (por ahora): fórmulas en Consultas y Dispersión, operadores
  temporales (suavizado, acumulados) o de cambio de unidad, y fórmulas como identidades
  invertibles del solver (`relaciones.ts`).

## Vistas

Una **vista** es un paquete con nombre que deja la app mirando algo con sentido sin componer
dato, lente y campos a mano. No es un segundo formato de estado: es **la pregunta de la URL**
(dato, lente, nivel, ámbito, fronteras, año, representación, comparación) más dos muebles que
la URL no lleva y que dan sentido a la vista (la ficha del Inspector y la pestaña del panel).
El modelo, el saneado y la reconciliación son núcleo puro en `lib/core/vistas.ts`; las seis de
fábrica (vistas de sistema) son **configuración** en `lib/config/vistasSistema.json`, con sus
selecciones del Inspector (`seleccionesInspector`, también la de partida, «Economía y
demografía»), no código por vista (fase 2, E20). Las leen `lib/core/vistasSistema.ts` (vistas) e
`inspectorFields.ts` (selecciones) y las validan al cargar con el saneado de lo guardado
(`sanearVista`, `esInspectorItem`): una vista que el saneado cambia se descarta con un error en la
consola, en vez de abrirse distinta de lo escrito. El dato del mapa o un campo pueden nombrar una
expresión destacada del catálogo por su id (`{"destacada": "pib_pc"}`; sin ella, la vista abre sin
dato y el campo no sale). Marcas: `aterrizaje` («Política»: de ella salen la lente y el nivel de
partida del store, `viewSlice.ts`), `destacada` (las que ofrece el primer paso del onboarding, en
el orden del fichero) y, en las selecciones, `defecto` y `deVista`. **Destino final**: filas de
`analysis.saved_view` como vistas de sistema cuando las vistas tengan propietario (ver
«Vistas personalizadas: dónde se guardan»).

- **Aplicar** (`aplicarVista`, `lib/store/vistasSlice.ts`) hace lo que hace un enlace: lo
  ausente vuelve al defecto. NO toca el análisis (grupos, consultas, clasificaciones,
  simulaciones); las fusiones, reasignaciones y unidades virtuales, que `aplicarWorkspace`
  vacía por ser parte de un escenario, se **reponen**. El preset del Inspector queda fijado a
  mano, la cinta vuelve al año actual (`anioEje: null`) y el panel sale de «solo mapa».
  **No hay diálogo de «trabajo sin guardar»**: lo único que se pierde es la pregunta anterior
  y el menú ofrece **Deshacer** (`deshacerVista`). La cabecera muestra la vista activa y
  «(modificada)» en cuanto la pregunta ya no es la que la vista dejó (`firmaPreguntaDe`).
- **El dominio sigue derivándose del dato.** Política es el aterrizaje: sin dato y con la lente
  política (fase 2, E5), y mete lo demás como *campos* y secciones del Inspector, que
  ya funcionan en cualquier dominio. Ningún dominio aporta un preset de vista
  (`Dominio.presetInspector`); se eligen a mano y, por la regla 1 de `presetSegunDominio`, el
  dominio no los mueve.
- **URL.** `?vista=politica` (slug de fábrica, síncrono) o `?vista=<uuid>` (guardada,
  `GET /api/escenarios/:id`). Es parámetro de vista pero no de pregunta (`hayVista` sí,
  `hayPregunta` y `firmaPregunta` no). Sin pregunta en la URL cuenta como **enlace ajeno**
  (persistencia en pausa, chip «Volver a lo mío») y, por **excepción deliberada** a «los
  muebles son del receptor», fija el preset del Inspector y la pestaña: sin ellos la vista no
  es la vista. Con `vista=` y una pregunta (recarga, o URL escrita a mano) manda la pregunta.
  El escritor mantiene `vista=` mientras la pregunta coincida con la de la vista aplicada.
  Una vista desconocida o borrada dice «Esta vista ya no existe».
- **Saneado** (`sanearVista`, idempotente): lo que este build no entiende cae a su defecto
  (lente, dato, nivel, año, representación, pestaña, disposición); un `drillPath` con un
  eslabón malo se tira entero; un preset inexistente cae a `general`; lo que no es un objeto no
  se aplica. **Reconciliación** (`reconciliarVista`, al llegar el catálogo entero: ~13 s en
  frío, por eso la vista se aplica antes tal cual): un indicador del mapa que ya no existe
  deja el mapa sin dato; una expresión que ya no se publica, una edición
  fijada o una fuente que ya no existe vuelven a la automática/vigente; un campo propio del
  Inspector sin indicador se quita. Todo se cuenta en la cabecera («N ajustes»).

### Vistas personalizadas: dónde se guardan

Una vista guardada es una fila de `analysis.escenario` con `tipo = 'vista'` (columna de la
migración 165 de la ingesta; antes, una marca en `descripcion`, que las filas de entonces
conservan y que la app no enseña) y payload `{schema: 21, vistaGuardada}`. Reutiliza crear,
versionar («Actualizar»), renombrar y borrar de `/api/escenarios` y sus permisos de escritura.
`GET /api/escenarios?tipo=escenario|vista` las separa (sin parámetro, los escenarios) y
`POST /api/escenarios` escribe el `tipo` (por defecto, `escenario`). Una vista guardada con la 20
se abre como si fuera 21; con un schema anterior no se abre: el menú y el enlace dicen que es de
una versión anterior.
`saved_view.kind='vista'` exigiría ampliar un CHECK cerrado (`query`, `group`, `metric`,
`frontera`) y la BD se comparte entre builds; colarla en `metric` o `frontera` rompería
`useSavedMetrics` (lee `payload.def`) o ensuciaría las listas de los builds viejos.

Es **BD compartida sin propietario**, como las vistas guardadas de hoy; escribir exige sesión
(el 401 se enseña). **Lo que falta para que sean por usuario**, documentado y *no*
escrito (no hay número de migración reservado):

```sql
-- up: propietario y kind 'vista' en saved_view; las filas marcadas se mueven allí
ALTER TABLE analysis.saved_view DROP CONSTRAINT saved_view_kind_check;
ALTER TABLE analysis.saved_view ADD CONSTRAINT saved_view_kind_check
  CHECK (kind IN ('query','group','metric','frontera','vista'));
-- + columna de propietario (cuando haya cuentas de usuario) e INSERT ... SELECT desde
--   analysis.escenario WHERE tipo = 'vista' (payload -> vistaGuardada)
-- down: borrar antes las filas kind='vista' y restaurar el CHECK de cuatro valores
```

### Las seis vistas por defecto: campos y fuentes

Todas parten del mundo por países (`nivel: pais`, ámbito Mundo, fronteras por defecto),
`asOf: null` (hoy), lente política y el Inspector abierto. «Países» es el número de los 198
del mapa con valor en el periodo que sirve la API (medido contra una BD de
desarrollo con `GET /api/indicadores`); un `—` en el Inspector significa que ese país no está
en ese periodo, no que valga cero. Los periodos son los que resuelve el servidor sin `periodo`
(«el más reciente con dato»), **incluidas las proyecciones del FMI** (2031).

| Vista | Mapa | Campo del Inspector | Fuente | Periodo · países |
|---|---|---|---|---|
| **Política** (`politica`) | sin dato, lente política (el aterrizaje) | relación `gobierno`, con el partido de cada gobernante («Pedro Sánchez (PSOE, centroizquierda)») | `hist.tenure` (Wikidata, CC0) vía las facetas de la ficha de agentes en la fecha (`/api/agentes/<urn>/cronologia?asOf=`); el partido, `hist.partido_de` (P102, migraciones 151-153 de la ingesta) | vigente hoy · 176 de 198 con algún gobernante |
| | | relación `ultima_eleccion` | `elections.*` (catálogo electoral) | solo ES en la BD de desarrollo |
| | | `democracia_liberal_vdem` | V-Dem v16 | 2025 · 173 |
| | | `indice_percepcion_corrupcion` | Transparency International CPI (no derivable) | 2025 · 180 |
| | | hueco **Sistema político (régimen)** | sin fuente | |
| **Militar** (`militar`) | `gasto_militar_est` | `gasto_militar_est` (M US$ constantes 2022) | GMSD 2025-04 (basado en SIPRI) | 2023 · 150 |
| | | `gasto_militar_pib_est` (% del PIB) | GMSD 2025-04 | 2019 · 158 |
| | | `muertes_combate` | UCDP vía WDI, CC BY 4.0 | 2024 · 41 (solo países con combates) |
| | | `conflictos_activos` | UCDP (Uppsala) | 2025 · 37 (solo países con conflicto) |
| | | relación `pertenencias` | `hist.relation` (`member_of`) | OTAN 31 de 32 (falta NLD) · UE 26 de 27 · ONU 172 |
| | | hueco **Efectivos militares** | WMEAT cargada pero con licencia sin confirmar: la API la rechaza | |
| | | hueco **Armamento y arsenales** | sin fuente | |
| **Económica** (`economica`) | `pib` per cápita (atajo `pib_pc`) | `pib` total y per cápita (US$ corrientes) | FMI WEO (vigente 2026-10) | 2031 · 183 |
| | | `crecimiento_pib_real` | FMI WEO/FPP, WDI | 2024 · 149 |
| | | `deuda_publica_bruta` (% PIB) | FMI FM/FPP/GDD, Eurostat | 2031 · 177 |
| | | `saldo_fiscal` (% PIB) | FMI FM/WEO, Eurostat | 2031 · 181 |
| | | `inflacion` | FMI CPI y WEO | 2031 · 185 |
| | | `tasa_paro_oit` | ILOSTAT, WDI, Eurostat | 2025 · 174 |
| **Demografía y cultura** (`demografia`) | `poblacion` | `poblacion`, densidad, % 0-14, % 65+, % urbana | FMI WEO, WDI, UN WPP | 2031 · 185 / 2023 · 194 / 2025 · 194 |
| | | `esperanza_vida`, `fecundidad` | WDI, UN WPP | 2024 · 194 |
| | | `migrantes_internacionales` (% población) | ONU DESA | 2024 · 197 |
| | | `idh` | PNUD HDR 2025 | 2023 · 191 |
| | | huecos **Religión**, **Lengua** | sin fuente cargada | |
| **Otros** (`otros`) | `co2` per cápita | `co2` per cápita | WDI (no derivable) | 2024 · 187 |
| | | `acceso_electricidad` | WDI | 2024 · 194 |
| | | `consumo_electricidad` | EIA, Ember | 2024 · 189 |
| | | `indice_innovacion_global` | WIPO GII 2025 | 2025 · 138 |
| | | `indice_percepcion_corrupcion` | TI CPI | 2025 · 180 |
| **General** (`general`) | `poblacion` | relación `gobierno` · `poblacion` · `pib` per cápita · `idh` · `esperanza_vida` | las anteriores | |

La tabla es la de los presets: `vistas.test.ts` falla si se cambia uno sin tocarla.

**Gobernantes** (`lib/dominios/historico/gobierno.ts`). Los mandatos de `hist.tenure` son ruidosos y se
midieron sobre los 198 países: 157 tienen jefe de Estado y de Gobierno vigentes con fecha; 19
tienen alguno solo sin fecha de inicio o solo uno de los dos roles; **19 ninguno** (Japón,
Afganistán, Honduras…, sin mandatos cargados) y 3 (ATA, ESH, YEM) no tienen ficha. Reglas: con
varios mandatos abiertos del mismo rol gobierna el que empezó el último (Australia tiene dos);
un mandato abierto sin fecha de inicio solo cuenta si el rol no tiene ninguno fechado y se
marca; la persona que llega como QID de Wikidata (5 mandatos en 4 países: FRA, HUN, IND, MEX) se enseña como
enlace al QID, sin inventarle nombre.

**Huecos declarados** (ítems `hueco` del Inspector, fila «sin fuente» con su motivo, nunca un
dato inventado): partido del gobernante · régimen político (V-Dem es un índice, no una
clasificación) · efectivos militares · armamento · religión · lengua. Fuera de las vistas por
un motivo de cobertura, aunque el indicador exista: `gasto_defensa_pct_pib` (COFOG: ~65
países y su último año tiene 3), `uso_internet_pct` y `gini` (su último año tiene 10 y 4
países), `tipo_cambio`/materias primas (solo nivel nación o Mundo).

## Escenario = workspace versionable

Un escenario guarda **todo el análisis** por valor (vista, grupos de ubicaciones, grupos de
datos/consultas, clasificaciones propias, simulaciones con sus ids para conservar el árbol
de derivación). Se versiona en BD (`analysis.escenario` + `escenario_version`), se carga
reemplazando el estado y el header ofrece "Guardar vN+1". `SCHEMA_WORKSPACE` = 21 (fase 3 de la
generalización, C2a: los niveles son claves de dato). Desde la 20 (fase 2, E19) las simulaciones
van en la forma del núcleo (`VersionEscenario`, con lo electoral en `ops.electoral`) y
`metrica: null` es «sin dato». Se aplican la 21 y la 20, que tiene la misma forma y se lee como
21; un escenario guardado antes (≤ 19) no se traduce, se rechaza con el aviso «escenario de una
versión anterior» (en la sección Escenarios, un aviso; por un enlace `?e=`, el chip del
enlace). Una vista guardada (`vistaGuardada`, una [vista](#vistas-tarea-15) sola, sin
análisis) sigue la misma regla.

## Simulación (dominio electoral)

```
votos_base → edits estructurales → trasvases → swing
           → D'Hondt(votos, escaños, barrera 3 %) → reparto
delta = pipeline(con cambios) − pipeline(sin cambios)
```

Se resuelve en `useTerritoryData` para que mapa, tabla, inspector y gráficos reflejen el
mismo escenario. Detalle del reparto en [algoritmo-dhondt.md](algoritmo-dhondt.md).

## Componentes

Textos: sacarlos al diccionario con `t()`, no cablearlos; ver [i18n.md](i18n.md).

```
components/workbench/  Workbench (<main>, saltos, F6) · WorkbenchHeader (+ menú ⋯) ·
                       SelectorVista (disposición del lienzo) · MenuVistas (las vistas de
                       fábrica) · Sidebar · PanelDatos (+ disposicion.ts) · Timeline
                       (la cinta, un slider) · AvisosVista (región de avisos) · BottomBar ·
                       Onboarding · FichasVista (las seis fichas) · EditorComparar ·
                       BotonCompartir · BotonExportar · seccionYPanel.ts
components/panels/     registry.tsx (dueño de PanelId) + Datos · Inspector (+ inspector/
                       FranjaCifra) · Escenarios · Reparto · Pactos · Editar · Grupos
                       (`GruposPanel`, PanelId histórico `comparacion`, con el bloque
                       «Unidades del escenario» de `FuncionalidadesPanel`) · Consultas ·
                       Dispersión · Series · Bloques / Clases (`ClassificationEditorPanel`;
                       `ClasesDatoEditor` en el dominio de datos) · Tabla · Métricas
components/map/        MapCanvas (el mapa PRINCIPAL y, con una comparación activa, un
                       ESPEJO pasivo al lado) + controles superpuestos · BarraComparacion ·
                       MapLegend · LeyendaGobierno · MapTooltip
components/procedencia/ BadgeProcedencia · LinajePopover (la ficha de linaje)
components/ui/         primitivos: Button / IconButton (motivoDeshabilitado) · Tooltip ·
                       Popover · ConfirmDialog · Toast · Aviso · Select · MarcaFuente ·
                       CeldaEditable
components/shell/      AppNav (marca-menú) · CabeceraApp (Ingesta, Explorador, Admin) ·
                       OpcionesTema
components/            ElectionMap.tsx (wrapper MapLibre) · ResultsPanel · Hemiciclo
components/admin/      CRUD de entidades persistentes: PlantillaCrud sobre
                       /admin/[entidad] y /admin/[entidad]/[id]
lib/map/               tokensMapa · useTokensMapa · rampas · bordeContraste · tinteBase ·
                       modoUbicaciones · navegacionTeclado
```

Lint (`web/eslint.config.mjs`): en `components/`, `app/` y `lib/` (salvo los tests) son error la
paleta cruda de Tailwind (`diseno/paleta-cruda`: usa tokens) y los tamaños de texto sueltos
(`diseno/texto-px`: usa la escala de diseño §4.3). Los ficheros migrados a `t()` están en
`I18N_MIGRADOS`.
