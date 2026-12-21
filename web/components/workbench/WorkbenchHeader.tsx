"use client";

// Cabecera del workbench (§5.3, §6.1): la marca-menú, las vistas, el chip del
// escenario-workspace activo (guardar vN+1), LA BARRA DE LA VISTA (`FichasVista`: las
// decisiones que definen qué se está mirando, cada una editable desde aquí) y, a la
// derecha, la disposición, buscar, compartir, exportar y el menú ⋯.
//
// El gestor de la sección «Datos activos» sigue siendo el dueño del dato activo
// (recorte, edición del dataset, escenario); las fichas son otra vista del mismo
// estado.
//
// Ayuda, Resetear, Tema y GitHub viven en el ⋯: no son la pregunta, y sueltos le
// quitaban a las fichas el sitio que necesitan para leerse.
//
// Una fila o dos, POR MEDIDA y no por punto de corte (§6.1): si las fichas no caben
// enteras entre los dos grupos de controles, bajan a una segunda fila completa. Así
// un texto más largo (otro dato, otro idioma) no las recorta nunca.
//
// Por debajo de `lg` (§8) siempre son dos filas, y la primera no se parte: el bloque de
// la izquierda cede lo que haga falta (las vistas y el chip del enlace se recortan). En
// móvil la primera fila es «marca · vista activa · ⌕ ⋯»: la disposición del lienzo,
// Compartir, Exportar y el chip del escenario no caben y pasan al ⋯, sin perder nada.

import { memo, useId, useRef, useState } from "react";
import { ArrowUpRight, Check, Code, Download, Ellipsis, HelpCircle, RotateCcw, Save } from "lucide-react";
import { useAppStore } from "@/lib/store";
import FichasVista from "./FichasVista";
import BuscadorUniversal from "./BuscadorUniversal";
import ChipEnlaceCompartido from "./ChipEnlaceCompartido";
import { ContenidoCompartir } from "./BotonCompartir";
import BotonExportar, { ContenidoExportar } from "./BotonExportar";
import SelectorVista, { OPCIONES_VISTA } from "./SelectorVista";
import { abrirSeccion } from "./seccionYPanel";
import MenuVistas from "./MenuVistas";
import { AppNav } from "@/components/shell/AppNav";
import { ALTO_TOPO_CABECERA } from "@/components/marca/Topo";
import TopoMarca from "@/components/marca/TopoMarca";
import { OpcionesTema, useTemaDocumento } from "@/components/shell/OpcionesTema";
import { useEscenarios } from "@/lib/query/useEscenarios";
import { useElementSize } from "@/components/charts/useElementSize";
import { useDesde } from "@/lib/hooks/usePuntoCorte";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";
import { CLASE_OPCION_MENU, navegarMenu } from "@/components/ui/navegarMenu";
import { Spinner } from "@/components/ui/Spinner";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cn } from "@/components/ui/cn";
import { resetearTodo } from "@/lib/store/resetear";
import { avisar } from "@/lib/store/toastSlice";
import { useT } from "@/lib/i18n/navegacion";
import type { Tema } from "@/lib/tema";

const REPO = "https://github.com/jjenci/histopos";

/** Separación entre los tres bloques de la cabecera: `gap-x-3`. */
const HUECO_PX = 12;

export interface MedidasCabecera {
  /** Ancho útil de la cabecera (sin su relleno). */
  ancho: number;
  /** Lo que ocupan los controles de la izquierda (marca, vistas, escenario). */
  izquierda: number;
  /** Lo que ocupan los de la derecha (disposición, buscar, compartir, exportar, ⋯). */
  derecha: number;
  /** El ancho NATURAL de las fichas, sin recortar ninguna. */
  fichas: number;
}

/**
 * ¿Bajan las fichas a una segunda fila? Sí cuando su ancho natural no cabe entre los dos
 * grupos de controles. Sin medir todavía (servidor, primer render), una fila.
 */
export function cabeceraEnDosFilas({ ancho, izquierda, derecha, fichas }: MedidasCabecera): boolean {
  if (ancho <= 0 || fichas <= 0) return false;
  const hueco = ancho - izquierda - derecha - 2 * HUECO_PX;
  // Medio píxel de holgura: los anchos llegan con decimales.
  return fichas - hueco > 0.5;
}

// Las fichas no dependen de la cabecera: que medirla no las vuelva a pintar.
const Fichas = memo(FichasVista);

const OPCION = CLASE_OPCION_MENU;

/** Lo que el ⋯ abre bajo él en móvil, en lugar de su botón: Compartir o Exportar. */
type Hoja = "compartir" | "exportar";

