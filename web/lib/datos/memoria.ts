// ─────────────────────────────────────────────────────────────────────────────
// La memoria en proceso de `lib/datos/` (generalización, fase 4, D2): lo que se lee del catálogo y
// lo resuelto por medida y nivel vale un rato (`VIGENCIA_DATOS_MS`, 5 min: lo que los metadatos del
// dato y las escaleras). Un valor por clave, con tope de entradas (la más vieja sale primero) y con
// la promesa en curso compartida: dos peticiones iguales a la vez hacen UNA lectura. Un fallo no se
// guarda: la siguiente vuelve a la BD.
// ─────────────────────────────────────────────────────────────────────────────

/** Cuánto vale lo leído del catálogo y lo resuelto. */
export const VIGENCIA_DATOS_MS = 5 * 60 * 1000;

interface Entrada<T> {
  valor: Promise<T>;
  en: number;
}

/** Una memoria con vigencia y tope. `leer(clave, f)`: lo guardado si vale; si no, `f()`. */
export class Memoria<T> {
  private readonly mapa = new Map<string, Entrada<T>>();
  constructor(
    private readonly tope: number,
    private readonly vigenciaMs: number = VIGENCIA_DATOS_MS,
  ) {}

  leer(clave: string, f: () => Promise<T>): Promise<T> {
    const ahora = Date.now();
    const e = this.mapa.get(clave);
    if (e && ahora - e.en < this.vigenciaMs) return e.valor;
    if (e) this.mapa.delete(clave);
    const valor = f();
    this.mapa.set(clave, { valor, en: ahora });
    // Un fallo no se queda: la siguiente petición lo vuelve a intentar.
    valor.catch(() => {
      if (this.mapa.get(clave)?.valor === valor) this.mapa.delete(clave);
    });
    while (this.mapa.size > this.tope) {
      const primera = this.mapa.keys().next().value;
      if (primera === undefined) break;
      this.mapa.delete(primera);
    }
    return valor;
  }

  /** Olvida todo. Para los tests. */
  olvidar(): void {
    this.mapa.clear();
  }
}

const memorias: Memoria<unknown>[] = [];

/** Una memoria de `lib/datos/` (se olvidan todas juntas con `olvidarDatos`). */
export function memoria<T>(tope: number, vigenciaMs?: number): Memoria<T> {
  const m = new Memoria<T>(tope, vigenciaMs);
  memorias.push(m as Memoria<unknown>);
  return m;
}

/** Olvida lo guardado de todas las memorias de `lib/datos/`. Solo para tests. */
export function olvidarDatos(): void {
  for (const m of memorias) m.olvidar();
}
