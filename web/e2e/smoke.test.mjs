// Smoke test visual: 8 flujos (del 1 al 7 y el 9), capturas y aserciones de ESTRUCTURA (nunca de valores).
// Ejecutar con `pnpm e2e` contra una app en marcha (build de producción). Ver docs/e2e.md.
// Cada flujo corre en el tema o temas de `E2E_TEMA` (oscuro por defecto; `ambos` = claro y oscuro).
// Los flujos 1 y 3 corren además en un móvil (390 × 844) y una tablet (900 × 1200), con las
// reglas del responsive (diseño §8) comprobadas en cada uno.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BASE,
  OUT,
  TEMAS,
  calentar,
  capturar,
  comprobarResponsive,
  comprobarTema,
  esperarMapa,
  esperarQuieta,
  lanzar,
  pagina,
  sinErrores,
  url,
  localizadorLeyenda,
  VENTANAS_RESPONSIVE,
} from "./lib.mjs";

// Escenarios fijados por URL. Los códigos son de la BD de desarrollo (mayo-octubre de 2026):
// si cambian, es el ÚNICO bloque que hay que tocar. Ver `lib/vista/urlVista.ts` (`P`). Desde la fase 3
// (C6a) las provincias se nombran por su clave (`id:N`, su entidad): Madrid es `id:283130`.
const MADRID = "id:283130";
const ESCENARIOS = {
  // El aterrizaje: sin dato, el mundo por países con el mapa político (fase 2, E5).
  inicio: {},
  // El resultado electoral (`d=resultado`, fase 2, E5): sin `d=` la vista es sin dato.
  resultado: { d: "resultado", n: "provincia" },
  dato: { d: "ind:poblacion", n: "provincia" },
  // Un Δ en el mapa (rampa divergente, §4.2): % de votos del PSOE en 2023 frente a 2019 (10N).
  delta: { d: "delta_pct_votos:PSOE:generales-2019-11-10", el: "generales-2023-07-23", n: "provincia" },
  // La franja del Inspector (§6.4): Madrid seleccionada, comparando la población de 2021 con 2020.
  inspector: { d: "ind:poblacion", n: "provincia", t: "2021", sel: MADRID, cmp: "p:2020" },
  provincia: { d: "ind:renta", n: "provincia", panel: "tabla" },
  municipios: { d: "ind:renta", a: `provincia:${MADRID}`, n: "municipio", panel: "tabla" },
  historico: { fr: "openhistoricalmap", as: "1500" },
  // El mapa político mundial de 1914 (§4.2, «Mapa político»): los imperios de OHM con el color
  // de atlas del país que son hoy (el ruso, verde; el otomano, oliva; la III República, azul).
  historico1914: { n: "pais", l: "politico", fr: "openhistoricalmap", as: "1914" },
  // Población 2021 de Eurostat como principal e INE como extra: ambas aportan territorios.
  dosFuentes: {
    d: "ind:poblacion",
    n: "provincia",
    t: "2021",
    ds: "eurostat_dissemination",
    fs: "d:ine_datos_abiertos",
    panel: "tabla",
  },
  explorador: { tipo: "entidad", q: "Madrid" },
  // Las Series del dato activo (§6.6): la población por provincias, en el panel de datos.
  series: { d: "ind:poblacion", n: "provincia", panel: "series" },
  // La lente Gobierno por provincias en un año fijo: ninguna tiene gobierno propio y cada una
  // toma el de su comunidad (heredado, §4.2.4: tinte del color y contorno discontinuo). Sus
  // gobiernos los sirve `gobiernoDePega` (la medida de gobierno de `/api/datos`).
  gobierno: { l: "gobierno", n: "provincia", ae: "2024" },
  // El Inspector electoral (preset «Elecciones»): Madrid en las generales de 2023, con el
  // podio de los tres primeros partidos.
  podio: { d: "resultado", el: "generales-2023-07-23", n: "provincia", sel: MADRID },
};

/**
 * La medida de gobierno de pega para el paso de la lente Gobierno (desde la fase 6, H7, la lente la pide a
 * `/api/datos` con `u=`). La BD de desarrollo puede no tener la 188 de la ingesta: sin ella no hay nada que
 * pintar. Aquí cada unidad pedida recibe un mandato HEREDADO de su comunidad, de dos partidos alternos, que
 * es justo lo que se quiere ver pintado: el tinte y el contorno discontinuo (el mapa, MapLibre y la leyenda
 * son los de verdad). Los colores son datos de un partido, como los que da el proveedor.
 */
