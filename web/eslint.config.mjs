import { defineConfig, globalIgnores } from "eslint/config";
import { builtinRules } from "eslint/use-at-your-own-risk";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { PLUGIN_NUCLEO, bloquesNucleo, escaparGlob, leerAMedida } from "./trinquete/reglas.mjs";

// Sintaxis prohibida del sistema de diseño (docs/diseno-producto.md). Es la misma
// `no-restricted-syntax` del núcleo, registrada con otro nombre por familia: en flat config,
// dos bloques que configuran la MISMA regla para un fichero no se suman (el último pisa al
// primero), y la de i18n de abajo ya es `no-restricted-syntax`. Con su propio nombre, las tres
// saltan a la vez en un mismo fichero y ninguna pisa a las otras.
const diseno = {
  rules: {
    "texto-px": builtinRules.get("no-restricted-syntax"),
    "paleta-cruda": builtinRules.get("no-restricted-syntax"),
    "formato-idioma": builtinRules.get("no-restricted-syntax"),
  },
};

// §4.3: escala cerrada de seis pasos. Nada de tamaños sueltos en px.
const MENSAJE_TEXTO_PX =
  "Tamaño de texto suelto: usa la escala (text-2xs 11 · text-xs 12 · text-sm 13 · text-md 14 · " +
  "text-lg 18 · text-num-xl 24), docs/diseno-producto.md §4.3. Para 8–11 px: " +
  "node scripts/diseno/codemod-texto.mjs <ruta>.";
const TEXTO_PX = [
  { selector: "Literal[value=/text-\\[\\d+(\\.\\d+)?px\\]/]", message: MENSAJE_TEXTO_PX },
  { selector: "TemplateElement[value.raw=/text-\\[\\d+(\\.\\d+)?px\\]/]", message: MENSAJE_TEXTO_PX },
];

// §4.1 y §4.7 (D5): nada de paleta cruda de Tailwind en las clases. Salta con una utilidad de
// color (`bg-`, `text-`, `border-`, `ring-`, `from-`…) seguida de un color de la paleta con su
// tono (`zinc-800`, `red-500/40`) o de `white`/`black`, con cualquier variante delante
// (`dark:`, `hover:`, `dark:hover:`). No salta con los tokens (`text-fg-muted`, `bg-surface-1`,
// `border-control`, `text-accent-fg`), ni con un color que va por `style` (el de un partido, el
// de resaltado que elige el usuario): eso no es una clase.
// Sin barras en la regex: el parser de selectores (esquery) corta en la primera `/`.
const COLORES_PALETA =
  "slate|gray|zinc|neutral|stone|taupe|mauve|mist|olive|red|orange|amber|yellow|lime|green|" +
  "emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTILIDADES_COLOR =
  "bg|text|border(-[trblxyse])?|divide|outline|ring(-offset)?|inset-ring|shadow|inset-shadow|" +
  "drop-shadow|from|via|to|fill|stroke|placeholder|accent|caret|decoration";
const RE_PALETA = `(^|[\\s:!])(${UTILIDADES_COLOR})-((${COLORES_PALETA})-(50|[1-9]00|950)|white|black)(?![\\w-])`;
const MENSAJE_PALETA =
  "Paleta cruda de Tailwind: usa un token (bg-surface-0…3, text-fg / fg-muted / fg-subtle, " +
  "border-border / border-strong / border-control, accent, accent-soft, success / warning / danger " +
  "con icono), docs/diseno-producto.md §4.1 y §4.7. Y sin el dark: que lo acompañe: los tokens " +
  "ya cambian con el tema. Un color que es un dato (partido) va por style.";
const PALETA_CRUDA = [
  { selector: `Literal[value=/${RE_PALETA}/]`, message: MENSAJE_PALETA },
  { selector: `TemplateElement[value.raw=/${RE_PALETA}/]`, message: MENSAJE_PALETA },
];

