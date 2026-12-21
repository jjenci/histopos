"use client";

// El ⚙ del mapa en MÓVIL (diseño §8): un solo chip en la columna derecha que reúne, como
// menú, los chips de escritorio que a 390 px no caben y se pisaban entre sí (`MapControls`:
// navegación por zoom, Áreas/Asentamientos, fronteras, grupos, fusiones; y el selector de
// la fuente de fronteras). Escribe en el MISMO estado que ellos: aquí no hay una segunda
// lógica, solo otra superficie. No lleva «Ficha»: en táctil no hay hover.
//
// Solo existe por debajo de `sm` (`EN_MOVIL.soloMovil`): el CSS lo oculta en escritorio y el
// contenido del menú solo se pinta al abrirlo, así que no cuesta nada donde no se ve.

import type { ReactNode } from "react";
import { LicenciaFuente } from "@/components/map/LicenciaFuente";
import { SegundaOpinionControl } from "@/components/map/SegundaOpinionControl";
import { tieneInterpretacion } from "@/lib/core/cartografia";
import { useCartografias } from "@/lib/query/useCartografias";
import { creditoDeFuente } from "@/lib/dominios/historico/atribucionFronteras";
import { Check, SlidersHorizontal } from "lucide-react";
import { ANCLAJE, EN_MOVIL } from "@/components/map/anclajes";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";
import { CLASE_OPCION_MENU, navegarMenu } from "@/components/ui/navegarMenu";
import { cn } from "@/components/ui/cn";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { useAppStore } from "@/lib/store";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import { capasBaseVigentes } from "@/lib/store/selectors";
import {
  CAPAS_BASE_ACTUAL,
  CAPAS_BASE_GEOGRAFICO,
  GRUPOS_CAPAS_BASE,
  modoCapasBase,
  type CapasBase,
} from "@/lib/map/capasBase";
import { useT } from "@/lib/i18n/navegacion";

const ETIQUETA_CAPA_BASE = {
  fronteras: "lienzo.mapaBase.fronteras",
  ciudades: "lienzo.mapaBase.ciudades",
  carreteras: "lienzo.mapaBase.carreteras",
} as const satisfies Record<keyof CapasBase, string>;

function Marca({ marcada }: { marcada: boolean }) {
  return <Check className={cn("h-3.5 w-3.5 shrink-0", marcada ? "text-accent" : "text-transparent")} aria-hidden />;
}

function Conmutador({
  etiqueta,
  pista,
  marcado,
  alCambiar,
}: {
  etiqueta: string;
  pista?: string;
  marcado: boolean;
  alCambiar: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={marcado}
      className={cn(CLASE_OPCION_MENU, "min-h-10")}
      onClick={() => alCambiar(!marcado)}
    >
      <Marca marcada={marcado} />
      <span className="flex-1 min-w-0">
        <span className="block">{etiqueta}</span>
        {pista && <span className="block text-2xs text-fg-subtle">{pista}</span>}
      </span>
    </button>
  );
}

function Radio({
  etiqueta,
  marcado,
  alElegir,
  extra,
}: {
  etiqueta: string;
  marcado: boolean;
  alElegir: () => void;
  /** Lo que va tras el rótulo, dentro de la opción (la etiqueta «beta»). */
  extra?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={marcado}
      className={cn(CLASE_OPCION_MENU, "min-h-10", marcado && "font-medium")}
      onClick={alElegir}
    >
      <Marca marcada={marcado} />
      <span className="flex-1 min-w-0">
        {etiqueta}
        {extra}
      </span>
    </button>
  );
}

function Rotulo({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} role="presentation" className="px-2 pt-1 text-2xs uppercase tracking-wide text-fg-subtle">
      {children}
    </span>
  );
}

const SEPARADOR = <div role="separator" className="mx-2 my-1 h-px bg-border" />;

