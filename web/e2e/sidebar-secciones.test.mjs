// Flujo 8 · `sidebar-secciones`: abre una a una las secciones del rail del workbench (§3.4) y
// captura cada panel en cada tema, para revisar a ojo su paleta y su tipografía (PRs 24–28, D5).
// Como el smoke test, solo afirma ESTRUCTURA: el rail tiene cinco secciones, cada botón abre la
// suya y el panel abierto lleva su título arriba. Corre con `pnpm e2e`, en su propio proceso y
// navegador, uno tras otro con `smoke.test.mjs`. Ver docs/e2e.md.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BASE,
  OUT,
  TEMAS,
  calentar,
  capturar,
  comprobarTema,
  esperarMapa,
  lanzar,
  pagina,
  sinErrores,
  url,
} from "./lib.mjs";

// Un dato con ubicaciones: la población por provincias (`ESCENARIOS.dato` del smoke test; si
// cambian los códigos de la BD, se cambia en los dos). Con él Consultas tiene coincidencias que
// enseñar y el clasificador se llama «Clases».
const ESCENARIO = { d: "ind:poblacion", n: "provincia" };

const POR_FLUJO = { timeout: 300_000 };

let browser;
before(async () => {
  browser = await lanzar();
  console.log(`# sidebar-secciones contra ${BASE}; temas: ${TEMAS.join(", ")}; capturas en ${OUT}`);
  await calentar(browser);
});
after(async () => {
  await browser?.close();
});

/** «Datos activos» → `datos-activos`, para el nombre de la captura. */
const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * En Consultas, una consulta nueva con una condición y resaltada en el mapa: así salen el editor
 * (NOT, operador, valor), los selectores segmentados, los botones de acción con la lente puesta y
 * la tabla de coincidencias, que es lo que tiene paleta. Sin consulta solo hay un estado vacío.
 */
async function prepararConsultas(panel) {
  await panel.getByRole("button", { name: "+ Nueva" }).click();
  await panel.getByRole("button", { name: "+ Añadir condición" }).click();
  await panel.getByRole("button", { name: "NOT" }).waitFor();
  await panel.getByText(/\d+ territorios coinciden/).waitFor();
  await panel.getByRole("button", { name: "Resaltar en mapa" }).click();
  await panel.getByRole("button", { name: "Desactivar lente" }).waitFor();
}

/**
 * En Grupos, después de la captura del panel vacío (la que se compara con la base), dos más: un
 * grupo con ubicaciones (dos, con el teclado en el modo «Ubicaciones» del mapa, y la lista de
 * ámbitos de la BD abierta) y la fusión de ese grupo, que baja a «Unidades del escenario». Así salen el
 * chip pulsado, los botones de acción, la lista de ubicaciones con sus cifras y el chip de la
 * fusión con su desglose (PR 25). La BD solo se lee: la fusión vive en el escenario de la página.
 */
async function capturarGrupos(page, panel, base, tema) {
  // Con la sección abierta el mapa encoge y la navegación por zoom pasa a comunidades; una
  // fusión es de ubicaciones del nivel que se mira, las provincias: se apaga para quedarse en él.
  // Por evento: con la sección y el panel abiertos, a 1440 px la cinta tapa ese botón.
  const zoom = page.getByTestId("navegacion-zoom");
  if ((await zoom.getAttribute("aria-pressed")) === "true") await zoom.dispatchEvent("click");
  await page.waitForTimeout(1500);
  // `U` entra en el modo, y `Espacio` alterna la ubicación en el grupo activo (lo crea si no hay).
  await page.locator("canvas").first().focus();
  await page.keyboard.press("u");
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await panel.getByText(/^Ubicaciones de .+ \(\d+\)$/).waitFor();
  await panel.getByTitle("Ámbitos guardados en la base de datos").click();
  await panel.getByText("Ámbitos guardados en BD", { exact: true }).waitFor();
  await capturar(page, `${base}-grupo`, tema);
  await panel.getByRole("button", { name: "⧉ Fusionar" }).click();
  await panel.getByRole("button", { name: /^Deshacer / }).waitFor();
  await capturar(page, `${base}-unidades`, tema);
}