// Dónde vive cada regla:
// - `diseno/texto-px` y `diseno/paleta-cruda`: error en TODO el código de la app (`CODIGO_APP`),
//   salvo los tests (`TESTS`). Los PRs 9 y 24–28 migraron fichero a fichero; el PR 29 las deja
//   en error en todas partes. `lib/` entra también: hay módulos que devuelven clases
//   (`lib/ingesta/estado.ts`, `lib/hooks/useF6.ts`) y componentes (`lib/query/*.tsx`).
// - `no-restricted-syntax` (i18n): error en los ficheros de `I18N_MIGRADOS`, más abajo.
// - `nucleo/literal-indicador`, `nucleo/literal-nivel`, `nucleo/rama-dominio`, `nucleo/literal-electoral` y
//   `nucleo/literal-fuente` («nada nuevo a medida», docs/nucleo.md § 9): error en todo `CODIGO_APP` salvo los
//   tests, los diccionarios de i18n (`literal-fuente`, también los módulos de dominio) y los ficheros de
//   `trinquete/a-medida.json`, que solo encoge. Reglas y vocabulario en
//   `trinquete/reglas.mjs`; la lista la mantiene `scripts/nucleo/trinquete.mjs`. Un
//   `eslint-disable` de estas reglas no sirve: el script cuenta sin mirar los comentarios y
//   `lib/__tests__/inventarioAMedida.test.ts` falla con el fichero nuevo.
//
// Única excepción a la paleta cruda: el color de un partido, si algún día tiene que ir en una
// clase y no por `style` (hoy no hay ninguno). Se marca en la línea, con su motivo:
//   // eslint-disable-next-line diseno/paleta-cruda -- color de partido: <por qué no va por style>
export const CODIGO_APP = ["components/**", "app/**", "lib/**"];
// Los tests afirman clases crudas a propósito (p. ej. que un componente NO las pinta).
export const TESTS = ["**/__tests__/**", "**/*.test.*"];

