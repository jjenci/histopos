<!--
BORRADOR para revisar con un profesional. No es asesoramiento jurídico.
Solo vale si la API de lectura se deja abierta (`/api/…`, sin clave). Si no se deja abierta,
se descarta este fichero. Hoy es lo que pasa: toda lectura salvo /api/admin y /api/ingesta es pública.
Marcadores: {{NOMBRE_PRODUCTO}} {{CONTACTO}} {{LIMITES}} {{URL_API}}
Los marcadores y los comentarios «pendiente» señalan lo que hay que decidir o revisar antes de publicar.
Generado desde la BD: nada. Enlaza a licencias-y-creditos.md, que sí lo es.
-->

# Condiciones de uso de la API de lectura

Los mapas de {{NOMBRE_PRODUCTO}} se alimentan de una API que puedes consultar tú también, sin
clave, en {{URL_API}}. Estas son las reglas del juego.

## Lo que puedes hacer

- Consultar los datos para uso personal, de investigación, periodístico o de tu proyecto.
- Guardar lo que obtengas y publicar tus propios resultados, **respetando la licencia de cada
  fuente** (ver abajo).

## Lo que te pedimos

- **Uso razonable.** {{LIMITES}} <!-- p. ej. número de peticiones por minuto; sin decidir -->
  El servicio corre en una máquina pequeña: no lo satures, no hagas copias masivas de
  endpoints pesados (como las geometrías) y no repitas peticiones que podrías guardar.
- **Identifícate.** Si lo vas a usar de forma continuada, pon un `User-Agent` con un contacto.
- **No te hagas pasar por otro** ni sugieras que {{NOMBRE_PRODUCTO}} o los organismos que
  publican los datos respaldan tu uso.
- **No intentes entrar donde no es público.** Administración, ingesta y toda escritura exigen
  credenciales; intentar saltarlas está prohibido.

Podemos limitar o bloquear el acceso a quien no cumpla esto o ponga en riesgo el servicio.

## Los datos llevan sus condiciones

**Cada respuesta con datos viene de una fuente con su licencia.** Al consumir la API aceptas
cumplirla, y la reproduces tú, aguas abajo, hacia quien use lo que publiques:

- **Atribución**: cita la fuente real (organismo y dataset), no solo a {{NOMBRE_PRODUCTO}}.
  La fuente y sus condiciones vienen en la respuesta (bloque `licencia`) y la lista
  completa está en [Licencias y créditos](licencias-y-creditos.md).
- **Copyleft**: si usas datos marcados CC BY-SA u ODbL, lo que publiques con ellos debe llevar
  la misma licencia.
- **Cambios**: si transformas los datos, dilo. Varias fuentes lo exigen.
- **Condiciones de redistribución de algunos proveedores**: por ejemplo, el FMI pide que
  quien pone sus datos a disposición de otros haga esfuerzos razonables para que esos
  usuarios conozcan y cumplan sus condiciones. **Esas condiciones también te alcanzan a ti.**
  <!-- pendiente: confirmar que esta cláusula es exigible y está bien redactada -->

## Errores 451

Si una petición devuelve **451**, significa que la licencia de esa fuente no permite servir
ese dato en este momento: o no se puede redistribuir, o no consta, o el servicio ha empezado a
cobrar y la fuente no permite uso comercial. No hay otra fuente de relevo: lo dejamos sin
dato antes que cambiártelo sin avisar. El cuerpo de la respuesta dice qué fuente es y qué condición lo impide.

## Sin garantía

La API se ofrece **tal cual**: sin garantía de disponibilidad, continuidad ni exactitud.
Los datos pueden contener errores, vienen a veces estimados o repartidos a otras fronteras, y
pueden cambiar o desaparecer. Mira el [Aviso legal](aviso-legal.md). No cierres decisiones que
dependan de esto sin comprobar la fuente original.

## Estabilidad

Los endpoints y los campos pueden cambiar sin aviso previo. Si construyes algo encima, avísanos
en {{CONTACTO}} y lo tenemos en cuenta.

## Cambios

Podemos cambiar estas condiciones. Las de ahora son las vigentes desde {{FECHA_REVISION}}.
