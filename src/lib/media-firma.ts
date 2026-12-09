/**
 * Reconoce el TIPO REAL de una imagen o un video por los primeros bytes del archivo (su «firma»), en vez de fiarse del
 * tipo que declara quien lo sube (`file.type`, que lo escribe el navegador o quien llama a la API). Sin esto, un HTML o
 * un ejecutable renombrado como `.png` entraba al almacenamiento público con ese tipo (H-22).
 *
 * Es una función pura y sin dependencias: sirve en el servidor y se prueba sin servidor.
 */

/** Lo que se sabe de un archivo reconocido. */
export type TipoMedia = { mime: string; ext: string; kind: "imagen" | "video" | "documento" };

// ¿Los bytes desde `desde` coinciden con este texto ASCII?
const ascii = (b: Uint8Array, desde: number, texto: string) => [...texto].every((c, i) => b[desde + i] === c.charCodeAt(0));

// Marcas de un contenedor ISO (ftyp) que son imágenes AVIF; cualquier otra marca es un video MP4/MOV.
const MARCAS_AVIF = new Set(["avif", "avis"]);

/** Tipo real del archivo según sus primeros bytes, o `null` si no es una imagen o un video admitido. Basta con ~32 bytes. */
export function tipoPorFirma(b: Uint8Array): TipoMedia | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg", kind: "imagen" };
  if (b[0] === 0x89 && ascii(b, 1, "PNG") && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { mime: "image/png", ext: "png", kind: "imagen" };
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return { mime: "image/gif", ext: "gif", kind: "imagen" };
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return { mime: "image/webp", ext: "webp", kind: "imagen" };
  // Contenedor ISO base: 4 bytes de tamaño, «ftyp» y la marca principal. AVIF es imagen; el resto (isom, mp42, avc1, M4V…) es video.
  if (ascii(b, 4, "ftyp")) {
    const marca = String.fromCharCode(b[8], b[9], b[10], b[11]);
    return MARCAS_AVIF.has(marca) ? { mime: "image/avif", ext: "avif", kind: "imagen" } : { mime: "video/mp4", ext: "mp4", kind: "video" };
  }
  // EBML (Matroska/WebM).
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "video/webm", ext: "webm", kind: "video" };
  return null;
}

/**
 * Documentos que se pueden adjuntar a una nota para que el lector los descargue, por el tipo que se declara al subirlos: su extensión
 * y la familia de firma que deben tener sus primeros bytes. Office y OpenDocument nuevos son un ZIP por dentro (la firma no dice si es
 * Word o Excel: eso lo dice el tipo declarado); los de Office viejos (.doc, .xls, .ppt) son un contenedor OLE.
 */
export const DOCUMENTOS: Record<string, { ext: string; firma: "pdf" | "zip" | "ole" }> = {
  "application/pdf": { ext: "pdf", firma: "pdf" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", firma: "zip" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: "xlsx", firma: "zip" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { ext: "pptx", firma: "zip" },
  "application/vnd.oasis.opendocument.text": { ext: "odt", firma: "zip" },
  "application/vnd.oasis.opendocument.spreadsheet": { ext: "ods", firma: "zip" },
  "application/vnd.oasis.opendocument.presentation": { ext: "odp", firma: "zip" },
  "application/zip": { ext: "zip", firma: "zip" },
  "application/msword": { ext: "doc", firma: "ole" },
  "application/vnd.ms-excel": { ext: "xls", firma: "ole" },
  "application/vnd.ms-powerpoint": { ext: "ppt", firma: "ole" },
};

/** Tipo de documento por extensión del nombre: algunos navegadores no declaran tipo (`file.type` vacío) para Word o Excel. */
export function mimeDocumentoPorNombre(nombre: string): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(nombre)?.[1]?.toLowerCase();
  return Object.entries(DOCUMENTOS).find(([, d]) => d.ext === ext)?.[0] ?? null;
}

/**
 * Tipo real de un documento para descargar: la firma decide la familia (PDF, ZIP u OLE) y el tipo declarado, cuál dentro de ella.
 * `null` si el tipo declarado no es un documento admitido o si los bytes no son de esa familia (un HTML renombrado como .pdf no pasa).
 */
export function tipoDocumentoPorFirma(b: Uint8Array, declarado: string): TipoMedia | null {
  const d = DOCUMENTOS[declarado];
  if (!d || b.length < 8) return null;
  const familia = ascii(b, 0, "%PDF-")
    ? "pdf"
    : b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
      ? "zip"
      : [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((x, i) => b[i] === x)
        ? "ole"
        : null;
  return familia === d.firma ? { mime: declarado, ext: d.ext, kind: "documento" } : null;
}
