"use client";

/**
 * «Cambiar de unidad superior (solo en este escenario)», desde el mapa.
 *
 * Solo añade una `UbicacionReasignada` al workspace (`reasignacionSlice`) —o, si lo que se
 * mueve es una unidad virtual, reescribe su padre con `moverVirtual`—, así que se deshace
 * con una × en Grupos › Unidades del escenario y no toca la base de datos ni invalida ninguna caché: lo
 * único de red que hace son los GET públicos de las unidades candidatas. Es genérico por
 * nivel: la unidad que se mueve puede ser de cualquiera que tenga uno por encima.
 *
 * Qué se puede elegir lo decide el núcleo (`destinosValidos`, `destinosValidosVirtual`) y
 * qué se puede crear, también (`validarReasignacion`, `validarMoverVirtual`): el diálogo
 * solo traduce el motivo a una frase. Así la regla «una comunidad no puede colgar de
 * Francia» o «esto cerraría un ciclo» vive en un único sitio testeado y no en un `if` de
 * la interfaz.
 *
 * También exporta `useNombreDeMiembro` / `useNombreDeAmbito`: nombrar una unidad cualquiera
 * (sección, municipio, provincia, comunidad, país, subregión, división o virtual) sin
 * importar en qué nivel está la vista. Lo necesitan el diálogo, la tarjeta de
 * Reasignar (Grupos › Unidades del escenario), el Inspector y la comparación del mapa, y escribirlo cuatro veces sería
 * cuatro sitios en que un nombre puede salir distinto.
 */

import { useCallback, useMemo, useState } from "react";
import DialogoElegirPadre from "@/components/map/DialogoElegirPadre";
import { useAppStore } from "@/lib/store";
import { MAX_REASIGNACIONES } from "@/lib/store/reasignacionSlice";
import { useTerritoryInteraction } from "@/lib/store/useTerritoryInteraction";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { codigoOficial, esVirtual, virtualCode } from "@/lib/core/ambito";
import { useQuery } from "@tanstack/react-query";
import { esClaveEntidad } from "@/lib/core/clave";
import { cartografiaDe } from "@/lib/core/cartografia";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { consultaUbicaciones, tokenDeAmbito } from "@/lib/query/territorio/nivelServido";
import { consultaUnidadesDeNivel, padrePedible } from "@/lib/query/territorio/unidadesDeNivel";
import { profundidadDelNivel } from "@/lib/core/inferiores";
import { claveDeNombre, useNombresDeUbicaciones } from "@/lib/query/territorio/nombresUbicacion";
import {
  destinosValidos,
  destinosValidosVirtual,
  validarMoverVirtual,
  validarReasignacion,
  type MotivoInvalida,
  type MotivoMoverVirtual,
} from "@/lib/core/reasignacion";
import type { Miembro } from "@/lib/types";
import { type ClaveI18n } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { rotuloGuardado } from "@/lib/store/rotulos";

/** La clave de la frase de cada motivo por el que `validarReasignacion` rechaza el movimiento. */
const MOTIVO_REASIGNACION: Record<MotivoInvalida, ClaveI18n> = {
  nivel_padre: "datos.reasignacion.motivo.nivelPadre",
  mismo_padre: "datos.reasignacion.motivo.mismoPadre",
  ciclo: "datos.reasignacion.motivo.ciclo",
  destino_desconocido: "datos.reasignacion.motivo.destinoDesconocido",
  solape_fechas: "secciones.unidades.solapeFechas",
  fechas: "datos.reasignacion.motivo.fechas",
  rama: "datos.reasignacion.motivo.rama",
};

/** La clave de la frase de cada motivo por el que `validarMoverVirtual` rechaza mover una virtual. */
const MOTIVO_MOVER_VIRTUAL: Record<MotivoMoverVirtual, ClaveI18n> = {
  nivel_padre: "datos.reasignacion.motivoVirtual.nivelPadre",
  rama: "datos.reasignacion.motivoVirtual.rama",
  mismo_padre: "datos.reasignacion.motivo.mismoPadre",
  ciclo: "datos.reasignacion.motivo.ciclo",
  destino_desconocido: "datos.reasignacion.motivo.destinoDesconocido",
};