async function gobiernoDePega(page) {
  const partido = (id, sigla, color) => ({
    id, nombre: `Partido ${sigla}`, sigla, color, posicion: null, posicionLabel: null, eje: null, bloque: null,
  });
  const partidos = [partido("e2e-a", "A", "#1F8FE2"), partido("e2e-b", "B", "#E30613")];
  await page.route(/\/api\/datos\?/, async (route) => {
    const u = new URL(route.request().url());
    const m = u.searchParams.get("m") ?? "";
    if (!m.includes('"gobierno"')) return route.continue();
    const claves = (u.searchParams.get("u") ?? "").split(",").filter(Boolean);
    const n = claves.length;
    const i = [...Array(n).keys()];
    await route.fulfill({
      json: {
        v: 1,
        periodos: [{ periodo: "2023-07-01", frecuencia: "diaria", fecha: "2023-07-01" }],
        ubicaciones: claves.map((clave, k) => ({ clave, entidad: 100_000 + k, codigo: null, nivel: "provincia" })),
        series: [{
          medida: 0, sourceId: "e2e", serie: null, unidad: null,
          categorias: partidos.map((p) => ({ valor: p.id, etiqueta: p.nombre, sigla: p.sigla, color: p.color, grupo: null })),
        }],
        medidas: [],
        filas: {
          s: i.map(() => 0),
          p: i.map(() => 0),
          v: i.map((k) => k % 2),
          o: Object.fromEntries(i.map((k) => [k, { tipo: "heredado", de: "id:1" }])),
          d: Object.fromEntries(i.map((k) => [k, {
            origen: { id: 1, nombre: "Comunidad de prueba" }, rol: "head_of_government", persona: "Persona de prueba",
            qidPersona: null, partido: partidos[k % 2], motivoPartido: "fechado", desde: "2023-07-01", hasta: null,
            precision: "day", cierto: true, fuenteMandato: "Wikidata", fuentePartido: "Wikidata", licencias: ["CC0-1.0"],
          }])),
        },
      },
    });
  });
}

let browser;
before(async () => {
  browser = await lanzar();
  console.log(`# e2e contra ${BASE}; temas: ${TEMAS.join(", ")}; capturas en ${OUT}`);
  await calentar(browser);
});
after(async () => {
  await browser?.close();
});

/** Abre una vista en un contexto nuevo con el tema (y la ventana) dados y la deja lista. `antes`
 *  prepara la página antes de navegar (p. ej. una respuesta de pega). */
async function abrir(tema, params, { ruta = "/", mapa = true, ventana, antes = null } = {}) {
  const v = await pagina(browser, tema, { ventana });
  if (antes) await antes(v.page);
  await v.page.goto(url(params, ruta));
  if (mapa) await esperarMapa(v.page);
  await comprobarTema(assert, v.page, tema);
  return v;
}

const leyenda = localizadorLeyenda;

/**
 * Flujo 7: la lista del Explorador abre una ficha. Con `ventana` (móvil, §8 regla 5) los filtros
 * van plegados tras «Filtros» y se despliegan a ancho completo.
 */
async function flujoExplorador(tema, ventana) {
  const movil = ventana && ventana.width < 640;
  const inicio = movil ? { tipo: ESCENARIOS.explorador.tipo } : ESCENARIOS.explorador;
  const { page, context, errores } = await abrir(tema, inicio, { ruta: "/explorador", mapa: false, ventana });
  try {
    if (movil) {
      const filtros = page.getByRole("button", { name: /^Filtros/ });
      await filtros.waitFor();
      assert.equal(await filtros.getAttribute("aria-expanded"), "false", "sin filtros, la barra arranca plegada");
      await filtros.click();
      await page.getByLabel("Buscar").waitFor({ state: "visible" });
      await filtros.click();
      // Con un filtro puesto arranca abierta: se está filtrando, que se vea con qué.
      await page.goto(url(ESCENARIOS.explorador, "/explorador"), { waitUntil: "load" });
      await filtros.waitFor();
      assert.equal(await filtros.getAttribute("aria-expanded"), "true", "con filtros, la barra arranca abierta");
    }
    // Dentro de <main>: la marca-menú de la cabecera (AppNav) también lleva `aria-expanded`.
    // En móvil, el botón «Filtros» también: se salta.
    const fila = page.locator("main button[aria-expanded]:not(:has-text('Filtros'))").first();
    await fila.waitFor({ timeout: 60_000 });
    await fila.click();
    const titulo = page.getByRole("heading", { level: 2 }).first();
    await titulo.waitFor();
    assert.ok((await titulo.innerText()).trim().length > 0, "la ficha no tiene título");
    await capturar(page, "7-explorador", tema, ventana?.sufijo);
    if (ventana) await comprobarResponsive(assert, page, { soloPagina: true });
    sinErrores(assert, errores);
  } finally {
    await context.close();
  }
}

/**
 * Acerca el mapa mundial a Europa para la captura, con el teclado de MapLibre (modo Desplazar):
 * con el lienzo enfocado, «=» acerca un nivel sobre el centro y cada flecha mueve 100 px. Desde
 * el encuadre mundial a 1440 × 900, dos niveles y `arriba` pasos al norte (y uno al este) dejan
 * Europa en el centro: CGAZ incluye la Antártida y su mundo queda más al sur que el de OHM. Es
 * solo para mirar los colores de cerca: no se afirma nada sobre la cámara. (Arrastrar con el
 * ratón no movía el mapa en el e2e.) Al final el lienzo pierde el foco, para que la captura no
 * lleve su anillo.
 */