/**
 * Lo que en móvil baja de la fila de la cabecera al ⋯ (§8): la vista del lienzo, Compartir,
 * Exportar y, con un escenario activo, guardar su versión siguiente. Mismas funciones, en
 * otro sitio. Se decide al abrir el menú (`useDesde`): el servidor no lo pinta nunca.
 */
function OpcionesMovil({
  cerrar,
  alAbrirHoja,
  guardar,
}: {
  cerrar: () => void;
  alAbrirHoja: (hoja: Hoja) => void;
  guardar: { etiqueta: string; alGuardar: () => void } | null;
}) {
  const t = useT();
  const id = useId();
  const vista = useAppStore((s) => s.wbVista);
  const setVista = useAppStore((s) => s.setWbVista);
  // La hoja, en la tarea siguiente: el menú devuelve el foco a ⋯ al cerrarse, y la hoja
  // lo toma de ahí (y se lo devuelve al cerrarse ella). Como Resetear.
  const abrirHoja = (hoja: Hoja) => {
    cerrar();
    setTimeout(() => alAbrirHoja(hoja), 0);
  };
  return (
    <>
      <div role="group" aria-labelledby={`${id}-vista`} className="flex flex-col gap-0.5">
        <span id={`${id}-vista`} role="presentation" className="px-2 pt-1 text-xs text-fg-muted">
          {t("lienzo.vista.grupo")}
        </span>
        {OPCIONES_VISTA.map(({ vista: v, etiqueta, Icono }) => {
          const marcada = vista === v;
          return (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={marcada}
              className={cn(OPCION, marcada && "bg-accent-soft font-medium")}
              onClick={() => {
                setVista(v);
                cerrar();
              }}
            >
              <Icono className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="flex-1">{t(etiqueta)}</span>
              {marcada && <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      {/* «Compartir esta vista» se quita también del ⋯ a petición; la hoja `compartir`
          y `ContenidoCompartir` se quedan, sin entrada visible. */}
      <button type="button" role="menuitem" className={OPCION} onClick={() => abrirHoja("exportar")}>
        <Download className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
        {t("exportar.boton")}
      </button>
      {guardar && (
        <button
          type="button"
          role="menuitem"
          className={OPCION}
          onClick={() => {
            cerrar();
            guardar.alGuardar();
          }}
        >
          <Save className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
          {guardar.etiqueta}
        </button>
      )}
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
    </>
  );
}

function MenuMas({
  cerrar,
  alAyudar,
  alResetear,
  fijarTema,
  alAbrirHoja,
  guardar,
}: {
  cerrar: () => void;
  alAyudar: () => void;
  alResetear: () => void;
  fijarTema: (tema: Tema) => void;
  alAbrirHoja: (hoja: Hoja) => void;
  guardar: { etiqueta: string; alGuardar: () => void } | null;
}) {
  const t = useT();
  const tema = useTemaDocumento();
  const movil = !useDesde("sm");
  return (
    <div onKeyDown={navegarMenu} className="flex flex-col gap-0.5" data-testid="menu-mas">
      {movil && <OpcionesMovil cerrar={cerrar} alAbrirHoja={alAbrirHoja} guardar={guardar} />}
      <button
        type="button"
        role="menuitem"
        className={OPCION}
        onClick={() => {
          cerrar();
          // Como Resetear: en la tarea siguiente, cuando el menú ya ha devuelto el foco a ⋯.
          // El onboarding toma el foco al abrirse y, al cerrarse, lo devuelve a quien lo
          // tenía (el ⋯), no a una opción del menú que ya no existe.
          setTimeout(alAyudar, 0);
        }}
      >
        <HelpCircle className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
        {t("cabecera.workbench.ayuda")}
      </button>
      <button
        type="button"
        role="menuitem"
        className={OPCION}
        onClick={() => {
          cerrar();
          // La confirmación, en la tarea siguiente: el menú devuelve el foco a ⋯ en una
          // microtarea al cerrarse, y si el diálogo ya estuviera abierto se lo quitaría.
          // Así el diálogo se queda con el foco y, al cerrarse, lo devuelve a ⋯.
          setTimeout(alResetear, 0);
        }}
      >
        <RotateCcw className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
        {t("cabecera.workbench.resetear")}
      </button>
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      <OpcionesTema tema={tema} fijarTema={fijarTema} />
      <div role="separator" className="mx-2 my-1 h-px bg-border" />
      <a role="menuitem" href={REPO} target="_blank" rel="noopener noreferrer" className={OPCION} onClick={cerrar}>
        <Code className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
        <span className="flex-1">{t("cabecera.workbench.github")}</span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden />
      </a>
    </div>
  );
}

export default function WorkbenchHeader() {
  const t = useT();
  const setTheme = useAppStore((s) => s.setTheme);
  const showOnboarding = useAppStore((s) => s.showOnboarding);
  const escenarioActivo = useAppStore((s) => s.escenarioActivo);
  const setEscenarioActivo = useAppStore((s) => s.setEscenarioActivo);
  const capturarWorkspace = useAppStore((s) => s.capturarWorkspace);
  const { saveVersion } = useEscenarios();
  const { confirm, dialog } = useConfirm();
  // Compartir o Exportar abiertos desde el ⋯ (móvil), bajo él. Al cerrarse, el foco
  // vuelve al ⋯: su ancla es una capa muda que no puede recibirlo.
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const envoltorioMas = useRef<HTMLDivElement>(null);
  const focoMas = useRef<HTMLElement | null>(null);
  const abrirHoja = (h: Hoja) => {
    focoMas.current = envoltorioMas.current?.querySelector<HTMLElement>("button") ?? null;
    setHoja(h);
  };

  const [refCabecera, cabecera] = useElementSize<HTMLElement>();
  const [refIzquierda, izquierda] = useElementSize();
  const [refDerecha, derecha] = useElementSize();
  const [refFichas, fichas] = useElementSize();
  const dosFilas = cabeceraEnDosFilas({
    ancho: cabecera.width,
    izquierda: izquierda.width,
    derecha: derecha.width,
    fichas: fichas.width,
  });

  const onResetearTodo = async () => {
    const ok = await confirm({
      title: t("cabecera.workbench.resetearTitulo"),
      message: t("cabecera.workbench.resetearMensaje"),
      danger: true,
      confirmLabel: t("cabecera.workbench.resetearConfirmar"),
    });
    if (ok) resetearTodo(useAppStore.getState().onboardingDismissed);
  };

  // El resultado se dice con un aviso: «Guardado como v3», o el fallo con «Reintentar»
  // (antes un fallo era una promesa rechazada sin atender y el botón volvía a su sitio
  // como si hubiera guardado).
  const onGuardarVersion = async () => {
    if (!escenarioActivo || saveVersion.isPending) return;
    try {
      const { numero } = await saveVersion.mutateAsync({
        id: escenarioActivo.id,
        payload: capturarWorkspace(),
      });
      setEscenarioActivo({ ...escenarioActivo, version: numero });
      avisar({ tono: "ok", mensaje: t("escenarios.guardadoComoVersion", { version: numero }) });
    } catch (err) {
      avisar({
        tono: "error",
        alerta: true,
        mensaje: t("escenarios.falloGuardarVersion", {
          version: escenarioActivo.version + 1,
          detalle: err instanceof Error ? err.message : t("escenarios.falloDesconocido"),
        }),
        accion: { etiqueta: t("toast.reintentar"), alPulsar: () => void onGuardarVersion() },
      });
    }
  };

  const bloqueIzquierda = (
    // Por debajo de `lg` cede el sitio (`basis-0` + `flex-1`) en vez de empujar a la
    // derecha a otra línea: tres filas no. Medido así sale más ancho de lo que ocupa y la
    // cabecera se queda en dos filas, que es lo que pide §8 en tablet y móvil.
    <div
      key="izquierda"
      ref={refIzquierda}
      data-zona="izquierda"
      className="flex h-10 min-w-0 items-center gap-3 max-lg:flex-1 max-lg:basis-0"
    >
      {/* La marca es el menú de las apps (§3.3); el h1 de la página sigue, para lectores. */}
      <h1 className="sr-only">{t("cabecera.workbench.titulo")}</h1>
      <AppNav fijarTema={setTheme} marca={<TopoMarca detalle="compacto" tamano={ALTO_TOPO_CABECERA} />} />

      {/* Las vistas por defecto y las guardadas (tarea 15) */}
      <MenuVistas />

      {/* Escenario-workspace activo (BD) */}
      {escenarioActivo ? (
        <div className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft/40 pl-2.5 pr-1 py-0.5 text-xs min-w-0 shrink-0 max-sm:hidden">
          <span className="truncate max-w-[180px] text-fg" title={escenarioActivo.nombre}>
            {escenarioActivo.nombre}
          </span>
          <span className="text-2xs text-fg-muted shrink-0">
            {t("cabecera.workbench.version", { version: escenarioActivo.version })}
          </span>
          <button
            className="shrink-0 inline-flex items-center gap-1 text-2xs rounded-full border border-border px-1.5 py-0.5 text-fg-muted hover:border-border-strong hover:text-fg disabled:opacity-40"
            onClick={onGuardarVersion}
            disabled={saveVersion.isPending}
            title={t("cabecera.workbench.guardarVersion", { version: escenarioActivo.version + 1 })}
          >
            {saveVersion.isPending ? <Spinner className="h-3 w-3" /> : <Save className="h-3 w-3" />}
            {t("cabecera.workbench.version", { version: escenarioActivo.version + 1 })}
          </button>
        </div>
      ) : (
        <button
          className="hidden md:inline text-xs text-fg-subtle hover:text-fg underline decoration-dotted underline-offset-2 shrink-0"
          onClick={() => abrirSeccion("escenarios")}
          title={t("cabecera.workbench.abrirEscenarios")}
        >
          {t("cabecera.workbench.sinEscenario")}
        </button>
      )}

      {/* Oculto a la vista a petición: el chip sigue montado y la carga del enlace
          compartido (`VistaUrlProvider`) funciona igual; solo no se pinta. */}
      <div className="hidden">
        <ChipEnlaceCompartido />
      </div>
    </div>
  );

  // Se mide el ancho NATURAL de las fichas (`w-max shrink-0`: ni el flex lo encoge). En
  // dos filas se limita a la fila (`max-w-full`) para que, si ni así caben, se recorten
  // (o, por debajo de 640, se deslicen): esa medida recortada nunca devuelve la cabecera
  // a una fila por error, porque ya es más ancha que el hueco que dejarían los controles.
  const bloqueFichas = (
    <div
      key="fichas"
      data-zona="fichas"
      className={cn("flex h-10 min-w-0 items-center", dosFilas ? "basis-full" : "flex-1")}
    >
      {/* En móvil ocupa el alto de la fila: el carrusel recorta ahí lo que sobresale
          del objetivo táctil de cada ficha (`FichasVista`). */}
      <div ref={refFichas} className={cn("w-max shrink-0 max-sm:self-stretch", dosFilas && "max-w-full")}>
        <Fichas />
      </div>
    </div>
  );

  const bloqueDerecha = (
    <div key="derecha" ref={refDerecha} data-zona="derecha" className="flex h-10 shrink-0 items-center gap-1.5">
      {/* En móvil, estos tres van al ⋯ (`OpcionesMovil`). */}
      <div className="flex max-sm:hidden">
        <SelectorVista />
      </div>
      <BuscadorUniversal />
      <div className="flex items-center gap-1.5 max-sm:hidden">
        {/* «Compartir esta vista» (🔗) se quita de la fila a petición; la URL de la barra
            sigue siendo la vista y en móvil el ⋯ conserva su entrada. */}
        <BotonExportar />
      </div>
      <div ref={envoltorioMas} className="relative flex">
        <Popover
          rol="menu"
          placement="bottom-end"
          className="z-popover w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border-strong bg-surface-3 p-1.5 text-sm text-fg shadow-3"
          content={(cerrar) => (
            <MenuMas
              cerrar={cerrar}
              alAyudar={showOnboarding}
              alResetear={() => void onResetearTodo()}
              fijarTema={setTheme}
              alAbrirHoja={abrirHoja}
              guardar={
                escenarioActivo
                  ? {
                      etiqueta: t("cabecera.workbench.guardarVersionDe", {
                        nombre: escenarioActivo.nombre,
                        version: escenarioActivo.version + 1,
                      }),
                      alGuardar: () => void onGuardarVersion(),
                    }
                  : null
              }
            />
          )}
        >
          <IconButton size="sm" label={t("cabecera.workbench.mas")} icon={<Ellipsis className="h-4 w-4" />} />
        </Popover>
        {/* Compartir o Exportar pedidos desde el ⋯ en móvil: salen bajo el ⋯, porque su
            botón no está a la vista. El ancla es una capa muda del tamaño del ⋯. */}
        <Popover
          abierto={hoja !== null}
          alCambiarAbierto={(abierto) => {
            if (!abierto) setHoja(null);
          }}
          placement="bottom-end"
          devolverFocoA={focoMas}
          content={(cerrar) => (hoja === "exportar" ? <ContenidoExportar cerrar={cerrar} /> : <ContenidoCompartir />)}
        >
          <span aria-hidden className="pointer-events-none absolute inset-0" />
        </Popover>
      </div>
    </div>
  );

  return (
    // En dos filas el ORDEN DEL DOCUMENTO sigue al visual (marca … ⋯, y debajo las
    // fichas), para que el tabulador y el lector de pantalla no salten de una fila a otra.
    // Los bloques llevan `key`: cambiar de orden los mueve, no los vuelve a montar.
    <header
      ref={refCabecera}
      data-filas={dosFilas ? 2 : 1}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 px-3 border-b border-border bg-surface-1",
        !dosFilas && "h-12",
      )}
    >
      {dosFilas ? [bloqueIzquierda, bloqueDerecha, bloqueFichas] : [bloqueIzquierda, bloqueFichas, bloqueDerecha]}
      {dialog}
    </header>
  );
}
