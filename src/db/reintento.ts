/**
 * Reintento de lecturas ante cortes pasajeros de la conexión con la base (el pooler tarda en dar conexión, se cae la conexión o la consulta no
 * responde a tiempo). Cuando Googlebot recorre el archivo, muchas notas se generan a la vez y las pocas conexiones de cada instancia se agotan:
 * esperar un momento y repetir suele bastar. Si el segundo intento también falla, el error sigue hacia arriba: la página responde 500 (Next no
 * la guarda y conserva la versión anterior) en vez de inventar un 404, una redirección o un `noindex` que quedaría guardado semanas.
 */
const TRANSITORIO = /timeout exceeded when trying to connect|connection terminated|query read timeout|connection timeout|ECONNRESET|ETIMEDOUT|EPIPE|too many (clients|connections)|max clients|remaining connection slots/i;

/** ¿El error (o su causa, como envuelve drizzle «Failed query») es un corte pasajero de la conexión? */
export function esFalloTransitorio(e: unknown): boolean {
  for (let x: unknown = e, i = 0; x && i < 4; x = (x as { cause?: unknown }).cause, i++) {
    const m = x instanceof Error ? `${x.message} ${(x as { code?: string }).code ?? ""}` : String(x);
    if (TRANSITORIO.test(m)) return true;
  }
  return false;
}

/** Ejecuta `fn` y, si falla por un corte pasajero, lo repite tras una pausa corta. Cualquier otro error sale de inmediato. */
export async function conReintento<T>(fn: () => Promise<T>, { intentos = 2, esperaMs = 400 }: { intentos?: number; esperaMs?: number } = {}): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= intentos || !esFalloTransitorio(e)) throw e;
      await new Promise((r) => setTimeout(r, esperaMs * i));
    }
  }
}
