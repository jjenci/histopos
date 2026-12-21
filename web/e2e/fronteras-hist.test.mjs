// Las fuentes históricas de fronteras con licencia propia y la segunda opinión. Ver docs/e2e.md.
//
// Necesita una BD con la migración 160 de la ingesta y las fuentes cargadas: sin Cliopatria en el
// catálogo no hay nada que probar y se salta, diciéndolo (el resto del smoke no la necesita).
// Lo que depende del flag `DATAMAPS_PERMITIR_NO_COMERCIAL` se lee del catálogo: encendido, se
// comprueba CShapes; apagado, que no se ofrece y que la API la rechaza.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BASE, TEMAS, VENTANAS_RESPONSIVE, calentar, capturar, comprobarTema, esperarMapa, lanzar, localizadorLeyenda, pagina, sinErrores, url } from "./lib.mjs";

const POR_FLUJO = { timeout: 300_000 };

const MUNDO = { n: "pais" };

/**
 * Las lindes de una fuente en un año, por la misma API que usa el mapa: el camino general, con la
 * cartografía y el nivel de los países (fase 3, C3; la forma vieja, `nivel=pais&fuente=`, se fue en C14a).
 */
async function geom(fuente, asOf) {
  return fetch(`${BASE}/api/geom?nivel=0&cartografia=${fuente}&asOf=${asOf}`);
}

/** Abre una vista y espera a la leyenda, a la red en calma y a que el tema sea el pedido. */
async function abrir(browser, tema, params, { ruta = "/", ventana } = {}) {
  const p = await pagina(browser, tema, ventana ? { ventana } : undefined);
  await p.page.goto(url({ ...MUNDO, ...params }, ruta), { waitUntil: "load" });
  await esperarMapa(p.page);
  await comprobarTema(assert, p.page, tema);
  return p;
}

/** Descarga lo que dispare `accion` y devuelve su contenido. */
async function descargar(page, accion) {
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), accion()]);
  const f = await d.path();
  return { nombre: d.suggestedFilename(), datos: fs.readFileSync(f) };
}

/** ¿El elemento es lo que hay encima en su centro? Lo tapado por otro overlay no se puede pulsar. */
async function estaEncima(loc) {
  return loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!arriba && (el === arriba || el.contains(arriba) || arriba.contains(el));
  });
}

