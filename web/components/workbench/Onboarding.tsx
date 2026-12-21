"use client";

// El onboarding (diseño §6.3): TRES pasos anclados a la interfaz de verdad, no un tour.
//
//   1. «Elige qué ver»             → la ficha Dato: las vistas destacadas o el catálogo entero.
//   2. «Muévete en el tiempo»      → el asa de la cinta, que se mueve con ← y →.
//   3. «Lee la cifra y su fuente»  → la ⓘ de la cifra del Inspector.
//
// Cada paso es un `Popover` con rol `dialog` y NO modal: sin `aria-modal` y sin atrapar el
// foco. Tampoco se cierra solo (`cierraSolo={false}`), porque cada paso pide pulsar fuera de
// él. Lo cierran Esc con el foco dentro, «Ya sé usarlo» (siempre a la vista), «Terminar» y la
// acción del último paso. Cerrarlo es persistente (`onboardingDismissed`, en
// `datamaps-layout`), y ⋯ › Ayuda lo vuelve a abrir en el paso 1.
//
// Se monta FUERA del lienzo (`Workbench`): el lienzo se oculta en la vista «solo datos», y el
// onboarding no puede ocultarse con él.
//
// EL ANCLA. `Popover` se ancla a su hijo, pero aquí las anclas viven en otras partes del árbol
// (la cabecera, la cinta, el panel). Por eso el hijo es una capa muda `position: fixed` que
// copia la caja del ancla del paso, y `autoUpdate` la sigue cuando hay scroll, cambia el
// tamaño o se mueve. Es siempre el MISMO elemento: al cambiar de paso no cambia la referencia
// del popover, y el gestor de foco no devuelve el foco a ningún sitio entre un paso y otro.
//
// SI EL ANCLA NO SE VE:
//   - Si depende de la vista, el paso la saca. Para la cinta (paso 2) pasa de «solo datos» a
//     la vista dividida, como hace «Saltar a la línea temporal». Para el Inspector (paso 3)
//     pide su pestaña con `setWbPanelTab`, que también saca de «solo mapa»; por debajo de
//     `lg`, con una sección abierta, el panel vuelve debajo del mapa. La ficha Dato y la ⓘ se
//     desplazan hasta verse dentro de su contenedor: el carrusel de fichas en móvil y el
//     cuerpo del panel.
//   - Si aun así no hay ancla, el paso se degrada a un panel centrado en la pantalla, con el
//     mismo contenido. Pasa con un dato sin años (no tiene cinta) o sin cabecera (no hay ficha
//     Dato). Su acción, si no se puede hacer, sale deshabilitada y dice por qué.
//   - En el paso 3, la ⓘ solo existe con una ubicación que tenga dato. Hasta entonces el paso
//     se ancla a la cifra o al panel y dice qué hacer, y en cuanto aparece la ⓘ se ancla a ella.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { autoUpdate } from "@floating-ui/react";
import { Popover } from "@/components/ui/Popover";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { useAppStore } from "@/lib/store";
import { useDesde } from "@/lib/hooks/usePuntoCorte";
import { esVisible, resolverLandmark } from "@/lib/hooks/useF6";
import { vistasDestacadas } from "@/lib/core/vistasSistema";
import type { VistaPaquete } from "@/lib/core/vistas";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { ID_CINTA } from "./Timeline";

/** Los pasos, en orden. El id da sus textos (`onboarding.pasos.<id>`). */
export const PASOS = ["dato", "cinta", "cifra"] as const;
export type PasoOnboarding = (typeof PASOS)[number];

/** Dónde está la ficha Dato (`FichasVista` la marca con `data-ficha`). */
export const SELECTOR_FICHA_DATO = '[data-ficha="dato"]';
/** El asa de la cinta: el control del año, que se mueve con las flechas. */
export const SELECTOR_ASA = `#${ID_CINTA} [role="slider"]`;
/** La franja de la cifra del Inspector y, dentro, el disparador de su `BadgeProcedencia`. */
const SELECTOR_FRANJA = '[data-testid="inspector-franja"]';
export const SELECTOR_PROCEDENCIA = `${SELECTOR_FRANJA} [data-disparador-procedencia]`;

/** A qué se ancla el paso ahora mismo. `centrado`: a nada (panel en el centro). */
export type TipoAncla = "ficha" | "asa" | "procedencia" | "franja" | "panel" | "centrado";

interface Ancla {
  tipo: TipoAncla;
  el: HTMLElement | null;
}

