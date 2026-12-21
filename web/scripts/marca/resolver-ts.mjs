// Hook de resolución para ejecutar `lib/marca/topo` con Node sin bundler: los imports
// relativos del código van sin extensión (como en la app) y Node ESM la exige. Si un
// `./x` no existe, se prueba `./x.ts`. Los `.ts` se declaran módulos ES (sin
// `"type": "module"` en `package.json`, Node los adivina y avisa en cada ejecución).
// Se registra con `registrar.mjs` (`--import`).
const comoModulo = (r) => (r?.url?.endsWith(".ts") ? { ...r, format: "module-typescript" } : r);

export async function resolve(especificador, contexto, siguiente) {
  try {
    return comoModulo(await siguiente(especificador, contexto));
  } catch (error) {
    const relativo = /^\.{1,2}\//.test(especificador) && !/\.[cm]?[jt]sx?$/.test(especificador);
    if (relativo && error?.code === "ERR_MODULE_NOT_FOUND") {
      return comoModulo(await siguiente(`${especificador}.ts`, contexto));
    }
    throw error;
  }
}