// i18n (docs/i18n.md): ficheros migrados enteros a `t()`, que ya no admiten texto cableado.
// Uno por línea y en orden alfabético; cada PR que migra un fichero entero lo añade aquí.
// Los corchetes, escapados: en un glob `[entidad]` es una clase de caracteres y el fichero se
// quedaría fuera sin avisar (lo comprueba `lib/__tests__/lintI18n.test.ts`).
export const I18N_MIGRADOS = [
  "app/\\(es\\)/acceso/page.tsx",
  "app/\\(es\\)/admin/\\[entidad\\]/\\[id\\]/page.tsx",
  "app/\\(es\\)/admin/\\[entidad\\]/page.tsx",
  "app/\\(es\\)/admin/huecos-ohm/page.tsx",
  "app/\\(es\\)/admin/layout.tsx",
  "app/\\(es\\)/admin/page.tsx",
  "app/\\(es\\)/admin/territorios/fronteras/page.tsx",
  "app/\\(es\\)/admin/territorios/layout.tsx",
  "app/\\(es\\)/admin/territorios/page.tsx",
  "app/\\(es\\)/explorador/\\[urn\\]/page.tsx",
  "app/\\(es\\)/explorador/ir/page.tsx",
  "app/\\(es\\)/explorador/layout.tsx",
  "app/\\(es\\)/explorador/page.tsx",
  "app/\\(es\\)/ingesta/datos/\\[objeto\\]/page.tsx",
  "app/\\(es\\)/ingesta/datos/layout.tsx",
  "app/\\(es\\)/ingesta/datos/page.tsx",
  "app/\\(es\\)/ingesta/fuentes/\\[sourceId\\]/page.tsx",
  "app/\\(es\\)/ingesta/layout.tsx",
  "app/\\(es\\)/ingesta/modelo/\\[objeto\\]/page.tsx",
  "app/\\(es\\)/ingesta/modelo/page.tsx",
  "app/\\(es\\)/ingesta/procesos/page.tsx",
  "app/\\(es\\)/ingesta/revision/page.tsx",
  "app/\\(es\\)/inicio/page.tsx",
  "app/global-error.tsx",
  "components/ElectionMap.tsx",
  "components/ErrorApp.tsx",
  "components/NoEncontrada.tsx",
  "components/admin/AdminEntidad.tsx",
  "components/admin/BloquesAdmin.tsx",
  "components/admin/GruposAdmin.tsx",
  "components/admin/HuecosOhm.tsx",
  "components/admin/IndicadoresAdmin.tsx",
  "components/admin/PartidosAdmin.tsx",
  "components/admin/PlantillaCrud.tsx",
  "components/admin/api.ts",
  "components/admin/contrasteColor.ts",
  "components/admin/secciones.ts",
  "components/charts/BarChart.tsx",
  "components/charts/LineChart.tsx",
  "components/charts/ScatterChart.tsx",
  "components/charts/stats.ts",
  "components/explorador/AgenteInteractivo.tsx",
  "components/explorador/BarraFiltros.tsx",
  "components/explorador/FichaAgente.tsx",
  "components/explorador/FichaSeoPagina.tsx",
  "components/explorador/JsonLd.tsx",
  "components/explorador/ListaAgentes.tsx",
  "components/explorador/PaginaFicha.tsx",
  "components/explorador/ResumenFicha.tsx",
  "components/explorador/TablaFaceta.tsx",
  "components/ingesta/Marcado.tsx",
  "components/ingesta/datos/ArbolDatos.tsx",
  "components/ingesta/datos/GridDatos.tsx",
  "components/ingesta/datos/PanelLinaje.tsx",
  "components/ingesta/modelo/CamposAdmin.tsx",
  "components/ingesta/modelo/FormularioRegistro.tsx",
  "components/ingesta/modelo/ObjetosAdmin.tsx",
  "components/ingesta/modelo/PanelRelaciones.tsx",
  "components/ingesta/modelo/TiposRelacionAdmin.tsx",
  "components/ingesta/procesos/ColaJobs.tsx",
  "components/ingesta/procesos/EmbudoFuentes.tsx",
  "components/ingesta/procesos/LanzarJob.tsx",
  "components/ingesta/procesos/LogEnVivo.tsx",
  "components/ingesta/procesos/MatrizFuentes.tsx",
  "components/ingesta/procesos/TimelineRuns.tsx",
  "components/ingesta/procesos/TiraRuns.tsx",
  "components/map/AccionesUbicacion.tsx",
  "components/map/BarraComparacion.tsx",
  "components/map/DialogoElegirPadre.tsx",
  "components/map/FronteraToolbar.tsx",
  "components/map/FuenteFronterasSelector.tsx",
  "components/map/LeyendaFronterasHist.tsx",
  "components/map/LeyendaFuente.tsx",
  "components/map/LicenciaFuente.tsx",
  "components/map/MapCanvas.tsx",
  "components/map/MapControls.tsx",
  "components/map/MapLegend.tsx",
  "components/map/MapTooltip.tsx",
  "components/map/MapaBaseSelector.tsx",
  "components/map/MenuUbicacion.tsx",
  "components/map/OpcionesMapaMovil.tsx",
  "components/map/SegundaOpinionControl.tsx",
  "components/panels/ClasesDatoEditor.tsx",
  "components/panels/ClassificationEditorPanel.tsx",
  "components/panels/DepuracionPanel.tsx",
  "components/panels/EditorParametro.tsx",
  "components/panels/EscenariosPanel.tsx",
  "components/panels/FuentesDato.tsx",
  "components/panels/FuncionalidadesPanel.tsx",
  "components/panels/GestorDatosPanel.tsx",
  "components/panels/GruposPanel.tsx",
  "components/panels/InspectorPanel.tsx",
  "components/panels/ListaUbicaciones.tsx",
  "components/panels/MetricPicker.tsx",
  "components/panels/MetricsPanel.tsx",
  "components/panels/QueryPanel.tsx",
  "components/panels/ScatterPanel.tsx",
  "components/panels/SeleccionDatos.tsx",
  "components/panels/SelectorExpresion.tsx",
  "components/panels/SeriesPanel.tsx",
  "components/panels/TablaPanel.tsx",
  "components/panels/calculos/CalculosSeccion.tsx",
  "components/panels/calculos/ComposerFormula.tsx",
  "components/panels/calculos/OperandoEditor.tsx",
  "components/panels/escenarios/comun.tsx",
  "components/panels/inspector/FranjaCifra.tsx",
  "components/panels/inspector/FuenteCircunscripcion.tsx",
  "components/panels/inspector/InspectorSelector.tsx",
  "components/panels/inspector/InspectorView.tsx",
  "components/panels/pintadoDatos.tsx",
  "components/panels/registry.tsx",
  "components/panels/series/SeriesDatos.tsx",
  "components/panels/series/TablaTiempo.tsx",
  "components/panels/series/lineasPorFuente.ts",
  "components/panels/textosPaneles.tsx",
  "components/portada/CabeceraPortada.tsx",
  "components/portada/Cifras.tsx",
  "components/portada/ComoFunciona.tsx",
  "components/portada/EnlaceIdioma.tsx",
  "components/portada/Fuentes.tsx",
  "components/portada/Hero.tsx",
  "components/portada/IlustracionHero.tsx",
  "components/portada/PiePortada.tsx",
  "components/portada/Portada.tsx",
  "components/procedencia/BadgeProcedencia.tsx",
  "components/procedencia/CreditosFuentes.tsx",
  "components/procedencia/FichaFuente.tsx",
  "components/procedencia/LinajeNodo.tsx",
  "components/procedencia/LinajePopover.tsx",
  "components/procedencia/TrazaFormula.tsx",
  "components/shell/AppNav.tsx",
  "components/shell/AvisoBeta.tsx",
  "components/shell/CabeceraApp.tsx",
  "components/shell/OpcionesTema.tsx",
  "components/shell/PieApp.tsx",
  "components/territorios/ArbolEntidades.tsx",
  "components/territorios/FichaEntidad.tsx",
  "components/territorios/FichaFronteras.tsx",
  "components/territorios/MapaTerritorio.tsx",
  "components/territorios/Resultado.tsx",
  "components/territorios/SelectorEntidad.tsx",
  "components/territorios/ShellTerritorios.tsx",
  "components/territorios/comun.tsx",
  "components/territorios/contexto.tsx",
  "components/territorios/datos.ts",
  "components/territorios/useOperacion.tsx",
  "components/ui/Aviso.tsx",
  "components/ui/Button.tsx",
  "components/ui/CeldaEditable.tsx",
  "components/ui/ConfirmDialog.tsx",
  "components/ui/ErrorBoundary.tsx",
  "components/ui/IconButton.tsx",
  "components/ui/MarcaFuente.tsx",
  "components/ui/Popover.tsx",
  "components/ui/Skeleton.tsx",
  "components/ui/SoloEscritorio.tsx",
  "components/ui/Spinner.tsx",
  "components/ui/TextoMarcado.tsx",
  "components/ui/Toast.tsx",
  "components/ui/Tooltip.tsx",
  "components/workbench/AsaPanel.tsx",
  "components/workbench/AvisosVista.tsx",
  "components/workbench/BotonCompartir.tsx",
  "components/workbench/BotonExportar.tsx",
  "components/workbench/BottomBar.tsx",
  "components/workbench/BuscadorUniversal.tsx",
  "components/workbench/ChipEnlaceCompartido.tsx",
  "components/workbench/EditorComparar.tsx",
  "components/workbench/FichasVista.tsx",
  "components/workbench/MenuVistas.tsx",
  "components/workbench/Onboarding.tsx",
  "components/workbench/PanelDatos.tsx",
  "components/workbench/PestanasPanel.tsx",
  "components/workbench/SelectorVista.tsx",
  "components/workbench/Sidebar.tsx",
  "components/workbench/Timeline.tsx",
  "components/workbench/Workbench.tsx",
  "components/workbench/WorkbenchHeader.tsx",
  "lib/adminErroresCliente.ts",
  "lib/clasificacion/pactometro.ts",
  "lib/clasificacion/sistema.ts",
  "lib/core/avisoPeriodo.ts",
  "lib/dominios/electoral/plantillas.ts",
  "lib/dominios/electoral/ui/BloquesGestor.tsx",
  "lib/dominios/electoral/ui/CambiosElectorales.tsx",
  "lib/dominios/electoral/ui/ClasificadorPartidos.tsx",
  "lib/dominios/electoral/ui/EditorPanel.tsx",
  "lib/dominios/electoral/ui/EditoresParametro.tsx",
  "lib/dominios/electoral/ui/EleccionSoloLectura.tsx",
  "lib/dominios/electoral/ui/EscenariosElectoral.tsx",
  "lib/dominios/electoral/ui/Hemiciclo.tsx",
  "lib/dominios/electoral/ui/PactosPanel.tsx",
  "lib/dominios/electoral/ui/RepartoGrupos.tsx",
  "lib/dominios/electoral/ui/RepartoPanel.tsx",
  "lib/dominios/electoral/ui/SeccionUltimaEleccion.tsx",
  "lib/dominios/electoral/ui/SeccionesInspector.tsx",
  "lib/dominios/electoral/ui/SelectorEleccion.tsx",
  "lib/dominios/electoral/ui/SeriesElectoral.tsx",
  "lib/dominios/electoral/ui/index.tsx",
  "lib/dominios/electoral/ui/tabla.tsx",
  "lib/dominios/electoral/useElecciones.ts",
  "lib/dominios/electoral/useSimulacion.ts",
  "lib/dominios/historico/textoGobierno.ts",
  "lib/dominios/historico/ui/FichaInspector.tsx",
  "lib/dominios/historico/ui/SeccionFuentesEntidad.tsx",
  "lib/dominios/historico/ui/SeccionGobierno.tsx",
  "lib/dominios/historico/ui/SeccionGobiernoEn.tsx",
  "lib/dominios/historico/ui/SeccionHistoria.tsx",
  "lib/dominios/historico/ui/SeccionPertenencias.tsx",
  "lib/dominios/historico/ui/SeccionUnidadHist.tsx",
  "lib/dominios/historico/ui/index.tsx",
  "lib/dominios/historico/useFichaEntidad.ts",
  "lib/export/vista.ts",
  "lib/hooks/useF6.ts",
  "lib/ingesta/estado.ts",
  "lib/ingesta/metamodelo.ts",
  "lib/map/geografiaBase.ts",
  "lib/map/modoUbicaciones.ts",
  "lib/map/navegacionTeclado.ts",
  "lib/query/aggregateNacional.ts",
  "lib/query/errorHttp.ts",
  "lib/query/queryTemplates.ts",
  "lib/query/useAsentamientos.ts",
  "lib/query/useBuscar.ts",
  "lib/query/useCeldasDeUnidades.ts",
  "lib/query/useComparacionMapa.ts",
  "lib/query/useContornoEfectivo.ts",
  "lib/query/useCreditos.ts",
  "lib/query/useCrossEleccionData.ts",
  "lib/query/useDatoCombinado.ts",
  "lib/query/useEdicionCampo.ts",
  "lib/query/useEjeTiempo.ts",
  "lib/query/useEscanosPublicados.ts",
  "lib/query/useEscenarios.ts",
  "lib/query/useFuentesComparables.ts",
  "lib/query/useFuentesExtra.ts",
  "lib/query/useFuentesFronteras.ts",
  "lib/query/useFuentesNombradas.ts",
  "lib/query/useHierarchy.ts",
  "lib/query/useHistorico.ts",
  "lib/query/useIndicadorData.ts",
  "lib/query/useIndicadores.ts",
  "lib/query/useItemsB.ts",
  "lib/query/useMiembrosExternos.ts",
  "lib/query/useMovidos.ts",
  "lib/query/useNuevaVirtual.tsx",
  "lib/query/useProcedencia.ts",
  "lib/query/useProxyReasignacion.ts",
  "lib/query/useReasignacion.tsx",
  "lib/query/useReconciliarVista.ts",
  "lib/query/useSavedViews.ts",
  "lib/query/useSerieDato.ts",
  "lib/query/useSlice.ts",
  "lib/query/useSujetos.ts",
  "lib/query/useSyncSistemaClasificacion.ts",
  "lib/query/useTerritoryData.ts",
  "lib/query/useTiempoSlice.ts",
  "lib/query/useTrazaFormula.ts",
  "lib/query/useUbicacionesInferiores.ts",
  "lib/query/versionGeo.ts",
  "lib/store/clasesDatoSlice.ts",
  "lib/store/classificationSlice.ts",
  "lib/store/fusionSlice.ts",
  "lib/store/querySlice.ts",
  "lib/store/reasignacionSlice.ts",
  "lib/store/rotulos.ts",
  "lib/store/selectionSlice.ts",
  "lib/store/selectors.ts",
  "lib/store/versionsSlice.ts",
  "lib/store/workspaceSlice.ts",
  "lib/vista/resolverVista.ts",
  "lib/vista/urlVista.ts",
  "lib/vista/useVistaUrl.ts",
];

