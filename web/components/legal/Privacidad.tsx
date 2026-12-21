import { NOMBRE_PRODUCTO } from "@/lib/core/identidad";
import type { ValoresLegales } from "@/lib/core/legal";
import { A, AvisoBorrador, H2, P, Prosa, Ul, Valor } from "./Prosa";

export function Privacidad({ v, revisado }: { v: ValoresLegales; revisado?: string | null }) {
  const N = NOMBRE_PRODUCTO;
  return (
    <Prosa titulo="Privacidad" revisado={revisado}>
      <AvisoBorrador />
      <P>
        Resumen: <strong>no te pedimos nada, no te seguimos y no hay cuentas.</strong> Esto es lo
        que pasa en realidad.
      </P>

      <H2>Responsable</H2>
      <P>
        <strong><Valor v={v.titular} /></strong>, que edita {N}. Contacto para cualquier cuestión
        de privacidad: <Valor v={v.contacto} />.
      </P>

      <H2>Qué se guarda</H2>
      <P>
        <strong>Registros del servidor.</strong> Cada vez que tu navegador pide algo, el servidor
        y <Valor v={v.proxyOCdn} /> apuntan la fecha, la dirección que pide, tu dirección IP y el
        programa que usas (el «user-agent»). Sirve para que el servicio funcione, para detectar
        abusos y para saber si algo se rompe. Se guardan <Valor v={v.retencionLogs} /> y no se
        cruzan con nada más.
      </P>
      <P>
        <strong>Nada más.</strong> No hay formularios, no hay cuentas, no hay comentarios. Los
        datos que se guardan en la base de datos (escenarios, vistas guardadas) los escribe quien
        opera el servicio, no los visitantes.
      </P>

      <H2>Cookies y almacenamiento</H2>
      <Ul>
        <li>
          <strong>Visitantes: ninguna cookie, salvo la del idioma si lo eliges tú.</strong> Si
          cambias de idioma con el selector, tu navegador guarda una cookie, <code>dm-idioma</code>,
          con el idioma elegido (<code>es</code> o <code>en</code>) durante un año, para abrirte el
          sitio en ese idioma la próxima vez. No identifica a nadie y no se usa para nada más. Si no
          tocas el selector, no se crea.
        </li>
        <li>
          Existe una cookie técnica, <code>dm_sesion</code>, que solo se crea cuando{" "}
          <strong>quien opera el servicio</strong> inicia sesión en la zona de administración. Un
          visitante normal no la recibe.
        </li>
        <li>
          Tu navegador guarda en su almacenamiento local cosas tuyas que <strong>no se envían a
          ningún servidor</strong>: el tema (claro u oscuro), la disposición del panel y si ya
          viste el aviso de beta. Puedes borrarlas desde tu navegador; «Resetear todo», en la
          cabecera, restablece la disposición.
        </li>
      </Ul>

      <H2>Analítica y publicidad</H2>
      <P>Ninguna. No usamos analítica, ni píxeles, ni publicidad, ni perfiles.</P>

      <H2>Terceros que ven tu visita</H2>
      <Ul>
        <li>
          <strong>Red de entrega (<Valor v={v.proxyOCdn} />).</strong> Recibe tu petición antes
          que nuestro servidor, la protege de abusos y la reenvía. Ve tu IP y lo que pides, con
          sus propias condiciones.
        </li>
        <li>
          <strong>Mapa base (OpenFreeMap).</strong> Para dibujar el mapa, <strong>tu navegador</strong>{" "}
          pide las teselas directamente a <code>tiles.openfreemap.org</code>. Eso les da tu IP y tu
          navegador, igual que a nosotros. Sus condiciones: <A href="https://openfreemap.org/">openfreemap.org</A>.
        </li>
        <li>
          <strong>Relieve del mapa base (AWS Terrain Tiles).</strong> Para sombrear montañas y
          valles, <strong>tu navegador</strong> pide teselas de elevación a <code>s3.amazonaws.com</code>{" "}
          (el conjunto público <em>Terrain Tiles</em> de Amazon Web Services). Su política:{" "}
          <A href="https://aws.amazon.com/privacy/">aws.amazon.com/privacy</A>.
        </li>
        <li><strong>Tipografías.</strong> Se sirven desde este mismo sitio.</li>
        <li><strong>Enlaces a las fuentes.</strong> Si sales a la web de una fuente, rige su política.</li>
      </Ul>

      <H2>Tus derechos</H2>
      <P>
        Puedes pedirnos acceso, rectificación, supresión, oposición, limitación y portabilidad de
        tus datos personales. Como no hay cuentas, lo único que podríamos tener es tu IP en los
        registros: si quieres que la busquemos, dinos desde cuándo y cuál era. Escribe a{" "}
        <Valor v={v.contacto} />. Si no te respondemos bien, puedes reclamar ante la Agencia
        Española de Protección de Datos (<A href="https://www.aepd.es">aepd.es</A>).
      </P>

      <H2>Cambios</H2>
      <P>Si algún día hay cuentas o pagos, esta página cambiará antes de que existan y te lo diremos.</P>
    </Prosa>
  );
}
