import { NOMBRE_PRODUCTO, RUTA_LICENCIAS } from "@/lib/core/identidad";
import type { ValoresLegales } from "@/lib/core/legal";
import { A, AvisoBorrador, H2, P, Prosa, Ul, Valor } from "./Prosa";

export function CondicionesApi({ v, revisado }: { v: ValoresLegales; revisado?: string | null }) {
  const N = NOMBRE_PRODUCTO;
  return (
    <Prosa titulo="Condiciones de uso de la API de lectura" revisado={revisado}>
      <AvisoBorrador />
      <P>
        Los mapas de {N} se alimentan de una API que puedes consultar tú también, sin clave, en{" "}
        <code>/api/…</code>. Estas son las reglas del juego.
      </P>

      <H2>Lo que puedes hacer</H2>
      <Ul>
        <li>Consultar los datos para uso personal, de investigación, periodístico o de tu proyecto.</li>
        <li>
          Guardar lo que obtengas y publicar tus propios resultados, <strong>respetando la licencia
          de cada fuente</strong> (ver abajo).
        </li>
      </Ul>

      <H2>Lo que te pedimos</H2>
      <Ul>
        <li>
          <strong>Uso razonable.</strong> El servicio corre en una máquina pequeña y puede
          limitar las peticiones por dirección: no lo satures, no hagas copias masivas de
          endpoints pesados (como las geometrías) y no repitas peticiones que podrías guardar.
        </li>
        <li>
          <strong>Identifícate.</strong> Si lo vas a usar de forma continuada, pon un{" "}
          <code>User-Agent</code> con un contacto.
        </li>
        <li>
          <strong>No te hagas pasar por otro</strong> ni sugieras que {N} o los organismos que
          publican los datos respaldan tu uso.
        </li>
        <li>
          <strong>No intentes entrar donde no es público.</strong> Administración, ingesta y toda
          escritura exigen credenciales; intentar saltarlas está prohibido.
        </li>
      </Ul>
      <P>Podemos limitar o bloquear el acceso a quien no cumpla esto o ponga en riesgo el servicio.</P>

      <H2>Los datos llevan sus condiciones</H2>
      <P>
        <strong>Cada respuesta con datos viene de una fuente con su licencia.</strong> Al consumir
        la API aceptas cumplirla, y la reproduces tú, aguas abajo, hacia quien use lo que publiques:
      </P>
      <Ul>
        <li>
          <strong>Atribución</strong>: cita la fuente real (organismo y dataset), no solo a {N}. La
          fuente y sus condiciones las da la ruta <code>/api/procedencia</code>, y la lista completa
          está en{" "}
          <A href={RUTA_LICENCIAS}>Licencias y créditos</A>.
        </li>
        <li>
          <strong>Copyleft</strong>: si usas datos marcados CC BY-SA u ODbL, lo que publiques con
          ellos debe llevar la misma licencia.
        </li>
        <li><strong>Cambios</strong>: si transformas los datos, dilo. Varias fuentes lo exigen.</li>
        <li>
          <strong>Condiciones de redistribución de algunos proveedores</strong>: por ejemplo, el
          FMI pide que quien pone sus datos a disposición de otros haga esfuerzos razonables para
          que esos usuarios conozcan y cumplan sus condiciones. <strong>Esas condiciones también te
          alcanzan a ti.</strong>
        </li>
      </Ul>

      <H2>Errores 451</H2>
      <P>
        Si una petición devuelve <strong>451</strong>, significa que la licencia de esa fuente no
        permite servir ese dato en este momento: o no se puede redistribuir, o no consta, o el
        servicio ha empezado a cobrar y la fuente no permite uso comercial. No hay otra fuente de
        relevo: lo dejamos sin dato antes que cambiártelo sin avisar. El cuerpo de la respuesta
        dice qué fuente es y qué condición lo impide.
      </P>

      <H2>Sin garantía</H2>
      <P>
        La API se ofrece <strong>tal cual</strong>: sin garantía de disponibilidad, continuidad ni
        exactitud. Los datos pueden contener errores, vienen a veces estimados o repartidos a otras
        fronteras, y pueden cambiar o desaparecer. Mira el <A href="/aviso-legal">Aviso legal</A>.
        No cierres decisiones que dependan de esto sin comprobar la fuente original.
      </P>

      <H2>Estabilidad</H2>
      <P>
        Los endpoints y los campos pueden cambiar sin aviso previo. Si construyes algo encima,
        avísanos en <Valor v={v.contacto} /> y lo tenemos en cuenta.
      </P>

      <H2>Cambios</H2>
      <P>Podemos cambiar estas condiciones. Las vigentes son las de esta página.</P>
    </Prosa>
  );
}
