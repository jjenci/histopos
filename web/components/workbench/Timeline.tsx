"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { useEjeTiempo, type EjeTiempoMontado } from "@/lib/query/useEjeTiempo";
import {
  anioVacio,
  esMarca,
  fuentesDelTick,
  marcasDe,
  ORIGEN_ANIO,
  siguienteMarca,
  type TickEje,
} from "@/lib/core/ejeTiempo";
import { textoAnio } from "@/lib/core/historico";
import { textoAvisoPeriodo, type AvisoPeriodo } from "@/lib/core/avisoPeriodo";
import type { ClaveI18n, Locale } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { metricaCoropleta } from "@/lib/core/datoActivo";
import { useAppStore } from "@/lib/store";
import { usePointerDrag } from "@/lib/hooks/usePointerDrag";
import { IconButton } from "@/components/ui/IconButton";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/components/ui/cn";
import { ANCLAJE } from "@/components/map/anclajes";

/** El `id` de la cinta: destino de «Saltar a la línea temporal» y zona de F6. */
export const ID_CINTA = "cinta";

// Separación entre dos marcas CONSECUTIVAS DEL EJE, en píxeles. Por marca y no por
// año: el eje es continuo año a año en su tramo denso, pero antes de él solo lleva
// los años que tienen algo (Maddison baja al año 1; el mapa histórico va por siglos
// hasta 1500). Colocar por ÍNDICE hace que los dos tramos convivan: cada marca ocupa
// lo mismo y el eje es navegable de punta a punta.
const PX_PER_TICK = 16;
// Movimiento mínimo (px) para tratar el gesto como arrastre y no como clic.
const DRAG_THRESHOLD = 4;
// Marcas que se pintan a cada lado del cursor. La cinta visible enseña ~12 por lado;
// el resto es margen para que un arrastre no descubra el vacío.
const VENTANA = 48;
// Mayús + ← →: cuántos años salta el cursor.
const SALTO_LARGO = 10;
// Franjas de cobertura que caben bajo el eje sin comerse los rótulos.
const MAX_FRANJAS = 4;
const ALTO_FRANJA = 2;
const PASO_FRANJA = 3;

/**
 * LA línea temporal: una sola, para todo lo que se mira.
 *
 * Antes eran dos cintas que se relevaban —una de elecciones, que saltaba de
 * convocatoria en convocatoria, y otra de años, hecha con los periodos del
 * indicador activo— y el eje cambiaba con la fuente. Ahora es un eje de años
 * continuo que no depende de dónde sale el dato; lo que cambia con la fuente son
 * las MARCAS que lleva encima (ver `lib/core/ejeTiempo.ts`):
 *
 *  · los años con dato del indicador van llenos, y bajo el eje hay una franja por
 *    fuente que dice qué años cubre cada una — opaca donde es la que se usa,
 *    atenuada donde está disponible pero no es la elegida;
 *  · las marcas del dominio que lleva el cursor son puntos sobre su año (las
 *    elecciones: 2019 lleva dos), con sus nombres y su ficha, que da él;
 *  · con el mapa histórico, los años de los que hay lindes llevan una muesca.
 *
 * El año elegido está SIEMPRE en el centro (marca central fija). Un año sin nada se
 * puede elegir igual: se ve atenuado y el mapa dice que no hay dato. La marca central
 * se pone de aviso cuando la fuente que se sirve no es la que el usuario eligió.
 *
 * Se mueve con ‹ › (año a año), ⏮ ⏭ (a la marca siguiente: el próximo año con dato o
 * la próxima elección), arrastrando, haciendo clic en un año, escribiéndolo o con el
 * teclado sobre el asa (`role="slider"`, diseño §9.2):
 *
 *  · ← →  un año (↑ ↓ también, como en todo control deslizante);
 *  · Mayús + ← →  diez años (en el tramo disperso del eje, hasta la primera marca que
 *    esté al menos a esa distancia; al final del eje, el extremo);
 *  · Re Pág / Av Pág  la marca anterior / siguiente: lo mismo que ⏮ ⏭. Con elecciones
 *    es la elección anterior o siguiente; con datos, que no tienen elecciones en la
 *    cinta, el año anterior o siguiente CON DATO (con el mapa histórico, también los
 *    años con lindes). Si no hay más en esa dirección, no se mueve;
 *  · Inicio / Fin  el primer y el último año del eje.
 *
 * Las teclas se atienden en todo el eje, no solo en el asa: con el foco en un año (tras
 * pulsarlo) siguen moviendo el cursor.
 *
 * En móvil (por debajo de `sm`, §8) la cinta es COMPACTA, de 48 px: el cursor con su año,
 * ‹ › y el campo del año. Se quedan fuera ⏮ ⏭ (Re Pág / Av Pág siguen valiendo en el asa)
 * y las franjas de cobertura. Lo decide el CSS: el servidor no sabe el ancho.
 */
