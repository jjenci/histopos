# La marca: el topo

El isotipo de Histopos es un topo asomando sobre un montículo de estratos, con una ruina
enterrada en la capa profunda. Está hecho como un
**sistema de vectores**, no como un dibujo fijo: el hallazgo enterrado, el gorro del topo y
la paleta de los estratos cambian con la **época** (el año que enseña la cinta) y con la
**región** (el país del ámbito que se mira). Misma época y mismo país ⇒ mismo topo, siempre.

Todo vive en `web/lib/marca/topo/` (TypeScript puro, sin React ni `@/`) y de ahí salen el
componente, el favicon, la tarjeta OpenGraph y los SVG de `web/public/marca/`.

## Dónde se ve

| Sitio | Qué | Cómo |
|---|---|---|
| Botón-menú de la marca, todas las cabeceras (`AppNav`) | El isotipo, 22 px, modo `compacto`, decorativo | `components/marca/Topo.tsx` con `TEMA_DEFECTO` (España hoy) |
| Workbench (`/`) | El mismo botón, pero el topo **cambia** con la cinta y el ámbito | `components/marca/TopoMarca.tsx` lee el store y lo pasa a `Topo` |
| Portada (`/inicio`) | El topo completo, a 150 px, dentro de la ilustración del hero (estratos, coropleta, cinta) | `components/portada/IlustracionHero.tsx` con `TEMA_DEFECTO` |
| Favicon | Silueta monocroma | `web/app/icon.svg`, generado |
| Tarjeta OpenGraph de las fichas | El isotipo completo junto al nombre | `lib/seo/ogTarjeta.tsx` (como `<img>` con el SVG en base64: satori no entiende el SVG en línea) |
| Revisión del dibujo | Todas las combinaciones, en claro y en oscuro | `/marca/galeria.html` (estático, generado) |

Fuera del workbench el store no se rehidrata, así que Admin, Ingesta y Explorador pintan el
topo por defecto sin pedir nada al servidor.

## Cómo se elige el tema (`elegir.ts`)

```
anio  ──epocaDeAnio──▶  época ─┐
                               ├─ elegirPieza(HALLAZGOS) → ruina
pais  ──regionDePais──▶ región ─┤─ elegirPieza(GORROS)   → gorro (o ninguno)
                               └─ ESTRATOS_POR_REGION    → paleta de estratos
```

- **El año** (`contexto.ts`, `anioDeContexto`): la cinta manda (`anioVisto`); si no, el
  mapa histórico (`asOf`), el periodo del dato, el año de la elección activa y, al final,
  hoy. Años negativos = a. C., como en el resto de la app.
- **El país** (`paisDeContexto`): el paso `pais` del drill en el mapa mundial (ISO‑3);
  España en su escalera (`ccaa › provincia › municipio › sección › mesa`); el de la elección
  por circunscripciones; y `null` (el mundo) en la raíz del mapa mundial.
- **Una pieza encaja** si su `epocas` incluye la época y su `regiones` incluye la región o
  no tiene `regiones` (genérica). Entre las que encajan: la regional gana a la genérica,
  luego la de mayor `prioridad`, luego el `id` alfabético. Por eso el resultado no depende
  del orden del catálogo. Cada época tiene al menos un hallazgo genérico (lo comprueba un
  test); de gorro se puede quedar sin ninguno.

### Épocas (`epocas.ts`)

| Época | Años |
|---|---|
| `prehistoria` | hasta 801 a. C. |
| `antiguedad` | 800 a. C. – 476 |
| `medieval` | 477 – 1492 |
| `moderna` | 1493 – 1788 |
| `contemporanea` | 1789 – 1945 |
| `actual` | desde 1946 (y sin año) |

Cortes convencionales y europeos; se cambian en la tabla `CORTES` y en ningún otro sitio.

### Regiones (`regiones.ts`)

