import { NOMBRE_PRODUCTO, RUTA_LICENCIA_EXPORTS, URL_OPENFREEMAP, URL_OSM_COPYRIGHT } from "@/lib/core/identidad";
import type { ValoresLegales } from "@/lib/core/legal";
import { etiquetaCopyleft, type FlagsLicencia } from "@/lib/core/licencias";
import type { FuentesServidas } from "@/lib/legal/fuentesServidas";
import { A, AvisoBorrador, H2, P, Prosa, Ul, Valor } from "./Prosa";

function Flag({ v }: { v: boolean | null }) {
  return <span className="font-mono">{v === true ? "sí" : v === false ? "no" : "no consta"}</span>;
}

function Clasificacion({ f }: { f: FlagsLicencia }) {
  if (f.clasificacion === "evidencia") return <>evidencia</>;
  if (f.clasificacion === "manual") return <>decidida a mano</>;
  if (f.clasificacion === "inferida") return <>inferida · <em>por confirmar</em></>;
  return <em>sin clasificar</em>;
}

const TH = "px-2 py-1 text-left text-xs font-semibold uppercase tracking-wide text-fg-subtle";
const TD = "px-2 py-1 align-top";

export function LicenciasYCreditos({
  v,
  datos,
  generada,
}: {
  v: ValoresLegales;
  /** `null` si la BD no contestó: la página sale sin tablas y lo dice. */
  datos: FuentesServidas | null;
  /** Fecha en que se generaron las tablas. */
  generada: string;
}) {
  const N = NOMBRE_PRODUCTO;
  return (
    <Prosa titulo="Licencias y créditos">
      <AvisoBorrador />
      <P>
        Cada dato de {N} sale de una fuente con su licencia. Esta página dice cuáles son, qué te
        dejan hacer con ellas y cómo las acreditamos. Las tablas se generan desde la base de datos
        ({generada}).
      </P>

      <H2>El código</H2>
      <P>
        El código de {N} es de <strong><Valor v={v.titular} /></strong> y se publica con licencia{" "}
        <strong>MIT</strong>. Las bibliotecas que usa (MapLibre GL JS, Next.js, React y otras)
        conservan la suya.
      </P>

      <H2>Cómo leer los créditos</H2>
      <P>
        Debajo del mapa y en la leyenda ves una línea con las fuentes <strong>de lo que estás
        viendo en este momento</strong>: la geometría del nivel (o la fuente de fronteras
        históricas elegida), el resultado electoral si lo hay, cada serie del dato activo y el mapa
        base. Cambian cuando cambias de dato, de nivel, de fuente de fronteras o de periodo. Al
        pulsarla se abre la ficha de cada fuente con su licencia literal, lo que permite y su
        enlace.
      </P>
      <P>
        Si el dato es resultado de un cálculo nuestro (sumas, medias ponderadas, repartos,
        fórmulas), la ficha lo dice. Esa cifra es de {N}, no del organismo original. Los ficheros
        que exportas llevan los mismos créditos dentro: mira{" "}
        <A href={RUTA_LICENCIA_EXPORTS}>Licencia de las exportaciones</A>.
      </P>

      <H2>Los cuatro indicadores de cada fuente</H2>
      <P>
        La licencia de una fuente es un texto libre, y con un texto no se puede decidir nada. Por
        eso cada fuente lleva además cuatro respuestas de «sí», «no» o «no consta»:
      </P>
      <Ul>
        <li><strong>Redistribuible</strong>: ¿se puede publicar el dato tal cual? Si es «no», no se sirve (error 451).</li>
        <li>
          <strong>Derivable</strong>: ¿se pueden hacer obras derivadas (sumar, fusionar, calcular
          fórmulas)? Si no, se muestra el valor original pero no se reconstruye ni se combina.
        </li>
        <li>
          <strong>Comercial</strong>: ¿se puede usar con fines comerciales? Solo importa si el
          servicio cobra: entonces lo que es «no» deja de servirse.
        </li>
        <li>
          <strong>Copyleft</strong>: ¿las obras derivadas deben llevar la misma licencia (CC
          BY-SA, ODbL)? Se marca en la ficha, en los créditos y en los ficheros.
        </li>
      </Ul>
      <P>
        Cada clasificación dice de dónde sale: <strong>evidencia</strong> (hay un texto literal
        de la licencia, guardado con su enlace y la fecha en que se leyó), <strong>inferida</strong>{" "}
        (la deducimos del texto sin tener el original: aparece como «por confirmar») o{" "}
        <strong>decidida a mano</strong>.
      </P>

      <H2>Fuentes</H2>
      {!datos ? (
        <P>
          <em>La lista de fuentes no está disponible ahora mismo (la base de datos no contesta).
          Vuelve a intentarlo en unos minutos.</em>
        </P>
      ) : (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border">
                <th className={TH}>Proveedor · dataset</th>
                <th className={TH}>Licencia</th>
                <th className={TH}>Atribución</th>
                <th className={TH}>Redistr.</th>
                <th className={TH}>Deriv.</th>
                <th className={TH}>Comerc.</th>
                <th className={TH}>Copyleft</th>
                <th className={TH}>Clasificación</th>
              </tr>
            </thead>
            <tbody>
              {datos.fuentes.map((f) => (
                <tr key={f.sourceId} className="border-b border-border/60">
                  <td className={TD}>
                    <span className="font-medium text-fg">{f.proveedor ?? f.sourceId}</span>
                    {f.nombre && <> — {f.urlOficial ? <A href={f.urlOficial}>{f.nombre}</A> : f.nombre}</>}
                  </td>
                  <td className={TD}>
                    {f.evidenciaUrl ? <A href={f.evidenciaUrl}>{f.licencia}</A> : f.licencia}
                    {f.leidaEl && <span className="text-fg-subtle"> (leída el {f.leidaEl})</span>}
                    {f.flags.copyleft && <> · <strong>{etiquetaCopyleft(f.licencia)}</strong></>}
                  </td>
                  <td className={TD}>{f.atribucion ?? <span className="text-fg-subtle">{[f.proveedor, f.nombre].filter(Boolean).join(" — ")}</span>}</td>
                  <td className={TD}><Flag v={f.flags.redistribuible} /></td>
                  <td className={TD}><Flag v={f.flags.derivable} /></td>
                  <td className={TD}><Flag v={f.flags.comercial} /></td>
                  <td className={TD}><Flag v={f.flags.copyleft} /></td>
                  <td className={TD}><Clasificacion f={f.flags} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <P>
        Solo se listan las fuentes activas que se sirven. Columnas: proveedor y dataset (con
        enlace al sitio del proveedor), licencia literal (con enlace al texto leído y su fecha),
        atribución que pide el proveedor, los cuatro indicadores y cómo se clasificó.
      </P>

      {datos && datos.excepciones.length > 0 && (
        <>
          <H2>Excepciones por serie</H2>
          <P>
            Algunas fuentes republican datos de otros (el Banco Mundial incluye series de la
            UNESCO, la UIT, la OMS, la AIE y el FMI). Cuando una serie tiene otra licencia que su
            fuente, <strong>gana la de la serie</strong>:
          </P>
          <div className="mb-3 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border">
                  <th className={TH}>Fuente</th>
                  <th className={TH}>Serie</th>
                  <th className={TH}>Licencia</th>
                  <th className={TH}>Redistr.</th>
                  <th className={TH}>Deriv.</th>
                  <th className={TH}>Comerc.</th>
                  <th className={TH}>Copyleft</th>
                </tr>
              </thead>
              <tbody>
                {datos.excepciones.map((e) => (
                  <tr key={`${e.sourceId}:${e.serie}`} className="border-b border-border/60">
                    <td className={TD}>{e.sourceId}</td>
                    <td className={TD}>{e.nombre ?? e.serie}</td>
                    <td className={TD}>{e.licencia ?? <span className="text-fg-subtle">la de la fuente</span>}</td>
                    <td className={TD}><Flag v={e.flags.redistribuible} /></td>
                    <td className={TD}><Flag v={e.flags.derivable} /></td>
                    <td className={TD}><Flag v={e.flags.comercial} /></td>
                    <td className={TD}><Flag v={e.flags.copyleft} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <H2>Fronteras del mundo</H2>
      <P>
        Las fronteras de los países se toman de geoBoundaries (CGAZ, por defecto) y de su
        conjunto detallado, cuyas unidades llevan <strong>cada una su licencia</strong>. Algunas
        son de compartir igual (ODbL o CC BY-SA):
      </P>
      {datos && datos.fronteras.length > 0 && (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border">
                <th className={TH}>Fuente</th>
                <th className={TH}>Licencia</th>
                <th className={TH}>Clase</th>
                <th className={TH}>Unidades</th>
              </tr>
            </thead>
            <tbody>
              {datos.fronteras.map((f, i) => (
                <tr key={i} className="border-b border-border/60">
                  <td className={TD}>{f.fuente}</td>
                  <td className={TD}>{f.licencia}</td>
                  <td className={TD}>{f.clase ?? "—"}</td>
                  <td className={`${TD} text-right font-mono`}>{f.unidades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <H2>Fronteras históricas</H2>
      <P>
        Las fronteras del pasado salen de fuentes distintas que <strong>no se mezclan entre
        sí</strong>: eliges una y el mapa dibuja solo esa. Cada una se acredita con el texto que
        fija su licencia, sobre el mapa y dentro de cada fichero exportado:
      </P>
      {datos && datos.historicas.length > 0 ? (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border">
                <th className={TH}>Fuente</th>
                <th className={TH}>Licencia</th>
                <th className={TH}>Atribución</th>
                <th className={TH}>Condiciones</th>
              </tr>
            </thead>
            <tbody>
              {datos.historicas.map((h) => (
                <tr key={h.clave} className="border-b border-border/60">
                  <td className={TD}>
                    <span className="font-medium text-fg">{h.origenUrl ? <A href={h.origenUrl}>{h.nombre}</A> : h.nombre}</span>
                  </td>
                  <td className={TD}>{h.licenciaUrl ? <A href={h.licenciaUrl}>{h.licencia}</A> : h.licencia}</td>
                  <td className={TD}>{h.atribucion}</td>
                  <td className={TD}>{h.aviso ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        datos && (
          <P>
            <em>Este servidor no tiene registrada ninguna fuente de fronteras históricas con licencia propia.</em>
          </P>
        )
      )}
      <P>
        Solo se listan las que este servidor sirve: las que no permiten uso comercial están
        apagadas salvo que el servicio las habilite expresamente.
      </P>

      <H2>Mapa base</H2>
      <P>
        El mapa base es de <A href={URL_OPENFREEMAP}>OpenFreeMap</A> con datos de{" "}
        <strong>© OpenStreetMap contributors</strong>, bajo la licencia ODbL (
        <A href={URL_OSM_COPYRIGHT}>openstreetmap.org/copyright</A>). Este crédito es el único que
        no sale de la base de datos, porque no es un dato nuestro sino un servicio de teselas.
      </P>
      <P>El <strong>relieve</strong> del mapa base sale de dos fuentes:</P>
      <Ul>
        <li>
          <strong>Natural Earth</strong> (sombreado <em>Natural Earth II</em>, a escala de
          continente y país): dominio público; se cita por cortesía.{" "}
          <A href="https://www.naturalearthdata.com/">naturalearthdata.com</A>
        </li>
        <li>
          <strong>AWS Terrain Tiles</strong> (modelo de elevación, de cerca): conjunto público de
          Amazon Web Services, compuesto de SRTM, GMTED2010, ETOPO1 y otras fuentes, cada una con su
          atribución.{" "}
          <A href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Atribución de Terrain Tiles</A>
        </li>
      </Ul>

      <H2>Qué significa para ti si reutilizas lo que ves</H2>
      <Ul>
        <li><strong>Atribución</strong>: cita la fuente que ves en la ficha. No basta con citarnos a nosotros.</li>
        <li>
          <strong>Copyleft</strong>: si lo que reutilizas incluye un dato marcado CC BY-SA u ODbL,
          tu resultado llevará la misma licencia. Mira{" "}
          <A href={RUTA_LICENCIA_EXPORTS}>Licencia de las exportaciones</A>.
        </li>
        <li>
          <strong>Condiciones propias de cada proveedor</strong>: algunos piden indicar si has
          modificado los datos, mencionar la fecha de la última actualización, no insinuar que te
          apoyan, o avisar de que los datos son gratuitos en el origen si los vendes. Están en el
          texto de la licencia de cada fuente.
        </li>
        <li>No sugieras que los organismos citados apoyan tu uso.</li>
      </Ul>
    </Prosa>
  );
}