// i18n (docs/i18n.md): `next/link` y la navegación de Next solo a través de
// `lib/i18n/navegacion.tsx`, que es quien los envuelve.
const IMPORTS_I18N = [
  {
    name: "next/link",
    message: "Usa `Link` de @/lib/i18n/navegacion: pone el prefijo de idioma (docs/i18n.md).",
  },
  {
    name: "next/navigation",
    importNames: ["usePathname", "useRouter"],
    message: "Usa los de @/lib/i18n/navegacion: tienen en cuenta el prefijo de idioma (docs/i18n.md).",
  },
];
const SIN_IMPORTS_I18N = [...TESTS, "lib/i18n/navegacion.tsx"];

// Fronteras de los dominios (docs/nucleo.md § 8), con `no-restricted-imports`:
// - El núcleo (`lib/core/**` y `lib/datos/**`) no importa dominios ni componentes: un dominio se registra en el
//   núcleo, no al revés. Lo vigila también `lib/dominios/__tests__/fronteraNucleo.test.ts`. Ni
//   React, React DOM o los iconos de lucide en ejecución (`import type` sí): es TypeScript puro, y
//   un descriptor pide su icono por id (`IdIcono`).
// - El motor electoral (`lib/dominios/electoral/motor/`) solo se importa desde su dominio: el
//   resto de la app usa lo que el dominio registra. (`lib/i18n/navegacion.tsx` queda fuera, con
//   la regla de i18n.)
// Es la misma regla que la de i18n y, en flat config, dos bloques que la configuran para un
// fichero no se suman: el último pisa al primero. Por eso cada bloque lleva también las rutas de
// i18n (`restringirImports`) y los bloques van de lo general a lo concreto.
// `lib/dominios/__tests__/lintDominios.test.ts` comprueba la regla efectiva fichero a fichero.
const MENSAJE_NUCLEO_DOMINIOS =
  "El núcleo no importa dominios: el dominio se registra en el núcleo, no al revés (docs/nucleo.md § 8).";
