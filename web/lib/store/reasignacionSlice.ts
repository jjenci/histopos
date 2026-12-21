// ─────────────────────────────────────────────────────────────────────────────
// Ubicaciones reasignadas y unidades virtuales: el CRUD de «Reasignar ubicaciones».
//
// Calcado de `fusionSlice` (ids cortos, paleta propia, tope duro): una reasignación es
// la segunda «funcionalidad de las ubicaciones» y vive en el mismo sitio que la
// primera —el escenario— por la misma razón: cambia cuáles son las cosas que el mapa
// pinta, así que se guarda con el análisis y se conserva en el navegador, fuera de
// la versión del escenario (`VersionEscenario`).
//
// Este slice solo guarda la INTENCIÓN. Que el nivel del padre sea el que toca, que no
// haya ciclos entre virtuales, o que el destino exista y esté cargado, lo decide el
// núcleo puro (`lib/core/reasignacion.ts`) en el momento de componer la jerarquía. Aquí
// solo se rechaza lo que NUNCA puede ser verdad, sea cual sea el catálogo: un tope
// superado, fechas al revés, la misma reasignación dos veces, dos que dicen cosas
// distintas del mismo hijo al mismo tiempo, o una virtual colgada (directa o
// indirectamente) de sí misma. Que el destino sea de la rama correcta lo valida la UI
// con el núcleo (`validarReasignacion`, `validarMoverVirtual`) antes de llamar aquí.
// ─────────────────────────────────────────────────────────────────────────────

import type { StateCreator } from "zustand";
import { conSeleccion } from "./selectionSlice";
import { alCambiarDeNivel } from "./viewSlice";
import type { AppState, ReasignacionSlice } from "./types";
import type { Miembro, UbicacionReasignada, UbicacionVirtual } from "@/lib/types";
import { VIR_PREFIX, codigoOficial, idVirtualDe } from "@/lib/core/ambito";
import { MAX_REASIGNACIONES, MAX_VIRTUALES, VIRTUAL_COLORS } from "@/lib/core/reasignacion";
import { t } from "@/lib/i18n";

// La paleta y los topes viven en el núcleo (`core/reasignacion.ts`), que es quien decide
// qué es una virtual válida; aquí se reexportan para que la UI los importe de este
// slice igual que importa `MAX_FUSIONES` de `fusionSlice`.
export { MAX_REASIGNACIONES, MAX_VIRTUALES, VIRTUAL_COLORS };

const VIR = VIR_PREFIX;

function makeId(): string {
  return Math.random().toString(36).slice(2, 9);
}

/** Primer color de la paleta que ninguna virtual usa; si se agotan, vuelve a empezar. */
function siguienteColor(virtuales: UbicacionVirtual[]): string {
  const usados = new Set(virtuales.map((v) => v.color));
  return (
    VIRTUAL_COLORS.find((c) => !usados.has(c)) ??
    VIRTUAL_COLORS[virtuales.length % VIRTUAL_COLORS.length]
  );
}

const mismoMiembro = (a: Miembro, b: Miembro) => a.nivel === b.nivel && a.codigo === b.codigo;

/** Id de la virtual a la que apunta `m` (`VIR:x`, también con prefijo de agregado). */
const idVirtual = (m: Miembro | null): string | null => (m ? idVirtualDe(m.codigo) : null);

/**
 * ¿Cuelga `desde` (o es) de la virtual `id`, subiendo por los padres que el escenario
 * declara? De una virtual sube por su `padre`; de una unidad real, por los padres de sus
 * reasignaciones (de cualquier año). Sin catálogo no se sabe el padre base de una real,
 * pero tampoco hace falta: la base no cuelga nada de una virtual. Con visitados, por si
 * un workspace importado trae un ciclo.
 */
