/**
 * QUÉ SE PUEDE HACER CON UNA ELECCIÓN (fase 5, P5). Decisión 9 del dueño: se simula si su regla, con un
 * método que el motor implementa, reproduce los escaños publicados (por jurisdicción). Lo decide el
 * servidor con el veredicto (`servidor/veredicto.ts`) y lo sirve `/api/catalogo` en cada periodo
 * (`capacidades`); aquí se lee del catálogo registrado (`catalogo.ts`) y se pone en palabras:
 *
 *  · simulable: simulación, Editar, reglas de reparto y Pactos de la cámara;
 *  · si no, con un perfil de hoy (`perfilPublicadoDeHoy`, `lib/core/eleccion.ts`: Senado, europeas,
 *    municipales), lo que dice el perfil; sin él, sus escaños publicados en un hemiciclo, con Pactos,
 *    y el motivo de su veredicto.
 *
 * Sin el catálogo (aún no ha llegado; `useElecciones` no da la lista hasta tenerlo, pero la cinta del
 * tiempo puede elegir una elección antes), lo que dice su propia fila: simulable si declara una regla
 * con un método del motor y no tiene perfil de hoy. Es lo que el veredicto da con los datos de hoy, así
 * que nada parpadea al llegar. Mientras la elección no se conoce, simulable: lo de siempre.
 *
 * `capacidadesElectorales` es `Dominio.capacidades` con la elección activa del estado. Sin React.
 */
import { perfilPublicadoDeHoy, votosAditivos, type CapacidadesEleccion } from "@/lib/core/eleccion";
import type { CapacidadesDominio, CtxCapacidades } from "@/lib/dominios/tipos";
import { t, type Locale } from "@/lib/i18n";
import type { Eleccion } from "@/lib/types";
import { capacidadesDelCatalogo, type MotivoCapacidad } from "./catalogo";
import { CONSERVAR } from "./conservar";
import { APPORTION_METHODS } from "./motor/apportion";
import { etiquetaSistema } from "./rotulos";

const SIMULABLE: Omit<CapacidadesEleccion, "regla"> = {
  simulable: true,
  motivo: null,
  reparto: "simulado",
  pactos: true,
  motivoPactos: null,
  votosAditivos: true,
};

/** Sin catálogo: lo que la fila de la elección permite suponer (ver arriba). */
function provisional(e: Eleccion): { simulable: boolean; motivo: MotivoCapacidad | null } {
  const metodo = e.regla?.metodo;
  if (!metodo) return { simulable: false, motivo: "sin_regla" };
  if (!(metodo in APPORTION_METHODS)) return { simulable: false, motivo: "metodo_no_implementado" };
  if (CONSERVAR.publicadoComoHoy && perfilPublicadoDeHoy(e)) return { simulable: false, motivo: "como_hoy" };
  return { simulable: true, motivo: null };
}

/**
 * El motivo de una elección que no se simula y no tiene perfil de hoy. Sin regla, o con una que el
 * motor no sabe aplicar, el de siempre («Sin regla de reparto modelada para {sistema} ({cámara})»).
 */
function textoMotivo(motivo: MotivoCapacidad | null, e: Eleccion, locale: Locale): string {
  if (motivo === "no_reproduce") return t("nucleo.eleccion.motivo.noReproduce", undefined, locale);
  if (motivo === "sin_resultados") return t("nucleo.eleccion.motivo.sinResultados", undefined, locale);
  const sistema = etiquetaSistema(e.sistema, locale);
  return e.camara
    ? t("nucleo.eleccion.motivo.sinReglaCamara", { sistema, camara: e.camara }, locale)
    : t("nucleo.eleccion.motivo.sinRegla", { sistema }, locale);
}

/** Las capacidades de una elección (del catálogo; sin él, de su fila). */
export function capacidadesEleccion(e: Eleccion | null | undefined, locale: Locale = "es"): CapacidadesEleccion {
  const regla = e?.regla ?? null;
  if (!e) return { ...SIMULABLE, regla };
  const cap = capacidadesDelCatalogo(e.id) ?? provisional(e);
  if (cap.simulable) return { ...SIMULABLE, regla };
  const perfil = perfilPublicadoDeHoy(e, locale);
  if (perfil) return { ...perfil, simulable: false, regla };
  return {
    simulable: false,
    motivo: textoMotivo(cap.motivo, e, locale),
    reparto: "publicado",
    pactos: true,
    motivoPactos: null,
    votosAditivos: votosAditivos(e),
    regla,
  };
}

/**
 * Qué se puede hacer mirando una elección (`Dominio.capacidades`), con la elección activa del estado:
 * con una regla que reproduce lo publicado se simula y se edita; si no, ni lo uno ni lo otro, con el
 * motivo escrito.
 */
export function capacidadesElectorales({ estado, locale }: CtxCapacidades): CapacidadesDominio {
  const c = capacidadesEleccion(estado.eleccionActiva ?? null, locale);
  return { simulable: c.simulable, editable: c.simulable, motivo: c.motivo };
}
