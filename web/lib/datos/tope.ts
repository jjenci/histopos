// ─────────────────────────────────────────────────────────────────────────────
// EL TOPE de `/api/datos` sin paginación (generalización, fase 4, decisión 6):
//
//   · Las celdas de una petición se ESTIMAN antes de lanzar ninguna lectura: por medida y nivel,
//     las ubicaciones (las unidades del nivel en el ámbito, de `geo.ubicacion_nivel`, o las de `u=`)
//     por los periodos que se van a servir (los resueltos con el catálogo). Por encima de
//     `TOPE_CELDAS`, 400 `demasiadas_celdas` con `{maximo, estimadas}`.
//   · SEMÁFORO: como mucho `GRANDES_A_LA_VEZ` peticiones de más de `UMBRAL_GRANDE` celdas a la vez
//     por proceso. La siguiente ESPERA su turno hasta `ESPERA_GRANDE_MS` y, si no le llega, 503 con
//     `Retry-After`. Por qué esperar un poco y no contestar 503 en el acto: las grandes duran
//     segundos y esperar no cuesta memoria (aún no se ha leído nada), así que una tercera que llega
//     mientras acaban las otras se sirve sin que el cliente tenga que reintentar; y por qué no
//     esperar sin fin: una cola de grandes que no acaba retendría conexiones HTTP y daría
//     tiempos agotados en el proxy en vez de un 503 que el cliente sabe reintentar.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filaUnica } from "@/lib/errorBd";
import { TOPE_CELDAS } from "@/lib/core/datos";
import { memoria } from "./memoria";

/** Por encima de esto una petición es GRANDE y pasa por el semáforo. */
export const UMBRAL_GRANDE = 200_000;
/** Grandes a la vez por proceso. */
export const GRANDES_A_LA_VEZ = 2;
/** Lo que espera una grande su turno antes de rendirse con un 503. */
export const ESPERA_GRANDE_MS = 10_000;

/** El 400 de una petición que pasaría del tope. */
export class DemasiadasCeldas extends Error {
  constructor(readonly estimadas: number, readonly maximo: number = TOPE_CELDAS) {
    super(`demasiadas celdas: ${estimadas} > ${maximo}`);
    this.name = "DemasiadasCeldas";
  }
}

/** Una grande que no consiguió turno a tiempo: 503 con `Retry-After`. */
export class SinTurno extends Error {
  constructor() {
    super("demasiadas peticiones grandes a la vez");
    this.name = "SinTurno";
  }
}

const memoriaUnidades = memoria<number>(512);

/**
 * Cuántas unidades tiene un nivel en el ámbito: las de su profundidad en la cartografía que cuelgan
 * de las anclas (o todas, en la raíz), más el ámbito si está a esa profundidad. Sin profundidad (un
 * nivel fuera de la cartografía), las entidades con código vigente en su esquema: una cota.
 */
export function unidadesEn(p: {
  cartografia: string;
  profundidad: number | null;
  esquema: string | null;
  anclas: readonly number[] | null;
  ambitoAEsaProfundidad: boolean;
}): Promise<number> {
  const clave = JSON.stringify(p);
  return memoriaUnidades.leer(clave, async () => {
    if (p.profundidad === null) {
      if (p.esquema === null) return 0;
      const f = filaUnica(
        await sql<{ n: number }[]>`
          SELECT count(DISTINCT k.entidad_id)::float8 AS n FROM geo.entidad_codigo k
           WHERE k.esquema = ${p.esquema} AND k.vigencia @> current_date`,
        "unidades por esquema",
      );
      return f.n;
    }
    const dentro = p.anclas ? sql`AND u.camino && ${p.anclas as number[]}::bigint[]` : sql``;
    const f = filaUnica(
      await sql<{ n: number }[]>`
        SELECT count(*)::float8 AS n FROM geo.ubicacion_nivel u
         WHERE u.cartografia_id = ${p.cartografia} AND u.profundidad = ${p.profundidad}::int
           AND u.vigencia @> current_date ${dentro}`,
      "unidades del nivel",
    );
    return f.n + (p.ambitoAEsaProfundidad ? 1 : 0);
  });
}

/** Lanza `DemasiadasCeldas` si la estimación pasa del tope. */
export function comprobarTope(estimadas: number): void {
  if (estimadas > TOPE_CELDAS) throw new DemasiadasCeldas(estimadas);
}

/** Un semáforo de turnos con cola (FIFO) y espera acotada. */
export class Semaforo {
  private libres: number;
  private readonly cola: { dar: () => void; quitar: () => void }[] = [];
  constructor(turnos: number) {
    this.libres = turnos;
  }

  /** Espera un turno hasta `esperaMs`; lanza `SinTurno` si no llega. Devuelve cómo soltarlo. */
  async tomar(esperaMs: number): Promise<() => void> {
    if (this.libres > 0) {
      this.libres--;
      return this.soltador();
    }
    await new Promise<void>((resolver, rechazar) => {
      const turno = {
        dar: () => {
          clearTimeout(reloj);
          resolver();
        },
        quitar: () => rechazar(new SinTurno()),
      };
      const reloj = setTimeout(() => {
        const i = this.cola.indexOf(turno);
        if (i >= 0) this.cola.splice(i, 1);
        turno.quitar();
      }, esperaMs);
      this.cola.push(turno);
    });
    return this.soltador();
  }

  private soltador(): () => void {
    let suelto = false;
    return () => {
      if (suelto) return;
      suelto = true;
      const siguiente = this.cola.shift();
      // El turno pasa directamente al siguiente de la cola (no vuelve a `libres`).
      if (siguiente) siguiente.dar();
      else this.libres++;
    };
  }

  /** Turnos libres y en cola (para los tests). */
  estado(): { libres: number; enCola: number } {
    return { libres: this.libres, enCola: this.cola.length };
  }
}

/** El semáforo del proceso para las peticiones grandes. */
export const semaforoGrandes = new Semaforo(GRANDES_A_LA_VEZ);

/**
 * Ejecuta `f` con turno si la petición es grande (más de `UMBRAL_GRANDE` celdas estimadas); si no,
 * directamente.
 */
export async function conTurno<T>(estimadas: number, f: () => Promise<T>, semaforo: Semaforo = semaforoGrandes): Promise<T> {
  if (estimadas <= UMBRAL_GRANDE) return f();
  const soltar = await semaforo.tomar(ESPERA_GRANDE_MS);
  try {
    return await f();
  } finally {
    soltar();
  }
}
