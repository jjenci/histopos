<!--
BORRADOR para revisar con un profesional. No es asesoramiento jurídico.
GENERADO DESDE LA BD: la sección «Fuentes» (tabla, licencias, flags, enlaces, atribuciones),
la sección «Excepciones por serie» y la de «Fronteras del mundo». Consultas al final.
TEXTO FIJO: lo demás (código, explicación de los flags, cómo leer los créditos, basemap).
Sin literales de fuentes: si cambia una licencia en la BD, cambia aquí sin tocar este texto.
Marcadores: {{NOMBRE_PRODUCTO}} {{TITULAR}} {{CONTACTO}} {{TABLA_FUENTES}} {{TABLA_EXCEPCIONES}}
{{TABLA_FRONTERAS}} {{FECHA_GENERACION}}
Los marcadores y los comentarios «pendiente» señalan lo que hay que decidir o revisar antes de publicar.
-->

# Licencias y créditos

Cada dato de {{NOMBRE_PRODUCTO}} sale de una fuente con su licencia. Esta página dice cuáles
son, qué te dejan hacer con ellas y cómo las acreditamos. Se genera desde la base de datos el
{{FECHA_GENERACION}}.

## El código

El código de {{NOMBRE_PRODUCTO}} es de **{{TITULAR}}** y se publica con licencia **MIT**. Las
bibliotecas que usa (MapLibre GL JS, Next.js, React y otras) conservan la suya
{{ENLACE_AVISOS_TERCEROS}} <!-- pendiente: enlace a los avisos de terceros -->.

## Cómo leer los créditos

Debajo del mapa y en la leyenda ves una línea con las fuentes **de lo que estás viendo en este
momento**: la geometría del nivel, el resultado electoral si lo hay, cada serie del dato
activo y el mapa base. Cambian cuando cambias de dato, de nivel o de periodo. Al pulsarla se
abre la ficha de cada fuente con su licencia literal, lo que permite y su enlace.

Si el dato es resultado de un cálculo nuestro (sumas, medias ponderadas, repartos, fórmulas),
la ficha lo dice. Esa cifra es de {{NOMBRE_PRODUCTO}}, no del organismo original.

Los ficheros que exportas llevan los mismos créditos dentro. Mira
[Licencia de las exportaciones](licencia-exports.md).

## Los cuatro indicadores de cada fuente

La licencia de una fuente es un texto libre, y con un texto no se puede decidir nada. Por eso
cada fuente lleva además cuatro respuestas de «sí», «no» o «no consta»:

| Indicador | La pregunta | Qué hace {{NOMBRE_PRODUCTO}} |
|---|---|---|
| **Redistribuible** | ¿Se puede publicar el dato tal cual? | Si es «no» o «no consta», **no se sirve** (error 451) |
| **Derivable** | ¿Se pueden hacer obras derivadas: sumar, fusionar, calcular fórmulas? | Si es «no» o «no consta», se muestra el valor original pero **no se reconstruye ni se combina**; la ficha dice «sin dato por licencia» |
| **Comercial** | ¿Se puede usar con fines comerciales? | Solo importa si el servicio cobra: entonces lo que es «no» o «no consta» **deja de servirse** (error 451) |
| **Copyleft** | ¿Las obras derivadas deben llevar la misma licencia (CC BY-SA, ODbL)? | Se **marca** en la ficha, en los créditos y en los ficheros, junto al nombre de la licencia |

**«No consta» cierra la puerta.** Un indicador que no se ha podido comprobar nunca se trata
como un «sí».

### «Por confirmar»

Cada clasificación dice de dónde sale:

- **Evidencia**: hay un texto literal de la licencia, guardado con su enlace y la fecha en que
  se leyó.
- **Inferida**: la deducimos del texto de la licencia sin tener el original.
- **Manual**: la decidimos a mano.

Todo lo que no sea evidencia aparece con la insignia **por confirmar**. {{POLITICA_POR_CONFIRMAR}}
<!-- La regla propuesta: antes de la URL pública, solo se sirve lo que tiene evidencia. -->

## Fuentes

{{TABLA_FUENTES}}

Columnas: proveedor, nombre del dataset, licencia **literal**, enlace al texto de la licencia
(el último leído), fecha en que se leyó, atribución que pide el proveedor, los cuatro
indicadores y cómo se clasificó. Solo se listan las fuentes que se sirven.

## Excepciones por serie

