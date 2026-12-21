import { NOMBRE_PRODUCTO, RUTA_LICENCIAS } from "@/lib/core/identidad";
import { A, AvisoBorrador, H2, P, Prosa, Ul } from "./Prosa";

export function LicenciaExports({ revisado }: { revisado?: string | null }) {
  const N = NOMBRE_PRODUCTO;
  return (
    <Prosa titulo="Licencia de las exportaciones" revisado={revisado}>
      <AvisoBorrador />
      <P>
        Puedes exportar la vista que tienes delante en tres formatos: <strong>CSV</strong> (los
        números), <strong>GeoJSON</strong> (la geometría con los números) y <strong>PNG</strong> (el
        mapa). Cada uno de esos ficheros lleva dentro de qué fuentes sale y bajo qué licencia se
        entrega. Esta página dice <strong>cómo leerlo</strong>.
      </P>
      <P>
        Las tablas, las series y las consultas también se exportan en CSV. Esos ficheros llevan
        los datos y, si el mapa usa fronteras históricas con licencia propia, la atribución que
        esa licencia exige; sus fuentes y licencias son las que ves en los créditos de la vista y
        en <A href={RUTA_LICENCIAS}>Licencias y créditos</A>, y valen las mismas reglas.
      </P>

      <H2>Lo esencial</H2>
      <Ul>
        <li>
          <strong>No somos dueños de los datos.</strong> Cada fichero reúne datos de varias
          fuentes, y cada una exige lo suyo. Lo mínimo que se mantiene siempre es{" "}
          <strong>citar la fuente</strong>, tal como aparece en el fichero.
        </li>
        <li>
          <strong>Lo nuestro es la selección y el formato.</strong> Lo que añade {N} (qué filas,
          qué columnas, cómo se calcula y se presenta) se ofrece bajo la licencia más restrictiva
          de las fuentes que contiene, para no estorbar a ninguna.
        </li>
        <li>
          <strong>La licencia más restrictiva de las fuentes manda.</strong> Se decide por los
          cuatro indicadores de cada fuente (ver <A href={RUTA_LICENCIAS}>Licencias y créditos</A>).
        </li>
      </Ul>

      <H2>Qué licencia lleva tu fichero</H2>
      <P>La línea «Este fichero se entrega bajo:» de la cabecera lo resume. Significa:</P>
      <Ul>
        <li>
          <strong>Atribución a cada fuente citada</strong>: solo fuentes de atribución (CC BY,
          reutilización del sector público, dominio público…). Puedes usarlo libremente, también
          con fines comerciales, citando cada fuente y diciendo si has modificado los datos. Cada
          proveedor puede añadir condiciones propias (fecha de actualización, no sugerir apoyo…):
          están en su licencia.
        </li>
        <li>
          <strong>Compartir igual (CC BY-SA u ODbL)</strong>: algún dato es copyleft. Lo que hagas con
          el fichero debe llevar la misma licencia y los créditos.
        </li>
        <li>
          <strong>Sin uso comercial</strong>: alguna fuente no lo permite. No lo uses con fines
          comerciales.
        </li>
        <li>
          <strong>Sin obras derivadas</strong>: alguna fuente no permite transformar sus datos. El
          fichero lleva el valor sin tratar; no lo combines ni calcules con él.
        </li>
        <li>
          <strong>Licencia por confirmar</strong>: alguna fuente aún no tiene su licencia
          comprobada. Úsala con cuidado y revisa la original.
        </li>
      </Ul>

      <H2>Qué lleva dentro cada formato</H2>
      <Ul>
        <li>
          <strong>CSV</strong>: arriba, líneas que empiezan por <code>#</code> con el producto, la
          fecha, la vista, los créditos, las fuentes (con su licencia y enlace), la licencia
          resultante y el enlace a esta información; abajo, los datos. Quitar las líneas{" "}
          <code>#</code> no exime de citar las fuentes.
        </li>
        <li>
          <strong>GeoJSON</strong>: la sección <code>metadata</code> lleva <code>creditos</code>,{" "}
          <code>licencia</code> (fuentes y licencia resultante), nivel, fecha de exportación y la
          URL de los créditos.
        </li>
        <li><strong>PNG</strong>: los créditos están grabados en la banda de abajo. <strong>No la recortes.</strong></li>
      </Ul>

      <H2>Lo que NO es esta página</H2>
      <P>
        No es asesoramiento. Cada fuente manda sobre lo suyo. Si vas a publicar, vender o
        redistribuir lo que exportes, repasa la licencia de cada fuente y, ante la duda,
        consúltala con un profesional.
      </P>
    </Prosa>
  );
}
