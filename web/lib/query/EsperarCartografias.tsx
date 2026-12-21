"use client";

/**
 * El mapa no arranca sin saber qué cartografías tienen fecha (fase 4, D9).
 *
 * De eso dependen el estado que sale de la URL (una `fr=` con fecha sin `as=` cae en su año por
 * defecto) y la fecha y la clave de caché de cada petición: sin la lista, un enlace a OHM 1900 se
 * pediría como si fuera de hoy (`/api/geom` sin `asOf`, un 400). Lo normal es saberlo antes de hidratar
 * (el script de arranque, `lib/core/cartografias.ts`) y esto no hace nada. Si el script falló, o llegó
 * uno de la caché sin la lista, se pide `?meta=1` (`esperarCartografias`: la misma petición que ya
 * hacía la app, repetida con una espera creciente mientras falle) y lo de dentro SUSPENDE hasta tenerla:
 * durante la hidratación React deja en pantalla el HTML del servidor y no ejecuta nada de dentro (ni lee
 * la URL ni pide nada) hasta que llega. Así las peticiones y el estado inicial son los de siempre, solo
 * más tarde. Si `?meta=1` contesta bien pero sin la lista (la BD no tiene las tablas), se sigue sin
 * ella: nada tiene fecha.
 *
 * En el servidor no se espera: lo de dentro se pinta como siempre.
 *
 * Lo mismo con lo que piden esperar los dominios encendidos (`REGISTRO.esperaDeArranque`): el
 * electoral, su catálogo, con las reglas de familia de siglas que se usan síncronas al calcular
 * consultas, bloques y fusiones (fase 5, P10b). Así nada se calcula sin ellas.
 */
import type { ReactNode } from "react";
import { bloqueDeArranqueRespondido, esperarCartografias } from "./metaDatoCliente";
import { cartografiasRegistradas } from "@/lib/core/cartografias";
import { REGISTRO } from "@/lib/dominios/registro";

export function EsperarCartografias({ children }: { children: ReactNode }) {
  if (typeof window !== "undefined" && !cartografiasRegistradas() && !bloqueDeArranqueRespondido()) {
    // Se lanza la promesa (no `use`): con `use`, una promesa que no viene de un componente servidor
    // no siempre vuelve a pintar al resolverse (comprobado en `esperarCartografias.test.tsx`).
    throw esperarCartografias();
  }
  // Y lo que piden esperar los dominios encendidos (`Dominio.esperaDeArranque`; el electoral, las
  // reglas de familia de siglas de su catálogo, fase 5, P10b): en el servidor, nada.
  const deDominios = REGISTRO.esperaDeArranque();
  if (deDominios) throw deDominios;
  return children;
}