export const FRONTERA_DOMINIOS = {
  dominios: {
    group: ["@/lib/dominios", "@/lib/dominios/**", "**/dominios/**"],
    message: MENSAJE_NUCLEO_DOMINIOS,
  },
  // El relativo que acaba en la carpeta (`../dominios`, `../../lib/dominios`). Con regex y no con
  // el glob `**/dominios`, que cogería también `@/lib/i18n/es/dominios` (textos, no un dominio).
  dominiosRelativo: { regex: "^(\\.\\./)+(lib/)?dominios$", message: MENSAJE_NUCLEO_DOMINIOS },
  componentes: {
    group: ["@/components", "@/components/**", "**/components", "**/components/**"],
    message: "El núcleo no importa componentes: es TypeScript puro (docs/nucleo.md § 8).",
  },
  // `react`, `react-dom` y `lucide-react`, también sus subrutas (`react/jsx-runtime`,
  // `react-dom/client`); no otros paquetes que empiecen igual (`react-markdown`).
  react: {
    regex: "^(react|react-dom|lucide-react)(/.*)?$",
    allowTypeImports: true,
    message:
      "El núcleo no importa React ni iconos en ejecución: es TypeScript puro (`import type` sí). Un descriptor pide su icono por id, `IdIcono`, y lo pinta la interfaz (docs/nucleo.md § 8).",
  },
  motorElectoral: {
    group: [
      "@/lib/dominios/electoral/motor",
      "@/lib/dominios/electoral/motor/**",
      "**/electoral/motor",
      "**/electoral/motor/**",
    ],
    message:
      "El motor electoral solo se usa desde su dominio (lib/dominios/electoral/): fuera, lo que el dominio registra (docs/nucleo.md § 8).",
  },
};
// Ficheros del núcleo que aún importan de `components/`, con los especificadores EXACTOS que
// pueden importar (hoy, constantes sin React de `components/workbench/disposicion.ts`). Cualquier
// otro import de componentes sigue prohibido en ellos. Solo encoge: si un fichero deja de importar
// un especificador permitido, `fronteraNucleo.test.ts` falla hasta que se quite de aquí.
export const NUCLEO_CON_COMPONENTES = {
  "lib/core/vistas.ts": ["@/components/workbench/disposicion"],
};