/**
 * Busca el nombre de una unidad por su CLAVE con lo que haya, o `null` si no lo sabe: una virtual, por
 * su rótulo; las demás, del índice de nombres de la aplicación (`nombresUbicacion.ts`: todo lo que se ha
 * pedido a `/api/ubicaciones`, en el idioma de la página, y se pide lo que falte de las reasignaciones),
 * de las filas que la vista ya tiene (las suyas, las de la base y los países) y, por último, de los
 * nombres que las propias reasignaciones guardaron al crearse (`nombres`). Un solo sitio y por clave (fase 3, C12a, NIV-64): antes se buscaba en cuatro
 * listas por nivel (comunidades, subregiones, provincias, países) y la raíz caía a un literal.
 */
function useBuscadorDeNombres(): (m: Miembro) => string | null {
  const { itemsBase, filasNivel, nivelesConFilas, paisItems } = useTerritoryData();
  const { hierarchy } = useHierarchy();
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const nivelVista = useAppStore((s) => s.nivel);
  // Lo que ya se sabe nombrar sin preguntar: los nombres guardados con las reasignaciones y, por encima,
  // las filas que la vista ya tiene: las de otros niveles (las de la base, p. ej. las provincias bajo
  // las secciones de un municipio, y los países) y las suyas (el nivel en pantalla puede ser cualquiera).
  // Lo que está aquí no se pide al servidor.
  const nivelPaises = hierarchy.raiz?.nivel ?? null;
  const conocidos = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of reasignaciones) {
      if (r.nombres?.hijo) m.set(claveDeNombre(r.hijo), r.nombres.hijo);
      if (r.nombres?.padre) m.set(claveDeNombre(r.padre), r.nombres.padre);
    }
    if (nivelPaises) for (const p of paisItems) m.set(claveDeNombre({ nivel: nivelPaises, codigo: p.clave }), p.nombre);
    for (const n of nivelesConFilas) {
      for (const f of filasNivel(n, { real: true })) m.set(claveDeNombre({ nivel: n, codigo: f.clave }), f.nombre);
    }
    for (const i of itemsBase) m.set(claveDeNombre({ nivel: nivelVista, codigo: i.clave }), i.nombre);
    return m;
  }, [reasignaciones, paisItems, nivelPaises, nivelesConFilas, filasNivel, itemsBase, nivelVista]);
  const pedir = useMemo(
    () => reasignaciones.flatMap((r) => [r.hijo, r.padre, ...(r.origen ? [r.origen] : [])]),
    [reasignaciones],
  );
  return useNombresDeUbicaciones(pedir, conocidos);
}

/**
 * Nombra una unidad por (nivel, código oficial) con lo que haya cargado. Cae al código si
 * no la encuentra: un chip que dijese «undefined» sería peor que uno que dice «09».
 */
export function useNombreDeMiembro(): (m: Miembro) => string {
  const buscar = useBuscadorDeNombres();
  return useCallback((m: Miembro) => buscar(m) ?? codigoOficial(m.codigo), [buscar]);
}

/**
 * Nombra un ÁMBITO (el sitio en el que está la vista, p. ej. la provincia de la que se
 * comparan los municipios): `null` es la raíz (España). Devuelve `null` si no sabe el
 * nombre, para que quien llama pueda probar otro recurso antes de caer en el código.
 */
export function useNombreDeAmbito(): (a: { nivel: string; codigo: string } | null) => string | null {
  const buscar = useBuscadorDeNombres();
  const { hierarchy } = useHierarchy();
  // El de la raíz, ya en el idioma de la página (`useHierarchy`).
  return useCallback(
    (a: { nivel: string; codigo: string } | null) => (a === null ? (hierarchy.raiz?.nombre ?? null) : buscar(a)),
    [buscar, hierarchy],
  );
}

/**
 * Lo que el diálogo necesita saber del hijo que se mueve. Las unidades de los niveles servidos
 * (las divisiones de un país) NO tienen aristas en la jerarquía —`parentOf` devuelve null para
 * ellas hasta que se mueven—, así que su padre actual se lee de las PROPIEDADES de la feature
 * pulsada: el cargador genérico estampa `padre` en cada una (su clave `id:N`, o el país en las del
 * primer nivel; `lib/query/territorio/nivelServido.ts`). Lo mismo vale para el municipio y la sección
 * (fase 3, C7): el servidor pone en cada uno su `padre` por su clave (antes se leía su
 * `provincia_codigo_ine` o su `municipio_codigo_ine`, códigos que llevaban dentro el de su padre).
 */
