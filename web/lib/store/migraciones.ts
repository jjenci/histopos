/**
 * Migraciones del estado persistido del layout (`localStorage: datamaps-layout`).
 *
 * Vive en su propio módulo —y no dentro de la opción `migrate` de `index.ts`— para
 * poder probarlo: importar `index.ts` crea el store y toca `window` al cargarse.
 *
 * Las migraciones se ENCADENAN: un navegador que venga de v2 pasa por la de v3, la
 * de v5, la de v6, la de v7, la de v8, la de v9 y la de v10, no solo por la primera que le toque.
 * Nada de `return` temprano.
 *
 * VUELTA ATRÁS: un build anterior que lea un layout de una versión mayor que la suya lo pasa por su
 * `migrarLayout` con esa versión, donde no aplica ningún paso (todos son `version < N`), y lo lee con su
 * `merge`. Por eso una versión nueva solo puede AÑADIR lo que el build anterior ignora, nunca cambiar la
 * forma de un campo que él lee.
 */

/** Versión actual del estado persistido. La usa `persist({ version })`. */
export const VERSION_LAYOUT = 10;

/**
 * Lo que la v9 descarta de un navegador anterior: el dato y su selección, y lo que el Inspector y
 * el panel enseñaban por él. Antes de la v9 un dato sin medida (`metrica: null`) era el resultado
 * electoral, y ahora es «sin dato»; la ficha del Inspector y la pestaña elegidas casaban con ese
 * dato. Sin ellos se arranca como un navegador nuevo, en el aterrizaje.
 */
export const DESCARTADOS_V9 = [
  "dato",
  "datosSeleccion",
  "datoEnMapa",
  "inspectorPresetId",
  "inspectorPresetManual",
  "inspectorItems",
  "wbPanelTab",
] as const;

export function migrarLayout(persisted: unknown, version: number): unknown {
  if (!persisted || typeof persisted !== "object") return persisted;
  const next = { ...(persisted as Record<string, unknown>) };

  // v3: el shell de docks/flotantes desaparece. Se descartan
  // `zones`/`floats` persistidos y en su lugar viaja el chrome del workbench
  // (sección del sidebar, pestañas del dock/cajón). Las clasificaciones de
  // usuario/pactómetro y el onboarding se conservan de versiones anteriores.
  if (version < 3) {
    delete next.zones;
    delete next.floats;
  }

  // De v3 a v4 no hay nada que rellenar: v3 NO persistía nada del contexto, así que
  // el dato arranca en su valor inicial. Se deja dicho para que nadie invente aquí
  // un backfill que no existe.

  // v5 (rediseño «lienzo primero»): el cajón de análisis y el inspector pasan a ser
  // overlays sobre el mapa y arrancan cerrados. El chrome del workbench se persiste
  // desde v3, así que sin reponerlo aquí quien ya había usado la app seguiría
  // arrancando con la tabla y el inspector abiertos y no vería el rediseño: solo
  // cambiaría para navegadores nuevos. Se REPONE una vez, no se descarta: las
  // pestañas elegidas (`wbDockTab`, `wbDrawerTab`) y la sección se conservan.
  if (version < 5) {
    delete next.wbDockOpen;
    delete next.wbDrawerOpen;
  }

  // v6: el sidebar arranca PLEGADO. Con la sección «Datos» abierta, la primera
  // pantalla dejaba el lienzo en el 59,5 % de 1440x900 en vez del 88,3 % que da
  // plegada — y las cinco decisiones ya se cambian desde las fichas de la cabecera
  // y desde el buscador (Ctrl+K), así que la sección dejó de ser la única puerta.
  // `wbDockOpen` además deja de persistirse: la tarjeta del inspector es la
  // respuesta a un clic, y la selección NO se persiste; recordar que estaba abierta
  // devolvía una tarjeta flotante sin nada que enseñar.
  if (version < 6) {
    delete next.wbSeccion;
    delete next.wbDockOpen;
  }

  // v7: el inspector y el cajón de análisis se funden en el panel de datos de la derecha,
  // con una sola pestaña activa (`wbPanelTab`), y el lienzo elige vista (mapa, mapa + datos,
  // solo datos). Las pestañas y el alto del cajón de antes se descartan; la que el usuario
  // estaba mirando ya no se traslada, porque la v9 descarta la pestaña igual. La vista no se
  // rellena: ausente arranca en mapa + datos, también para quien ya usaba la app (si no, no
  // vería el panel nuevo hasta dar con el selector).
  if (version < 7) {
    delete next.wbDockTab;
    delete next.wbDockOpen;
    delete next.wbDrawerTab;
    delete next.wbDrawerOpen;
    delete next.wbDrawerAlto;
  }

  // v8 (§3.4, rail de cinco secciones): la sección «Funcionalidades» desaparece y sus dos
  // tarjetas (fusionar y reasignar ubicaciones) pasan a Grupos, como bloque «Unidades del
  // escenario». Quien la tenía abierta sigue viendo lo mismo en Grupos; descartarla le
  // plegaría el sidebar sin explicación. Las demás secciones no cambian de id.
  if (version < 8 && next.wbSeccion === "funcionalidades") {
    next.wbSeccion = "comparacion";
  }

  // v9 (generalización, fase 2, E19): «sin dato» es un estado propio y el resultado electoral una
  // medida explícita de su dominio. Lo que un navegador anterior guardó del dato se descarta (ver
  // `DESCARTADOS_V9`); las fórmulas, las clasificaciones, las clases de valor, las fusiones, las
  // reasignaciones y el resto de muebles se conservan.
  if (version < 9) {
    for (const campo of DESCARTADOS_V9) delete next[campo];
  }

  // v10 (generalización, fase 5, P8a2): el resultado electoral es una medida completa (con su
  // jurisdicción, su vuelta y su tier: `{ kind: "resultado", … }`) y las consultas se anclan a un
  // periodo. Lo de una v9 se TRADUCE, no se descarta: un `{ kind: "resultado" }` del dato, de la
  // selección o de los campos del Inspector es ya la medida completa en su forma canónica (lo que no
  // dice es lo de hoy: la elección que se ve, 1.ª vuelta, tier 1), y el layout no guarda ni la vuelta,
  // ni el tier, ni consultas (son navegación y escenario). Se lee tal cual, con lo que la v9 tenía.
  // Se deja dicho, como el paso de v3 a v4, para que nadie invente aquí una traducción que no hace falta.

  return next;
}
