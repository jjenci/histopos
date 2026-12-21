// La versión en inglés (`/en`): idioma del documento, puerta de acceso, enlaces con su prefijo y
// 404 en su árbol. Ver docs/i18n.md.
//
// Con una imagen compilada con `NEXT_PUBLIC_I18N_PSEUDO=1`, cada texto del diccionario sale entre
// `⟦…⟧` y `E2E_I18N_PSEUDO=1` escanea las pantallas: un texto de interfaz sin corchetes es una
// cadena cableada o un `locale` olvidado. Escribe lo que encuentra en `<OUT>/i18n-sin-traducir.json`,
// y con `E2E_I18N_ESTRICTO=1` además falla si encuentra algo.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BASE, OUT, VENTANAS_RESPONSIVE, capturar, esperarMapa, lanzar, pagina, url } from "./lib.mjs";

const PSEUDO = process.env.E2E_I18N_PSEUDO === "1";
const ESTRICTO = process.env.E2E_I18N_ESTRICTO === "1";

/** Una pantalla por superficie pública. Las privadas se escanean aparte, con sesión. */
const PANTALLAS = [
  ["inicio", "/en/inicio"],
  ["workbench", "/en"],
  ["dato", "/en?d=ind%3Apoblacion&n=provincia&panel=tabla"],
  ["explorador", "/en/explorador?tipo=entidad"],
  ["ficha", "/en/explorador/entidad:iso_3166_1_alpha3:ESP"],
  ["acceso", "/en/acceso"],
];

/** Textos visibles sin `⟦…⟧`. Lo que es dato (nombres, cifras) va bajo `data-dato` o no tiene letras. */
async function textosSinTraducir(page) {
  return page.evaluate(() => {
    const fuera = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(p.tagName) || p.closest("[data-dato]")) continue;
      const texto = (n.textContent ?? "").trim();
      if (!/\p{L}{2}/u.test(texto) || texto.includes("⟦")) continue;
      if (p.closest("[aria-hidden='true']")) continue;
      fuera.add(texto.slice(0, 120));
    }
    for (const el of document.querySelectorAll("[title],[aria-label],[placeholder],[alt]")) {
      for (const a of ["title", "aria-label", "placeholder", "alt"]) {
        const v = el.getAttribute(a);
        if (v && /\p{L}{2}/u.test(v) && !v.includes("⟦") && !el.closest("[data-dato]")) fuera.add(`@${a}: ${v.slice(0, 120)}`);
      }
    }
    return [...fuera];
  });
}