/** La frontera de componentes del núcleo salvo los especificadores exactos de `permitidos`. */
export function componentesSalvo(permitidos) {
  const literal = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const salvo = permitidos.map((p) => `(?!${literal(p)}$)`).join("");
  return { regex: `^${salvo}(.*/)?components(/.*)?$`, message: FRONTERA_DOMINIOS.componentes.message };
}

/** La `no-restricted-imports` de un bloque: las rutas de i18n más los patrones de frontera. */
function restringirImports(patterns) {
  const opciones = patterns.length > 0 ? { paths: IMPORTS_I18N, patterns } : { paths: IMPORTS_I18N };
  return { "no-restricted-imports": ["error", opciones] };
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  { plugins: { diseno, nucleo: PLUGIN_NUCLEO } },
  // Escala tipográfica (§4.3) y paleta cruda (§4.1, §4.7): error en todo el código de la app.
  {
    files: CODIGO_APP,
    ignores: TESTS,
    rules: {
      "diseno/texto-px": ["error", ...TEXTO_PX],
      "diseno/paleta-cruda": ["error", ...PALETA_CRUDA],
    },
  },
  // i18n (docs/i18n.md): números y textos con el idioma por parámetro, desde `lib/i18n/formato`.
  {
    files: CODIGO_APP,
    ignores: [...TESTS, "lib/i18n/formato.ts"],
    rules: {
      "diseno/formato-idioma": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name=/^(toLocaleString|toLocaleDateString|toLocaleTimeString|localeCompare)$/] > Literal[value=/^es/]",
          message: "Idioma fijo: usa lib/i18n/formato con el locale de la página (docs/i18n.md).",
        },
        {
          selector:
            "CallExpression[callee.property.name='replace'][arguments.0.value='.'][arguments.1.value=',']",
          message: "Decimal a mano: usa formatearFijo de lib/i18n/formato (docs/i18n.md).",
        },
      ],
    },
  },
  // i18n (docs/i18n.md): enlaces y rutas con el idioma puesto. `lib/i18n/navegacion.tsx` es
  // quien envuelve los originales.
  { files: CODIGO_APP, ignores: SIN_IMPORTS_I18N, rules: restringirImports([]) },
  // Fronteras de los dominios (docs/nucleo.md § 8): ver `FRONTERA_DOMINIOS`, arriba. De lo
  // general a lo concreto, porque cada bloque pisa la `no-restricted-imports` del anterior.
  {
    name: "dominios/motor-electoral",
    files: CODIGO_APP,
    ignores: [...SIN_IMPORTS_I18N, "lib/dominios/electoral/**"],
    rules: restringirImports([FRONTERA_DOMINIOS.motorElectoral]),
  },
  // `lib/datos/**` (la ruta general del dato, fase 5, P1) es núcleo igual: un dominio aporta sus
  // proveedores de datos desde `lib/dominios/servidor.ts` y la ruta se los pasa.
  {
    name: "dominios/frontera-nucleo",
    files: ["lib/core/**", "lib/datos/**"],
    ignores: TESTS,
    rules: restringirImports([
      FRONTERA_DOMINIOS.dominios,
      FRONTERA_DOMINIOS.dominiosRelativo,
      FRONTERA_DOMINIOS.componentes,
      FRONTERA_DOMINIOS.react,
    ]),
  },
  ...Object.entries(NUCLEO_CON_COMPONENTES).map(([fichero, permitidos]) => ({
    name: `dominios/frontera-nucleo-con-componentes:${fichero}`,
    files: [escaparGlob(fichero)],
    rules: restringirImports([
      FRONTERA_DOMINIOS.dominios,
      FRONTERA_DOMINIOS.dominiosRelativo,
      componentesSalvo(permitidos),
      FRONTERA_DOMINIOS.react,
    ]),
  })),
  // i18n (docs/i18n.md): sin texto cableado en los ficheros ya migrados.
  {
    files: I18N_MIGRADOS,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXText[value=/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/]",
          message: "Texto cableado en JSX: sácalo al diccionario con t() (docs/i18n.md).",
        },
        {
          selector:
            "JSXAttribute[name.name=/^(title|aria-label|placeholder|alt|label)$/] > Literal",
          message: "Atributo de texto cableado: usa t() (docs/i18n.md).",
        },
      ],
    },
  },
  // «Nada nuevo a medida» (docs/nucleo.md § 9): un bloque por regla, con su lista de permitidos.
  ...bloquesNucleo(leerAMedida(), { archivos: CODIGO_APP, excluidos: TESTS }),
]);

export default eslintConfig;