describe("fronteras históricas de otras fuentes", () => {
  let browser;
  let catalogo = [];
  const entrada = (id) => catalogo.find((f) => f.sourceId === id);

  before(async () => {
    browser = await lanzar();
    await calentar(browser);
    const r = await fetch(`${BASE}/api/geom/fuentes?nivel=pais`);
    assert.equal(r.status, 200);
    catalogo = (await r.json()).fuentes;
  });
  after(async () => {
    await browser?.close();
  });

  /** Sin la 160 no hay qué probar: se dice, y no pasa por verde sin haber mirado nada. */
  const sinLa160 = (t) => (entrada("cliopatria") ? false : (t.skip("la BD no tiene las fuentes de la migración 160"), true));

  for (const tema of TEMAS) {
    const conTema = (nombre) => `${nombre} [${tema}]`;

    it(conTema("10. una fuente nueva: lindes, atribución literal y enlaces"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      const clio = entrada("cliopatria");
      const r = await geom("cliopatria", "1500");
      assert.equal(r.status, 200);
      const fc = await r.json();
      assert.ok(fc.features.length > 0, "Cliopatria sin lindes en 1500");
      assert.equal(fc.fuente, "cliopatria");

      const { page, context, errores } = await abrir(browser, tema, { fr: "cliopatria", as: "1500" });
      try {
        const l = page.getByTestId("leyenda");
        const bloque = l.getByTestId("leyenda-fronteras-hist");
        await bloque.waitFor();
        assert.equal(await bloque.getByTestId("leyenda-atribucion").innerText(), clio.atribucion);
        assert.equal(await bloque.getByRole("link", { name: "Licencia" }).getAttribute("href"), clio.licenciaUrl);
        assert.ok(await bloque.getByRole("link", { name: "Origen" }).getAttribute("href"));
        await bloque.getByTestId("leyenda-sin-indicadores").waitFor();
        assert.equal(await page.getByRole("spinbutton", { name: "Ir al año" }).inputValue(), "1500");
        await capturar(page, "10a-cliopatria-1500", tema);

        // El selector abierto va por encima de la leyenda: la licencia de cada fuente se lee, y
        // la segunda opinión, la última de la lista, se puede pulsar.
        await page.getByRole("button", { name: "Fronteras" }).first().click();
        const opcion = page.getByTestId("fuente-cliopatria");
        await opcion.scrollIntoViewIfNeeded();
        assert.ok(await opcion.getByRole("link", { name: "Licencia" }).isVisible());
        const control = page.getByTestId("segunda-opinion").locator("select");
        await control.scrollIntoViewIfNeeded();
        assert.ok(await estaEncima(control), "la leyenda tapa la segunda opinión");
        await capturar(page, "10b-selector", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("11. segunda opinión: dos fuentes, el mismo año y las dos en créditos y exportación"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      const clio = entrada("cliopatria");
      const ohm = entrada("openhistoricalmap");
      const { page, context, errores } = await abrir(browser, tema, { fr: "openhistoricalmap", as: "1500" });
      try {
        // Se elige en la interfaz, y /api/geom se pide con el mismo año: por el camino general (la
        // cartografía y el nivel de los países, fase 3, C3), como la principal.
        const pedida = page.waitForResponse((x) => {
          const u = new URL(x.url());
          return (
            u.pathname === "/api/geom" &&
            u.searchParams.get("cartografia") === "cliopatria" &&
            u.searchParams.get("asOf") === "1500" &&
            u.searchParams.get("nivel") === "0"
          );
        });
        await page.getByRole("button", { name: "Fronteras" }).first().click();
        const control = page.getByTestId("segunda-opinion").locator("select");
        await control.scrollIntoViewIfNeeded();
        await control.selectOption("cliopatria");
        assert.equal((await pedida).status(), 200);
        await page.keyboard.press("Escape");
        await page.mouse.click(5, 5);

        const l = page.getByTestId("leyenda");
        await l.getByTestId("leyenda-segunda").waitFor();
        const fuenteSegunda = l.getByTestId("leyenda-fuente-cliopatria");
        assert.equal(await fuenteSegunda.getByTestId("leyenda-atribucion").innerText(), clio.atribucion);
        await l.getByTestId("leyenda-fuente-openhistoricalmap").waitFor();
        await page.waitForURL((u) => u.searchParams.get("fr2") === "cliopatria");
        await capturar(page, "11a-segunda-opinion", tema);

        // El enlace conserva la segunda opinión al abrirlo en limpio.
        const otro = await pagina(browser, tema);
        try {
          await otro.page.goto(page.url(), { waitUntil: "load" });
          await esperarMapa(otro.page);
          await otro.page.getByTestId("leyenda").getByTestId("leyenda-segunda").waitFor();
          sinErrores(assert, otro.errores);
        } finally {
          await otro.context.close();
        }

        // Exportaciones de verdad, leyendo el fichero: en las tres van las dos fuentes.
        const exportar = async (titulo) => {
          await page.getByRole("button", { name: "Exportar" }).first().click();
          return descargar(page, () => page.getByRole("button", { name: titulo }).click());
        };
        const csv = await exportar(/CSV/);
        const texto = csv.datos.toString("utf8");
        assert.ok(texto.includes(clio.atribucion), "el CSV no lleva la atribución de la segunda opinión");
        assert.ok(texto.includes(ohm.nombre), "el CSV no lleva la fuente principal");
        assert.ok(texto.includes(clio.licenciaUrl), "el CSV no lleva el enlace de la licencia");

        const gj = await exportar(/GeoJSON/);
        const fcExport = JSON.parse(gj.datos.toString("utf8"));
        assert.ok(fcExport.features.length > 0);
        const metadatos = JSON.stringify(fcExport.metadata.fronteras);
        assert.ok(metadatos.includes(clio.atribucion), "el GeoJSON no lleva la atribución de la segunda opinión");
        assert.ok(metadatos.includes(clio.licenciaUrl), "el GeoJSON no lleva el enlace de la licencia");

        const png = await exportar(/PNG/);
        assert.equal(png.datos.subarray(1, 4).toString("latin1"), "PNG", "lo descargado no es un PNG");
        assert.ok(png.datos.length > 10_000, "un PNG sospechosamente pequeño");
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("12. una fecha de la que la fuente no dice nada: mapa, aviso y sin error"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      // CShapes empieza en 1886. Con el flag apagado no se ofrece, y vale Cliopatria mucho antes
      // de su primera unidad: lo que se prueba es lo mismo.
      const [fuente, as] = entrada("cshapes_2_0") ? ["cshapes_2_0", "1500"] : ["cliopatria", "-4500"];
      const { page, context, errores } = await abrir(browser, tema, { fr: fuente, as });
      try {
        await page.getByTestId("aviso-fronteras-hist").waitFor();
        await page.getByTestId("leyenda").getByTestId("leyenda-vacio").waitFor();
        assert.equal(await page.getByRole("alert").filter({ hasText: /No se pudieron/ }).count(), 0);
        assert.equal(await page.getByText("Sin datos.", { exact: true }).count(), 0);
        // Sigue pudiendo irse: la cinta y el selector de fuente están a la vista.
        assert.ok(await page.getByRole("spinbutton", { name: "Ir al año" }).isVisible());
        assert.ok(await page.getByRole("button", { name: "Fronteras" }).first().isVisible());
        await capturar(page, "12-sin-lindes", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("13. la leyenda no tapa los controles del mapa"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      const params = entrada("cshapes_2_0")
        ? { fr: "cliopatria", fr2: "cshapes_2_0", as: "1938" }
        : { fr: "openhistoricalmap", fr2: "cliopatria", as: "1500" };
      const { page, context, errores } = await abrir(browser, tema, params);
      try {
        await page.getByTestId("leyenda-segunda").waitFor();
        for (const control of [page.getByRole("button", { name: "Mapa base" }).first(), page.getByRole("button", { name: "Fronteras" }).first()]) {
          assert.ok(await estaEncima(control), `la leyenda tapa «${await control.innerText()}»`);
        }
        // Lo que no cabe se alcanza desplazando la propia leyenda, no se pierde.
        const l = page.getByTestId("leyenda");
        const creditos = l.getByRole("button", { name: /Basemap/ });
        await creditos.scrollIntoViewIfNeeded();
        assert.ok(await creditos.isVisible());
        await capturar(page, "13-leyenda-alta", tema);
        sinErrores(assert, errores);
      } finally {
        await context.close();
      }
    });

    it(conTema("14. el flag de las no comerciales manda en el catálogo y en la API"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      for (const id of ["cshapes_2_0", "historical_basemaps"]) {
        const r = await geom(id, "1938");
        // Apagada por licencia: 451 (la puerta única de licencias, fase 6), no 400.
        assert.equal(r.status, entrada(id) ? 200 : 451, `${id}: el catálogo y /api/geom no dicen lo mismo`);
      }
      if (entrada("cshapes_2_0")) return;
      // Apagado: un enlace viejo a esa fuente no es un fallo. El mapa se queda y lo explica.
      const p = await pagina(browser, tema);
      try {
        await p.page.goto(url({ ...MUNDO, fr: "cshapes_2_0", as: "1938" }), { waitUntil: "load" });
        await p.page.getByTestId("aviso-fronteras-hist").waitFor({ timeout: 60_000 });
        assert.equal(await p.page.getByRole("alert").filter({ hasText: /No se pudieron/ }).count(), 0);
        await p.page.getByRole("button", { name: "Fronteras" }).first().click();
        assert.equal(await p.page.getByTestId("fuente-cshapes_2_0").count(), 0);
        await capturar(p.page, "14-flag-apagado", tema);
      } finally {
        await p.context.close();
      }
    });

    it(conTema("15. /en y móvil: la fuente nueva también ahí"), POR_FLUJO, async (t) => {
      if (sinLa160(t)) return;
      const en = await abrir(browser, tema, { fr: "cliopatria", as: "1500" }, { ruta: "/en" });
      try {
        assert.equal(await en.page.evaluate(() => document.documentElement.lang), "en");
        await en.page.getByTestId("leyenda").getByRole("link", { name: "License" }).waitFor();
        await capturar(en.page, "15a-en", tema);
        sinErrores(assert, en.errores);
      } finally {
        await en.context.close();
      }

      const movil = VENTANAS_RESPONSIVE[0];
      const m = await abrir(browser, tema, { fr: "cliopatria", as: "1500" }, { ventana: movil });
      try {
        await localizadorLeyenda(m.page).click();
        await m.page.getByLabel("Leyenda del mapa").getByTestId("leyenda-fronteras-hist").waitFor();
        await capturar(m.page, "15b-leyenda", tema, movil.sufijo);
        sinErrores(assert, m.errores);
      } finally {
        await m.context.close();
      }
    });
  }
});