const visible = (el: HTMLElement | null): el is HTMLElement => !!el && esVisible(el);

/** El ancla del paso en el documento tal como está, o el panel centrado si no se ve ninguna. */
export function buscarAncla(paso: PasoOnboarding): Ancla {
  if (typeof document === "undefined") return { tipo: "centrado", el: null };
  const q = (selector: string) => document.querySelector<HTMLElement>(selector);
  const candidatas: [TipoAncla, HTMLElement | null][] =
    paso === "dato"
      ? [["ficha", q(SELECTOR_FICHA_DATO)]]
      : paso === "cinta"
        ? [["asa", q(SELECTOR_ASA)]]
        : [
            ["procedencia", q(SELECTOR_PROCEDENCIA)],
            ["franja", q(SELECTOR_FRANJA)],
            // El panel de datos: el `<aside>` de primer nivel del shell (como en F6).
            ["panel", resolverLandmark(document.body, "aside")],
          ];
  for (const [tipo, el] of candidatas) if (visible(el)) return { tipo, el };
  return { tipo: "centrado", el: null };
}

/**
 * Lo que hace el paso para que su ancla se vea, si depende de la vista: lo mismo que
 * «Saltar a la línea temporal» para la cinta, y pedir la pestaña del Inspector para la cifra.
 */
function mostrar(paso: PasoOnboarding) {
  const st = useAppStore.getState();
  if (paso === "cinta" && st.wbVista === "datos") st.setWbVista("dividida");
  if (paso === "cifra" && (st.wbPanelTab !== "inspector" || st.wbVista === "mapa")) st.setWbPanelTab("inspector");
}

const mismaAncla = (a: Ancla, b: Ancla) => a.tipo === b.tipo && a.el === b.el;

/**
 * Vuelve a buscar el ancla del paso cuando el documento cambia (un panel que se monta, una
 * clase `hidden` que se pone) o la ventana cambia de tamaño, una vez por fotograma como mucho.
 * Al ENTRAR en el paso ya se buscó, en el mismo gesto que lo trajo (`irA`), para pintarlo
 * anclado desde el primer fotograma; al suscribirse se busca otra vez, antes de pintar, por si
 * el recorrido se montó a la vez que su ancla (la cabecera de un shell recién abierto).
 */
function useVigilarAncla(paso: PasoOnboarding, alCambiar: (paso: PasoOnboarding, ancla: Ancla) => void) {
  useLayoutEffect(() => {
    let marco = 0;
    const programar = () => {
      if (marco) return;
      marco = requestAnimationFrame(() => {
        marco = 0;
        alCambiar(paso, buscarAncla(paso));
      });
    };
    alCambiar(paso, buscarAncla(paso));
    const observador = new MutationObserver(programar);
    observador.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "inert"],
    });
    window.addEventListener("resize", programar);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", programar);
      if (marco) cancelAnimationFrame(marco);
    };
  }, [paso, alCambiar]);
}

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** La caja del ancla en la ventana, siguiéndola mientras se mueva. `null` sin ancla. */
function useCaja(el: HTMLElement | null): Caja | null {
  const [caja, setCaja] = useState<(Caja & { el: HTMLElement }) | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    // `autoUpdate` pide una referencia y un flotante: aquí los dos son el ancla, que es lo
    // único que hay que seguir. Mide en cuanto empieza, antes de pintar.
    return autoUpdate(el, el, () => {
      const r = el.getBoundingClientRect();
      setCaja((c) =>
        c && c.el === el && c.x === r.left && c.y === r.top && c.w === r.width && c.h === r.height
          ? c
          : { el, x: r.left, y: r.top, w: r.width, h: r.height },
      );
    });
  }, [el]);
  // La caja es la de ESTE ancla; la de uno anterior no vale ni un fotograma.
  return el && caja?.el === el ? caja : null;
}

const FOCO =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

/** Una tarjeta del paso 1: una vista de fábrica, u «Otro dato…». */
function Tarjeta({
  titulo,
  cuerpo,
  activa,
  onClick,
}: {
  titulo: string;
  cuerpo: string;
  activa?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      title={cuerpo}
      className={cn(
        "flex h-full w-full flex-col items-start rounded-md border px-2 py-1.5 text-left transition-colors",
        activa
          ? "border-accent bg-accent-soft"
          : "border-border bg-surface-2 hover:border-border-strong hover:bg-surface-1",
        FOCO,
      )}
    >
      <span className="text-xs font-medium text-fg">{titulo}</span>
      <span className="mt-0.5 line-clamp-2 text-2xs text-fg-muted">{cuerpo}</span>
    </button>
  );
}