async function ampliarEuropa(page, { arriba }) {
  await esperarQuieta(page, "mundo");
  const lienzo = page.locator('[data-mapa="principal"] canvas.maplibregl-canvas');
  await lienzo.focus();
  const teclas = ["Equal", "Equal", "ArrowRight", ...Array.from({ length: arriba }, () => "ArrowUp")];
  for (const tecla of teclas) {
    await page.keyboard.press(tecla);
    await esperarQuieta(page, "europa");
  }
  await lienzo.evaluate((el) => el.blur());
}

// Tope de cada flujo. El `--test-timeout` de `pnpm e2e` cubre el FICHERO entero (node:test lo
// envuelve en un test), que con `E2E_TEMA=ambos` son 22 flujos; cada flujo tiene 7 min: el 2 encadena
// ya varios pasos (Δ, teclado, Inspector, Series, gobierno, podio) y ronda los 4 en un servidor de un núcleo.
const POR_FLUJO = { timeout: 420_000 };

/** Lo que separa dos cajas (0 si se tocan o se solapan): el mayor de los dos huecos. */
const hueco = (a, b) =>
  Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width), a.y - (b.y + b.height), b.y - (a.y + a.height));

/** Dónde se ancla cada paso del onboarding, por el `data-ancla` que pinta. */
const ANCLAS_ONBOARDING = {
  ficha: (p) => p.locator('[data-ficha="dato"]'),
  asa: (p) => p.locator('#cinta [role="slider"]'),
  procedencia: (p) => p.locator('[data-testid="inspector-franja"] [data-disparador-procedencia]'),
  franja: (p) => p.getByTestId("inspector-franja"),
  panel: (p) => p.getByRole("complementary", { name: "Panel de datos" }),
};

/**
 * Onboarding (§6.3). Arranca cerrado, así que no tapa nada de lo que afirman los flujos; lo abre
 * ⋯ › Ayuda (con el menú ya abierto, o abriéndolo). Son tres pasos anclados a la interfaz de verdad
 * (la ficha Dato, el asa de la cinta y el Inspector) en un diálogo NO modal, pegado a su ancla y
 * dentro de la pantalla. Esc lo cierra y devuelve el foco al ⋯. Con `ventana` solo se mira el paso 1.
 */
async function recorrerOnboarding(page, tema, ventana) {
  const mas = page.getByRole("button", { name: "Más opciones" });
  if (!(await page.getByRole("menu").isVisible())) await mas.click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Ayuda / cómo empezar" }).click();
  const paso = page.getByTestId("onboarding");
  const dialogo = page.getByRole("dialog").filter({ has: paso });
  const esperados = ventana
    ? [["dato", ["ficha"], "1c-onboarding"]]
    : [
        ["dato", ["ficha"], "1c-onboarding"],
        ["cinta", ["asa"], "1d-onboarding-cinta"],
        // Sin ubicación elegida no hay cifra: el paso se ancla al Inspector y dice qué hacer.
        ["cifra", ["procedencia", "franja", "panel"], "1e-onboarding-cifra"],
      ];
  for (const [i, [id, anclas, captura]] of esperados.entries()) {
    if (i > 0) await dialogo.getByRole("button", { name: "Siguiente" }).click();
    await page.locator(`[data-testid="onboarding"][data-paso="${id}"]`).waitFor();
    assert.equal(await dialogo.getAttribute("aria-modal"), null, "el onboarding no debe ser modal");
    assert.ok(await dialogo.getByRole("button", { name: "Ya sé usarlo" }).isVisible(), `paso ${id}: sin «Ya sé usarlo»`);
    const ancla = await paso.getAttribute("data-ancla");
    assert.ok(anclas.includes(ancla), `paso ${id}: anclado a «${ancla}», se esperaba ${anclas.join(" o ")}`);
    await capturar(page, captura, tema, ventana?.sufijo);
    const [ca, cd, vista] = [await ANCLAS_ONBOARDING[ancla](page).boundingBox(), await dialogo.boundingBox(), page.viewportSize()];
    assert.ok(ca && cd, `paso ${id}: sin caja del ancla o del diálogo`);
    assert.ok(hueco(ca, cd) < 40, `paso ${id}: el diálogo no sale junto a su ancla`);
    assert.ok(cd.x >= 0 && cd.y >= 0 && cd.x + cd.width <= vista.width && cd.y + cd.height <= vista.height, `paso ${id}: el diálogo se sale de la pantalla`);
  }
  // Esc con el foco dentro (en el paso 1 lo pone el propio diálogo al abrirse; después, «Siguiente»).
  await page.waitForFunction(() => !!document.activeElement?.closest('[data-testid="onboarding"]'));
  await page.keyboard.press("Escape");
  await paso.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Más opciones");
}

/**
 * Flujo 1 en una ventana de `VENTANAS_RESPONSIVE`: lo mismo que el de escritorio, con las reglas
 * del responsive y la captura con su ancho en el nombre. Va aparte del de escritorio, que hace
 * más cosas (y otros PR le añaden pasos que en móvil no aplican: el rail no existe).
 */