function Opciones({ cerrar }: { cerrar: () => void }) {
  const t = useT();
  const navegacionZoom = useAppStore((s) => s.navegacionZoom);
  const setNavegacionZoom = useAppStore((s) => s.setNavegacionZoom);
  const resetFrontera = useAppStore((s) => s.resetFrontera);
  const representacion = useAppStore((s) => s.representacion);
  const setRepresentacion = useAppStore((s) => s.setRepresentacion);
  const fronterasSuperiores = useAppStore((s) => s.fronterasSuperiores);
  const setFronterasSuperiores = useAppStore((s) => s.setFronterasSuperiores);
  const fronterasVisibles = useAppStore((s) => s.fronterasVisibles);
  const setFronterasVisibles = useAppStore((s) => s.setFronterasVisibles);
  const groups = useAppStore((s) => s.selectionGroups);
  const gruposVisibles = useAppStore((s) => s.gruposVisibles);
  const setGruposVisibles = useAppStore((s) => s.setGruposVisibles);
  const gruposEstilo = useAppStore((s) => s.gruposEstilo);
  const setGruposEstilo = useAppStore((s) => s.setGruposEstilo);
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const setFusionesVisibles = useAppStore((s) => s.setFusionesVisibles);
  const setFuenteFronteras = useAppStore((s) => s.setFuenteFronteras);
  const { fuentes, activa, porDefecto, hayEleccion } = useFuentesFronteras();
  const { cartografiaDe } = useCartografias();
  // El mapa base (`MapaBaseSelector`): los dos modos y cada grupo de capas por separado.
  const capasBase = useAppStore(capasBaseVigentes);
  const setCapasBase = useAppStore((s) => s.setCapasBase);
  const modoBase = modoCapasBase(capasBase);

  const gruposConDatos = groups.filter((g) => g.miembros.length > 0).length;

  return (
    <div onKeyDown={navegarMenu} className="flex flex-col gap-0.5" data-testid="opciones-mapa-movil">
      <Conmutador
        etiqueta={t("lienzo.opcionesMapa.navegacionZoom")}
        pista={t("lienzo.opcionesMapa.navegacionZoomPista")}
        marcado={navegacionZoom}
        alCambiar={(v) => {
          setNavegacionZoom(v);
          // Al apagarlo, limpia el detalle que hubiera fijado el zoom (como el chip de escritorio).
          if (!v) resetFrontera();
        }}
      />
      {SEPARADOR}
      <div role="group" aria-labelledby="opciones-mapa-representacion" className="flex flex-col gap-0.5">
        <Rotulo id="opciones-mapa-representacion">{t("lienzo.opcionesMapa.representacion")}</Rotulo>
        <Radio
          etiqueta={t("lienzo.opcionesMapa.areas")}
          marcado={representacion === "areas"}
          alElegir={() => setRepresentacion("areas")}
        />
        <Radio
          etiqueta={t("lienzo.opcionesMapa.asentamientos")}
          marcado={representacion === "puntos"}
          alElegir={() => setRepresentacion("puntos")}
        />
      </div>
      <Conmutador
        etiqueta={t("lienzo.opcionesMapa.fronterasSuperiores")}
        marcado={fronterasSuperiores}
        alCambiar={setFronterasSuperiores}
      />
      {representacion === "puntos" && (
        <Conmutador
          etiqueta={t("lienzo.opcionesMapa.fronteras")}
          marcado={fronterasVisibles}
          alCambiar={setFronterasVisibles}
        />
      )}
      {gruposConDatos > 0 && (
        <>
          {SEPARADOR}
          <Conmutador etiqueta={t("lienzo.opcionesMapa.grupos")} marcado={gruposVisibles} alCambiar={setGruposVisibles} />
          <div role="group" aria-labelledby="opciones-mapa-grupos-estilo" className="flex flex-col gap-0.5">
            <Rotulo id="opciones-mapa-grupos-estilo">{t("lienzo.opcionesMapa.gruposEstilo")}</Rotulo>
            <Radio
              etiqueta={t("lienzo.opcionesMapa.relleno")}
              marcado={gruposEstilo === "relleno"}
              alElegir={() => {
                setGruposEstilo("relleno");
                if (!gruposVisibles) setGruposVisibles(true);
              }}
            />
            <Radio
              etiqueta={t("lienzo.opcionesMapa.frontera")}
              marcado={gruposEstilo === "frontera"}
              alElegir={() => {
                setGruposEstilo("frontera");
                if (!gruposVisibles) setGruposVisibles(true);
              }}
            />
          </div>
        </>
      )}
      {fusiones.length > 0 && (
        <>
          {SEPARADOR}
          <Conmutador etiqueta={t("lienzo.opcionesMapa.fusiones")} marcado={fusionesVisibles} alCambiar={setFusionesVisibles} />
        </>
      )}
      {SEPARADOR}
      <div role="group" aria-labelledby="opciones-mapa-base" className="flex flex-col gap-0.5">
        <Rotulo id="opciones-mapa-base">{t("lienzo.mapaBase.panel")}</Rotulo>
        <Radio
          etiqueta={t("lienzo.mapaBase.geografico")}
          marcado={modoBase === "geografico"}
          alElegir={() => setCapasBase(CAPAS_BASE_GEOGRAFICO)}
        />
        <Radio
          etiqueta={t("lienzo.mapaBase.actual")}
          marcado={modoBase === "actual"}
          alElegir={() => setCapasBase(CAPAS_BASE_ACTUAL)}
        />
        {GRUPOS_CAPAS_BASE.map((grupo) => (
          <Conmutador
            key={grupo}
            etiqueta={t(ETIQUETA_CAPA_BASE[grupo])}
            marcado={capasBase[grupo]}
            alCambiar={(v) => setCapasBase({ [grupo]: v })}
          />
        ))}
      </div>
      {hayEleccion && (
        <>
          {SEPARADOR}
          <div role="group" aria-labelledby="opciones-mapa-fuente" className="flex flex-col gap-0.5">
            <Rotulo id="opciones-mapa-fuente">{t("lienzo.opcionesMapa.fuenteFronteras")}</Rotulo>
            {fuentes.map((f) => {
              // Por sus capacidades: su dominio (la etiqueta «beta») y si tiene fecha e interpretación propia.
              const c = cartografiaDe(f.sourceId);
              return (
                <div key={f.sourceId}>
                  <Radio
                    etiqueta={f.nombre}
                    // Las cartografías de un dominio en beta, con su etiqueta.
                    extra={<EtiquetaBeta dominio={c?.dominio} />}
                    marcado={f.sourceId === activa}
                    alElegir={() => {
                      // La de defecto se guarda como `null`, igual que en `FuenteFronterasSelector`.
                      setFuenteFronteras(f.sourceId === porDefecto ? null : f.sourceId);
                      cerrar();
                    }}
                  />
                  {/* Las mismas condiciones que en el selector de escritorio: aquí no hay otro sitio donde verlas. */}
                  {c?.conFecha === true && tieneInterpretacion(c) && (
                    <div className="px-2 pb-1 pl-8">
                      <span data-dato className="block text-2xs text-fg-subtle">{f.licencia}</span>
                      <span className="block text-2xs text-fg-subtle">{t("fronterasHist.selector.sinIndicadores")}</span>
                      <LicenciaFuente credito={creditoDeFuente(f)} recortarAviso />
                    </div>
                  )}
                </div>
              );
            })}
            <SegundaOpinionControl className="px-2 pt-1.5" />
          </div>
        </>
      )}
    </div>
  );
}

export default function OpcionesMapaMovil() {
  const t = useT();
  return (
    <div className={`pointer-events-auto ${ANCLAJE.derecha1} ${EN_MOVIL.soloMovil} z-20`}>
      <Popover
        rol="menu"
        placement="bottom-end"
        etiqueta={t("lienzo.opcionesMapa.boton")}
        className="z-popover w-72 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto rounded-lg border border-border-strong bg-surface-3 p-1.5 text-sm text-fg shadow-3"
        content={(cerrar) => <Opciones cerrar={cerrar} />}
      >
        <IconButton
          label={t("lienzo.opcionesMapa.boton")}
          icon={<SlidersHorizontal className="h-4 w-4" aria-hidden />}
          tooltip={false}
          className="rounded-lg border-border-strong bg-surface-1/95 shadow-lg backdrop-blur"
        />
      </Popover>
    </div>
  );
}
