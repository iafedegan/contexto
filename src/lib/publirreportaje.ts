/**
 * Publirreportaje (contenido pagado). La marca se guarda en `articles.secciones` (sin migración) y no es una sección: la nota sigue en la suya.
 */
export const MARCA_PUBLIRREPORTAJE = "publirreportaje";
export const ETIQUETA_PUBLIRREPORTAJE = "Publirreportaje";

export const esPublirreportaje = (secciones: string[] | null | undefined) => !!secciones?.includes(MARCA_PUBLIRREPORTAJE);

/** Los enlaces del cuerpo de un publirreportaje se declaran patrocinados (`rel="sponsored"`). Recibe HTML ya saneado. */
export function enlacesPatrocinados(html: string): string {
  return html.replace(/<a\b([^>]*)>/gi, (_, atributos: string) => `<a${atributos.replace(/\s+rel="[^"]*"/gi, "")} rel="sponsored nofollow noopener">`);
}