async function flujoCargaResponsive(tema, ventana) {
  const { page, context, errores } = await abrir(tema, ESCENARIOS.inicio, { ventana });
  try {
    await page.locator("canvas").first().waitFor({ state: "visible" });
    assert.ok((await leyenda(page).innerText()).trim().length > 0, "la leyenda está vacía");
    await capturar(page, "1-carga", tema, ventana.sufijo);
    await comprobarResponsive(assert, page, { vistaDividida: true });
    if (ventana.width < 640) {
      // En móvil la disposición del lienzo y Exportar viven en el ⋯ (§8).
      await page.getByRole("button", { name: "Más opciones" }).click();
      const menu = page.getByRole("menu");
      assert.equal(await menu.getByRole("menuitemradio", { name: "Mapa y datos" }).getAttribute("aria-checked"), "true");
      await menu.getByRole("menuitem", { name: "Exportar esta vista" }).waitFor();
      await capturar(page, "1b-menu", tema, ventana.sufijo);
      await comprobarResponsive(assert, page);
      // Desde el mismo ⋯: el paso 1 del onboarding, anclado a la ficha Dato del carrusel.
      await recorrerOnboarding(page, tema, ventana);
      // La leyenda plegada en la BottomBar se despliega como hoja sobre el lienzo (§8).
      await page.getByTestId("leyenda-movil").click();
      const hoja = page.getByRole("region", { name: "Leyenda del mapa" });
      await hoja.waitFor();
      assert.ok((await hoja.innerText()).trim().length > 0, "la hoja de la leyenda está vacía");
      await capturar(page, "1c-leyenda", tema, ventana.sufijo);
      await page.keyboard.press("Escape");
      await hoja.waitFor({ state: "detached" });
      // El ⚙ «Opciones del mapa» reúne los chips que en móvil no caben.
      await page.getByRole("button", { name: "Opciones del mapa" }).click();
      const opciones = page.getByRole("menu", { name: "Opciones del mapa" });
      await opciones.getByRole("menuitemcheckbox", { name: /Navegación por zoom/ }).waitFor();
      await opciones.getByRole("menuitemradio", { name: "Áreas" }).waitFor();
      await capturar(page, "1d-opciones-mapa", tema, ventana.sufijo);
      await page.keyboard.press("Escape");
    }
    sinErrores(assert, errores);
  } finally {
    await context.close();
  }
}

/** Flujo 3, como el 1: con `ventana`, en ese tamaño y con las reglas del responsive. */
async function flujoDrill(tema, ventana) {
  const paso1 = await abrir(tema, ESCENARIOS.provincia, { ventana });
  try {
    await paso1.page.getByRole("table").waitFor();
    await paso1.page.getByRole("row").nth(1).waitFor();
    assert.ok((await paso1.page.getByRole("row").count()) > 2, "la Tabla de provincias no tiene filas");
    await capturar(paso1.page, "3a-provincias", tema, ventana?.sufijo);
    if (ventana) {
      await comprobarResponsive(assert, paso1.page, { vistaDividida: true });
      // La hoja de datos (§8): ⌃ la amplía a «solo datos» (el panel ocupa el lienzo) y ⌄ la
      // devuelve; plegarla deja la tira de pestañas bajo el mapa.
      await paso1.page.getByRole("button", { name: "Ampliar el panel de datos" }).click();
      const panel = paso1.page.locator('aside[aria-label="Panel de datos"]');
      await paso1.page.waitForFunction(() => !document.querySelector("#lienzo")?.getClientRects().length);
      const caja = await panel.boundingBox();
      // Ocupa todo el lienzo: la ventana menos el rail, que sigue a partir de `md` y no baja a móvil (§8).
      const rail = await paso1.page.evaluate(
        () => document.querySelector('nav[aria-label="Secciones de análisis"]')?.getBoundingClientRect().width ?? 0,
      );
      const ancho = ventana.width - rail;
      assert.ok(caja && caja.width >= ancho - 1, `en «solo datos» el panel no ocupa el ancho: ${JSON.stringify(caja)}`);
      await paso1.page.getByRole("button", { name: "Reducir el panel de datos" }).click();
      await comprobarResponsive(assert, paso1.page, { vistaDividida: true });
      await paso1.page.getByRole("button", { name: "Plegar el panel de datos" }).click();
      await paso1.page.getByRole("group", { name: "Pestañas del panel de datos" }).waitFor();
      assert.equal(await panel.count(), 0, "plegada, la hoja no deja panel");
      await paso1.page.getByRole("group", { name: "Pestañas del panel de datos" }).getByRole("button", { name: /Tabla/ }).click();
      await panel.waitFor();
      await comprobarResponsive(assert, paso1.page, { vistaDividida: true });
    }
    sinErrores(assert, paso1.errores);
  } finally {
    await paso1.context.close();
  }

  const { page, context, errores } = await abrir(tema, ESCENARIOS.municipios, { ventana });
  try {
    await page.getByRole("table").waitFor();
    await page.getByRole("row").nth(1).waitFor();
    // Se cuentan las filas con la vista quieta: recién aparecida, la Tabla aún carga y la lista
    // virtualizada no ha medido sus filas, y un `antes` inflado no se recupera al vaciar el filtro.
    await esperarQuieta(page, `3b-${tema}${ventana ? `-${ventana.sufijo}` : ""}`);
    const filas = page.getByRole("row");
    const antes = await filas.count();
    assert.ok(antes > 3, "la Tabla de municipios no tiene filas");
    // Filtra por el nombre de una fila cualquiera (sin fijar nombres): quedan menos filas
    // y la que se buscó sigue ahí.
    // La celda del nombre, no la fila entera: la primera celda es el ranking («#»).
    const buscado = ((await filas.nth(3).getByRole("cell").nth(1).innerText()).split("\n")[0] ?? "").trim();
    assert.ok(buscado.length > 1, "no se pudo leer el nombre de una fila");
    const filtro = page.getByRole("searchbox", { name: "Filtrar filas" });
    await filtro.fill(buscado);
    await page.waitForFunction(
      (n) => document.querySelectorAll('[role="table"] [role="row"]').length < n,
      antes,
    );
    await page.getByRole("row").filter({ hasText: buscado }).first().waitFor();
    await filtro.fill("");
    await page.waitForFunction(
      (n) => document.querySelectorAll('[role="table"] [role="row"]').length >= n,
      antes,
    );
    await capturar(page, "3b-municipios", tema, ventana?.sufijo);
    if (ventana) await comprobarResponsive(assert, page, { vistaDividida: true });
    sinErrores(assert, errores);
  } finally {
    await context.close();
  }
}

