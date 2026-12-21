// ─────────────────────────────────────────────────────────────────────────────
// Las llamadas de Administración: las cuatro entidades repetían el mismo par de
// funciones. Mismas rutas y mismos contratos que antes; lo único nuevo es que el
// envío devuelve el cuerpo de la respuesta (el alta lo necesita para saber el id).
// ─────────────────────────────────────────────────────────────────────────────

import { mensajeDeError } from "@/lib/adminErroresCliente";

export async function leerJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** `POST`/`PATCH`/`DELETE`. Un fallo lanza con el `message` de la API, si lo trae, en el idioma de la página. */
export async function enviar<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(mensajeDeError(j, r.status));
  }
  return r.json().catch(() => undefined as T);
}