/** Los nombres de ⏮ ⏭ y por qué se apagan sin dominio en el cursor: los años con dato. */
const ETIQUETAS_NUCLEO: Record<"anterior" | "siguiente" | "sinAntes" | "sinDespues", ClaveI18n> = {
  anterior: "timeline.anteriorConDato",
  siguiente: "timeline.siguienteConDato",
  sinAntes: "timeline.motivo.sinDatoAntes",
  sinDespues: "timeline.motivo.sinDatoDespues",
};

/** Un punto de una marca de dominio en la cinta: un botón de pocos píxeles, con foco visible. */
const PUNTO_MARCA =
  "pointer-events-auto block shrink-0 rounded-full border p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

export default function Timeline() {
  const t = useT();
  const locale = useLocale();
  const {
    eje, anio, irAAnio, irAMarca, lectura, cursor, mapaConTiempo, cobertura, datasets, resolucion,
  } = useEjeTiempo();
  // Qué se mira: con un indicador hay una fuente que nombrar en el `aria-valuetext`;
  // con una fórmula, sin dato o sin coropleta (el resultado, la lente «Gobierno»), no. La
  // misma regla que los avisos.
  const tipoDato = useAppStore((s) => metricaCoropleta(s.dato.metrica)?.kind ?? null);

  const [dragDx, setDragDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragDxRef = useRef(0);

  const idx = Math.max(0, eje.anios.indexOf(anio));

  const drag = usePointerDrag({
    // La captura espera al umbral: un clic sobre un año tiene que llegar a su botón.
    umbral: DRAG_THRESHOLD,
    onStart: () => {
      setDragging(true);
      dragDxRef.current = 0;
    },
    onMove: (dx) => {
      dragDxRef.current = dx;
      setDragDx(dx);
    },
    onEnd: () => {
      setDragging(false);
      const dx = dragDxRef.current;
      setDragDx(0);
      // Gesto corto → era un clic; lo gestiona el botón de la marca.
      if (Math.abs(dx) < DRAG_THRESHOLD || eje.anios.length === 0) return;
      // Snap por ÍNDICE, como el posicionamiento: arrastrar N marcas mueve N marcas,
      // sean siglos o años.
      const destino = Math.round(idx - dx / PX_PER_TICK);
      const acotado = Math.min(eje.anios.length - 1, Math.max(0, destino));
      if (eje.anios[acotado] !== anio) irAAnio(eje.anios[acotado]);
    },
  });

  // Las franjas: por cada fuente, los tramos de marcas consecutivas que cubre,
  // partidos donde deja o empieza a ser LA QUE SE USA. En el año activo manda lo que
  // dice el servidor; en los demás, la previsión del catálogo.
  const desde = Math.max(0, idx - VENTANA);
  const hasta = Math.min(eje.ticks.length - 1, idx + VENTANA);
  const usadaEnCursor = resolucion?.usada?.dataset ?? null;
  const franjas = useMemo(() => {
    const usadaEn = (tk: TickEje) => (tk.anio === anio && usadaEnCursor ? usadaEnCursor : fuentesDelTick(tk)[0]);
    // No caben todas: entran primero las que SE USAN en algún año de los que se ven
    // (si no, un tramo servido por la quinta fuente saldría sin franja, como si no
    // hubiera dato) y luego las demás, en el orden de la política.
    const todas = [...new Set(cobertura.map((c) => c.dataset))];
    const usos = new Map<string, number>();
    for (let i = desde; i <= hasta; i++) {
      const u = usadaEn(eje.ticks[i]);
      if (u) usos.set(u, (usos.get(u) ?? 0) + 1);
    }
    const elegidas = new Set(
      [...todas].sort((x, y) => (usos.get(y) ?? 0) - (usos.get(x) ?? 0)).slice(0, MAX_FRANJAS),
    );
    const visibles = todas.filter((d) => elegidas.has(d));
    return visibles.map((dataset, fila) => {
      const tramos: { i0: number; n: number; usada: boolean }[] = [];
      for (let i = desde; i <= hasta; i++) {
        const tk = eje.ticks[i];
        if (!fuentesDelTick(tk).includes(dataset)) continue;
        const usada = usadaEn(tk) === dataset;
        const ultimo = tramos[tramos.length - 1];
        // Un tramo no cruza un salto del eje: a los dos lados no hay años contiguos.
        if (ultimo && ultimo.i0 + ultimo.n === i && ultimo.usada === usada && !tk.salto) ultimo.n++;
        else tramos.push({ i0: i, n: 1, usada });
      }
      return { dataset, fila, tramos };
    });
  }, [cobertura, eje, desde, hasta, anio, usadaEnCursor]);
  const nDatasets = new Set(cobertura.map((c) => c.dataset)).size;
  const altoFranjas = franjas.length > 0 ? franjas.length * PASO_FRANJA + 1 : 0;

  // Con un solo año no hay eje que recorrer.
  if (eje.anios.length <= 1) return null;

  const translate = -idx * PX_PER_TICK + dragDx;
  const minY = eje.anios[0];
  const maxY = eje.anios[eje.anios.length - 1];

  const mover = (delta: number) => {
    const next = Math.min(eje.anios.length - 1, Math.max(0, idx + delta));
    if (eje.anios[next] !== anio) irAAnio(eje.anios[next]);
  };
  const marca = (tk: TickEje) => esMarca(tk, lectura);
  const marcaAnterior = siguienteMarca(eje, anio, -1, marca);
  const marcaSiguiente = siguienteMarca(eje, anio, 1, marca);
  const irAlAnio = (value: string) => {
    const y = parseInt(value, 10);
    if (Number.isNaN(y)) return;
    // El año escrito, si está en el eje; si no, el más cercano que sí.
    const destino = eje.anios.reduce((m, a) => (Math.abs(a - y) < Math.abs(m - y) ? a : m), eje.anios[0]);
    if (destino !== anio) irAAnio(destino);
  };

  // Los nombres de ⏮ ⏭ y por qué se apagan: los del dominio que lleva el cursor o, sin él, «con dato».
  const etiquetas = cursor?.etiquetas ?? ETIQUETAS_NUCLEO;

  // Rótulos por VALOR en el tramo continuo (lustros; décadas si el eje es largo) y uno
  // de cada tres en el disperso, donde los años no siguen ningún paso.
  const pasoRotulo = eje.anios.length > 150 ? 10 : 5;
  // Los vecinos inmediatos del año activo callan: su rótulo se montaría sobre el suyo.
  const conRotulo = (tk: TickEje, i: number) =>
    tk.anio === anio ||
    (Math.abs(i - idx) > 1 &&
      (tk.anio >= eje.inicioContinuo ? tk.anio % pasoRotulo === 0 : i % 3 === 0));

  // El aviso es para cuando se sustituye lo que el USUARIO eligió. Que la fuente de
  // referencia no llegue a 1850 y se sirva la histórica es el funcionamiento normal
  // de un eje largo: se dice en la leyenda, pero no es una alarma.
  const sustituida = !!resolucion?.sustitucion && resolucion.explicita;
  const sinDato = cursor === null && !!resolucion?.sinDato;

  // Lo que dice el lector al mover el asa: el periodo como lo dice la región de avisos
  // del lienzo (`AvisosVista`), sin la cobertura, que se cuenta cuando el dato ha llegado.
  const valorTexto = textoAvisoPeriodo(
    avisoDelCursor({
      cursor, anio, tick: eje.ticks.find((tk) => tk.anio === anio), resolucion, datasets,
      conFuente: tipoDato !== null && tipoDato !== "formula",
      locale,
    }),
    locale,
  );

  /** A qué año lleva cada tecla; `undefined` = la tecla no es de la cinta. */
  const destinoDeTecla = (e: React.KeyboardEvent): number | null | undefined => {
    if (e.altKey || e.ctrlKey || e.metaKey) return undefined;
    const ultimo = eje.anios.length - 1;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        return e.shiftKey ? anioADistancia(eje.anios, idx, 1, SALTO_LARGO) : eje.anios[Math.min(ultimo, idx + 1)];
      case "ArrowLeft":
      case "ArrowDown":
        return e.shiftKey ? anioADistancia(eje.anios, idx, -1, SALTO_LARGO) : eje.anios[Math.max(0, idx - 1)];
      // Re Pág / Av Pág: lo que hacen ⏮ ⏭ (la elección, o el año con dato, anterior y
      // siguiente). `null` si no hay más: la tecla se come igual, sin mover nada.
      case "PageUp":
        return marcaAnterior;
      case "PageDown":
        return marcaSiguiente;
      case "Home":
        return eje.anios[0];
      case "End":
        return eje.anios[ultimo];
      default:
        return undefined;
    }
  };

  return (
    <MarcoCinta>
      {/* Cluster izquierdo (flex-1): equilibra al derecho para que la cinta —y por
          tanto el año elegido— quede en el centro de la barra. */}
      <div className="flex flex-1 items-center justify-end">
        <IconButton
          size="sm"
          label={t(etiquetas.anterior)}
          motivoDeshabilitado={marcaAnterior !== null ? undefined : t(etiquetas.sinAntes)}
          icon={<ChevronsLeft className="h-4 w-4" />}
          onClick={() => marcaAnterior !== null && irAAnio(marcaAnterior)}
          className="max-sm:hidden"
        />
        <IconButton
          size="sm"
          label={t("timeline.anterior")}
          motivoDeshabilitado={idx === 0 ? t("timeline.motivo.primerAnio") : undefined}
          icon={<ChevronLeft className="h-4 w-4" />}
          onClick={() => mover(-1)}
        />
      </div>

      {/* El eje. No es él el control (lleva botones dentro, y un `slider` hace
          presentacionales a sus hijos): el control es el asa. Las teclas se atienden aquí
          para que sigan valiendo con el foco en un año recién pulsado. */}
      <div
        onPointerDown={drag.onPointerDown}
        // Sin esto el navegador se queda el gesto para hacer scroll antes de
        // que lleguen los eventos de puntero. El alto va en una variable para que la
        // cinta compacta (móvil, sin franjas) lo pueda pisar desde el CSS.
        style={{ touchAction: "none", "--alto-eje": `${28 + altoFranjas}px` } as React.CSSProperties}
        onKeyDown={(e) => {
          const destino = destinoDeTecla(e);
          if (destino === undefined) return;
          e.preventDefault();
          if (destino !== null && destino !== anio) irAAnio(destino);
        }}
        className={cn(
          "relative h-(--alto-eje) w-full max-w-sm overflow-hidden rounded select-none max-sm:h-7",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        {/* Eje base */}
        <div className="pointer-events-none absolute inset-x-0 top-[9px] h-px bg-border" />
        {/* El asa: la marca central fija, donde está siempre el año elegido. Es el
            control deslizante (§9.2) y el destino de «Saltar a la línea temporal». Mide
            una marca de ancho y enseña una raya de 1 px: de aviso si la fuente que se
            sirve no es la preferida, apagada si ese año no tiene dato. El anillo de foco
            va por dentro: la cinta recorta lo que sale de ella. Sin puntero (el clic es
            de los años y el arrastre del eje); se llega con Tab. */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("timeline.asa")}
          aria-valuemin={minY}
          aria-valuemax={maxY}
          aria-valuenow={anio}
          aria-valuetext={valorTexto}
          data-testid="cursor-eje"
          data-estado={sinDato ? "sin-dato" : sustituida ? "sustituida" : "normal"}
          className={cn(
            "pointer-events-none absolute left-1/2 top-0 bottom-0 -translate-x-1/2 rounded-sm outline-none",
            "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
          )}
          style={{ width: PX_PER_TICK }}
        >
          <span
            aria-hidden
            className={cn(
              "absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2",
              sinDato ? "bg-fg-subtle/60" : sustituida ? "bg-warning" : "bg-accent/50",
            )}
          />
        </div>

        {/* Cinta desplazable: anclada en el centro (left-1/2) y trasladada para que el
            año activo caiga siempre ahí, sin medir el ancho. */}
        <div
          className={cn(
            "absolute inset-y-0 left-1/2",
            dragging ? "" : "transition-transform duration-300 ease-out",
          )}
          style={{ transform: `translateX(${translate}px)` }}
        >
          {eje.ticks.slice(desde, hasta + 1).map((tk, k) => {
            const i = desde + k;
            const activo = tk.anio === anio;
            const apagado = anioVacio(tk, lectura);
            // Las marcas del dominio que lleva el cursor, con las que lo acompañan (las hermanas de
            // una elección: otra jurisdicción del mismo país), que se pintan huecas.
            const propias = cursor ? marcasDe(tk, cursor.dominio) : [];
            const deDominio = propias.length > 0;
            return (
              <div
                key={tk.anio}
                className="absolute top-0 -translate-x-1/2"
                style={{ left: `${i * PX_PER_TICK}px`, height: 28 }}
              >
                {tk.salto && (
                  // Entre esta marca y la anterior hay años que el eje no enseña.
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -left-[6px] top-[3px] text-2xs leading-none text-fg-subtle"
                  >
                    ⋯
                  </span>
                )}
                {mapaConTiempo && tk.historico && (
                  // Hay lindes históricas de este año.
                  <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[3px] w-px -translate-x-1/2 bg-fg-muted" />
                )}
                <Tooltip content={<FichaAnio tick={tk} eje={{ cursor, datasets, activo, resolucion }} />}>
                  <button
                    type="button"
                    onClick={() => irAAnio(tk.anio)}
                    aria-label={textoAnio(tk.anio, locale)}
                    aria-pressed={activo}
                    data-vacio={apagado || undefined}
                    className={cn(
                      "flex h-full flex-col items-center gap-0.5 px-0.5 pt-[5px] transition-colors",
                      activo ? "text-fg" : apagado ? "text-fg-subtle/50 hover:text-fg-muted" : "text-fg-muted hover:text-fg",
                    )}
                  >
                    {cursor && deDominio ? (
                      // Hueco del tamaño de los puntos de las marcas: los puntos de
                      // verdad van FUERA del botón (abajo), porque un control dentro de
                      // otro no se alcanza con el teclado —la 2.ª elección de 2019 no
                      // tenía cómo elegirse sin ratón—.
                      <span aria-hidden className="invisible flex h-[9px] items-center gap-px">
                        {propias.map((m) => (
                          <span
                            key={m.clave}
                            className={cn("block rounded-full border", cursor.marcaActiva(m.clave) ? "h-2 w-2" : "h-1.5 w-1.5")}
                          />
                        ))}
                      </span>
                    ) : (
                      <span className="flex h-[9px] items-center">
                        <span
                          className={cn(
                            "block rounded-full border",
                            activo
                              ? "h-2 w-2 bg-accent border-accent"
                              : apagado || cursor !== null
                                // Año sin nada propio: un punto mínimo, que sigue
                                // siendo un sitio donde pararse.
                                ? "h-[3px] w-[3px] border-transparent bg-border-strong"
                                : "h-1.5 w-1.5 bg-surface-1 border-border-strong",
                          )}
                        />
                      </span>
                    )}
                    {/* Sin partir: la marca mide 16 px y «44 a. C.» se rompía en tres
                        líneas, de las que solo cabía la primera («44»). */}
                    <span
                      data-testid="rotulo-anio"
                      className={cn(
                        "whitespace-nowrap text-2xs leading-none num",
                        activo && "font-semibold",
                        !conRotulo(tk, i) && "opacity-0",
                      )}
                    >
                      {textoAnio(tk.anio, locale)}
                    </span>
                  </button>
                </Tooltip>
                {cursor && deDominio && (
                  // Las marcas del año, una por punto, encima del hueco que les deja el botón
                  // del año. Cada punto elige LA SUYA (2019 tuvo dos elecciones); el botón del
                  // año elige el año. Botones de verdad: se tabulan y se pulsan.
                  <span className="pointer-events-none absolute left-1/2 top-[5px] flex h-[9px] -translate-x-1/2 items-center gap-px">
                    {propias.filter((m) => !m.acompana).map((m) => (
                      <button
                        key={m.clave}
                        type="button"
                        title={cursor.nombreMarca(m.clave, locale)}
                        aria-label={cursor.nombreMarca(m.clave, locale)}
                        aria-pressed={cursor.marcaActiva(m.clave)}
                        onClick={() => irAMarca(m, tk.anio)}
                        className={cn(
                          PUNTO_MARCA,
                          cursor.marcaActiva(m.clave)
                            ? "h-2 w-2 bg-accent border-accent"
                            : "h-1.5 w-1.5 bg-fg-muted border-fg-muted hover:bg-fg hover:border-fg",
                        )}
                      />
                    ))}
                    {/* Las que acompañan, huecas (las hermanas: elegirlas cambia de
                        jurisdicción). No son marcas (⏮ ⏭ las saltan). */}
                    {propias.filter((m) => m.acompana).map((m) => (
                      <button
                        key={m.clave}
                        type="button"
                        title={cursor.nombreMarca(m.clave, locale)}
                        aria-label={cursor.nombreMarca(m.clave, locale)}
                        aria-pressed={false}
                        data-hermana
                        onClick={() => irAMarca(m, tk.anio)}
                        className={cn(PUNTO_MARCA, "h-1.5 w-1.5 border-fg-muted bg-transparent hover:border-fg")}
                      />
                    ))}
                  </span>
                )}
              </div>
            );
          })}

          {/* Franjas de cobertura: una fila por fuente, bajo los rótulos. */}
          {franjas.map(({ dataset, fila, tramos }) =>
            tramos.map(({ i0, n, usada }) => (
              <span
                key={`${dataset}-${i0}`}
                aria-hidden
                data-testid="franja-fuente"
                data-dataset={dataset}
                data-usada={usada || undefined}
                className="pointer-events-none absolute rounded-full max-sm:hidden"
                style={{
                  left: i0 * PX_PER_TICK - PX_PER_TICK / 2 + 1,
                  width: n * PX_PER_TICK - 2,
                  top: 28 + fila * PASO_FRANJA,
                  height: ALTO_FRANJA,
                  background: datasets.color(dataset),
                  opacity: usada ? 1 : 0.3,
                }}
              />
            )),
          )}
        </div>

        {nDatasets > MAX_FRANJAS && (
          // Sin franjas (cinta compacta) tampoco se cuentan las que no caben.
          <span
            className="pointer-events-none absolute bottom-0 right-0 rounded-xs bg-surface-1/90 px-0.5 text-2xs leading-none text-fg-subtle max-sm:hidden"
            title={t("timeline.fuentesMas", { count: nDatasets - MAX_FRANJAS })}
          >
            +{nDatasets - MAX_FRANJAS}
          </span>
        )}
      </div>

      {/* Cluster derecho (flex-1): siguiente año, siguiente marca y campo de año. */}
      <div className="flex flex-1 items-center justify-start gap-0.5">
        <IconButton
          size="sm"
          label={t("timeline.siguiente")}
          motivoDeshabilitado={idx === eje.anios.length - 1 ? t("timeline.motivo.ultimoAnio") : undefined}
          icon={<ChevronRight className="h-4 w-4" />}
          onClick={() => mover(1)}
        />
        <IconButton
          size="sm"
          label={t(etiquetas.siguiente)}
          motivoDeshabilitado={marcaSiguiente !== null ? undefined : t(etiquetas.sinDespues)}
          icon={<ChevronsRight className="h-4 w-4" />}
          onClick={() => marcaSiguiente !== null && irAAnio(marcaSiguiente)}
          className="max-sm:hidden"
        />
        <input
          key={anio}
          type="number"
          min={minY}
          max={maxY}
          defaultValue={anio}
          aria-label={t("timeline.irAlAnio")}
          title={t("timeline.irAlAnioAyuda")}
          onKeyDown={(e) => {
            if (e.key === "Enter") irAlAnio(e.currentTarget.value);
          }}
          onBlur={(e) => irAlAnio(e.currentTarget.value)}
          className="ml-1 h-7 w-16 rounded border border-border bg-surface-0 px-1.5 text-center text-xs num text-fg outline-none focus:border-accent"
        />
      </div>
    </MarcoCinta>
  );
}

/**
 * El periodo en el que está el cursor, en la forma de los avisos del lienzo
 * (`AvisoPeriodo`), para el `aria-valuetext` del asa. Sin cobertura.
 *
 *  · Datos con indicador: la fuente que lo sirve, a cuál sustituye o que no hay dato.
 *    Manda lo que ha resuelto el servidor PARA ESE AÑO; mientras llega (se acaba de
 *    mover), la previsión del catálogo, como en la cinta.
 *  · Datos con una fórmula o sin dato (la lente «Gobierno», el mapa histórico): el año;
 *    no hay una fuente que nombrar.
 *  · Un dominio que lleva el cursor: lo que diga él (con elecciones, el año y la
 *    elección en vigor que se pinta, «2021 · Generales noviembre 2019»).
 */
function avisoDelCursor(e: {
  cursor: EjeTiempoMontado["cursor"];
  anio: number;
  tick: TickEje | undefined;
  resolucion: EjeTiempoMontado["resolucion"];
  datasets: Pick<EjeTiempoMontado["datasets"], "nombre">;
  conFuente: boolean;
  locale: Locale;
}): AvisoPeriodo {
  const periodo = textoAnio(e.anio, e.locale);
  if (e.cursor) return e.cursor.textoCursor(e.anio, e.locale);
  if (!e.conFuente) return { periodo };
  const res = e.resolucion && e.resolucion.anio === e.anio ? e.resolucion : null;
  const fuentes = fuentesDelTick(e.tick);
  const usada = res ? (res.usada?.dataset ?? null) : (fuentes[0] ?? null);
  const sust = res?.sustitucion ?? null;
  return {
    periodo,
    fuente: usada ? e.datasets.nombre(usada) : null,
    sustituye: sust ? { fuente: e.datasets.nombre(sust.de.dataset), motivo: sust.motivo } : null,
    sinDato: res ? res.sinDato : fuentes.length === 0,
  };
}

/**
 * El año a `n` años o más del de `idx`, en la dirección `dir`: en el tramo continuo,
 * exactamente `n`; en el disperso (siglos), la primera marca que llegue. Si el eje se
 * acaba antes, su extremo.
 */
function anioADistancia(anios: readonly number[], idx: number, dir: 1 | -1, n: number): number {
  for (let i = idx + dir; i >= 0 && i < anios.length; i += dir) {
    if (Math.abs(anios[i] - anios[idx]) >= n) return anios[i];
  }
  return dir > 0 ? anios[anios.length - 1] : anios[0];
}

/**
 * Lo que hay en un año, dicho con palabras: es el tooltip de cada marca y la clave
 * de las franjas. Qué fuentes tienen dato y cuál se usa; o lo que diga el dominio que lleva
 * el cursor (qué elecciones se celebraron o cuáles estaban en vigor); o que no hay nada.
 */
function FichaAnio({
  tick,
  eje,
}: {
  tick: TickEje;
  eje: Pick<ReturnType<typeof useEjeTiempo>, "cursor" | "datasets" | "resolucion"> & {
    activo: boolean;
  };
}) {
  const t = useT();
  const locale = useLocale();
  const { cursor, datasets, activo, resolucion } = eje;
  if (cursor) {
    return (
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold num">{textoAnio(tick.anio, locale)}</span>
        {cursor.fichaAnio(tick, locale).map((linea) => <span key={linea}>{linea}</span>)}
      </span>
    );
  }
  // En el año activo se dice lo que el servidor ha servido; en los demás, lo que
  // prevé el catálogo.
  const fuentes = fuentesDelTick(tick);
  const usada = activo && resolucion?.usada ? resolucion.usada.dataset : fuentes[0];
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold num">{textoAnio(tick.anio, locale)}</span>
      {fuentes.length === 0 ? (
        // La lente «Gobierno»: no hay indicador, pero sí mandatos que pintar (el año a secas).
        <span>{t(marcasDe(tick, ORIGEN_ANIO).length > 0 ? "timeline.ficha.gobiernos" : "timeline.ficha.sinDato")}</span>
      ) : (
        fuentes.map((d) => (
          <span key={d} className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: datasets.color(d), opacity: d === usada ? 1 : 0.45 }}
            />
            <span className={cn(d === usada && "font-semibold")}>{datasets.nombre(d)}</span>
            {d === usada && <span className="opacity-70">{t("timeline.ficha.enUso")}</span>}
          </span>
        ))
      )}
      {activo && resolucion?.sustitucion && (
        <span className="opacity-80">
          {t("timeline.ficha.sustituye", { fuente: datasets.nombre(resolucion.sustitucion.de.dataset) })}
        </span>
      )}
    </span>
  );
}

/**
 * El chrome de la línea temporal.
 *
 * Desde el rediseño «lienzo primero» NO es una banda de 38 px encima del mapa sino
 * una píldora flotante centrada abajo sobre el lienzo: la cinta se usa a ráfagas y
 * ocupaba alto de mapa todo el rato. El centro de abajo era de una pista de gesto
 * de `MapControls`, que sube un escalón (`ANCLAJE.abajoCentro2`).
 *
 * En móvil mide 48 px justos (§8): los 44 del objetivo táctil de ‹ › caben dentro.
 */
export function MarcoCinta({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div
      id={ID_CINTA}
      role="region"
      aria-label={t("lienzo.cinta")}
      className={`${ANCLAJE.abajoCentro} z-30 pointer-events-auto flex items-center gap-1 w-[min(36rem,calc(100%-1.5rem))] rounded-full border border-border-strong bg-surface-1/95 backdrop-blur px-2 py-1 shadow-lg max-sm:h-12`}
    >
      {children}
    </div>
  );
}
