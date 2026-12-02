import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * Llama a una Server Action desde el navegador sin que un tropiezo pasajero se vea como un error:
 * - Si el panel se quedó abierto durante un despliegue, sus acciones son de la versión anterior y el servidor ya no las reconoce
 *   (`UnrecognizedActionError`): se recarga la página una vez para tomar la versión nueva (el sessionStorage evita un bucle).
 * - Si falla por la red, un corte momentáneo de la base o un freno del Firewall de Vercel, se reintenta una vez tras una pausa corta.
 * Solo si el reintento también falla, el error llega a quien llama para mostrar su mensaje.
 */
export async function accionSegura<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (unstable_isUnrecognizedActionError(e) && typeof window !== "undefined") {
      const clave = "cg-recarga-por-version";
      if (sessionStorage.getItem(clave) !== location.pathname) {
        sessionStorage.setItem(clave, location.pathname);
        location.reload();
        return new Promise<T>(() => {}); // la página se recarga; no se muestra el error.
      }
      throw e;
    }
    await new Promise((r) => setTimeout(r, 900));
    return fn();
  }
}
