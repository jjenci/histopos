import { NOMBRE_PRODUCTO, RUTA_LICENCIAS } from "@/lib/core/identidad";
import type { ValoresLegales } from "@/lib/core/legal";
import { A, AvisoBorrador, H2, P, Prosa, Ul, Valor } from "./Prosa";

export function AvisoLegal({ v, revisado }: { v: ValoresLegales; revisado?: string | null }) {
  const N = NOMBRE_PRODUCTO;
  return (
    <Prosa titulo="Aviso legal" revisado={revisado}>
      <AvisoBorrador />
      <H2>Quién está detrás</H2>
      <P>
        {N} lo edita y mantiene <strong><Valor v={v.titular} /></strong>, persona física.
      </P>
      <Ul>
        <li>NIF: <Valor v={v.nif} /></li>
        <li>Domicilio: <Valor v={v.domicilio} /></li>
        <li>Contacto: <Valor v={v.contacto} /></li>
      </Ul>

      <H2>Qué es esto</H2>
      <P>
        {N} es un explorador de datos ligados a un lugar y a un tiempo: lo ves en un mapa, lo
        mueves por la línea temporal, lo agregas y lo cruzas. Es de lectura libre y no requiere
        cuenta.
      </P>

      <H2>Los datos no son nuestros</H2>
      <P>
        Casi todo lo que ves viene de organismos y proyectos que lo publican con su propia
        licencia (INE, Ministerio de Hacienda, SEPE, Banco de España, FMI, Banco Mundial,
        Eurostat, V-Dem, OpenStreetMap y muchos más). Cada dato lleva su fuente y su licencia a
        la vista; la lista completa y lo que exige cada una está en{" "}
        <A href={RUTA_LICENCIAS}>Licencias y créditos</A>.
      </P>
      <P>
        Estos organismos <strong>no participan, no patrocinan ni apoyan</strong> este servicio,
        y su nombre solo aparece para decir de dónde sale el dato.
      </P>

      <H2>Lo que hacemos con los datos</H2>
      <P>
        Para que sea útil, los datos se transforman: se suman ubicaciones, se reparten series a
        las fronteras de hoy, se calculan fórmulas, se coloca cada dato en un periodo. Cuando
        pasa, la ficha del dato lo dice («Suma de 12 ubicaciones», «Repartido por área desde las
        fronteras actuales»). Esas cifras <strong>son nuestras, no del organismo que publicó el
        original</strong>.
      </P>

      <H2>Lo que no te prometemos</H2>
      <Ul>
        <li>
          <strong>Pueden contener errores.</strong> Los datos oficiales los tienen, y nuestros
          tratamientos también. Si algo no cuadra, comprueba la fuente original: el enlace está
          en la ficha.
        </li>
        <li>
          <strong>Los datos históricos y los estimados son aproximaciones.</strong> Las fronteras
          antiguas son reconstrucciones (OpenHistoricalMap y otras fuentes históricas, cada una
          con su criterio), y los datos repartidos a las fronteras de hoy, o las poblaciones
          históricas estimadas, son un cálculo, no una medición.
        </li>
        <li>
          <strong>Las simulaciones no son resultados.</strong> Un reparto D&apos;Hondt con tus
          cambios es un ejercicio, no una previsión ni un resultado oficial.
        </li>
        <li>No te recomendamos tomar decisiones económicas, legales o electorales solo con esto.</li>
        <li>
          El servicio se ofrece «tal cual», sin garantía de disponibilidad; puede cambiar o
          desaparecer. Mientras lleve la marca «beta», más aún.
        </li>
      </Ul>

      <H2>Propiedad</H2>
      <Ul>
        <li>
          El <strong>código</strong> es de código abierto con licencia MIT (ver{" "}
          <A href={RUTA_LICENCIAS}>Licencias y créditos</A>).
        </li>
        <li>
          El nombre {N}, su logo y su identidad gráfica no se pueden usar sin permiso.
        </li>
        <li>Los <strong>datos</strong> pertenecen a quien los publicó y se reutilizan bajo su licencia.</li>
      </Ul>

      <H2>Enlaces</H2>
      <P>
        Enlazamos a las fuentes originales. No controlamos esos sitios ni respondemos de su
        contenido. Puedes enlazar a {N} libremente, sin dar a entender que lo respaldamos.
      </P>

      <H2>Si crees que algo infringe tus derechos</H2>
      <P>
        Escribe a <Valor v={v.contacto} /> con qué es, dónde lo ves y qué derecho te asiste. Lo
        miramos y, si procede, lo corregimos o lo retiramos.
      </P>

      <H2>Ley aplicable</H2>
      <P>
        Este aviso se rige por la ley española. Para cualquier controversia, <Valor v={v.jurisdiccion} />,
        sin perjuicio del fuero que corresponda a los consumidores.
      </P>
    </Prosa>
  );
}