type Pendiente = {
  hijo: Miembro;
  nombre: string;
  /** Padre actual según las propiedades de la feature (niveles servidos, municipios, secciones). */
  padreProp: string | null;
  /** Si lo que se mueve es una unidad VIRTUAL, su id: no se crea una reasignación, se
   *  reescribe su padre (`moverVirtual`). */
  virtualId?: string;
};

const SIN_UNIDADES: Array<{ codigo: string; nombre: string }> = [];

/**
 * Los destinos de una reasignación se listan del PAÍS entero (las provincias de España para un
 * municipio, las regiones de Francia para un departamento) mientras quepan en un desplegable; si su
 * nivel tiene más unidades en el país, de la unidad de encima de su padre actual (los municipios de la
 * provincia para una sección). Es un tope de interfaz, no de ningún nivel.
 */
export const MAX_DESTINOS = 500;

/**
 * De qué ubicación se listan los destinos de una reasignación (ver `MAX_DESTINOS`): `null` = el mundo
 * (el nivel del padre está a la altura de los países o por encima); el país si su nivel cabe en él; si
 * no, el abuelo (la unidad de encima del padre actual). `undefined` mientras no se sabe (falta el
 * recuento del país o el abuelo). Pura.
 */
export function ambitoDeDestinos(o: {
  enElMundo: boolean;
  /** El país del padre actual: su antepasado del nivel de la raíz. */
  delPadre: Miembro | null;
  /** Cuántas unidades del nivel del padre hay en el país (`undefined` = aún no se sabe). */
  enElPais: number | undefined;
  abuelo: Miembro | null;
}): Miembro | null | undefined {
  if (o.enElMundo) return null;
  if (!o.delPadre || o.enElPais === undefined) return undefined;
  if (o.enElPais <= MAX_DESTINOS) return o.delPadre;
  return o.abuelo ?? undefined;
}

