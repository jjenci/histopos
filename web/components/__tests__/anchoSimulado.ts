import { vi } from "vitest";

// Simular el ancho de la ventana en jsdom, que no maqueta ni evalúa media queries.
//
// · `simularAncho(px)` sustituye `window.matchMedia` por uno que contesta a las consultas
//   `(min-width: Nrem)` / `(max-width: Nrem)` como lo haría el navegador a ese ancho (1 rem =
//   16 px). Es lo que lee `lib/hooks/usePuntoCorte`. Se deshace con `vi.unstubAllGlobals()`.
// · `ocultoA(el, px)` dice si el CSS de Tailwind escondería el elemento a ese ancho, leyendo
//   SOLO las clases de `display` del elemento y sus antepasados, con sus variantes de punto
//   de corte (`hidden`, `max-sm:hidden`, `md:flex`, `md:max-lg:hidden`…). Basta para lo que
//   el responsive decide con clases; no es un motor de CSS.

const CORTES: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };
const DISPLAY = new Set(["hidden", "block", "inline", "inline-block", "flex", "inline-flex", "grid", "contents"]);

export function simularAncho(px: number): void {
  vi.stubGlobal("matchMedia", (consulta: string) => {
    const min = /\(min-width:\s*([\d.]+)rem\)/.exec(consulta);
    const max = /\(max-width:\s*([\d.]+)rem\)/.exec(consulta);
    const matches = (!min || px >= Number(min[1]) * 16) && (!max || px <= Number(max[1]) * 16);
    return {
      matches,
      media: consulta,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  });
}

/** ¿Se aplica la cadena de variantes (`max-sm`, `md`, `md:max-lg`…) a este ancho? */
function aplica(variantes: string[], px: number): boolean | null {
  for (const v of variantes) {
    if (v.startsWith("max-") && CORTES[v.slice(4)] !== undefined) {
      if (!(px < CORTES[v.slice(4)])) return false;
    } else if (CORTES[v] !== undefined) {
      if (!(px >= CORTES[v])) return false;
    } else {
      return null; // otra variante (hover:, dark:…): no es de ancho, no cuenta
    }
  }
  return true;
}

/** El `display` que gana en este elemento a este ancho, según sus clases (o `null`). */
function displayA(el: Element, px: number): string | null {
  let ganador: { valor: string; peso: number } | null = null;
  for (const clase of el.classList) {
    const partes = clase.split(":");
    const valor = partes.pop()!;
    if (!DISPLAY.has(valor)) continue;
    if (aplica(partes, px) !== true) continue;
    // Tailwind ordena las utilidades con variante de ancho DESPUÉS de las simples, y entre
    // las de `min-width`, de menor a mayor: gana la del corte más alto.
    const peso = partes.length === 0 ? 0 : Math.max(...partes.map((p) => CORTES[p.replace(/^max-/, "")] ?? 0));
    if (!ganador || peso >= ganador.peso) ganador = { valor, peso };
  }
  return ganador?.valor ?? null;
}

export function ocultoA(el: Element, px: number): boolean {
  for (let x: Element | null = el; x; x = x.parentElement) {
    if (displayA(x, px) === "hidden") return true;
  }
  return false;
}
