/**
 * Direcciones de notas del sitio anterior: `/seccion/titulo-de-la-nota` (dos segmentos, sin ampliar). Devuelve el título final
 * (el «slug», que se conservó idéntico al migrar) o `null` si la ruta no tiene esa forma. Función pura para poder probarla.
 */
export function slugDeNotaAntigua(segmentos: string[]): string | null {
  if (segmentos.length !== 2) return null;
  const [seccion, slug] = segmentos.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(seccion)) return null;
  // Enlaces copiados con mayúsculas, con un guion o un signo de más al final («…-ganadero-», «…-ganadero.»): el título es el mismo.
  const limpio = slug.toLowerCase().replace(/[-.,;:!?)"'»”]+$/, "");
  if (!/^[a-z0-9][a-z0-9-]{3,220}$/.test(limpio)) return null;
  return limpio;
}

/**
 * Direcciones con una codificación rota: enlaces viejos con tildes en Latin-1 (`caf%E9`) o cortados a la mitad (`%E0%A4%A`). Next no las puede
 * decodificar y respondía 500 (Search Console: «error del servidor»). Devuelve la misma dirección bien codificada, o `null` si ya estaba bien.
 */
export function rutaReparada(pathname: string): string | null {
  try {
    decodeURIComponent(pathname);
    return null;
  } catch {
    return pathname
      .split("/")
      .map((tramo) => {
        try {
          return encodeURIComponent(decodeURIComponent(tramo));
        } catch {
          // Byte a byte como Latin-1; un «%» que no abre un código válido se quita, igual que los caracteres de control.
          const texto = tramo.replace(/%([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/[%\u0000-\u001f\u007f-\u009f]/g, "");
          return encodeURIComponent(texto);
        }
      })
      .join("/")
      .replace(/^\/{2,}/, "/");
  }
}

/**
 * `/seccion/titulo-de-la-nota/amp` (la versión para móvil del sitio anterior) o con cualquier otro añadido: devuelve `/seccion/titulo-de-la-nota`
 * para que el lector y Google lleguen a la nota y no a la lista de la sección. `null` si el segundo tramo no parece el título de una nota.
 */
export function notaSinSufijo(pathname: string): string | null {
  const partes = pathname.split("/").filter(Boolean);
  if (partes.length < 3 || !/^[A-Za-z0-9_-]{2,40}$/.test(partes[0])) return null;
  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){2,}-?$/.test(partes[1])) return null;
  return `/${partes[0]}/${partes[1]}`;
}
