import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
// Por su efecto: instala en el núcleo el catálogo de medidas de los dominios encendidos antes de
// que el store sanee nada de lo persistido (`sanearDato` pregunta al catálogo).
import "@/lib/dominios/registro";
import type { AppState, WbSeccion, WbVista } from "./types";
import { createViewSlice } from "./viewSlice";
import { createTiempoSlice } from "./tiempoSlice";
import { createEleccionSlice } from "./eleccionSlice";
import { createContextoSlice } from "./contextoSlice";
import { sanearDato } from "./workspaceSchema";
import { sanearSeleccion } from "@/lib/core/seleccionDatos";
import { vistaParaCartografia } from "@/lib/core/datoActivo";
import { medidasAGuardar } from "@/lib/core/medida";
import { createSelectionSlice } from "./selectionSlice";
import { createFusionSlice, sanearFusiones } from "./fusionSlice";
import {
  createReasignacionSlice,
  esUbicacionReasignada,
  esUbicacionVirtual,
} from "./reasignacionSlice";
import { createUiSlice } from "./uiSlice";
import { createVersionsSlice } from "./versionsSlice";
import { crearAccionesEscenarioElectoral } from "@/lib/dominios/electoral/escenarioSlice";
import { createQuerySlice } from "./querySlice";
import { createClassificationSlice } from "./classificationSlice";
import { createClasesDatoSlice } from "./clasesDatoSlice";
import { createFormulasSlice } from "./formulasSlice";
import { sanearFormulas } from "@/lib/core/formula";
import { sanearClasificacionesDato } from "@/lib/core/clasesDato";
import { createWorkspaceSlice } from "./workspaceSlice";
import { createWorkbenchSlice } from "./workbenchSlice";
import { createInspectorSlice } from "./inspectorSlice";
import { createVistasSlice } from "./vistasSlice";
import { VERSION_LAYOUT, migrarLayout } from "./migraciones";
import { capasBaseDe } from "@/lib/map/capasBase";
import { almacenLayout } from "./persistencia";
import { esPestanaRegistrada, VISTAS } from "@/components/workbench/disposicion";
import { inspectorPresets, PRESET_DEFECTO, itemsDePreset, sanearItems } from "@/lib/core/inspectorFields";
import type { Clasificacion } from "@/lib/clasificacion";
import { clasificacionPorDefecto, migrarPactometro } from "@/lib/clasificacion";
import { REGISTRO } from "@/lib/dominios/registro";

// ── Validadores del chrome del workbench persistido ──────────────────────────

// "comparacion" = sección Grupos (id histórico: se conserva porque viaja en el
// estado persistido del navegador; renombrarlo exigiría migrar el persist).
// "funcionalidades" ya no es una sección (vive dentro de Grupos): la migración v8 la
// convierte en "comparacion" antes de llegar aquí, y lo que aun así la traiga se descarta.
const WB_SECCIONES = new Set<string>([
  "datos",
  "query",
  "comparacion",
  "clasificador",
  "escenarios",
] satisfies WbSeccion[]);
const WB_VISTAS = new Set<string>(VISTAS);

