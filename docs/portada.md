# La portada pública: `/inicio`

Qué es Histopos, para quien llega sin saberlo. Vive en `/inicio` (y `/en/inicio`); `/` sigue
siendo el Workbench, con su estado en los query params, y `/explorador` las fichas. La portada
es la quinta entrada del menú de marca (`AppNav`, atajo `g h`) y está en el sitemap.

## Decisiones

- **Estática, sin base de datos.** Se prerenderiza al construir, como `/`. No lleva canonical ni
  `og:url` ni `og:image`: exigirían `SITE_URL` en runtime y harían la página dinámica (el canonical
  de `/` se retiró por eso, `docs/seo.md`). Si algún día `SITE_URL` fuese de build, es un
  `metadataBase` en `metadatosPortada`.
- **Las cifras son constantes** (`web/lib/portada/cifras.ts`). Se actualizan a mano junto con la
  tabla «Qué hay dentro hoy» del README; `lib/__tests__/portadaCifras.test.ts` falla si las dos
  no dicen lo mismo. Siempre con separador de miles (`formatearCifra`): en español `Intl` escribe
  «8119» y el README «8.119».
- **Las fuentes** (`web/lib/portada/fuentes.ts`) son un resumen editorial de la sección «Licencia»
  del README: nombres y licencias son nombres propios y van como constantes; las descripciones, en
  el diccionario. La verdad por serie la enseña cada ficha del Explorador.
- **Ilustración propia**, sin MapLibre ni capturas: un SVG decorativo (`aria-hidden`) con una
  coropleta por hexágonos en la rampa `--seq-*`, los estratos en las tierras de la marca, el topo
  (`Topo` con `TEMA_DEFECTO`) y la cinta temporal. Todo el color por tokens: cambia con el tema
  solo. Nada aleatorio ni dependiente de la fecha: el HTML es estable. El cursor se mueve con CSS
  (`.portada-cursor`, `globals.css`) y con `prefers-reduced-motion` se queda a mitad.
- **Dos pasos de texto propios** (`text-titulo` 28/34, `text-display` 40/44) declarados en `@theme`
  solo para la portada; el cockpit sigue en la escala cerrada de seis (diseño §4.3).
- **Un solo h1** (el claim del hero). La cabecera es `CabeceraApp` con «Inicio» como párrafo.
- **Idioma por parámetro.** Son Server Components: `t(clave, params, locale)`; la página de `/en`
  importa `@/lib/i18n/en/registro` para que el servidor encuentre el diccionario. El cambio de
  idioma del pie (`EnlaceIdioma`) es una navegación dura que fija la cookie `dm-idioma`, igual que
  el selector del menú de la marca: sin ella, `proxy.ts` devolvería a `/en`.

## Estructura

```
web/app/(es)/inicio/page.tsx            metadata = metadatosPortada("es"); <Portada locale="es"/>
web/app/(en)/en/inicio/page.tsx         ídem con "en" (+ registro del diccionario)
web/components/portada/
  Portada.tsx          metadatosPortada · Portada (salto, cabecera, cuerpo, pie) · CuerpoPortada · CONTENEDOR
  CabeceraPortada.tsx  cliente: CabeceraApp con «Inicio» y el enlace al código
  Hero.tsx             h1, subtítulo, CTA «Abrir el mapa» (/) y «Explorar las fichas» (/explorador)
  IlustracionHero.tsx  el SVG
  Cifras.tsx           «Lo que hay dentro hoy», nueve cifras
  ComoFunciona.tsx     fórmula, cuatro ejes, código abierto
  Fuentes.tsx          lista de fuentes con licencia
  PiePortada.tsx       enlaces, idioma, licencia del código
web/lib/portada/cifras.ts · fuentes.ts
web/lib/i18n/{es,en}/portada.ts         área `portada`
```

## Cómo se comprueba

- Tests: `Portada.test.tsx` (h1 único, CTAs por idioma, cifras, SVG decorativo, fuentes, pie,
  metadatos), `portadaCifras.test.ts` (cifras ↔ README), `AppNav.test.tsx` (entrada y `g h`),
  `seoSitemap.test.ts` (`/inicio` en el sitemap), `tokensTailwind.test.ts` (los dos pasos).
- Sin BD, como el Dockerfile: `DATABASE_URL=postgres://build:build@localhost:5432/build pnpm build`
  (ambas rutas salen estáticas) y `pnpm start` con la misma variable; `curl -s localhost:3000/inicio`
  responde sin consultar nada, y `/en/inicio` también. Los `hreflang` de las dos los dice el
  sitemap (como los de `/`), porque la página se prerenderiza sin `SITE_URL`.
- e2e: `/en/inicio` está en `PANTALLAS` de `e2e/en.test.mjs` (texto sin traducir); la ilustración
  va bajo `aria-hidden` y las cifras con `data-dato`, así que no cuentan.