`iberia` · `mediterraneo` · `europa` · `islas-britanicas` · `americas` · `oriente` ·
`africa` · `mundo`. Son ocho cajones para que la ruina tenga que ver con el sitio, no
geografía seria: una tabla ISO‑3 → región, y lo que no está cae en `mundo`.

### Paletas de estratos

| Clave | De arriba abajo | Regiones |
|---|---|---|
| `tierra` | ocre · teja · tierra oscura | iberia, mediterráneo, américas, mundo |
| `arcilla` | ocre · arcilla · teja · tierra oscura | europa, islas británicas, oriente |
| `arena` | arena · cuero · teja · tierra oscura | áfrica |

La última banda es siempre la tierra oscura: ahí yace la ruina.

## La paleta (`paleta.ts`)

Solo tierras: `topo` #4a3328 · `ocre` #d9a441 · `teja` #c8622a · `cuero` #b08968 ·
`arena` #ddb892 · `hueso` #ece0c4 · `arcilla` #8d8a66 · `hocico` #f0c9a8. Ancla en los
tres tonos del brief con la calidez de la ilustración de referencia.

**No hay teal ni azul a propósito.** El brief prohíbe en la mascota las rampas de datos y
el acento de la interfaz, para que no compita con la coropleta; la capa verdosa de la
ilustración de referencia se sustituyó por `arcilla`. `COLORES_PROHIBIDOS` lo fija y un
test lo comprueba contra la paleta. El catálogo nombra los colores por clave: cambiar la
marca es cambiar esta tabla.

## El dibujo (`svg.ts`)

`svgTopo(tema, opciones)` devuelve el SVG como **cadena**. Es cadena y no JSX para que la
misma función sirva al componente React, al favicon, a la OG y a la galería, y para que
Node la ejecute sin bundler. Caja fija `viewBox 0 -12 160 116`: los 12 de arriba son el
sitio del gorro, para que la proporción no cambie con él.

Tres niveles de detalle: `completo` (≥ 100 px: todas las bandas y guijarros), `compacto`
(la cabecera: sin guijarros y tres bandas como mucho) y `silueta` (favicon: monocromo, sin
estratos). El `<svg>` lleva `data-epoca`, `data-region`, `data-hallazgo`, `data-gorro` y
`data-estratos` para tests y depuración. Sin `titulo` es decorativo (`aria-hidden`); con
él, `role="img"` y `<title>`.

## Añadir una pieza (`catalogo.ts`)

1. Dibújala en su caja local: hallazgos en **40×40** (origen arriba-izquierda; `svg.ts` la
   coloca en el estrato profundo y la gira `giro` grados), gorros en **36×24** con el borde
   inferior (y = 24) apoyado en la coronilla.
2. Añade la entrada: `id` único, `epocas`, `regiones` (o nada: genérica), `prioridad`, y
   los `trazos` como `{ d, relleno?, trazo?, grosor? }` con **claves** de la paleta. Un
   trazo sin color no pasa el test.
3. `pnpm marca` (desde `web/`) regenera `app/icon.svg`, `public/marca/*.svg` y la galería;
   `pnpm test` actualiza los snapshots que cambien con `-u`.
4. Mira `/marca/galeria.html` (o abre `web/public/marca/galeria.html`) en claro y en oscuro.

## Regenerar los activos

```bash
cd web && pnpm marca
```

El script (`scripts/marca/exportar-topo.mts`) corre con Node 22 y `--experimental-strip-types`;
el hook `scripts/marca/registrar.mjs` resuelve los imports relativos sin extensión. Por eso
`lib/marca/topo` no usa el alias `@/` y solo importa en relativo (`lib/core/asOf`).

## Qué no es (todavía)

El brief pide además logotipo (la palabra), versiones monocromas positivo/negativo, icono de
app 512 px, la mascota en cuatro poses y la animación del topo cavando. Nada de eso está
aquí: este sistema cubre el isotipo y sus variantes. Y el nombre sigue siendo el de código.