/**
 * En Datos activos, después de `8a-datos-activos` (la parte de arriba del panel, como en la base),
 * baja hasta «Métricas»: el constructor (MetricPicker, nombre y Guardar) y, debajo, «Cómo se
 * colorea el mapa». No guarda nada: una métrica guardada iría a la BD (PR 27).
 */
async function capturarMetricas(page, panel, base, tema) {
  const titulo = panel.getByRole("heading", { name: "Métricas", exact: true });
  await titulo.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await panel.getByPlaceholder("Nombre de la métrica…").waitFor();
  await capturar(page, `${base}-metricas`, tema);
}

/**
 * En Clases, después de `8d-clases` (sin clasificación, como en la base), crea una («+ Nueva»,
 * con los tramos generados de los valores que se ven), que nace aplicada al mapa: así salen los
 * campos, las acciones, el conmutador pulsado y el color de cada clase, que es el de su paso en
 * la rampa (PR 7). Después la quita del mapa, para que Escenarios se vea como antes. Vive en el
 * escenario de la página: la BD no se toca (PR 27).
 */
async function capturarClases(page, panel, base, tema) {
  await panel.getByText("cargando valores…").waitFor({ state: "hidden" });
  await panel.getByRole("button", { name: "+ Nueva" }).click();
  await panel.getByRole("button", { name: "→ Grupos de selección" }).waitFor();
  await panel.getByRole("button", { name: "● En el mapa" }).waitFor();
  await capturar(page, `${base}-clasificacion`, tema);
  await panel.getByRole("button", { name: "● En el mapa" }).click();
  await panel.getByRole("button", { name: "Aplicar al mapa" }).waitFor();
}

for (const tema of TEMAS) {
  describe(`sidebar-secciones [${tema}]`, () => {
    it(`8. sidebar-secciones: cada sección del rail abre su panel con su título [${tema}]`, POR_FLUJO, async () => {
      const { page, context, errores } = await pagina(browser, tema);
      try {
        await page.goto(url(ESCENARIO));
        await esperarMapa(page);
        await comprobarTema(assert, page, tema);

        const rail = page.getByRole("navigation", { name: "Secciones de análisis" });
        const botones = rail.getByRole("button");
        assert.equal(await botones.count(), 5, "el rail no tiene cinco secciones");
        // Los nombres se leen del rail (dependen del dominio: «Bloques» o «Clases»).
        const nombres = await botones.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") ?? ""));
        // El panel de la sección abierta: la `section` con el botón de plegar.
        const panel = page.locator("section").filter({ has: page.getByRole("button", { name: "Plegar sidebar" }) });

        for (const [i, nombre] of nombres.entries()) {
          assert.ok(nombre.trim(), `la sección ${i + 1} del rail no tiene nombre`);
          await rail.getByRole("button", { name: nombre, exact: true }).click();
          await rail.getByRole("button", { name: nombre, exact: true, expanded: true }).waitFor();
          await panel.getByText(nombre, { exact: true }).first().waitFor();
          // El título va arriba del panel (en versalitas por CSS: se compara sin mayúsculas).
          const primera = (await panel.innerText()).trim().split("\n")[0].trim();
          assert.equal(primera.toLocaleLowerCase("es"), nombre.toLocaleLowerCase("es"), `el panel de «${nombre}» no lleva su título`);
          if (nombre === "Consultas") await prepararConsultas(panel);
          const base = `8${String.fromCharCode(97 + i)}-${slug(nombre)}`;
          await capturar(page, base, tema);
          if (nombre === "Grupos") await capturarGrupos(page, panel, base, tema);
          if (nombre === "Datos activos") await capturarMetricas(page, panel, base, tema);
          if (nombre === "Clases") await capturarClases(page, panel, base, tema);
        }
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });
  });
}