function cuelgaDe(
  desde: Miembro | null,
  id: string,
  virtuales: readonly UbicacionVirtual[],
  reasignaciones: readonly UbicacionReasignada[],
): boolean {
  const porId = new Map(virtuales.map((v) => [v.id, v]));
  const vistos = new Set<string>();
  const pila: Miembro[] = desde ? [desde] : [];
  while (pila.length > 0) {
    const m = pila.pop()!;
    const k = `${m.nivel}:${codigoOficial(m.codigo)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    const vid = idVirtual(m);
    if (vid === id) return true;
    if (vid !== null) {
      const p = porId.get(vid)?.padre;
      if (p) pila.push(p);
      continue;
    }
    for (const r of reasignaciones) if (mismoMiembro(r.hijo, m)) pila.push(r.padre);
  }
  return false;
}

/** `desde`/`hasta` normalizados: ausente = `null` = sin límite. */
const lim = (n: number | null | undefined): number | null => (n == null ? null : n);

/** Un año de calendario: entero finito. */
const esAnio = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** `desde >= hasta` deja un rango vacío; con algún extremo abierto nunca lo está. */
function rangoValido(desde: number | null, hasta: number | null): boolean {
  if (desde !== null && !esAnio(desde)) return false;
  if (hasta !== null && !esAnio(hasta)) return false;
  return desde === null || hasta === null || desde < hasta;
}

/**
 * ¿Se pisan dos rangos `[desde, hasta)`? Con `hasta` exclusivo, «hasta 2000» y
 * «desde 2000» NO se pisan (es el `daterange [)` de la base). `null` es infinito.
 */
function seSolapan(
  a: { desde: number | null; hasta: number | null },
  b: { desde: number | null; hasta: number | null },
): boolean {
  const aEmpiezaAntesDeQueB = b.hasta === null || (a.desde ?? -Infinity) < b.hasta;
  const bEmpiezaAntesDeQueA = a.hasta === null || (b.desde ?? -Infinity) < a.hasta;
  return aEmpiezaAntesDeQueB && bEmpiezaAntesDeQueA;
}

/** ¿Algún otro movimiento del MISMO hijo rige a la vez que éste? */
function chocaConOtra(
  lista: UbicacionReasignada[],
  hijo: Miembro,
  rango: { desde: number | null; hasta: number | null },
  ignorarId?: string,
): boolean {
  return lista.some(
    (o) =>
      o.id !== ignorarId &&
      mismoMiembro(o.hijo, hijo) &&
      seSolapan({ desde: lim(o.desde), hasta: lim(o.hasta) }, rango),
  );
}

/** ¿Apunta la selección (`VIR:x` o su espejo del mapa `AGG:<nivel>:VIR:x`) a una de estas virtuales? */
function seleccionaVirtual(
  s: Pick<AppState, "selectedCodigo" | "seleccion">,
  ids: Set<string>,
): boolean {
  const codigos = [s.selectedCodigo, s.seleccion?.codigo];
  return codigos.some((c) => {
    const id = typeof c === "string" ? idVirtualDe(c) : null;
    return id !== null && ids.has(id);
  });
}

/**
 * El `drillPath` sin los pasos que entran en una virtual muerta: se corta en el primero y
 * la vista vuelve al nivel de ese paso (donde la virtual era una unidad más). `{}` si no
 * hay nada que podar.
 */
function podarDrill(s: AppState, muertas: Set<string>): Partial<AppState> {
  // El slice se monta solo en los tests: sin `viewSlice` no hay `drillPath` que podar.
  if (!s.drillPath || s.drillPath.length === 0) return {};
  const i = s.drillPath.findIndex((d) => {
    const id = idVirtualDe(d.codigo);
    return id !== null && muertas.has(id);
  });
  if (i < 0) return {};
  const nivel = s.drillPath[i].nivel;
  return { drillPath: s.drillPath.slice(0, i), nivel, ...alCambiarDeNivel(s, nivel) };
}

export const createReasignacionSlice: StateCreator<AppState, [], [], ReasignacionSlice> = (
  set,
  get,
) => ({
  reasignaciones: [],
  virtuales: [],

  crearReasignacion: (r) => {
    const { reasignaciones } = get();
    if (reasignaciones.length >= MAX_REASIGNACIONES) return null;
    const rango = { desde: lim(r.desde), hasta: lim(r.hasta) };
    if (!rangoValido(rango.desde, rango.hasta)) return null;
    // Mover una ubicación dentro de sí misma no es un movimiento.
    if (mismoMiembro(r.hijo, r.padre)) return null;
    // Cubre el duplicado exacto (mismo hijo, mismo padre, mismo rango) y, además, dos
    // padres distintos para el mismo hijo a la vez: la jerarquía solo admite uno.
    // Rangos disjuntos del mismo hijo sí valen («hasta 2000 → A», «desde 2000 → B»).
    if (chocaConOtra(reasignaciones, r.hijo, rango)) return null;
    const id = makeId();
    set({ reasignaciones: [...reasignaciones, { ...r, id }] });
    return id;
  },

  borrarReasignacion: (id) =>
    set((s) => ({ reasignaciones: s.reasignaciones.filter((r) => r.id !== id) })),

  setRangoReasignacion: (id, desde, hasta) =>
    set((s) => {
      const actual = s.reasignaciones.find((r) => r.id === id);
      if (!actual) return {};
      const rango = { desde: lim(desde), hasta: lim(hasta) };
      // Un rango vacío, o uno que pisa otro movimiento del mismo hijo, se rechaza sin
      // tocar nada: la UI vuelve a pintar el valor anterior.
      if (!rangoValido(rango.desde, rango.hasta)) return {};
      if (chocaConOtra(s.reasignaciones, actual.hijo, rango, id)) return {};
      return {
        reasignaciones: s.reasignaciones.map((r) =>
          r.id === id ? { ...r, desde: rango.desde, hasta: rango.hasta } : r,
        ),
      };
    }),

  crearVirtual: ({ nivel, label, padre, color }) => {
    const { virtuales } = get();
    if (virtuales.length >= MAX_VIRTUALES) return null;
    const id = makeId();
    set({
      virtuales: [
        ...virtuales,
        {
          id,
          nivel,
          label: label.trim() || t("datos.rotulos.unidadN", { n: virtuales.length + 1 }),
          color: color ?? siguienteColor(virtuales),
          padre,
        },
      ],
    });
    return id;
  },

  renombrarVirtual: (id, label) =>
    set((s) => ({
      virtuales: s.virtuales.map((v) => (v.id === id ? { ...v, label } : v)),
    })),

  borrarVirtual: (id) =>
    set((s) => {
      if (!s.virtuales.some((v) => v.id === id)) return {};
      // Cascada: las virtuales que colgaban de ésta (y las que colgaban de ellas…) no
      // pueden sobrevivir con un padre que ya no existe. Punto fijo, no recursión: la
      // lista es corta (`MAX_VIRTUALES`). Una sin padre (nivel más alto) no cuelga de
      // nadie y solo muere si es la borrada.
      const muertas = new Set([id]);
      for (let crece = true; crece; ) {
        crece = false;
        for (const v of s.virtuales) {
          if (muertas.has(v.id)) continue;
          const pid = idVirtual(v.padre);
          if (pid !== null && muertas.has(pid)) {
            muertas.add(v.id);
            crece = true;
          }
        }
      }
      return {
        virtuales: s.virtuales.filter((v) => !muertas.has(v.id)),
        // Las reasignaciones que apuntaban a una virtual muerta desaparecen: sus hijos
        // vuelven a casa (a la arista base), que es lo que «deshacer» tiene que querer
        // decir.
        // Con `idVirtual`, no `startsWith("VIR:")`: un padre `AGG:<nivel>:VIR:x` también es la x.
        reasignaciones: s.reasignaciones.filter((r) => {
          const pid = idVirtual(r.padre);
          return pid === null || !muertas.has(pid);
        }),
        // Como `borrarFusion`: no dejar el Inspector clavado en una unidad inexistente.
        ...(seleccionaVirtual(s, muertas) ? conSeleccion(null, s) : {}),
        // Ni el mapa dentro de un ámbito que ya no existe: si se había entrado en la
        // virtual (`drillPath`), se sube a la vista donde estaba, como haría `drillUp`.
        // Dejar el camino muerto pintaba un mapa vacío sin error ni spinner.
        ...podarDrill(s, muertas),
      };
    }),

  crearVirtualConHijos: ({ nivel, label, padre, hijos, desde, hasta }) => {
    const { virtuales, reasignaciones } = get();
    if (hijos.length === 0) return null;
    if (virtuales.length >= MAX_VIRTUALES) return null;
    const rango = { desde: lim(desde), hasta: lim(hasta) };
    if (!rangoValido(rango.desde, rango.hasta)) return null;
    // Una unidad virtual se hace de hijos de UN nivel, y de cada uno una sola vez: dos
    // niveles darían una virtual con dos ramas por debajo (`childLevel` no sabría cuál)
    // y un hijo repetido, dos aristas del mismo hijo.
    if (hijos.some((h) => h.nivel !== hijos[0].nivel)) return null;
    if (new Set(hijos.map((h) => codigoOficial(h.codigo))).size !== hijos.length) return null;
    // Los hijos virtuales (anidadas) no se reasignan: se RECUELGAN (su `padre` pasa a ser
    // la nueva). El hijo de una reasignación es siempre real (cabecera del núcleo).
    const reales = hijos.filter((h) => idVirtual(h) === null);
    const idsHijas = new Set(hijos.map(idVirtual).filter((x): x is string => x !== null));
    const porId = new Map(virtuales.map((v) => [v.id, v]));
    // Una hija que no existe, o que es de otro nivel que el declarado, no puede
    // recolgarse: la virtual nacería con un hijo fantasma.
    for (const vid of idsHijas) {
      const v = porId.get(vid);
      if (!v || v.nivel !== hijos[0].nivel) return null;
    }
    // Ciclo: si el padre nuevo cuelga de una de las hijas, recolgarla bajo la nueva
    // cerraría el círculo (hija → nueva → padre → … → hija).
    for (const vid of idsHijas) if (cuelgaDe(padre, vid, virtuales, reasignaciones)) return null;
    // Todas o ninguna: el tope cuenta las N reasignaciones de golpe, no la primera.
    if (reasignaciones.length + reales.length > MAX_REASIGNACIONES) return null;
    if (reales.some((h) => chocaConOtra(reasignaciones, h, rango))) return null;

    // UNA sola escritura: si fueran varias (`crearVirtual`, un `crearReasignacion` por
    // hijo y un `moverVirtual` por hija), un fallo a medias dejaría una virtual con parte
    // de sus hijos, o huérfana sin ninguno.
    const id = makeId();
    const destino: Miembro = { nivel, codigo: `${VIR}${id}` };
    const fechas = {
      ...(rango.desde !== null ? { desde: rango.desde } : {}),
      ...(rango.hasta !== null ? { hasta: rango.hasta } : {}),
    };
    set({
      virtuales: [
        ...virtuales.map((v) => (idsHijas.has(v.id) ? { ...v, padre: destino } : v)),
        {
          id,
          nivel,
          label: label.trim() || t("datos.rotulos.unidadN", { n: virtuales.length + 1 }),
          color: siguienteColor(virtuales),
          padre,
        },
      ],
      reasignaciones: [
        ...reasignaciones,
        ...reales.map((hijo) => ({ id: makeId(), hijo, padre: destino, ...fechas })),
      ],
    });
    return id;
  },

  moverVirtual: (id, padre) => {
    const { virtuales, reasignaciones } = get();
    const v = virtuales.find((x) => x.id === id);
    if (!v) return false;
    const actual = v.padre;
    if (actual === null ? padre === null : padre !== null && mismoMiembro(actual, padre)) return false;
    // Meterla bajo sí misma o bajo una descendiente suya dejaría su cadena de padres sin
    // raíz: el núcleo la daría por muerta y con ella a todos sus hijos, sin aviso.
    if (cuelgaDe(padre, id, virtuales, reasignaciones)) return false;
    set({ virtuales: virtuales.map((x) => (x.id === id ? { ...x, padre } : x)) });
    return true;
  },

  // «Independizar» es la virtual de UN hijo colgada del abuelo: misma escritura única.
  independizar: (hijo, abuelo, nivelIntermedio, label) =>
    get().crearVirtualConHijos({ nivel: nivelIntermedio, label, padre: abuelo, hijos: [hijo] }),
});

const esMiembroEstructural = (m: unknown): m is Miembro =>
  !!m &&
  typeof m === "object" &&
  typeof (m as Miembro).nivel === "string" &&
  typeof (m as Miembro).codigo === "string";

/** `undefined`, `null` o un año entero. */
const esLimite = (n: unknown): boolean => n === undefined || n === null || esAnio(n);

/**
 * Guard estructural de una reasignación persistida (localStorage o escenario de BD).
 * Solo la forma: que el nivel del padre cuadre con el catálogo lo juzga el núcleo.
 * Un rango vacío o al revés (`desde >= hasta`) sí se rechaza aquí, porque no puede
 * tener un significado alternativo.
 */
export function esUbicacionReasignada(x: unknown): x is UbicacionReasignada {
  if (!x || typeof x !== "object") return false;
  const r = x as Partial<UbicacionReasignada>;
  return (
    typeof r.id === "string" &&
    esMiembroEstructural(r.hijo) &&
    esMiembroEstructural(r.padre) &&
    // `origen` opcional, pero si viene tiene que ser una unidad: un workspace importado con
    // uno malformado reventaría `canon()` dentro de `useHierarchy`.
    (r.origen === undefined || esMiembroEstructural(r.origen)) &&
    esLimite(r.desde) &&
    esLimite(r.hasta) &&
    rangoValido(lim(r.desde), lim(r.hasta)) &&
    (r.label === undefined || typeof r.label === "string") &&
    (r.nombres === undefined || esNombres(r.nombres))
  );
}

/** `{ hijo?: string; padre?: string }`: solo nombres para enseñar, nada más. */
function esNombres(x: unknown): boolean {
  if (!x || typeof x !== "object") return false;
  const n = x as { hijo?: unknown; padre?: unknown };
  return (
    (n.hijo === undefined || typeof n.hijo === "string") &&
    (n.padre === undefined || typeof n.padre === "string")
  );
}

/** Guard estructural de una unidad virtual persistida. */
export function esUbicacionVirtual(x: unknown): x is UbicacionVirtual {
  if (!x || typeof x !== "object") return false;
  const v = x as Partial<UbicacionVirtual>;
  return (
    typeof v.id === "string" &&
    typeof v.nivel === "string" &&
    typeof v.label === "string" &&
    typeof v.color === "string" &&
    // `null` = sin padre (nivel más alto). Que el nivel lo permita lo juzga el núcleo
    // (`estaEnraizada`); ausente (`undefined`) sigue siendo un dato roto.
    (v.padre === null || esMiembroEstructural(v.padre))
  );
}