describe("versión en inglés", () => {
  let browser;
  before(async () => {
    browser = await lanzar();
  });
  after(async () => {
    await browser?.close();
  });

  it("/en: documento en inglés, indexable y con el mapa en marcha", { timeout: 180_000 }, async () => {
    const { context, page } = await pagina(browser, "oscuro");
    await page.goto(url({}, "/en"), { waitUntil: "load" });
    await esperarMapa(page, { leyenda: false });
    assert.equal(await page.getAttribute("html", "lang"), "en");
    assert.equal(await page.locator('meta[name="robots"]').count(), 0);
    await context.close();
  });

  it("/ sigue en español y sin noindex", { timeout: 180_000 }, async () => {
    const { context, page } = await pagina(browser, "oscuro");
    await page.goto(url({}, "/"), { waitUntil: "load" });
    assert.equal(await page.getAttribute("html", "lang"), "es");
    assert.equal(await page.locator('meta[name="robots"]').count(), 0);
    await context.close();
  });

  it("los enlaces internos de /en llevan el prefijo", { timeout: 180_000 }, async () => {
    const { context, page } = await pagina(browser, "oscuro");
    for (const ruta of ["/en/explorador?tipo=entidad", "/en/explorador/entidad:iso_3166_1_alpha3:ESP"]) {
      await page.goto(`${BASE}${ruta}`, { waitUntil: "load" });
      const sin = await page.$$eval("a[href^='/']", (as) =>
        as
          .map((a) => a.getAttribute("href"))
          .filter((h) => h !== "/en" && !h.startsWith("/en/") && !h.startsWith("/en?") && !h.startsWith("/api/")),
      );
      assert.deepEqual(sin, [], ruta);
    }
    await context.close();
  });

  it("/en/admin sin sesión lleva a /en/acceso con su destino", { timeout: 60_000 }, async () => {
    const r = await fetch(`${BASE}/en/admin/partidos`, { redirect: "manual" });
    assert.equal(r.status, 307);
    const destino = new URL(r.headers.get("location"), BASE);
    assert.equal(destino.pathname, "/en/acceso");
    assert.equal(destino.searchParams.get("destino"), "/en/admin/partidos");
  });

  // El `notFound()` de una página dinámica sale como cascarón (`<html id="__next_error__">`, igual
  // que una ficha inválida) con estado 404 y `noindex`, y lo pinta el navegador: se mira ahí.
  it("entrar sin prefijo: decide la cookie y luego el navegador", { timeout: 60_000 }, async () => {
    const pedir = (ruta, headers) => fetch(`${BASE}${ruta}`, { redirect: "manual", headers });
    const en = await pedir("/?d=ind%3Apib", { "accept-language": "en-US,en;q=0.9", "sec-fetch-dest": "document" });
    assert.equal(en.status, 307);
    assert.equal(new URL(en.headers.get("location"), BASE).pathname + new URL(en.headers.get("location"), BASE).search, "/en?d=ind%3Apib");
    assert.match(en.headers.get("vary") ?? "", /Accept-Language/);
    assert.equal((await pedir("/", { "accept-language": "es-ES,es" })).status, 200);
    assert.equal((await pedir("/", {})).status, 200);
    assert.equal((await pedir("/", { "accept-language": "en", cookie: "dm-idioma=es" })).status, 200);
    assert.equal((await pedir("/", { "accept-language": "es", cookie: "dm-idioma=en" })).status, 307);
    assert.equal((await pedir("/en", { "accept-language": "es", cookie: "dm-idioma=es" })).status, 200);
    // Una ruta de la API no se redirige por idioma (`/api/ccaa` se fue en la fase 3, C5b: España y sus
    // comunidades, por el camino general).
    assert.equal((await pedir("/api/ubicaciones?ambito=iso_3166_1_alpha3:ESP", { "accept-language": "en" })).status, 200);
  });

  it("el selector del menú cambia de idioma, con la misma vista, y se recuerda", { timeout: 180_000 }, async () => {
    const { context, page } = await pagina(browser, "oscuro");
    await page.goto(`${BASE}/explorador?tipo=entidad`, { waitUntil: "load" });
    await page.getByRole("button", { name: "Histopos" }).first().click();
    await Promise.all([page.waitForURL("**/en/explorador?tipo=entidad"), page.getByRole("menuitem", { name: "English" }).click()]);
    assert.equal(await page.getAttribute("html", "lang"), "en");
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    assert.equal(new URL(page.url()).pathname, "/en");
    await page.getByRole("button", { name: "Histopos" }).first().click();
    // El workbench lleva su vista en la query: se compara la ruta.
    await Promise.all([
      page.waitForURL((u) => u.pathname === "/"),
      page.getByRole("menuitem", { name: "Español" }).click(),
    ]);
    assert.equal(await page.getAttribute("html", "lang"), "es");
    await context.close();
  });

  // Para revisión humana: el inglés cambia las longitudes, y aquí se ven los desbordes.
  it("capturas de /en en escritorio y móvil", { timeout: 300_000 }, async () => {
    for (const ventana of [undefined, VENTANAS_RESPONSIVE[0]]) {
      const { context, page } = await pagina(browser, "oscuro", ventana ? { ventana } : {});
      const sufijo = ventana?.sufijo;
      await page.goto(`${BASE}/en?d=ind%3Apib&n=pais&panel=tabla`, { waitUntil: "load" });
      await page.waitForTimeout(6000);
      await capturar(page, "en-workbench", "oscuro", sufijo);
      await page.goto(`${BASE}/en/explorador/entidad:iso_3166_1_alpha3:ESP`, { waitUntil: "load" });
      await page.waitForTimeout(3000);
      await capturar(page, "en-ficha", "oscuro", sufijo);
      await context.close();
    }
  });

  it("un 404 sale en el idioma de su árbol", { timeout: 120_000 }, async () => {
    const { context, page } = await pagina(browser, "oscuro");
    for (const [ruta, lang, titulo] of [
      ["/no-existe", "es", "Esta página no existe"],
      ["/en/no-existe", "en", "This page does not exist"],
    ]) {
      const r = await page.goto(`${BASE}${ruta}`, { waitUntil: "load" });
      assert.equal(r.status(), 404, ruta);
      await page.getByRole("heading", { name: titulo }).waitFor({ timeout: 30_000 });
      assert.equal(await page.getAttribute("html", "lang"), lang, ruta);
    }
    await context.close();
  });

  it("pseudo-locale: textos sin traducir en cada pantalla", { skip: !PSEUDO, timeout: 300_000 }, async () => {
    const informe = {};
    const { context, page } = await pagina(browser, "oscuro");
    for (const [nombre, ruta] of PANTALLAS) {
      await page.goto(`${BASE}${ruta}`, { waitUntil: "load" });
      await page.waitForTimeout(4000);
      informe[nombre] = await textosSinTraducir(page);
    }
    // El rail y las pestañas del panel: cada sección pinta cosas que no están en la carga.
    // Madrid, por su clave (fase 3, C6a: las provincias se nombran por su entidad).
    await page.goto(`${BASE}/en?d=ind%3Apoblacion&n=provincia&sel=id%3A283130`, { waitUntil: "load" });
    await page.waitForTimeout(4000);
    for (const zona of ["nav", "aside"]) {
      const botones = page.locator(`${zona} button`);
      const n = await botones.count();
      for (let i = 0; i < n; i++) {
        const b = botones.nth(i);
        if (!(await b.isVisible().catch(() => false))) continue;
        await b.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(1200);
        informe[`${zona}-${i}`] = await textosSinTraducir(page);
        await page.keyboard.press("Escape").catch(() => {});
      }
    }
    // Las pantallas internas, si el corredor tiene la clave (`--env-file`, sin leerla).
    if (process.env.DATAMAPS_ADMIN_TOKEN) {
      // Por cabecera: la cookie de sesión es `Secure` y aquí se va por HTTP. Con `route`, y no con
      // cabeceras del contexto, para que la clave no viaje a los servidores de teselas.
      await page.route(`${BASE}/**`, (ruta) =>
        ruta.continue({
          headers: { ...ruta.request().headers(), authorization: `Bearer ${process.env.DATAMAPS_ADMIN_TOKEN}` },
        }),
      );
      for (const ruta of [
        "/en/admin/partidos",
        "/en/admin/bloques",
        "/en/admin/grupos",
        "/en/admin/indicadores",
        "/en/admin/huecos-ohm",
        "/en/admin/territorios",
        "/en/admin/territorios/fronteras",
        "/en/ingesta/procesos",
        "/en/ingesta/revision",
        "/en/ingesta/datos",
        "/en/ingesta/modelo",
      ]) {
        await page.goto(`${BASE}${ruta}`, { waitUntil: "load" });
        await page.waitForTimeout(3000);
        assert.ok(new URL(page.url()).pathname.startsWith(ruta.split("?")[0]), `sin sesión en ${ruta}: ${page.url()}`);
        informe[ruta] = await textosSinTraducir(page);
      }
    }
    await context.close();
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, "i18n-sin-traducir.json"), JSON.stringify(informe, null, 2));
    const total = Object.values(informe).reduce((n, l) => n + l.length, 0);
    console.log(`i18n: ${total} textos sin traducir (${path.join(OUT, "i18n-sin-traducir.json")})`);
    if (ESTRICTO) assert.equal(total, 0);
  });
});