/** El recorrido abierto. Se monta al abrirse, así que siempre empieza en el paso 1. */
function Recorrido() {
  const t = useT();
  const locale = useLocale();
  const cerrar = useAppStore((s) => s.dismissOnboarding);
  const aplicarVista = useAppStore((s) => s.aplicarVista);
  const vistaActiva = useAppStore((s) => s.vistaActiva);
  const anchoGrande = useDesde("lg");

  // El paso y su ancla van juntos: el contenido de un paso depende de lo que encontró (la ⓘ o
  // solo el panel, la cinta o nada). El ancla del paso 1 se busca ya al montar: lo normal es
  // abrirlo desde ⋯ › Ayuda, sobre un shell ya pintado.
  const [{ indice, ancla }, setEstado] = useState(() => ({ indice: 0, ancla: buscarAncla(PASOS[0]) }));
  const paso = PASOS[indice];
  const caja = useCaja(ancla.el);

  const alCambiarAncla = useCallback((de: PasoOnboarding, nueva: Ancla) => {
    setEstado((e) => (PASOS[e.indice] === de && !mismaAncla(e.ancla, nueva) ? { ...e, ancla: nueva } : e));
  }, []);
  useVigilarAncla(paso, alCambiarAncla);

  // A quién vuelve el foco al cerrarse: quien lo tenía al abrirse (el ⋯ de la cabecera, que
  // abre Ayuda cuando el menú ya le ha devuelto el foco).
  const devolverFoco = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const activo = document.activeElement;
    devolverFoco.current = activo instanceof HTMLElement && activo !== document.body ? activo : null;
  }, []);

  // La ficha Dato y la ⓘ, a la vista dentro de lo que las recorte (el carrusel de fichas en
  // móvil, el cuerpo del panel). La cinta no: su eje recorta a propósito y no se desplaza.
  useEffect(() => {
    if (ancla.el && ancla.tipo !== "asa") ancla.el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [ancla]);

  // Si al cambiar de paso el foco se queda sin sitio (la tarjeta pulsada ya no está), va al
  // título del paso nuevo, que además lo anuncia.
  const titulo = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement === document.body) titulo.current?.focus();
  }, [indice]);

  const irA = (i: number) => {
    // Lo que el paso necesita a la vista, pintado YA (el panel, la cinta), para buscar su
    // ancla en el documento nuevo y pintar el paso anclado desde el primer fotograma.
    flushSync(() => mostrar(PASOS[i]));
    setEstado({ indice: i, ancla: buscarAncla(PASOS[i]) });
  };

  const elegirVista = (v: VistaPaquete) => {
    aplicarVista(v, { origen: "defecto" });
    irA(1);
  };

  // «Otro dato…»: el paso 2 deja sitio (el popover se va a la cinta) y, en la tarea
  // siguiente, la ficha Dato se abre y se queda con el foco.
  const abrirFichaDato = (ficha: HTMLElement) => {
    irA(1);
    setTimeout(() => ficha.click(), 0);
  };

  // La acción del último paso termina el recorrido: la ficha de procedencia saldría encima del
  // popover. El foco vuelve a la ⓘ, y en la tarea siguiente la ⓘ abre su ficha.
  const abrirProcedencia = (boton: HTMLElement) => {
    devolverFoco.current = boton;
    cerrar();
    setTimeout(() => boton.click(), 0);
  };

  const total = PASOS.length;
  const ultimo = indice === total - 1;
  const tituloPaso = t(`onboarding.pasos.${paso}.titulo`);

  // Lo que la acción de cada paso necesita del ancla (y si no lo hay, la acción no se ofrece
  // o sale deshabilitada con su motivo).
  const fichaDato = ancla.tipo === "ficha" ? ancla.el : null;
  const asa = ancla.tipo === "asa" ? ancla.el : null;
  const procedencia = ancla.tipo === "procedencia" ? ancla.el : null;

  // Las vistas que ofrece el paso 1: las de sistema marcadas `destacada`
  // (`lib/config/vistasSistema.json`). §6.3 pide cuatro: Política, Económica, Demografía y
  // «Elecciones 2023». La cuarta no es una vista de sistema, así que su sitio lo ocupa
  // «Otro dato…», que abre la ficha Dato.
  const vistas = vistasDestacadas(locale);

  const placement =
    ancla.tipo === "centrado" || ancla.tipo === "ficha"
      ? "bottom"
      : ancla.tipo === "asa"
        ? "top"
        : anchoGrande
          ? "left"
          : "top";

  // La capa muda: la caja del ancla, o un punto en el centro de la pantalla a un tercio del
  // alto (el panel centrado cuelga de él).
  const estiloCapa: CSSProperties = caja
    ? { left: caja.x, top: caja.y, width: caja.w, height: caja.h }
    : { left: "50%", top: "33%", width: 0, height: 0 };

  const contenido = (
    <div
      data-testid="onboarding"
      data-paso={paso}
      data-ancla={ancla.tipo}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        cerrar();
      }}
      className="flex flex-col"
    >
      {/* Al cambiar de paso, el lector de pantalla dice cuál es el nuevo. */}
      <div aria-live="polite" className="px-4 pt-3">
        <p className="text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
          {t("onboarding.titulo")} · {t("onboarding.pasoDe", { paso: indice + 1, total })}
        </p>
        <h2 ref={titulo} tabIndex={-1} className="mt-0.5 text-sm font-semibold text-fg outline-none">
          {tituloPaso}
        </h2>
      </div>

      <div className="px-4 pb-3 pt-1 text-xs text-fg-muted">
        <p>{t(`onboarding.pasos.${paso}.cuerpo`)}</p>

        {paso === "dato" && (
          <ul aria-label={t("onboarding.pasos.dato.vistas")} className="mt-2 grid grid-cols-2 gap-1.5">
            {vistas.map((v) => (
              <li key={v.id}>
                <Tarjeta
                  titulo={v.nombre}
                  cuerpo={v.descripcion}
                  activa={vistaActiva?.id === v.id}
                  onClick={() => elegirVista(v)}
                />
              </li>
            ))}
            {fichaDato && (
              <li>
                <Tarjeta
                  titulo={t("onboarding.pasos.dato.otroDato")}
                  cuerpo={t("onboarding.pasos.dato.otroDatoCuerpo")}
                  onClick={() => abrirFichaDato(fichaDato)}
                />
              </li>
            )}
          </ul>
        )}

        {paso === "cinta" && (
          <>
            {!asa && <p className="mt-1.5">{t("onboarding.pasos.cinta.sinCinta")}</p>}
            <Button
              size="sm"
              className="mt-2"
              motivoDeshabilitado={asa ? undefined : t("onboarding.pasos.cinta.sinCinta")}
              // Con el foco en el asa, ← y → ya cambian de año: se prueba de verdad.
              onClick={() => asa?.focus()}
            >
              {t("onboarding.pasos.cinta.probar")}
            </Button>
          </>
        )}

        {paso === "cifra" && (
          <>
            {!procedencia && <p className="mt-1.5">{t("onboarding.pasos.cifra.sinCifra")}</p>}
            <Button
              size="sm"
              className="mt-2"
              motivoDeshabilitado={procedencia ? undefined : t("onboarding.pasos.cifra.sinCifra")}
              onClick={() => procedencia && abrirProcedencia(procedencia)}
            >
              {t("onboarding.pasos.cifra.abrir")}
            </Button>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2">
        <Button size="sm" variant="ghost" onClick={cerrar}>
          {t("onboarding.yaSe")}
        </Button>
        <div className="flex items-center gap-1.5">
          {indice > 0 && (
            <Button size="sm" variant="ghost" onClick={() => irA(indice - 1)}>
              {t("onboarding.anterior")}
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => (ultimo ? cerrar() : irA(indice + 1))}>
            {ultimo ? t("onboarding.terminar") : t("onboarding.siguiente")}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <Popover
      abierto
      cierraSolo={false}
      etiqueta={t("onboarding.etiqueta", { paso: indice + 1, total, titulo: tituloPaso })}
      placement={placement}
      devolverFocoA={devolverFoco}
      className="z-popover w-80 max-w-[calc(100vw-2rem)] max-h-[80vh] overflow-y-auto rounded-lg border border-border-strong bg-surface-3 text-fg shadow-3"
      content={() => contenido}
    >
      <span
        aria-hidden
        data-testid="onboarding-ancla"
        className="pointer-events-none fixed"
        style={estiloCapa}
      />
    </Popover>
  );
}

/**
 * Mientras `onboardingDismissed` sea falso. Arranca cerrado (ver `uiSlice`): lo abre
 * ⋯ › Ayuda de la cabecera.
 */
export default function Onboarding() {
  const cerrado = useAppStore((s) => s.onboardingDismissed);
  return cerrado ? null : <Recorrido />;
}