Algunas fuentes republican datos de otros (el Banco Mundial incluye series de la UNESCO, la
UIT, la OMS, la AIE y el FMI). Cuando una serie tiene otra licencia que su fuente, **gana la
de la serie**:

{{TABLA_EXCEPCIONES}}

## Fronteras del mundo

Las fronteras de los países se toman de geoBoundaries (CGAZ, por defecto) y de su conjunto
detallado, cuyas unidades llevan **cada una su licencia**. Algunas son de compartir igual
(ODbL o CC BY-SA):

{{TABLA_FRONTERAS}}

## Mapa base

El mapa base es de **OpenFreeMap** con datos de **© OpenStreetMap contributors**, bajo la
licencia ODbL. Este crédito es el único que no sale de la base de datos, porque no es un dato
nuestro sino un servicio de teselas.
<https://www.openstreetmap.org/copyright>

El **relieve** del mapa base sale de dos fuentes:

- **Natural Earth** (sombreado *Natural Earth II*, a escala de continente y país): dominio
  público; se cita por cortesía. <https://www.naturalearthdata.com/>
- **AWS Terrain Tiles** (modelo de elevación, de cerca): conjunto público de Amazon Web
  Services, compuesto de SRTM, GMTED2010, ETOPO1 y otras fuentes, cada una con su
  atribución. <https://github.com/tilezen/joerd/blob/master/docs/attribution.md>

## Qué significa para ti si reutilizas lo que ves

- **Atribución**: cita la fuente que ves en la ficha. No basta con citarnos a nosotros.
- **Copyleft**: si lo que reutilizas incluye un dato marcado CC BY-SA u ODbL, tu resultado
  llevará la misma licencia. Mira la tabla de [Licencia de las exportaciones](licencia-exports.md).
- **Condiciones propias de cada proveedor**: algunos piden indicar si has modificado los
  datos, mencionar la fecha de la última actualización, no insinuar que te apoyan, o avisar
  de que los datos son gratuitos en el origen si los vendes. Están en el texto de la licencia
  de cada fuente.
- No sugieras que los organismos citados apoyan tu uso.

---

## Anexo para quien implemente la página (no se publica)

La página se genera con tres consultas de solo lectura. Las tablas salen de aquí; la lista de
fuentes no se escribe a mano en ningún sitio.

```sql
-- {{TABLA_FUENTES}}: fuentes que se sirven, con su evidencia más reciente enlazada.
SELECT rs.provider, rs.name, rs.license,
       ev.evidence_url, ev.observed_at::date AS leida_el, ev.attribution_text,
       rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft,
       rs.licencia_clasificacion
FROM raw.raw_sources rs
LEFT JOIN raw.raw_license_evidence ev ON ev.id = rs.licencia_evidencia_id
WHERE rs.ingestion_status = 'active'
  AND rs.licencia_clasificacion = 'evidencia'   -- regla propuesta; hoy no hay filtro
ORDER BY rs.provider, rs.name;

-- {{TABLA_EXCEPCIONES}}: series cuya licencia difiere de la de su fuente.
SELECT fs.source_id, fs.serie_externa, fs.nombre, fs.licencia,
       fs.redistribuible, fs.derivable, fs.comercial, fs.copyleft
FROM indicadores.fuente_serie fs
WHERE fs.redistribuible IS NOT NULL OR fs.derivable IS NOT NULL
   OR fs.comercial IS NOT NULL OR fs.copyleft IS NOT NULL
ORDER BY fs.source_id, fs.serie_externa;

-- {{TABLA_FRONTERAS}}: licencias de las unidades de fronteras cargadas.
SELECT s.name AS fuente, u.license, u.license_class, count(*) AS unidades
FROM world.dataset_unit u JOIN world.source s USING (source_id)
WHERE u.status = 'cargado'
GROUP BY s.name, u.license, u.license_class
ORDER BY u.license_class, unidades DESC;
```

Cosas a tener en cuenta al implementarlo:

- La consulta 1 omite `world.source` (geoBoundaries, Natural Earth): salen de la 3.
- La atribución que se pinta en los créditos de la interfaz sale hoy de
  `"{proveedor} — {dataset}"` (ingesta), no de `attribution_text`. Esta página puede usar el
  texto del proveedor; conviene decidir si la interfaz también.
- En la copia de trabajo `indicadores.fuente_serie` está vacía: la consulta 2 no se ha podido
  probar con datos. El catálogo de la ingesta declara 8 excepciones en el WDI.
- Tras el «por confirmar», enlazar esta página desde el pie del workbench y desde la ficha de
  cada fuente.
