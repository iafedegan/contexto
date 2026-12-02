/**
 * Saca palabras clave de una nota sin IA (gratis y al instante): limpia el Markdown/HTML, quita palabras vacías del español y puntúa
 * palabras sueltas y parejas de palabras por cuántas veces aparecen, con más peso si están en el título. Devuelve las mejores, sin repetir
 * una palabra que ya va dentro de una pareja elegida. Lo usa el paso «Palabras clave» del asistente, después del documento.
 */

const VACIAS = new Set(
  (
    "a al algo algunas algunos ante antes aquí así aun aunque bajo bien cada casi como con contra cual cuales cuando de del desde donde dos durante " +
    "e el ella ellas ellos en entre era eran es esa esas ese eso esos esta está están estas este esto estos fue fueron ha han hasta hay la las le les " +
    "lo los más mas me mi mientras muy nada ni no nos o otra otras otro otros para pero poco por porque que qué quien quienes se sea según ser si sí " +
    "sin sino sobre son su sus también tanto te tiene tienen todo todos tras tu un una unas uno unos y ya yo además así cómo dónde puede pueden será " +
    "serán sido siendo tener hacer hace hacen dijo según explicó aseguró afirmó señaló indicó parte año años día días vez veces ahora hoy mismo misma " +
    "nuevo nueva gran grandes mayor menor primer primera segundo tres cuatro cinco mil millones ciento cien solo sólo cerca través respecto frente"
  ).split(/\s+/),
);

/** Texto plano de un cuerpo en Markdown o HTML: sin etiquetas, enlaces, imágenes, fichas `[[…]]` ni signos. */
function limpiar(texto: string): string {
  return texto
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/&[a-z]+;/g, " ");
}

function palabras(texto: string): string[] {
  return (limpiar(texto).toLowerCase().match(/[a-záéíóúüñ0-9]+/g) ?? []).filter((p) => p.length > 1);
}

const util = (p: string) => p.length > 3 && !VACIAS.has(p) && !/^\d+$/.test(p);

/** Hasta `max` palabras clave (en minúscula) del cuerpo y el título de una nota. */
export function extraerPalabrasClave(cuerpo: string, titulo = "", max = 6): string[] {
  const enTitulo = new Set(palabras(titulo));
  const tokens = palabras(`${titulo}. ${cuerpo}`);
  const puntos = new Map<string, number>();
  const sumar = (k: string, v: number) => puntos.set(k, (puntos.get(k) ?? 0) + v);
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i];
    if (!util(a)) continue;
    sumar(a, enTitulo.has(a) ? 1.5 : 1); // La del título suma más, pero sola no llega al mínimo: tiene que repetirse en el texto.
    const b = tokens[i + 1];
    // Pareja de palabras útiles seguidas («precio ganado» no, «fiebre aftosa» sí): vale más que cada una por separado.
    if (b && util(b)) sumar(`${a} ${b}`, (enTitulo.has(a) && enTitulo.has(b) ? 4 : 1.6));
  }
  // Una pareja cuenta solo si aparece al menos dos veces (o está en el título); una palabra, si aparece dos veces (o en el título y una vez en el texto).
  const candidatas = [...puntos.entries()]
    .filter(([k, v]) => (k.includes(" ") ? v >= 3.2 : v >= 2))
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const elegidas: string[] = [];
  for (const [k] of candidatas) {
    if (elegidas.length >= max) break;
    const partes = k.split(" ");
    // No repetir: si ya va «fiebre aftosa», sobra «aftosa»; si ya va «aftosa», la pareja la reemplaza.
    if (elegidas.some((e) => e.split(" ").some((p) => partes.includes(p)) && (e.includes(" ") || !k.includes(" ")))) continue;
    for (let j = elegidas.length - 1; j >= 0; j--) if (!elegidas[j].includes(" ") && partes.includes(elegidas[j])) elegidas.splice(j, 1);
    elegidas.push(k);
  }
  return elegidas;
}