export function useReasignacion() {
  const t = useT();
  const locale = useLocale();
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [padre, setPadre] = useState("");
  const [desdeAhora, setDesdeAhora] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { hierarchy, base } = useHierarchy();
  const reasignaciones = useAppStore((s) => s.reasignaciones);
  const virtuales = useAppStore((s) => s.virtuales);
  const anioVigente = useAppStore((s) => s.anioVigente);
  const crearReasignacion = useAppStore((s) => s.crearReasignacion);
  const moverVirtual = useAppStore((s) => s.moverVirtual);
  const setWbPanelTab = useAppStore((s) => s.setWbPanelTab);
  const { selectMiembro } = useTerritoryInteraction();
  const nombreDe = useNombreDeMiembro();

  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const drillPath = useAppStore((s) => s.drillPath);

  const nivelPadre = pendiente ? hierarchy.parentLevel(pendiente.hijo.nivel) : null;
  const virtualMovida = useMemo(
    () => (pendiente?.virtualId ? (virtuales.find((v) => v.id === pendiente.virtualId) ?? null) : null),
    [pendiente, virtuales],
  );

  // El padre ACTUAL del hijo: el efectivo si la jerarquía lo resuelve (provincia,
  // municipio, o una división ya movida) y, si no, el que dice la feature (divisiones del
  // mundo sin mover). Sin esto `destinosValidos` —que solo mira la jerarquía— ofrecería
  // como destino el padre en el que ya está, y `validarReasignacion` no podría negarlo.
  // De una virtual manda su propio `padre`: es el dato, la jerarquía solo lo refleja.
  const padreActual = useMemo(() => {
    if (!pendiente || !nivelPadre) return null;
    if (pendiente.virtualId) return virtualMovida?.padre?.codigo ?? null;
    return hierarchy.parentOf(pendiente.hijo.codigo, pendiente.hijo.nivel) ?? pendiente.padreProp;
  }, [pendiente, nivelPadre, hierarchy, virtualMovida]);

  // ── De dónde salen los destinos (fase 3, C12a, NIV-27): de una sola consulta para cualquier nivel ──
  // Las unidades del nivel del padre (`consultaUnidadesDeNivel`, `/api/ubicaciones` sin geometría):
  //  · un nivel a la altura de los países o por encima (los países, las subregiones): las del mundo;
  //  · uno por debajo: las del PAÍS del padre actual (su antepasado del nivel de la raíz, o el país del
  //    camino de drill), si caben (`MAX_DESTINOS`, por el `nUnidades` del nivel en el país); si no, las
  //    de la unidad de encima del padre actual (su «abuelo»: de las aristas o, si no viaja en ellas, el
  //    `padre` servido de su ámbito). Bajo un abuelo virtual (que la BD no conoce), sus hijas efectivas.
  // Antes cada nivel tenía su lista (subregiones, comunidades, filas de la base, países dibujados,
  // geometría de las divisiones o de los hermanos) y un conjunto de niveles «con lista» por su nombre.
  const conFecha = cartografiaDe(fuenteFronteras)?.conFecha === true;
  const raiz = hierarchy.raiz;
  const profPadre = nivelPadre ? profundidadDelNivel(nivelPadre, hierarchy) : null;
  const profPais = raiz ? profundidadDelNivel(raiz.nivel, hierarchy) : null;
  const enElMundo = profPadre !== null && profPais !== null && profPadre <= profPais;
  const pais = useMemo((): Miembro | null => {
    if (!pendiente || !nivelPadre || enElMundo || !raiz) return null;
    const delPadre = padreActual ? hierarchy.ancestros(padreActual, nivelPadre).find((a) => a.nivel === raiz.nivel) : undefined;
    if (delPadre) return delPadre;
    const delCamino = drillPath.find((d) => d.nivel === raiz.nivel);
    if (delCamino) return { nivel: delCamino.nivel, codigo: delCamino.codigo };
    return enLaRamaDeLaRaiz(nivelPadre, hierarchy) ? { nivel: raiz.nivel, codigo: raiz.codigo } : null;
  }, [pendiente, nivelPadre, enElMundo, raiz, padreActual, hierarchy, drillPath]);
  const paisQ = useQuery({
    ...consultaUbicaciones(pais ? tokenDeAmbito(pais) : null, fuenteFronteras, locale),
    enabled: pais !== null && !conFecha && padrePedible(pais),
  });
  const enElPais =
    pais !== null && profPadre !== null
      ? paisQ.data?.niveles.find((n) => n.clave === String(profPadre))?.nUnidades
      : undefined;
  // El abuelo, si el país no cabe: de las aristas o, si su nivel no viaja en ellas, el `padre` servido.
  const nivelAbuelo = nivelPadre ? hierarchy.parentLevel(nivelPadre) : null;
  const abueloPorArista = padreActual && nivelPadre ? hierarchy.parentOf(padreActual, nivelPadre) : null;
  const necesitaAbuelo = pais !== null && enElPais !== undefined && enElPais > MAX_DESTINOS;
  const abueloQ = useQuery({
    ...consultaUbicaciones(padreActual, null, locale),
    enabled:
      necesitaAbuelo && !!padreActual && abueloPorArista === null && esClaveEntidad(padreActual) &&
      !esVirtual(codigoOficial(padreActual)),
  });
  const abuelo = abueloPorArista ?? abueloQ.data?.ambito?.padre ?? null;
  const ambitoLista = useMemo((): Miembro | null | undefined => {
    if (!pendiente || !nivelPadre || conFecha || profPadre === null) return undefined;
    return ambitoDeDestinos({
      enElMundo,
      delPadre: pais,
      enElPais,
      abuelo: nivelAbuelo && abuelo ? { nivel: nivelAbuelo, codigo: abuelo } : null,
    });
  }, [pendiente, nivelPadre, conFecha, profPadre, enElMundo, pais, enElPais, nivelAbuelo, abuelo]);
  const listaVirtual = ambitoLista != null && !padrePedible(ambitoLista);
  const listaQ = useQuery({
    ...consultaUnidadesDeNivel(ambitoLista ?? null, profPadre ?? 0, fuenteFronteras, locale),
    enabled: ambitoLista !== undefined && !listaVirtual,
  });

  const unidadesNivel = useMemo(() => {
    if (!nivelPadre || ambitoLista === undefined) return SIN_UNIDADES;
    if (ambitoLista && listaVirtual) {
      return hierarchy.childrenOf(ambitoLista.codigo, ambitoLista.nivel).flatMap((codigo) => {
        const nombre = nombreDe({ nivel: nivelPadre, codigo });
        return nombre ? [{ codigo, nombre }] : [];
      });
    }
    return (listaQ.data?.ubicaciones ?? []).map((u) => ({ codigo: u.clave, nombre: u.nombre }));
  }, [nivelPadre, ambitoLista, listaVirtual, hierarchy, nombreDe, listaQ.data]);

  const opciones = useMemo(() => {
    if (!pendiente) return [];
    const ctxDestinos = {
      hierarchy,
      unidadesNivel,
      virtuales,
      reasignaciones,
    };
    const validos = virtualMovida
      ? destinosValidosVirtual(virtualMovida, ctxDestinos)
      : destinosValidos(pendiente.hijo, ctxDestinos);
    // `destinosValidos` ya quita el padre efectivo; esto cubre el que solo conocen las
    // propiedades de la feature (divisiones sin mover, que no tienen arista).
    return padreActual ? validos.filter((o) => o.codigo !== padreActual) : validos;
  }, [
    pendiente, virtualMovida, hierarchy, unidadesNivel, virtuales,
    reasignaciones, padreActual,
  ]);

  const cargandoOpciones = paisQ.isLoading || abueloQ.isLoading || listaQ.isLoading;

  const cerrar = useCallback(() => {
    setPendiente(null);
    setPadre("");
    setDesdeAhora(false);
    setError(null);
  }, []);

  /**
   * Abre el diálogo para la feature pulsada. El NIVEL lo pone quien llama (el menú ya lo
   * calculó con `nivelDeFeature`, que es quien sabe que un hijo desplegado no es del nivel
   * de la vista); el código se limpia de prefijos de agregado. No guarda nada por sí misma.
   */
  const abrir = useCallback(
    (codigo: string, props: Record<string, unknown> | null | undefined, nivelUnidad: string) => {
      const hijo: Miembro = { nivel: nivelUnidad, codigo: codigoOficial(codigo) };
      const nombreProp = typeof props?.nombre === "string" ? props.nombre : null;
      setError(null);
      setPadre("");
      setDesdeAhora(false);
      // Solo los niveles sin arista cargada guardan el padre en la feature (ver `Pendiente`): su
      // `padre`, por su clave, el que da el servidor.
      const padreProp =
        typeof props?.padre === "string" && props.padre !== "" && hierarchy.unidadesDe(nivelUnidad).length === 0
          ? props.padre
          : null;
      setPendiente({ hijo, nombre: nombreProp ?? nombreDe(hijo), padreProp });
    },
    [nombreDe, hierarchy],
  );

  /**
   * Abre el mismo diálogo para MOVER UNA UNIDAD VIRTUAL de padre (un país virtual de una
   * subregión a otra, una provincia virtual de una comunidad a otra…). No hay año: la
   * vigencia de una virtual la dan sus hijos, y mover la virtual no crea reasignación.
   */
  const abrirMoverVirtual = useCallback(
    (id: string) => {
      const v = virtuales.find((x) => x.id === id);
      if (!v) return;
      setError(null);
      setPadre("");
      setDesdeAhora(false);
      setPendiente({
        hijo: { nivel: v.nivel, codigo: virtualCode(v.id) },
        nombre: rotuloGuardado(v.label, locale),
        padreProp: v.padre?.codigo ?? null,
        virtualId: v.id,
      });
    },
    [virtuales, locale],
  );

  const confirmar = useCallback(() => {
    if (!pendiente || !nivelPadre || !padre) return;
    // Las divisiones del mundo no tienen arista base: el núcleo no puede saber que ya
    // cuelgan de `padre` (`mismo_padre`), así que se comprueba aquí con el de la feature.
    if (padreActual === padre) {
      setError(t(MOTIVO_REASIGNACION.mismo_padre));
      return;
    }
    const destino: Miembro = { nivel: nivelPadre, codigo: padre };
    if (virtualMovida) {
      const motivoVirtual = validarMoverVirtual(virtualMovida, destino, { base, virtuales, reasignaciones });
      if (motivoVirtual) {
        setError(t(MOTIVO_MOVER_VIRTUAL[motivoVirtual]));
        return;
      }
      if (!moverVirtual(virtualMovida.id, destino)) {
        setError(t("datos.reasignacion.noMoverVirtual"));
        return;
      }
      selectMiembro(pendiente.hijo);
      setWbPanelTab("inspector");
      cerrar();
      return;
    }
    const desde = desdeAhora && anioVigente !== null ? anioVigente : null;
    // El origen que se guarda es el de la BASE (no el efectivo: una segunda reasignación
    // fechada del mismo hijo debe saber de dónde sale de verdad); para las divisiones del
    // mundo, que no tienen arista base, el de la feature.
    const codigoOrigen = base.parentOf(pendiente.hijo.codigo, pendiente.hijo.nivel) ?? pendiente.padreProp;
    const elegida = opciones.find((o) => o.codigo === padre);
    const nueva = {
      hijo: pendiente.hijo,
      padre: destino,
      desde,
      hasta: null,
      ...(codigoOrigen ? { origen: { nivel: nivelPadre, codigo: codigoOrigen } } : {}),
      // Los nombres de ahora, para nombrar la reasignación aunque más tarde la vista
      // sea de otro nivel y estas unidades no estén cargadas.
      nombres: { hijo: pendiente.nombre, ...(elegida ? { padre: elegida.nombre } : {}) },
    };
    const motivo = validarReasignacion(nueva, { base, virtuales, existentes: reasignaciones });
    if (motivo) {
      setError(t(MOTIVO_REASIGNACION[motivo]));
      return;
    }
    const id = crearReasignacion(nueva);
    if (id === null) {
      // El núcleo ya descartó lo inválido; lo que queda es el tope.
      setError(
        reasignaciones.length >= MAX_REASIGNACIONES
          ? t("datos.reasignacion.maximoReasignaciones", { max: MAX_REASIGNACIONES })
          : t("datos.reasignacion.noCrear"),
      );
      return;
    }
    // Igual que `fusionar`: se muestra el resultado, no se deja al usuario preguntándose si ha pasado algo.
    selectMiembro(pendiente.hijo);
    setWbPanelTab("inspector");
    cerrar();
  }, [
    pendiente, nivelPadre, padre, padreActual, desdeAhora, anioVigente, base, virtuales, reasignaciones,
    virtualMovida, opciones, crearReasignacion, moverVirtual, selectMiembro, setWbPanelTab, cerrar, t,
  ]);

  const dialog = (() => {
    if (!pendiente || !nivelPadre) return null;
    const etiquetaPadre = hierarchy.level(nivelPadre)?.labelSing?.toLowerCase() ?? t("datos.reasignacion.unidadSuperior");
    const origen = padreActual
      ? (unidadesNivel.find((u) => u.codigo === padreActual)?.nombre ??
        nombreDe({ nivel: nivelPadre, codigo: padreActual }))
      : null;
    const elegida = opciones.find((o) => o.codigo === padre);
    const destino = elegida ? elegida.nombre : t("datos.reasignacion.laQueElijas");
    const cifras = origen
      ? t("datos.reasignacion.cifrasOrigenDestino", { origen, destino })
      : t("datos.reasignacion.cifrasDestino", { destino });
    // Con la cartografía histórica no hay subregiones (no se piden: sus polities no
    // están en `world.country`), así que un país no tiene a dónde ir. Antes que un
    // selector vacío, el motivo.
    const sinDestinos =
      opciones.length > 0
        ? null
        : cargandoOpciones
          ? t("datos.reasignacion.cargandoOpciones", { nivel: etiquetaPadre })
          : t("datos.reasignacion.sinDestinos", { nivel: etiquetaPadre });
    return (
      <DialogoElegirPadre
        titulo={t("datos.reasignacion.titulo", { nivel: etiquetaPadre, nombre: pendiente.nombre })}
        ayuda={t("datos.reasignacion.ayuda", { cifras })}
        opciones={opciones}
        valor={padre}
        onChange={(c) => {
          setPadre(c);
          setError(null);
        }}
        extra={
          anioVigente !== null && !virtualMovida ? (
            <label className="flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={desdeAhora}
                onChange={(e) => {
                  setDesdeAhora(e.target.checked);
                  setError(null);
                }}
              />
              {t("datos.reasignacion.soloDesdeAnio", { anio: anioVigente })}
            </label>
          ) : undefined
        }
        onConfirmar={confirmar}
        onCancelar={cerrar}
        error={error ?? sinDestinos}
        etiquetaConfirmar={t("datos.reasignacion.mover")}
        etiquetaSelector={t("datos.reasignacion.destino")}
      />
    );
  })();

  return { abrir, abrirMoverVirtual, dialog };
}