export const useAppStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createViewSlice(...a),
      ...createTiempoSlice(...a),
      ...createEleccionSlice(...a),
      ...createContextoSlice(...a),
      ...createSelectionSlice(...a),
      ...createFusionSlice(...a),
      ...createReasignacionSlice(...a),
      ...createUiSlice(...a),
      ...createVersionsSlice(...a),
      // Las operaciones electorales del escenario (swing, trasvases, reparto, ediciones): del
      // módulo del dominio (E18). Están aunque el dominio esté apagado: nadie las llama.
      ...crearAccionesEscenarioElectoral(...a),
      ...createQuerySlice(...a),
      ...createClassificationSlice(...a),
      ...createClasesDatoSlice(...a),
      ...createFormulasSlice(...a),
      ...createWorkspaceSlice(...a),
      ...createWorkbenchSlice(...a),
      ...createInspectorSlice(...a),
      ...createVistasSlice(...a),
    }),
    {
      name: "datamaps-layout",
      // No es `localStorage` a secas: las escrituras esperan a que `useVistaUrl`
      // rehidrate y decida la vista (ver `./persistencia.ts`).
      storage: createJSONStorage(() => almacenLayout),
      // Evita mismatch de hidratación SSR. Workbench llama a rehydrate() en useEffect.
      skipHydration: true,
      // El tema no vive en este almacén (clave aparte, `datamaps-theme`), pero se
      // recoge en el mismo momento y por la misma razón: tras hidratar, nunca al crear
      // el store (ver `uiSlice.ts`).
      onRehydrateStorage: () => (state) => state?.sincronizarTema(),
      // Qué cambia en cada versión y por qué, en `./migraciones.ts` (módulo aparte
      // para poder probar la cadena: importar este archivo crea el store).
      version: VERSION_LAYOUT,
      migrate: migrarLayout,
      partialize: (s) => ({
        // Clasificaciones de usuario y pactómetro; la del sistema se re-siembra al cargar.
        clasificaciones: s.clasificaciones.filter(
          (c) => c.fuente === "usuario" || c.fuente === "pactometro",
        ),
        activeClasificacionId: s.activeClasificacionId,
        // Clases de valor de indicadores: como las clasificaciones, son análisis que
        // el usuario construyó a mano y se conservan entre sesiones.
        clasificacionesDato: s.clasificacionesDato,
        clasificacionDatoActivaId: s.clasificacionDatoActivaId,
        formulas: s.formulas,
        onboardingDismissed: s.onboardingDismissed,
        // EL DATO ACTIVO (v4): qué se mide, con qué recorte y de qué edición del
        // dataset. Es configuración, no navegación: `nivel`, `eleccionId`,
        // `drillPath` y las simulaciones siguen SIN persistirse a propósito (son
        // navegación o estado de sesión).
        // Las medidas, en su forma guardada de siempre (las cruzadas con `eleccionId`; fase 5, P8c1): un
        // build anterior lee este almacén igual.
        dato: medidasAGuardar(s.dato),
        // La selección de datos activos: los datos elegidos, cada uno con su recorte.
        datosSeleccion: medidasAGuardar(s.datosSeleccion),
        datoEnMapa: medidasAGuardar(s.datoEnMapa),
        autocompletar: s.autocompletar,
        // Chrome del workbench: qué enseña el lienzo y el panel de datos.
        wbSeccion: s.wbSeccion,
        wbVista: s.wbVista,
        wbPanelTab: s.wbPanelTab,
        // El ancho que el usuario le dio al panel. Es preferencia de presentación del
        // navegador, como la vista: no viaja en el escenario ni en la URL.
        wbPanelAncho: s.wbPanelAncho,
        // Qué campos/relaciones muestra el Inspector (selección predeterminada + edición
        // del usuario). Vive en el navegador: no es parte del escenario guardado.
        inspectorPresetId: s.inspectorPresetId,
        inspectorPresetManual: s.inspectorPresetManual,
        inspectorItems: medidasAGuardar(s.inspectorItems),
        // Cómo se dibujan los grupos sobre el mapa (ver/ocultar, relleno/frontera):
        // preferencia de presentación del navegador, como el chrome del workbench.
        gruposVisibles: s.gruposVisibles,
        gruposEstilo: s.gruposEstilo,
        // Frontera gruesa del nivel superior: mismo carácter (mueble, no pregunta), así
        // que no viaja en el escenario ni en la URL. Campo opcional con defecto:
        // `VERSION_LAYOUT` no sube.
        fronterasSuperiores: s.fronterasSuperiores,
        fusionesVisibles: s.fusionesVisibles,
        // Qué se ve del mapa base (fronteras, ciudades, carreteras de hoy), una selección
        // para el presente y otra para la cartografía histórica: mueble, no pregunta.
        // Campos opcionales con defecto: `VERSION_LAYOUT` no sube.
        mapaBase: s.mapaBase,
        mapaBaseHist: s.mapaBaseHist,
        // Las ubicaciones fusionadas SÍ se conservan en el navegador, a diferencia de
        // los grupos: una fusión cambia cuáles son las unidades del mapa, y encontrarse
        // el mapa distinto tras recargar sería peor que tener que recrearla. También
        // viaja en el escenario (`WorkspacePayload.fusiones`).
        fusiones: s.fusiones,
        // Igual que las fusiones y por la misma razón: mover Burgos a La Rioja cambia
        // cuáles son las unidades del mapa, y que una recarga lo deshiciera en silencio
        // sería peor que tener que recrearlo. Van JUNTAS: una reasignación puede colgar
        // de una virtual (`VIR:<id>`), y sin ella quedaría huérfana. También viajan en
        // el escenario (`WorkspacePayload.reasignaciones` y `.virtuales`).
        reasignaciones: s.reasignaciones,
        virtuales: s.virtuales,
        // El tema se persiste aparte (localStorage `datamaps-theme`) para el
        // script anti-flash de layout.tsx.
      }),
      merge: (persisted, current) => {
        const p = persisted as
          | {
              clasificaciones?: unknown;
              activeClasificacionId?: unknown;
              clasificacionesDato?: unknown;
              clasificacionDatoActivaId?: unknown;
              formulas?: unknown;
              onboardingDismissed?: unknown;
              wbSeccion?: unknown;
              wbVista?: unknown;
              wbPanelTab?: unknown;
              wbPanelAncho?: unknown;
              inspectorPresetId?: unknown;
              inspectorPresetManual?: unknown;
              inspectorItems?: unknown;
              dato?: unknown;
              datosSeleccion?: unknown;
              datoEnMapa?: unknown;
              autocompletar?: unknown;
              gruposVisibles?: unknown;
              gruposEstilo?: unknown;
              fronterasSuperiores?: unknown;
              fusionesVisibles?: unknown;
              mapaBase?: unknown;
              mapaBaseHist?: unknown;
              fusiones?: unknown;
              reasignaciones?: unknown;
              virtuales?: unknown;
            }
          | null;
        if (!p) return current;

        // Selección del Inspector: se acepta si el preset existe y los items son válidos
        // (un formato viejo o corrupto se descarta y se cae al preset). Una selección
        // vacía es legítima (el usuario quitó todo), pero `null` = nunca persistida. La de
        // un navegador anterior a la v9 ya no llega aquí (`migraciones.ts`): lo que llega lo
        // eligió el usuario con las secciones de hoy, y se respeta tal cual.
        const inspectorPresetId =
          typeof p.inspectorPresetId === "string" &&
          inspectorPresets().some((x) => x.id === p.inspectorPresetId)
            ? p.inspectorPresetId
            : PRESET_DEFECTO;
        const inspectorItems = sanearItems(p.inspectorItems) ?? itemsDePreset(inspectorPresetId);

        // Re-siembra las de los dominios encendidos + restaura las de usuario y el pactómetro.
        const persistedClasifs = Array.isArray(p.clasificaciones)
          ? (p.clasificaciones as Clasificacion[])
              .filter(
                (c) =>
                  c &&
                  c.editable === true &&
                  (c.fuente === "usuario" || c.fuente === "pactometro") &&
                  Array.isArray(c.grupos),
              )
              // Migración suave: el pactómetro antiguo solo tenía 1 grupo ("a favor");
              // se completa con "en contra" y "abstención" conservando las siglas.
              .map(migrarPactometro)
          : [];
        // Las que siembran los dominios encendidos (`Dominio.clasificaciones`; con el electoral, la
        // del sistema y el pactómetro), delante. Una editable que venía persistida (el pactómetro)
        // se queda la persistida; si no, vacía, de fábrica. La del sistema no se persiste, pero
        // `merge` también corre al re-hidratar («Volver a lo mío»): ahí `current` ya tiene la
        // cargada de la BD, y el efecto que la trae no se repite. Reconstruirla la devolvería a la
        // de fábrica. Con el dominio apagado no se siembra nada y quedan solo las persistidas.
        const sembradas = REGISTRO.clasificacionesIniciales()
          .filter((c) => !persistedClasifs.some((x) => x.id === c.id))
          .map((c) => (c.editable ? c : (current.clasificaciones.find((x) => x.id === c.id) ?? c)));
        const clasificaciones: Clasificacion[] = [...sembradas, ...persistedClasifs];
        const persistedActive =
          typeof p.activeClasificacionId === "string" ? p.activeClasificacionId : null;
        const activeClasificacionId = clasificaciones.some((c) => c.id === persistedActive)
          ? persistedActive
          : clasificacionPorDefecto(clasificaciones);

        // Clases de valor: solo las bien formadas, y la activa solo si sigue existiendo.
        const clasificacionesDato = sanearClasificacionesDato(p.clasificacionesDato);
        const clasificacionDatoActivaId =
          typeof p.clasificacionDatoActivaId === "string" &&
          clasificacionesDato.some((c) => c.id === p.clasificacionDatoActivaId)
            ? p.clasificacionDatoActivaId
            : null;

        // Una forma corrupta o de otra versión cae al dato inicial en vez de
        // dejar la aplicación mirando algo que no existe.
        const guardado = sanearDato(p.dato) ?? current.dato;
        // La lente no se persiste, el dato sí: casan al rehidratar (un resultado electoral
        // guardado se pinta con la lente del ganador, no con el mapa político de arranque), y con
        // las fronteras que haya (al volver a lo propio sobre unas históricas, lo electoral cae).
        // El dato de un navegador anterior a la v9 ya no llega aquí (`migraciones.ts`).
        const vista = vistaParaCartografia(guardado.metrica, current.lens, current.fuenteFronteras ?? null);
        const dato = vista.metrica === guardado.metrica ? guardado : { ...guardado, metrica: vista.metrica };

        return {
          ...current,
          clasificaciones,
          activeClasificacionId,
          clasificacionesDato,
          clasificacionDatoActivaId,
          formulas: Array.isArray(p.formulas) ? sanearFormulas(p.formulas) : current.formulas,
          // Solo un `false` EXPLÍCITO reabre la tarjeta (el usuario la pidió con el
          // botón de ayuda y recargó). Un estado persistido de antes de que existiera
          // la bandera no la trae de vuelta: `p.onboardingDismissed === true` daba
          // `false` para `undefined` y habría deshecho el valor por defecto nuevo.
          onboardingDismissed:
            typeof p.onboardingDismissed === "boolean"
              ? p.onboardingDismissed
              : current.onboardingDismissed,
          wbSeccion:
            typeof p.wbSeccion === "string" && WB_SECCIONES.has(p.wbSeccion)
              ? (p.wbSeccion as WbSeccion)
              : p.wbSeccion === null
                ? null
                : current.wbSeccion,
          wbVista:
            typeof p.wbVista === "string" && WB_VISTAS.has(p.wbVista)
              ? (p.wbVista as WbVista)
              : current.wbVista,
          // Del núcleo o de un dominio encendido (`WbDockTab`); la que no se vea con lo que se
          // mira la resuelve el panel, que cae en la primera visible.
          wbPanelTab: esPestanaRegistrada(p.wbPanelTab) ? p.wbPanelTab : current.wbPanelTab,
          // No se acota aquí: el rango numérico vive en `setWbPanelAncho` y el techo
          // visual lo pone el CSS (siempre queda una franja de mapa), que además se
          // recalcula solo si esta pantalla es más estrecha que aquella en la que se
          // guardó el valor. Aquí solo se descarta lo que no es un número usable.
          wbPanelAncho:
            typeof p.wbPanelAncho === "number" && Number.isFinite(p.wbPanelAncho)
              ? p.wbPanelAncho
              : current.wbPanelAncho,
          inspectorPresetId,
          // Quien nunca eligió preset a mano (o viene de una versión anterior a que
          // el Inspector siguiera al dominio) empieza siguiéndolo.
          inspectorPresetManual: p.inspectorPresetManual === true,
          inspectorItems,
          dato,
          lens: vista.lens,
          // La selección, encajada con el dato (que manda). Un estado de antes de
          // que existiera la selección queda con el dato como única entrada.
          ...sanearSeleccion(p.datosSeleccion, p.datoEnMapa, dato, sanearDato),
          autocompletar:
            typeof p.autocompletar === "boolean" ? p.autocompletar : current.autocompletar,
          gruposVisibles:
            typeof p.gruposVisibles === "boolean" ? p.gruposVisibles : current.gruposVisibles,
          gruposEstilo:
            p.gruposEstilo === "relleno" || p.gruposEstilo === "frontera"
              ? p.gruposEstilo
              : current.gruposEstilo,
          // `marcaDerivados` (Normal / Suave de la trama de reconstruido) se retiró con la
          // trama: un layout guardado antes lo trae y aquí se ignora, porque `merge` solo
          // copia los campos que conoce; la siguiente escritura ya no lo lleva. Por eso
          // `VERSION_LAYOUT` no sube.
          fronterasSuperiores:
            typeof p.fronterasSuperiores === "boolean"
              ? p.fronterasSuperiores
              : current.fronterasSuperiores,
          fusionesVisibles:
            typeof p.fusionesVisibles === "boolean"
              ? p.fusionesVisibles
              : current.fusionesVisibles,
          mapaBase: capasBaseDe(p.mapaBase, current.mapaBase),
          mapaBaseHist: capasBaseDe(p.mapaBaseHist, current.mapaBaseHist),
          fusiones: Array.isArray(p.fusiones)
            ? sanearFusiones(p.fusiones)
            : current.fusiones,
          reasignaciones: Array.isArray(p.reasignaciones)
            ? p.reasignaciones.filter(esUbicacionReasignada)
            : current.reasignaciones,
          virtuales: Array.isArray(p.virtuales)
            ? p.virtuales.filter(esUbicacionVirtual)
            : current.virtuales,
        };
      },
    },
  ),
);
