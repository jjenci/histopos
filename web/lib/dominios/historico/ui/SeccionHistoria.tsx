"use client";

import { useAppStore } from "@/lib/store";
import { EtiquetaBeta } from "@/components/ui/EtiquetaBeta";
import { manifiestoHistorico } from "@/lib/dominios/historico/manifiesto";
import { useFichaEntidad } from "../useFichaEntidad";
import { anioDeAsOf } from "@/lib/core/asOf";
import { textoAnio, textoVigenciaHist } from "@/lib/core/historico";
import { labelPrecision, labelTipoEntidad, textoVigencia } from "@/lib/core/tooltip";
import { textoEstadoOhm, textoLindeEditorial } from "@/lib/core/lindeEditorial";
import { URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";
import type { RelacionHist } from "../fichaEntidad";
import { textoPartido } from "@/lib/dominios/historico/textoGobierno";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { ClaveI18n, Locale } from "@/lib/i18n";

/** El vocabulario de roles de `hist.tenure`. */
const ROLES: Record<string, ClaveI18n> = {
  head_of_state: "panelesDatos.inspector.historia.jefaturaEstado",
  head_of_government: "panelesDatos.inspector.historia.jefaturaGobierno",
};

/**
 * Cómo se lee una relación política: `hist.vocab`, en el sentido de la ficha. La consulta da ya la
 * lectura en español, y aquí solo se pide su traducción, de la columna que le corresponde.
 */
function etiquetaRelacionHist(
  r: Pick<RelacionHist, "tipo" | "etiqueta">,
  campo: "label" | "label_inversa",
  locale: Locale,
): string {
  return etiquetaCatalogo("hist_vocab", `relation_type/${r.tipo}`, campo, r.etiqueta, locale);
}

/** `unspecified` es lo que dice Wikidata cuando no se moja sobre el tipo de sucesión. */
function textoContinuidad(tipo: string, continuidad: string | null): string | null {
  if (tipo && tipo !== "unspecified") return tipo;
  if (continuidad && continuidad !== "unknown") return continuidad;
  return null;
}

/**
 * «Historia»: lo que `hist.*` sabe de la entidad enfocada.
 *
 * Se pinta SOLO con la cartografía histórica activa, y desaparece sin ruido cuando el
 * código enfocado no es de ninguna entidad histórica (un país de CGAZ) — que es el caso
 * normal fuera del mapa por años.
 *
 * Los nombres se listan por idioma porque en OHM el nombre «principal» de una entidad
 * viene en la lengua que sus editores usaron: Bután llega en dzongkha. Enseñar solo uno
 * escondería que la base tiene los demás.
 *
 * Las relaciones políticas (de quién dependía, qué dependía de ella, con quién estaba
 * aliada) son las del AÑO DEL MAPA, no las de toda su historia: es lo que explica por
 * qué Cuba lleva en 1850 el color de España y en 1900 no.
 */
export default function SeccionHistoria({
  codigo,
  activo,
}: {
  codigo: string | null;
  activo: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  // El año del mapa: fija las relaciones de la ficha y desempata un ISO-3 que fue de
  // dos entidades (`YUG`).
  const asOf = useAppStore((s) => s.asOf);
  const { ficha, cargando } = useFichaEntidad(codigo, activo, asOf);
  if (!activo || (!ficha && !cargando)) return null;

  if (cargando || !ficha) {
    return (
      <div className="px-4 py-3 border-b border-border text-xs text-fg-subtle">
        {t("panelesDatos.inspector.historia.cargando")}
      </div>
    );
  }

  const otrosNombres = ficha.nombres.filter((n) => n.nombre !== ficha.nombre).slice(0, 6);
  // El rótulo del tipo sale de `hist.vocab`: se pide traducido, y el núcleo decide si se enseña.
  const tipoEntidad = labelTipoEntidad(
    ficha.tipo,
    ficha.tipoEtiqueta
      ? etiquetaCatalogo("hist_vocab", `polity_kind/${ficha.tipo}`, "label", ficha.tipoEtiqueta, locale)
      : ficha.tipoEtiqueta,
    locale,
  );

  return (
    <section className="px-4 py-3 border-b border-border text-xs" data-testid="inspector-historia">
      <h3 className="font-semibold uppercase tracking-wide text-2xs text-fg-subtle">
        {t("panelesDatos.inspector.historia.titulo")}
        <EtiquetaBeta dominio={manifiestoHistorico.id} />
      </h3>

      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-fg-muted">{t("panelesDatos.inspector.historia.vigencia")}</dt>
        <dd className="text-fg num">
          {textoVigenciaHist({ desde: ficha.vigenciaDesde, hasta: ficha.vigenciaHasta, precision: ficha.precision }, locale)}
          <span className="ml-1 text-fg-subtle">
            {t("panelesDatos.inspector.historia.precision", { precision: labelPrecision(ficha.precision, locale) })}
          </span>
        </dd>

        {ficha.lindeEditorial && (
          <>
            <dt className="text-fg-muted">{t("panelesDatos.inspector.historia.frontera")}</dt>
            <dd className="text-fg" data-testid="inspector-historia-linde-editorial">
              {textoLindeEditorial(ficha.lindeEditorial, locale)}
              {textoEstadoOhm(ficha.lindeEditorial.ohmEstado, locale) && (
                <span className="ml-1 text-2xs text-fg-subtle">({textoEstadoOhm(ficha.lindeEditorial.ohmEstado, locale)})</span>
              )}
              <a
                href={URL_PROCEDIMIENTO_EDITORIAL}
                target="_blank"
                rel="noreferrer"
                className="ml-1 text-2xs text-accent hover:underline"
              >
                {t("panelesDatos.inspector.historia.comoSeCorrige")}
              </a>
            </dd>
          </>
        )}

        {tipoEntidad && (
          <>
            <dt className="text-fg-muted">{t("panelesDatos.inspector.historia.tipo")}</dt>
            <dd className="text-fg">{tipoEntidad}</dd>
          </>
        )}
        {ficha.alpha3 && (
          <>
            <dt className="text-fg-muted">{t("panelesDatos.inspector.historia.iso3")}</dt>
            <dd className="text-fg">{ficha.alpha3}</dd>
          </>
        )}
        {ficha.qid && (
          <>
            <dt className="text-fg-muted">{t("panelesDatos.inspector.historia.wikidata")}</dt>
            <dd>
              <a
                href={`https://www.wikidata.org/wiki/${ficha.qid}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                {ficha.qid}
              </a>
            </dd>
          </>
        )}
      </dl>

      {otrosNombres.length > 0 && (
        <div className="mt-2">
          <div className="text-fg-muted">{t("panelesDatos.inspector.historia.tambienLlamada")}</div>
          <ul className="mt-0.5 space-y-0.5">
            {otrosNombres.map((n) => (
              <li key={`${n.lang ?? "-"}-${n.nombre}`} className="text-fg">
                {n.nombre}
                {n.lang && <span className="ml-1 text-fg-subtle">({n.lang})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Vecinas titulo={t("panelesDatos.inspector.historia.vieneDe")} items={ficha.predecesores} />
      <Vecinas titulo={t("panelesDatos.inspector.historia.daPasoA")} items={ficha.sucesores} />

      <Relaciones ficha={ficha} anio={anioDeAsOf(ficha.fechaRelaciones)} />

      {ficha.mandatos.length > 0 && (
        <div className="mt-2">
          <div className="text-fg-muted">{t("panelesDatos.inspector.historia.gobernantes")}</div>
          <ul className="mt-0.5 space-y-0.5">
            {ficha.mandatos.slice(0, 8).map((m, i) => (
              <li key={`${m.persona}-${m.desde ?? i}`} className="text-fg">
                {m.persona}
                {textoPartido(m.partido) && (
                  <span
                    className="ml-1 text-fg-muted"
                    title={m.partido?.nombre ?? undefined}
                    data-testid="mandato-partido"
                  >
                    ({textoPartido(m.partido)})
                  </span>
                )}
                <span className="ml-1 text-fg-subtle">
                  {ROLES[m.rol] ? t(ROLES[m.rol]) : m.rol}
                  {m.desde || m.hasta
                    ? ` · ${textoVigencia({ desde: m.desde, hasta: m.hasta }, locale)}`
                    : ""}
                </span>
              </li>
            ))}
            {ficha.mandatos.length > 8 && (
              <li className="text-fg-subtle">{t("panelesDatos.inspector.historia.masN", { n: ficha.mandatos.length - 8 })}</li>
            )}
          </ul>
        </div>
      )}

      {ficha.fuentes.length > 0 && (
        <p className="mt-2 text-2xs text-fg-subtle">
          {t("panelesDatos.comun.segun", { fuentes: ficha.fuentes.join(t("panelesDatos.comun.separadorY")) })}
        </p>
      )}
    </section>
  );
}

function Vecinas({
  titulo,
  items,
}: {
  titulo: string;
  items: { codigo: string; nombre: string; tipo: string; continuidad: string | null }[];
}) {
  const t = useT();
  if (items.length === 0) return null;
  return (
    <div className="mt-2">
      <div className="text-fg-muted">{titulo}</div>
      <ul className="mt-0.5 space-y-0.5">
        {items.slice(0, 6).map((v) => {
          const cont = textoContinuidad(v.tipo, v.continuidad);
          return (
            <li key={v.codigo} className="text-fg">
              {v.nombre}
              {cont && <span className="ml-1 text-fg-subtle">({cont})</span>}
            </li>
          );
        })}
        {items.length > 6 && (
          <li className="text-fg-subtle">{t("panelesDatos.inspector.historia.masN", { n: items.length - 6 })}</li>
        )}
      </ul>
    </div>
  );
}

/** «Depende de / Dependencias / Alianzas» en el año del mapa. Sin nada que contar en
 *  ese año no se pinta: la mayoría de entidades no dependían de nadie. */
function Relaciones({
  ficha,
  anio,
}: {
  ficha: {
    dependeDe: (RelacionHist & { soberano: { nombre: string } | null }) | null;
    dependencias: RelacionHist[];
    alianzas: RelacionHist[];
  };
  anio: number | null;
}) {
  const t = useT();
  const locale = useLocale();
  const { dependeDe, dependencias, alianzas } = ficha;
  if (anio === null || (!dependeDe && dependencias.length === 0 && alianzas.length === 0)) return null;
  return (
    <div className="mt-2" data-testid="inspector-historia-relaciones">
      <div className="text-2xs uppercase tracking-wide text-fg-subtle">
        {t("panelesDatos.inspector.historia.enAnio", { anio: textoAnio(anio, locale) })}
      </div>
      {dependeDe && (
        <div className="mt-1">
          <div className="text-fg-muted">{t("panelesDatos.inspector.historia.dependeDe")}</div>
          <div className="mt-0.5 text-fg">
            <span className="text-fg-subtle">{etiquetaRelacionHist(dependeDe, "label", locale)} </span>
            {dependeDe.nombre}
            {dependeDe.soberano && (
              <span className="ml-1 text-fg-subtle">
                {t("panelesDatos.inspector.historia.porEncima", { nombre: dependeDe.soberano.nombre })}
              </span>
            )}
          </div>
        </div>
      )}
      <ListaRelaciones titulo={t("panelesDatos.inspector.historia.dependencias")} campo="label_inversa" items={dependencias} />
      <ListaRelaciones titulo={t("panelesDatos.inspector.historia.alianzas")} campo="label" items={alianzas} />
    </div>
  );
}

function ListaRelaciones({
  titulo,
  campo,
  items,
}: {
  titulo: string;
  campo: "label" | "label_inversa";
  items: RelacionHist[];
}) {
  const t = useT();
  const locale = useLocale();
  if (items.length === 0) return null;
  return (
    <div className="mt-1">
      <div className="text-fg-muted">{titulo}</div>
      <ul className="mt-0.5 space-y-0.5">
        {items.slice(0, 6).map((r) => (
          <li key={`${r.tipo}-${r.codigo ?? r.nombre}`} className="text-fg">
            <span className="text-fg-subtle">{etiquetaRelacionHist(r, campo, locale)} </span>
            {r.nombre}
          </li>
        ))}
        {items.length > 6 && (
          <li className="text-fg-subtle">{t("panelesDatos.inspector.historia.masN", { n: items.length - 6 })}</li>
        )}
      </ul>
    </div>
  );
}