for (const tema of TEMAS) {
  describe(`smoke visual [${tema}]`, () => {
    /** El nombre del test lleva el tema: con `ambos` cada flujo sale dos veces. */
    const conTema = (titulo) => `${titulo} [${tema}]`;

    it(conTema("1. carga de / : lienzo y leyenda"), POR_FLUJO, async () => {
      const { page, context, errores } = await abrir(tema, ESCENARIOS.inicio);
      try {
        await page.locator("canvas").first().waitFor({ state: "visible" });
        assert.ok((await leyenda(page).innerText()).trim().length > 0, "la leyenda está vacía");
        await capturar(page, "1-carga", tema);
        // El rail de cinco secciones (§3.4): Grupos acaba en el bloque «Unidades del
        // escenario» (fusionar y reasignar), que fue la sección «Funcionalidades».
        const rail = page.getByRole("navigation", { name: "Secciones de análisis" });
        assert.equal(await rail.getByRole("button").count(), 5, "el rail no tiene cinco secciones");
        await rail.getByRole("button", { name: "Grupos" }).click();
        const unidades = page.getByRole("region", { name: "Unidades del escenario" });
        await unidades.scrollIntoViewIfNeeded();
        await unidades.waitFor({ state: "visible" });
        await capturar(page, "1b-grupos", tema);
        await recorrerOnboarding(page, tema);
        // Reparto (§6.7) y Escenarios (§6.8), los paneles del PR 26 en los dos temas: la
        // pestaña Reparto pinta el hemiciclo y la lista de escaños; la sección Escenarios, el
        // árbol local con «Real». Estructura, no valores. El aterrizaje es sin dato (fase 2,
        // E5): Reparto es del resultado electoral, que se abre por su enlace.
        await page.goto(url(ESCENARIOS.resultado));
        await esperarMapa(page);
        const panel = page.locator('aside[aria-label="Panel de datos"]');
        await panel.getByRole("group", { name: "Ubicación" }).getByRole("button", { name: "Reparto", exact: true }).click();
        await panel.getByRole("img", { name: /escaños?:/ }).waitFor({ state: "visible", timeout: 60_000 });
        assert.ok((await panel.getByRole("listitem").count()) > 0, "Reparto no lista los escaños por partido");
        await capturar(page, "1c-reparto", tema);
        await rail.getByRole("button", { name: "Escenarios" }).click();
        await page.getByRole("button", { name: "Real", exact: true }).waitFor({ state: "visible" });
        await page.getByRole("button", { name: /^\+ Nueva (simulación|escenario)$/ }).waitFor({ state: "visible" });
        await capturar(page, "1d-escenarios", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("2. cambiar de dato: la leyenda nombra el dato y pinta clases o rampa; un Δ, la divergente; sus Series, una figura; la lente Gobierno, lo heredado"), POR_FLUJO, async () => {
      const paso1 = await abrir(tema, ESCENARIOS.dato);
      try {
        const l = leyenda(paso1.page);
        await l.getByText(/poblaci[oó]n/i).first().waitFor();
        const clases = await l.getByTestId("leyenda-clases").count();
        // La rampa (§4.2) lleva en cifras los extremos de su escala y la mediana; con valores
        // fuera de la escala robusta, los extremos dicen «menor que» / «mayor que», no «mín» / «máx».
        if (clases === 0) await l.getByTestId("leyenda-rampa").getByText("mediana").waitFor();
        const rampa = await l.getByTestId("leyenda-rampa").count();
        assert.ok(clases > 0 || rampa > 0, "ni clases ni rampa en la leyenda");
        await capturar(paso1.page, "2-dato", tema);

        // Modo «Ubicaciones» (§9.3, punto 2): con el lienzo enfocado, Enter entra y las flechas
        // saltan de ubicación; cada salto lo dice la región `status` del lienzo («…, 3 de 52 en
        // el orden actual»). Estructura, no valores: a qué ubicación lleve cada flecha da igual,
        // y contra un borde lo que se dice es que no hay ninguna en esa dirección.
        const p = paso1.page;
        const avisos = () =>
          p.evaluate(() => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent ?? "").join("\n"));
        await p.locator('[data-mapa="principal"] canvas.maplibregl-canvas').focus();
        await p.keyboard.press("Enter");
        await p
          .locator('[role="status"]')
          .filter({ hasText: /^Modo Ubicaciones.*\d+ de \d+ en el orden actual/ })
          .waitFor({ state: "attached" });
        for (const flecha of ["ArrowUp", "ArrowRight"]) {
          const antes = await avisos();
          await p.keyboard.press(flecha);
          await p.waitForFunction(
            (a) => [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent ?? "").join("\n") !== a,
            antes,
          );
          assert.match(await avisos(), /\d+ de \d+ en el orden actual|No hay ninguna ubicación/, `${flecha} no anunció nada`);
        }
        await capturar(p, "2c-teclado", tema);
        await p.keyboard.press("Escape");
        await p.locator('[role="status"]').filter({ hasText: /^Modo desplazar/ }).waitFor({ state: "attached" });
        sinErrores(assert, paso1.errores);
      } finally {
        await paso1.context.close();
      }

      // Un Δ: la rampa divergente, con el centro escrito y un extremo con signo a cada lado
      // (los extremos solo salen cuando hay valores, así que también dicen que la otra
      // elección se cargó).
      const { page, context, errores } = await abrir(tema, ESCENARIOS.delta);
      try {
        const div = leyenda(page).getByTestId("leyenda-divergente");
        await div.getByText("0 = sin cambio").waitFor();
        await div.getByTestId("leyenda-divergente-extremo").nth(1).waitFor();
        assert.equal(await div.getByTestId("leyenda-divergente-extremo").count(), 2, "la rampa divergente no tiene sus dos extremos");
        assert.equal(await leyenda(page).getByTestId("leyenda-rampa").count(), 0, "un Δ no se pinta con la rampa secuencial");
        await capturar(page, "2b-delta", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }

      // La franja de la cifra principal del Inspector con una ubicación seleccionada: la cifra,
      // su puesto entre las del mapa con la mini-rampa y la Δ frente al periodo comparado.
      const ins = await abrir(tema, ESCENARIOS.inspector);
      try {
        const franja = ins.page.getByTestId("inspector-franja");
        await franja.getByTestId("franja-cifra").waitFor();
        await franja.getByTestId("franja-rango").waitFor();
        await franja.getByTestId("franja-delta").waitFor();
        assert.match(await franja.getByTestId("franja-rango").innerText(), /\d+\.º de \d+/, "el rango no dice el puesto");
        assert.match(await franja.getByTestId("franja-delta").innerText(), /vs 2020/, "la Δ no nombra su referencia");
        await capturar(ins.page, "2c-inspector", tema);
        sinErrores(assert, ins.errores);
      } finally {
        await ins.context.close();
      }

      // Las Series del mismo dato (§9.2): el gráfico es una `figure` con el resumen generado en su
      // `figcaption`, y una sola marca en el orden de Tab que las flechas mueven (foco itinerante).
      // La figura solo aparece cuando hay datos que dibujar.
      const ser = await abrir(tema, ESCENARIOS.series);
      try {
        const figura = ser.page.locator("figure:has(> figcaption)").first();
        await figura.waitFor({ timeout: 60_000 });
        await figura.locator("svg").first().waitFor();
        const resumen = ((await figura.locator("figcaption").textContent()) ?? "").trim();
        assert.ok(resumen.length > 0, "la figcaption del gráfico está vacía");
        const paradas = figura.locator('[data-marca][tabindex="0"]');
        assert.equal(await paradas.count(), 1, "el gráfico no tiene exactamente una parada de Tab");
        const antes = await paradas.getAttribute("data-marca");
        // ← si la parada tiene un punto anterior en su serie (el periodo activo suele ser el
        // último); si no, →. Qué punto sea da igual: se afirma que el foco se mueve.
        const marcas = await figura.locator("[data-marca]").evaluateAll((els) => els.map((e) => e.getAttribute("data-marca")));
        const serieDe = (m) => (m ?? "").split(":")[0];
        const anterior = marcas[marcas.indexOf(antes) - 1];
        await paradas.focus();
        await ser.page.keyboard.press(anterior && serieDe(anterior) === serieDe(antes) ? "ArrowLeft" : "ArrowRight");
        await ser.page.waitForFunction((a) => {
          const m = document.activeElement?.getAttribute("data-marca");
          return !!m && m !== a;
        }, antes);
        assert.equal(await paradas.count(), 1, "tras la flecha no queda una sola parada de Tab");
        await capturar(ser.page, "2d-series", tema);
        sinErrores(assert, ser.errores);
      } finally {
        await ser.context.close();
      }

      // La lente Gobierno con unidades que heredan el gobierno de la superior: la leyenda tiene
      // su entrada «heredado» y su muestra es el contorno discontinuo, no la trama de puntos
      // (que es la de la 2.ª fuente). Estructura, no valores: qué partidos salgan da igual.
      const gob = await abrir(tema, ESCENARIOS.gobierno, { antes: gobiernoDePega });
      try {
        const lg = leyenda(gob.page).getByTestId("leyenda-categorica");
        await lg.waitFor();
        const heredado = lg.getByTestId("leyenda-categorica-heredado");
        await heredado.waitFor({ timeout: 60_000 });
        assert.equal(await heredado.locator("svg rect[stroke-dasharray]").count(), 1, "la muestra de lo heredado no es discontinua");
        assert.equal(await heredado.locator("svg circle").count(), 0, "lo heredado se marca con puntos");
        await capturar(gob.page, "2e-gobierno", tema);
        sinErrores(assert, gob.errores);
      } finally {
        await gob.context.close();
      }

      // El podio del Inspector electoral (PR 28): las tres medallas llevan el puesto ESCRITO,
      // no solo su color (oro --cat-4, plata --fg-subtle y bronce --cat-2).
      const pod = await abrir(tema, ESCENARIOS.podio);
      try {
        const panel = pod.page.locator('aside[aria-label="Panel de datos"]');
        const medallas = ["1º", "2º", "3º"].map((titulo) => panel.getByTitle(titulo, { exact: true }));
        await medallas[0].waitFor({ timeout: 60_000 });
        for (const [i, medalla] of medallas.entries()) {
          assert.equal((await medalla.innerText()).trim(), String(i + 1), `la medalla ${i + 1}.ª no escribe su puesto`);
        }
        await medallas[0].scrollIntoViewIfNeeded();
        await capturar(pod.page, "2e-podio", tema);
        sinErrores(assert, pod.errores);
      } finally {
        await pod.context.close();
      }
    });

    it(conTema("3. drill: provincias y municipios en la Tabla, con filtro"), POR_FLUJO, () => flujoDrill(tema));

    it(conTema("4. histórico en 1500 con lindes de OHM"), POR_FLUJO, async (t) => {
      const { page, context, errores, ohmCaido } = await abrir(tema, ESCENARIOS.historico);
      try {
        const l = leyenda(page);
        try {
          await l.getByText(/Lindes de 1500/).waitFor({ timeout: 45_000 });
        } catch (e) {
          // Solo se salta si falló un host EXTERNO de OpenHistoricalMap; un 5xx de /api/* propio falla.
          if (ohmCaido.length > 0 && errores.length === 0) return t.skip(`OHM no responde: ${ohmCaido[0]}`);
          throw e;
        }
        // La incidencia 51: en 1500 no hay partidos; la leyenda es la del mapa político.
        assert.doesNotMatch(await l.innerText(), /Partido ganador/, "la leyenda histórica no debe ser electoral");
        await l.getByTestId("leyenda-politico").waitFor();
        const anio = page.getByRole("spinbutton", { name: "Ir al año" });
        assert.equal(await anio.inputValue(), "1500");
        await capturar(page, "4-historico", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("5. dos fuentes: leyenda con dos entradas y marca «de <fuente>» en la Tabla"), POR_FLUJO, async () => {
      const { page, context, errores } = await abrir(tema, ESCENARIOS.dosFuentes);
      try {
        const fuentes = page.getByTestId("leyenda-fuentes");
        await fuentes.waitFor();
        // Cada entrada lleva un BotonFuenteDato («ⓘ»): hay una por fuente.
        assert.ok((await fuentes.getByRole("button").count()) >= 2, "la leyenda no lista dos fuentes");
        await page.getByRole("table").waitFor();
        await page.getByRole("row").nth(1).waitFor();
        await page.locator('[role="table"] [aria-label^="de "]').first().waitFor({ state: "attached" });
        await capturar(page, "5-dos-fuentes", tema);
        // BadgeProcedencia de la cabecera (§5.1): Enter abre su ficha pegada al ⓘ y dentro de
        // la pantalla; Esc la cierra y devuelve el foco al ⓘ.
        const badge = page.getByRole("columnheader").getByRole("button", { name: /^Procedencia de / }).first();
        await badge.focus();
        await page.keyboard.press("Enter");
        const ficha = page.locator('[role="dialog"]:has([data-testid="ficha-procedencia"])');
        await ficha.getByText(/Licencia|No hay fuente/).first().waitFor({ timeout: 60_000 });
        const [cb, cf, vista] = [await badge.boundingBox(), await ficha.boundingBox(), page.viewportSize()];
        assert.ok(cb && cf && vista, "sin caja del ⓘ o de su ficha");
        const pegada = Math.abs(cf.y - (cb.y + cb.height)) < 40 || Math.abs(cb.y - (cf.y + cf.height)) < 40;
        assert.ok(pegada && cf.x <= cb.x + cb.width && cf.x + cf.width >= cb.x, "la ficha no sale junto a su ⓘ");
        assert.ok(cf.x >= 0 && cf.y >= 0 && cf.x + cf.width <= vista.width && cf.y + cf.height <= vista.height, "la ficha se sale de la pantalla");
        await capturar(page, "5b-procedencia", tema);
        await page.keyboard.press("Escape");
        await ficha.waitFor({ state: "detached" });
        assert.ok(await badge.evaluate((el) => el === document.activeElement), "Esc no devuelve el foco al ⓘ");
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("6. compartir: el enlace reabierto en otro contexto da la misma vista"), POR_FLUJO, async () => {
      const a = await abrir(tema, ESCENARIOS.dosFuentes);
      let enlace;
      let leyendaA;
      try {
        // La leyenda se lee con la vista quieta: recién «lista» puede llevar aún los códigos crudos.
        await esperarQuieta(a.page, `6a-${tema}`);
        leyendaA = await leyenda(a.page).innerText();
        // El botón 🔗 ya no está en la cabecera: el enlace que copiaba es la URL de la barra.
        enlace = a.page.url();
        assert.ok(enlace.startsWith("http"), `enlace raro: ${enlace}`);
        sinErrores(assert, a.errores);
      } finally {
        await a.context.close();
      }

      const b = await pagina(browser, tema); // contexto nuevo: solo el tema en localStorage
      try {
        // El enlace lleva el origen que ve el navegador; se reabre contra el mismo.
        const u = new URL(enlace);
        await b.page.goto(`${BASE}${u.pathname}${u.search}`);
        await esperarMapa(b.page);
        await comprobarTema(assert, b.page, tema);
        await esperarQuieta(b.page, `6b-${tema}`);
        const norm = (s) => [...new URLSearchParams(s)].sort(([x], [y]) => x.localeCompare(y)).join("&");
        // El botón 🔗 ya no está en la cabecera: el enlace que copiaba es la URL de la barra.
        const enlaceB = b.page.url();
        assert.equal(norm(new URL(enlaceB).search), norm(u.search), "los parámetros no coinciden");
        assert.equal(await leyenda(b.page).innerText(), leyendaA, "la leyenda no es la misma");
        await capturar(b.page, "6-compartir", tema);
        sinErrores(assert, b.errores);
      } finally {
        await b.context.close();
      }
    });

    it(conTema("7. explorador: la primera fila abre una ficha con título"), POR_FLUJO, () => flujoExplorador(tema));


    // El flujo 9 va en dos tests (hoy / 1914): juntos rondaban los 400 s y rozaban el tope de 7 min
    // de `POR_FLUJO` en un servidor cargado (uno se pasó). Cada uno carga su mapa en un contexto nuevo.
    it(conTema("9. mapa político: Europa ampliada hoy, con los colores de atlas"), POR_FLUJO, async () => {
      // Hoy (CGAZ): Francia azul, España amarilla, Rusia verde, Alemania gris, de cerca.
      const { page, context, errores } = await abrir(tema, ESCENARIOS.inicio);
      try {
        const l = leyenda(page);
        await l.getByTestId("leyenda-politico").getByText(/color de atlas/).waitFor();
        await ampliarEuropa(page, { arriba: 5 });
        await capturar(page, "9a-politico-europa", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("9b. mapa político en 1914: el mundo y Europa ampliada, con los colores de atlas"), POR_FLUJO, async (t) => {
      // 1914 (OHM): el mundo entero y Europa de cerca.
      const { page, context, errores, ohmCaido } = await abrir(tema, ESCENARIOS.historico1914);
      try {
        const l = leyenda(page);
        try {
          await l.getByText(/Lindes de 1914/).waitFor({ timeout: 45_000 });
        } catch (e) {
          if (ohmCaido.length > 0 && errores.length === 0) return t.skip(`OHM no responde: ${ohmCaido[0]}`);
          throw e;
        }
        await l.getByTestId("leyenda-politico").getByText(/color de atlas/).waitFor();
        await capturar(page, "9b-politico-1914", tema);
        await ampliarEuropa(page, { arriba: 4 });
        await capturar(page, "9c-politico-1914-europa", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    // Responsive (§8): los flujos 1 y 3 en un móvil y una tablet, al final para que los de
    // siempre corran igual que antes.
    for (const ventana of VENTANAS_RESPONSIVE) {
      const tam = `${ventana.width}×${ventana.height}`;
      it(conTema(`1. carga de / : lienzo y leyenda · ${tam}`), POR_FLUJO, () => flujoCargaResponsive(tema, ventana));
      it(conTema(`3. drill: provincias y municipios en la Tabla, con filtro · ${tam}`), POR_FLUJO, () =>
        flujoDrill(tema, ventana),
      );
      if (ventana.width < 640) {
        it(conTema(`7. explorador: filtros plegados y una ficha · ${tam}`), POR_FLUJO, () => flujoExplorador(tema, ventana));
      }
    }
  });
}
