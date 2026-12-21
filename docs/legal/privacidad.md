<!--
BORRADOR para revisar con un profesional. No es asesoramiento jurídico.
Marcadores: {{TITULAR}} {{CONTACTO}} {{NOMBRE_PRODUCTO}} {{RETENCION_LOGS}} {{DESTINO_LOGS}} {{PROXY_O_CDN}}
Los marcadores y los comentarios «pendiente» señalan lo que hay que decidir o revisar antes de publicar.
Todo lo que afirma está comprobado en el código salvo lo marcado «por verificar».
Cuando haya cuentas de usuario este texto cambia de arriba abajo.
-->

# Privacidad

Resumen: **no te pedimos nada, no te seguimos y no hay cuentas.** Esto es lo que pasa en
realidad.

## Responsable

**{{TITULAR}}**, edita {{NOMBRE_PRODUCTO}}. Contacto para cualquier cuestión de privacidad:
{{CONTACTO}}.

## Qué se guarda

**Registros del servidor.** Cada vez que tu navegador pide algo, el servidor
{{PROXY_O_CDN}} apunta la fecha, la dirección que pide, tu dirección IP y el programa que
usas (el «user-agent»). Sirve para que el servicio funcione, para detectar abusos y para
saber si algo se rompe. Se guardan {{RETENCION_LOGS}} en {{DESTINO_LOGS}} y no se cruzan con
nada más.

**Nada más.** No hay formularios, no hay cuentas, no hay comentarios. Los datos que se
guardan en la base de datos (escenarios, vistas guardadas) los escribe quien opera el
servicio, no los visitantes.

## Cookies y almacenamiento

- **Visitantes: ninguna cookie.**
- Existe una cookie técnica, `dm_sesion`, que solo se crea cuando **quien opera el servicio**
  inicia sesión en la zona de administración. Un visitante normal no la recibe.
- Tu navegador guarda en su almacenamiento local dos cosas tuyas, que **no se envían a
  ningún servidor**: el tema (claro u oscuro) y la disposición del panel. Puedes borrarlas
  desde tu navegador; «Resetear todo», en la cabecera, restablece la disposición.

## Analítica y publicidad

Ninguna. No usamos analítica, ni píxeles, ni publicidad, ni perfiles.

## Terceros que ven tu visita

- **Mapa base (OpenFreeMap).** Para dibujar el mapa, **tu navegador** pide las teselas
  directamente a `tiles.openfreemap.org`. Eso les da tu IP y tu navegador, igual que a
  nosotros. Sus condiciones: <https://openfreemap.org/> <!-- por verificar y citar su política -->.
- **Relieve del mapa base (AWS Terrain Tiles).** Para sombrear montañas y valles, **tu
  navegador** pide teselas de elevación a `s3.amazonaws.com` (el conjunto público
  *Terrain Tiles* de Amazon Web Services). Eso le da a AWS tu IP y tu navegador. Su
  política: <https://aws.amazon.com/privacy/> <!-- por verificar -->.
- **Tipografías.** Se sirven desde este mismo sitio <!-- por verificar en el build de producción -->.
- **Enlaces a las fuentes.** Si sales a la web de una fuente, rige su política.
- {{PROXY_O_CDN_TERCERO}} <!-- si hay Cloudflare u otro delante, listarlo aquí -->

## Tus derechos

Puedes pedirnos acceso, rectificación, supresión, oposición, limitación y portabilidad de
tus datos personales. Como no hay cuentas, lo único que podríamos tener es tu IP en los
registros: si quieres que la busquemos, dinos desde cuándo y cuál era. Escribe a
{{CONTACTO}}. Si no te respondemos bien, puedes reclamar ante la Agencia Española de
Protección de Datos (<https://www.aepd.es>).

## Cambios

Si algún día hay cuentas o pagos, esta página cambiará antes de que existan y te lo
diremos. Última revisión: {{FECHA_REVISION}}.
